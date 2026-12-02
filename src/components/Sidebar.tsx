import { useDroppable } from '@dnd-kit/core'
import {
  Archive,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleX,
  FileBarChart,
  FileText,
  Filter,
  Folder as FolderIcon,
  Hash,
  Inbox,
  Layers,
  List as ListIcon,
  Plus,
  Sun,
  Sunrise,
  Trash2,
} from 'lucide-react'
import { useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { deleteFilter, deleteFolder, deleteList, deleteTag, updateFolder, updateList } from '../db/ops'
import type { SmartListKey } from '../db/settings'
import type { Folder, SavedFilter, Tag, TaskList } from '../db/types'
import { useCtx, useFolders, useOpenTasks } from '../hooks/data'
import { countForSelection, SMART_BOTTOM, SMART_LISTS } from '../lib/views'
import { selectionKey, useUI, type Selection } from '../store/ui'
import { ConfirmModal, FilterEditor, ListEditor, NewFolderModal, PromptModal, TagEditor } from './editors'
import { MenuButton, useContextMenu, type MenuItem } from './ui'

const SMART_ICON: Record<SmartListKey, ReactNode> = {
  all: <Layers size={17} />,
  today: <Sun size={17} />,
  tomorrow: <Sunrise size={17} />,
  next7: <CalendarRange size={17} />,
  inbox: <Inbox size={17} />,
  summary: <FileBarChart size={17} />,
  completed: <CircleCheck size={17} />,
  wontdo: <CircleX size={17} />,
  trash: <Trash2 size={17} />,
}

const EMOJI_RE = /^(\p{Extended_Pictographic}(?:‍\p{Extended_Pictographic}|️|\p{Emoji_Modifier})*)\s*/u

export function splitEmoji(name: string): { emoji: string | null; text: string } {
  const m = name.match(EMOJI_RE)
  return m ? { emoji: m[1], text: name.slice(m[0].length) || name } : { emoji: null, text: name }
}

function Item({
  sel,
  icon,
  label,
  count,
  color,
  depth = 0,
  onContextMenu,
  dropId,
}: {
  sel: Selection
  icon: ReactNode
  label: string
  count?: number
  color?: string | null
  depth?: number
  onContextMenu?: (e: MouseEvent) => void
  dropId?: string
}) {
  const current = useUI((s) => s.selection)
  const module = useUI((s) => s.module)
  const select = useUI((s) => s.select)
  const active = module === 'tasks' && selectionKey(current) === selectionKey(sel)
  const drop = useDroppable({ id: dropId ?? `none:${selectionKey(sel)}`, disabled: !dropId })
  return (
    <button
      ref={drop.setNodeRef}
      onClick={() => select(sel)}
      onContextMenu={onContextMenu}
      style={{ paddingLeft: 10 + depth * 16 }}
      className={`group flex w-full items-center gap-2.5 rounded-lg py-[7px] pr-2 text-left text-[14px] ${
        active ? 'bg-active font-semibold text-ink' : 'text-ink hover:bg-hover'
      } ${drop.isOver ? 'ring-2 ring-accent' : ''}`}
    >
      <span className="flex w-5 shrink-0 justify-center text-ink-2">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />}
      {count ? <span className="text-[12px] text-ink-3">{count}</span> : null}
    </button>
  )
}

function SectionHeader({ title, open, onToggle, onAdd, addLabel }: { title: string; open: boolean; onToggle: () => void; onAdd?: MenuItem[] | (() => void); addLabel: string }) {
  return (
    <div className="group mt-4 mb-0.5 flex items-center px-2.5 text-[12.5px] font-semibold text-ink-3">
      <button onClick={onToggle} className="flex flex-1 items-center gap-1 text-left hover:text-ink-2">
        {title}
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>
      {Array.isArray(onAdd) ? (
        <MenuButton title={addLabel} items={onAdd} className="rounded p-0.5 opacity-60 hover:bg-hover hover:opacity-100">
          <Plus size={15} />
        </MenuButton>
      ) : onAdd ? (
        <button aria-label={addLabel} title={addLabel} onClick={onAdd} className="rounded p-0.5 opacity-60 hover:bg-hover hover:opacity-100">
          <Plus size={15} />
        </button>
      ) : null}
    </div>
  )
}

export function Sidebar() {
  const ctx = useCtx()
  const folders = useFolders()
  const open = useOpenTasks() ?? []
  const cm = useContextMenu()
  const [sections, setSections] = useState({ lists: true, filters: true, tags: true, archived: false })
  const [modal, setModal] = useState<
    | null
    | { kind: 'list'; list?: TaskList; folderId?: string | null }
    | { kind: 'folder' }
    | { kind: 'renameFolder'; folder: Folder }
    | { kind: 'tag'; tag?: Tag }
    | { kind: 'filter'; filter?: SavedFilter }
    | { kind: 'confirm'; title: string; text: string; run: () => void }
  >(null)

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    const sels: Selection[] = [
      ...SMART_LISTS.map((s) => ({ kind: 'smart', id: s.id }) as Selection),
      ...ctx.lists.map((l) => ({ kind: 'list', id: l.id }) as Selection),
      ...ctx.tags.map((t) => ({ kind: 'tag', id: t.name }) as Selection),
      ...ctx.filters.map((f) => ({ kind: 'filter', id: f.id }) as Selection),
    ]
    for (const s of sels) m.set(selectionKey(s), countForSelection(open, s, ctx))
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ctx.lists, ctx.tags, ctx.filters, ctx.today])

  const visible = (id: SmartListKey) => {
    const v = ctx.settings.smartLists[id]
    if (v === 'hide') return false
    if (v === 'auto') return (counts.get(`smart:${id}`) ?? 0) > 0
    return true
  }

  const listMenu = (l: TaskList): MenuItem[] => [
    { label: 'Editar', onClick: () => setModal({ kind: 'list', list: l }) },
    ...(l.id !== 'inbox'
      ? [
          { label: l.archived ? 'Desarquivar' : 'Arquivar', icon: <Archive size={14} />, onClick: () => updateList(l.id, { archived: !l.archived }) },
          {
            label: 'Excluir',
            danger: true,
            onClick: () => setModal({ kind: 'confirm', title: 'Excluir lista', text: `As tarefas de “${l.name}” vão para a lixeira.`, run: () => deleteList(l.id) }),
          },
        ]
      : []),
  ]

  const renderList = (l: TaskList, depth = 0) => {
    const { emoji, text } = splitEmoji(l.name)
    return (
      <Item
        key={l.id}
        sel={{ kind: 'list', id: l.id }}
        icon={emoji ? <span className="text-[15px] leading-none">{emoji}</span> : l.kind === 'note' ? <FileText size={17} /> : <ListIcon size={17} />}
        label={text}
        color={l.color}
        depth={depth}
        count={counts.get(`list:${l.id}`)}
        dropId={`list:${l.id}`}
        onContextMenu={(e) => cm.open(e, listMenu(l))}
      />
    )
  }

  const userLists = ctx.lists.filter((l) => l.id !== 'inbox' && !l.archived)
  const archived = ctx.lists.filter((l) => l.archived)
  const rootTags = ctx.tags.filter((t) => !t.parent || !ctx.tags.some((x) => x.name === t.parent))
  const renderTag = (t: Tag, depth: number): ReactNode[] => [
    <Item
      key={t.name}
      sel={{ kind: 'tag', id: t.name }}
      icon={<Hash size={16} />}
      label={t.name}
      color={t.color}
      depth={depth}
      count={counts.get(`tag:${t.name}`)}
      dropId={`tag:${t.name}`}
      onContextMenu={(e) =>
        cm.open(e, [
          { label: 'Editar', onClick: () => setModal({ kind: 'tag', tag: t }) },
          { label: 'Excluir', danger: true, onClick: () => setModal({ kind: 'confirm', title: 'Excluir etiqueta', text: `A etiqueta “${t.name}” será removida de todas as tarefas.`, run: () => deleteTag(t.name) }) },
        ])
      }
    />,
    ...ctx.tags.filter((c) => c.parent === t.name).flatMap((c) => renderTag(c, depth + 1)),
  ]

  return (
    <nav aria-label="Listas" className="flex h-full w-[260px] shrink-0 flex-col border-r border-line bg-sidebar">
      <div className="flex-1 overflow-y-auto px-2 pt-3 pb-6 scroll-thin">
        {SMART_LISTS.filter((s) => visible(s.id)).map((s) => (
          <Item
            key={s.id}
            sel={{ kind: 'smart', id: s.id }}
            icon={SMART_ICON[s.id]}
            label={s.name}
            count={s.id === 'summary' ? undefined : counts.get(`smart:${s.id}`)}
            dropId={['today', 'tomorrow', 'inbox'].includes(s.id) ? `smart:${s.id}` : undefined}
          />
        ))}

        <SectionHeader
          title="Listas"
          open={sections.lists}
          onToggle={() => setSections({ ...sections, lists: !sections.lists })}
          addLabel="Adicionar lista ou pasta"
          onAdd={[
            { label: 'Nova lista', icon: <ListIcon size={14} />, onClick: () => setModal({ kind: 'list' }) },
            { label: 'Nova pasta', icon: <FolderIcon size={14} />, onClick: () => setModal({ kind: 'folder' }) },
          ]}
        />
        {sections.lists && (
          <>
            {folders.map((f) => {
              const inF = userLists.filter((l) => l.folderId === f.id)
              const folderCount = inF.reduce((s, l) => s + (counts.get(`list:${l.id}`) ?? 0), 0)
              return (
                <div key={f.id}>
                  <button
                    onClick={() => updateFolder(f.id, { collapsed: !f.collapsed })}
                    onContextMenu={(e) =>
                      cm.open(e, [
                        { label: 'Nova lista nesta pasta', onClick: () => setModal({ kind: 'list', folderId: f.id }) },
                        { label: 'Renomear', onClick: () => setModal({ kind: 'renameFolder', folder: f }) },
                        { label: 'Desagrupar (excluir pasta)', danger: true, onClick: () => deleteFolder(f.id) },
                      ])
                    }
                    className="flex w-full items-center gap-2.5 rounded-lg py-[7px] pr-2 pl-2.5 text-left text-[14px] hover:bg-hover"
                  >
                    <span className="flex w-5 justify-center text-ink-2">
                      {f.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    {f.collapsed && folderCount ? <span className="text-[12px] text-ink-3">{folderCount}</span> : null}
                  </button>
                  {!f.collapsed && inF.map((l) => renderList(l, 1))}
                </div>
              )
            })}
            {userLists.filter((l) => !l.folderId || !folders.some((f) => f.id === l.folderId)).map((l) => renderList(l))}
            {archived.length > 0 && (
              <>
                <button
                  onClick={() => setSections({ ...sections, archived: !sections.archived })}
                  className="flex w-full items-center gap-2.5 rounded-lg py-[7px] pr-2 pl-2.5 text-left text-[13.5px] text-ink-3 hover:bg-hover"
                >
                  <span className="flex w-5 justify-center"><Archive size={16} /></span>
                  <span className="flex-1">Listas arquivadas</span>
                  {sections.archived ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                {sections.archived && archived.map((l) => renderList(l, 1))}
              </>
            )}
          </>
        )}

        <SectionHeader
          title="Filtros"
          open={sections.filters}
          onToggle={() => setSections({ ...sections, filters: !sections.filters })}
          addLabel="Novo filtro"
          onAdd={() => setModal({ kind: 'filter' })}
        />
        {sections.filters &&
          (ctx.filters.length ? (
            ctx.filters.map((f) => (
              <Item
                key={f.id}
                sel={{ kind: 'filter', id: f.id }}
                icon={<Filter size={16} />}
                label={f.name}
                count={counts.get(`filter:${f.id}`)}
                onContextMenu={(e) =>
                  cm.open(e, [
                    { label: 'Editar', onClick: () => setModal({ kind: 'filter', filter: f }) },
                    { label: 'Excluir', danger: true, onClick: () => deleteFilter(f.id) },
                  ])
                }
              />
            ))
          ) : (
            <p className="px-3 py-1 text-[12.5px] text-ink-3">Combine listas, etiquetas, datas e prioridades numa visão própria.</p>
          ))}

        <SectionHeader
          title="Etiquetas"
          open={sections.tags}
          onToggle={() => setSections({ ...sections, tags: !sections.tags })}
          addLabel="Nova etiqueta"
          onAdd={() => setModal({ kind: 'tag' })}
        />
        {sections.tags && rootTags.flatMap((t) => renderTag(t, 0))}

        <div className="mt-4 border-t border-line pt-2">
          {SMART_BOTTOM.filter((s) => visible(s.id)).map((s) => (
            <Item key={s.id} sel={{ kind: 'smart', id: s.id }} icon={SMART_ICON[s.id]} label={s.name} />
          ))}
        </div>
      </div>
      {cm.node}
      {modal?.kind === 'list' && <ListEditor list={modal.list} defaultFolderId={modal.folderId} onClose={() => setModal(null)} />}
      {modal?.kind === 'folder' && <NewFolderModal onClose={() => setModal(null)} />}
      {modal?.kind === 'renameFolder' && (
        <PromptModal title="Renomear pasta" label="Nome" initial={modal.folder.name} onSave={(n) => updateFolder(modal.folder.id, { name: n })} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'tag' && <TagEditor tag={modal.tag} onClose={() => setModal(null)} />}
      {modal?.kind === 'filter' && <FilterEditor filter={modal.filter} onClose={() => setModal(null)} />}
      {modal?.kind === 'confirm' && <ConfirmModal title={modal.title} text={modal.text} confirm="Excluir" onConfirm={modal.run} onClose={() => setModal(null)} />}
    </nav>
  )
}
