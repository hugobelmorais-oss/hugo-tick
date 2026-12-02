export type ID = string

export interface Meta {
  createdAt: number
  updatedAt: number
}

export interface Folder extends Meta {
  id: ID
  name: string
  sortOrder: number
  collapsed?: boolean
}

export type ListKind = 'task' | 'note'
export type ViewMode = 'list' | 'kanban' | 'timeline'
export type SortBy = 'custom' | 'date' | 'title' | 'priority' | 'created'
export type GroupBy = 'none' | 'section' | 'date' | 'priority' | 'list' | 'tag'

export interface ViewPrefs {
  viewMode?: ViewMode
  sortBy?: SortBy
  groupBy?: GroupBy
  showCompleted?: boolean
  showDetails?: boolean
}

export interface TaskList extends Meta, ViewPrefs {
  id: ID
  name: string
  color?: string | null
  folderId?: ID | null
  kind: ListKind
  sortOrder: number
  archived?: boolean
  sourceId?: string
}

export interface Section extends Meta {
  id: ID
  listId: ID
  name: string
  sortOrder: number
  collapsed?: boolean
  sourceId?: string
}

export interface ChecklistItem {
  id: ID
  title: string
  done: boolean
  sortOrder: number
  completedAt?: number
}

export interface Attachment {
  id: ID
  name: string
  size?: number
  mime?: string
  blobKey?: string
  /** remote copy, e.g. Google Drive webViewLink */
  url?: string
  createdAt: number
}

export interface Comment {
  id: ID
  text: string
  createdAt: number
}

export const STATUS_OPEN = 0
export const STATUS_DONE = 2
export const STATUS_WONTDO = -1
export type TaskStatus = typeof STATUS_OPEN | typeof STATUS_DONE | typeof STATUS_WONTDO

export type Priority = 0 | 1 | 3 | 5

export interface Task extends Meta {
  id: ID
  listId: ID
  sectionId?: ID | null
  parentId?: ID | null
  kind: 'task' | 'checklist' | 'note'
  title: string
  content: string
  items: ChecklistItem[]
  status: TaskStatus
  completedAt?: number | null
  priority: Priority
  /** local date YYYY-MM-DD */
  date?: string | null
  /** local time HH:mm, null = all day */
  time?: string | null
  endDate?: string | null
  endTime?: string | null
  /** minutes relative to the start (timed) or to 00:00 of the date (all day) */
  reminders: number[]
  /** RRULE string without DTSTART, e.g. "RRULE:FREQ=WEEKLY;BYDAY=MO" */
  repeat?: string | null
  repeatFrom?: 'due' | 'completion'
  /** first date of the series, so COUNT/UNTIL keep working as the task moves */
  repeatBase?: string | null
  repeatOriginId?: ID | null
  tags: string[]
  pinned?: number | null
  sortOrder: number
  deleted: 0 | 1
  deletedAt?: number | null
  attachments: Attachment[]
  comments: Comment[]
  /** links to Google Docs/Drive or any URL */
  links?: { url: string; title: string }[]
  googleEventId?: string | null
  googleCalendarId?: string | null
  sourceId?: string
}

export interface Tag extends Meta {
  name: string
  color?: string | null
  parent?: string | null
  sortOrder: number
}

export type DateRule =
  | 'any'
  | 'overdue'
  | 'today'
  | 'tomorrow'
  | 'thisweek'
  | 'next7'
  | 'thismonth'
  | 'nodate'
  | 'hasdate'

export interface FilterRules {
  lists?: ID[]
  tags?: string[]
  priorities?: Priority[]
  date?: DateRule
  keyword?: string
  kind?: 'all' | 'task' | 'note'
}

export interface SavedFilter extends Meta, ViewPrefs {
  id: ID
  name: string
  color?: string | null
  rules: FilterRules
  sortOrder: number
}

export interface HabitFrequency {
  type: 'daily' | 'weekdays' | 'perWeek' | 'interval'
  days?: number[]
  perWeek?: number
  interval?: number
}

export interface Habit extends Meta {
  id: ID
  name: string
  icon: string
  color: string
  quote?: string
  frequency: HabitFrequency
  goalType: 'once' | 'amount'
  goal: number
  step: number
  unit: string
  section: 'morning' | 'afternoon' | 'night' | 'other'
  reminders: string[]
  startDate: string
  targetDays?: number | null
  archived: 0 | 1
  sortOrder: number
  sourceId?: string
}

export interface HabitCheckin extends Meta {
  id: ID
  habitId: ID
  date: string
  value: number
  status: 'done' | 'partial' | 'missed'
  note?: string
}

export interface FocusRecord extends Meta {
  id: ID
  taskId?: ID | null
  habitId?: ID | null
  type: 'pomo' | 'stopwatch'
  start: number
  end: number
  /** seconds, excluding pauses */
  duration: number
  note?: string
  sourceId?: string
}

export interface Countdown extends Meta {
  id: ID
  name: string
  date: string
  kind: 'countdown' | 'anniversary' | 'birthday' | 'holiday'
  repeat?: string | null
  color: string
  icon: string
  note?: string
  archived: 0 | 1
  sortOrder: number
  sourceId?: string
}

export interface Tombstone {
  id: string
  table: string
  deletedAt: number
}

export interface BlobRecord {
  key: string
  blob: Blob
}

export interface SettingRow {
  key: string
  value: unknown
}
