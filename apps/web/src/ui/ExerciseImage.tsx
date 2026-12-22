import { useEffect, useState } from 'react'
import type { Exercise } from '@hunter/core/domain/schemas'
import { POSES } from '@hunter/core/illustrations/poses'
import { draw, mix } from '@hunter/core/illustrations/engine'
import { DARK_INKS, primsToSvg } from '@hunter/core/illustrations/svg'
import { useData } from './data'

/** Ilustración original en dos posturas, animada opcionalmente; foto propia o marcador si no existe. */
export function ExerciseImage({ ex, mode = 'pair', className = '' }: { ex?: Exercise; mode?: 'pair' | 'thumb' | 'motion'; className?: string }) {
  const { settings } = useData()
  const still = settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches
  const pose = ex && !ex.photo ? POSES[ex.id] : undefined
  const moving = mode === 'motion' && !still && !!pose
  const [t, setT] = useState(0)
  useEffect(() => {
    if (!moving) return
    let raf = 0, last = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (now - last < 33) return
      last = now
      // Ida, pausa, vuelta y pausa
      const c = ((now - t0) / 3200) % 1, tri = c < 0.4 ? c / 0.4 : c < 0.5 ? 1 : c < 0.9 ? 1 - (c - 0.5) / 0.4 : 0
      setT(tri * tri * (3 - 2 * tri))
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [moving, ex?.id])

  const box = `block bg-panel ${className}`
  if (!ex) return <Placeholder className={className} text="Ejercicio no disponible" />
  if (ex.photo) return <img src={ex.photo} alt={`Referencia de ${ex.name}`} className={`${box} object-contain ${mode === 'thumb' ? 'aspect-square' : 'aspect-[5/2]'}`} />
  if (!pose) return <Placeholder className={`${className} ${mode === 'thumb' ? 'aspect-square' : 'aspect-[5/2]'}`} text={mode === 'thumb' ? '' : 'Ejercicio propio, sin imagen'} />
  const svg = (k: number) => primsToSvg(draw(k === 0 ? pose.a : k === 1 ? pose.b : mix(pose.a, pose.b, k), pose.gear, ex.primary, ex.secondary), DARK_INKS)
  const html = mode === 'thumb' ? svg(1) : moving ? svg(t) : `${svg(0)}<g transform="translate(200 0)">${svg(1)}</g>`
  return <svg role="img" aria-label={`Ilustración de ${ex.name}`} className={box} viewBox={mode === 'thumb' ? '20 0 160 160' : moving ? '-40 0 280 160' : '0 0 400 160'} dangerouslySetInnerHTML={{ __html: html }} />
}
const Placeholder = ({ text, className }: { text: string; className: string }) => (
  <div className={`grid place-items-center border border-dashed border-edge bg-panel text-center text-sm text-dim ${className}`} role="img" aria-label="Sin imagen de referencia">
    <span className="grid justify-items-center gap-1 p-1"><svg viewBox="0 0 40 20" width="36" aria-hidden="true"><path d="M8 10h24M6 4v12M10 6v8M34 4v12M30 6v8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>{text}</span>
  </div>
)
