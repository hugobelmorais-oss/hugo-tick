import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, PanelRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { db } from '../db/db'
import { updateSettings, useSettings } from '../db/settings'
import { updateTask } from '../db/ops'
import type { Task } from '../db/types'
import { useCtx, useOpenTasks } from '../hooks/data'
import {
  addDays,
  addMonths,
  diffDays,
  formatDayLabel,
  formatLongDate,
  formatMonthYear,
  formatTime,
  fromDateStr,
  rangeDays,
  startOfMonth,
  startOfWeek,
  WEEKDAYS_SHORT,
} from '../lib/dates'
import { toggleDone } from '../lib/actions'
import { occurrencesBetween } from '../lib/recurrence'
import { PRIORITY_COLOR } from '../lib/views'
import { useUI } from '../store/ui'
import { QuickAdd } from '../components/QuickAdd'
import { TaskRow } from '../components/TaskRow'
import { Popover, TaskCheckbox } from '../components/ui'

type View = 'month' | 'week' | 'day' | 'multi' | 'agenda'
type Pt = HTMLElement | { x: number; y: number }
const HOUR = 48

interface Occ {
  task: Task
  date: string
  virtual: boolean
}

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
const fromMin = (m: number) => {
  const c = Math.max(0, Math.min(24 * 60 - 15, m))
  return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`
}

function colorOf(t: Task, listColor?: string | null) {
  return listColor ?? (t.priority ? PRIORITY_COLOR[t.priority] : 'var(--accent)')
}

function Chip({ occ, listColor, compact = false }: { occ: Occ; listColor?: string | null; compact?: boolean }) {
  const settings = useSettings()
  const openTask = useUI((s) => s.openTask)
  const { task: t, virtual } = occ
  const drag = useDraggable({ id: `occ:${t.id}:${occ.date}`, data: { task: t }, disabled: virtual || t.status !== 0 })
  const c = colorOf(t, listColor)
  const done = t.status !== 0
  return (
    <div
      ref={drag.setNodeRef}
      {...drag.attributes}
      {...drag.listeners}
      onClick={(e) => {
        e.stopPropagation()
        openTask(t.id)
      }}
      style={{
        background: `color-mix(in srgb, ${c} ${done ? 8 : 18}%, var(--panel))`,
        borderColor: c,
        opacity: drag.isDragging ? 0.3 : virtual ? 0.55 : 1,
      }}
      className={`flex cursor-pointer items-center gap-1 truncate rounded-[5px] border-l-[3px] px-1.5 text-[12px] leading-[20px] ${done ? 'text-ink-3 line-through' : 'text-ink'} ${compact ? '' : 'mb-0.5'}`}
      title={t.title}
    >
      {t.time && <span className="shrink-0 text-ink-2">{formatTime(t.time, settings.timeFormat)}</span>}
      <span className="truncate">{t.title}</span>
    </div>
  )
}

function DayCell({ day, month, occs, listColor, onCreate }: { day: string; month: string; occs: Occ[]; listColor: (t: Task) => string | null | undefined; onCreate: (el: HTMLElement, day: string) => void }) {
  const ctx = useCtx()
  const drop = useDroppable({ id: `calday:${day}`, data: { day } })
  const inMonth = day.slice(0, 7) === month.slice(0, 7)
  const shown = occs.slice(0, 4)
  const [more, setMore] = useState<HTMLElement | null>(null)
  return (
    <div
      ref={drop.setNodeRef}
      onClick={(e) => onCreate(e.currentTarget, day)}
      className={`min-h-0 overflow-hidden border-r border-b border-line p-1 ${drop.isOver ? 'bg-accent-soft' : ''} ${inMonth ? '' : 'bg-sidebar/60'}`}
    >
      <div className="mb-0.5 flex justify-end">
        <span
          className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12.5px] ${
            day === ctx.today ? 'bg-accent font-bold text-white' : inMonth ? 'text-ink-2' : 'text-ink-3'
          }`}
        >
          {Number(day.slice(8)) === 1 ? `${Number(day.slice(8))}/${Number(day.slice(5, 7))}` : Number(day.slice(8))}
        </span>
      </div>
      {shown.map((o) => (
        <Chip key={`${o.task.id}:${o.date}`} occ={o} listColor={listColor(o.task)} />
      ))}
      {occs.length > shown.length && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            setMore(e.currentTarget)
          }}
          className="px-1 text-[11.5px] font-semibold text-ink-3 hover:text-accent"
        >
          +{occs.length - shown.length} mais
        </button>
      )}
      {more && (
        <Popover anchor={more} onClose={() => setMore(null)}>
          <div className="w-64 p-2">
            <div className="mb-1 text-[13px] font-bold">{formatLongDate(day)}</div>
            {occs.map((o) => (
              <Chip key={`${o.task.id}:${o.date}`} occ={o} listColor={listColor(o.task)} />
            ))}
          </div>
        </Popover>
      )}
    </div>
  )
}

function layoutDay(occs: Occ[]) {
  const items = occs
    .filter((o) => o.task.time)
    .map((o) => {
      const s = toMin(o.task.time!)
      const e = o.task.endTime && (!o.task.endDate || o.task.endDate === o.task.date) ? Math.max(s + 15, toMin(o.task.endTime)) : s + 60
      return { o, s, e, lane: 0, lanes: 1 }
    })
    .sort((a, b) => a.s - b.s || b.e - a.e)
  const clusters: (typeof items)[] = []
  let cur: typeof items = []
  let end = -1
  for (const it of items) {
    if (it.s >= end && cur.length) {
      clusters.push(cur)
      cur = []
    }
    cur.push(it)
    end = Math.max(end, it.e)
  }
  if (cur.length) clusters.push(cur)
  for (const cl of clusters) {
    const laneEnds: number[] = []
    for (const it of cl) {
      let lane = laneEnds.findIndex((e) => e <= it.s)
      if (lane === -1) lane = laneEnds.length
      laneEnds[lane] = it.e
      it.lane = lane
    }
    for (const it of cl) it.lanes = laneEnds.length
  }
  return items
}

function TimeColumn({ day, occs, listColor, onCreate }: { day: string; occs: Occ[]; listColor: (t: Task) => string | null | undefined; onCreate: (el: Pt, day: string, time: string) => void }) {
  const ctx = useCtx()
  const settings = useSettings()
  const openTask = useUI((s) => s.openTask)
  const drop = useDroppable({ id: `calcol:${day}`, data: { day } })
  const items = layoutDay(occs)
  const now = new Date()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  return (
    <div
      ref={drop.setNodeRef}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        const min = Math.floor(((e.clientY - r.top) / HOUR) * 2) * 30
        onCreate({ x: e.clientX, y: e.clientY }, day, fromMin(min))
      }}
      className={`relative flex-1 border-r border-line ${drop.isOver ? 'bg-accent-soft/50' : ''}`}
      style={{ height: 24 * HOUR }}
    >
      {Array.from({ length: 24 }, (_, h) => (
        <div key={h} className="border-b border-line/60" style={{ height: HOUR }} />
      ))}
      {day === ctx.today && <div className="absolute inset-x-0 z-10 h-0.5 bg-p-high" style={{ top: (nowMin / 60) * HOUR }} />}
      {items.map(({ o, s, e, lane, lanes }) => {
        const t = o.task
        const c = colorOf(t, listColor(t))
        return (
          <DraggableBlock key={`${t.id}:${o.date}`} occ={o}>
            <div
              onClick={(ev) => {
                ev.stopPropagation()
                openTask(t.id)
              }}
              style={{
                top: (s / 60) * HOUR,
                height: Math.max(20, ((e - s) / 60) * HOUR - 2),
                left: `calc(${(lane / lanes) * 100}% + 2px)`,
                width: `calc(${100 / lanes}% - 4px)`,
                background: `color-mix(in srgb, ${c} ${t.status ? 8 : 20}%, var(--panel))`,
                borderColor: c,
                opacity: o.virtual ? 0.55 : 1,
              }}
              className={`absolute z-[5] overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-[12px] leading-tight ${t.status ? 'text-ink-3 line-through' : ''}`}
            >
              <div className="flex items-start gap-1">
                {!o.virtual && (
                  <span className="mt-px" onClick={(ev) => ev.stopPropagation()}>
                    <TaskCheckbox priority={t.priority} status={t.status} size={12} onToggle={() => toggleDone(t)} />
                  </span>
                )}
                <span className="font-semibold">{t.title}</span>
              </div>
              <div className="text-[11px] text-ink-2">
                {formatTime(t.time!, settings.timeFormat)}
                {t.endTime ? ` – ${formatTime(t.endTime, settings.timeFormat)}` : ''}
              </div>
            </div>
          </DraggableBlock>
        )
      })}
    </div>
  )
}

function DraggableBlock({ occ, children }: { occ: Occ; children: ReactNode }) {
  const drag = useDraggable({ id: `occ:${occ.task.id}:${occ.date}`, data: { task: occ.task }, disabled: occ.virtual || occ.task.status !== 0 })
  return (
    <div ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} style={{ opacity: drag.isDragging ? 0.3 : 1 }}>
      {children}
    </div>
  )
}

function AllDayRow({ days, byDay, listColor }: { days: string[]; byDay: Map<string, Occ[]>; listColor: (t: Task) => string | null | undefined }) {
  return (
    <div className="flex border-b border-line">
      <div className="w-14 shrink-0 border-r border-line py-1 pr-1 text-right text-[11px] text-ink-3">dia todo</div>
      {days.map((d) => (
        <AllDayCell key={d} day={d} occs={(byDay.get(d) ?? []).filter((o) => !o.task.time)} listColor={listColor} />
      ))}
    </div>
  )
}

function AllDayCell({ day, occs, listColor }: { day: string; occs: Occ[]; listColor: (t: Task) => string | null | undefined }) {
  const drop = useDroppable({ id: `calday:${day}`, data: { day } })
  return (
    <div ref={drop.setNodeRef} className={`max-h-28 min-h-8 flex-1 overflow-y-auto border-r border-line p-0.5 scroll-thin ${drop.isOver ? 'bg-accent-soft' : ''}`}>
      {occs.map((o) => (
        <Chip key={`${o.task.id}:${o.date}`} occ={o} listColor={listColor(o.task)} />
      ))}
    </div>
  )
}

export default function CalendarModule() {
  const ctx = useCtx()
  const settings = useSettings()
  const open = useOpenTasks() ?? []
  const [view, setView] = useState<View>(settings.calendarView)
  const [anchor, setAnchor] = useState(ctx.today)
  const [create, setCreate] = useState<{ el: Pt; day: string; time?: string } | null>(null)
  const [panel, setPanel] = useState(false)
  const [dragging, setDragging] = useState<Task | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }))

  const range = useMemo(() => {
    switch (view) {
      case 'month': {
        const s = startOfWeek(startOfMonth(anchor), settings.weekStart)
        return { from: s, to: addDays(s, 41) }
      }
      case 'week': {
        const s = startOfWeek(anchor, settings.weekStart)
        return { from: s, to: addDays(s, 6) }
      }
      case 'multi':
        return { from: anchor, to: addDays(anchor, 2) }
      case 'day':
        return { from: anchor, to: anchor }
      case 'agenda':
        return { from: anchor, to: addDays(anchor, 30) }
    }
  }, [view, anchor, settings.weekStart])

  const closed = useLiveQuery(
    () => (settings.calendarShowCompleted ? db.tasks.where('date').between(range.from, range.to, true, true).filter((t) => t.status !== 0 && !t.deleted).toArray() : []),
    [range.from, range.to, settings.calendarShowCompleted],
  ) ?? []

  const byDay = useMemo(() => {
    const m = new Map<string, Occ[]>()
    const push = (d: string, o: Occ) => {
      if (d < range.from || d > range.to) return
      m.set(d, [...(m.get(d) ?? []), o])
    }
    for (const t of [...open, ...closed]) {
      if (!t.date || t.kind === 'note' || t.deleted) continue
      const end = t.endDate && t.endDate > t.date ? t.endDate : t.date
      if (end !== t.date && !t.time) {
        for (const d of rangeDays(t.date < range.from ? range.from : t.date, end > range.to ? range.to : end)) push(d, { task: t, date: d, virtual: false })
      } else push(t.date, { task: t, date: t.date, virtual: false })
      if (t.repeat && t.status === 0) {
        for (const d of occurrencesBetween(t.repeat, t.repeatBase ?? t.date, addDays(t.date, 1), range.to, 60)) push(d, { task: t, date: d, virtual: true })
      }
    }
    for (const [, arr] of m) arr.sort((a, b) => (a.task.time ?? '00:00').localeCompare(b.task.time ?? '00:00') || b.task.priority - a.task.priority)
    return m
  }, [open, closed, range.from, range.to])

  const listColor = (t: Task) => ctx.lists.find((l) => l.id === t.listId)?.color

  useEffect(() => {
    if (scrollRef.current && (view === 'week' || view === 'day' || view === 'multi')) scrollRef.current.scrollTop = 7 * HOUR
  }, [view])

  const step = (dir: 1 | -1) => {
    if (view === 'month') setAnchor(addMonths(anchor, dir))
    else if (view === 'week') setAnchor(addDays(anchor, 7 * dir))
    else if (view === 'multi') setAnchor(addDays(anchor, 3 * dir))
    else if (view === 'day') setAnchor(addDays(anchor, dir))
    else setAnchor(addDays(anchor, 30 * dir))
  }
  const setV = (v: View) => {
    setView(v)
    updateSettings({ calendarView: v })
  }

  const onDragEnd = async (e: DragEndEvent) => {
    setDragging(null)
    const t = e.active.data.current?.task as Task | undefined
    const over = e.over
    if (!t || !over) return
    const id = String(over.id)
    const day = over.data.current?.day as string | undefined
    if (!day) return
    if (id.startsWith('calday:')) {
      const shift = t.date ? diffDays(day, t.date) : 0
      await updateTask(t.id, { date: day, endDate: t.endDate ? addDays(t.endDate, shift) : null })
    } else if (id.startsWith('calcol:')) {
      const top = (e.active.rect.current.translated?.top ?? 0) - over.rect.top
      const min = Math.round(((top / HOUR) * 60) / 15) * 15
      const dur = t.time && t.endTime ? toMin(t.endTime) - toMin(t.time) : null
      const time = fromMin(min)
      await updateTask(t.id, { date: day, time, endDate: dur ? day : t.endDate && !t.time ? null : t.endDate, endTime: dur ? fromMin(min + dur) : null, reminders: t.reminders.length ? t.reminders.filter((r) => r <= 0) : t.reminders })
    }
  }

  const crosses = range.from.slice(0, 7) !== range.to.slice(0, 7)
  const title =
    view === 'day'
      ? formatLongDate(anchor)
      : view === 'month' || !crosses
        ? formatMonthYear(view === 'month' ? anchor : range.from)
        : `${formatMonthYear(range.from).split(' ')[0].slice(0, 3)} – ${formatMonthYear(range.to).split(' ')[0].slice(0, 3)} ${range.to.slice(0, 4)}`
  const days = rangeDays(range.from, range.to)
  const wk = Array.from({ length: 7 }, (_, i) => WEEKDAYS_SHORT[(i + settings.weekStart) % 7])
  const undated = open.filter((t) => !t.date && t.kind !== 'note' && !t.parentId)

  return (
    <DndContext sensors={sensors} onDragStart={(e) => setDragging((e.active.data.current?.task as Task) ?? null)} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 px-4 pt-4 pb-2 md:px-6">
          <h1 className="min-w-0 flex-1 truncate text-[21px] font-bold">{title}</h1>
          <div className="flex items-center gap-0.5">
            <button aria-label="Anterior" onClick={() => step(-1)} className="rounded p-1 hover:bg-hover"><ChevronLeft size={18} /></button>
            <button onClick={() => setAnchor(ctx.today)} className="rounded-md px-2 py-1 text-[13px] font-semibold hover:bg-hover">Hoje</button>
            <button aria-label="Próximo" onClick={() => step(1)} className="rounded p-1 hover:bg-hover"><ChevronRight size={18} /></button>
          </div>
          <div className="flex rounded-lg bg-hover p-0.5 text-[12.5px] font-semibold">
            {([['month', 'Mês'], ['week', 'Semana'], ['multi', '3 dias'], ['day', 'Dia'], ['agenda', 'Agenda']] as [View, string][]).map(([v, l]) => (
              <button key={v} onClick={() => setV(v)} className={`rounded-md px-2.5 py-1 ${view === v ? 'bg-panel text-ink shadow-sm' : 'text-ink-3'}`}>
                {l}
              </button>
            ))}
          </div>
          <button
            title="Concluídas no calendário"
            onClick={() => updateSettings({ calendarShowCompleted: !settings.calendarShowCompleted })}
            className={`rounded-md px-2 py-1 text-[12.5px] ${settings.calendarShowCompleted ? 'text-accent' : 'text-ink-3'} hover:bg-hover`}
          >
            ✓ Concluídas
          </button>
          <button title="Tarefas sem data" aria-label="Tarefas sem data" onClick={() => setPanel(!panel)} className={`rounded-md p-1.5 hover:bg-hover ${panel ? 'text-accent' : 'text-ink-2'}`}>
            <PanelRight size={18} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col px-2 pb-2 md:px-4">
            {view === 'month' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border-t border-l border-line">
                <div className="grid grid-cols-7 border-b border-line text-center text-[12px] text-ink-3">
                  {wk.map((w) => (
                    <div key={w} className="border-r border-line py-1">{w}</div>
                  ))}
                </div>
                <div className="grid flex-1 grid-cols-7 grid-rows-6">
                  {days.map((d) => (
                    <DayCell key={d} day={d} month={startOfMonth(anchor)} occs={byDay.get(d) ?? []} listColor={listColor} onCreate={(el, day) => setCreate({ el, day })} />
                  ))}
                </div>
              </div>
            )}

            {(view === 'week' || view === 'day' || view === 'multi') && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line">
                <div className="flex border-b border-line">
                  <div className="w-14 shrink-0 border-r border-line" />
                  {days.map((d) => (
                    <button key={d} onClick={() => { setAnchor(d); setV('day') }} className="flex-1 border-r border-line py-1.5 text-center text-[12px] hover:bg-hover">
                      <span className="text-ink-3">{WEEKDAYS_SHORT[fromDateStr(d).getDay()]} </span>
                      <span className={`ml-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full text-[13px] font-bold ${d === ctx.today ? 'bg-accent text-white' : ''}`}>{Number(d.slice(8))}</span>
                    </button>
                  ))}
                </div>
                <AllDayRow days={days} byDay={byDay} listColor={listColor} />
                <div ref={scrollRef} className="flex-1 overflow-y-auto scroll-thin">
                  <div className="flex">
                    <div className="w-14 shrink-0 border-r border-line">
                      {Array.from({ length: 24 }, (_, h) => (
                        <div key={h} className="relative text-right text-[11px] text-ink-3" style={{ height: HOUR }}>
                          <span className="absolute -top-2 right-1.5">{h === 0 ? '' : formatTime(`${String(h).padStart(2, '0')}:00`, settings.timeFormat)}</span>
                        </div>
                      ))}
                    </div>
                    {days.map((d) => (
                      <TimeColumn key={d} day={d} occs={byDay.get(d) ?? []} listColor={listColor} onCreate={(el, day, time) => setCreate({ el, day, time })} />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {view === 'agenda' && (
              <div className="flex-1 overflow-y-auto px-2 scroll-thin">
                {days.filter((d) => byDay.get(d)?.length).map((d) => (
                  <section key={d} className="mb-3">
                    <div className={`sticky top-0 bg-bg py-1 text-[13px] font-bold ${d === ctx.today ? 'text-accent' : 'text-ink-2'}`}>
                      {formatDayLabel(d)} <span className="font-normal text-ink-3">· {formatLongDate(d)}</span>
                    </div>
                    {(byDay.get(d) ?? []).map((o) => (
                      <div key={`${o.task.id}:${o.date}`} className={o.virtual ? 'opacity-55' : ''}>
                        <TaskRow task={o.task} tags={ctx.tags} list={ctx.lists.find((l) => l.id === o.task.listId)} showList draggable={false} />
                      </div>
                    ))}
                  </section>
                ))}
                {!days.some((d) => byDay.get(d)?.length) && <p className="py-12 text-center text-ink-3">Nada agendado nos próximos 30 dias.</p>}
              </div>
            )}
          </div>

          {panel && (
            <aside className="hidden w-72 shrink-0 flex-col border-l border-line bg-sidebar md:flex">
              <div className="px-4 pt-3 pb-1 text-[13.5px] font-bold">Tarefas sem data</div>
              <p className="px-4 pb-2 text-[12px] text-ink-3">Arraste para um dia ou horário.</p>
              <div className="flex-1 overflow-y-auto px-2 pb-4 scroll-thin">
                {undated.map((t) => (
                  <UndatedItem key={t.id} task={t} />
                ))}
              </div>
            </aside>
          )}
        </div>
      </div>

      {create && (
        <Popover anchor={create.el} onClose={() => setCreate(null)}>
          <div className="w-80 p-3">
            <div className="mb-2 text-[13px] font-bold">
              {formatLongDate(create.day)}
              {create.time ? `, ${formatTime(create.time, settings.timeFormat)}` : ''}
            </div>
            <QuickAdd
              compact
              focusTick={1}
              defaults={{ date: create.day, time: create.time ?? null, endTime: create.time ? fromMin(toMin(create.time) + 60) : null, endDate: create.time ? create.day : null }}
              onCreated={() => setCreate(null)}
            />
          </div>
        </Popover>
      )}
      <DragOverlay dropAnimation={null}>
        {dragging && <div className="max-w-64 truncate rounded-md border border-accent bg-panel px-2 py-1 text-[12.5px] shadow-pop">{dragging.title}</div>}
      </DragOverlay>
    </DndContext>
  )
}

function UndatedItem({ task }: { task: Task }) {
  const drag = useDraggable({ id: `occ:${task.id}:none`, data: { task } })
  const openTask = useUI((s) => s.openTask)
  return (
    <div
      ref={drag.setNodeRef}
      {...drag.attributes}
      {...drag.listeners}
      onClick={() => openTask(task.id)}
      style={{ opacity: drag.isDragging ? 0.3 : 1 }}
      className="mb-1 cursor-grab truncate rounded-md border border-line bg-panel px-2 py-1.5 text-[13px] hover:border-accent"
    >
      {task.title}
    </div>
  )
}

