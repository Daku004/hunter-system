plugins {
    alias(libs.plugins.library)
    alias(libs.plugins.ksp)
}

android {
    namespace = "app.hunter.data"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig { minSdk = 26; testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner" }
    // El mismo archivo cifrado que abre la web en sus pruebas.
    sourceSets { getByName("androidTest").assets.directories.add(rootDir.resolve("../../spec/lock").path) }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
ksp { arg("room.schemaLocation", "$projectDir/schemas") }

dependencies {
    api(project(":core-bridge"))
    api(libs.room.runtime)
    implementation(libs.room.ktx)
    ksp(libs.room.compiler)
    androidTestImplementation(libs.test.junit)
    androidTestImplementation(libs.test.runner)
}
