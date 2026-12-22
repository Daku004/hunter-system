# Arquitectura

React 19 + TypeScript + Vite + Tailwind. Datos en IndexedDB (Dexie), validación con zod, gráficas con Recharts, PDF con jsPDF y PWA con `vite-plugin-pwa`. No hay backend.

## Capas

```
pages, ui        pantallas y componentes
   ↓
storage          lectura y escritura en IndexedDB, respaldos
   ↓
training, adaptation, arsenal, rpg, stats, pdf     lógica, sin React ni base de datos
   ↓
domain, data, lib     esquemas, catálogos y utilidades
```

La lógica recibe datos y devuelve datos. Por eso se prueba sin navegador.

| Carpeta | Contenido |
|---|---|
| `src/domain` | Esquemas zod (origen de todos los tipos) y etiquetas en español |
| `src/data` | Catálogo de ejercicios y de equipamiento |
| `src/arsenal` | Inventario: qué ejercicios permite un gimnasio y qué cargas son posibles |
| `src/training` | Selección, dosis, cargas, calendario y generador del programa |
| `src/adaptation` | Rendimiento, evaluación y propuesta mensual |
| `src/rpg` | Experiencia, niveles, rangos, misiones y logros |
| `src/stats` | Estadísticas |
| `src/illustrations` | Figuras: poses → cinemática inversa → SVG o PDF |
| `src/pdf` | Exportación del plan (A4 y móvil) |
| `src/storage` | Base de datos, acciones, Arsenal y respaldos |

## Decisiones

- **Cargas en kg.** Se guardan en kg y se muestran en la unidad del equipo o del perfil.
- **Los planes no se sobrescriben.** Cada ciclo es un programa nuevo que apunta al anterior.
- **La sesión guarda una copia** del objetivo, el gimnasio y el equipo usados. Editar el plan o el inventario no cambia el pasado.
- **Tipos de carga.** En `asistida`, el peso es ayuda: menos es progreso. En `cardio` se registran minutos.
- **Requisitos de equipo.** `NEEDS` expresa grupos que deben cumplirse todos, cada uno con opciones intercambiables.
- **El RPG no influye en el entrenamiento.** Lee los resultados; nunca cambia series ni cargas.
- **Actualizaciones con permiso.** El service worker avisa de una versión nueva y no recarga a mitad de sesión.

## Base de datos

Dexie está en la versión 2, que añadió `gyms`, `customGear` y `tempStatus`. La migración convierte el equipo del perfil antiguo en un gimnasio. Los respaldos llevan versión propia (2) y aceptan los de versión 1.

Al cambiar un esquema: sube la versión de Dexie con su migración, sube `BACKUP_VERSION` si cambia el formato y añade un caso a `tests/storage.test.ts`.

## Añadir un ejercicio

1. Añádelo a `src/data/exercises.ts`.
2. Indica el equipo específico en `NEEDS` (`src/data/equipment.ts`) si no basta con el genérico.
3. Crea su pose en `src/illustrations/poses.ts`.
4. Ejecuta `npm test`: el catálogo comprueba que los datos y las ilustraciones estén completos.

`docs/ilustraciones.html` se regenera con `npx vitest run --config scripts/sheet.config.ts`.

## Cambiar el motor de adaptación

`AdaptationEngine` (`src/adaptation/types.ts`) define `analyze` y `propose`. La aplicación usa `defaultEngine`, basado en reglas locales. Otro motor solo tiene que cumplir esa interfaz.
