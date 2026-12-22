import type { Mission } from '@hunter/core/rpg/missions'
import { checkMission } from '@/storage/actions'
import { attempt } from '@/ui/noticeQueue'
import { Bar, Icon } from './kit'

export const MissionRow = ({ m }: { m: Mission }) => (
  <li className="flex items-start gap-3">
    <span className={`mt-0.5 grid size-6 shrink-0 place-items-center border ${m.done ? 'border-good bg-[#12382c] text-good' : 'border-edge'}`} aria-label={m.done ? 'Completada' : 'Pendiente'} role="img">{m.done && <Icon name="check" size={16} />}</span>
    <div className="min-w-0 flex-1">
      <p className="flex justify-between gap-2"><span className="font-medium">{m.title}</span><span className="num whitespace-nowrap text-arcane">{m.xp} XP</span></p>
      <p className="text-sm text-dim">{m.detail}</p>
      {m.need > 1 && <div className="mt-1.5 flex items-center gap-2"><Bar tone={m.done ? 'good' : 'arc'} value={m.now} max={m.need} label={m.title} /><span className="num text-sm whitespace-nowrap text-dim">{m.now} / {m.need}</span></div>}
      {m.manual && !m.done && <button className="btn mt-2" onClick={() => attempt(() => checkMission(m.id))}>{m.id === 'objetivos' ? 'Ya los he revisado' : 'La he cumplido'}</button>}
    </div>
  </li>
)
