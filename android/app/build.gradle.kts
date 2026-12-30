plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.nexisinvest.forwarder"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.nexisinvest.forwarder"
        minSdk = 24
        targetSdk = 34
        versionCode = 5
        versionName = "2.0.0"
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        viewBinding = true
        // Needed for BuildConfig.VERSION_NAME in the heartbeat payload.
        // AGP 8 turns BuildConfig generation off by default.
        buildConfig = true
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }

    packaging {
        resources.excludes += setOf(
            "META-INF/AL2.0",
            "META-INF/LGPL2.1",
            "META-INF/DEPENDENCIES"
        )
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    // MasterKey.Builder + EncryptedSharedPreferences.create(Context, ...) live in 1.1.0-alpha*
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    // Pairing QR scanner: pure ZXing, no Google Play Services (the Huawei may not have them).
    // 4.3.0 brings the ScanContract API; zxing core 3.4.1 is the version it is built against
    // (fine on minSdk 24).
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
    implementation("com.google.zxing:core:3.4.1")

    // Unit tests run on the JVM only. Everything they touch is pure Kotlin/Java:
    // no android.util.Log, no org.json, no Android framework classes.
    testImplementation("junit:junit:4.13.2")
}
