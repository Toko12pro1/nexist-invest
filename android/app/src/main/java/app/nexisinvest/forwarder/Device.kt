package app.nexisinvest.forwarder

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.telephony.TelephonyManager
import androidx.core.content.ContextCompat

/** Reads the phone's state for the status card. Every call is defensive: ROMs differ. */
object Device {

    val isHuawei: Boolean
        get() {
            val maker = Build.MANUFACTURER.orEmpty()
            return maker.equals("HUAWEI", ignoreCase = true) || maker.equals("HONOR", ignoreCase = true)
        }

    /** The SMS permissions, plus notifications on Android 13+. */
    fun requiredPermissions(): List<String> {
        val permissions = mutableListOf(
            Manifest.permission.RECEIVE_SMS,
            Manifest.permission.READ_SMS
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permissions.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        return permissions
    }

    fun missingPermissions(context: Context): List<String> =
        requiredPermissions().filter { !isGranted(context, it) }

    fun hasSmsPermission(context: Context): Boolean =
        isGranted(context, Manifest.permission.RECEIVE_SMS) &&
            isGranted(context, Manifest.permission.READ_SMS)

    fun hasNotificationPermission(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            isGranted(context, Manifest.permission.POST_NOTIFICATIONS)

    fun hasCameraPermission(context: Context): Boolean =
        isGranted(context, Manifest.permission.CAMERA)

    /**
     * Missing permissions Android will no longer ask for (refused twice, or "don't ask again"):
     * only the app's system settings screen can grant them. Empty before the first request,
     * because Android answers "no rationale" for a permission it was never asked about too.
     */
    fun blockedPermissions(activity: Activity): List<String> {
        if (!Forwarder.status(activity).smsPermissionAsked) return emptyList()
        return missingPermissions(activity).filter {
            !activity.shouldShowRequestPermissionRationale(it)
        }
    }

    /** True when the SMS permission can now only be granted from the system settings. */
    fun smsPermissionBlocked(activity: Activity): Boolean {
        if (hasSmsPermission(activity)) return false
        val blocked = blockedPermissions(activity)
        return Manifest.permission.RECEIVE_SMS in blocked || Manifest.permission.READ_SMS in blocked
    }

    private fun isGranted(context: Context, permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    fun isIgnoringBatteryOptimizations(context: Context): Boolean = try {
        val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        power?.isIgnoringBatteryOptimizations(context.packageName) ?: true
    } catch (e: Exception) {
        true
    }

    fun isOnline(context: Context): Boolean = try {
        val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        if (manager == null) {
            true
        } else {
            val network = manager.activeNetwork
            val capabilities = if (network != null) manager.getNetworkCapabilities(network) else null
            capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        }
    } catch (e: Exception) {
        // Cannot tell: assume online rather than show a false alarm.
        true
    }

    /** Battery level 0..100, or -1 when the platform will not say. */
    fun batteryPercent(context: Context): Int = try {
        val manager = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val level = manager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        if (level in 0..100) level else -1
    } catch (e: Exception) {
        -1
    }

    /** The SIM's country if it is one of the franc-CFA countries, otherwise null. */
    fun simCountry(context: Context): String? = try {
        val telephony = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        val iso = telephony?.simCountryIso?.trim()?.uppercase().orEmpty()
        if (Countries.CFA.any { it.iso == iso }) iso else null
    } catch (e: Exception) {
        null
    }
}

/** Opens system screens, trying ROM-specific ones first. Each returns false if none opened. */
object SystemScreens {

    fun appDetails(activity: Activity): Boolean = startFirst(activity, listOf(appDetailsIntent(activity)))

    /**
     * Asks Android to stop optimising the app's battery use (a one-tap system dialog), falling
     * back to the battery optimisation list, Huawei's own manager, then the app's settings.
     */
    fun batteryOptimisation(activity: Activity): Boolean = startFirst(
        activity,
        listOf(
            Intent(
                Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:" + activity.packageName)
            ),
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        ) + huaweiIntents() + appDetailsIntent(activity)
    )

    /**
     * EMUI hides the setting that actually matters ("App launch" -> manage manually) behind
     * Huawei's own system manager, so try its activities first and fall back to stock Android.
     */
    fun huaweiAppLaunch(activity: Activity): Boolean = startFirst(
        activity,
        huaweiIntents() + listOf(
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
            appDetailsIntent(activity)
        )
    )

    fun dateSettings(activity: Activity): Boolean =
        startFirst(activity, listOf(Intent(Settings.ACTION_DATE_SETTINGS), Intent(Settings.ACTION_SETTINGS)))

    private fun huaweiIntents(): List<Intent> = listOf(
        Intent().setComponent(
            ComponentName(
                "com.huawei.systemmanager",
                "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"
            )
        ),
        Intent().setComponent(
            ComponentName(
                "com.huawei.systemmanager",
                "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"
            )
        ),
        Intent("huawei.intent.action.HSM_PROTECTED_APPS")
    )

    private fun appDetailsIntent(context: Context): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
            .setData(Uri.fromParts("package", context.packageName, null))

    private fun startFirst(activity: Activity, intents: List<Intent>): Boolean {
        for (intent in intents) {
            try {
                activity.startActivity(intent)
                return true
            } catch (e: ActivityNotFoundException) {
                // Not present on this ROM; try the next one.
            } catch (e: SecurityException) {
                // Present but not exported to us; try the next one.
            } catch (e: Exception) {
                // Anything else a ROM may throw; try the next one.
            }
        }
        return false
    }
}
