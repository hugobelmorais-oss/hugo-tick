import { useDraggable, useDroppable } from '@dnd-kit/core'
import { AlignLeft, Bell, ChevronDown, ChevronRight, ListChecks, Paperclip, Pin, Repeat } from 'lucide-react'
import type { MouseEvent } from 'react'
import { useSettings } from '../db/settings'
import type { Tag, Task, TaskList } from '../db/types'
import { formatTaskWhen, isOverdue } from '../lib/dates'
import { toggleDone } from '../lib/actions'
import { useUI } from '../store/ui'
import { TaskCheckbox } from './ui'

export function TaskRow({
  task,
  depth = 0,
  list,
  showList,
  tags,
  childCount = 0,
  collapsed,
  onToggleCollapse,
  onContextMenu,
  draggable = true,
  dropData,
}: {
  task: Task
  depth?: number
  list?: TaskList
  showList?: boolean
  tags: Tag[]
  childCount?: number
  collapsed?: boolean
  onToggleCollapse?: () => void
  onContextMenu?: (e: MouseEvent, t: Task) => void
  draggable?: boolean
  dropData?: Partial<Task>
}) {
  const settings = useSettings()
  const selected = useUI((s) => s.selectedTaskId === task.id)
  const openTask = useUI((s) => s.openTask)
  const drag = useDraggable({ id: `task:${task.id}`, data: { task }, disabled: !draggable })
  const drop = useDroppable({ id: `task:${task.id}`, data: { task, drop: dropData } })
  const isNote = task.kind === 'note'
  const done = task.status !== 0
  const overdue = !done && !isNote && isOverdue(task)
  const when = formatTaskWhen(task, settings.timeFormat)
  const doneItems = task.items.filter((i) => i.done).length
  const snippet = isNote ? task.content.replace(/[#*>`[\]!()-]/g, '').slice(0, 140) : ''
  const tagColor = (n: string) => tags.find((t) => t.name === n)?.color ?? undefined

  return (
    <div
      ref={(el) => {
        drag.setNodeRef(el)
        drop.setNodeRef(el)
      }}
      {...drag.attributes}
      {...drag.listeners}
      role="listitem"
      tabIndex={0}
      onClick={() => openTask(task.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') openTask(task.id)
      }}
      onContextMenu={(e) => onContextMenu?.(e, task)}
      style={{ paddingLeft: 8 + depth * 24, opacity: drag.isDragging ? 0.35 : undefined }}
      className={`group relative flex min-h-10 cursor-default items-start gap-2.5 rounded-lg py-2 pr-2 outline-none ${
        selected ? 'bg-active' : 'hover:bg-hover'
      } ${drop.isOver && !drag.isDragging ? 'shadow-[inset_0_2px_0_var(--accent)]' : ''}`}
    >
      {childCount > 0 ? (
        <button
          aria-label={collapsed ? 'Mostrar subtarefas' : 'Ocultar subtarefas'}
          onClick={(e) => {
            e.stopPropagation()
            onToggleCollapse?.()
          }}
          className="absolute top-2.5 text-ink-3 hover:text-ink"
          style={{ left: depth * 24 - 10 + 8 }}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
        </button>
      ) : null}
      {isNote ? (
        <AlignLeft size={16} className="mt-0.5 shrink-0 text-ink-3" />
      ) : (
        <span className="mt-0.5">
          <TaskCheckbox priority={task.priority} status={task.status} onToggle={() => toggleDone(task)} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <span className={`min-w-0 flex-1 break-words ${done ? 'text-ink-3 line-through decoration-ink-3/60' : ''}`}>
            {task.title || <span className="text-ink-3">Sem título</span>}
          </span>
        </div>
        {isNote && snippet && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-ink-3">{snippet}</p>}
        {(task.tags.length > 0 || (showList && list)) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {task.tags.map((n) => (
              <span
                key={n}
                className="rounded-full px-1.5 py-px text-[11.5px]"
                style={{
                  background: `color-mix(in srgb, ${tagColor(n) ?? 'var(--ink-3)'} 16%, transparent)`,
                  color: 'var(--ink-2)',
                }}
              >
                {n}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5 pt-px text-[12px] text-ink-3">
        {task.pinned ? <Pin size={13} className="text-accent" /> : null}
        {task.items.length > 0 && (
          <span className="flex items-center gap-0.5">
            <ListChecks size={13} /> {doneItems}/{task.items.length}
          </span>
        )}
        {childCount > 0 && <span>{childCount}</span>}
        {task.attachments.length > 0 && <Paperclip size={13} />}
        {!isNote && task.content && <AlignLeft size={13} />}
        {task.reminders.length > 0 && task.date && <Bell size={13} />}
        {task.repeat && <Repeat size={13} />}
        {showList && list && (
          <span className="max-w-28 truncate text-ink-3">{list.id === 'inbox' ? 'Caixa de entrada' : list.name}</span>
        )}
        {when && <span className={overdue ? 'font-semibold text-overdue' : done ? '' : 'text-accent'}>{when}</span>}
      </div>
    </div>
  )
}
