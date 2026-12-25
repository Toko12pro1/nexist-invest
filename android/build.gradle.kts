// Root build file.
//
// Version matrix (do not change one without checking the others):
//   Gradle 8.9  (android/gradle/wrapper/gradle-wrapper.properties)
//   AGP     8.5.2  -> requires Gradle 8.7+ and JDK 17
//   Kotlin  2.0.21 -> supports Gradle 6.8.3+ and AGP 7.3.1 .. 8.6.x
plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
