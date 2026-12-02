import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'

export type SmartListKey =
  | 'all'
  | 'today'
  | 'tomorrow'
  | 'next7'
  | 'inbox'
  | 'summary'
  | 'completed'
  | 'wontdo'
  | 'trash'

export type ModuleKey =
  | 'tasks'
  | 'calendar'
  | 'matrix'
  | 'focus'
  | 'habits'
  | 'countdown'
  | 'search'
  | 'stats'
  | 'settings'

export type Visibility = 'show' | 'hide' | 'auto'

export interface MatrixQuadrant {
  name: string
  priorities: number[]
  date: 'any' | 'overdue' | 'today' | 'next7' | 'hasdate' | 'nodate'
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system'
  weekStart: 0 | 1
  timeFormat: '24h' | '12h'
  smartLists: Record<SmartListKey, Visibility>
  modules: Record<Exclude<ModuleKey, 'tasks' | 'settings'>, boolean>
  smartRecognition: boolean
  removeRecognizedText: boolean
  completionSound: boolean
  defaultListId: string
  defaultReminder: number | null
  defaultDateForNew: 'none' | 'today'
  showOverdueInToday: boolean
  pomo: {
    focus: number
    short: number
    long: number
    longEvery: number
    autoStartBreak: boolean
    autoStartFocus: boolean
    sound: boolean
  }
  matrix: MatrixQuadrant[]
  calendarShowCompleted: boolean
  calendarView: 'month' | 'week' | 'day' | 'multi' | 'agenda'
  habitsShowInToday: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  weekStart: 0,
  timeFormat: '24h',
  smartLists: {
    all: 'show',
    today: 'show',
    tomorrow: 'show',
    next7: 'show',
    inbox: 'show',
    summary: 'show',
    completed: 'show',
    wontdo: 'show',
    trash: 'show',
  },
  modules: {
    calendar: true,
    matrix: true,
    focus: true,
    habits: true,
    countdown: true,
    search: true,
    stats: true,
  },
  smartRecognition: true,
  removeRecognizedText: true,
  completionSound: true,
  defaultListId: 'inbox',
  defaultReminder: 0,
  defaultDateForNew: 'none',
  showOverdueInToday: true,
  pomo: {
    focus: 25,
    short: 5,
    long: 15,
    longEvery: 4,
    autoStartBreak: false,
    autoStartFocus: false,
    sound: true,
  },
  matrix: [
    { name: 'Urgente e importante', priorities: [5], date: 'any' },
    { name: 'Não urgente e importante', priorities: [3], date: 'any' },
    { name: 'Urgente e não importante', priorities: [1], date: 'any' },
    { name: 'Nem urgente nem importante', priorities: [0], date: 'any' },
  ],
  calendarShowCompleted: true,
  calendarView: 'month',
  habitsShowInToday: false,
}

function merge(stored: Partial<AppSettings> | undefined): AppSettings {
  if (!stored) return DEFAULT_SETTINGS
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    smartLists: { ...DEFAULT_SETTINGS.smartLists, ...stored.smartLists },
    modules: { ...DEFAULT_SETTINGS.modules, ...stored.modules },
    pomo: { ...DEFAULT_SETTINGS.pomo, ...stored.pomo },
    matrix: stored.matrix?.length === 4 ? stored.matrix : DEFAULT_SETTINGS.matrix,
  }
}

export async function getSettings(): Promise<AppSettings> {
  const row = await db.settings.get('app')
  return merge(row?.value as Partial<AppSettings> | undefined)
}

export function useSettings(): AppSettings {
  const row = useLiveQuery(() => db.settings.get('app'), [])
  return merge(row?.value as Partial<AppSettings> | undefined)
}

export async function updateSettings(patch: Partial<AppSettings>) {
  const current = await getSettings()
  await db.settings.put({ key: 'app', value: { ...current, ...patch } })
}
