package com.moondrive.launcher.storage

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** App-private, encrypted credential. Never part of the launcher profile or diagnostics. */
class TomTomCredentialStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("moondrive_tomtom_credential", Context.MODE_PRIVATE)
    private val alias = "moondrive.tomtom.credential.v1"

    private fun key(create: Boolean): SecretKey? {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = store.getKey(alias, null) as? SecretKey
        if (existing != null || !create) return existing
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(128)
                .build())
        }.generateKey()
    }

    @Synchronized fun read(): String? = try {
        val encoded = prefs.getString("encrypted", null)
        if (encoded == null) null else {
            val parts = encoded.split(':')
            val secret = key(false)
            if (parts.size != 2 || secret == null) null else {
                val iv = Base64.decode(parts[0], Base64.NO_WRAP)
                val data = Base64.decode(parts[1], Base64.NO_WRAP)
                if (iv.size != 12 || data.size !in 17..272) null else {
                    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                    cipher.init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(128, iv))
                    String(cipher.doFinal(data), Charsets.UTF_8).takeIf { valid(it) }
                }
            }
        }
    } catch (_: Exception) { null }

    @Synchronized fun save(value: String): Boolean = try {
        if (value.isEmpty()) {
            prefs.edit().remove("encrypted").commit()
        } else if (!valid(value)) false else {
            val secret = key(true)
            if (secret == null) false else {
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.ENCRYPT_MODE, secret)
                val data = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
                val encoded = Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" +
                    Base64.encodeToString(data, Base64.NO_WRAP)
                prefs.edit().putString("encrypted", encoded).commit()
            }
        }
    } catch (_: Exception) { false }

    private fun valid(value: String): Boolean = value.length in 8..256 && value.all {
        it in 'A'..'Z' || it in 'a'..'z' || it in '0'..'9' || it == '_' || it == '-' || it == '.'
    }
}
