import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react'
import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { updateTask } from '../db/ops'
import type { Task } from '../db/types'
import { useCtx } from '../hooks/data'
import { addDays, diffDays, fromDateStr, MONTHS_SHORT, rangeDays, startOfWeek, WEEKDAYS_SHORT } from '../lib/dates'
import { PRIORITY_COLOR, sortTasks, type Group } from '../lib/views'
import { useUI } from '../store/ui'

const LEFT = 208

interface Drag {
  id: string
  mode: 'move' | 'resize'
  x0: number
  delta: number
}

export function TimelineView({ groups, onRowMenu }: { tasks: Task[]; groups: Group[]; onRowMenu: (e: MouseEvent, t: Task) => void }) {
  const ctx = useCtx()
  const openTask = useUI((s) => s.openTask)
  const selected = useUI((s) => s.selectedTaskId)
  const [start, setStart] = useState(() => addDays(startOfWeek(ctx.today, ctx.settings.weekStart), -7))
  const [w, setW] = useState(40)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const days = rangeDays(start, addDays(start, 48))

  const onDown = (e: PointerEvent, t: Task, mode: Drag['mode']) => {
    e.stopPropagation()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    dragRef.current = { id: t.id, mode, x0: e.clientX, delta: 0 }
    setDrag(dragRef.current)
  }
  const onMove = (e: PointerEvent) => {
    if (!dragRef.current) return
    const delta = Math.round((e.clientX - dragRef.current.x0) / w)
    if (delta !== dragRef.current.delta) {
      dragRef.current = { ...dragRef.current, delta }
      setDrag(dragRef.current)
    }
  }
  const onUp = async (t: Task) => {
    const d = dragRef.current
    dragRef.current = null
    setDrag(null)
    if (!d) return
    if (d.delta === 0) {
      openTask(t.id)
      return
    }
    if (!t.date) return
    if (d.mode === 'move') {
      await updateTask(t.id, { date: addDays(t.date, d.delta), endDate: t.endDate ? addDays(t.endDate, d.delta) : null })
    } else {
      const end = addDays(t.endDate ?? t.date, d.delta)
      await updateTask(t.id, { endDate: end < t.date ? t.date : end })
    }
  }

  const rows = groups.flatMap((g) => {
    const ts = sortTasks(g.tasks.filter((t) => !t.parentId), 'date')
    return [{ kind: 'group' as const, g }, ...ts.map((t) => ({ kind: 'task' as const, t }))]
  })
  const todayX = diffDays(ctx.today, start) * w

  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 md:px-6">
      <div className="mb-2 flex items-center gap-1 text-ink-2">
        <button aria-label="Semana anterior" onClick={() => setStart(addDays(start, -7))} className="rounded p-1 hover:bg-hover"><ChevronLeft size={17} /></button>
        <button onClick={() => setStart(addDays(startOfWeek(ctx.today, ctx.settings.weekStart), -7))} className="rounded px-2 py-0.5 text-[13px] font-semibold hover:bg-hover">Hoje</button>
        <button aria-label="Próxima semana" onClick={() => setStart(addDays(start, 7))} className="rounded p-1 hover:bg-hover"><ChevronRight size={17} /></button>
        <span className="flex-1" />
        <button aria-label="Diminuir zoom" onClick={() => setW(Math.max(22, w - 8))} className="rounded p-1 hover:bg-hover"><ZoomOut size={16} /></button>
        <button aria-label="Aumentar zoom" onClick={() => setW(Math.min(80, w + 8))} className="rounded p-1 hover:bg-hover"><ZoomIn size={16} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line scroll-thin">
        <div style={{ width: LEFT + days.length * w }} className="relative">
          <div className="sticky top-0 z-20 flex h-12 border-b border-line bg-panel">
            <div style={{ width: LEFT }} className="sticky left-0 z-30 shrink-0 border-r border-line bg-sidebar" />
            {days.map((d) => {
              const dt = fromDateStr(d)
              const first = dt.getDate() === 1 || d === start
              return (
                <div key={d} style={{ width: w }} className={`shrink-0 border-r border-line/60 text-center text-[11px] ${d === ctx.today ? 'font-bold text-accent' : 'text-ink-3'}`}>
                  <div className="h-5 truncate pt-0.5 font-semibold text-ink-2">{first ? MONTHS_SHORT[dt.getMonth()] : ''}</div>
                  <div>{w >= 34 ? WEEKDAYS_SHORT[dt.getDay()].slice(0, 1).toUpperCase() : ''}{dt.getDate()}</div>
                </div>
              )
            })}
          </div>
          <div className="pointer-events-none absolute top-12 bottom-0 z-0 w-px bg-accent" style={{ left: LEFT + todayX + w / 2 }} />
          {rows.map((r) => {
            if (r.kind === 'group')
              return (
                <div key={`g-${r.g.key}`} className="flex h-8">
                  <div style={{ width: LEFT }} className="sticky left-0 z-10 flex shrink-0 items-center border-r border-line bg-sidebar px-3 text-[12.5px] font-bold text-ink-2">
                    {r.g.title || 'Tarefas'}
                  </div>
                </div>
              )
            const t = r.t
            const d = drag?.id === t.id ? drag : null
            const color = PRIORITY_COLOR[t.priority] === 'var(--p-none)' ? 'var(--accent)' : PRIORITY_COLOR[t.priority]
            return (
              <div key={t.id} className="flex h-9">
                <button
                  onClick={() => openTask(t.id)}
                  onContextMenu={(e) => onRowMenu(e, t)}
                  style={{ width: LEFT }}
                  className={`sticky left-0 z-10 flex shrink-0 items-center border-r border-line px-3 text-left text-[13px] ${selected === t.id ? 'bg-active' : 'bg-sidebar hover:bg-hover'}`}
                >
                  <span className="truncate">{t.title}</span>
                </button>
                <div className="relative flex-1">
                  {!t.date ? (
                    <div className="absolute inset-0 flex">
                      {days.map((day) => (
                        <button
                          key={day}
                          aria-label={`Definir data ${day}`}
                          style={{ width: w }}
                          onClick={() => updateTask(t.id, { date: day })}
                          className="h-full shrink-0 opacity-0 hover:bg-accent-soft hover:opacity-100"
                        />
                      ))}
                    </div>
                  ) : (
                    <div
                      onPointerDown={(e) => onDown(e, t, 'move')}
                      onPointerMove={onMove}
                      onPointerUp={() => onUp(t)}
                      onContextMenu={(e) => onRowMenu(e, t)}
                      style={{
                        left: (diffDays(t.date, start) + (d?.mode === 'move' ? d.delta : 0)) * w + 2,
                        width: Math.max(1, diffDays(t.endDate ?? t.date, t.date) + 1 + (d?.mode === 'resize' ? d.delta : 0)) * w - 4,
                        background: `color-mix(in srgb, ${color} 22%, var(--panel))`,
                        borderColor: color,
                      }}
                      className={`absolute top-1.5 flex h-6 cursor-grab touch-none items-center overflow-hidden rounded-md border-l-[3px] px-2 text-[12px] ${t.status ? 'line-through opacity-50' : ''}`}
                    >
                      <span className="truncate">{t.title}</span>
                      <span
                        onPointerDown={(e) => onDown(e, t, 'resize')}
                        onPointerMove={onMove}
                        onPointerUp={() => onUp(t)}
                        className="absolute top-0 right-0 h-full w-2 cursor-ew-resize"
                      />
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
