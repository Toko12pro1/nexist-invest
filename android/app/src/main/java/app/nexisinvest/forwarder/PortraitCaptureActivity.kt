package app.nexisinvest.forwarder

import com.journeyapps.barcodescanner.CaptureActivity

/**
 * zxing-android-embedded's scanner screen, declared portrait in the manifest (the library's own
 * CaptureActivity is landscape). Pure zxing: no Google Play Services needed, so it works on
 * Huawei phones without them.
 */
class PortraitCaptureActivity : CaptureActivity()
