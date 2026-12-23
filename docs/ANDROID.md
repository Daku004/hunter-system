# Aplicación Android

Nativa, en Kotlin y Jetpack Compose. Los cálculos son los de `packages/core`, ejecutados en QuickJS. Estado: funciona sin la web y con versión firmada (fase 6): alta, plan y su edición, calendario, sesiones, evaluación mensual, progreso, misiones, Arsenal y ejercicios propios. Solo el PDF del plan sigue siendo de la web.

| Módulo | Contenido |
|---|---|
| `core-bridge` | `Engine` ejecuta el motor; `SelfCheck` lo compara con la web; clases Kotlin generadas |
| `data` | `Hunter` une motor y datos; `Store`, única puerta a Room; `Package` comprime los archivos `.hunter` y `Lock` los cifra |
| `app` | Pantallas (`ui/`), temporizador (`Rest`), recordatorios (`Reminder`) y navegación |

## Compilar

Desde la raíz del repositorio:

```powershell
.\android.bat :app:assembleDebug
```

El APK queda en `apps/android/app/build/outputs/apk/debug/app-debug.apk`. Hace falta `npm install` previo, JDK 21 y el SDK de Android (plataforma 37.2). `android.bat` busca `jdk-21` y `android-sdk` en `%USERPROFILE%\tools` si no hay `JAVA_HOME` o `ANDROID_HOME`.

### Versión firmada

```powershell
.\android.bat :app:assembleRelease
```

Deja `app-release.apk` en `app/build/outputs/apk/release`. La firma está en `%USERPROFILE%\.hunter-firma` (u otra carpeta, con `HUNTER_FIRMA`), fuera del repositorio. **Haz una copia de esa carpeta en un lugar privado**: sin ella no se puede actualizar la aplicación instalada. Si falta, el APK sale sin firmar.

Antes de cada versión nueva, sube `versionCode` y `versionName` en `app/build.gradle.kts`. Android no acepta un número menor que el instalado.

La firmada (`app.hunter.system`, «Hunter System») y la de pruebas (`app.hunter.system.dev`, «Hunter (pruebas)») son aplicaciones distintas, con datos separados. Se pasan de una a otra con un archivo `.hunter`.

Pruebas, con un teléfono o emulador conectado:

```powershell
.\android.bat connectedDebugAndroidTest
```

## Cómo se conecta con el motor

- Gradle ejecuta `packages/core/scripts/android.mjs`: empaqueta el motor y genera `Model.kt` desde los esquemas zod. Un cambio de reglas o de datos llega solo; nada generado se guarda en git.
- La puerta es `packages/core/src/bridge.ts`, con tres operaciones. `load` entrega los datos guardados, `view` devuelve lo que muestra una pantalla y `act` aplica una acción y dice qué guardar.
- Los textos, valores y acciones de cada pantalla salen de `packages/core/src/host/`: `views.ts` y `actions.ts` para entrenar y transferir, `planning.ts` para el plan y la evaluación, `journey.ts` para progreso y misiones, `arsenal.ts` para equipo y ejercicios. Las comprobaciones de los formularios están en `src/rules/` y la web usa las mismas. **No hay reglas ni formatos en Kotlin.** `ui/Views.kt` solo describe la forma de esas respuestas.
- El motor tiene los datos en memoria y nunca los guarda. Si Room no puede escribir, `Hunter` descarta esa copia y la vuelve a leer.
- Usa un hilo propio con pila de 8 MB, fuera del hilo principal. Los avisos previstos llegan como `EngineException`, listos para mostrar.

## Datos

Una tabla `records` guarda cada registro como JSON con columnas para buscar (tipo, fecha, plan y estado). `Store` rechaza lo que no cumple el modelo y guarda juntos los cambios de una acción. Un registro grande ocupa varias filas (`part`), porque Android no puede leer filas de más de 2 MB.

Las clases generadas no distinguen un campo ausente de uno `null`. Donde importa (`PlanChange.patch`), el campo se deja como JSON.

## Temporizador

Se guarda la hora de fin y `AlarmManager.setAlarmClock` despierta la aplicación entonces, aunque esté cerrada. **Sustituye al servicio en primer plano de la propuesta**: Android limita a unos tres minutos los servicios cortos y ningún otro tipo encaja con un descanso. Mientras cuenta, Android muestra el icono de alarma.

Dentro de la aplicación, el sonido lo pone ella. Fuera, la notificación, porque Android 17 silencia a las aplicaciones en segundo plano. Sin permiso de notificaciones, fuera de la aplicación solo vibra.

## Recordatorios

El motor dice qué días tienen sesión pendiente (`reminders`) y `Reminder` programa solo el siguiente con `AlarmManager`. Lo recalcula con cada dato guardado, al reiniciar el teléfono y al cambiar la hora. **Sustituye a WorkManager**, que añadiría permisos de red a la aplicación. Llega a su hora; si en Android 12 se niega el permiso de alarma exacta, puede retrasarse hasta una hora.

## Accesibilidad

- Controles de 48 dp o más, con nombre para el lector de pantalla. Cada pantalla se anuncia al abrirse y los errores se leen al aparecer.
- Los bordes de campos y opciones contrastan 3:1 con el fondo; los textos, 4,5:1.
- La letra del sistema se respeta. Con letra grande, las cifras pasan a una columna.
- Las gráficas se leen como una lista de valores.

## Privacidad

Sin permiso de Internet y con la copia en la nube desactivada. Permisos: alarma exacta, notificaciones y vibración para el descanso y los recordatorios, y aviso de reinicio para volver a programarlos. Las fotos se eligen con el selector de Android, sin permiso. Desinstalar borra los datos, así que Hoy recuerda guardar un respaldo cuando hay tres sesiones sin copiar y la última copia tiene más de un mes o no existe.

## Mediciones

Versión de desarrollo. Emulador de Android 17 en un Ryzen 5 7600X y teléfono Samsung SM-S931B con Android 17 (22/12/2026).

| Operación | Emulador | Teléfono |
|---|---|---|
| Arranque del motor | 0,06–0,2 s | 0,07 s |
| 169 casos de referencia (24 perfiles y sus ciclos) | 1,8–2,6 s | 1,9 s |
| Transferir 156 sesiones, ida y vuelta | 1,5–2,1 s | 1,7 s |
| Guardar un cambio y refrescar la sesión, con 156 sesiones | 6 ms | sin medir |

## Comprobado y pendiente

En el emulador, en modo avión: alta, sesión completa con sustitución, cierre de la aplicación a mitad, descanso con pantalla apagada, envío a la web y vuelta con lo nuevo. Con la interfaz, adelantando la fecha: un ciclo entero, evaluación, propuesta y segundo ciclo, y su paso a la web.

En el teléfono Samsung: coinciden los 169 casos, el descanso cuenta, vibra y suena con la pantalla apagada, y el archivo de una sesión completa se importa bien en la web.

Con la versión firmada, en el emulador: respaldo con contraseña desde la de pruebas, restaurado en la firmada con la sesión en curso, y actualización encima sin perder nada. Lo que cifra el móvil lo abre la web, y al revés.

Falta en un teléfono real lo nuevo de las fases 5 y 6, en especial los recordatorios. También falta escuchar la aplicación con TalkBack y probar en Android 8, el mínimo admitido.
