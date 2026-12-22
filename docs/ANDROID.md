# Aplicación Android

Nativa, en Kotlin y Jetpack Compose. Los cálculos son los de `packages/core`, ejecutados en QuickJS. Estado: cimientos (fase 3). Aún no sirve para entrenar.

| Módulo | Contenido |
|---|---|
| `core-bridge` | `Engine` ejecuta el motor; `SelfCheck` lo compara con la web; clases Kotlin generadas |
| `data` | Room y `Store`, única puerta a los datos |
| `app` | Arranque y pantalla provisional de comprobación |

## Compilar

Desde la raíz del repositorio:

```powershell
.\android.bat :app:assembleDebug
```

El APK queda en `apps/android/app/build/outputs/apk/debug/app-debug.apk`. Hace falta `npm install` previo, JDK 21 y el SDK de Android (plataforma 37.2). `android.bat` busca `jdk-21` y `android-sdk` en `%USERPROFILE%\tools` si no hay `JAVA_HOME` o `ANDROID_HOME`.

Pruebas, con un teléfono o emulador conectado:

```powershell
.\android.bat connectedDebugAndroidTest
```

## Cómo se conecta con el motor

- Gradle ejecuta `packages/core/scripts/android.mjs`: empaqueta el motor y genera `Model.kt` desde los esquemas zod. Un cambio de reglas o de datos llega solo; nada generado se guarda en git.
- `Engine.call(operación, datos)` llama a `packages/core/src/bridge.ts`. Entra y sale JSON; el motor nunca guarda. Los avisos previstos llegan como `EngineException`, listos para mostrar.
- El motor usa un hilo propio con pila de 8 MB, fuera del hilo principal.

## Datos

Una tabla `records` guarda cada registro como JSON con columnas para buscar (tipo, fecha, plan y estado). `Store` rechaza lo que no cumple el modelo y guarda juntos los cambios de una operación. Las tablas de marcas llegarán con la transferencia, en la fase 4.

Las clases generadas no distinguen un campo ausente de uno `null`. Donde importa (`PlanChange.patch`), el campo se deja como JSON.

## Privacidad

Sin permiso de Internet y con la copia en la nube desactivada. Desinstalar borra los datos.

## Mediciones

Emulador de Android 17 en un Ryzen 5 7600X, versión de desarrollo. **Un teléfono será más lento.**

| Operación | Tiempo |
|---|---|
| Arranque del motor | 0,06–0,2 s |
| 169 casos de referencia (24 perfiles y sus ciclos) | 1,8–2,6 s |
| Transferir 156 sesiones, ida y vuelta | 1,6–2,1 s |

Falta repetirlo en un teléfono real: botón **Comprobar** de la versión de desarrollo. También falta probar en Android 8, el mínimo admitido.
