// AGP 9 trae su propio Kotlin; esta línea fija la versión que usa todo el proyecto.
buildscript { dependencies { classpath(libs.kotlin.gradle) } }
plugins {
    alias(libs.plugins.app) apply false
    alias(libs.plugins.library) apply false
    alias(libs.plugins.compose) apply false
    alias(libs.plugins.serialization) apply false
    alias(libs.plugins.ksp) apply false
}
