# Minification is disabled for both build types, so these rules are a safety net
# only in case someone turns `isMinifyEnabled = true` on later.

# WorkManager instantiates Workers reflectively.
-keep class app.nexisinvest.forwarder.ForwardWorker { <init>(...); }
-keep class app.nexisinvest.forwarder.HeartbeatWorker { <init>(...); }

# Tink (used by androidx.security-crypto) registers key managers reflectively.
-keep class com.google.crypto.tink.** { *; }
-dontwarn com.google.crypto.tink.**
-dontwarn javax.annotation.**
