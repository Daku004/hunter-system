# Reglas de adaptación mensual

Código en `packages/core/src/adaptation/ruleEngine.ts`. Son reglas fijas: los mismos datos dan siempre la misma propuesta, y cada cambio explica su motivo. Nada se aplica sin tu aprobación.

## 1. Evaluación

**Cumplimiento** = (completadas + 0,5 × parciales) ÷ sesiones previstas. Las omitidas por salud no cuentan.

Cada ejercicio recibe el primer veredicto que cumpla:

| Veredicto | Condición |
|---|---|
| Molestia | Dolor en alguna sesión, o molestia leve en dos o más |
| Datos insuficientes | Menos de 2 sesiones comparables |
| Listo para subir | Dos sesiones seguidas en el tope del rango |
| Dificultad | En 2 de las 3 últimas no llegó al mínimo o faltaron series |
| Progresa | Más carga sin perder rendimiento, o más repeticiones con la misma |
| Estancado | 3 o más sesiones sin mejora |
| Estable | El resto |

No se cuentan las semanas de recuperación. En máquinas y poleas solo se comparan sesiones del mismo gimnasio.

**Fatiga**: basta una de estas señales.

- Recuperación media de 2,5 sobre 5 o menos, con al menos 2 registros.
- RIR medio inferior a 0,5, con al menos 12 series registradas.
- 40 % o más de sesiones incompletas, con al menos 4.
- 3 o más ejercicios con dificultad.

## 2. Propuesta

Se parte del plan anterior con las últimas cargas reales. Si cambian los días o el objetivo, se crea una estructura nueva. Las cargas de máquina de otro gimnasio se vuelven a calibrar.

Con fatiga, la semana 1 pasa a ser de recuperación (−1 serie, 90 % de carga, RIR 4). Con fatiga o un cumplimiento menor del 50 %, **no se sube nada**.

| Situación | Propuesta |
|---|---|
| Falta el equipo o choca con una limitación | Sustituir; si no hay alternativa, avisar |
| Lo sustituiste dos veces por el mismo | Adoptar ese ejercicio |
| Molestia | Opción más suave; si no existe, menos series y carga |
| Listo para subir | Un incremento del equipo. Si supera el 10 % o el máximo del equipo, más repeticiones |
| Dificultad por repeticiones | Un poco menos de carga, o una variante más accesible |
| Dificultad por series incompletas | Una serie menos |
| Estancado | Una serie más (máximo 2 ejercicios por ciclo); al segundo ciclo, cambiar de ejercicio |
| Progresa, estable o sin datos | Mantener |

En ejercicios asistidos, subir la exigencia es quitar ayuda, y bajarla es añadirla. Se cambia **una sola variable por ejercicio**, salvo al sustituirlo o al haber molestias.

## 3. Rangos

Son una mecánica de juego, no una medida de tu capacidad física. Hay que cumplir todos los requisitos.

| Rango | Nivel | Entrenamientos | Ciclos | Cumplimiento medio |
|---|---|---|---|---|
| D | 5 | 8 | – | – |
| C | 12 | 20 | 1 | 60 % |
| B | 22 | 50 | 3 | 65 % |
| A | 35 | 100 | 6 | 70 % |
| S | 50 | 180 | 12 | 80 % |

## Límites

No ve tu técnica, sueño ni estrés: solo lo que registras. Los umbrales son criterios prudentes elegidos para esta aplicación, no valores médicos.
