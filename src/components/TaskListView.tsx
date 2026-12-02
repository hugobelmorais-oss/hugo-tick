import { useDroppable } from '@dnd-kit/core'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronRight,
  Columns3,
  Ellipsis,
  GanttChart,
  Inbox,
  List as ListIcon,
  Menu as MenuIcon,
  Plus,
  Trash2,
} from 'lucide-react'
import { useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { db } from '../db/db'
import {
  addSection,
  deleteList,
  deleteSection,
  deleteTaskForever,
  duplicateTask,
  emptyTrash,
  moveTaskToList,
  restoreTask,
  togglePin,
  updateList,
  updateSection,
  updateTask,
} from '../db/ops'
import type { GroupBy, SortBy, Task } from '../db/types'
import { useClosedTasksForView, useCtx, useFolders, useOpenTasks, useViewPrefs } from '../hooks/data'
import { trashWithUndo, wontDoWithUndo } from '../lib/actions'
import { addDays, formatDayLabel, toDateStr } from '../lib/dates'
import { groupTasks, matchSelection, selectionTitle, sortTasks, type Group } from '../lib/views'
import { selectionKey, useUI, type Selection } from '../store/ui'
import { ConfirmModal, ListEditor, PromptModal } from './editors'
import { KanbanView } from './KanbanView'
import { listMenuItems, priorityItems } from './pickers'
import { QuickAdd } from './QuickAdd'
import { TaskRow } from './TaskRow'
import { TimelineView } from './TimelineView'
import { Empty, MenuButton, useContextMenu, type MenuItem } from './ui'

function useCollapsed(scope: string) {
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem('hugo-collapsed') ?? '{}') as Record<string, boolean>
    } catch {
      return {}
    }
  }
  const [state, setState] = useState(read)
  const toggle = (k: string) => {
    const next = { ...state, [`${scope}:${k}`]: !state[`${scope}:${k}`] }
    setState(next)
    try {
      localStorage.setItem('hugo-collapsed', JSON.stringify(next))
    } catch {
      /* storage unavailable */
    }
  }
  return [(k: string) => !!state[`${scope}:${k}`], toggle] as const
}

export function useTaskMenu() {
  const ctx = useCtx()
  const folders = useFolders()
  return (t: Task): MenuItem[] => {
    if (t.deleted) {
      return [
        { label: 'Restaurar', onClick: () => restoreTask(t.id) },
        { label: 'Excluir para sempre', danger: true, onClick: () => deleteTaskForever(t.id) },
      ]
    }
    const today = ctx.today
    return [
      {
        label: 'Data',
        submenu: [
          { label: 'Hoje', onClick: () => updateTask(t.id, { date: today }) },
          { label: 'Amanhã', onClick: () => updateTask(t.id, { date: addDays(today, 1) }) },
          { label: 'Daqui a 7 dias', onClick: () => updateTask(t.id, { date: addDays(today, 7) }) },
          { label: 'Sem data', onClick: () => updateTask(t.id, { date: null, time: null, endDate: null, endTime: null, reminders: [], repeat: null }) },
        ],
      },
      { label: 'Prioridade', submenu: priorityItems(t.priority, (p) => updateTask(t.id, { priority: p })) },
      { label: 'Mover para', submenu: listMenuItems(ctx.lists, folders, t.listId, (id) => moveTaskToList(t.id, id)) },
      { divider: true },
      { label: t.pinned ? 'Desafixar' : 'Fixar no topo', onClick: () => togglePin(t) },
      { label: 'Duplicar', onClick: () => duplicateTask(t.id) },
      ...(t.kind !== 'note' && t.status === 0 ? [{ label: 'Não farei', onClick: () => wontDoWithUndo(t) }] : []),
      { divider: true },
      { label: 'Excluir', danger: true, icon: <Trash2 size={14} />, onClick: () => trashWithUndo(t) },
    ]
  }
}

function GroupHeader({
  group,
  collapsed,
  onToggle,
  count,
  actions,
}: {
  group: Group
  collapsed: boolean
  onToggle: () => void
  count: number
  actions?: ReactNode
}) {
  const drop = useDroppable({ id: `group:${group.key}`, data: { drop: group.drop } })
  return (
    <div
      ref={drop.setNodeRef}
      className={`group/h mt-3 flex items-center gap-1 rounded-md px-1 py-1 ${drop.isOver ? 'bg-accent-soft' : ''}`}
    >
      <button onClick={onToggle} className="flex flex-1 items-center gap-1 text-left text-[13px] font-bold text-ink-2">
        {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
        {group.color && <span className="h-2 w-2 rounded-full" style={{ background: group.color }} />}
        <span>{group.title}</span>
        <span className="ml-1 font-normal text-ink-3">{count}</span>
      </button>
      {actions}
    </div>
  )
}

export function TaskTree({
  tasks,
  allOpen,
  sortBy,
  showList,
  dropData,
  onContextMenu,
  scope,
}: {
  tasks: Task[]
  allOpen: Task[]
  sortBy: SortBy
  showList: boolean
  dropData?: Partial<Task>
  onContextMenu: (e: MouseEvent, t: Task) => void
  scope: string
}) {
  const ctx = useCtx()
  const [isCollapsed, toggle] = useCollapsed(`${scope}:tree`)
  const visibleIds = new Set(tasks.map((t) => t.id))
  const childrenOf = useMemo(() => {
    const m = new Map<string, Task[]>()
    for (const t of allOpen) if (t.parentId) m.set(t.parentId, [...(m.get(t.parentId) ?? []), t])
    return m
  }, [allOpen])
  const roots = sortTasks(tasks.filter((t) => !t.parentId || !visibleIds.has(t.parentId)), sortBy)
  const render = (t: Task, depth: number): ReactNode[] => {
    const kids = sortTasks(childrenOf.get(t.id) ?? [], 'custom')
    const collapsed = isCollapsed(t.id)
    return [
      <TaskRow
        key={t.id}
        task={t}
        depth={depth}
        tags={ctx.tags}
        list={ctx.lists.find((l) => l.id === t.listId)}
        showList={showList}
        childCount={kids.length}
        collapsed={collapsed}
        onToggleCollapse={() => toggle(t.id)}
        onContextMenu={onContextMenu}
        dropData={dropData}
      />,
      ...(collapsed ? [] : kids.flatMap((k) => render(k, depth + 1))),
    ]
  }
  return <div role="list">{roots.flatMap((t) => render(t, 0))}</div>
}

export function TaskListView() {
  const sel = useUI((s) => s.selection)
  const setDrawer = useUI((s) => s.setDrawer)
  const focusTick = useUI((s) => s.quickAddFocusTick)
  const ctx = useCtx()
  const open = useOpenTasks()
  const [prefs, setPrefs] = useViewPrefs(sel)
  const menu = useTaskMenu()
  const cm = useContextMenu()
  const scope = selectionKey(sel)
  const [isCollapsed, toggleCollapsed] = useCollapsed(scope)
  const [editList, setEditList] = useState(false)
  const [newSection, setNewSection] = useState(false)
  const [renameSec, setRenameSec] = useState<{ id: string; name: string } | null>(null)
  const [confirm, setConfirm] = useState<null | { title: string; text: string; confirm: string; run: () => void }>(null)

  const list = sel.kind === 'list' ? ctx.lists.find((l) => l.id === sel.id) : undefined
  const isClosedView = sel.kind === 'smart' && ['completed', 'wontdo', 'trash'].includes(sel.id)
  const title = selectionTitle(sel, ctx)

  const viewTasks = useMemo(
    () => (open ?? []).filter((t) => matchSelection(t, sel, ctx)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, scope, ctx.today, ctx.lists, ctx.tags, ctx.filters, ctx.settings.showOverdueInToday],
  )
  const groups = useMemo(
    () => groupTasks(viewTasks, prefs.groupBy, sel, ctx),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewTasks, prefs.groupBy, scope, ctx.sections, ctx.lists, ctx.tags, ctx.today],
  )
  const closed = useClosedTasksForView(sel, ctx, prefs.showCompleted && !isClosedView)

  const defaults: Partial<Task> = useMemo(() => {
    const d: Partial<Task> = {}
    if (sel.kind === 'list') d.listId = sel.id
    if (sel.kind === 'tag') d.tags = [sel.id]
    if (sel.kind === 'smart' && sel.id === 'today') d.date = ctx.today
    if (sel.kind === 'smart' && sel.id === 'tomorrow') d.date = addDays(ctx.today, 1)
    if (sel.kind === 'smart' && sel.id === 'next7') d.date = ctx.today
    if (sel.kind === 'smart' && sel.id === 'inbox') d.listId = 'inbox'
    if (sel.kind === 'filter') {
      const f = ctx.filters.find((x) => x.id === sel.id)
      if (f?.rules.lists?.length) d.listId = f.rules.lists[0]
      if (f?.rules.tags?.length) d.tags = [f.rules.tags[0]]
      if (f?.rules.priorities?.length) d.priority = f.rules.priorities[0]
      if (f?.rules.date === 'today') d.date = ctx.today
    }
    if (!d.date && ctx.settings.defaultDateForNew === 'today' && sel.kind !== 'list') d.date = ctx.today
    return d
  }, [scope, ctx.today, ctx.filters, ctx.settings.defaultDateForNew, sel])

  const groupOptions: { v: GroupBy; label: string }[] = [
    ...(sel.kind === 'list' ? [{ v: 'section' as GroupBy, label: 'Seções' }] : []),
    { v: 'date', label: 'Data' },
    { v: 'priority', label: 'Prioridade' },
    ...(sel.kind !== 'list' ? [{ v: 'list' as GroupBy, label: 'Lista' }] : []),
    { v: 'tag', label: 'Etiqueta' },
    { v: 'none', label: 'Nenhum' },
  ]
  const sortOptions: { v: SortBy; label: string }[] = [
    { v: 'custom', label: 'Personalizada' },
    { v: 'date', label: 'Data' },
    { v: 'priority', label: 'Prioridade' },
    { v: 'title', label: 'Título' },
    { v: 'created', label: 'Criação' },
  ]

  const viewMenu: MenuItem[] = [
    { label: 'Agrupar por', submenu: groupOptions.map((g) => ({ label: g.label, checked: prefs.groupBy === g.v, onClick: () => setPrefs({ groupBy: g.v }) })) },
    { label: 'Ordenar por', submenu: sortOptions.map((g) => ({ label: g.label, checked: prefs.sortBy === g.v, onClick: () => setPrefs({ sortBy: g.v }) })) },
    { label: 'Mostrar concluídas', checked: prefs.showCompleted, onClick: () => setPrefs({ showCompleted: !prefs.showCompleted }) },
  ]
  const listMenu: MenuItem[] = list
    ? [
        { label: 'Editar lista', onClick: () => setEditList(true) },
        { label: 'Adicionar seção', onClick: () => setNewSection(true) },
        ...(list.id !== 'inbox'
          ? [
              { label: list.archived ? 'Desarquivar' : 'Arquivar', onClick: () => updateList(list.id, { archived: !list.archived }) },
              {
                label: 'Excluir lista',
                danger: true,
                onClick: () =>
                  setConfirm({
                    title: 'Excluir lista',
                    text: `As tarefas de “${list.name}” vão para a lixeira e a lista deixa de existir.`,
                    confirm: 'Excluir',
                    run: () => {
                      deleteList(list.id)
                      useUI.getState().select({ kind: 'smart', id: 'inbox' })
                    },
                  }),
              },
            ]
          : []),
      ]
    : []

  const onRowMenu = (e: MouseEvent, t: Task) => cm.open(e, menu(t))
  const showListName = sel.kind !== 'list'
  const totalOpen = viewTasks.filter((t) => !t.parentId).length
  const ViewIcon = prefs.viewMode === 'kanban' ? Columns3 : prefs.viewMode === 'timeline' ? GanttChart : ListIcon

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2 px-4 pt-4 pb-2 md:px-6">
        <button aria-label="Abrir menu de listas" onClick={() => setDrawer(true)} className="rounded-md p-1 text-ink-2 hover:bg-hover md:hidden">
          <MenuIcon size={20} />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[21px] font-bold tracking-[-0.01em]">
          {title}
          {!isClosedView && <span className="ml-2 align-middle text-[14px] font-normal text-ink-3">{totalOpen}</span>}
        </h1>
        {!isClosedView && (
          <>
            <MenuButton
              title="Visualização"
              align="end"
              className="rounded-md p-1.5 text-ink-2 hover:bg-hover"
              items={[
                { label: 'Lista', icon: <ListIcon size={15} />, checked: prefs.viewMode === 'list', onClick: () => setPrefs({ viewMode: 'list' }) },
                { label: 'Kanban', icon: <Columns3 size={15} />, checked: prefs.viewMode === 'kanban', onClick: () => setPrefs({ viewMode: 'kanban' }) },
                { label: 'Linha do tempo', icon: <GanttChart size={15} />, checked: prefs.viewMode === 'timeline', onClick: () => setPrefs({ viewMode: 'timeline' }) },
              ]}
            >
              <ViewIcon size={18} />
            </MenuButton>
            <MenuButton title="Agrupar e ordenar" align="end" className="rounded-md p-1.5 text-ink-2 hover:bg-hover" items={viewMenu}>
              <ArrowDownUp size={18} />
            </MenuButton>
            {list && (
              <MenuButton title="Mais opções da lista" align="end" className="rounded-md p-1.5 text-ink-2 hover:bg-hover" items={listMenu}>
                <Ellipsis size={18} />
              </MenuButton>
            )}
          </>
        )}
        {sel.kind === 'smart' && sel.id === 'trash' && (
          <button
            onClick={() =>
              setConfirm({ title: 'Esvaziar lixeira', text: 'Tudo na lixeira será apagado para sempre.', confirm: 'Esvaziar', run: () => emptyTrash() })
            }
            className="rounded-md px-2 py-1 text-[13px] font-semibold text-p-high hover:bg-hover"
          >
            Esvaziar lixeira
          </button>
        )}
      </header>

      {isClosedView ? (
        <ClosedView sel={sel} onRowMenu={onRowMenu} />
      ) : prefs.viewMode === 'kanban' ? (
        <KanbanView sel={sel} groups={groups} allOpen={open ?? []} defaults={defaults} sortBy={prefs.sortBy} onRowMenu={onRowMenu} />
      ) : prefs.viewMode === 'timeline' ? (
        <TimelineView tasks={viewTasks} groups={groups} onRowMenu={onRowMenu} />
      ) : (
        <div className="flex-1 overflow-y-auto px-3 pb-24 md:px-5 scroll-thin">
          <QuickAdd defaults={defaults} focusTick={focusTick} />
          {open && totalOpen === 0 && closed.length === 0 && (
            <Empty icon={<Inbox size={40} strokeWidth={1.3} />} title="Nada por aqui" text="Escreva acima e tecle Enter. Ex.: “Banca de qualificação sexta 14h #ppgdh”." />
          )}
          {groups.map((g) => {
            if (!g.tasks.length && !(g.key.startsWith('sec:') && g.key !== 'sec:none')) return null
            const collapsed = isCollapsed(g.key)
            const secId = g.key.startsWith('sec:') && g.key !== 'sec:none' ? g.key.slice(4) : null
            return (
              <section key={g.key}>
                {g.title && (
                  <GroupHeader
                    group={g}
                    collapsed={collapsed}
                    onToggle={() => toggleCollapsed(g.key)}
                    count={g.tasks.filter((t) => !t.parentId).length}
                    actions={
                      secId ? (
                        <MenuButton
                          title="Opções da seção"
                          className="rounded p-0.5 text-ink-3 opacity-0 group-hover/h:opacity-100 hover:bg-hover focus:opacity-100"
                          items={[
                            { label: 'Renomear', onClick: () => setRenameSec({ id: secId, name: g.title }) },
                            { label: 'Excluir seção', danger: true, onClick: () => deleteSection(secId) },
                          ]}
                        >
                          <Ellipsis size={15} />
                        </MenuButton>
                      ) : null
                    }
                  />
                )}
                {!collapsed && (
                  <TaskTree
                    tasks={g.tasks}
                    allOpen={open ?? []}
                    sortBy={prefs.sortBy}
                    showList={showListName}
                    dropData={g.drop}
                    onContextMenu={onRowMenu}
                    scope={scope}
                  />
                )}
                {!collapsed && secId && (
                  <div className="mt-1 pl-2">
                    <QuickAdd compact defaults={{ ...defaults, sectionId: secId }} placeholder={`Adicionar em “${g.title}”`} />
                  </div>
                )}
              </section>
            )
          })}
          {list && (
            <button onClick={() => setNewSection(true)} className="mt-4 flex items-center gap-1.5 px-2 text-[13px] text-ink-3 hover:text-accent">
              <Plus size={15} /> Adicionar seção
            </button>
          )}
          {prefs.showCompleted && closed.length > 0 && (
            <section>
              <GroupHeader
                group={{ key: 'closed', title: 'Concluídas', tasks: closed }}
                collapsed={!isCollapsed('closed-open')}
                onToggle={() => toggleCollapsed('closed-open')}
                count={closed.length}
              />
              {isCollapsed('closed-open') &&
                closed.map((t) => (
                  <TaskRow key={t.id} task={t} tags={ctx.tags} list={ctx.lists.find((l) => l.id === t.listId)} showList={showListName} onContextMenu={onRowMenu} draggable={false} />
                ))}
            </section>
          )}
        </div>
      )}
      {cm.node}
      {editList && list && <ListEditor list={list} onClose={() => setEditList(false)} />}
      {newSection && list && <PromptModal title="Nova seção" label="Nome da seção" onSave={(n) => addSection(list.id, n)} onClose={() => setNewSection(false)} />}
      {renameSec && (
        <PromptModal title="Renomear seção" label="Nome" initial={renameSec.name} onSave={(n) => updateSection(renameSec.id, { name: n })} onClose={() => setRenameSec(null)} />
      )}
      {confirm && <ConfirmModal title={confirm.title} text={confirm.text} confirm={confirm.confirm} onConfirm={confirm.run} onClose={() => setConfirm(null)} />}
    </div>
  )
}

function ClosedView({ sel, onRowMenu }: { sel: Selection; onRowMenu: (e: MouseEvent, t: Task) => void }) {
  const ctx = useCtx()
  const [limit, setLimit] = useState(150)
  const id = sel.kind === 'smart' ? sel.id : ''
  const tasks = useLiveClosed(id, limit)
  const groups = useMemo(() => {
    const m = new Map<string, Task[]>()
    for (const t of tasks) {
      const key = id === 'trash' ? (t.deletedAt ? toDateStr(new Date(t.deletedAt)) : '—') : t.completedAt ? toDateStr(new Date(t.completedAt)) : '—'
      m.set(key, [...(m.get(key) ?? []), t])
    }
    return [...m.entries()]
  }, [tasks, id])
  if (!tasks.length)
    return (
      <Empty
        icon={id === 'trash' ? <Trash2 size={40} strokeWidth={1.3} /> : <Check size={40} strokeWidth={1.3} />}
        title={id === 'trash' ? 'Lixeira vazia' : id === 'wontdo' ? 'Nenhuma tarefa marcada como “Não farei”' : 'Nenhuma tarefa concluída ainda'}
      />
    )
  return (
    <div className="flex-1 overflow-y-auto px-3 pb-24 md:px-5 scroll-thin">
      {groups.map(([day, ts]) => (
        <section key={day}>
          <div className="mt-3 px-1 py-1 text-[13px] font-bold text-ink-2">
            {day === '—' ? 'Sem data' : formatDayLabel(day)} <span className="font-normal text-ink-3">{ts.length}</span>
          </div>
          {ts.map((t) => (
            <TaskRow key={t.id} task={t} tags={ctx.tags} list={ctx.lists.find((l) => l.id === t.listId)} showList onContextMenu={onRowMenu} draggable={false} />
          ))}
        </section>
      ))}
      {tasks.length >= limit && (
        <button onClick={() => setLimit(limit + 300)} className="mx-auto mt-4 block rounded-lg px-4 py-2 text-[13px] font-semibold text-accent hover:bg-hover">
          Carregar mais
        </button>
      )}
    </div>
  )
}

function useLiveClosed(id: string, limit: number): Task[] {
  return (
    useLiveQuery(async () => {
      if (id === 'trash') {
        const arr = await db.tasks.where('deleted').equals(1).toArray()
        return arr.filter((t) => !t.parentId || !arr.some((p) => p.id === t.parentId)).sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)).slice(0, limit)
      }
      const status = id === 'wontdo' ? -1 : 2
      const out: Task[] = []
      await db.tasks
        .orderBy('completedAt')
        .reverse()
        .until(() => out.length >= limit)
        .each((t) => {
          if (t.status === status && !t.deleted) out.push(t)
        })
      return out
    }, [id, limit]) ?? []
  )
}
