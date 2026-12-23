# Propuesta técnica: ecosistema HUNTER SYSTEM

Estado: **aprobada** el 22/12/2026. Fases 0, 1 y 2 terminadas. La fase 3 está terminada: un teléfono real da los mismos 169 resultados que la web. La fase 4 está terminada: el archivo de una sesión completa hecha en un teléfono real se importa en la web con todos sus datos. La fase 5 está construida y probada en emulador con un ciclo entero, y la fase 6 también: contraseña opcional, accesibilidad y APK firmado para uso personal, que se actualiza sin perder datos ([ANDROID.md](ANDROID.md)). El temporizador usa una alarma exacta en lugar del servicio en primer plano de la sección 9, y los recordatorios usan `AlarmManager` en lugar de WorkManager. Lo construido en la fase 2 está en [TRANSFERENCIA.md](TRANSFERENCIA.md). Las secciones 2 y 3 describen el proyecto antes de empezar.

## 1. Resumen

- **Un solo motor.** La lógica actual en TypeScript pasa a un paquete `core`. La web lo usa directamente y Android lo ejecuta en un motor JavaScript embebido (QuickJS), sin WebView. La interfaz, la base de datos, los temporizadores y los archivos de Android son nativos (Kotlin, Compose, Room).
- **Un solo modelo de datos.** Los esquemas actuales siguen siendo la fuente. De ellos se generan las clases de Kotlin.
- **Un archivo `.hunter`.** Es un ZIP con datos, imágenes y huellas de integridad. Sirve para respaldo completo, transferencia completa e incremental.
- **Combinar, no sustituir.** Cada dato lleva una marca que permite saber si un cambio es posterior a otro o si ambos se hicieron por separado. La fecha solo se muestra; no decide.
- **El historial nunca se borra** al importar.

## 2. Qué hay hoy

Es una PWA con React 19, TypeScript, Vite, Dexie (IndexedDB) y zod: unas 5.000 líneas y 61 pruebas. No es todavía una aplicación de escritorio, sino web instalable. Esta propuesta la mantiene así.

| Parte | Carpetas | Destino |
|---|---|---|
| Esquemas, catálogos y etiquetas | `domain`, `data` | `core`, sin cambios de fondo |
| Generador, cargas, calendario e inventario | `training`, `arsenal` | `core` |
| Evaluación mensual | `adaptation` | `core` |
| Experiencia, misiones, logros y estadísticas | `rpg`, `stats` | `core`, salvo `rpg/notices.ts`, que usa React |
| Figuras de ejercicios | `illustrations` | `core`: devuelve líneas y círculos que Compose puede dibujar |
| Reglas de sesión y de plan | `storage/actions.ts` | **Hay que separarlas**: hoy están mezcladas con Dexie |
| Base de datos y respaldos | `storage` | Cada plataforma la suya; la validación, en `core` |
| Pantallas y PDF | `ui`, `pages`, `pdf` | Web |

### Comprobación realizada

Empaqueté el motor actual fuera del proyecto y lo ejecuté sin navegador, con 252 sesiones simuladas (unos 21 ciclos):

| Operación | V8 (Node) | QuickJS |
|---|---|---|
| Cargar el motor (208 KB, 61 KB comprimido) | 13 ms | 52 ms |
| Generar un plan | 2 ms | 5 ms |
| Evaluar el ciclo | 10 ms | 42 ms |
| Proponer cambios | 3 ms | 35 ms |
| Calcular recompensas | 10 ms | 128 ms |

El plan, el informe y la propuesta de una misma simulación salieron **idénticos** en ambos motores, ignorando los identificadores aleatorios y las fechas de creación.

Límites de la prueba: se hizo en este PC, con QuickJS compilado a WebAssembly. En un teléfono será más lento y hay que medirlo (fase 3). Además hubo que suplir `structuredClone`, que QuickJS no tiene.

## 3. Incompatibilidades encontradas

| # | Problema | Consecuencia | Solución |
|---|---|---|---|
| 1 | Las reglas de sesión (iniciar, sustituir, terminar) dependen de Dexie | Android tendría que reescribirlas | Convertirlas en funciones puras: estado + acción → registros que guardar |
| 2 | El motor crea por dentro identificadores y fechas | Resultados difíciles de comparar | Recibirlos desde fuera |
| 3 | Importar **sustituye** toda la base | Se perdería lo hecho en el otro equipo | Nuevo proceso de combinación; el actual queda como «restaurar» |
| 4 | Perfil y ajustes tienen id fijo (`me`, `settings`) | Dos instalaciones chocan aunque sean de personas distintas | Identificador de cazador y vinculación confirmada |
| 5 | Al borrar no queda rastro | Lo borrado reaparecería al importar | Marca de borrado, solo para datos que no son historial |
| 6 | Solo puede haber un plan activo | Dos equipos pueden aprobar planes distintos | Preguntar cuál sigue y archivar el otro |
| 7 | El informe usa `r-<plan>` como id | Dos informes distintos con el mismo id | Unir las sesiones de ambos y recalcular |
| 8 | Dos sesiones para el mismo día del plan se cuentan dos veces | Cumplimiento inflado | El cumplimiento contará días del plan, no sesiones |
| 9 | Los días (`d1`, `w1-d1`) solo son únicos dentro de su plan | Confusión al combinar | Usar siempre plan + día |
| 10 | Ejercicios propios, equipo propio, notas y objetivos no tienen fecha de modificación uniforme | No se sabe qué cambió | Marcas de sincronización aparte (sección 6) |
| 11 | Las fotos van dentro de los datos como texto | Paquetes pesados | Archivos separados por huella |
| 12 | La validación descarta campos desconocidos | Una versión antigua perdería datos nuevos | Rechazar paquetes más recientes y pedir actualizar |
| 13 | El proyecto no usa git y está en OneDrive | Sin vuelta atrás; Gradle y OneDrive se estorban | Git y mover la carpeta (fase 0) |
| 14 | En este PC no he encontrado JDK ni SDK de Android | No se puede compilar | Instalarlos en la fase 3 |

## 4. Cómo compartir la lógica

| Opción | A favor | En contra |
|---|---|---|
| Reescribir en Kotlin y comparar con pruebas | Android sin motor JS | **Dos sistemas**: justo lo que quieres evitar |
| Kotlin Multiplatform para ambas | Una sola base | Reescribir todo el motor web, ya probado; más riesgo |
| **TypeScript compartido con QuickJS (recomendada)** | Una sola base, sin reescribir | Puente entre Kotlin y JS; una dependencia nativa |

**La interfaz de Android sigue siendo nativa.** QuickJS solo calcula, como lo haría una biblioteca: no hay HTML ni WebView.

Biblioteca candidata: [`quickjs-kt`](https://github.com/dokar3/quickjs-kt), con versión 1.1.4 publicada el 18/12/2026. Alternativas: [Zipline](https://github.com/cashapp/zipline) y [`androidx.javascriptengine`](https://developer.android.com/jetpack/androidx/releases/javascriptengine), de Google, que exige comprobar en cada dispositivo si está disponible. Queda detrás de una interfaz propia para poder cambiarla. Antes de adoptarla hay que comprobar su compatibilidad con páginas de memoria de 16 KB.

**Reparto en Android**

- Kotlin: pantallas, Room, temporizador, vibración, notificaciones, archivos, ZIP y navegación.
- `core`: todo lo que decide un número, una recomendación, una recompensa o una combinación.

Al registrar una serie solo se envía al motor la sesión abierta, no el historial. Así el toque responde rápido.

Ambas aplicaciones incluyen la misma versión del motor. Planes e informes guardarán la versión de reglas con la que se crearon.

## 5. Modelo compartido y repositorio

```
hunter-system/
├─ packages/core/       esquemas, catálogos, motor, RPG, figuras, combinación
├─ spec/                JSON Schema generado, paquetes .hunter de ejemplo, casos de prueba
├─ apps/web/            la aplicación actual
├─ apps/android/
│   ├─ app/             arranque y navegación
│   ├─ core-bridge/     QuickJS y clases Kotlin generadas
│   ├─ data/            Room, importación y exportación
│   ├─ design/          colores, tipografías y componentes
│   └─ feature-*/       hoy, sesión, plan, progreso, arsenal, transferencia
└─ docs/
```

Un único repositorio: un cambio de reglas se prueba y llega a las dos aplicaciones a la vez.

**Identificadores.** Los del catálogo (`prensa`, `chest-press`…) son permanentes: no se renombran ni se reutilizan. Los creados por el usuario siguen siendo UUID.

**Room.** Cada registro se guarda como documento validado, con columnas para buscar (tipo, id, fecha, plan, estado). Así no aparece un segundo modelo que mantener.

**Estadísticas.** No se guardan: se calculan del historial con el mismo motor. Transferir el historial las transfiere. La experiencia sí se guarda, porque depende de cuándo se ganó.

## 6. Marcas de sincronización

Cada instalación tiene un identificador propio y un contador. Los datos se dividen en **unidades**: una máquina, un ejercicio del plan, un ejercicio de una sesión, un bloque del perfil. Cada unidad guarda qué contador de cada instalación ha visto:

```json
{ "tipo": "gimnasio", "id": "gym-…", "unidad": "g-…", "version": { "pc-7f…": 4, "movil-2a…": 9 } }
```

Al comparar dos versiones solo hay tres casos:

1. **Una incluye a la otra** → se usa la más completa. No hay conflicto.
2. **Son iguales** → no se hace nada.
3. **Ninguna incluye a la otra** → se cambió en ambos sitios: se aplica la regla de su tipo.

Un reloj mal puesto no afecta al resultado.

Las marcas van en una tabla aparte y se actualizan antes de exportar o importar, comparando la huella de cada unidad con la última conocida. Las acciones actuales no necesitan registrar nada.

Restaurar, deshacer o borrar todo genera una **instalación nueva**. Sin esto, una base vacía parecería un borrado masivo, o se repetirían contadores ya usados.

## 7. Reglas de combinación

Se aplican **solo cuando hay cambios en ambos lados**.

| Dato | Regla |
|---|---|
| Sesiones terminadas | Se unen por id. Nunca se borran |
| La misma sesión corregida en ambos | Se combina por ejercicio. Si una serie difiere, se pregunta; el valor descartado queda en el registro de conflictos |
| Dos sesiones del mismo día del plan | Se conservan ambas y se avisa de posible duplicado. Puedes excluir una de los cálculos, sin borrarla |
| Sesión en curso | No se exporta. Hay que terminarla antes |
| Plan editado en ambos | Se combina por ejercicio y por día. Si chocan, un peso escrito a mano gana al deducido; el resto se pregunta |
| Dos planes activos | Eliges cuál sigue; el otro se archiva |
| Propuestas sin aprobar | No se combinan: se generan de nuevo |
| Informe del mismo ciclo | Si cambiaron las sesiones, se recalcula y se avisa. No altera un plan ya aprobado |
| Inventario | Se combina máquina a máquina. Si la misma difiere, se pregunta |
| Borrado en un lado y editado en el otro | Gana la edición |
| Limitaciones físicas y ejercicios a evitar | Se queda lo **más restrictivo** hasta que lo confirmes |
| Resto del perfil | Se pregunta |
| Ejercicios y equipo propios | Por id. No se borran si el historial los usa |
| Experiencia | Una recompensa por clave: mayor cantidad y fecha más antigua. No se cobra dos veces |
| Logros y misiones | Se unen; se conserva la fecha más antigua |
| Notas | Si difieren, se conservan las dos |
| Objetivos | Si uno lo marca cumplido, queda cumplido; el resto se pregunta |
| Ajustes del dispositivo y gimnasio activo | No se combinan: cada equipo tiene los suyos |
| Estados temporales («ocupada») | No se transfieren |

Tus escenarios:

- **Entrenas en Android y cambias el plan en el PC:** se conservan ambos. La sesión recuerda el objetivo que tenía y sigue enlazada a su plan.
- **Archivos en distinto orden o repetidos:** el resultado automático es el mismo. Importar dos veces no cambia nada.
- **Inventario cambiado en ambos:** solo pregunta por las máquinas que chocan.

**Proceso:** leer y validar → vista previa («12 sesiones nuevas, 3 cambios, 1 conflicto») → resolver → copia de seguridad → guardar todo o nada → opción de deshacer.

**Primera vinculación.** Si ambos equipos ya tienen datos, se muestran alias, fechas y número de sesiones, y se pide confirmar que son de la misma persona.

## 8. Formato `.hunter` versión 1

```
progreso-2026-12-22.hunter      (ZIP)
├─ manifest.json
├─ data/profile.json, gyms.json, programs.json, sessions.json, …
├─ data/sync.json               marcas y borrados
└─ media/<sha256>.jpg           fotos propias, sin repetir
```

```json
{
  "format": "hunter-transfer",
  "formatVersion": 1,
  "schemaVersion": 3,
  "rulesVersion": 1,
  "catalogVersion": 2,
  "kind": "respaldo | transferencia | incremental",
  "exportedAt": "2026-12-22T19:40:00Z",
  "hunterId": "…",
  "installation": { "id": "…", "platform": "android", "appVersion": "1.0.0" },
  "knows": { "pc-7f…": 120, "movil-2a…": 88 },
  "basedOn": { "pc-7f…": 110, "movil-2a…": 40 },
  "files": [{ "path": "data/sessions.json", "bytes": 48213, "sha256": "…" }]
}
```

Los números de versión son ilustrativos y se fijarán al implementarlo.

| Tipo | Contenido | Al abrirlo |
|---|---|---|
| Respaldo | Todo, con ajustes del dispositivo | Restaurar (sustituye, con copia previa) o combinar |
| Transferencia | Todo lo compartido | Combinar |
| Incremental | Lo que el otro equipo aún no tiene | Combinar |

**Incremental seguro.** Exportar no demuestra que el otro equipo lo importara. Por eso solo se omite lo que ese equipo confirmó conocer en el último archivo que envió (`knows`). Si no hay confirmación, se ofrece la transferencia completa. Si falta un archivo intermedio, lo recibido se combina, pero no se da por conocido lo que falta.

**Validación antes de tocar datos:** formato y versión, límites de tamaño y número de archivos, rutas seguras, SHA-256, esquemas y referencias. Si algo falla, no se importa nada.

**Compatibilidad.** Los respaldos `.json` actuales se seguirán pudiendo importar. Los paquetes antiguos se actualizan al leerlos.

**Privacidad.** SHA-256 detecta daños, no manipulación, y el archivo no va cifrado aunque contiene datos de salud. Propongo contraseña opcional en la fase 6.

**Transporte**

- Android: guardar y abrir con el selector del sistema (Storage Access Framework) y compartir con Sharesheet (Quick Share, Bluetooth, correo).
- Web: descargar y abrir. Compartir solo si el navegador acepta el tipo de archivo.
- Algunas aplicaciones pueden no reconocer `.hunter` al tocarlo. La vía garantizada será *Importar* dentro de HUNTER SYSTEM; Bluetooth y Quick Share se probarán en dispositivos reales.

## 9. Aplicación Android

Autónoma desde el primer día: crea perfil, gimnasio y plan, y evalúa el mes sin el PC. La web conserva las herramientas de análisis y edición detallada.

**Pantallas:** Hoy · Sesión · Plan · Progreso · Más (Arsenal, misiones, transferencia y ajustes).

**Modo entrenamiento**

- Un ejercicio por pantalla, con imagen, objetivo y último peso usado.
- «Completar serie» en un toque, con los valores ya puestos. Botones de 56 dp o más, al alcance del pulgar.
- Guardado en cada cambio: si Android cierra la aplicación, la sesión continúa donde estaba.
- Pantalla encendida y sin avisos de experiencia hasta terminar.
- Temporizador basado en la hora de fin, con servicio en primer plano, notificación y vibración. **No usa WorkManager**, que no garantiza la hora exacta.
- Sustitución con las mismas alternativas que la web.

**WorkManager** se reserva para recordatorios de entrenamiento y limpieza.

**Privacidad:** sin permiso de Internet y con la copia automática en la nube de Android desactivada. Desinstalar borra los datos, así que la aplicación recordará hacer respaldos.

**Identidad:** mismos colores y tipografías (Chakra Petch y Barlow), llevados a Compose. Android mínimo propuesto: 8.0 (API 26).

## 10. Fases

Cada fase termina con la web funcionando y todas sus pruebas en verde.

| Fase | Trabajo | Se da por buena cuando |
|---|---|---|
| **0. Base segura** | Git, punto de retorno, mover fuera de OneDrive | Se compila y prueba desde la nueva ubicación |
| **1. Extraer `core`** | Repositorio común, separar reglas de Dexie, id y hora desde fuera, casos de referencia | La web se comporta igual y el motor da lo mismo en V8 y QuickJS |
| **2. Hunter Transfer en web** | Marcas, combinación, `.hunter`, vista previa y conflictos | Dos navegadores con datos distintos acaban iguales en cualquier orden |
| **3. Cimientos Android** | JDK y SDK, proyecto, QuickJS, Room, clases generadas | Un teléfono real genera el mismo plan y los tiempos son aceptables |
| **4. Android para entrenar** | Alta, Hoy, Sesión, temporizador, sustitución, transferencia | Una sesión real completa sin conexión llega a la web |
| **5. Android completo** | Plan, evaluación, progreso, misiones y Arsenal | Un ciclo entero solo con el móvil |
| **6. Pulido** | Accesibilidad, contraseña opcional, APK firmado | Actualiza sin perder datos |

La fase 2 va antes que Android porque la combinación es lo que más puede dañar datos, y en la web se prueba con facilidad.

**Pruebas clave:** casos de referencia iguales en ambos motores; combinaciones aleatorias en distinto orden y repetidas; archivos dañados; paquetes creados por cada aplicación y leídos por la otra; ninguna sesión desaparece nunca.

## 11. Riesgos

| Riesgo | Respuesta |
|---|---|
| QuickJS lento en móviles modestos | Medir en la fase 3, antes de crear pantallas. Calcular en segundo plano |
| La biblioteca deja de mantenerse | Interfaz propia y alternativas identificadas |
| Aplicaciones con versiones distintas del motor | Versión de reglas en cada paquete; se rechaza lo más reciente |
| Romper la web al extraer el motor | Git, casos de referencia previos y cambios pequeños |
| Demasiadas preguntas al importar | Solo se pregunta por choques reales, agrupados |

## 12. Decisiones que necesito de ti

1. **Motor compartido:** TypeScript con QuickJS (recomendado).
2. **Ubicación:** git y mover el proyecto a una carpeta fuera de OneDrive, por ejemplo `C:\dev\hunter-system`. Conservaría la actual hasta que confirmes.
3. **Reglas de combinación** de la sección 7, en especial conservar siempre las sesiones duplicadas.
4. **Escritorio:** seguir como web instalable (recomendado).
5. **Distribución de Android:** APK firmado para uso personal (recomendado) o Google Play. Se puede decidir en la fase 6.

Al aprobar, empezaría solo por las fases 0 y 1. La instalación del JDK y el SDK te la consultaría al llegar a la fase 3.
