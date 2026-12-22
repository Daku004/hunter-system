# Arquitectura

Un motor común en TypeScript y aplicaciones que lo usan. Existen la web y Android ([ANDROID.md](ANDROID.md)), que hoy sirve para entrenar y transferir. No hay servidor.

```
packages/core/        motor común: sin navegador, sin base de datos
apps/web/             aplicación web instalable (React, Vite, Tailwind, Dexie)
spec/golden/          resultados de referencia
docs/                 documentación
```

## Motor (`packages/core/src`)

| Carpeta | Contenido |
|---|---|
| `domain` | Esquemas zod (origen de todos los tipos), valores por defecto y etiquetas |
| `data` | Catálogo de ejercicios y de equipamiento |
| `arsenal` | Inventario: qué ejercicios permite un gimnasio y qué cargas son posibles |
| `training` | Selección, dosis, cargas, calendario y generador |
| `adaptation` | Rendimiento, evaluación y propuesta mensual |
| `rules` | Acciones: planes, sesiones, series, gimnasios, notas y objetivos |
| `rpg`, `stats` | Experiencia, rangos, misiones, logros y estadísticas |
| `illustrations` | Figuras: poses → líneas y círculos |
| `transfer` | Respaldos, marcas de cambios, combinación y archivo `.hunter` ([detalle](TRANSFERENCIA.md)) |

Tres normas:

1. **No lee ni guarda.** Recibe datos y devuelve datos.
2. **No mira el reloj ni inventa identificadores.** Cada plataforma se los da en `Env` (`now`, `today`, `id`).
3. **El orden de los datos de entrada no cambia el resultado.**

`src/host` y `src/bridge.ts` son la puerta para plataformas que no son JavaScript: devuelven pantallas ya resueltas y qué guardar. `npm run build:core` genera `packages/core/dist/hunter-core.js`, un solo archivo para Android.

## Web (`apps/web/src`)

`storage/actions.ts` y `storage/arsenal.ts` siguen siempre el mismo camino: leer de IndexedDB, aplicar una regla del motor y guardar. **Ninguna pantalla ni acción decide pesos, series o recompensas.** `storage/transfer.ts` comprime y abre los archivos `.hunter`; `pdf` exporta el plan; `ui` y `pages` son la interfaz.

## Pruebas de equivalencia

- `spec/golden/engine.json`: 169 casos del motor. Se comparan en Node y en QuickJS, el motor JavaScript de Android.
- `spec/golden/actions.json`: un ciclo completo de uso con la base de datos.

Si fallan, ha cambiado un resultado. Cuando sea a propósito, actualízalos con `UPDATE_GOLDEN=1 npx vitest run golden` y revisa la diferencia en git.

## Decisiones

- **Cargas en kg.** Se guardan en kg y se muestran en la unidad del equipo o del perfil.
- **Los planes no se sobrescriben.** Cada ciclo es un programa nuevo que apunta al anterior.
- **La sesión guarda una copia** del objetivo, el gimnasio y el equipo usados. Editar el plan o el inventario no cambia el pasado.
- **Tipos de carga.** En `asistida`, el peso es ayuda: menos es progreso. En `cardio` se registran minutos.
- **Requisitos de equipo.** `NEEDS` expresa grupos que deben cumplirse todos, cada uno con opciones intercambiables.
- **El RPG no influye en el entrenamiento.** Lee los resultados; nunca cambia series ni cargas.
- **Actualizaciones con permiso.** El service worker avisa de una versión nueva y no recarga a mitad de sesión.

## Base de datos

Dexie está en la versión 3. Esta añadió `sync`, `marks`, `peers` y `conflicts`, propias de cada equipo. La versión 2 añadió `gyms`, `customGear` y `tempStatus`. La migración convierte el equipo del perfil antiguo en un gimnasio. Los respaldos llevan versión propia (2) y aceptan los de versión 1.

Al cambiar un esquema: sube la versión de Dexie con su migración, sube `BACKUP_VERSION` si cambia el formato y añade un caso a `apps/web/tests/storage.test.ts`.

## Añadir un ejercicio

1. Añádelo a `packages/core/src/data/exercises.ts`.
2. Indica el equipo específico en `NEEDS` (`packages/core/src/data/equipment.ts`) si no basta con el genérico.
3. Crea su pose en `packages/core/src/illustrations/poses.ts`.
4. Ejecuta `npm test`: el catálogo comprueba que los datos y las ilustraciones estén completos.

`docs/ilustraciones.html` se regenera con `npm run sheet`.

## Cambiar el motor de adaptación

`AdaptationEngine` (`packages/core/src/adaptation/types.ts`) define `analyze` y `propose`. La aplicación usa `defaultEngine`, basado en reglas locales. Otro motor solo tiene que cumplir esa interfaz.
