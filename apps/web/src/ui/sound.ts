let ctx: AudioContext | undefined
/** Llamar desde un gesto del usuario para que el móvil permita sonar al acabar el descanso. */
export const primeAudio = () => { try { ctx ??= new AudioContext(); void ctx.resume() } catch { /* sin audio */ } }
export function beep(kind: 'rest' | 'unlock') {
  try {
    ctx ??= new AudioContext()
    const notes = kind === 'rest' ? [880, 880, 1320] : [440, 660, 990]
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + i * 0.16
      o.frequency.value = f; o.type = 'triangle'
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15)
      o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.16)
    })
  } catch { /* sin audio */ }
}
