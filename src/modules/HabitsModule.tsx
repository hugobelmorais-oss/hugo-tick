import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, Check, ChevronLeft, ChevronRight, Flame, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db } from '../db/db'
import { deleteHabit, saveHabit, setCheckin } from '../db/ops'
import { useSettings } from '../db/settings'
import type { Habit, HabitCheckin, HabitFrequency } from '../db/types'
import { useToday } from '../hooks/data'
import {
  addDays,
  addMonths,
  diffDays,
  endOfMonth,
  formatDayLabel,
  formatMonthYear,
  fromDateStr,
  rangeDays,
  startOfMonth,
  startOfWeek,
  WEEKDAYS_SHORT,
} from '../lib/dates'
import { Btn, ColorPicker, Empty, Field, inputCls, Modal } from '../components/ui'

const SECTIONS: { key: Habit['section']; label: string }[] = [
  { key: 'morning', label: 'Manhã' },
  { key: 'afternoon', label: 'Tarde' },
  { key: 'night', label: 'Noite' },
  { key: 'other', label: 'Outros' },
]

export function isDue(h: Habit, date: string): boolean {
  if (date < h.startDate) return false
  switch (h.frequency.type) {
    case 'weekdays':
      return (h.frequency.days ?? []).includes(fromDateStr(date).getDay())
    case 'interval':
      return diffDays(date, h.startDate) % Math.max(1, h.frequency.interval ?? 1) === 0
    default:
      return true
  }
}

function describeFreq(f: HabitFrequency) {
  switch (f.type) {
    case 'daily': return 'Todos os dias'
    case 'weekdays': return (f.days ?? []).sort().map((d) => WEEKDAYS_SHORT[d]).join(', ')
    case 'perWeek': return `${f.perWeek ?? 3} dias por semana`
    case 'interval': return `A cada ${f.interval ?? 2} dias`
  }
}

function streaks(h: Habit, done: Set<string>, today: string) {
  let current = 0
  let d = done.has(today) ? today : addDays(today, -1)
  for (let i = 0; i < 3650 && d >= h.startDate; i++, d = addDays(d, -1)) {
    if (h.frequency.type === 'perWeek' || isDue(h, d)) {
      if (done.has(d)) current++
      else if (h.frequency.type !== 'perWeek') break
      else if (current > 0) break
    }
  }
  let best = 0
  let run = 0
  const sorted = [...done].sort()
  let prev: string | null = null
  for (const day of sorted) {
    if (prev) {
      const gap = rangeDays(addDays(prev, 1), addDays(day, -1)).filter((x) => h.frequency.type === 'perWeek' || isDue(h, x)).length
      run = gap === 0 ? run + 1 : 1
    } else run = 1
    best = Math.max(best, run)
    prev = day
  }
  return { current, best }
}

function HabitEditor({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const today = useToday()
  const [v, setV] = useState<Partial<Habit> & { name: string }>(
    habit ?? { name: '', icon: '📖', color: '#127C77', frequency: { type: 'daily' }, goalType: 'once', goal: 1, step: 1, unit: 'vez', section: 'other', reminders: [], startDate: today },
  )
  const [reminder, setReminder] = useState('')
  const f = v.frequency ?? { type: 'daily' }
  const save = async () => {
    if (!v.name.trim()) return
    await saveHabit({ ...v, name: v.name.trim(), goal: v.goalType === 'once' ? 1 : Math.max(1, v.goal ?? 1) })
    onClose()
  }
  return (
    <Modal
      title={habit ? 'Editar hábito' : 'Novo hábito'}
      onClose={onClose}
      width={500}
      footer={
        <>
          <Btn onClick={onClose}>Cancelar</Btn>
          <Btn kind="primary" onClick={save} disabled={!v.name.trim()}>Salvar</Btn>
        </>
      }
    >
      <div className="flex gap-2">
        <Field label="Ícone">
          <input value={v.icon} onChange={(e) => setV({ ...v, icon: e.target.value.slice(0, 4) })} className={`${inputCls} w-16 text-center text-lg`} />
        </Field>
        <div className="flex-1">
          <Field label="Nome">
            <input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputCls} placeholder="Ex.: Ler 20 páginas" />
          </Field>
        </div>
      </div>
      <Field label="Frase de motivação (opcional)">
        <input value={v.quote ?? ''} onChange={(e) => setV({ ...v, quote: e.target.value })} className={inputCls} />
      </Field>
      <Field label="Cor">
        <ColorPicker value={v.color} onChange={(c) => setV({ ...v, color: c ?? '#127C77' })} allowNone={false} />
      </Field>
      <Field label="Frequência">
        <select value={f.type} onChange={(e) => setV({ ...v, frequency: { type: e.target.value as HabitFrequency['type'], days: [1, 2, 3, 4, 5], perWeek: 3, interval: 2 } })} className={inputCls}>
          <option value="daily">Todos os dias</option>
          <option value="weekdays">Dias específicos da semana</option>
          <option value="perWeek">Alguns dias por semana</option>
          <option value="interval">A cada N dias</option>
        </select>
      </Field>
      {f.type === 'weekdays' && (
        <div className="-mt-1 mb-3 flex gap-1">
          {WEEKDAYS_SHORT.map((w, i) => {
            const on = f.days?.includes(i)
            return (
              <button
                key={w}
                onClick={() => setV({ ...v, frequency: { ...f, days: on ? f.days!.filter((x) => x !== i) : [...(f.days ?? []), i] } })}
                className={`h-8 flex-1 rounded-lg text-[12.5px] font-semibold ${on ? 'bg-accent text-white' : 'bg-hover text-ink-2'}`}
              >
                {w}
              </button>
            )
          })}
        </div>
      )}
      {f.type === 'perWeek' && (
        <input type="number" min={1} max={7} value={f.perWeek ?? 3} onChange={(e) => setV({ ...v, frequency: { ...f, perWeek: +e.target.value } })} className={`${inputCls} -mt-1 mb-3 w-24`} />
      )}
      {f.type === 'interval' && (
        <input type="number" min={2} value={f.interval ?? 2} onChange={(e) => setV({ ...v, frequency: { ...f, interval: +e.target.value } })} className={`${inputCls} -mt-1 mb-3 w-24`} />
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Meta diária">
          <select value={v.goalType} onChange={(e) => setV({ ...v, goalType: e.target.value as Habit['goalType'] })} className={inputCls}>
            <option value="once">Fazer (sim/não)</option>
            <option value="amount">Atingir uma quantidade</option>
          </select>
        </Field>
        <Field label="Período do dia">
          <select value={v.section} onChange={(e) => setV({ ...v, section: e.target.value as Habit['section'] })} className={inputCls}>
            {SECTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </Field>
      </div>
      {v.goalType === 'amount' && (
        <div className="grid grid-cols-3 gap-2">
          <Field label="Quantidade">
            <input type="number" min={1} value={v.goal} onChange={(e) => setV({ ...v, goal: +e.target.value })} className={inputCls} />
          </Field>
          <Field label="Unidade">
            <input value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} className={inputCls} placeholder="páginas" />
          </Field>
          <Field label="Por registro">
            <input type="number" min={1} value={v.step} onChange={(e) => setV({ ...v, step: +e.target.value })} className={inputCls} />
          </Field>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Início">
          <input type="date" value={v.startDate} onChange={(e) => setV({ ...v, startDate: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Meta de dias (opcional)">
          <input type="number" min={0} value={v.targetDays ?? ''} onChange={(e) => setV({ ...v, targetDays: e.target.value ? +e.target.value : null })} className={inputCls} />
        </Field>
      </div>
      <Field label="Lembretes">
        <div className="flex flex-wrap items-center gap-1.5">
          {(v.reminders ?? []).map((r) => (
            <button key={r} onClick={() => setV({ ...v, reminders: v.reminders!.filter((x) => x !== r) })} className="rounded-full bg-hover px-2 py-0.5 text-[12.5px]">
              {r} ×
            </button>
          ))}
          <input type="time" value={reminder} onChange={(e) => setReminder(e.target.value)} className={`${inputCls} w-28 py-1`} />
          <Btn onClick={() => { if (reminder) setV({ ...v, reminders: [...new Set([...(v.reminders ?? []), reminder])].sort() }); setReminder('') }}>Adicionar</Btn>
        </div>
      </Field>
    </Modal>
  )
}

function HabitDetail({ habit, checkins, onEdit }: { habit: Habit; checkins: HabitCheckin[]; onEdit: () => void }) {
  const today = useToday()
  const settings = useSettings()
  const [month, setMonth] = useState(startOfMonth(today))
  const done = new Set(checkins.filter((c) => c.status === 'done').map((c) => c.date))
  const { current, best } = streaks(habit, done, today)
  const monthDays = rangeDays(month, endOfMonth(month))
  const dueThisMonth = monthDays.filter((d) => d <= today && isDue(habit, d)).length
  const doneThisMonth = monthDays.filter((d) => done.has(d)).length
  const first = startOfWeek(month, settings.weekStart)
  const grid = Array.from({ length: 42 }, (_, i) => addDays(first, i))
  const byDate = new Map(checkins.map((c) => [c.date, c]))
  return (
    <aside className="w-full shrink-0 overflow-y-auto border-l border-line bg-panel p-5 md:w-96 scroll-thin">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full text-2xl" style={{ background: `color-mix(in srgb, ${habit.color} 18%, transparent)` }}>
          {habit.icon}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-bold">{habit.name}</h2>
          <p className="text-[12.5px] text-ink-3">{describeFreq(habit.frequency)}</p>
        </div>
        <button aria-label="Editar hábito" onClick={onEdit} className="rounded p-1.5 text-ink-2 hover:bg-hover"><Pencil size={16} /></button>
      </div>
      {habit.quote && <p className="mb-4 text-[13.5px] italic text-ink-2">“{habit.quote}”</p>}
      <div className="mb-5 grid grid-cols-2 gap-2">
        {[
          ['Sequência atual', `${current} dia(s)`],
          ['Melhor sequência', `${best} dia(s)`],
          ['Check-ins no mês', String(doneThisMonth)],
          ['Taxa no mês', dueThisMonth ? `${Math.round((doneThisMonth / dueThisMonth) * 100)}%` : '—'],
          ['Total de check-ins', String(done.size)],
          ...(habit.targetDays ? [['Meta', `${done.size}/${habit.targetDays} dias`]] : []),
        ].map(([l, val]) => (
          <div key={l} className="rounded-xl bg-sidebar px-3 py-2">
            <div className="text-[11.5px] text-ink-3">{l}</div>
            <div className="text-[17px] font-bold">{val}</div>
          </div>
        ))}
      </div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[14px] font-bold">{formatMonthYear(month)}</span>
        <div>
          <button aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))} className="rounded p-1 hover:bg-hover"><ChevronLeft size={16} /></button>
          <button aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))} className="rounded p-1 hover:bg-hover"><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[11.5px] text-ink-3">
        {Array.from({ length: 7 }, (_, i) => <div key={i}>{WEEKDAYS_SHORT[(i + settings.weekStart) % 7]}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-[12.5px]">
        {grid.map((d) => {
          const c = byDate.get(d)
          const isDone = c?.status === 'done'
          const partial = c?.status === 'partial'
          const inMonth = d.slice(0, 7) === month.slice(0, 7)
          return (
            <button
              key={d}
              disabled={d > today || d < habit.startDate}
              onClick={() => setCheckin(habit, d, isDone ? 0 : habit.goal)}
              style={isDone ? { background: habit.color, color: '#fff' } : partial ? { boxShadow: `inset 0 0 0 2px ${habit.color}` } : undefined}
              className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full disabled:opacity-40 ${!inMonth ? 'text-ink-3' : ''} ${!isDone && isDue(habit, d) && d <= today ? 'bg-hover' : ''} ${d === today && !isDone ? 'font-bold text-accent' : ''}`}
            >
              {Number(d.slice(8))}
            </button>
          )
        })}
      </div>
      <div className="mt-6 flex gap-2">
        <Btn onClick={() => saveHabit({ id: habit.id, name: habit.name, archived: habit.archived ? 0 : 1 })} className="flex items-center gap-1.5 border border-line">
          <Archive size={14} /> {habit.archived ? 'Desarquivar' : 'Arquivar'}
        </Btn>
        <Btn kind="ghost" onClick={() => deleteHabit(habit.id)} className="flex items-center gap-1.5 text-p-high">
          <Trash2 size={14} /> Excluir
        </Btn>
      </div>
    </aside>
  )
}

export default function HabitsModule() {
  const today = useToday()
  const [day, setDay] = useState(today)
  const [selected, setSelected] = useState<string | null>(null)
  const [editor, setEditor] = useState<{ habit?: Habit } | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const habits = useLiveQuery(async () => (await db.habits.toArray()).sort((a, b) => a.sortOrder - b.sortOrder), []) ?? []
  const checkins = useLiveQuery(() => db.checkins.toArray(), []) ?? []
  const byHabit = useMemo(() => {
    const m = new Map<string, HabitCheckin[]>()
    for (const c of checkins) m.set(c.habitId, [...(m.get(c.habitId) ?? []), c])
    return m
  }, [checkins])
  const active = habits.filter((h) => !h.archived)
  const due = active.filter((h) => isDue(h, day))
  const week = rangeDays(addDays(today, -6), today)
  const sel = habits.find((h) => h.id === selected)

  return (
    <div className="flex min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 px-4 pt-4 pb-2 md:px-6">
          <h1 className="flex-1 text-[21px] font-bold">Hábitos</h1>
          <button onClick={() => setShowArchived(!showArchived)} className={`rounded-md px-2 py-1 text-[13px] ${showArchived ? 'text-accent' : 'text-ink-3'} hover:bg-hover`}>
            Arquivados
          </button>
          <button aria-label="Novo hábito" onClick={() => setEditor({})} className="rounded-md p-1.5 text-ink-2 hover:bg-hover"><Plus size={19} /></button>
        </header>
        <div className="mb-2 flex gap-1 px-4 md:px-6">
          {week.map((d) => (
            <button
              key={d}
              onClick={() => setDay(d)}
              className={`flex flex-1 flex-col items-center rounded-xl py-1.5 text-[12px] ${d === day ? 'bg-accent text-white' : 'text-ink-2 hover:bg-hover'}`}
            >
              <span>{WEEKDAYS_SHORT[fromDateStr(d).getDay()]}</span>
              <span className="text-[15px] font-bold">{Number(d.slice(8))}</span>
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-24 md:px-6 scroll-thin">
          {!habits.length && <Empty icon={<Flame size={40} strokeWidth={1.3} />} title="Nenhum hábito ainda" text="Crie um hábito com o botão + e registre o progresso todo dia." />}
          {day !== today && <p className="mb-2 text-[12.5px] text-ink-3">Registrando em {formatDayLabel(day).toLowerCase()}.</p>}
          {(showArchived ? [{ key: 'archived' as const, label: 'Arquivados' }] : SECTIONS).map((s) => {
            const list = showArchived ? habits.filter((h) => h.archived) : due.filter((h) => h.section === s.key)
            if (!list.length) return null
            return (
              <section key={s.key} className="mb-3">
                <h2 className="mb-1 px-1 text-[13px] font-bold text-ink-2">{s.label}</h2>
                {list.map((h) => {
                  const cks = byHabit.get(h.id) ?? []
                  const c = cks.find((x) => x.date === day)
                  const val = c?.value ?? 0
                  const done = c?.status === 'done'
                  const doneSet = new Set(cks.filter((x) => x.status === 'done').map((x) => x.date))
                  const { current } = streaks(h, doneSet, today)
                  return (
                    <div
                      key={h.id}
                      onClick={() => setSelected(h.id)}
                      className={`mb-1.5 flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 ${selected === h.id ? 'border-accent bg-active' : 'border-line hover:bg-hover'}`}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl" style={{ background: `color-mix(in srgb, ${h.color} 18%, transparent)` }}>
                        {h.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className={`truncate font-semibold ${done ? 'text-ink-3' : ''}`}>{h.name}</div>
                        <div className="text-[12px] text-ink-3">
                          {h.goalType === 'amount' ? `${val}/${h.goal} ${h.unit}` : done ? 'Feito' : describeFreq(h.frequency)}
                          {current > 0 && <span className="ml-2 text-p-med">🔥 {current}</span>}
                        </div>
                      </div>
                      {!showArchived && (
                        <button
                          aria-label={done ? `Desfazer ${h.name}` : `Registrar ${h.name}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (h.goalType === 'once') setCheckin(h, day, done ? 0 : 1)
                            else setCheckin(h, day, done ? 0 : val + h.step)
                          }}
                          style={done ? { background: h.color, borderColor: h.color } : { borderColor: h.color }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-white"
                        >
                          {done ? <Check size={18} strokeWidth={3} /> : h.goalType === 'amount' ? <Plus size={16} style={{ color: h.color }} /> : null}
                        </button>
                      )}
                    </div>
                  )
                })}
              </section>
            )
          })}
          {!showArchived && habits.length > 0 && !due.length && <p className="py-8 text-center text-ink-3">Nenhum hábito programado para este dia.</p>}
        </div>
      </div>
      {sel && (
        <div className="fixed inset-0 z-40 md:static md:z-auto" onClick={() => setSelected(null)}>
          <div onClick={(e) => e.stopPropagation()} className="ml-auto h-full w-full md:w-auto">
            <HabitDetail habit={sel} checkins={byHabit.get(sel.id) ?? []} onEdit={() => setEditor({ habit: sel })} />
          </div>
        </div>
      )}
      {editor && <HabitEditor habit={editor.habit} onClose={() => setEditor(null)} />}
    </div>
  )
}
