import {
  ArrowLeft,
  CalendarDays,
  Copy,
  Ellipsis,
  ExternalLink,
  FileText,
  Flag,
  Hash,
  Link2,
  ListChecks,
  MessageSquare,
  Paperclip,
  Pin,
  Plus,
  Repeat,
  Timer,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { db } from '../db/db'
import { addTask, duplicateTask, moveTaskToList, togglePin, updateTask } from '../db/ops'
import { useSettings } from '../db/settings'
import type { ChecklistItem, Task } from '../db/types'
import { useCtx, useFolders, useTask } from '../hooks/data'
import { toggleDone, trashWithUndo, wontDoWithUndo } from '../lib/actions'
import { formatTaskWhen, isOverdue } from '../lib/dates'
import { uid } from '../lib/id'
import { describeRepeat } from '../lib/recurrence'
import { PRIORITY_COLOR } from '../lib/views'
import { useFocus } from '../store/focus'
import { useUI } from '../store/ui'
import { Markdown } from './Markdown'
import { DatePickerPanel, dateValueOf, listLabel, listMenuItems, priorityItems, TagPicker } from './pickers'
import { useLiveQuery } from 'dexie-react-hooks'
import { MenuButton, MenuList, Popover, TaskCheckbox, usePopover } from './ui'

function AutoTextarea({
  value,
  onChange,
  className,
  placeholder,
  autoFocus,
  onBlur,
  onKeyDown,
}: {
  value: string
  onChange: (v: string) => void
  className?: string
  placeholder?: string
  autoFocus?: boolean
  onBlur?: () => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      autoFocus={autoFocus}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      className={`w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-ink-3 ${className ?? ''}`}
    />
  )
}

function useDebouncedSave(taskId: string, field: 'title' | 'content', value: string, original: string) {
  useEffect(() => {
    if (value === original) return
    const h = setTimeout(() => updateTask(taskId, { [field]: value }), 400)
    return () => clearTimeout(h)
  }, [taskId, field, value, original])
}

function Checklist({ task }: { task: Task }) {
  const [newItem, setNewItem] = useState('')
  const items = [...task.items].sort((a, b) => a.sortOrder - b.sortOrder)
  const save = (next: ChecklistItem[]) => updateTask(task.id, { items: next })
  return (
    <div className="mt-1">
      {items.map((it, i) => (
        <div key={it.id} className="group flex items-start gap-2 rounded-md px-1 py-1 hover:bg-hover">
          <span className="mt-0.5">
            <TaskCheckbox
              priority={0}
              status={it.done ? 2 : 0}
              size={15}
              round
              onToggle={() => save(items.map((x) => (x.id === it.id ? { ...x, done: !x.done, completedAt: !x.done ? Date.now() : undefined } : x)))}
            />
          </span>
          <input
            value={it.title}
            onChange={(e) => save(items.map((x) => (x.id === it.id ? { ...x, title: e.target.value } : x)))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                const next = [...items]
                next.splice(i + 1, 0, { id: uid(), title: '', done: false, sortOrder: 0 })
                save(next.map((x, j) => ({ ...x, sortOrder: j })))
              }
              if (e.key === 'Backspace' && !it.title) {
                e.preventDefault()
                save(items.filter((x) => x.id !== it.id))
              }
            }}
            className={`min-w-0 flex-1 bg-transparent text-[14px] outline-none ${it.done ? 'text-ink-3 line-through' : ''}`}
          />
          <button aria-label="Remover item" onClick={() => save(items.filter((x) => x.id !== it.id))} className="text-ink-3 opacity-0 group-hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      ))}
      <div className="flex items-center gap-2 px-1 py-1">
        <Plus size={15} className="text-ink-3" />
        <input
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && newItem.trim()) {
              save([...items, { id: uid(), title: newItem.trim(), done: false, sortOrder: items.length }])
              setNewItem('')
            }
          }}
          placeholder="Adicionar item"
          className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3"
        />
      </div>
    </div>
  )
}

function Subtasks({ task }: { task: Task }) {
  const subs = useLiveQuery(() => db.tasks.where('parentId').equals(task.id).filter((t) => !t.deleted).sortBy('sortOrder'), [task.id]) ?? []
  const [adding, setAdding] = useState('')
  const openTask = useUI((s) => s.openTask)
  if (task.kind === 'note') return null
  return (
    <div className="mt-4">
      {subs.length > 0 && <div className="mb-1 text-[12.5px] font-semibold text-ink-3">Subtarefas</div>}
      {subs.map((s) => (
        <div key={s.id} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-hover">
          <TaskCheckbox priority={s.priority} status={s.status} size={15} onToggle={() => toggleDone(s)} />
          <button onClick={() => openTask(s.id)} className={`min-w-0 flex-1 truncate text-left text-[14px] ${s.status ? 'text-ink-3 line-through' : ''}`}>
            {s.title}
          </button>
          {s.date && <span className="text-[12px] text-ink-3">{formatTaskWhen(s)}</span>}
        </div>
      ))}
      <div className="flex items-center gap-2 px-1 py-1 text-ink-3">
        <Plus size={15} />
        <input
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={async (e) => {
            if (e.key === 'Enter' && adding.trim()) {
              await addTask({ title: adding.trim(), parentId: task.id, listId: task.listId, sectionId: task.sectionId, sortOrder: subs.length * 1024 })
              setAdding('')
            }
          }}
          placeholder="Adicionar subtarefa"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3"
        />
      </div>
    </div>
  )
}

function Attachments({ task }: { task: Task }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    const added = []
    for (const f of files) {
      const key = uid()
      await db.blobs.put({ key, blob: f })
      added.push({ id: uid(), name: f.name, size: f.size, mime: f.type, blobKey: key, createdAt: Date.now() })
    }
    await updateTask(task.id, { attachments: [...task.attachments, ...added] })
    e.target.value = ''
  }
  const open = async (blobKey?: string) => {
    if (!blobKey) return
    const rec = await db.blobs.get(blobKey)
    if (!rec) return
    const url = URL.createObjectURL(rec.blob)
    window.open(url, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  return (
    <div className="mt-4">
      {task.attachments.length > 0 && <div className="mb-1 text-[12.5px] font-semibold text-ink-3">Anexos</div>}
      {task.attachments.map((a) => (
        <div key={a.id} className="group flex items-center gap-2 rounded-md px-1 py-1 text-[13.5px] hover:bg-hover">
          <Paperclip size={14} className="text-ink-3" />
          {a.url && !a.blobKey ? (
            <a href={a.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate hover:underline">
              {a.name} <span className="text-ink-3">· Google Drive</span>
            </a>
          ) : (
            <button onClick={() => open(a.blobKey)} className="min-w-0 flex-1 truncate text-left" disabled={!a.blobKey}>
              {a.name}
              {!a.blobKey && <span className="ml-1 text-ink-3">(arquivo não importado)</span>}
            </button>
          )}
          {a.size ? <span className="text-[12px] text-ink-3">{(a.size / 1024 / 1024).toFixed(1)} MB</span> : null}
          <button
            aria-label="Remover anexo"
            onClick={async () => {
              if (a.blobKey) await db.blobs.delete(a.blobKey)
              await updateTask(task.id, { attachments: task.attachments.filter((x) => x.id !== a.id) })
            }}
            className="text-ink-3 opacity-0 group-hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <input ref={fileRef} type="file" multiple hidden onChange={add} />
      <button onClick={() => fileRef.current?.click()} className="mt-1 flex items-center gap-1.5 px-1 text-[13px] text-ink-3 hover:text-accent">
        <Paperclip size={14} /> Anexar arquivo
      </button>
    </div>
  )
}

function Links({ task }: { task: Task }) {
  const [url, setUrl] = useState('')
  const links = task.links ?? []
  const add = () => {
    const u = url.trim()
    if (!/^https?:\/\//i.test(u)) return
    const title = /docs\.google\.com\/document/.test(u) ? 'Google Docs' : /docs\.google\.com\/spreadsheets/.test(u) ? 'Google Planilhas' : /drive\.google\.com/.test(u) ? 'Google Drive' : new URL(u).hostname
    updateTask(task.id, { links: [...links, { url: u, title }] })
    setUrl('')
  }
  return (
    <div className="mt-4">
      {links.length > 0 && <div className="mb-1 text-[12.5px] font-semibold text-ink-3">Links e documentos</div>}
      {links.map((l, i) => (
        <div key={i} className="group flex items-center gap-2 rounded-md px-1 py-1 text-[13.5px] hover:bg-hover">
          {/google\.com/.test(l.url) ? <FileText size={14} className="text-accent" /> : <Link2 size={14} className="text-ink-3" />}
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate hover:underline">
            {l.title} <span className="text-ink-3">{l.url.replace(/^https?:\/\//, '').slice(0, 40)}</span>
          </a>
          <ExternalLink size={13} className="text-ink-3" />
          <button aria-label="Remover link" onClick={() => updateTask(task.id, { links: links.filter((_, j) => j !== i) })} className="text-ink-3 opacity-0 group-hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      ))}
      <div className="flex items-center gap-2 px-1 py-1 text-ink-3">
        <Link2 size={14} />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="Colar link (Google Docs, Drive, site…)"
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-3"
        />
      </div>
    </div>
  )
}

function Comments({ task }: { task: Task }) {
  const [text, setText] = useState('')
  return (
    <div className="mt-5 border-t border-line pt-3">
      <div className="mb-1 flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-3">
        <MessageSquare size={13} /> Comentários
      </div>
      {task.comments.map((c) => (
        <div key={c.id} className="group mb-2 rounded-lg bg-hover px-3 py-2 text-[13.5px]">
          <div className="mb-0.5 flex text-[11.5px] text-ink-3">
            <span className="flex-1">{new Date(c.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
            <button aria-label="Excluir comentário" onClick={() => updateTask(task.id, { comments: task.comments.filter((x) => x.id !== c.id) })} className="opacity-0 group-hover:opacity-100">
              <X size={12} />
            </button>
          </div>
          <Markdown text={c.text} />
        </div>
      ))}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && text.trim()) {
            updateTask(task.id, { comments: [...task.comments, { id: uid(), text: text.trim(), createdAt: Date.now() }] })
            setText('')
          }
        }}
        placeholder="Escrever comentário"
        className="w-full rounded-lg border border-line bg-bg px-3 py-1.5 text-[13.5px] outline-none focus:border-accent"
      />
    </div>
  )
}

export function TaskDetail() {
  const id = useUI((s) => s.selectedTaskId)
  const openTask = useUI((s) => s.openTask)
  const task = useTask(id)
  if (!id) return null
  if (!task) return null
  return <TaskDetailInner key={task.id} task={task} onClose={() => openTask(null)} />
}

function TaskDetailInner({ task, onClose }: { task: Task; onClose: () => void }) {
  const ctx = useCtx()
  const folders = useFolders()
  const settings = useSettings()
  const setModule = useUI((s) => s.setModule)
  const openTask = useUI((s) => s.openTask)
  const setFocusTask = useFocus((s) => s.setTask)
  const [title, setTitle] = useState(task.title)
  const [content, setContent] = useState(task.content)
  const [editing, setEditing] = useState(!task.content)
  const datePop = usePopover()
  const prioPop = usePopover()
  const tagPop = usePopover()
  const listPop = usePopover()
  useDebouncedSave(task.id, 'title', title, task.title)
  useDebouncedSave(task.id, 'content', content, task.content)

  const list = ctx.lists.find((l) => l.id === task.listId)
  const isNote = task.kind === 'note'
  const isChecklist = task.kind === 'checklist'
  const overdue = task.status === 0 && isOverdue(task)
  const parent = useTask(task.parentId)
  const focusMinutes = useLiveQuery(async () => {
    const recs = await db.focus.where('taskId').equals(task.id).toArray()
    return Math.round(recs.reduce((s, r) => s + r.duration, 0) / 60)
  }, [task.id])

  const toChecklist = () => {
    const lines = content.split('\n').map((l) => l.replace(/^\s*[-*]\s*(\[[ xX]\]\s*)?/, '').trim()).filter(Boolean)
    const items = [...task.items, ...lines.map((l, i) => ({ id: uid(), title: l, done: false, sortOrder: task.items.length + i }))]
    updateTask(task.id, { kind: 'checklist', items, content: '' })
    setContent('')
  }
  const toText = () => {
    const text = [content, ...task.items.map((i) => `- [${i.done ? 'x' : ' '}] ${i.title}`)].filter(Boolean).join('\n')
    updateTask(task.id, { kind: 'task', items: [], content: text })
    setContent(text)
  }

  const moreMenu = [
    { label: task.pinned ? 'Desafixar' : 'Fixar no topo', icon: <Pin size={14} />, onClick: () => togglePin(task) },
    ...(!isNote ? [{ label: isChecklist ? 'Converter em texto' : 'Converter em checklist', icon: <ListChecks size={14} />, onClick: isChecklist ? toText : toChecklist }] : []),
    { label: isNote ? 'Converter em tarefa' : 'Converter em nota', icon: <FileText size={14} />, onClick: () => updateTask(task.id, { kind: isNote ? 'task' : 'note' }) },
    { label: 'Duplicar', icon: <Copy size={14} />, onClick: async () => { const c = await duplicateTask(task.id); if (c) openTask(c.id) } },
    ...(!isNote && task.status === 0 ? [{ label: 'Não farei', icon: <X size={14} />, onClick: () => wontDoWithUndo(task) }] : []),
    { divider: true },
    { label: 'Excluir', icon: <Trash2 size={14} />, danger: true, onClick: () => trashWithUndo(task) },
  ]

  return (
    <aside className="fixed inset-0 z-40 flex flex-col bg-panel md:static md:z-auto md:w-[400px] md:shrink-0 md:border-l md:border-line lg:w-[440px]">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <button aria-label="Voltar" onClick={onClose} className="rounded p-1 text-ink-2 hover:bg-hover md:hidden">
          <ArrowLeft size={19} />
        </button>
        {!isNote && <TaskCheckbox priority={task.priority} status={task.status} size={19} onToggle={() => toggleDone(task)} />}
        <button
          onClick={datePop.toggle}
          className={`flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-[13.5px] hover:bg-hover ${overdue ? 'text-overdue' : task.date ? 'text-accent' : 'text-ink-3'}`}
        >
          <CalendarDays size={16} />
          <span className="truncate">{task.date ? formatTaskWhen(task, settings.timeFormat) : 'Data e lembrete'}</span>
          {task.repeat && <Repeat size={13} />}
        </button>
        <span className="flex-1" />
        {!isNote && (
          <button aria-label="Prioridade" title="Prioridade" onClick={prioPop.toggle} className="rounded p-1.5 hover:bg-hover">
            <Flag size={17} style={{ color: PRIORITY_COLOR[task.priority] }} fill={task.priority ? PRIORITY_COLOR[task.priority] : 'none'} />
          </button>
        )}
        <button aria-label="Fechar" onClick={onClose} className="hidden rounded p-1.5 text-ink-3 hover:bg-hover md:block">
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-3 scroll-thin">
        {parent && (
          <button onClick={() => openTask(parent.id)} className="mb-1 text-[12.5px] text-ink-3 hover:text-accent">
            ↑ {parent.title}
          </button>
        )}
        <AutoTextarea
          value={title}
          onChange={setTitle}
          placeholder="Título"
          className={`text-[19px] font-bold leading-snug ${task.status ? 'text-ink-3 line-through' : ''}`}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), setEditing(true))}
        />
        {task.repeat && <div className="mb-1 text-[12.5px] text-ink-3">↻ {describeRepeat(task.repeat, task.repeatFrom)}</div>}

        {isChecklist && <Checklist task={task} />}

        <div className="mt-2">
          {editing ? (
            <AutoTextarea
              value={content}
              onChange={setContent}
              autoFocus={!!task.content}
              onBlur={() => content && setEditing(false)}
              placeholder={isChecklist ? 'Observações' : isNote ? 'Escreva sua nota (markdown)' : 'Descrição (markdown)'}
              className="min-h-24 text-[14.5px] leading-relaxed"
            />
          ) : (
            <div onClick={() => setEditing(true)} className="min-h-12 cursor-text text-[14.5px] leading-relaxed">
              <Markdown text={content} />
            </div>
          )}
        </div>

        <Subtasks task={task} />

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {task.tags.map((t) => {
            const c = ctx.tags.find((x) => x.name === t)?.color ?? 'var(--ink-3)'
            return (
              <span key={t} className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[12.5px]" style={{ background: `color-mix(in srgb, ${c} 16%, transparent)` }}>
                {t}
                <button aria-label={`Remover ${t}`} onClick={() => updateTask(task.id, { tags: task.tags.filter((x) => x !== t) })} className="text-ink-3 hover:text-ink">
                  <X size={11} />
                </button>
              </span>
            )
          })}
          <button onClick={tagPop.toggle} className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[12.5px] text-ink-3 hover:bg-hover">
            <Hash size={12} /> Etiqueta
          </button>
        </div>

        <Links task={task} />
        <Attachments task={task} />
        <Comments task={task} />
      </div>

      <div className="flex items-center gap-1 border-t border-line px-3 py-2 text-[13px]">
        <button onClick={listPop.toggle} className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-ink-2 hover:bg-hover">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: list?.color ?? 'var(--ink-3)' }} />
          <span className="truncate">{listLabel(list)}</span>
        </button>
        <span className="flex-1" />
        {!isNote && settings.modules.focus && (
          <button
            title="Iniciar foco nesta tarefa"
            onClick={() => {
              setFocusTask(task.id)
              setModule('focus')
            }}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-ink-3 hover:bg-hover"
          >
            <Timer size={15} /> {focusMinutes ? `${focusMinutes} min` : ''}
          </button>
        )}
        <MenuButton title="Mais ações" align="end" className="rounded-md p-1.5 text-ink-2 hover:bg-hover" items={moreMenu}>
          <Ellipsis size={17} />
        </MenuButton>
      </div>
      <div className="px-4 pb-2 text-[11.5px] text-ink-3">
        Criada em {new Date(task.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
        {task.completedAt ? ` · concluída em ${new Date(task.completedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
      </div>

      {datePop.open && (
        <Popover anchor={datePop.anchor} onClose={datePop.close}>
          <DatePickerPanel
            initial={dateValueOf(task)}
            onCancel={datePop.close}
            onDone={(v) => {
              updateTask(task.id, v)
              datePop.close()
            }}
          />
        </Popover>
      )}
      {prioPop.open && (
        <Popover anchor={prioPop.anchor} onClose={prioPop.close} align="end">
          <MenuList items={priorityItems(task.priority, (p) => updateTask(task.id, { priority: p }))} onClose={prioPop.close} />
        </Popover>
      )}
      {tagPop.open && (
        <Popover anchor={tagPop.anchor} onClose={tagPop.close}>
          <TagPicker tags={ctx.tags} value={task.tags} onChange={(tags) => updateTask(task.id, { tags })} />
        </Popover>
      )}
      {listPop.open && (
        <Popover anchor={listPop.anchor} onClose={listPop.close}>
          <MenuList items={listMenuItems(ctx.lists, folders, task.listId, (lid) => moveTaskToList(task.id, lid))} onClose={listPop.close} />
        </Popover>
      )}
    </aside>
  )
}
