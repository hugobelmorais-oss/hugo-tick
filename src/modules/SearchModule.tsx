import { useLiveQuery } from 'dexie-react-hooks'
import { Hash, List as ListIcon, Search, X } from 'lucide-react'
import { useEffect, useState, type MouseEvent } from 'react'
import { db } from '../db/db'
import type { Task } from '../db/types'
import { useCtx } from '../hooks/data'
import { normalize } from '../lib/parse'
import { useUI } from '../store/ui'
import { TaskRow } from '../components/TaskRow'
import { useTaskMenu } from '../components/TaskListView'
import { Empty, useContextMenu } from '../components/ui'

type Scope = 'all' | 'open' | 'done' | 'notes'

function useDebounced<T>(v: T, ms: number) {
  const [d, setD] = useState(v)
  useEffect(() => {
    const h = setTimeout(() => setD(v), ms)
    return () => clearTimeout(h)
  }, [v, ms])
  return d
}

export default function SearchModule() {
  const ctx = useCtx()
  const select = useUI((s) => s.select)
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<Scope>('all')
  const dq = useDebounced(q, 150)
  const nq = normalize(dq.trim())
  const menu = useTaskMenu()
  const cm = useContextMenu()

  const results = useLiveQuery(async () => {
    if (nq.length < 2) return [] as Task[]
    const terms = nq.split(/\s+/)
    const out: Task[] = []
    await db.tasks
      .filter((t) => !t.deleted)
      .until(() => out.length >= 300)
      .each((t) => {
        if (scope === 'open' && (t.status !== 0 || t.kind === 'note')) return
        if (scope === 'done' && t.status === 0) return
        if (scope === 'notes' && t.kind !== 'note') return
        const hay = normalize(`${t.title} ${t.content} ${t.items.map((i) => i.title).join(' ')} ${t.tags.join(' ')} ${t.comments.map((c) => c.text).join(' ')}`)
        if (terms.every((term) => hay.includes(term))) out.push(t)
      })
    return out.sort((a, b) => (a.status === 0 ? 0 : 1) - (b.status === 0 ? 0 : 1) || (normalize(a.title).includes(nq) ? 0 : 1) - (normalize(b.title).includes(nq) ? 0 : 1) || b.updatedAt - a.updatedAt)
  }, [nq, scope]) ?? []

  const lists = nq.length >= 2 ? ctx.lists.filter((l) => normalize(l.name).includes(nq)) : []
  const tags = nq.length >= 2 ? ctx.tags.filter((t) => normalize(t.name).includes(nq)) : []

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="px-4 pt-4 pb-2 md:px-6">
        <div className="flex items-center gap-2 rounded-xl border border-line bg-bg px-3 focus-within:border-accent">
          <Search size={18} className="text-ink-3" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar tarefas, notas, etiquetas…"
            aria-label="Buscar"
            className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none"
          />
          {q && (
            <button aria-label="Limpar busca" onClick={() => setQ('')} className="text-ink-3 hover:text-ink">
              <X size={16} />
            </button>
          )}
        </div>
        <div className="mt-2 flex gap-1 text-[13px]">
          {([['all', 'Tudo'], ['open', 'Pendentes'], ['done', 'Concluídas'], ['notes', 'Notas']] as [Scope, string][]).map(([s, l]) => (
            <button key={s} onClick={() => setScope(s)} className={`rounded-full px-3 py-1 ${scope === s ? 'bg-accent-soft font-semibold text-accent' : 'text-ink-2 hover:bg-hover'}`}>
              {l}
            </button>
          ))}
        </div>
      </header>
      <div className="flex-1 overflow-y-auto px-3 pb-24 md:px-5 scroll-thin">
        {nq.length < 2 ? (
          <Empty icon={<Search size={40} strokeWidth={1.3} />} title="Digite pelo menos 2 letras" text="A busca ignora acentos e procura também em descrições, checklists e comentários. Atalho: Ctrl+K." />
        ) : (
          <>
            {(lists.length > 0 || tags.length > 0) && (
              <div className="mb-3 flex flex-wrap gap-1.5 px-1">
                {lists.map((l) => (
                  <button key={l.id} onClick={() => select({ kind: 'list', id: l.id })} className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[13px] hover:border-accent">
                    <ListIcon size={13} /> {l.id === 'inbox' ? 'Caixa de entrada' : l.name}
                  </button>
                ))}
                {tags.map((t) => (
                  <button key={t.name} onClick={() => select({ kind: 'tag', id: t.name })} className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[13px] hover:border-accent">
                    <Hash size={13} /> {t.name}
                  </button>
                ))}
              </div>
            )}
            <div className="px-1 pb-1 text-[12.5px] text-ink-3">{results.length >= 300 ? 'Mais de 300 resultados; refine a busca' : `${results.length} resultado(s)`}</div>
            {results.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                tags={ctx.tags}
                list={ctx.lists.find((l) => l.id === t.listId)}
                showList
                draggable={false}
                onContextMenu={(e: MouseEvent, task: Task) => cm.open(e, menu(task))}
              />
            ))}
          </>
        )}
      </div>
      {cm.node}
    </div>
  )
}
