import Dexie, { type EntityTable } from 'dexie'
import type {
  BlobRecord,
  Countdown,
  FocusRecord,
  Folder,
  Habit,
  HabitCheckin,
  SavedFilter,
  Section,
  SettingRow,
  Tag,
  Task,
  TaskList,
  Tombstone,
} from './types'

export class HugoDB extends Dexie {
  folders!: EntityTable<Folder, 'id'>
  lists!: EntityTable<TaskList, 'id'>
  sections!: EntityTable<Section, 'id'>
  tasks!: EntityTable<Task, 'id'>
  tags!: EntityTable<Tag, 'name'>
  filters!: EntityTable<SavedFilter, 'id'>
  habits!: EntityTable<Habit, 'id'>
  checkins!: EntityTable<HabitCheckin, 'id'>
  focus!: EntityTable<FocusRecord, 'id'>
  countdowns!: EntityTable<Countdown, 'id'>
  tombstones!: EntityTable<Tombstone, 'id'>
  blobs!: EntityTable<BlobRecord, 'key'>
  settings!: EntityTable<SettingRow, 'key'>

  constructor(name = 'hugo-tick') {
    super(name)
    this.version(1).stores({
      folders: 'id, sortOrder, updatedAt',
      lists: 'id, folderId, sortOrder, updatedAt, sourceId',
      sections: 'id, listId, updatedAt, sourceId',
      tasks: 'id, listId, parentId, status, deleted, date, completedAt, *tags, updatedAt, sourceId',
      tags: 'name, parent, updatedAt',
      filters: 'id, updatedAt',
      habits: 'id, updatedAt, sourceId',
      checkins: 'id, habitId, date, [habitId+date], updatedAt',
      focus: 'id, taskId, start, updatedAt, sourceId',
      countdowns: 'id, updatedAt, sourceId',
      tombstones: 'id, table, deletedAt',
      blobs: 'key',
      settings: 'key',
    })
  }
}

export const db = new HugoDB()

export const INBOX_ID = 'inbox'

export async function ensureSeed() {
  const inbox = await db.lists.get(INBOX_ID)
  if (!inbox) {
    const now = Date.now()
    await db.lists.put({
      id: INBOX_ID,
      name: 'Caixa de entrada',
      kind: 'task',
      sortOrder: -1,
      folderId: null,
      color: null,
      createdAt: now,
      updatedAt: now,
    })
  }
}
