import { useLiveQuery } from 'dexie-react-hooks'
import { Hourglass, Plus } from 'lucide-react'
import { useState } from 'react'
import { db } from '../db/db'
import { deleteCountdown, saveCountdown } from '../db/ops'
import type { Countdown } from '../db/types'
import { useToday } from '../hooks/data'
import { addDays, diffDays, formatLongDate, fromDateStr } from '../lib/dates'
import { nextOccurrence } from '../lib/recurrence'
import { Btn, ColorPicker, Empty, Field, inputCls, Modal } from '../components/ui'

const KINDS: { v: Countdown['kind']; label: string }[] = [
  { v: 'countdown', label: 'Contagem regressiva' },
  { v: 'anniversary', label: 'Aniversário de data' },
  { v: 'birthday', label: 'Aniversário de pessoa' },
  { v: 'holiday', label: 'Data comemorativa' },
]

function effectiveDate(c: Countdown, today: string): string {
  if (!c.repeat) return c.date
  return nextOccurrence(c.repeat, c.date, addDays(today, -1)) ?? c.date
}

function Editor({ c, onClose }: { c?: Countdown; onClose: () => void }) {
  const today = useToday()
  const [v, setV] = useState<Partial<Countdown> & { name: string; date: string }>(c ?? { name: '', date: today, kind: 'countdown', repeat: null, icon: '📅', color: '#127C77', note: '' })
  const save = async () => {
    if (!v.name.trim()) return
    await saveCountdown({ ...v, name: v.name.trim() })
    onClose()
  }
  return (
    <Modal
      title={c ? 'Editar contagem' : 'Nova contagem'}
      onClose={onClose}
      footer={
        <>
          {c && <Btn kind="danger" className="mr-auto" onClick={async () => { await deleteCountdown(c.id); onClose() }}>Excluir</Btn>}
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
            <input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputCls} placeholder="Ex.: Prazo do edital PIBIC" />
          </Field>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data">
          <input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Tipo">
          <select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as Countdown['kind'] })} className={inputCls}>
            {KINDS.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Repetir">
        <select value={v.repeat ?? ''} onChange={(e) => setV({ ...v, repeat: e.target.value || null })} className={inputCls}>
          <option value="">Não repetir</option>
          <option value="RRULE:FREQ=YEARLY;INTERVAL=1">Todo ano</option>
          <option value="RRULE:FREQ=MONTHLY;INTERVAL=1">Todo mês</option>
          <option value={`RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=${['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][fromDateStr(v.date).getDay()]}`}>Toda semana</option>
        </select>
      </Field>
      <Field label="Cor">
        <ColorPicker value={v.color} onChange={(col) => setV({ ...v, color: col ?? '#127C77' })} allowNone={false} />
      </Field>
      <Field label="Observação">
        <textarea value={v.note ?? ''} onChange={(e) => setV({ ...v, note: e.target.value })} className={`${inputCls} min-h-16`} />
      </Field>
    </Modal>
  )
}

export default function CountdownModule() {
  const today = useToday()
  const [editor, setEditor] = useState<{ c?: Countdown } | null>(null)
  const items = useLiveQuery(() => db.countdowns.toArray(), []) ?? []
  const rows = items
    .filter((c) => !c.archived)
    .map((c) => {
      const d = effectiveDate(c, today)
      return { c, d, diff: diffDays(d, today) }
    })
    .sort((a, b) => (a.diff < 0 ? 1 : 0) - (b.diff < 0 ? 1 : 0) || Math.abs(a.diff) - Math.abs(b.diff))

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2 px-4 pt-4 pb-2 md:px-6">
        <h1 className="flex-1 text-[21px] font-bold">Contagem regressiva</h1>
        <button aria-label="Nova contagem" onClick={() => setEditor({})} className="rounded-md p-1.5 text-ink-2 hover:bg-hover"><Plus size={19} /></button>
      </header>
      <div className="flex-1 overflow-y-auto px-4 pb-24 md:px-6 scroll-thin">
        {!rows.length && <Empty icon={<Hourglass size={40} strokeWidth={1.3} />} title="Nenhuma contagem" text="Acompanhe prazos de editais, bancas, viagens e datas especiais." />}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ c, d, diff }) => {
            const years = (c.kind === 'birthday' || c.kind === 'anniversary') && c.repeat?.includes('YEARLY') ? Number(d.slice(0, 4)) - Number(c.date.slice(0, 4)) : null
            return (
              <button
                key={c.id}
                onClick={() => setEditor({ c })}
                className="flex items-center gap-4 rounded-2xl border border-line p-4 text-left hover:border-accent"
                style={{ background: `color-mix(in srgb, ${c.color} 7%, var(--panel))` }}
              >
                <span className="text-3xl">{c.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{c.name}</div>
                  <div className="text-[12.5px] text-ink-3">
                    {formatLongDate(d)}
                    {years !== null && years > 0 ? ` · ${years} ${c.kind === 'birthday' ? 'anos' : 'anos'}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  {diff === 0 ? (
                    <div className="text-[18px] font-bold" style={{ color: c.color }}>Hoje</div>
                  ) : (
                    <>
                      <div className="text-[28px] leading-none font-bold tabular-nums" style={{ color: c.color }}>{Math.abs(diff)}</div>
                      <div className="text-[11.5px] text-ink-3">{diff > 0 ? (diff === 1 ? 'dia restante' : 'dias restantes') : diff === -1 ? 'dia atrás' : 'dias atrás'}</div>
                    </>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>
      {editor && <Editor c={editor.c} onClose={() => setEditor(null)} />}
    </div>
  )
}
