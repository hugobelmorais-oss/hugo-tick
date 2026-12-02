import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import type { Task, ViewPrefs } from '../db/types'
import { fromDateStr, todayStr } from '../lib/dates'
import { defaultPrefs, matchSelection, type Ctx } from '../lib/views'
import { selectionKey, type Selection } from '../store/ui'

export function useToday(): string {
  const [today, setToday] = useState(todayStr())
  useEffect(() => {
    const id = setInterval(() => {
      const t = todayStr()
      setToday((prev) => (prev === t ? prev : t))
    }, 30_000)
    return () => clearInterval(id)
  }, [])
  return today
}

export function useLists() {
  return useLiveQuery(() => db.lists.orderBy('sortOrder').toArray(), []) ?? []
}
export function useFolders() {
  return useLiveQuery(() => db.folders.orderBy('sortOrder').toArray(), []) ?? []
}
export function useTags() {
  return useLiveQuery(async () => (await db.tags.toArray()).sort((a, b) => a.sortOrder - b.sortOrder), []) ?? []
}
export function useFilters() {
  return useLiveQuery(async () => (await db.filters.toArray()).sort((a, b) => a.sortOrder - b.sortOrder), []) ?? []
}
export function useSections() {
  return useLiveQuery(() => db.sections.toArray(), []) ?? []
}

/** All open, non-deleted tasks (the working set for most views). */
export function useOpenTasks(): Task[] | undefined {
  return useLiveQuery(() => db.tasks.where('status').equals(0).filter((t) => !t.deleted).toArray(), [])
}

export function useTask(id: string | null | undefined) {
  return useLiveQuery(() => (id ? db.tasks.get(id) : undefined), [id])
}

export function useCtx(): Ctx {
  const today = useToday()
  const lists = useLists()
  const tags = useTags()
  const filters = useFilters()
  const sections = useSections()
  const settings = useSettings()
  return { today, lists, tags, filters, sections, settings }
}

export function useViewPrefs(sel: Selection) {
  const row = useLiveQuery(() => db.settings.get('views'), [])
  const list = useLiveQuery(() => (sel.kind === 'list' ? db.lists.get(sel.id) : undefined), [sel.kind, sel.id])
  const all = (row?.value ?? {}) as Record<string, ViewPrefs>
  const key = selectionKey(sel)
  const base = defaultPrefs(sel)
  if (list?.viewMode) base.viewMode = list.viewMode
  const prefs = { ...base, ...all[key] }
  const setPrefs = async (patch: ViewPrefs) => {
    const cur = ((await db.settings.get('views'))?.value ?? {}) as Record<string, ViewPrefs>
    await db.settings.put({ key: 'views', value: { ...cur, [key]: { ...cur[key], ...patch } } })
    if (patch.viewMode && sel.kind === 'list') await db.lists.update(sel.id, { viewMode: patch.viewMode })
  }
  return [prefs, setPrefs] as const
}

/** Completed / won't-do tasks shown under "Concluídas" at the bottom of a view. */
export function useClosedTasksForView(sel: Selection, ctx: Ctx, enabled: boolean, limit = 100): Task[] {
  const startToday = fromDateStr(ctx.today).getTime()
  return (
    useLiveQuery(async () => {
      if (!enabled) return []
      if (sel.kind === 'list') {
        const arr = await db.tasks
          .where('listId')
          .equals(sel.id)
          .filter((t) => t.status !== 0 && !t.deleted)
          .toArray()
        return arr.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)).slice(0, limit)
      }
      if (sel.kind === 'smart' && sel.id === 'today') {
        return db.tasks
          .where('completedAt')
          .aboveOrEqual(startToday)
          .filter((t) => t.status === 2 && !t.deleted && t.kind !== 'note')
          .reverse()
          .sortBy('completedAt')
      }
      const out: Task[] = []
      await db.tasks
        .orderBy('completedAt')
        .reverse()
        .until(() => out.length >= limit)
        .each((t) => {
          if (t.status !== 0 && !t.deleted && matchSelection(t, sel, ctx)) out.push(t)
        })
      return out
    }, [enabled, selectionKey(sel), ctx.today, ctx.lists, ctx.tags, ctx.filters, limit]) ?? []
  )
}
