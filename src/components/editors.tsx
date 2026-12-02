import { useState } from 'react'
import { addFilter, addFolder, addList, deleteTag, ensureTag, renameTag, updateFilter, updateList, updateTag } from '../db/ops'
import type { DateRule, FilterRules, Folder, Priority, SavedFilter, Tag, TaskList, ViewMode } from '../db/types'
import { useFolders, useLists, useTags } from '../hooks/data'
import { PRIORITY_LABEL } from '../lib/views'
import { useUI } from '../store/ui'
import { Btn, ColorPicker, Field, inputCls, Modal } from './ui'

export function PromptModal({
  title,
  label,
  initial = '',
  confirm = 'Salvar',
  onSave,
  onClose,
}: {
  title: string
  label: string
  initial?: string
  confirm?: string
  onSave: (v: string) => void
  onClose: () => void
}) {
  const [v, setV] = useState(initial)
  const ok = () => {
    if (!v.trim()) return
    onSave(v.trim())
    onClose()
  }
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Cancelar</Btn>
          <Btn kind="primary" onClick={ok} disabled={!v.trim()}>{confirm}</Btn>
        </>
      }
    >
      <Field label={label}>
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} className={inputCls} />
      </Field>
    </Modal>
  )
}

export function ConfirmModal({ title, text, confirm, onConfirm, onClose }: { title: string; text: string; confirm: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Cancelar</Btn>
          <Btn kind="danger" onClick={() => { onConfirm(); onClose() }}>{confirm}</Btn>
        </>
      }
    >
      <p className="text-ink-2">{text}</p>
    </Modal>
  )
}

export function ListEditor({ list, onClose, defaultFolderId }: { list?: TaskList; onClose: () => void; defaultFolderId?: string | null }) {
  const folders = useFolders()
  const select = useUI((s) => s.select)
  const [name, setName] = useState(list?.name ?? '')
  const [color, setColor] = useState<string | null>(list?.color ?? null)
  const [folderId, setFolderId] = useState<string | null>(list?.folderId ?? defaultFolderId ?? null)
  const [kind, setKind] = useState(list?.kind ?? 'task')
  const [viewMode, setViewMode] = useState<ViewMode>(list?.viewMode ?? 'list')
  const save = async () => {
    if (!name.trim()) return
    if (list) await updateList(list.id, { name: name.trim(), color, folderId, kind, viewMode })
    else {
      const l = await addList({ name: name.trim(), color, folderId, kind, viewMode })
      select({ kind: 'list', id: l.id })
    }
    onClose()
  }
  return (
    <Modal
      title={list ? 'Editar lista' : 'Nova lista'}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Cancelar</Btn>
          <Btn kind="primary" onClick={save} disabled={!name.trim()}>Salvar</Btn>
        </>
      }
    >
      <Field label="Nome (pode começar com um emoji)">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} className={inputCls} />
      </Field>
      <Field label="Cor">
        <ColorPicker value={color} onChange={setColor} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo">
          <select value={kind} onChange={(e) => setKind(e.target.value as 'task' | 'note')} className={inputCls} disabled={list?.id === 'inbox'}>
            <option value="task">Lista de tarefas</option>
            <option value="note">Lista de notas</option>
          </select>
        </Field>
        <Field label="Visualização">
          <select value={viewMode} onChange={(e) => setViewMode(e.target.value as ViewMode)} className={inputCls}>
            <option value="list">Lista</option>
            <option value="kanban">Kanban</option>
            <option value="timeline">Linha do tempo</option>
          </select>
        </Field>
      </div>
      {list?.id !== 'inbox' && (
        <Field label="Pasta">
          <select value={folderId ?? ''} onChange={(e) => setFolderId(e.target.value || null)} className={inputCls}>
            <option value="">Nenhuma</option>
            {folders.map((f: Folder) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </Field>
      )}
    </Modal>
  )
}

export function NewFolderModal({ onClose }: { onClose: () => void }) {
  return <PromptModal title="Nova pasta" label="Nome da pasta" onSave={(n) => addFolder(n)} onClose={onClose} />
}

export function TagEditor({ tag, onClose }: { tag?: Tag; onClose: () => void }) {
  const tags = useTags()
  const [name, setName] = useState(tag?.name ?? '')
  const [color, setColor] = useState<string | null>(tag?.color ?? null)
  const [parent, setParent] = useState<string | null>(tag?.parent ?? null)
  const target = name.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-')
  const merging = !!tag && target !== tag.name && tags.some((t) => t.name === target)
  const save = async () => {
    if (!target) return
    if (tag) {
      if (target !== tag.name) await renameTag(tag.name, target)
      await updateTag(target, { color, parent: parent === target ? null : parent })
    } else {
      await ensureTag(target)
      await updateTag(target, { color, parent })
    }
    onClose()
  }
  return (
    <Modal
      title={tag ? 'Editar etiqueta' : 'Nova etiqueta'}
      onClose={onClose}
      footer={
        <>
          {tag && (
            <Btn kind="danger" className="mr-auto" onClick={async () => { await deleteTag(tag.name); onClose() }}>
              Excluir
            </Btn>
          )}
          <Btn onClick={onClose}>Cancelar</Btn>
          <Btn kind="primary" onClick={save} disabled={!target}>{merging ? 'Mesclar' : 'Salvar'}</Btn>
        </>
      }
    >
      <Field label="Nome">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      </Field>
      {merging && (
        <p className="-mt-1 mb-3 rounded-lg bg-accent-soft px-3 py-2 text-[13px] text-ink-2">
          Já existe a etiqueta “{target}”. Ao salvar, as tarefas de “{tag?.name}” passam para “{target}” e “{tag?.name}” deixa de existir.
        </p>
      )}
      <Field label="Cor">
        <ColorPicker value={color} onChange={setColor} />
      </Field>
      <Field label="Etiqueta-mãe">
        <select value={parent ?? ''} onChange={(e) => setParent(e.target.value || null)} className={inputCls}>
          <option value="">Nenhuma</option>
          {tags.filter((t) => t.name !== tag?.name).map((t) => (
            <option key={t.name} value={t.name}>{t.name}</option>
          ))}
        </select>
      </Field>
    </Modal>
  )
}

const DATE_RULES: { v: DateRule; label: string }[] = [
  { v: 'any', label: 'Qualquer data' },
  { v: 'overdue', label: 'Atrasadas' },
  { v: 'today', label: 'Hoje' },
  { v: 'tomorrow', label: 'Amanhã' },
  { v: 'thisweek', label: 'Esta semana' },
  { v: 'next7', label: 'Próximos 7 dias' },
  { v: 'thismonth', label: 'Este mês' },
  { v: 'hasdate', label: 'Com data' },
  { v: 'nodate', label: 'Sem data' },
]

export function FilterEditor({ filter, onClose }: { filter?: SavedFilter; onClose: () => void }) {
  const lists = useLists()
  const tags = useTags()
  const select = useUI((s) => s.select)
  const [name, setName] = useState(filter?.name ?? '')
  const [rules, setRules] = useState<FilterRules>(filter?.rules ?? { date: 'any', kind: 'task' })
  const toggle = <T,>(arr: T[] | undefined, v: T) => (arr?.includes(v) ? arr.filter((x) => x !== v) : [...(arr ?? []), v])
  const save = async () => {
    if (!name.trim()) return
    if (filter) await updateFilter(filter.id, { name: name.trim(), rules })
    else {
      const f = await addFilter(name.trim(), rules)
      select({ kind: 'filter', id: f.id })
    }
    onClose()
  }
  const box = 'max-h-36 overflow-y-auto rounded-lg border border-line p-1 scroll-thin'
  return (
    <Modal
      title={filter ? 'Editar filtro' : 'Novo filtro'}
      onClose={onClose}
      width={520}
      footer={
        <>
          <Btn onClick={onClose}>Cancelar</Btn>
          <Btn kind="primary" onClick={save} disabled={!name.trim()}>Salvar</Btn>
        </>
      }
    >
      <Field label="Nome">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 text-[12.5px] font-semibold text-ink-2">Listas (nenhuma = todas)</div>
          <div className={box}>
            {lists.map((l) => (
              <label key={l.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-[13px] hover:bg-hover">
                <input type="checkbox" checked={!!rules.lists?.includes(l.id)} onChange={() => setRules({ ...rules, lists: toggle(rules.lists, l.id) })} />
                <span className="truncate">{l.id === 'inbox' ? 'Caixa de entrada' : l.name}</span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[12.5px] font-semibold text-ink-2">Etiquetas (nenhuma = todas)</div>
          <div className={box}>
            {tags.map((t) => (
              <label key={t.name} className="flex items-center gap-2 rounded px-1.5 py-1 text-[13px] hover:bg-hover">
                <input type="checkbox" checked={!!rules.tags?.includes(t.name)} onChange={() => setRules({ ...rules, tags: toggle(rules.tags, t.name) })} />
                <span className="truncate">{t.name}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Data">
          <select value={rules.date ?? 'any'} onChange={(e) => setRules({ ...rules, date: e.target.value as DateRule })} className={inputCls}>
            {DATE_RULES.map((d) => (
              <option key={d.v} value={d.v}>{d.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Tipo">
          <select value={rules.kind ?? 'all'} onChange={(e) => setRules({ ...rules, kind: e.target.value as FilterRules['kind'] })} className={inputCls}>
            <option value="all">Tarefas e notas</option>
            <option value="task">Só tarefas</option>
            <option value="note">Só notas</option>
          </select>
        </Field>
      </div>
      <div className="mb-3">
        <div className="mb-1 text-[12.5px] font-semibold text-ink-2">Prioridade (nenhuma marcada = todas)</div>
        <div className="flex flex-wrap gap-3 text-[13px]">
          {([5, 3, 1, 0] as Priority[]).map((p) => (
            <label key={p} className="flex items-center gap-1.5">
              <input type="checkbox" checked={!!rules.priorities?.includes(p)} onChange={() => setRules({ ...rules, priorities: toggle(rules.priorities, p) })} />
              {PRIORITY_LABEL[p]}
            </label>
          ))}
        </div>
      </div>
      <Field label="Contém o texto">
        <input value={rules.keyword ?? ''} onChange={(e) => setRules({ ...rules, keyword: e.target.value || undefined })} className={inputCls} />
      </Field>
    </Modal>
  )
}
