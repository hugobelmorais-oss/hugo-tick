import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { useState } from 'react'
import { db } from '../db/db'
import { moveTaskToList, updateTask } from '../db/ops'
import type { Task } from '../db/types'
import { trashWithUndo } from '../lib/actions'
import { addDays, todayStr } from '../lib/dates'
import { useUI } from '../store/ui'
import { Sidebar } from '../components/Sidebar'
import { SummaryView } from './SummaryView'
import { TaskListView } from '../components/TaskListView'

async function reorder(active: Task, target: Task, after: boolean) {
  const siblings = (await db.tasks.where('listId').equals(target.listId).filter((t) => !t.deleted && t.status === 0 && (t.parentId ?? null) === (target.parentId ?? null)).toArray())
    .filter((t) => t.id !== active.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const idx = siblings.findIndex((t) => t.id === target.id)
  siblings.splice(idx + (after ? 1 : 0), 0, active)
  await db.transaction('rw', db.tasks, async () => {
    for (const [i, t] of siblings.entries()) {
      const patch: Partial<Task> = { sortOrder: i * 1024, updatedAt: Date.now() }
      if (t.id === active.id) {
        patch.listId = target.listId
        patch.parentId = target.parentId ?? null
      }
      await db.tasks.update(t.id, patch)
    }
  })
}

export async function handleTaskDrop(e: DragEndEvent) {
  const active = e.active.data.current?.task as Task | undefined
  const over = e.over
  if (!active || !over) return
  const id = String(over.id)
  const today = todayStr()
  if (id.startsWith('list:')) return moveTaskToList(active.id, id.slice(5))
  if (id === 'smart:today') return updateTask(active.id, { date: today })
  if (id === 'smart:tomorrow') return updateTask(active.id, { date: addDays(today, 1) })
  if (id === 'smart:inbox') return moveTaskToList(active.id, 'inbox')
  if (id === 'smart:trash') return trashWithUndo(active)
  if (id.startsWith('tag:')) {
    const tag = id.slice(4)
    if (!active.tags.includes(tag)) return updateTask(active.id, { tags: [...active.tags, tag] })
    return
  }
  const drop = (over.data.current?.drop ?? {}) as Partial<Task>
  if (id.startsWith('group:')) {
    if (Object.keys(drop).length) await updateTask(active.id, drop)
    return
  }
  if (id.startsWith('task:')) {
    const target = over.data.current?.task as Task
    if (!target || target.id === active.id) return
    if (Object.keys(drop).length) await updateTask(active.id, drop)
    const merged = { ...active, ...drop }
    if (merged.listId !== target.listId) return
    const activeRect = e.active.rect.current.translated
    const after = !!activeRect && activeRect.top > over.rect.top
    await reorder(merged, target, after)
  }
}

export function TaskDndProvider({ children }: { children: React.ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }),
  )
  const [dragging, setDragging] = useState<Task | null>(null)
  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e: DragStartEvent) => setDragging((e.active.data.current?.task as Task) ?? null)}
      onDragCancel={() => setDragging(null)}
      onDragEnd={(e) => {
        setDragging(null)
        handleTaskDrop(e)
      }}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="max-w-80 truncate rounded-lg border border-accent bg-panel px-3 py-2 text-[14px] shadow-pop">{dragging.title}</div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

export function TasksModule() {
  const sel = useUI((s) => s.selection)
  const drawer = useUI((s) => s.drawerOpen)
  const setDrawer = useUI((s) => s.setDrawer)
  const isSummary = sel.kind === 'smart' && sel.id === 'summary'
  return (
    <TaskDndProvider>
      <div className="hidden md:flex">
        <Sidebar />
      </div>
      {drawer && (
        <div className="fixed inset-0 z-40 flex md:hidden" onClick={() => setDrawer(false)}>
          <div onClick={(e) => e.stopPropagation()} className="h-full shadow-pop">
            <Sidebar />
          </div>
          <div className="flex-1 bg-black/30" />
        </div>
      )}
      {isSummary ? <SummaryView /> : <TaskListView />}
    </TaskDndProvider>
  )
}
