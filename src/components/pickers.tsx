import { Bell, CalendarPlus, Folder as FolderIcon, ChevronLeft, ChevronRight, Clock, Flag, Hash, Moon, Repeat, Sun, Sunrise } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSettings } from '../db/settings'
import type { Folder, Priority, Tag, Task, TaskList } from '../db/types'
import {
  addDays,
  addMonths,
  formatTime,
  fromDateStr,
  MONTHS_LONG,
  startOfMonth,
  startOfWeek,
  todayStr,
  WEEKDAYS_SHORT,
} from '../lib/dates'
import { normalize, stripEmoji } from '../lib/parse'
import { buildRule, describeRepeat, presetRules, specFromRule, type RepeatSpec } from '../lib/recurrence'
import { PRIORITY_COLOR, PRIORITY_LABEL } from '../lib/views'
import { Btn, inputCls, Modal, Popover, usePopover, type MenuItem, MenuList } from './ui'

/* ---------- mini calendar ---------- */

export function MiniCalendar({
  value,
  rangeEnd,
  onPick,
  marks,
}: {
  value?: string | null
  rangeEnd?: string | null
  onPick: (d: string) => void
  marks?: Set<string>
}) {
  const settings = useSettings()
  const today = todayStr()
  const [month, setMonth] = useState(startOfMonth(value ?? today))
  const first = startOfWeek(month, settings.weekStart)
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i))
  const m = fromDateStr(month)
  const wk = Array.from({ length: 7 }, (_, i) => WEEKDAYS_SHORT[(i + settings.weekStart) % 7])
  return (
    <div className="select-none">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-[13.5px] font-bold">
          {MONTHS_LONG[m.getMonth()]} {m.getFullYear()}
        </span>
        <div className="flex gap-0.5">
          <button aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))} className="rounded p-1 hover:bg-hover">
            <ChevronLeft size={16} />
          </button>
          <button aria-label="Hoje" onClick={() => setMonth(startOfMonth(today))} className="rounded px-1.5 text-xs text-ink-2 hover:bg-hover">
            •
          </button>
          <button aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))} className="rounded p-1 hover:bg-hover">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[11.5px] text-ink-3">
        {wk.map((w) => (
          <div key={w} className="py-1">{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 text-center text-[13px]">
        {days.map((d) => {
          const inMonth = d.slice(0, 7) === month.slice(0, 7)
          const sel = d === value || d === rangeEnd
          const inRange = value && rangeEnd && d > value && d < rangeEnd
          return (
            <button
              key={d}
              onClick={() => onPick(d)}
              className={`relative mx-auto my-0.5 flex h-8 w-8 items-center justify-center rounded-full ${
                sel ? 'bg-accent font-bold text-white' : inRange ? 'bg-accent-soft' : 'hover:bg-hover'
              } ${!inMonth && !sel ? 'text-ink-3' : ''} ${d === today && !sel ? 'font-bold text-accent' : ''}`}
            >
              {Number(d.slice(8))}
              {marks?.has(d) && !sel && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-ink-3" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- reminders ---------- */

export function reminderLabel(min: number, allDay: boolean): string {
  if (!allDay) {
    if (min === 0) return 'No horário'
    const a = -min
    if (a % 1440 === 0) return `${a / 1440} dia(s) antes`
    if (a % 60 === 0) return `${a / 60} h antes`
    return `${a} min antes`
  }
  const dayOff = Math.floor(min / 1440)
  const mins = ((min % 1440) + 1440) % 1440
  const hhmm = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
  if (dayOff === 0) return `No dia (${hhmm})`
  return `${-dayOff} dia(s) antes (${hhmm})`
}

export const TIMED_REMINDERS = [0, -5, -15, -30, -60, -1440]
export const ALLDAY_REMINDERS = [540, 540 - 1440, 540 - 2880, 540 - 10080]

/* ---------- repeat editor ---------- */

function RepeatEditor({
  date,
  value,
  repeatFrom,
  onSave,
  onClose,
}: {
  date: string
  value?: string | null
  repeatFrom: 'due' | 'completion'
  onSave: (rule: string, from: 'due' | 'completion') => void
  onClose: () => void
}) {
  const [spec, setSpec] = useState<RepeatSpec>(() => {
    const s = specFromRule(value, date)
    if (!value) s.freq = 'WEEKLY'
    if (s.freq === 'WEEKLY' && !s.weekdays?.length) s.weekdays = [fromDateStr(date).getDay()]
    return s
  })
  const [from, setFrom] = useState(repeatFrom)
  const [end, setEnd] = useState<'never' | 'count' | 'until'>(spec.count ? 'count' : spec.until ? 'until' : 'never')
  const d = fromDateStr(date)
  const nth = Math.ceil(d.getDate() / 7)
  const rule = buildRule({
    ...spec,
    count: end === 'count' ? spec.count ?? 10 : null,
    until: end === 'until' ? spec.until ?? addMonths(date, 3) : null,
  })
  return (
    <Modal
      title="Repetição personalizada"
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Cancelar</Btn>
          <Btn kind="primary" onClick={() => onSave(rule, from)}>Salvar</Btn>
        </>
      }
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="text-ink-2">A cada</span>
        <input
          type="number"
          min={1}
          value={spec.interval}
          onChange={(e) => setSpec({ ...spec, interval: Math.max(1, +e.target.value) })}
          className={`${inputCls} w-20`}
        />
        <select value={spec.freq} onChange={(e) => setSpec({ ...spec, freq: e.target.value as RepeatSpec['freq'] })} className={`${inputCls} w-36`}>
          <option value="DAILY">dia(s)</option>
          <option value="WEEKLY">semana(s)</option>
          <option value="MONTHLY">mês(es)</option>
          <option value="YEARLY">ano(s)</option>
        </select>
      </div>
      {spec.freq === 'WEEKLY' && (
        <div className="mb-3 flex gap-1">
          {WEEKDAYS_SHORT.map((w, i) => {
            const on = spec.weekdays?.includes(i)
            return (
              <button
                key={w}
                onClick={() => {
                  const cur = new Set(spec.weekdays ?? [])
                  if (on) cur.delete(i)
                  else cur.add(i)
                  setSpec({ ...spec, weekdays: [...cur] })
                }}
                className={`h-9 flex-1 rounded-lg text-[12.5px] font-semibold ${on ? 'bg-accent text-white' : 'bg-hover text-ink-2'}`}
              >
                {w}
              </button>
            )
          })}
        </div>
      )}
      {spec.freq === 'MONTHLY' && (
        <div className="mb-3 flex flex-col gap-1.5 text-[13.5px]">
          <label className="flex items-center gap-2">
            <input type="radio" checked={!spec.nthWeekday} onChange={() => setSpec({ ...spec, nthWeekday: null, monthDay: d.getDate() })} />
            No dia {d.getDate()}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={!!spec.nthWeekday}
              onChange={() => setSpec({ ...spec, nthWeekday: { n: nth > 4 ? -1 : nth, day: d.getDay() }, monthDay: null })}
            />
            Na {nth > 4 ? 'última' : `${nth}ª`} {WEEKDAYS_SHORT[d.getDay()]} do mês
          </label>
        </div>
      )}
      <div className="mb-3">
        <div className="mb-1 text-[12.5px] font-semibold text-ink-2">Termina</div>
        <div className="flex flex-wrap items-center gap-3 text-[13.5px]">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={end === 'never'} onChange={() => setEnd('never')} /> Nunca
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={end === 'count'} onChange={() => setEnd('count')} /> Após
            <input
              type="number"
              min={1}
              disabled={end !== 'count'}
              value={spec.count ?? 10}
              onChange={(e) => setSpec({ ...spec, count: Math.max(1, +e.target.value) })}
              className={`${inputCls} w-16 py-0.5`}
            />
            vezes
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={end === 'until'} onChange={() => setEnd('until')} /> Em
            <input
              type="date"
              disabled={end !== 'until'}
              value={spec.until ?? addMonths(date, 3)}
              onChange={(e) => setSpec({ ...spec, until: e.target.value })}
              className={`${inputCls} w-40 py-0.5`}
            />
          </label>
        </div>
      </div>
      <div className="mb-2">
        <div className="mb-1 text-[12.5px] font-semibold text-ink-2">Calcular a próxima a partir</div>
        <div className="flex gap-4 text-[13.5px]">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={from === 'due'} onChange={() => setFrom('due')} /> da data prevista
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={from === 'completion'} onChange={() => setFrom('completion')} /> da conclusão
          </label>
        </div>
      </div>
      <p className="mt-3 rounded-lg bg-hover px-3 py-2 text-[13px] text-ink-2">{describeRepeat(rule, from)}</p>
    </Modal>
  )
}

/* ---------- date picker ---------- */

export interface DateValue {
  date: string | null
  time: string | null
  endDate: string | null
  endTime: string | null
  reminders: number[]
  repeat: string | null
  repeatFrom: 'due' | 'completion'
}

export function DatePickerPanel({ initial, onDone, onCancel }: { initial: DateValue; onDone: (v: DateValue) => void; onCancel: () => void }) {
  const settings = useSettings()
  const [v, setV] = useState<DateValue>(initial)
  const [mode, setMode] = useState<'date' | 'range'>(initial.endDate || initial.endTime ? 'range' : 'date')
  const [pickingEnd, setPickingEnd] = useState(false)
  const [customRepeat, setCustomRepeat] = useState(false)
  const timeMenu = usePopover()
  const remMenu = usePopover()
  const repMenu = usePopover()
  const today = todayStr()
  const allDay = !v.time

  const setDate = (d: string | null) => {
    if (!d) return setV({ ...v, date: null, time: null, endDate: null, endTime: null, reminders: [], repeat: null })
    const reminders = v.date ? v.reminders : settings.defaultReminder !== null && v.reminders.length === 0 ? [allDay ? 540 : settings.defaultReminder] : v.reminders
    setV({ ...v, date: d, reminders })
  }

  const pick = (d: string) => {
    if (mode === 'range') {
      if (!pickingEnd || !v.date || d < v.date) {
        setV({ ...v, date: d, endDate: v.endDate && v.endDate >= d ? v.endDate : d })
        setPickingEnd(true)
      } else {
        setV({ ...v, endDate: d })
        setPickingEnd(false)
      }
    } else setDate(d)
  }

  const times = useMemo(() => {
    const out: string[] = []
    for (let h = 0; h < 24; h++) for (const m of ['00', '30']) out.push(`${String(h).padStart(2, '0')}:${m}`)
    return out
  }, [])

  const reminderItems: MenuItem[] = [
    { label: 'Nenhum', checked: v.reminders.length === 0, onClick: () => setV({ ...v, reminders: [] }) },
    ...(allDay ? ALLDAY_REMINDERS : TIMED_REMINDERS).map((m) => ({
      label: reminderLabel(m, allDay),
      checked: v.reminders.includes(m),
      onClick: () =>
        setV({ ...v, reminders: v.reminders.includes(m) ? v.reminders.filter((x) => x !== m) : [...v.reminders, m].sort((a, b) => a - b) }),
    })),
  ]

  const base = v.date ?? today
  const repeatItems: MenuItem[] = [
    { label: 'Não repetir', checked: !v.repeat, onClick: () => setV({ ...v, repeat: null }) },
    ...presetRules(base).map((p) => ({
      label: p.label,
      checked: v.repeat === p.rule,
      onClick: () => setV({ ...v, repeat: p.rule, date: v.date ?? today }),
    })),
    { divider: true },
    { label: 'Personalizar…', onClick: () => setCustomRepeat(true) },
  ]

  const row = 'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13.5px] hover:bg-hover'
  return (
    <div className="w-[292px] p-3">
      <div className="mb-3 grid grid-cols-2 rounded-lg bg-hover p-0.5 text-[13px] font-semibold">
        {(['date', 'range'] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m)
              if (m === 'date') setV({ ...v, endDate: null, endTime: null })
              else setV({ ...v, date: v.date ?? today, endDate: v.endDate ?? v.date ?? today })
            }}
            className={`rounded-md py-1 ${mode === m ? 'bg-panel text-ink shadow-sm' : 'text-ink-3'}`}
          >
            {m === 'date' ? 'Data' : 'Duração'}
          </button>
        ))}
      </div>
      {mode === 'date' && (
        <div className="mb-2 flex justify-around text-ink-2">
          <button title="Hoje" aria-label="Hoje" onClick={() => setDate(today)} className="rounded-lg p-2 hover:bg-hover"><Sun size={19} /></button>
          <button title="Amanhã" aria-label="Amanhã" onClick={() => setDate(addDays(today, 1))} className="rounded-lg p-2 hover:bg-hover"><Sunrise size={19} /></button>
          <button title="Daqui a 7 dias" aria-label="Daqui a 7 dias" onClick={() => setDate(addDays(today, 7))} className="rounded-lg p-2 hover:bg-hover"><CalendarPlus size={19} /></button>
          <button title="Hoje à noite (20:00)" aria-label="Hoje à noite" onClick={() => setV({ ...v, date: today, time: '20:00' })} className="rounded-lg p-2 hover:bg-hover"><Moon size={19} /></button>
        </div>
      )}
      {mode === 'range' && (
        <div className="mb-2 grid grid-cols-2 gap-2 text-[12.5px]">
          <button onClick={() => setPickingEnd(false)} className={`rounded-lg border px-2 py-1 text-left ${!pickingEnd ? 'border-accent' : 'border-line'}`}>
            <div className="text-ink-3">Início</div>
            <div className="font-semibold">{v.date ?? '—'}</div>
          </button>
          <button onClick={() => setPickingEnd(true)} className={`rounded-lg border px-2 py-1 text-left ${pickingEnd ? 'border-accent' : 'border-line'}`}>
            <div className="text-ink-3">Fim</div>
            <div className="font-semibold">{v.endDate ?? '—'}</div>
          </button>
        </div>
      )}
      <MiniCalendar value={v.date} rangeEnd={mode === 'range' ? v.endDate : null} onPick={pick} />
      <div className="mt-2 border-t border-line pt-2">
        <button className={row} onClick={timeMenu.toggle}>
          <Clock size={16} className="text-ink-3" />
          <span className="flex-1">Hora</span>
          <span className="text-ink-2">
            {v.time ? `${formatTime(v.time, settings.timeFormat)}${mode === 'range' && v.endTime ? ` – ${formatTime(v.endTime, settings.timeFormat)}` : ''}` : 'Nenhuma'}
          </span>
        </button>
        <button className={row} onClick={remMenu.toggle} disabled={!v.date}>
          <Bell size={16} className="text-ink-3" />
          <span className="flex-1">Lembrete</span>
          <span className="max-w-36 truncate text-ink-2">
            {v.reminders.length ? v.reminders.map((r) => reminderLabel(r, allDay)).join(', ') : 'Nenhum'}
          </span>
        </button>
        <button className={row} onClick={repMenu.toggle}>
          <Repeat size={16} className="text-ink-3" />
          <span className="flex-1">Repetir</span>
          <span className="max-w-36 truncate text-ink-2">{v.repeat ? describeRepeat(v.repeat, v.repeatFrom) : 'Não'}</span>
        </button>
      </div>
      <div className="mt-3 flex gap-2">
        <Btn className="flex-1 border border-line" onClick={() => onDone({ date: null, time: null, endDate: null, endTime: null, reminders: [], repeat: null, repeatFrom: 'due' })}>
          Limpar
        </Btn>
        <Btn className="flex-1" kind="primary" onClick={() => onDone(v.date ? v : { ...v, reminders: [], repeat: null })}>
          OK
        </Btn>
      </div>
      <button className="sr-only" onClick={onCancel}>Cancelar</button>

      {timeMenu.open && (
        <Popover anchor={timeMenu.anchor} onClose={timeMenu.close}>
          <div className="w-60 p-2">
            <div className="mb-2 flex items-center gap-2">
              <input
                type="time"
                value={v.time ?? ''}
                onChange={(e) => {
                  const t = e.target.value || null
                  setV({ ...v, date: v.date ?? today, time: t, reminders: v.reminders.length ? (t ? [0] : [540]) : v.reminders })
                }}
                className={inputCls}
                aria-label="Hora de início"
              />
              {mode === 'range' && (
                <input
                  type="time"
                  value={v.endTime ?? ''}
                  onChange={(e) => setV({ ...v, endTime: e.target.value || null })}
                  className={inputCls}
                  aria-label="Hora de término"
                />
              )}
            </div>
            <div className="grid max-h-56 grid-cols-3 gap-1 overflow-y-auto scroll-thin">
              {times.map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setV({ ...v, date: v.date ?? today, time: t, reminders: v.reminders.length ? [0] : v.reminders })
                    if (mode === 'date') timeMenu.close()
                  }}
                  className={`rounded-md py-1 text-[12.5px] ${v.time === t ? 'bg-accent text-white' : 'hover:bg-hover'}`}
                >
                  {formatTime(t, settings.timeFormat)}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setV({ ...v, time: null, endTime: null, reminders: v.reminders.length ? [540] : [] })
                timeMenu.close()
              }}
              className="mt-2 w-full rounded-md py-1 text-[12.5px] text-ink-2 hover:bg-hover"
            >
              Sem hora (dia inteiro)
            </button>
          </div>
        </Popover>
      )}
      {remMenu.open && (
        <Popover anchor={remMenu.anchor} onClose={remMenu.close}>
          <MenuList items={reminderItems} onClose={() => {}} />
        </Popover>
      )}
      {repMenu.open && (
        <Popover anchor={repMenu.anchor} onClose={repMenu.close}>
          <MenuList items={repeatItems} onClose={repMenu.close} />
        </Popover>
      )}
      {customRepeat && (
        <RepeatEditor
          date={base}
          value={v.repeat}
          repeatFrom={v.repeatFrom}
          onClose={() => setCustomRepeat(false)}
          onSave={(rule, from) => {
            setV({ ...v, repeat: rule, repeatFrom: from, date: v.date ?? today })
            setCustomRepeat(false)
          }}
        />
      )}
    </div>
  )
}

export function dateValueOf(t: Partial<Task>): DateValue {
  return {
    date: t.date ?? null,
    time: t.time ?? null,
    endDate: t.endDate ?? null,
    endTime: t.endTime ?? null,
    reminders: t.reminders ?? [],
    repeat: t.repeat ?? null,
    repeatFrom: t.repeatFrom ?? 'due',
  }
}

/* ---------- priority ---------- */

export function priorityItems(current: number, onPick: (p: Priority) => void): MenuItem[] {
  return ([5, 3, 1, 0] as Priority[]).map((p) => ({
    label: `Prioridade ${PRIORITY_LABEL[p].toLowerCase()}`,
    icon: <Flag size={15} style={{ color: PRIORITY_COLOR[p] }} fill={p ? PRIORITY_COLOR[p] : 'none'} />,
    checked: current === p,
    onClick: () => onPick(p),
  }))
}

/* ---------- tags ---------- */

export function TagPicker({ tags, value, onChange }: { tags: Tag[]; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('')
  const nq = normalize(q.trim().replace(/^#/, ''))
  const shown = tags.filter((t) => !nq || normalize(t.name).includes(nq))
  const exact = tags.some((t) => t.name === nq)
  const toggle = (name: string) => onChange(value.includes(name) ? value.filter((x) => x !== name) : [...value, name])
  return (
    <div className="w-64 p-2">
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && nq) {
            const hit = exact ? nq : shown[0]?.name ?? nq
            toggle(hit)
            setQ('')
          }
        }}
        placeholder="Buscar ou criar etiqueta"
        className={`${inputCls} mb-2`}
      />
      <div className="max-h-64 overflow-y-auto scroll-thin">
        {nq && !exact && (
          <button onClick={() => { toggle(nq); setQ('') }} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13.5px] text-accent hover:bg-hover">
            <Hash size={14} /> Criar “{nq}”
          </button>
        )}
        {shown.map((t) => (
          <label key={t.name} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13.5px] hover:bg-hover">
            <input type="checkbox" checked={value.includes(t.name)} onChange={() => toggle(t.name)} className="accent-[var(--accent)]" />
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.color ?? 'var(--ink-3)' }} />
            <span className="truncate">{t.parent ? `${t.parent} / ` : ''}{t.name}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

/* ---------- list picker ---------- */

export function listMenuItems(lists: TaskList[], folders: Folder[], current: string | undefined, onPick: (id: string) => void, kind?: 'task' | 'note'): MenuItem[] {
  const usable = lists.filter((l) => !l.archived && (!kind || l.kind === kind || l.id === 'inbox'))
  const item = (l: TaskList): MenuItem => ({
    label: l.id === 'inbox' ? 'Caixa de entrada' : l.name,
    checked: l.id === current,
    icon: <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color ?? 'var(--ink-3)' }} />,
    onClick: () => onPick(l.id),
  })
  const out: MenuItem[] = usable.filter((l) => l.id === 'inbox').map(item)
  const loose = usable.filter((l) => l.id !== 'inbox' && !l.folderId)
  out.push(...loose.map(item))
  for (const f of folders) {
    const inF = usable.filter((l) => l.folderId === f.id)
    if (inF.length) out.push({ label: f.name, icon: <FolderIcon size={14} />, submenu: inF.map(item) })
  }
  return out
}

export function listLabel(l?: TaskList) {
  if (!l) return ''
  return l.id === 'inbox' ? 'Caixa de entrada' : l.name
}

export { stripEmoji }
