@echo off
rem Ejecuta Gradle con el JDK y el SDK de %USERPROFILE%\tools si no hay otros configurados. Ejemplo: android.bat :app:assembleDebug
setlocal
if not defined JAVA_HOME if exist "%USERPROFILE%\tools\jdk-21" set "JAVA_HOME=%USERPROFILE%\tools\jdk-21"
if not defined ANDROID_HOME if exist "%USERPROFILE%\tools\android-sdk" set "ANDROID_HOME=%USERPROFILE%\tools\android-sdk"
call "%~dp0apps\android\gradlew.bat" -p "%~dp0apps\android" %*
