import { useLiveQuery } from 'dexie-react-hooks'
import { Copy, Download, Menu as MenuIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db } from '../db/db'
import type { Task } from '../db/types'
import { useCtx } from '../hooks/data'
import { addDays, addMonths, dateTimeMs, endOfMonth, fromDateStr, startOfMonth, startOfWeek, toDateStr } from '../lib/dates'
import { PRIORITY_LABEL } from '../lib/views'
import { useUI } from '../store/ui'
import { Markdown } from '../components/Markdown'
import { Btn, inputCls } from '../components/ui'

type Preset = 'today' | 'yesterday' | 'thisweek' | 'lastweek' | 'thismonth' | 'lastmonth' | 'custom'

const br = (d: string) => fromDateStr(d).toLocaleDateString('pt-BR')

export function SummaryView() {
  const ctx = useCtx()
  const setDrawer = useUI((s) => s.setDrawer)
  const [preset, setPreset] = useState<Preset>('thisweek')
  const [custom, setCustom] = useState({ from: addDays(ctx.today, -6), to: ctx.today })
  const [status, setStatus] = useState({ done: true, open: false, wontdo: false })
  const [listIds, setListIds] = useState<string[]>([])
  const [tag, setTag] = useState('')
  const [groupBy, setGroupBy] = useState<'list' | 'date' | 'tag' | 'priority' | 'none'>('list')
  const [opts, setOpts] = useState({ showDate: true, showList: false, showDetails: false })
  const [editing, setEditing] = useState<string | null>(null)

  const range = useMemo(() => {
    const t = ctx.today
    const ws = startOfWeek(t, ctx.settings.weekStart)
    switch (preset) {
      case 'today': return { from: t, to: t }
      case 'yesterday': return { from: addDays(t, -1), to: addDays(t, -1) }
      case 'thisweek': return { from: ws, to: addDays(ws, 6) }
      case 'lastweek': return { from: addDays(ws, -7), to: addDays(ws, -1) }
      case 'thismonth': return { from: startOfMonth(t), to: endOfMonth(t) }
      case 'lastmonth': { const s = startOfMonth(addMonths(t, -1)); return { from: s, to: endOfMonth(s) } }
      case 'custom': return custom
    }
  }, [preset, custom, ctx.today, ctx.settings.weekStart])

  const tasks = useLiveQuery(async () => {
    const fromMs = dateTimeMs(range.from)
    const toMs = dateTimeMs(addDays(range.to, 1))
    const out: Task[] = []
    if (status.done || status.wontdo) {
      const closed = await db.tasks.where('completedAt').between(fromMs, toMs, true, false).toArray()
      out.push(...closed.filter((t) => !t.deleted && ((status.done && t.status === 2) || (status.wontdo && t.status === -1))))
    }
    if (status.open) {
      const open = await db.tasks.where('date').between(range.from, range.to, true, true).toArray()
      out.push(...open.filter((t) => !t.deleted && t.status === 0))
    }
    return out.filter((t) => t.kind !== 'note' && (!listIds.length || listIds.includes(t.listId)) && (!tag || t.tags.includes(tag)))
  }, [range.from, range.to, status.done, status.open, status.wontdo, listIds.join(), tag])

  const markdown = useMemo(() => {
    if (!tasks) return ''
    const listName = (id: string) => (id === 'inbox' ? 'Caixa de entrada' : ctx.lists.find((l) => l.id === id)?.name ?? 'Lista')
    const day = (t: Task) => (t.completedAt ? toDateStr(new Date(t.completedAt)) : t.date ?? '')
    const keyOf = (t: Task): string => {
      switch (groupBy) {
        case 'list': return listName(t.listId)
        case 'date': return day(t) ? br(day(t)) : 'Sem data'
        case 'tag': return t.tags[0] ? `#${t.tags[0]}` : 'Sem etiqueta'
        case 'priority': return `Prioridade ${PRIORITY_LABEL[t.priority].toLowerCase()}`
        default: return ''
      }
    }
    const groups = new Map<string, Task[]>()
    const sorted = [...tasks].sort((a, b) => day(a).localeCompare(day(b)))
    for (const t of sorted) groups.set(keyOf(t), [...(groups.get(keyOf(t)) ?? []), t])
    const lines = [`# Resumo: ${br(range.from)}${range.to !== range.from ? ` a ${br(range.to)}` : ''}`, '']
    for (const [k, ts] of groups) {
      if (k) lines.push(`## ${k}`, '')
      for (const t of ts) {
        const mark = t.status === 2 ? '[x]' : t.status === -1 ? '[-]' : '[ ]'
        const meta = [opts.showDate && day(t) ? br(day(t)).slice(0, 5) : '', opts.showList && groupBy !== 'list' ? listName(t.listId) : ''].filter(Boolean)
        lines.push(`- ${mark} ${t.title}${meta.length ? ` (${meta.join(', ')})` : ''}`)
        if (opts.showDetails) {
          for (const i of t.items) lines.push(`    - ${i.done ? '[x]' : '[ ]'} ${i.title}`)
          if (t.content.trim()) lines.push(...t.content.trim().split('\n').map((l) => `    ${l}`))
        }
      }
      lines.push('')
    }
    if (!tasks.length) lines.push('_Nenhuma tarefa no período._')
    return lines.join('\n')
  }, [tasks, groupBy, opts, ctx.lists, range])

  const text = editing ?? markdown
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      useUI.getState().toast({ text: 'Resumo copiado' })
    } catch {
      useUI.getState().toast({ text: 'Não foi possível copiar; selecione o texto manualmente' })
    }
  }
  const download = () => {
    const blob = new Blob([text], { type: 'text/markdown' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `resumo-${range.from}-a-${range.to}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const chk = 'flex items-center gap-1.5 text-[13px]'
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2 px-4 pt-4 pb-2 md:px-6">
        <button aria-label="Abrir menu de listas" onClick={() => setDrawer(true)} className="rounded-md p-1 text-ink-2 hover:bg-hover md:hidden">
          <MenuIcon size={20} />
        </button>
        <h1 className="flex-1 text-[21px] font-bold">Resumo</h1>
        <Btn onClick={copy} className="flex items-center gap-1.5"><Copy size={15} /> Copiar</Btn>
        <Btn onClick={download} className="flex items-center gap-1.5"><Download size={15} /> Baixar .md</Btn>
      </header>
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 pb-3 md:px-6">
        <label className="text-[12.5px] text-ink-2">
          Período
          <select value={preset} onChange={(e) => { setPreset(e.target.value as Preset); setEditing(null) }} className={`${inputCls} mt-0.5 w-40 py-1`}>
            <option value="today">Hoje</option>
            <option value="yesterday">Ontem</option>
            <option value="thisweek">Esta semana</option>
            <option value="lastweek">Semana passada</option>
            <option value="thismonth">Este mês</option>
            <option value="lastmonth">Mês passado</option>
            <option value="custom">Personalizado</option>
          </select>
        </label>
        {preset === 'custom' && (
          <>
            <input type="date" aria-label="De" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className={`${inputCls} w-40 py-1`} />
            <input type="date" aria-label="Até" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className={`${inputCls} w-40 py-1`} />
          </>
        )}
        <label className="text-[12.5px] text-ink-2">
          Lista
          <select value={listIds[0] ?? ''} onChange={(e) => setListIds(e.target.value ? [e.target.value] : [])} className={`${inputCls} mt-0.5 w-44 py-1`}>
            <option value="">Todas</option>
            {ctx.lists.map((l) => <option key={l.id} value={l.id}>{l.id === 'inbox' ? 'Caixa de entrada' : l.name}</option>)}
          </select>
        </label>
        <label className="text-[12.5px] text-ink-2">
          Etiqueta
          <select value={tag} onChange={(e) => setTag(e.target.value)} className={`${inputCls} mt-0.5 w-36 py-1`}>
            <option value="">Todas</option>
            {ctx.tags.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>
        </label>
        <label className="text-[12.5px] text-ink-2">
          Agrupar
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as typeof groupBy)} className={`${inputCls} mt-0.5 w-32 py-1`}>
            <option value="list">Lista</option>
            <option value="date">Data</option>
            <option value="tag">Etiqueta</option>
            <option value="priority">Prioridade</option>
            <option value="none">Nenhum</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-3 pb-1.5">
          <label className={chk}><input type="checkbox" checked={status.done} onChange={() => setStatus({ ...status, done: !status.done })} /> Concluídas</label>
          <label className={chk}><input type="checkbox" checked={status.open} onChange={() => setStatus({ ...status, open: !status.open })} /> Pendentes</label>
          <label className={chk}><input type="checkbox" checked={status.wontdo} onChange={() => setStatus({ ...status, wontdo: !status.wontdo })} /> Não farei</label>
          <label className={chk}><input type="checkbox" checked={opts.showDate} onChange={() => setOpts({ ...opts, showDate: !opts.showDate })} /> Data</label>
          <label className={chk}><input type="checkbox" checked={opts.showList} onChange={() => setOpts({ ...opts, showList: !opts.showList })} /> Lista</label>
          <label className={chk}><input type="checkbox" checked={opts.showDetails} onChange={() => setOpts({ ...opts, showDetails: !opts.showDetails })} /> Detalhes</label>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 md:px-8 scroll-thin">
        <div className="mx-auto max-w-[72ch]">
          <div className="mb-2 flex justify-end">
            <button onClick={() => setEditing(editing === null ? markdown : null)} className="text-[12.5px] text-ink-3 hover:text-accent">
              {editing === null ? 'Editar texto antes de copiar' : 'Descartar edição'}
            </button>
          </div>
          {editing !== null ? (
            <textarea value={editing} onChange={(e) => setEditing(e.target.value)} className={`${inputCls} min-h-[60vh] font-mono text-[13px]`} />
          ) : (
            <Markdown text={markdown} className="text-[14.5px] leading-relaxed" />
          )}
        </div>
      </div>
    </div>
  )
}
