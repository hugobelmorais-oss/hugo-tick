import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db } from '../db/db'
import type { Task } from '../db/types'
import { useCtx } from '../hooks/data'
import { addDays, dateTimeMs, formatDuration, fromDateStr, rangeDays, toDateStr, WEEKDAYS_SHORT } from '../lib/dates'

interface Datum {
  key: string
  label: string
  value: number
  tip: string
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-panel px-4 py-3">
      <div className="text-[12.5px] text-ink-3">{label}</div>
      <div className="text-[26px] leading-tight font-bold tabular-nums">{value}</div>
      {hint && <div className="text-[12px] text-ink-3">{hint}</div>}
    </div>
  )
}

function ColumnChart({ data, title, unit }: { data: Datum[]; title: string; unit: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const max = Math.max(1, ...data.map((d) => d.value))
  const H = 160
  return (
    <section className="rounded-2xl border border-line bg-panel p-4">
      <div className="mb-3 flex items-center">
        <h2 className="flex-1 text-[14.5px] font-bold">{title}</h2>
        <button onClick={() => setTable(!table)} className="text-[12.5px] text-ink-3 hover:text-accent">{table ? 'Ver gráfico' : 'Ver tabela'}</button>
      </div>
      {table ? (
        <table className="w-full text-[13px]">
          <tbody>
            {data.map((d) => (
              <tr key={d.key} className="border-b border-line/60">
                <td className="py-1 text-ink-2">{d.tip}</td>
                <td className="py-1 text-right tabular-nums">{unit(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <div className="absolute inset-x-0 top-0 flex items-center gap-2 text-[11px] text-ink-3">
            <span className="tabular-nums">{unit(max)}</span>
            <span className="h-px flex-1 border-t border-dashed border-line" />
          </div>
          <div className="flex items-end gap-[2px] pt-4" style={{ height: H + 16 }} onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => (
              <div
                key={d.key}
                role="img"
                aria-label={`${d.tip}: ${unit(d.value)}`}
                onMouseEnter={() => setHover(i)}
                className="relative flex h-full flex-1 items-end justify-center"
              >
                <div
                  className="w-full max-w-7 rounded-t-[4px]"
                  style={{
                    height: d.value ? Math.max(3, (d.value / max) * H) : 0,
                    background: 'var(--accent)',
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }}
                />
              </div>
            ))}
          </div>
          <div className="h-px bg-line" />
          <div className="mt-1 flex gap-[2px] text-center text-[10.5px] text-ink-3">
            {data.map((d, i) => (
              <span key={d.key} className="flex-1 truncate">{data.length <= 14 || i % 3 === 0 ? d.label : ''}</span>
            ))}
          </div>
          {hover !== null && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-[12px] whitespace-nowrap text-bg shadow-pop"
              style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}
            >
              <div className="text-bg/70">{data[hover].tip}</div>
              <div className="font-bold">{unit(data[hover].value)}</div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function BarList({ data, title }: { data: Datum[]; title: string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <section className="rounded-2xl border border-line bg-panel p-4">
      <h2 className="mb-3 text-[14.5px] font-bold">{title}</h2>
      {!data.length && <p className="text-[13px] text-ink-3">Sem tarefas concluídas no período.</p>}
      <div className="space-y-1.5">
        {data.map((d) => (
          <div key={d.key} className="grid grid-cols-[minmax(0,9rem)_1fr_2.5rem] items-center gap-2 text-[13px]" title={`${d.tip}: ${d.value}`}>
            <span className="truncate text-ink-2">{d.label}</span>
            <div className="h-3 rounded-r-[4px]" style={{ width: `${(d.value / max) * 100}%`, background: 'var(--accent)', minWidth: 3 }} />
            <span className="text-right tabular-nums text-ink-2">{d.value}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function StatsModule() {
  const ctx = useCtx()
  const [span, setSpan] = useState<14 | 30>(14)
  const today = ctx.today
  const from = addDays(today, -(span - 1))
  const data = useLiveQuery(async () => {
    const since = dateTimeMs(addDays(today, -29))
    const done = (await db.tasks.where('completedAt').aboveOrEqual(since).toArray()).filter((t) => t.status === 2 && !t.deleted && t.kind !== 'note')
    const totalDone = await db.tasks.where('status').equals(2).count()
    const week = await db.tasks.where('date').between(addDays(today, -6), today, true, true).filter((t) => !t.deleted && t.kind !== 'note').toArray()
    const overdue = await db.tasks.where('status').equals(0).filter((t) => !t.deleted && !!t.date && t.date < today).count()
    const focus = await db.focus.where('start').aboveOrEqual(since).toArray()
    return { done, totalDone, week, overdue, focus }
  }, [today])

  const derived = useMemo(() => {
    if (!data) return null
    const dayOf = (t: Task) => toDateStr(new Date(t.completedAt!))
    const perDay = new Map<string, number>()
    for (const t of data.done) perDay.set(dayOf(t), (perDay.get(dayOf(t)) ?? 0) + 1)
    const focusPerDay = new Map<string, number>()
    for (const r of data.focus) {
      const d = toDateStr(new Date(r.start))
      focusPerDay.set(d, (focusPerDay.get(d) ?? 0) + r.duration)
    }
    const days = rangeDays(from, today)
    const label = (d: string) => (span === 14 ? `${WEEKDAYS_SHORT[fromDateStr(d).getDay()].slice(0, 1).toUpperCase()}${Number(d.slice(8))}` : String(Number(d.slice(8))))
    const tip = (d: string) => fromDateStr(d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
    const doneSeries = days.map((d) => ({ key: d, label: label(d), value: perDay.get(d) ?? 0, tip: tip(d) }))
    const focusSeries = days.map((d) => ({ key: d, label: label(d), value: Math.round((focusPerDay.get(d) ?? 0) / 60), tip: tip(d) }))
    const byList = new Map<string, number>()
    for (const t of data.done) if (dayOf(t) >= from) byList.set(t.listId, (byList.get(t.listId) ?? 0) + 1)
    const lists = [...byList.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([id, v]) => {
        const name = id === 'inbox' ? 'Caixa de entrada' : ctx.lists.find((l) => l.id === id)?.name ?? 'Lista removida'
        return { key: id, label: name, value: v, tip: name }
      })
    const weekDone = data.week.filter((t) => t.status === 2).length
    const weekTotal = data.week.filter((t) => t.status !== -1).length
    return {
      doneSeries,
      focusSeries,
      lists,
      todayDone: perDay.get(today) ?? 0,
      weekRate: weekTotal ? Math.round((weekDone / weekTotal) * 100) : null,
      focusToday: focusPerDay.get(today) ?? 0,
      periodDone: doneSeries.reduce((s, d) => s + d.value, 0),
    }
  }, [data, from, today, span, ctx.lists])

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2 px-4 pt-4 pb-2 md:px-6">
        <h1 className="flex-1 text-[21px] font-bold">Estatísticas</h1>
        <div className="flex rounded-lg bg-hover p-0.5 text-[12.5px] font-semibold">
          {([14, 30] as const).map((s) => (
            <button key={s} onClick={() => setSpan(s)} className={`rounded-md px-3 py-1 ${span === s ? 'bg-panel text-ink shadow-sm' : 'text-ink-3'}`}>
              {s} dias
            </button>
          ))}
        </div>
      </header>
      {derived && data && (
        <div className="flex-1 overflow-y-auto px-4 pb-24 md:px-6 scroll-thin">
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Concluídas hoje" value={String(derived.todayDone)} />
            <Tile label={`Concluídas em ${span} dias`} value={String(derived.periodDone)} hint={`${data.totalDone} no total`} />
            <Tile label="Taxa de conclusão (7 dias)" value={derived.weekRate === null ? '—' : `${derived.weekRate}%`} hint={`${data.overdue} atrasada(s) pendente(s)`} />
            <Tile label="Foco hoje" value={formatDuration(derived.focusToday)} />
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <ColumnChart data={derived.doneSeries} title="Tarefas concluídas por dia" unit={(v) => `${v} tarefa${v === 1 ? '' : 's'}`} />
            <BarList data={derived.lists} title={`Concluídas por lista (${span} dias)`} />
            <ColumnChart data={derived.focusSeries} title="Minutos de foco por dia" unit={(v) => `${v} min`} />
          </div>
        </div>
      )}
    </div>
  )
}
