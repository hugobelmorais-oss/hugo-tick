import { db, INBOX_ID } from './db'
import {
  STATUS_DONE,
  STATUS_OPEN,
  STATUS_WONTDO,
  type Countdown,
  type FilterRules,
  type Folder,
  type Habit,
  type HabitCheckin,
  type ID,
  type SavedFilter,
  type Section,
  type Tag,
  type Task,
  type TaskList,
} from './types'
import { uid } from '../lib/id'
import { addDays, diffDays, todayStr } from '../lib/dates'
import { nextOccurrence } from '../lib/recurrence'

const now = () => Date.now()

async function tomb(table: string, id: string) {
  await db.tombstones.put({ id: `${table}:${id}`, table, deletedAt: now() })
}

/* ---------------- tasks ---------------- */

export function makeTask(p: Partial<Task> & { listId?: ID }): Task {
  const t = now()
  return {
    id: uid(),
    listId: p.listId ?? INBOX_ID,
    sectionId: null,
    parentId: null,
    kind: 'task',
    title: '',
    content: '',
    items: [],
    status: STATUS_OPEN,
    completedAt: null,
    priority: 0,
    date: null,
    time: null,
    endDate: null,
    endTime: null,
    reminders: [],
    repeat: null,
    repeatFrom: 'due',
    tags: [],
    pinned: null,
    sortOrder: 0,
    deleted: 0,
    attachments: [],
    comments: [],
    createdAt: t,
    updatedAt: t,
    ...p,
  }
}

async function topSortOrder(listId: ID): Promise<number> {
  const first = await db.tasks.where('listId').equals(listId).sortBy('sortOrder')
  return first.length ? first[0].sortOrder - 1024 : 0
}

export async function addTask(p: Partial<Task> & { listId?: ID }): Promise<Task> {
  const task = makeTask(p)
  if (p.sortOrder === undefined) task.sortOrder = await topSortOrder(task.listId)
  if (task.repeat && !task.repeatBase) task.repeatBase = task.date ?? null
  for (const name of task.tags) await ensureTag(name)
  await db.tasks.add(task)
  return task
}

export async function updateTask(id: ID, patch: Partial<Task>) {
  if (patch.tags) for (const name of patch.tags) await ensureTag(name)
  if (patch.repeat !== undefined) {
    const cur = await db.tasks.get(id)
    if (patch.repeat && !cur?.repeat) patch.repeatBase = patch.date ?? cur?.date ?? null
    if (!patch.repeat) patch.repeatBase = null
  }
  await db.tasks.update(id, { ...patch, updatedAt: now() })
}

async function subtasksOf(id: ID): Promise<Task[]> {
  return db.tasks.where('parentId').equals(id).toArray()
}

/** Completes a task. Recurring tasks log a completed copy and move to the next date. */
export async function completeTask(task: Task): Promise<{ next?: string; cloneId?: ID }> {
  const t = now()
  if (task.repeat && task.date) {
    const today = todayStr()
    const fromCompletion = task.repeatFrom === 'completion'
    const base = fromCompletion ? today : task.repeatBase ?? task.date
    const after = fromCompletion ? today : task.date
    const next = nextOccurrence(task.repeat, base, after)
    if (next) {
      const shift = diffDays(next, task.date)
      const cloneId = uid()
      await db.transaction('rw', db.tasks, async () => {
        await db.tasks.add({
          ...task,
          id: cloneId,
          status: STATUS_DONE,
          completedAt: t,
          repeat: null,
          repeatBase: null,
          repeatOriginId: task.id,
          createdAt: t,
          updatedAt: t,
        })
        await db.tasks.update(task.id, {
          date: next,
          endDate: task.endDate ? addDays(task.endDate, shift) : null,
          items: task.items.map((i) => ({ ...i, done: false, completedAt: undefined })),
          updatedAt: t,
        })
      })
      return { next, cloneId }
    }
  }
  await db.transaction('rw', db.tasks, async () => {
    await db.tasks.update(task.id, { status: STATUS_DONE, completedAt: t, updatedAt: t })
    const subs = await subtasksOf(task.id)
    for (const s of subs) {
      if (s.status === STATUS_OPEN) await db.tasks.update(s.id, { status: STATUS_DONE, completedAt: t, updatedAt: t })
    }
  })
  return {}
}

export async function reopenTask(id: ID) {
  await db.tasks.update(id, { status: STATUS_OPEN, completedAt: null, updatedAt: now() })
}

export async function wontDoTask(id: ID) {
  await db.tasks.update(id, { status: STATUS_WONTDO, completedAt: now(), updatedAt: now() })
}

export async function trashTask(id: ID) {
  const t = now()
  await db.transaction('rw', db.tasks, async () => {
    await db.tasks.update(id, { deleted: 1, deletedAt: t, updatedAt: t })
    for (const s of await subtasksOf(id)) await db.tasks.update(s.id, { deleted: 1, deletedAt: t, updatedAt: t })
  })
}

export async function restoreTask(id: ID) {
  const task = await db.tasks.get(id)
  if (!task) return
  const listExists = await db.lists.get(task.listId)
  await db.tasks.update(id, {
    deleted: 0,
    deletedAt: null,
    listId: listExists ? task.listId : INBOX_ID,
    updatedAt: now(),
  })
}

export async function deleteTaskForever(id: ID) {
  const task = await db.tasks.get(id)
  for (const a of task?.attachments ?? []) if (a.blobKey) await db.blobs.delete(a.blobKey)
  await db.tasks.delete(id)
  await tomb('tasks', id)
}

export async function emptyTrash() {
  const trashed = await db.tasks.where('deleted').equals(1).toArray()
  for (const t of trashed) await deleteTaskForever(t.id)
}

export async function duplicateTask(id: ID): Promise<Task | undefined> {
  const task = await db.tasks.get(id)
  if (!task) return
  const t = now()
  const copy: Task = {
    ...task,
    id: uid(),
    title: task.title,
    status: STATUS_OPEN,
    completedAt: null,
    pinned: null,
    sortOrder: task.sortOrder + 0.5,
    items: task.items.map((i) => ({ ...i, id: uid() })),
    comments: [],
    createdAt: t,
    updatedAt: t,
    sourceId: undefined,
  }
  await db.tasks.add(copy)
  for (const s of await subtasksOf(id)) {
    await db.tasks.add({ ...s, id: uid(), parentId: copy.id, createdAt: t, updatedAt: t, sourceId: undefined })
  }
  return copy
}

export async function moveTaskToList(id: ID, listId: ID, sectionId: ID | null = null) {
  const sortOrder = await topSortOrder(listId)
  await db.transaction('rw', db.tasks, async () => {
    await db.tasks.update(id, { listId, sectionId, sortOrder, parentId: null, updatedAt: now() })
    for (const s of await subtasksOf(id)) await db.tasks.update(s.id, { listId, updatedAt: now() })
  })
}

export async function togglePin(task: Task) {
  await updateTask(task.id, { pinned: task.pinned ? null : now() })
}

/* ---------------- lists / folders / sections ---------------- */

export async function addList(p: Partial<TaskList> & { name: string }): Promise<TaskList> {
  const all = await db.lists.toArray()
  const t = now()
  const list: TaskList = {
    id: uid(),
    kind: 'task',
    color: null,
    folderId: null,
    sortOrder: Math.max(0, ...all.map((l) => l.sortOrder)) + 1024,
    viewMode: 'list',
    createdAt: t,
    updatedAt: t,
    ...p,
  }
  await db.lists.add(list)
  return list
}

export async function updateList(id: ID, patch: Partial<TaskList>) {
  await db.lists.update(id, { ...patch, updatedAt: now() })
}

export async function deleteList(id: ID) {
  if (id === INBOX_ID) return
  const t = now()
  await db.transaction('rw', db.lists, db.tasks, db.sections, db.tombstones, async () => {
    await db.tasks.where('listId').equals(id).modify({ deleted: 1, deletedAt: t, updatedAt: t })
    const secs = await db.sections.where('listId').equals(id).toArray()
    for (const s of secs) {
      await db.sections.delete(s.id)
      await tomb('sections', s.id)
    }
    await db.lists.delete(id)
    await tomb('lists', id)
  })
}

export async function addFolder(name: string): Promise<Folder> {
  const all = await db.folders.toArray()
  const t = now()
  const f: Folder = {
    id: uid(),
    name,
    sortOrder: Math.max(0, ...all.map((x) => x.sortOrder)) + 1024,
    createdAt: t,
    updatedAt: t,
  }
  await db.folders.add(f)
  return f
}

export async function updateFolder(id: ID, patch: Partial<Folder>) {
  await db.folders.update(id, { ...patch, updatedAt: now() })
}

export async function deleteFolder(id: ID) {
  await db.transaction('rw', db.folders, db.lists, db.tombstones, async () => {
    await db.lists.where('folderId').equals(id).modify({ folderId: null, updatedAt: now() })
    await db.folders.delete(id)
    await tomb('folders', id)
  })
}

export async function addSection(listId: ID, name: string): Promise<Section> {
  const secs = await db.sections.where('listId').equals(listId).toArray()
  const t = now()
  const s: Section = {
    id: uid(),
    listId,
    name,
    sortOrder: Math.max(0, ...secs.map((x) => x.sortOrder)) + 1024,
    createdAt: t,
    updatedAt: t,
  }
  await db.sections.add(s)
  return s
}

export async function updateSection(id: ID, patch: Partial<Section>) {
  await db.sections.update(id, { ...patch, updatedAt: now() })
}

export async function deleteSection(id: ID) {
  const sec = await db.sections.get(id)
  if (!sec) return
  await db.transaction('rw', db.sections, db.tasks, db.tombstones, async () => {
    await db.tasks
      .where('listId')
      .equals(sec.listId)
      .filter((t) => t.sectionId === id)
      .modify({ sectionId: null, updatedAt: now() })
    await db.sections.delete(id)
    await tomb('sections', id)
  })
}

/* ---------------- tags ---------------- */

export async function ensureTag(name: string) {
  const n = name.trim().toLowerCase()
  if (!n) return
  const existing = await db.tags.get(n)
  if (existing) return
  const all = await db.tags.toArray()
  const t = now()
  await db.tags.put({
    name: n,
    color: null,
    parent: null,
    sortOrder: Math.max(0, ...all.map((x) => x.sortOrder)) + 1024,
    createdAt: t,
    updatedAt: t,
  })
}

export async function updateTag(name: string, patch: Partial<Tag>) {
  await db.tags.update(name, { ...patch, updatedAt: now() })
}

/** Renames a tag; if the target exists the two are merged. */
export async function renameTag(from: string, to: string) {
  const target = to.trim().toLowerCase()
  if (!target || target === from) return
  await db.transaction('rw', db.tags, db.tasks, db.tombstones, async () => {
    const src = await db.tags.get(from)
    const dst = await db.tags.get(target)
    if (!dst && src) await db.tags.put({ ...src, name: target, updatedAt: now() })
    await db.tags.where('parent').equals(from).modify({ parent: target })
    await db.tasks
      .where('tags')
      .equals(from)
      .modify((t) => {
        t.tags = Array.from(new Set(t.tags.map((x) => (x === from ? target : x))))
        t.updatedAt = now()
      })
    await db.tags.delete(from)
    await tomb('tags', from)
  })
}

export async function deleteTag(name: string) {
  await db.transaction('rw', db.tags, db.tasks, db.tombstones, async () => {
    await db.tasks
      .where('tags')
      .equals(name)
      .modify((t) => {
        t.tags = t.tags.filter((x) => x !== name)
        t.updatedAt = now()
      })
    await db.tags.where('parent').equals(name).modify({ parent: null })
    await db.tags.delete(name)
    await tomb('tags', name)
  })
}

/* ---------------- filters ---------------- */

export async function addFilter(name: string, rules: FilterRules): Promise<SavedFilter> {
  const all = await db.filters.toArray()
  const t = now()
  const f: SavedFilter = {
    id: uid(),
    name,
    rules,
    sortOrder: Math.max(0, ...all.map((x) => x.sortOrder)) + 1024,
    createdAt: t,
    updatedAt: t,
  }
  await db.filters.add(f)
  return f
}

export async function updateFilter(id: ID, patch: Partial<SavedFilter>) {
  await db.filters.update(id, { ...patch, updatedAt: now() })
}

export async function deleteFilter(id: ID) {
  await db.filters.delete(id)
  await tomb('filters', id)
}

/* ---------------- habits ---------------- */

export async function saveHabit(h: Partial<Habit> & { name: string }): Promise<Habit> {
  const t = now()
  if (h.id) {
    await db.habits.update(h.id, { ...h, updatedAt: t })
    return (await db.habits.get(h.id))!
  }
  const all = await db.habits.toArray()
  const habit: Habit = {
    id: uid(),
    icon: '✅',
    color: '#127C77',
    frequency: { type: 'daily' },
    goalType: 'once',
    goal: 1,
    step: 1,
    unit: 'vez',
    section: 'other',
    reminders: [],
    startDate: todayStr(),
    targetDays: null,
    archived: 0,
    sortOrder: Math.max(0, ...all.map((x) => x.sortOrder)) + 1024,
    createdAt: t,
    updatedAt: t,
    ...h,
  }
  await db.habits.add(habit)
  return habit
}

export async function deleteHabit(id: ID) {
  await db.transaction('rw', db.habits, db.checkins, db.tombstones, async () => {
    const cks = await db.checkins.where('habitId').equals(id).toArray()
    for (const c of cks) {
      await db.checkins.delete(c.id)
      await tomb('checkins', c.id)
    }
    await db.habits.delete(id)
    await tomb('habits', id)
  })
}

export async function setCheckin(habit: Habit, date: string, value: number) {
  const existing = await db.checkins.where('[habitId+date]').equals([habit.id, date]).first()
  const t = now()
  if (value <= 0) {
    if (existing) {
      await db.checkins.delete(existing.id)
      await tomb('checkins', existing.id)
    }
    return
  }
  const status: HabitCheckin['status'] = value >= habit.goal ? 'done' : 'partial'
  if (existing) await db.checkins.update(existing.id, { value, status, updatedAt: t })
  else
    await db.checkins.add({ id: uid(), habitId: habit.id, date, value, status, createdAt: t, updatedAt: t })
}

/* ---------------- focus ---------------- */

export async function addFocusRecord(r: { taskId?: ID | null; type: 'pomo' | 'stopwatch'; start: number; end: number; duration: number; note?: string }) {
  const t = now()
  await db.focus.add({ id: uid(), ...r, createdAt: t, updatedAt: t })
}

export async function deleteFocusRecord(id: ID) {
  await db.focus.delete(id)
  await tomb('focus', id)
}

/* ---------------- countdowns ---------------- */

export async function saveCountdown(c: Partial<Countdown> & { name: string; date: string }): Promise<void> {
  const t = now()
  if (c.id) {
    await db.countdowns.update(c.id, { ...c, updatedAt: t })
    return
  }
  const all = await db.countdowns.toArray()
  await db.countdowns.add({
    id: uid(),
    kind: 'countdown',
    repeat: null,
    color: '#127C77',
    icon: '📅',
    archived: 0,
    sortOrder: Math.max(0, ...all.map((x) => x.sortOrder)) + 1024,
    createdAt: t,
    updatedAt: t,
    ...c,
  })
}

export async function deleteCountdown(id: ID) {
  await db.countdowns.delete(id)
  await tomb('countdowns', id)
}

export { STATUS_DONE, STATUS_OPEN, STATUS_WONTDO }
