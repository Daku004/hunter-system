plugins {
    alias(libs.plugins.library)
    alias(libs.plugins.serialization)
}

android {
    namespace = "app.hunter.core"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig { minSdk = 26; testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}

/** Empaqueta `packages/core` y genera las clases Kotlin de sus esquemas. */
@CacheableTask
abstract class BuildCore : DefaultTask() {
    @get:InputFiles @get:PathSensitive(PathSensitivity.RELATIVE) abstract val engine: ConfigurableFileCollection
    @get:Internal abstract val script: RegularFileProperty
    @get:Internal abstract val node: Property<String>
    @get:OutputDirectory abstract val assets: DirectoryProperty
    /** Los casos de referencia solo viajan en la versión de desarrollo. */
    @get:Input abstract val withCases: Property<Boolean>
    @get:OutputDirectory abstract val sources: DirectoryProperty
    @get:Inject abstract val exec: ExecOperations

    @TaskAction fun run() {
        exec.exec { commandLine(node.get(), script.get().asFile.path, assets.get().asFile.path, (if (withCases.get()) assets.get().asFile else temporaryDir).path, sources.get().asFile.path) }
    }
}

val repo = rootDir.resolve("../..").canonicalFile
val localNode = File(System.getProperty("user.home"), "tools/node/node.exe")

androidComponents.onVariants { variant ->
    val build = tasks.register<BuildCore>("buildCore${variant.name.replaceFirstChar(Char::uppercase)}") {
        engine.from(fileTree(repo.resolve("packages/core")) { include("src/**", "testing/**", "scripts/**", "package.json") }, repo.resolve("spec/golden/engine.json"), repo.resolve("package-lock.json"))
        script = repo.resolve("packages/core/scripts/android.mjs")
        withCases = variant.buildType == "debug"
        node = providers.gradleProperty("hunter.node").orElse(if (localNode.exists()) localNode.path else "node")
    }
    variant.sources.assets?.addGeneratedSourceDirectory(build, BuildCore::assets)
    variant.sources.kotlin?.addGeneratedSourceDirectory(build, BuildCore::sources)
}

dependencies {
    api(libs.serialization.json)
    api(libs.coroutines)
    implementation(libs.quickjs)
    androidTestImplementation(libs.test.junit)
    androidTestImplementation(libs.test.runner)
}
