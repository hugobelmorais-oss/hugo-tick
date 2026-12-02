import { useDroppable } from '@dnd-kit/core'
import { Ellipsis, Plus } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { addSection, deleteSection, updateSection } from '../db/ops'
import type { SortBy, Task } from '../db/types'
import type { Group } from '../lib/views'
import { selectionKey, type Selection } from '../store/ui'
import { PromptModal } from './editors'
import { QuickAdd } from './QuickAdd'
import { TaskTree } from './TaskListView'
import { MenuButton } from './ui'

function Column({
  group,
  sel,
  allOpen,
  defaults,
  sortBy,
  onRowMenu,
  onRename,
}: {
  group: Group
  sel: Selection
  allOpen: Task[]
  defaults: Partial<Task>
  sortBy: SortBy
  onRowMenu: (e: MouseEvent, t: Task) => void
  onRename: (id: string, name: string) => void
}) {
  const drop = useDroppable({ id: `group:${group.key}`, data: { drop: group.drop } })
  const secId = group.key.startsWith('sec:') && group.key !== 'sec:none' ? group.key.slice(4) : null
  const title = group.title || (group.key === 'sec:none' ? 'Sem seção' : 'Tarefas')
  return (
    <div
      ref={drop.setNodeRef}
      className={`flex h-full w-[284px] shrink-0 flex-col rounded-xl ${drop.isOver ? 'bg-accent-soft' : 'bg-sidebar'}`}
    >
      <div className="flex items-center gap-1.5 px-3 pt-3 pb-2">
        {group.color && <span className="h-2 w-2 rounded-full" style={{ background: group.color }} />}
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">{title}</span>
        <span className="text-[12.5px] text-ink-3">{group.tasks.filter((t) => !t.parentId).length}</span>
        {secId && (
          <MenuButton
            title="Opções da seção"
            className="rounded p-0.5 text-ink-3 hover:bg-hover"
            items={[
              { label: 'Renomear', onClick: () => onRename(secId, group.title) },
              { label: 'Excluir seção', danger: true, onClick: () => deleteSection(secId) },
            ]}
          >
            <Ellipsis size={15} />
          </MenuButton>
        )}
      </div>
      {group.drop !== undefined && (
        <div className="px-2">
          <QuickAdd compact defaults={{ ...defaults, ...group.drop }} placeholder="Adicionar tarefa" />
        </div>
      )}
      <div className="mt-1 flex-1 overflow-y-auto px-2 pb-3 scroll-thin">
        <div className="[&_[role=listitem]]:mb-1.5 [&_[role=listitem]]:border [&_[role=listitem]]:border-line [&_[role=listitem]]:bg-panel">
          <TaskTree tasks={group.tasks} allOpen={allOpen} sortBy={sortBy} showList={sel.kind !== 'list'} dropData={group.drop} onContextMenu={onRowMenu} scope={`${selectionKey(sel)}:k`} />
        </div>
      </div>
    </div>
  )
}

export function KanbanView({
  sel,
  groups,
  allOpen,
  defaults,
  sortBy,
  onRowMenu,
}: {
  sel: Selection
  groups: Group[]
  allOpen: Task[]
  defaults: Partial<Task>
  sortBy: SortBy
  onRowMenu: (e: MouseEvent, t: Task) => void
}) {
  const [adding, setAdding] = useState(false)
  const [rename, setRename] = useState<{ id: string; name: string } | null>(null)
  const cols = groups.filter((g) => g.tasks.length > 0 || (g.key.startsWith('sec:') && g.key !== 'sec:none') || g.key === 'all')
  return (
    <div className="flex flex-1 gap-3 overflow-x-auto px-4 pb-4 md:px-6 scroll-thin">
      {cols.map((g) => (
        <Column key={g.key} group={g} sel={sel} allOpen={allOpen} defaults={defaults} sortBy={sortBy} onRowMenu={onRowMenu} onRename={(id, name) => setRename({ id, name })} />
      ))}
      {sel.kind === 'list' && (
        <button
          onClick={() => setAdding(true)}
          className="flex h-11 w-[220px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-[13.5px] text-ink-3 hover:border-accent hover:text-accent"
        >
          <Plus size={16} /> Adicionar seção
        </button>
      )}
      {adding && sel.kind === 'list' && <PromptModal title="Nova seção" label="Nome da seção" onSave={(n) => addSection(sel.id, n)} onClose={() => setAdding(false)} />}
      {rename && <PromptModal title="Renomear seção" label="Nome" initial={rename.name} onSave={(n) => updateSection(rename.id, { name: n })} onClose={() => setRename(null)} />}
    </div>
  )
}
