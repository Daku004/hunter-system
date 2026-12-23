# HUNTER SYSTEM

Compañero personal de gimnasio con progresión tipo RPG. Crea un programa según tu perfil y **el equipo que tienes de verdad**, registra tus entrenamientos y cada mes propone ajustes que tú aceptas o rechazas.

Hay una aplicación web instalable (PWA) para el ordenador y una nativa para Android. Las dos funcionan sin conexión y comparten las mismas reglas. No hay cuentas, servidores ni servicios de pago. Todos los datos se quedan en tu equipo.

## Descargar

En la sección *Releases* de GitHub:

- **Windows:** `hunter-system-escritorio-<versión>.zip`. Extráelo y abre `HUNTER SYSTEM.bat`. No necesita instalar nada.
- **Android 8 o posterior:** `hunter-system-<versión>.apk`.

El ZIP contiene `escritorio/` y, en `app/`, el resultado de `npm run build`.

## Desde el código (Windows)

Doble clic en `iniciar.bat`. La primera vez instala las dependencias y compila; después abre `http://localhost:4173`. Deja la ventana abierta mientras cargas la aplicación.

El lanzador busca Node en el PATH y, si no está, en `%USERPROFILE%\tools\node`.

## Con la terminal

Requiere Node 22 (desde 22.12), 24 o 26 en adelante.

| Comando | Para qué |
|---|---|
| `npm install` | Instalar dependencias |
| `npm run dev` | Desarrollo, en `http://localhost:5173` |
| `npm run build` | Comprobar tipos y compilar en `apps/web/dist/` |
| `npm run preview` | Servir lo compilado, en `http://localhost:4173` |
| `npm test` | Pruebas automáticas |
| `npm run typecheck` | Solo comprobación de tipos |
| `npm run icons` | Regenerar los iconos |
| `npm run sheet` | Regenerar la hoja de ilustraciones |
| `npm run build:core` | Empaquetar el motor común para Android |

Si cambias el código, ejecuta `npm run build` antes de volver a usar `iniciar.bat`: solo compila cuando falta `apps/web/dist/`.

Desarrollo y versión compilada usan puertos distintos, así que **cada una guarda sus propios datos**.

## Usarla en el móvil

Los navegadores solo permiten instalar una PWA y usarla sin conexión desde HTTPS (o `localhost`). Abrir la IP de tu ordenador desde el móvil no basta.

1. Ejecuta `npm run build`.
2. Sube el contenido de `apps/web/dist/` a un alojamiento estático con HTTPS (GitHub Pages, Netlify, Cloudflare Pages…). Funciona también dentro de una subcarpeta.
3. Abre la dirección en el móvil. En Android: menú → «Instalar aplicación». En iPhone: Compartir → «Añadir a pantalla de inicio».

Lo que se publica es solo la aplicación, nunca tus datos.

## Tus datos

- Viven en IndexedDB, dentro de ese navegador y ese dispositivo. No se sincronizan.
- **Haz respaldos** en *Más → Pasar datos* o en *Ajustes y respaldo*. Si borras los datos del navegador, se pierden. Los `.json` anteriores siguen valiendo.
- Para usar varios equipos, entra en *Más → Pasar datos*: guarda un archivo `.hunter` en uno y ábrelo en el otro. Se combinan los datos de ambos, verás los cambios antes de guardar y puedes deshacerlo. No hace falta Internet.
- En *Pasar datos* puedes proteger los archivos con contraseña. Si la olvidas, no se pueden abrir. Sin ella no van cifrados, e incluyen tu perfil y lo que hayas anotado sobre tu salud: guárdalos en un lugar privado.

## Arsenal: tu equipo

En *Más → Arsenal* registras las máquinas y materiales de cada gimnasio, con su mínimo, máximo, incremento y unidad.

- El generador, las sustituciones y la evaluación mensual solo usan el gimnasio activo. Si falta equipo para un patrón de movimiento, te avisa en lugar de inventarlo.
- Puedes tener varios gimnasios. Los kilos de máquinas y poleas no se comparan entre ellos: la misma cifra no significa la misma resistencia.
- «Ocupada» dura 45 minutos o hasta acabar la sesión; los demás estados temporales, hasta el final del día. Ninguno cambia el inventario.
- Quitar un equipo no altera el historial.
- Durante una sesión, **Sustituir ejercicio** ofrece alternativas compatibles y conserva las series ya hechas.

## Recordatorios

Los avisos solo funcionan con la aplicación abierta, porque no hay servidor que los envíe. Para que el móvil te avise siempre, usa *Añadir a mi calendario (.ics)*. Si después cambias el plan, vuelve a exportarlo.

## Seguridad

HUNTER SYSTEM organiza y registra ejercicio. No diagnostica ni garantiza que una rutina sea segura para ti. Ante dolor, mareo u otro síntoma preocupante, para y consulta con un profesional sanitario.

## Problemas frecuentes

- **No veo la última versión**: pulsa «Actualizar» en el aviso, o cierra todas las pestañas de la aplicación y vuelve a abrirla.
- **El puerto 4173 está ocupado**: probablemente ya está iniciada; abre `http://localhost:4173`.
- **Dónde guardar el proyecto**: fuera de OneDrive. `node_modules` tiene miles de archivos y la sincronización los bloquea.
- **`npm audit` muestra 4 avisos moderados**: vienen de `glob` y `minimatch`, usados por `vite-plugin-pwa` al compilar. No forman parte de la aplicación. La corrección que propone npm cambia a una versión anterior de ese complemento.

## Más información

- [Arquitectura](docs/ARQUITECTURA.md)
- [Transferencia entre equipos y archivo .hunter](docs/TRANSFERENCIA.md)
- [Aplicación Android](docs/ANDROID.md)
- [Propuesta y fases del ecosistema con Android](docs/PROPUESTA-ECOSISTEMA.md)
- [Reglas de adaptación mensual](docs/ADAPTACION.md)
- [Hoja de ilustraciones](docs/ilustraciones.html): figuras propias, dibujadas por código. No se usan imágenes ni personajes de terceros.
