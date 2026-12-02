import { useDroppable } from '@dnd-kit/core'
import { Settings2 } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { updateSettings, useSettings, type MatrixQuadrant } from '../db/settings'
import type { Priority, Task } from '../db/types'
import { useCtx, useOpenTasks } from '../hooks/data'
import { addDays, isOverdue } from '../lib/dates'
import { PRIORITY_COLOR, PRIORITY_LABEL, sortTasks } from '../lib/views'
import { QuickAdd } from '../components/QuickAdd'
import { TaskRow } from '../components/TaskRow'
import { useTaskMenu } from '../components/TaskListView'
import { Btn, Field, inputCls, Modal, useContextMenu } from '../components/ui'
import { TaskDndProvider } from './TasksModule'

function matches(t: Task, q: MatrixQuadrant, today: string) {
  if (!q.priorities.includes(t.priority)) return false
  switch (q.date) {
    case 'overdue': return isOverdue(t)
    case 'today': return !!t.date && t.date <= today
    case 'next7': return !!t.date && t.date <= addDays(today, 6)
    case 'hasdate': return !!t.date
    case 'nodate': return !t.date
    default: return true
  }
}

function Quadrant({ q, i, tasks, onEdit, onMenu }: { q: MatrixQuadrant; i: number; tasks: Task[]; onEdit: () => void; onMenu: (e: MouseEvent, t: Task) => void }) {
  const ctx = useCtx()
  const p = (q.priorities[0] ?? 0) as Priority
  const drop = useDroppable({ id: `group:q${i}`, data: { drop: { priority: p } } })
  const color = PRIORITY_COLOR[p]
  return (
    <section ref={drop.setNodeRef} className={`flex min-h-64 flex-col rounded-xl border border-line ${drop.isOver ? 'bg-accent-soft' : 'bg-panel'}`}>
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className="flex h-5 w-5 items-center justify-center rounded text-[11px] font-bold text-white" style={{ background: color }}>
          {['I', 'II', 'III', 'IV'][i]}
        </span>
        <h2 className="min-w-0 flex-1 truncate text-[14px] font-bold" style={{ color }}>{q.name}</h2>
        <span className="text-[12.5px] text-ink-3">{tasks.length}</span>
        <button aria-label="Configurar quadrante" onClick={onEdit} className="rounded p-1 text-ink-3 hover:bg-hover">
          <Settings2 size={15} />
        </button>
      </div>
      <div className="px-2">
        <QuickAdd compact defaults={{ priority: p }} placeholder="Adicionar tarefa" />
      </div>
      <div className="mt-1 flex-1 overflow-y-auto px-1 pb-2 scroll-thin">
        {sortTasks(tasks, 'date').map((t) => (
          <TaskRow key={t.id} task={t} tags={ctx.tags} list={ctx.lists.find((l) => l.id === t.listId)} showList dropData={{ priority: p }} onContextMenu={onMenu} />
        ))}
      </div>
    </section>
  )
}

function QuadrantEditor({ q, onSave, onClose }: { q: MatrixQuadrant; onSave: (q: MatrixQuadrant) => void; onClose: () => void }) {
  const [v, setV] = useState(q)
  return (
    <Modal
      title="Configurar quadrante"
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Cancelar</Btn>
          <Btn kind="primary" onClick={() => { onSave(v); onClose() }}>Salvar</Btn>
        </>
      }
    >
      <Field label="Nome">
        <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputCls} />
      </Field>
      <div className="mb-3">
        <div className="mb-1 text-[12.5px] font-semibold text-ink-2">Prioridades incluídas</div>
        <div className="flex gap-3 text-[13.5px]">
          {[5, 3, 1, 0].map((p) => (
            <label key={p} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={v.priorities.includes(p)}
                onChange={() => setV({ ...v, priorities: v.priorities.includes(p) ? v.priorities.filter((x) => x !== p) : [...v.priorities, p] })}
              />
              {PRIORITY_LABEL[p]}
            </label>
          ))}
        </div>
      </div>
      <Field label="Data">
        <select value={v.date} onChange={(e) => setV({ ...v, date: e.target.value as MatrixQuadrant['date'] })} className={inputCls}>
          <option value="any">Qualquer</option>
          <option value="overdue">Atrasadas</option>
          <option value="today">Até hoje</option>
          <option value="next7">Próximos 7 dias</option>
          <option value="hasdate">Com data</option>
          <option value="nodate">Sem data</option>
        </select>
      </Field>
    </Modal>
  )
}

export default function MatrixModule() {
  const settings = useSettings()
  const ctx = useCtx()
  const open = (useOpenTasks() ?? []).filter((t) => t.kind !== 'note' && !ctx.lists.find((l) => l.id === t.listId)?.archived)
  const [editing, setEditing] = useState<number | null>(null)
  const menu = useTaskMenu()
  const cm = useContextMenu()
  return (
    <TaskDndProvider>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="px-4 pt-4 pb-2 md:px-6">
          <h1 className="text-[21px] font-bold">Matriz de Eisenhower</h1>
        </header>
        <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto px-4 pb-4 md:grid-cols-2 md:grid-rows-2 md:px-6 scroll-thin">
          {settings.matrix.map((q, i) => (
            <Quadrant key={i} q={q} i={i} tasks={open.filter((t) => matches(t, q, ctx.today))} onEdit={() => setEditing(i)} onMenu={(e, t) => cm.open(e, menu(t))} />
          ))}
        </div>
      </div>
      {cm.node}
      {editing !== null && (
        <QuadrantEditor
          q={settings.matrix[editing]}
          onClose={() => setEditing(null)}
          onSave={(q) => updateSettings({ matrix: settings.matrix.map((x, j) => (j === editing ? q : x)) })}
        />
      )}
    </TaskDndProvider>
  )
}
