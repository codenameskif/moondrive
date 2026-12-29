package com.moondrive.launcher.system

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.FileProvider
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/**
 * Нативный загрузчик и установщик APK-обновлений MoonDrive (по паттернам StradaOS + Aero TV):
 * - строгий allowlist HTTPS-доменов GitHub (включая проверку каждого HTTP-редиректа);
 * - фоновая загрузка в cacheDir/updates с потоковыми событиями прогресса `moondrive:update`;
 * - проверка SHA-256 контрольной суммы (как в update.json Aero TV) и совпадения packageName + подписи (как в StradaOS);
 * - запуск системного установщика Android через FileProvider и проверка REQUEST_INSTALL_PACKAGES.
 */
class AppUpdateController(
    context: Context,
    private val permissionManager: PermissionManager,
    private val eventDispatcher: NativeEventDispatcher,
    private val systemEventLog: SystemEventLog,
    private val trustedOriginFlag: () -> Boolean,
    private val onOpenInstallPermissionSettings: (String?) -> Boolean,
) {
    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val executor = Executors.newSingleThreadExecutor()
    private val updatesDir = File(appContext.cacheDir, "updates")

    @Volatile
    private var status: String = STATUS_IDLE

    @Volatile
    private var targetVersion: String? = null

    @Volatile
    private var apkName: String? = null

    @Volatile
    private var downloadedBytes: Long = 0L

    @Volatile
    private var totalBytes: Long = 0L

    @Volatile
    private var progress: Int = 0

    @Volatile
    private var expectedSha256: String? = null

    @Volatile
    private var verifiedSha256: String? = null

    @Volatile
    private var signatureMatch: Boolean? = null

    @Volatile
    private var readyApkPath: String? = null

    @Volatile
    private var errorMessage: String? = null

    @Volatile
    private var errorCode: String? = null

    @Volatile
    private var cancelRequested: Boolean = false

    @Volatile
    private var pendingInstallAfterPermission: Boolean = false

    @Volatile
    private var released: Boolean = false

    @Volatile private var hostActive = false

    fun setHostActive(active: Boolean) { hostActive = active }

    fun getStateJson(): JSONObject = JSONObject().apply {
        put("status", status)
        put("version", targetVersion ?: JSONObject.NULL)
        put("apkName", apkName ?: JSONObject.NULL)
        put("downloadedBytes", downloadedBytes)
        put("totalBytes", totalBytes)
        put("progress", progress)
        put("expectedSha256", expectedSha256 ?: JSONObject.NULL)
        put("verifiedSha256", verifiedSha256 ?: JSONObject.NULL)
        put("signatureMatch", signatureMatch ?: JSONObject.NULL)
        put("canInstall", permissionManager.canRequestPackageInstalls())
        put("hasReadyApk", getReadyApkFile() != null)
        put("error", errorMessage ?: JSONObject.NULL)
        put("code", errorCode ?: JSONObject.NULL)
    }

    @Synchronized
    fun downloadAndInstallAsync(
        apkUrl: String?,
        version: String?,
        expectedSha: String?,
        requestId: String?,
    ): JSONObject {
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        if (released || executor.isShutdown) {
            return BridgeResult.unavailable(
                operation = "downloadUpdate",
                reason = "Сервис обновлений остановлен",
                code = "UPDATER_SHUTDOWN",
                requestId = cleanReqId,
            )
        }

        val safeUrl = validateTrustedApkUrl(apkUrl)
        if (safeUrl == null) {
            val res = BridgeResult.rejected(
                operation = "downloadUpdate",
                reason = "Ссылка на APK не относится к официальному репозиторию GitHub",
                code = "UNTRUSTED_APK_URL",
                requestId = cleanReqId,
            )
            systemEventLog.recordFromResult("updater", res)
            return res
        }

        val normalizedExpectedSha = normalizeSha256(expectedSha)
        if (!expectedSha.isNullOrBlank() && normalizedExpectedSha == null) {
            val res = BridgeResult.rejected(
                operation = "downloadUpdate",
                reason = "Некорректный формат SHA-256",
                code = "INVALID_SHA256",
                requestId = cleanReqId,
            )
            systemEventLog.recordFromResult("updater", res)
            return res
        }

        if (status == STATUS_DOWNLOADING || status == STATUS_VERIFYING) {
            return BridgeResult.pending(
                operation = "downloadUpdate",
                requestId = cleanReqId,
                message = "Загрузка обновления уже выполняется ($progress%)",
            )
        }

        val cleanVersion = sanitizeVersion(version)
        val fileName = "MoonDrive-$cleanVersion.apk"

        // Even a previously verified cached APK is checked again on the worker.
        cancelRequested = false
        pendingInstallAfterPermission = false
        status = STATUS_DOWNLOADING
        targetVersion = cleanVersion
        apkName = fileName
        downloadedBytes = 0L
        totalBytes = 0L
        progress = 0
        expectedSha256 = normalizedExpectedSha
        verifiedSha256 = null
        signatureMatch = null
        readyApkPath = null
        errorMessage = null
        errorCode = null
        dispatchState()

        try {
            executor.execute {
                runDownloadTask(safeUrl, cleanVersion, fileName, normalizedExpectedSha, cleanReqId)
            }
        } catch (_: RejectedExecutionException) {
            status = STATUS_ERROR
            errorCode = "UPDATER_SHUTDOWN"
            errorMessage = "Не удалось запустить загрузку обновления"
            dispatchState()
            return BridgeResult.unavailable(
                operation = "downloadUpdate",
                reason = errorMessage ?: "Сервис обновлений остановлен",
                code = "UPDATER_SHUTDOWN",
                requestId = cleanReqId,
            )
        }

        return if (cleanReqId != null) {
            BridgeResult.pending(
                operation = "downloadUpdate",
                requestId = cleanReqId,
                message = "Загрузка MoonDrive $cleanVersion…",
            )
        } else {
            BridgeResult.success(
                operation = "downloadUpdate",
                message = "Загрузка MoonDrive $cleanVersion запущена",
            )
        }
    }

    @Synchronized
    fun installDownloadedUpdate(): JSONObject {
        if (status == STATUS_DOWNLOADING || status == STATUS_VERIFYING) {
            return BridgeResult.rejected("installUpdate", "APK verification already running", "UPDATE_BUSY")
        }
        val file = getReadyApkFile() ?: return BridgeResult.rejected(
            operation = "installUpdate", reason = "Скачанный APK не найден или ещё не проверен", code = "APK_NOT_READY",
        )
        val version = targetVersion ?: "latest"
        val hash = verifiedSha256 ?: expectedSha256
        cancelRequested = false
        status = STATUS_VERIFYING
        dispatchState()
        return try {
            executor.execute {
                try {
                    if (released || cancelRequested) throw UpdateException("CANCELLED", "Загрузка отменена")
                    val actual = computeFileSha256(file)
                    if (hash == null || actual != hash) throw UpdateException("SHA256_MISMATCH", "Контрольная сумма APK изменилась")
                    val rejection = verifyArchive(file, version)
                    if (rejection != null) throw UpdateException(rejection, "APK не прошёл проверку совместимости и подписи")
                    if (released || cancelRequested) throw UpdateException("CANCELLED", "Загрузка отменена")
                    launchInstallerForFile(file, version, null)
                } catch (ex: Exception) {
                    status = STATUS_ERROR
                    errorCode = (ex as? UpdateException)?.code ?: "APK_VERIFICATION_ERROR"
                    errorMessage = ex.message ?: "Ошибка проверки APK"
                    readyApkPath = null
                    signatureMatch = null
                    dispatchState()
                }
            }
            BridgeResult.success("installUpdate", "Повторная проверка APK перед установкой")
        } catch (_: RejectedExecutionException) {
            status = STATUS_ERROR
            errorCode = "UPDATER_SHUTDOWN"
            dispatchState()
            BridgeResult.unavailable("installUpdate", "Сервис обновлений остановлен", "UPDATER_SHUTDOWN")
        }
    }

    fun cancelDownload(): JSONObject {
        if (status != STATUS_DOWNLOADING && status != STATUS_VERIFYING) {
            return BridgeResult.success(
                operation = "cancelUpdateDownload",
                message = "Активной загрузки нет",
            )
        }
        cancelRequested = true
        return BridgeResult.success(
            operation = "cancelUpdateDownload",
            message = "Отмена загрузки…",
        )
    }

    fun onHostResume() {
        if (!hostActive || released) return
        val file = getReadyApkFile()
        if (status == STATUS_NEEDS_PERMISSION && permissionManager.canRequestPackageInstalls()) {
            if (file != null && pendingInstallAfterPermission) {
                pendingInstallAfterPermission = false
                installDownloadedUpdate()
            } else {
                status = if (file != null) STATUS_READY else STATUS_IDLE
                dispatchState()
            }
        } else if (status != STATUS_IDLE) {
            dispatchState()
        }
    }

    fun release() {
        released = true
        cancelRequested = true
        executor.shutdownNow()
    }

    private fun runDownloadTask(
        initialUrl: String,
        version: String,
        fileName: String,
        expectedSha: String?,
        requestId: String?,
    ) {
        var partFile: File? = null
        try {
            if (!updatesDir.exists()) updatesDir.mkdirs()
            cleanupOldApks(keepFileName = fileName)

            val cachedCandidate = File(updatesDir, fileName)
            if (cachedCandidate.exists() && cachedCandidate.isFile && cachedCandidate.length() > 100_000L) {
                status = STATUS_VERIFYING
                dispatchState()
                val cachedSha = computeFileSha256(cachedCandidate)
                val shaOk = expectedSha == null || expectedSha.equals(cachedSha, ignoreCase = true)
                val rejected = verifyArchive(cachedCandidate, version)
                if (shaOk && rejected == null && !cancelRequested && !released) {
                    verifiedSha256 = cachedSha
                    signatureMatch = true
                    readyApkPath = cachedCandidate.absolutePath
                    downloadedBytes = cachedCandidate.length()
                    totalBytes = cachedCandidate.length()
                    progress = 100
                    val installRes = launchInstallerForFile(cachedCandidate, version, requestId)
                    if (requestId != null) eventDispatcher.dispatchOperationResult(installRes)
                    return
                } else {
                    cachedCandidate.delete()
                }
            }

            if (cancelRequested || released) throw UpdateException("CANCELLED", "Загрузка отменена")
            status = STATUS_DOWNLOADING
            dispatchState()
            partFile = File(updatesDir, "$fileName.part")
            if (partFile.exists()) partFile.delete()

            val conn = openTrustedHttpConnection(initialUrl)
            try {
                val code = conn.responseCode
                if (code !in 200..299) {
                    throw UpdateException("HTTP_$code", "Сервер вернул ошибку HTTP $code")
                }

                // contentLengthLong есть только с Android 7 (API 24): читаем заголовок напрямую
                val lenHeader = conn.getHeaderField("Content-Length")?.trim()?.toLongOrNull() ?: -1L
                if (lenHeader > MAX_APK_BYTES) {
                    throw UpdateException("APK_TOO_LARGE", "Размер файла превышает допустимый лимит")
                }
                totalBytes = if (lenHeader > 0L) lenHeader else 0L

                val digest = MessageDigest.getInstance("SHA-256")
                val buffer = ByteArray(16 * 1024)
                var totalRead = 0L
                var lastEmitAt = 0L
                var lastEmitPct = -1

                conn.inputStream.use { input ->
                    FileOutputStream(partFile).use { output ->
                        while (true) {
                            if (cancelRequested || released) {
                                throw UpdateException("CANCELLED", "Загрузка отменена")
                            }
                            val read = input.read(buffer)
                            if (read <= 0) break
                            totalRead += read
                            if (totalRead > MAX_APK_BYTES) {
                                throw UpdateException("APK_TOO_LARGE", "Размер APK превысил допустимый лимит")
                            }
                            output.write(buffer, 0, read)
                            digest.update(buffer, 0, read)
                            downloadedBytes = totalRead

                            val pct = if (totalBytes > 0L) {
                                ((totalRead * 100L) / totalBytes).toInt().coerceIn(0, 100)
                            } else {
                                0
                            }
                            progress = pct
                            val now = SystemClock.elapsedRealtime()
                            if (now - lastEmitAt >= 150L || (pct != lastEmitPct && pct % 2 == 0)) {
                                lastEmitAt = now
                                lastEmitPct = pct
                                dispatchState()
                            }
                        }
                        output.flush()
                    }
                }

                if (totalBytes > 0L && totalRead != totalBytes) {
                    throw UpdateException("APK_LENGTH_MISMATCH", "Размер APK не совпадает с Content-Length")
                }
                if (cancelRequested || released) throw UpdateException("CANCELLED", "Загрузка отменена")
                if (totalRead < 100_000L) {
                    throw UpdateException("INVALID_APK", "Скачанный файл повреждён или слишком мал")
                }

                status = STATUS_VERIFYING
                progress = 100
                dispatchState()

                val actualSha = digest.digest().joinToString("") { "%02x".format(Locale.US, it) }
                if (expectedSha != null && !expectedSha.equals(actualSha, ignoreCase = true)) {
                    throw UpdateException(
                        "SHA256_MISMATCH",
                        "Контрольная сумма SHA-256 не совпадает — установка заблокирована",
                    )
                }

                if (cachedCandidate.exists()) cachedCandidate.delete()
                if (!partFile.renameTo(cachedCandidate)) {
                    partFile.copyTo(cachedCandidate, overwrite = true)
                    partFile.delete()
                }

                val rejection = verifyArchive(cachedCandidate, version)
                if (rejection != null) {
                    cachedCandidate.delete()
                    throw UpdateException(rejection, "APK не прошёл проверку версии, Android или подписи")
                }
                if (cancelRequested || released) throw UpdateException("CANCELLED", "Загрузка отменена")
                verifiedSha256 = actualSha
                signatureMatch = true
                readyApkPath = cachedCandidate.absolutePath
                systemEventLog.record(
                    level = SystemEventLog.LEVEL_INFO,
                    category = "updater",
                    code = "APK_DOWNLOADED_VERIFIED",
                    operation = "downloadUpdate",
                    status = BridgeResult.STATUS_SUCCESS,
                    message = "APK MoonDrive $version загружен и проверен (${cachedCandidate.length() / 1024} КБ)",
                )

                val installRes = launchInstallerForFile(cachedCandidate, version, requestId)
                if (requestId != null) {
                    eventDispatcher.dispatchOperationResult(installRes)
                }
            } finally {
                conn.disconnect()
            }
        } catch (ex: UpdateException) {
            partFile?.delete()
            if (ex.code == "CANCELLED") {
                status = STATUS_IDLE
                errorCode = null
                errorMessage = null
                downloadedBytes = 0L
                totalBytes = 0L
                progress = 0
                dispatchState()
                if (requestId != null) {
                    eventDispatcher.dispatchOperationResult(
                        BridgeResult.rejected("downloadUpdate", ex.message ?: "Отменено", "CANCELLED", requestId = requestId),
                    )
                }
            } else {
                status = STATUS_ERROR
                errorCode = ex.code
                errorMessage = ex.message ?: "Ошибка загрузки обновления"
                dispatchState()
                val err = BridgeResult.error(
                    operation = "downloadUpdate",
                    reason = errorMessage ?: "Ошибка загрузки",
                    code = ex.code,
                    requestId = requestId,
                )
                systemEventLog.recordFromResult("updater", err)
                if (requestId != null) eventDispatcher.dispatchOperationResult(err)
            }
        } catch (ex: Exception) {
            partFile?.delete()
            status = STATUS_ERROR
            errorCode = "DOWNLOAD_ERROR"
            errorMessage = ex.message ?: "Ошибка сети при скачивании APK"
            dispatchState()
            val err = BridgeResult.error(
                operation = "downloadUpdate",
                reason = errorMessage ?: "Ошибка сети",
                code = "DOWNLOAD_ERROR",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("updater", err)
            if (requestId != null) eventDispatcher.dispatchOperationResult(err)
        }
    }

    private fun openTrustedHttpConnection(startUrl: String): HttpURLConnection {
        var currentUrl = startUrl
        var redirects = 0
        while (redirects <= MAX_REDIRECTS) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 15_000
                readTimeout = 60_000
                setRequestProperty("Accept-Encoding", "identity")
                setRequestProperty("User-Agent", "MoonDrive-Android-Updater/1.0")
                setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*")
            }
            val code = conn.responseCode
            if (code in 300..399) {
                val location = conn.getHeaderField("Location")?.trim()
                conn.disconnect()
                if (location.isNullOrEmpty()) {
                    throw UpdateException("INVALID_REDIRECT", "Пустой редирект при загрузке APK")
                }
                val resolved = URL(URL(currentUrl), location).toString()
                val trustedRedirect = validateTrustedApkUrl(resolved)
                    ?: throw UpdateException("UNTRUSTED_REDIRECT", "Заблокирован переход на недоверенный URL")
                currentUrl = trustedRedirect
                redirects++
                continue
            }
            return conn
        }
        throw UpdateException("TOO_MANY_REDIRECTS", "Слишком много перенаправлений при загрузке APK")
    }

    private fun launchInstallerForFile(
        file: File,
        version: String,
        requestId: String?,
    ): JSONObject {
        if (released || cancelRequested) return BridgeResult.rejected("installUpdate", "Загрузка отменена", "CANCELLED", requestId = requestId)
        if (!file.exists() || !file.isFile) {
            status = STATUS_ERROR
            errorCode = "APK_NOT_FOUND"
            errorMessage = "Файл обновления не найден"
            dispatchState()
            return BridgeResult.error("installUpdate", errorMessage!!, "APK_NOT_FOUND", requestId = requestId)
        }

        if (!hostActive) {
            status = STATUS_READY
            pendingInstallAfterPermission = false
            dispatchState()
            return BridgeResult.success("installUpdate", "APK проверен, установка доступна после пробуждения", requestId = requestId)
        }
        if (!permissionManager.canRequestPackageInstalls()) {
            status = STATUS_NEEDS_PERMISSION
            pendingInstallAfterPermission = true
            errorCode = null
            errorMessage = null
            dispatchState()
            mainHandler.post {
                if (!released && hostActive) {
                    onOpenInstallPermissionSettings(null)
                }
            }
            return BridgeResult.rejected(
                operation = "installUpdate",
                reason = "Разрешите установку обновлений для MoonDrive в настройках Android",
                code = "INSTALL_PERMISSION_REQUIRED",
                extra = mapOf("openedSettings" to true, "needsPermission" to true),
                requestId = requestId,
            )
        }

        return try {
            val uri = FileProvider.getUriForFile(
                appContext,
                "${appContext.packageName}.fileprovider",
                file,
            )
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true)
            }
            val chooser = if (viewIntent.resolveActivity(appContext.packageManager) != null) {
                viewIntent
            } else {
                @Suppress("DEPRECATION")
                Intent(Intent.ACTION_INSTALL_PACKAGE).apply {
                    data = uri
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true)
                }
            }
            appContext.startActivity(chooser)
            status = STATUS_INSTALLING
            pendingInstallAfterPermission = false
            errorCode = null
            errorMessage = null
            dispatchState()
            val res = BridgeResult.success(
                operation = "installUpdate",
                message = "Запущен системный установщик MoonDrive $version",
                extra = mapOf("version" to version, "apkName" to file.name),
                requestId = requestId,
            )
            systemEventLog.recordFromResult("updater", res)
            res
        } catch (ex: Exception) {
            status = STATUS_READY
            errorCode = "INSTALL_LAUNCH_ERROR"
            errorMessage = ex.message ?: "Не удалось открыть системный установщик APK"
            dispatchState()
            val err = BridgeResult.error(
                operation = "installUpdate",
                reason = errorMessage!!,
                code = "INSTALL_LAUNCH_ERROR",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("updater", err)
            err
        }
    }

    /**
     * Паттерн StradaOS verifyApk: проверяем совпадение packageName и сертификатов подписи с установленным пакетом.
     * Возвращает код отказа либо null, если метаданные APK прошли проверку.
     */
    @Suppress("DEPRECATION")
    private fun verifyArchive(file: File, version: String): String? {
        return try {
            val pm = appContext.packageManager
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES
                else PackageManager.GET_SIGNATURES
            val archive = pm.getPackageArchiveInfo(file.absolutePath, flags) ?: return "INVALID_APK"
            if(archive.applicationInfo==null)return "INVALID_APK"
            val abis=java.util.zip.ZipFile(file).use{zip->
                val result=HashSet<String>();val entries=zip.entries()
                while(entries.hasMoreElements()){
                    val name=entries.nextElement().name
                    if(name.startsWith("lib/")&&name.endsWith(".so")){
                        val parts=name.split('/')
                        if(parts.size==3&&parts[1].isNotBlank())result.add(parts[1])
                    }
                }
                result
            }
            if(!ApkCompatibilityPolicy.abiCompatible(abis,Build.SUPPORTED_ABIS.toSet()))return "APK_ABI_INCOMPATIBLE"
            val installed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
                pm.getPackageInfo(appContext.packageName, PackageManager.PackageInfoFlags.of(flags.toLong()))
                else pm.getPackageInfo(appContext.packageName, flags)
            fun versionCode(info: PackageInfo): Long =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()
            val minSdk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) archive.applicationInfo?.minSdkVersion else null
            ApkCompatibilityPolicy.rejection(appContext.packageName, archive.packageName,
                versionCode(installed), versionCode(archive), version, archive.versionName, minSdk,
                Build.VERSION.SDK_INT, extractSignerHashes(installed), extractSignerHashes(archive))
        } catch (_: Exception) {
            "APK_VERIFICATION_ERROR"
        }
    }

    private fun extractSignerHashes(info: PackageInfo): Set<String> {
        val result = HashSet<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signingInfo = info.signingInfo
            val signers = if (signingInfo != null) {
                signingInfo.apkContentsSigners
            } else {
                null
            }
            signers?.forEach { sig ->
                result.add(sha256Hex(sig.toByteArray()))
            }
        }
        if (result.isEmpty()) {
            @Suppress("DEPRECATION")
            info.signatures?.forEach { sig ->
                result.add(sha256Hex(sig.toByteArray()))
            }
        }
        return result
    }

    private fun computeFileSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buf = ByteArray(16 * 1024)
        FileInputStream(file).use { input ->
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(Locale.US, it) }
    }

    private fun sha256Hex(bytes: ByteArray): String {
        return MessageDigest.getInstance("SHA-256")
            .digest(bytes)
            .joinToString("") { "%02x".format(Locale.US, it) }
    }

    private fun getReadyApkFile(): File? {
        val path = readyApkPath ?: return null
        val f = File(path)
        return if (f.exists() && f.isFile && f.length() > 100_000L) f else null
    }

    private fun cleanupOldApks(keepFileName: String) {
        try {
            updatesDir.listFiles()?.forEach { child ->
                if (child.isFile && child.name != keepFileName && !child.name.endsWith(".part")) {
                    child.delete()
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun dispatchState() {
        if (trustedOriginFlag() && !released) {
            eventDispatcher.dispatch(EVENT_APP_UPDATE, getStateJson())
        }
    }

    private fun validateTrustedApkUrl(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty() || trimmed.any { it == '\r' || it == '\n' || it == '\t' }) return null
        val parsed = try {
            Uri.parse(trimmed)
        } catch (_: Exception) {
            return null
        }
        if (!parsed.scheme.equals("https", ignoreCase = true)) return null
        if (!parsed.userInfo.isNullOrEmpty()) return null
        val host = parsed.host?.lowercase(Locale.US).orEmpty()
        val path = parsed.encodedPath.orEmpty()
        if (host == "github.com" && path.lowercase(Locale.US).startsWith("/codenameskif/moondrive/releases/download/")) {
            return parsed.toString()
        }
        if (host == "api.github.com" && path.lowercase(Locale.US).startsWith("/repos/codenameskif/moondrive/releases/assets/")) {
            return parsed.toString()
        }
        if ((host == "objects.githubusercontent.com" || host == "release-assets.githubusercontent.com") && path.length > 1) {
            return parsed.toString()
        }
        return null
    }

    private fun normalizeSha256(raw: String?): String? {
        val trimmed = raw?.trim()?.removePrefix("sha256:")?.removePrefix("SHA256:")?.trim().orEmpty()
        return if (SHA256_REGEX.matches(trimmed)) trimmed.lowercase(Locale.US) else null
    }

    private fun sanitizeVersion(raw: String?): String {
        val clean = raw?.trim().orEmpty().replace(Regex("[^A-Za-z0-9._-]"), "_")
        return clean.ifEmpty { "latest" }.take(32)
    }

    private class UpdateException(val code: String, message: String) : Exception(message)

    companion object {
        const val EVENT_APP_UPDATE = "moondrive:update"

        const val STATUS_IDLE = "idle"
        const val STATUS_DOWNLOADING = "downloading"
        const val STATUS_VERIFYING = "verifying"
        const val STATUS_READY = "ready"
        const val STATUS_NEEDS_PERMISSION = "needs_permission"
        const val STATUS_INSTALLING = "installing"
        const val STATUS_ERROR = "error"

        private const val MAX_REDIRECTS = 6
        private const val MAX_APK_BYTES = 120L * 1024L * 1024L
        private val SHA256_REGEX = Regex("^[a-fA-F0-9]{64}$")
    }
}
