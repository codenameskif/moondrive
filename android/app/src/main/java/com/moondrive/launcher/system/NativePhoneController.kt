package com.moondrive.launcher.system

import android.Manifest
import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.CallLog
import android.provider.ContactsContract
import android.telecom.TelecomManager
import android.telephony.TelephonyManager
import android.view.KeyEvent
import androidx.core.content.ContextCompat
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Нативный контроллер телефонии (Dialer, TelecomManager, ContactsContract, CallLog):
 * - исходящие вызовы (ACTION_CALL с откатом на ACTION_DIAL);
 * - ответ/сброс входящего или активного вызова (TelecomManager / fallback);
 * - чтение контактов и журнала вызовов Android (с учётом runtime-разрешений);
 * - прослушивание TelephonyManager.ACTION_PHONE_STATE_CHANGED и отправка событий "moondrive:phone".
 */
class NativePhoneController(
    context: Context,
    private val permissionManager: PermissionManager,
    private val eventDispatcher: NativeEventDispatcher,
    private val systemEventLog: SystemEventLog,
) {
    private val appContext = context.applicationContext

    @Volatile
    private var receiverRegistered = false

    @Volatile
    private var currentCallState: String = "idle"

    @Volatile
    private var currentCallNumber: String? = null

    @Volatile
    private var currentCallName: String? = null

    private val phoneStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            if (intent?.action != TelephonyManager.ACTION_PHONE_STATE_CHANGED) return
            val stateExtra = intent.getStringExtra(TelephonyManager.EXTRA_STATE) ?: return
            @Suppress("DEPRECATION")
            val rawIncoming = intent.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER)
            handleTelephonyStateChange(stateExtra, rawIncoming)
        }
    }

    fun start() {
        if (!receiverRegistered) {
            val filter = IntentFilter(TelephonyManager.ACTION_PHONE_STATE_CHANGED)
            ContextCompat.registerReceiver(
                appContext,
                phoneStateReceiver,
                filter,
                ContextCompat.RECEIVER_EXPORTED,
            )
            receiverRegistered = true
        }
        syncCurrentCallState(dispatchEvent = false)
    }

    fun release() {
        if (receiverRegistered) {
            try {
                appContext.unregisterReceiver(phoneStateReceiver)
            } catch (_: IllegalArgumentException) {
            }
            receiverRegistered = false
        }
    }

    fun refreshOnResume() {
        syncCurrentCallState(dispatchEvent = true)
    }

    fun isAvailable(): Boolean {
        val pm = appContext.packageManager
        return pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY) ||
            hasResolvableIntent(Intent(Intent.ACTION_DIAL, Uri.parse("tel:123"))) ||
            permissionManager.isGranted(PermissionManager.KEY_PHONE)
    }

    @SuppressLint("MissingPermission")
    fun isInCall(): Boolean {
        if (currentCallState != "idle") return true
        if (!hasPermission(Manifest.permission.READ_PHONE_STATE)) return false
        return try {
            val telecom = appContext.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
            @Suppress("DEPRECATION")
            val telecomBusy = telecom?.isInCall == true
            val telephony = appContext.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
            val callState = telephony?.callState ?: TelephonyManager.CALL_STATE_IDLE
            telecomBusy || callState != TelephonyManager.CALL_STATE_IDLE
        } catch (_: Exception) {
            false
        }
    }

    fun getPhoneStateJson(): JSONObject {
        syncCurrentCallState(dispatchEvent = false)
        return JSONObject().apply {
            put("state", currentCallState)
            if (!currentCallNumber.isNullOrBlank()) put("number", currentCallNumber)
            if (!currentCallName.isNullOrBlank()) put("name", currentCallName)
            put("available", isAvailable())
            put("permissionGranted", permissionManager.isGranted(PermissionManager.KEY_PHONE))
        }
    }

    fun dial(rawNumber: String?): JSONObject {
        val cleaned = sanitizeDialNumber(rawNumber)
        if (cleaned.isEmpty()) {
            val res = BridgeResult.rejected(
                operation = "dial",
                reason = "Некорректный или пустой номер телефона",
                code = "INVALID_PHONE_NUMBER",
            )
            systemEventLog.recordFromResult("phone", res)
            return res
        }

        val telUri = Uri.fromParts("tel", cleaned, null)
        val hasCallPermission = hasPermission(Manifest.permission.CALL_PHONE)

        if (hasCallPermission) {
            val callIntent = Intent(Intent.ACTION_CALL, telUri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (hasResolvableIntent(callIntent)) {
                try {
                    appContext.startActivity(callIntent)
                    currentCallState = "dialing"
                    currentCallNumber = cleaned
                    currentCallName = lookupContactName(cleaned)
                    dispatchPhoneStateEvent(includeLists = false)
                    val ok = BridgeResult.success(
                        operation = "dial",
                        message = "Выполняется набор $cleaned",
                        extra = mapOf("number" to cleaned, "mode" to "call"),
                    )
                    systemEventLog.recordFromResult("phone", ok)
                    return ok
                } catch (ex: SecurityException) {
                    // Fall through to ACTION_DIAL below
                } catch (ex: Exception) {
                    val err = BridgeResult.error(
                        operation = "dial",
                        reason = maskPhoneDigitsInText(ex.message) ?: "Ошибка совершения вызова",
                        code = "DIAL_CALL_FAILED",
                    )
                    systemEventLog.recordFromResult("phone", err)
                    return err
                }
            }
        }

        val dialIntent = Intent(Intent.ACTION_DIAL, telUri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return if (hasResolvableIntent(dialIntent)) {
            try {
                appContext.startActivity(dialIntent)
                val msg = if (hasCallPermission) {
                    "Открыта системная звонилка для номера $cleaned"
                } else {
                    "Нет разрешения CALL_PHONE — открыт системный набор номера $cleaned"
                }
                val res = BridgeResult.success(
                    operation = "dial",
                    message = msg,
                    extra = mapOf("number" to cleaned, "mode" to "dial"),
                )
                systemEventLog.recordFromResult("phone", res)
                res
            } catch (ex: Exception) {
                val err = BridgeResult.error(
                    operation = "dial",
                    reason = maskPhoneDigitsInText(ex.message) ?: "Не удалось открыть системную звонилку",
                    code = "DIAL_INTENT_ERROR",
                )
                systemEventLog.recordFromResult("phone", err)
                err
            }
        } else {
            val unavailable = BridgeResult.unavailable(
                operation = "dial",
                reason = "На устройстве нет системного приложения телефона для вызова $cleaned",
                code = "PHONE_APP_UNAVAILABLE",
            )
            systemEventLog.recordFromResult("phone", unavailable)
            unavailable
        }
    }

    @SuppressLint("MissingPermission")
    fun answerCall(): JSONObject {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!hasPermission(Manifest.permission.ANSWER_PHONE_CALLS)) {
                val res = BridgeResult.rejected(
                    operation = "answerCall",
                    reason = "Нет разрешения ANSWER_PHONE_CALLS для ответа на вызов",
                    code = "PHONE_PERMISSION_DENIED",
                )
                systemEventLog.recordFromResult("phone", res)
                return res
            }
            val telecom = appContext.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
            if (telecom != null) {
                return try {
                    @Suppress("DEPRECATION")
                    telecom.acceptRingingCall()
                    currentCallState = "active"
                    dispatchPhoneStateEvent(includeLists = false)
                    val ok = BridgeResult.success(
                        operation = "answerCall",
                        message = "Входящий вызов принят",
                    )
                    systemEventLog.recordFromResult("phone", ok)
                    ok
                } catch (ex: Exception) {
                    val err = BridgeResult.error(
                        operation = "answerCall",
                        reason = ex.message ?: "Не удалось принять вызов через TelecomManager",
                        code = "ANSWER_CALL_FAILED",
                    )
                    systemEventLog.recordFromResult("phone", err)
                    err
                }
            }
        }

        // Android 6.0 - 7.1 fallback via headset hook media key dispatch
        return try {
            val am = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            if (am == null) {
                val unavail = BridgeResult.unavailable(
                    operation = "answerCall",
                    reason = "Сервис телефонии недоступен",
                    code = "PHONE_SERVICE_UNAVAILABLE",
                )
                systemEventLog.recordFromResult("phone", unavail)
                return unavail
            }
            am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_HEADSETHOOK))
            am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_HEADSETHOOK))
            val ok = BridgeResult.success(
                operation = "answerCall",
                message = "Отправлен сигнал ответа на вызов",
            )
            systemEventLog.recordFromResult("phone", ok)
            ok
        } catch (ex: Exception) {
            val err = BridgeResult.error(
                operation = "answerCall",
                reason = ex.message ?: "Не удалось ответить на вызов",
                code = "ANSWER_CALL_FAILED",
            )
            systemEventLog.recordFromResult("phone", err)
            err
        }
    }

    // SoonBlockedPrivateApi: рефлексия ниже выполняется только на Android 6–8.1 (API < 28),
    // где системный TelecomManager.endCall() недоступен; на новых версиях она не вызывается.
    @SuppressLint("MissingPermission", "SoonBlockedPrivateApi")
    fun endCall(): JSONObject {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (!hasPermission(Manifest.permission.ANSWER_PHONE_CALLS)) {
                val res = BridgeResult.rejected(
                    operation = "endCall",
                    reason = "Нет разрешения ANSWER_PHONE_CALLS для завершения вызова",
                    code = "PHONE_PERMISSION_DENIED",
                )
                systemEventLog.recordFromResult("phone", res)
                return res
            }
            val telecom = appContext.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
            if (telecom != null) {
                return try {
                    @Suppress("DEPRECATION")
                    val ended = telecom.endCall()
                    currentCallState = "idle"
                    currentCallNumber = null
                    currentCallName = null
                    dispatchPhoneStateEvent(includeLists = true)
                    val res = if (ended) {
                        BridgeResult.success("endCall", "Вызов завершён")
                    } else {
                        BridgeResult.unavailable(
                            operation = "endCall",
                            reason = "Нет активного вызова или прошивка отклонила завершение",
                            code = "END_CALL_NOT_ACTIVE",
                        )
                    }
                    systemEventLog.recordFromResult("phone", res)
                    res
                } catch (ex: Exception) {
                    val err = BridgeResult.error(
                        operation = "endCall",
                        reason = ex.message ?: "Ошибка завершения вызова",
                        code = "END_CALL_FAILED",
                    )
                    systemEventLog.recordFromResult("phone", err)
                    err
                }
            }
        }

        // Legacy Android 6.0 - 8.1 reflection fallback for ITelephony.endCall()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val res = BridgeResult.unavailable(
                operation = "endCall",
                reason = "Завершение вызова недоступно на этой прошивке",
                code = "END_CALL_UNSUPPORTED",
            )
            systemEventLog.recordFromResult("phone", res)
            return res
        }
        return try {
            val tm = appContext.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
            val getITelephony = tm?.javaClass?.getDeclaredMethod("getITelephony")?.apply {
                isAccessible = true
            }
            val telephonyService = getITelephony?.invoke(tm)
            val endCallMethod = telephonyService?.javaClass?.getDeclaredMethod("endCall")
            val ended = (endCallMethod?.invoke(telephonyService) as? Boolean) == true
            currentCallState = "idle"
            currentCallNumber = null
            currentCallName = null
            dispatchPhoneStateEvent(includeLists = true)
            val res = if (ended) {
                BridgeResult.success("endCall", "Вызов завершён")
            } else {
                BridgeResult.unavailable(
                    operation = "endCall",
                    reason = "Сброс вызова недоступен на этой версии Android без системной роли звонилки",
                    code = "END_CALL_UNSUPPORTED",
                )
            }
            systemEventLog.recordFromResult("phone", res)
            res
        } catch (ex: Exception) {
            val res = BridgeResult.unavailable(
                operation = "endCall",
                reason = ex.message ?: "Завершение вызова недоступно на этой прошивке",
                code = "END_CALL_UNSUPPORTED",
            )
            systemEventLog.recordFromResult("phone", res)
            res
        }
    }

    fun getContactsArray(limit: Int = 250): JSONArray {
        val result = JSONArray()
        if (!hasPermission(Manifest.permission.READ_CONTACTS)) return result

        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone._ID,
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY,
            ContactsContract.CommonDataKinds.Phone.NUMBER,
            ContactsContract.CommonDataKinds.Phone.STARRED,
        )
        val sortOrder = "${ContactsContract.CommonDataKinds.Phone.STARRED} DESC, ${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY} ASC"
        val seenNumbers = HashSet<String>()

        try {
            appContext.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                projection,
                null,
                null,
                sortOrder,
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone._ID)
                val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY)
                val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                val starIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.STARRED)

                while (cursor.moveToNext() && result.length() < limit) {
                    val rawNumber = if (numIdx >= 0) cursor.getString(numIdx)?.trim().orEmpty() else ""
                    if (rawNumber.isEmpty()) continue
                    val normalized = normalizeDedupKey(rawNumber)
                    if (!seenNumbers.add(normalized)) continue

                    val name = if (nameIdx >= 0) cursor.getString(nameIdx)?.trim().orEmpty() else ""
                    val id = if (idIdx >= 0) "ct-${cursor.getLong(idIdx)}" else "ct-${result.length()}"
                    val favorite = starIdx >= 0 && cursor.getInt(starIdx) == 1

                    result.put(
                        JSONObject().apply {
                            put("id", id)
                            put("name", name.ifEmpty { rawNumber })
                            put("number", rawNumber)
                            put("favorite", favorite)
                        },
                    )
                }
            }
        } catch (ex: Exception) {
            systemEventLog.record(
                level = SystemEventLog.LEVEL_WARN,
                category = "phone",
                code = "CONTACTS_QUERY_ERROR",
                operation = "getContacts",
                status = BridgeResult.STATUS_ERROR,
                message = maskPhoneDigitsInText(ex.message) ?: "Ошибка чтения контактов Android",
            )
        }
        return result
    }

    fun getCallLogsArray(limit: Int = 60): JSONArray {
        val result = JSONArray()
        if (!hasPermission(Manifest.permission.READ_CALL_LOG)) return result

        val projection = arrayOf(
            CallLog.Calls._ID,
            CallLog.Calls.CACHED_NAME,
            CallLog.Calls.NUMBER,
            CallLog.Calls.DATE,
            CallLog.Calls.TYPE,
        )
        val sortOrder = "${CallLog.Calls.DATE} DESC"

        try {
            appContext.contentResolver.query(
                CallLog.Calls.CONTENT_URI,
                projection,
                null,
                null,
                sortOrder,
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndex(CallLog.Calls._ID)
                val nameIdx = cursor.getColumnIndex(CallLog.Calls.CACHED_NAME)
                val numIdx = cursor.getColumnIndex(CallLog.Calls.NUMBER)
                val dateIdx = cursor.getColumnIndex(CallLog.Calls.DATE)
                val typeIdx = cursor.getColumnIndex(CallLog.Calls.TYPE)

                while (cursor.moveToNext() && result.length() < limit) {
                    val number = if (numIdx >= 0) cursor.getString(numIdx)?.trim().orEmpty() else ""
                    if (number.isEmpty()) continue
                    val cachedName = if (nameIdx >= 0) cursor.getString(nameIdx)?.trim().orEmpty() else ""
                    val id = if (idIdx >= 0) "call-${cursor.getLong(idIdx)}" else "call-${result.length()}"
                    val dateMs = if (dateIdx >= 0) cursor.getLong(dateIdx) else 0L
                    val callType = if (typeIdx >= 0) cursor.getInt(typeIdx) else CallLog.Calls.OUTGOING_TYPE

                    val direction = when (callType) {
                        CallLog.Calls.INCOMING_TYPE -> "incoming"
                        CallLog.Calls.MISSED_TYPE, CallLog.Calls.REJECTED_TYPE -> "missed"
                        else -> "outgoing"
                    }

                    result.put(
                        JSONObject().apply {
                            put("id", id)
                            put("name", cachedName.ifEmpty { number })
                            put("number", number)
                            put("time", formatCallTime(dateMs))
                            put("direction", direction)
                        },
                    )
                }
            }
        } catch (ex: Exception) {
            systemEventLog.record(
                level = SystemEventLog.LEVEL_WARN,
                category = "phone",
                code = "CALL_LOG_QUERY_ERROR",
                operation = "getCallLogs",
                status = BridgeResult.STATUS_ERROR,
                message = maskPhoneDigitsInText(ex.message) ?: "Ошибка чтения журнала вызовов Android",
            )
        }
        return result
    }

    fun syncPhone(): JSONObject {
        val hasContacts = hasPermission(Manifest.permission.READ_CONTACTS)
        val hasCallLogs = hasPermission(Manifest.permission.READ_CALL_LOG)
        if (!hasContacts && !hasCallLogs) {
            val res = BridgeResult.rejected(
                operation = "syncPhone",
                reason = "Нет разрешений READ_CONTACTS и READ_CALL_LOG — выдайте доступ «Телефон и контакты»",
                code = "PHONE_PERMISSION_DENIED",
            )
            systemEventLog.recordFromResult("phone", res)
            return res
        }

        val contacts = getContactsArray()
        val callLogs = getCallLogsArray()
        dispatchPhoneStateEvent(includeLists = true, contactsOverride = contacts, callLogsOverride = callLogs)

        val summaryMsg = "Синхронизировано: ${contacts.length()} контактов, ${callLogs.length()} вызовов"
        val res = BridgeResult.success(
            operation = "syncPhone",
            message = summaryMsg,
            extra = mapOf(
                "contactsCount" to contacts.length(),
                "callLogsCount" to callLogs.length(),
                "contacts" to contacts,
                "callLogs" to callLogs,
            ),
        )
        val logSummary = BridgeResult.success(
            operation = "syncPhone",
            message = summaryMsg,
            extra = mapOf(
                "contactsCount" to contacts.length(),
                "callLogsCount" to callLogs.length(),
            ),
        )
        systemEventLog.recordFromResult("phone", logSummary)
        return res
    }

    private fun handleTelephonyStateChange(stateExtra: String, rawNumber: String?) {
        val mapped = when (stateExtra) {
            TelephonyManager.EXTRA_STATE_RINGING -> "ringing"
            TelephonyManager.EXTRA_STATE_OFFHOOK ->
                if (currentCallState == "dialing") "dialing" else "active"
            else -> "idle"
        }

        if (!rawNumber.isNullOrBlank()) {
            currentCallNumber = rawNumber.trim()
            currentCallName = lookupContactName(rawNumber.trim())
        } else if (mapped == "idle") {
            currentCallNumber = null
            currentCallName = null
        }

        currentCallState = mapped
        dispatchPhoneStateEvent(includeLists = mapped == "idle")
    }

    @SuppressLint("MissingPermission")
    private fun syncCurrentCallState(dispatchEvent: Boolean) {
        if (!hasPermission(Manifest.permission.READ_PHONE_STATE)) return
        val nextState = try {
            val telephony = appContext.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
            @Suppress("DEPRECATION")
            when (telephony?.callState) {
                TelephonyManager.CALL_STATE_RINGING -> "ringing"
                TelephonyManager.CALL_STATE_OFFHOOK ->
                    if (currentCallState == "dialing") "dialing" else "active"
                else -> "idle"
            }
        } catch (_: Exception) {
            currentCallState
        }

        val changed = nextState != currentCallState
        currentCallState = nextState
        if (nextState == "idle") {
            currentCallNumber = null
            currentCallName = null
        }
        if (dispatchEvent && changed) {
            dispatchPhoneStateEvent(includeLists = nextState == "idle")
        }
    }

    private fun dispatchPhoneStateEvent(
        includeLists: Boolean,
        contactsOverride: JSONArray? = null,
        callLogsOverride: JSONArray? = null,
    ) {
        val payload = JSONObject().apply {
            put("state", currentCallState)
            if (!currentCallNumber.isNullOrBlank()) put("number", currentCallNumber)
            if (!currentCallName.isNullOrBlank()) put("name", currentCallName)
            if (includeLists) {
                val contacts = contactsOverride ?: getContactsArray()
                val logs = callLogsOverride ?: getCallLogsArray()
                if (hasPermission(Manifest.permission.READ_CONTACTS)) {
                    put("contacts", contacts)
                }
                if (hasPermission(Manifest.permission.READ_CALL_LOG)) {
                    put("callLogs", logs)
                }
            }
        }
        eventDispatcher.dispatch("moondrive:phone", payload)
    }

    private fun lookupContactName(number: String): String? {
        if (!hasPermission(Manifest.permission.READ_CONTACTS)) return null
        return try {
            val lookupUri = Uri.withAppendedPath(
                ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
                Uri.encode(number),
            )
            appContext.contentResolver.query(
                lookupUri,
                arrayOf(ContactsContract.PhoneLookup.DISPLAY_NAME),
                null,
                null,
                null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    cursor.getString(0)?.trim()?.takeIf { it.isNotEmpty() }
                } else {
                    null
                }
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun formatCallTime(epochMs: Long): String {
        if (epochMs <= 0L) return ""
        val targetCal = Calendar.getInstance().apply { timeInMillis = epochMs }
        val nowCal = Calendar.getInstance()
        val sameDay = targetCal.get(Calendar.YEAR) == nowCal.get(Calendar.YEAR) &&
            targetCal.get(Calendar.DAY_OF_YEAR) == nowCal.get(Calendar.DAY_OF_YEAR)
        val pattern = if (sameDay) "HH:mm" else "dd.MM HH:mm"
        return SimpleDateFormat(pattern, Locale.getDefault()).format(Date(epochMs))
    }

    private fun sanitizeDialNumber(raw: String?): String {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return ""
        val sb = StringBuilder()
        trimmed.forEachIndexed { idx, ch ->
            when {
                ch in '0'..'9' || ch == '*' || ch == '#' -> sb.append(ch)
                ch == '+' && idx == 0 -> sb.append(ch)
            }
        }
        val out = sb.toString()
        return if (out.length in 1..24) out else ""
    }

    private fun normalizeDedupKey(raw: String): String {
        val digits = raw.filter { it in '0'..'9' }
        return if (digits.length >= 7) digits.takeLast(10) else raw.trim()
    }

    private fun maskPhoneNumber(raw: String?): String {
        val digits = raw?.filter { it.isDigit() }.orEmpty()
        if (digits.length <= 3) return "***"
        return "***${digits.takeLast(3)}"
    }

    private fun maskPhoneDigitsInText(text: String?): String? {
        if (text.isNullOrBlank()) return text
        return PHONE_IN_TEXT_REGEX.replace(text) { match -> maskPhoneNumber(match.value) }
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(appContext, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasResolvableIntent(intent: Intent): Boolean {
        return appContext.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY) != null
    }

    companion object {
        private val PHONE_IN_TEXT_REGEX = Regex("\\+?[0-9][0-9\\s\\-()]{2,}[0-9]")
    }
}
