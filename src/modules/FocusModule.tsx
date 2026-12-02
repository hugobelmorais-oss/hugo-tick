import { useLiveQuery } from 'dexie-react-hooks'
import { Pause, Play, Search, SkipForward, Square, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { db } from '../db/db'
import { addFocusRecord, deleteFocusRecord } from '../db/ops'
import { useSettings } from '../db/settings'
import { useOpenTasks, useTask, useToday } from '../hooks/data'
import { dateTimeMs, formatDayLabel, formatDuration, toDateStr } from '../lib/dates'
import { normalize } from '../lib/parse'
import { focusElapsed, useFocus } from '../store/focus'
import { Popover, usePopover } from '../components/ui'

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [active])
  return now
}

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function TaskPicker({ onPick, onClose }: { onPick: (id: string | null) => void; onClose: () => void }) {
  const open = useOpenTasks() ?? []
  const [q, setQ] = useState('')
  const nq = normalize(q)
  const shown = open.filter((t) => t.kind !== 'note' && (!nq || normalize(t.title).includes(nq))).slice(0, 60)
  return (
    <div className="w-80 p-2">
      <div className="mb-2 flex items-center gap-2 rounded-lg border border-line px-2">
        <Search size={15} className="text-ink-3" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar tarefa" className="min-w-0 flex-1 bg-transparent py-1.5 outline-none" />
      </div>
      <div className="max-h-72 overflow-y-auto scroll-thin">
        <button onClick={() => { onPick(null); onClose() }} className="w-full rounded-md px-2 py-1.5 text-left text-[13.5px] text-ink-3 hover:bg-hover">
          Sem tarefa
        </button>
        {shown.map((t) => (
          <button key={t.id} onClick={() => { onPick(t.id); onClose() }} className="w-full truncate rounded-md px-2 py-1.5 text-left text-[13.5px] hover:bg-hover">
            {t.title}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function FocusModule() {
  const settings = useSettings()
  const today = useToday()
  const f = useFocus()
  const task = useTask(f.taskId)
  const now = useNow(f.status === 'running')
  const pick = usePopover()

  const isPomo = f.mode === 'pomo'
  const idleDuration = f.phase === 'focus' ? settings.pomo.focus * 60 : f.phase === 'short' ? settings.pomo.short * 60 : settings.pomo.long * 60
  const duration = f.status === 'idle' ? idleDuration : f.duration
  const elapsed = focusElapsed(f, now)
  const shown = isPomo ? Math.max(0, duration - elapsed) : elapsed
  const progress = isPomo ? Math.min(1, elapsed / duration) : (elapsed % 3600) / 3600
  const phaseLabel = !isPomo ? 'Cronômetro' : f.phase === 'focus' ? 'Foco' : f.phase === 'short' ? 'Pausa curta' : 'Pausa longa'
  const ringColor = f.phase === 'focus' || !isPomo ? 'var(--accent)' : 'var(--p-low)'

  const stop = async () => {
    const s = useFocus.getState()
    const secs = Math.round(focusElapsed(s))
    if ((s.phase === 'focus' || s.mode === 'stopwatch') && secs >= 60 && s.sessionStart) {
      await addFocusRecord({ taskId: s.taskId, type: s.mode === 'pomo' ? 'pomo' : 'stopwatch', start: s.sessionStart, end: Date.now(), duration: secs })
    }
    useFocus.setState({ phase: 'focus' })
    s.reset()
  }

  const records = useLiveQuery(() => db.focus.orderBy('start').reverse().limit(200).toArray(), []) ?? []
  const stats = useMemo(() => {
    const startToday = dateTimeMs(today)
    const todayRecs = records.filter((r) => r.start >= startToday)
    return {
      todayPomos: todayRecs.filter((r) => r.type === 'pomo').length,
      todayTime: todayRecs.reduce((s, r) => s + r.duration, 0),
    }
  }, [records, today])
  const totals = useLiveQuery(async () => {
    let pomos = 0
    let time = 0
    await db.focus.each((r) => {
      if (r.type === 'pomo') pomos++
      time += r.duration
    })
    return { pomos, time }
  }, [records.length]) ?? { pomos: 0, time: 0 }
  const taskTitles = useLiveQuery(async () => {
    const ids = [...new Set(records.map((r) => r.taskId).filter(Boolean))] as string[]
    const ts = await db.tasks.bulkGet(ids)
    return Object.fromEntries(ts.filter(Boolean).map((t) => [t!.id, t!.title]))
  }, [records]) ?? {}

  const byDay = useMemo(() => {
    const m = new Map<string, typeof records>()
    for (const r of records) {
      const d = toDateStr(new Date(r.start))
      m.set(d, [...(m.get(d) ?? []), r])
    }
    return [...m.entries()]
  }, [records])

  const R = 120
  const C = 2 * Math.PI * R
  return (
    <div className="flex min-w-0 flex-1 flex-col md:flex-row">
      <div className="flex flex-1 flex-col items-center overflow-y-auto px-4 pt-6 pb-10 scroll-thin">
        <div className="mb-8 flex rounded-lg bg-hover p-0.5 text-[13px] font-semibold">
          {(['pomo', 'stopwatch'] as const).map((m) => (
            <button
              key={m}
              disabled={f.status !== 'idle'}
              onClick={() => f.setMode(m)}
              className={`rounded-md px-4 py-1 disabled:cursor-not-allowed ${f.mode === m ? 'bg-panel text-ink shadow-sm' : 'text-ink-3'}`}
            >
              {m === 'pomo' ? 'Pomodoro' : 'Cronômetro'}
            </button>
          ))}
        </div>
        <button onClick={pick.toggle} className="mb-6 flex max-w-80 items-center gap-1.5 truncate rounded-full px-3 py-1 text-[14px] text-ink-2 hover:bg-hover">
          {task ? task.title : 'Focar em… (escolher tarefa)'}
          {task && (
            <X
              size={14}
              className="text-ink-3"
              onClick={(e) => {
                e.stopPropagation()
                f.setTask(null)
              }}
            />
          )}
        </button>
        <div className="relative mb-8">
          <svg width={2 * R + 24} height={2 * R + 24} viewBox={`0 0 ${2 * R + 24} ${2 * R + 24}`} role="img" aria-label={`${phaseLabel}: ${mmss(shown)}`}>
            <circle cx={R + 12} cy={R + 12} r={R} fill="none" stroke="var(--line)" strokeWidth="8" />
            <circle
              cx={R + 12}
              cy={R + 12}
              r={R}
              fill="none"
              stroke={ringColor}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - progress)}
              transform={`rotate(-90 ${R + 12} ${R + 12})`}
              style={{ transition: 'stroke-dashoffset 250ms linear' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[13px] font-semibold text-ink-3">{phaseLabel}</span>
            <span className="text-[52px] font-bold tabular-nums tracking-tight">{mmss(shown)}</span>
            {isPomo && <span className="text-[12px] text-ink-3">ciclo {(f.cyclePomos % settings.pomo.longEvery) + 1}/{settings.pomo.longEvery}</span>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {f.status === 'idle' && (
            <button
              onClick={() => f.start(isPomo ? idleDuration : 0, isPomo ? f.phase : 'focus')}
              className="flex items-center gap-2 rounded-full bg-accent px-8 py-2.5 text-[15px] font-bold text-white hover:bg-accent-strong"
            >
              <Play size={17} fill="currentColor" /> Iniciar
            </button>
          )}
          {f.status === 'running' && (
            <button onClick={f.pause} className="flex items-center gap-2 rounded-full border border-accent px-8 py-2.5 text-[15px] font-bold text-accent hover:bg-accent-soft">
              <Pause size={17} /> Pausar
            </button>
          )}
          {f.status === 'paused' && (
            <button onClick={f.resume} className="flex items-center gap-2 rounded-full bg-accent px-8 py-2.5 text-[15px] font-bold text-white hover:bg-accent-strong">
              <Play size={17} fill="currentColor" /> Continuar
            </button>
          )}
          {f.status !== 'idle' && (
            <button onClick={stop} className="flex items-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-semibold text-ink-2 hover:bg-hover">
              <Square size={15} /> Encerrar
            </button>
          )}
          {isPomo && f.phase !== 'focus' && (
            <button
              onClick={() => {
                f.reset()
                useFocus.setState({ phase: 'focus' })
              }}
              className="flex items-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-semibold text-ink-2 hover:bg-hover"
            >
              <SkipForward size={15} /> Pular pausa
            </button>
          )}
        </div>
        {f.status !== 'idle' && <p className="mt-4 max-w-xs text-center text-[12.5px] text-ink-3">Sessões com 1 minuto ou mais entram nos registros ao encerrar.</p>}
      </div>

      <aside className="w-full shrink-0 overflow-y-auto border-t border-line bg-sidebar px-4 py-4 md:w-80 md:border-t-0 md:border-l scroll-thin">
        <h2 className="mb-2 text-[14px] font-bold">Visão geral</h2>
        <div className="mb-5 grid grid-cols-2 gap-2">
          {[
            ['Pomodoros hoje', String(stats.todayPomos)],
            ['Foco hoje', formatDuration(stats.todayTime)],
            ['Pomodoros no total', String(totals.pomos)],
            ['Foco no total', formatDuration(totals.time)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-panel px-3 py-2">
              <div className="text-[11.5px] text-ink-3">{l}</div>
              <div className="text-[18px] font-bold">{v}</div>
            </div>
          ))}
        </div>
        <h2 className="mb-2 text-[14px] font-bold">Registros de foco</h2>
        {byDay.length === 0 && <p className="text-[13px] text-ink-3">Os registros aparecem aqui depois do primeiro foco.</p>}
        {byDay.map(([d, rs]) => (
          <div key={d} className="mb-3">
            <div className="mb-1 text-[12.5px] font-semibold text-ink-3">{formatDayLabel(d)}</div>
            {rs.map((r) => (
              <div key={r.id} className="group flex items-center gap-2 rounded-md px-1 py-1 text-[13px] hover:bg-hover">
                <span className="w-24 shrink-0 tabular-nums text-ink-3">
                  {new Date(r.start).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}–{new Date(r.end).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </span>
                <span className="min-w-0 flex-1 truncate">{(r.taskId && taskTitles[r.taskId]) || (r.type === 'pomo' ? 'Pomodoro' : 'Cronômetro')}</span>
                <span className="text-ink-3">{formatDuration(r.duration)}</span>
                <button aria-label="Excluir registro" onClick={() => deleteFocusRecord(r.id)} className="text-ink-3 opacity-0 group-hover:opacity-100">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        ))}
      </aside>
      {pick.open && (
        <Popover anchor={pick.anchor} onClose={pick.close}>
          <TaskPicker onPick={f.setTask} onClose={pick.close} />
        </Popover>
      )}
    </div>
  )
}
