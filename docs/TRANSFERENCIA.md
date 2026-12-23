# Transferencia entre equipos

Guardas un archivo `.hunter` en un equipo y lo abres en otro. Sin servidor ni Internet. Las reglas están en `packages/core/src/transfer` y serán las mismas en Android.

| Archivo | Contenido |
|---|---|
| `units.ts` | Divide cada registro en unidades y define la regla de cada una |
| `sync.ts` | Marcas de cambios por equipo |
| `merge.ts` | Combina, pregunta y resume. No guarda nada |
| `package.ts` | Contenido y validación del archivo |
| `lock.ts` | Contraseña opcional: forma del archivo cifrado |
| `describe.ts` | Textos de los conflictos |

## Cómo sabe qué es más nuevo

Cada equipo tiene un identificador y un contador. Cada unidad (una máquina, un ejercicio del plan, un ejercicio de una sesión) guarda qué contador de cada equipo ha visto. Si una versión incluye a la otra, se usa la más completa. Si ninguna incluye a la otra, se aplica la regla de su tipo o se pregunta. **La hora del equipo no interviene.**

Las marcas se ponen al día al exportar o importar, comparando huellas. Las demás acciones de la aplicación no saben que existen.

Restaurar, deshacer o borrar todo da al equipo un identificador nuevo. Así no repite contadores que otros ya conocen.

## Reglas

Son las de la [propuesta, sección 7](PROPUESTA-ECOSISTEMA.md#7-reglas-de-combinación). Al construirlas se han concretado estos puntos:

- **El historial no se borra** por una importación. Un ejercicio quitado del plan sí se quita en el otro equipo, salvo que allí se haya cambiado.
- **Fechas del plan:** todas las que chocan se resuelven con una sola pregunta.
- **Informes:** se recalculan solo si se hicieron sin conocer algún entrenamiento.
- **Propuesta pendiente:** se retira si cambian los datos de los que partió.
- **Dos sesiones del mismo día del plan:** el cumplimiento, la racha y la misión semanal cuentan una. Puedes excluir el duplicado desde el historial.
- **Sesión en curso:** hay que terminarla antes de combinar.

## Archivo `.hunter`

Es un ZIP con `manifest.json`, `data/*.json`, `data/sync.json` (marcas) y `media/<sha256>.jpg|png`.

| Tipo | Contenido |
|---|---|
| `transferencia` | Todo lo compartido |
| `incremental` | Registros con algún cambio que el otro equipo no confirmó conocer en su último archivo |
| `respaldo` | Todo, con ajustes, propuestas y sesión en curso |

Antes de usar un archivo se comprueban límites, rutas, versión, SHA-256, esquemas y que cada dato tenga su marca. Si algo falla, no se cambia nada. SHA-256 detecta daños, no manipulaciones. Sin contraseña, el archivo **no va cifrado**.

### Contraseña opcional

Con contraseña, el ZIP va dentro de un envoltorio: `HUNTERC1`, vueltas (4 bytes), sal (16), nonce (12) y el ZIP en AES-256-GCM. La clave sale de la contraseña con PBKDF2-HMAC-SHA256 y 600.000 vueltas. La cabecera también va autenticada, así que cualquier cambio impide abrirlo.

- La forma y las reglas de la contraseña están en `transfer/lock.ts`. Cifra cada plataforma con lo que ya trae: WebCrypto (`storage/lock.ts`) y `javax.crypto` (`Lock.kt`).
- `spec/lock/lock.json` es un archivo de referencia que las pruebas de ambas deben abrir.
- La contraseña no se guarda ni se puede recuperar. Una contraseña equivocada y un archivo dañado dan el mismo aviso: no se distinguen.
- Las versiones anteriores a la fase 6 no abren estos archivos.
- En la web solo funciona desde HTTPS o `localhost`. El `.json` de *Ajustes y respaldo* no se cifra.

## Pruebas

- `packages/core/tests/merge.test.ts`: reglas, archivos dañados y tres equipos con cambios al azar que deben acabar iguales.
- `apps/web/tests/transfer.test.ts`: recorrido completo con la base de datos y el ZIP.
- `packages/core/tests/portable.test.ts`: la combinación da lo mismo en QuickJS. Con `MEDIR=1` y `--silent=false` muestra tiempos.

## Velocidad

Ida y vuelta completa entre dos equipos (exportar, importar, exportar novedades y combinar), en un PC:

| Historial | V8 (web) | QuickJS |
|---|---|---|
| 156 sesiones | 0,1 s | 2,8 s |
| 468 sesiones | 0,4 s | 8,4 s |

En Android habrá que hacerlo en segundo plano y calcular SHA-256 con código nativo (`writePackage` y `readPackage` ya lo admiten). Se medirá en un teléfono en la fase 3.
