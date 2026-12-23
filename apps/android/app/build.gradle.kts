import java.util.Properties

plugins {
    alias(libs.plugins.app)
    alias(libs.plugins.compose)
    alias(libs.plugins.serialization)
}

// La firma vive fuera del repositorio: carpeta .hunter-firma del usuario, o la que diga HUNTER_FIRMA. Sin ella, `release` sale sin firmar.
val signing = file(System.getenv("HUNTER_FIRMA") ?: "${System.getProperty("user.home")}/.hunter-firma").resolve("firma.properties").takeIf { it.exists() }?.let { f -> Properties().apply { f.inputStream().use(::load) } to f.parentFile }

android {
    namespace = "app.hunter.system"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig { applicationId = "app.hunter.system"; minSdk = 26; targetSdk = 37; versionCode = (findProperty("hunter.versionCode") as String?)?.toInt() ?: 1; versionName = "1.0.0" }
    signingConfigs {
        signing?.let { (p, folder) -> create("propia") { storeFile = folder.resolve(p.getProperty("archivo")); storePassword = p.getProperty("clave"); keyAlias = p.getProperty("alias"); keyPassword = p.getProperty("clave") } }
    }
    buildTypes {
        release { signingConfig = signingConfigs.findByName("propia") }
        debug { applicationIdSuffix = ".dev"; versionNameSuffix = "-dev" }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildFeatures { compose = true }
}

dependencies {
    implementation(project(":data"))
    implementation(platform(libs.compose.bom))
    implementation(libs.material3)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.compose)
    implementation(libs.lifecycle.viewmodel)
}
