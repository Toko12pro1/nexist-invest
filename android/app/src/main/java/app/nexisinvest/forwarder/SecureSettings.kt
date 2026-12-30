package app.nexisinvest.forwarder

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.util.UUID

/**
 * The owner's server address, shared secret, device id, sender allowlist and SIM country.
 *
 * Stored in [EncryptedSharedPreferences] (AES-256, key held in the Android keystore). The secret
 * is never hardcoded, logged or committed — the site hands it over when the phone is paired
 * (QR code or typed code), or the owner types it under Advanced.
 *
 * Named SecureSettings, not Settings, so it never collides with `android.provider.Settings`.
 */
class SecureSettings private constructor(
    private val prefs: SharedPreferences,
    /** False only if the keystore refused to work and we fell back to plain storage. */
    val encrypted: Boolean
) {

    // Pre-filled with the live site, so a fresh install only needs the shared secret.
    var serverUrl: String
        get() = prefs.getString(KEY_SERVER_URL, null).takeUnless { it.isNullOrBlank() } ?: DEFAULT_SERVER_URL
        set(value) {
            prefs.edit().putString(KEY_SERVER_URL, value.trim()).apply()
        }

    var sharedSecret: String
        get() = prefs.getString(KEY_SHARED_SECRET, "").orEmpty()
        set(value) {
            prefs.edit().putString(KEY_SHARED_SECRET, value.trim()).apply()
        }

    var senderAllowlistRaw: String
        get() = prefs.getString(KEY_ALLOWLIST, "").orEmpty()
        set(value) {
            prefs.edit().putString(KEY_ALLOWLIST, value.trim()).apply()
        }

    val senderAllowlist: List<String>
        get() = SenderAllowlist.parse(senderAllowlistRaw)

    /** ISO code of the country of this SIM (one of [Countries.CFA]); "CM" until changed. */
    var country: String
        get() = Countries.normalize(prefs.getString(KEY_COUNTRY, null))
        set(value) {
            prefs.edit().putString(KEY_COUNTRY, Countries.normalize(value)).apply()
        }

    /** False until a country has been saved (by the owner, or from the SIM at pairing). */
    val hasCountry: Boolean
        get() = prefs.contains(KEY_COUNTRY)

    /** A random UUID created once, on first read, and kept for the life of the install. */
    val deviceId: String
        get() {
            val existing = prefs.getString(KEY_DEVICE_ID, null)
            if (!existing.isNullOrBlank()) return existing
            val generated = UUID.randomUUID().toString()
            // commit(), not apply(): the workers may read this immediately afterwards.
            prefs.edit().putString(KEY_DEVICE_ID, generated).commit()
            return generated
        }

    val isConfigured: Boolean
        get() = serverUrl.isNotBlank() && sharedSecret.isNotBlank()

    companion object {
        private const val PREFS_NAME = "nexis_forwarder_secure"
        private const val PREFS_NAME_FALLBACK = "nexis_forwarder_fallback"

        /**
         * The built-in production site: used for a code typed by hand (a QR code carries its
         * own address). The ONLY place it is written; change it under Advanced when hosting moves.
         */
        const val DEFAULT_SERVER_URL = "https://nexist-invest.vercel.app"
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_SHARED_SECRET = "shared_secret"
        private const val KEY_ALLOWLIST = "sender_allowlist"
        private const val KEY_COUNTRY = "sim_country"
        private const val KEY_DEVICE_ID = "device_id"

        @Volatile
        private var instance: SecureSettings? = null

        fun get(context: Context): SecureSettings {
            val cached = instance
            if (cached != null) return cached
            return synchronized(this) {
                instance ?: create(context.applicationContext).also { instance = it }
            }
        }

        private fun create(appContext: Context): SecureSettings = try {
            SecureSettings(encryptedPrefs(appContext), encrypted = true)
        } catch (first: Exception) {
            // A corrupted keyset (the usual cause, e.g. after a restore) cannot be read back.
            // Drop it and build a fresh one; the owner only has to retype the secret.
            try {
                appContext.deleteSharedPreferences(PREFS_NAME)
            } catch (ignored: Exception) {
                // Nothing to do; the retry below will fail again and we fall back.
            }
            try {
                SecureSettings(encryptedPrefs(appContext), encrypted = true)
            } catch (second: Exception) {
                // Last resort: the app stays usable and the main screen warns loudly that
                // storage is not encrypted.
                SecureSettings(
                    appContext.getSharedPreferences(PREFS_NAME_FALLBACK, Context.MODE_PRIVATE),
                    encrypted = false
                )
            }
        }

        private fun encryptedPrefs(appContext: Context): SharedPreferences {
            val masterKey = MasterKey.Builder(appContext)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            return EncryptedSharedPreferences.create(
                appContext,
                PREFS_NAME,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        }
    }
}
