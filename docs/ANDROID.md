# Aplicación Android

Nativa, en Kotlin y Jetpack Compose. Los cálculos son los de `packages/core`, ejecutados en QuickJS. Estado: sirve para entrenar (fase 4). Historial, progreso, Arsenal, edición del plan y evaluación mensual siguen solo en la web hasta la fase 5.

| Módulo | Contenido |
|---|---|
| `core-bridge` | `Engine` ejecuta el motor; `SelfCheck` lo compara con la web; clases Kotlin generadas |
| `data` | `Hunter` une motor y datos; `Store`, única puerta a Room; `Package` comprime los archivos `.hunter` |
| `app` | Pantallas (`ui/`), temporizador (`Rest`) y navegación |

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
- La puerta es `packages/core/src/bridge.ts`, con tres operaciones. `load` entrega los datos guardados, `view` devuelve lo que muestra una pantalla y `act` aplica una acción y dice qué guardar.
- Los textos y valores de cada pantalla salen de `packages/core/src/host/views.ts`; las acciones, de `host/actions.ts`. **No hay reglas ni formatos en Kotlin.** `ui/Views.kt` solo describe la forma de esas respuestas.
- El motor tiene los datos en memoria y nunca los guarda. Si Room no puede escribir, `Hunter` descarta esa copia y la vuelve a leer.
- Usa un hilo propio con pila de 8 MB, fuera del hilo principal. Los avisos previstos llegan como `EngineException`, listos para mostrar.

## Datos

Una tabla `records` guarda cada registro como JSON con columnas para buscar (tipo, fecha, plan y estado). `Store` rechaza lo que no cumple el modelo y guarda juntos los cambios de una acción. Un registro grande ocupa varias filas (`part`), porque Android no puede leer filas de más de 2 MB.

Las clases generadas no distinguen un campo ausente de uno `null`. Donde importa (`PlanChange.patch`), el campo se deja como JSON.

## Temporizador

Se guarda la hora de fin y `AlarmManager.setAlarmClock` despierta la aplicación entonces, aunque esté cerrada. **Sustituye al servicio en primer plano de la propuesta**: Android limita a unos tres minutos los servicios cortos y ningún otro tipo encaja con un descanso. Mientras cuenta, Android muestra el icono de alarma.

Dentro de la aplicación, el sonido lo pone ella. Fuera, la notificación, porque Android 17 silencia a las aplicaciones en segundo plano. Sin permiso de notificaciones, fuera de la aplicación solo vibra.

## Privacidad

Sin permiso de Internet y con la copia en la nube desactivada. Permisos: alarma exacta, notificaciones y vibración, solo para el descanso. Desinstalar borra los datos.

## Mediciones

Versión de desarrollo. Emulador de Android 17 en un Ryzen 5 7600X y teléfono Samsung SM-S931B con Android 17 (22/12/2026).

| Operación | Emulador | Teléfono |
|---|---|---|
| Arranque del motor | 0,06–0,2 s | 0,07 s |
| 169 casos de referencia (24 perfiles y sus ciclos) | 1,8–2,6 s | 1,9 s |
| Transferir 156 sesiones, ida y vuelta | 1,5–2,1 s | 1,7 s |
| Guardar un cambio y refrescar la sesión, con 156 sesiones | 6 ms | sin medir |

## Comprobado y pendiente

En el emulador, en modo avión: alta, sesión completa con sustitución, cierre de la aplicación a mitad, descanso con pantalla apagada, envío a la web y vuelta con lo nuevo.

En el teléfono Samsung: coinciden los 169 casos, y el descanso cuenta bien y vibra al terminar.

Falta en un teléfono real: el sonido del descanso y pasar una sesión completa a la web. También falta probar en Android 8, el mínimo admitido.
