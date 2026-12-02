import type { AppSettings, SmartListKey } from '../db/settings'
import type { FilterRules, GroupBy, SavedFilter, Section, SortBy, Tag, Task, TaskList, ViewPrefs } from '../db/types'
import type { Selection } from '../store/ui'
import { addDays, endOfMonth, formatDayLabel, isOverdue, startOfWeek, todayStr } from './dates'
import { normalize } from './parse'

export const SMART_LISTS: { id: SmartListKey; name: string }[] = [
  { id: 'all', name: 'Todas' },
  { id: 'today', name: 'Hoje' },
  { id: 'tomorrow', name: 'Amanhã' },
  { id: 'next7', name: 'Próximos 7 dias' },
  { id: 'inbox', name: 'Caixa de entrada' },
  { id: 'summary', name: 'Resumo' },
]
export const SMART_BOTTOM: { id: SmartListKey; name: string }[] = [
  { id: 'completed', name: 'Concluídas' },
  { id: 'wontdo', name: 'Não farei' },
  { id: 'trash', name: 'Lixeira' },
]

export const PRIORITY_LABEL: Record<number, string> = { 5: 'Alta', 3: 'Média', 1: 'Baixa', 0: 'Nenhuma' }
export const PRIORITY_COLOR: Record<number, string> = {
  5: 'var(--p-high)',
  3: 'var(--p-med)',
  1: 'var(--p-low)',
  0: 'var(--p-none)',
}

export interface Ctx {
  today: string
  lists: TaskList[]
  tags: Tag[]
  filters: SavedFilter[]
  sections: Section[]
  settings: AppSettings
}

function coversDay(t: Task, day: string): boolean {
  if (!t.date) return false
  const end = t.endDate ?? t.date
  return t.date <= day && end >= day
}

function dueOnOrBefore(t: Task, day: string): boolean {
  return !!t.date && t.date <= day
}

function tagWithChildren(name: string, tags: Tag[]): Set<string> {
  const out = new Set([name])
  let grew = true
  while (grew) {
    grew = false
    for (const t of tags) if (t.parent && out.has(t.parent) && !out.has(t.name)) {
      out.add(t.name)
      grew = true
    }
  }
  return out
}

export function matchRules(t: Task, rules: FilterRules, ctx: Ctx): boolean {
  if (rules.lists?.length && !rules.lists.includes(t.listId)) return false
  if (rules.tags?.length) {
    const want = new Set(rules.tags.flatMap((n) => [...tagWithChildren(n, ctx.tags)]))
    if (!t.tags.some((x) => want.has(x))) return false
  }
  if (rules.priorities?.length && !rules.priorities.includes(t.priority)) return false
  if (rules.kind === 'task' && t.kind === 'note') return false
  if (rules.kind === 'note' && t.kind !== 'note') return false
  if (rules.keyword) {
    const k = normalize(rules.keyword)
    if (!normalize(`${t.title} ${t.content}`).includes(k)) return false
  }
  const today = ctx.today
  switch (rules.date ?? 'any') {
    case 'overdue': return isOverdue(t)
    case 'today': return coversDay(t, today)
    case 'tomorrow': return coversDay(t, addDays(today, 1))
    case 'thisweek': {
      const s = startOfWeek(today, ctx.settings.weekStart)
      return !!t.date && t.date >= s && t.date <= addDays(s, 6)
    }
    case 'next7': return !!t.date && t.date >= today && t.date <= addDays(today, 6)
    case 'thismonth': return !!t.date && t.date.slice(0, 7) === today.slice(0, 7) && t.date <= endOfMonth(today)
    case 'nodate': return !t.date
    case 'hasdate': return !!t.date
  }
  return true
}

/** Whether an open (or completed, for "show completed") task belongs to a view. */
export function matchSelection(t: Task, sel: Selection, ctx: Ctx): boolean {
  const isNote = t.kind === 'note'
  const list = ctx.lists.find((l) => l.id === t.listId)
  if (list?.archived && sel.kind !== 'list') return false
  switch (sel.kind) {
    case 'list':
      return t.listId === sel.id
    case 'tag':
      return t.tags.some((x) => tagWithChildren(sel.id, ctx.tags).has(x))
    case 'filter': {
      const f = ctx.filters.find((x) => x.id === sel.id)
      return f ? matchRules(t, f.rules, ctx) : false
    }
    case 'smart': {
      if (isNote) return false
      const today = ctx.today
      switch (sel.id) {
        case 'all': return true
        case 'inbox': return t.listId === 'inbox'
        case 'today':
          return coversDay(t, today) || (ctx.settings.showOverdueInToday && t.status === 0 && dueOnOrBefore(t, today) && isOverdue(t))
        case 'tomorrow': return coversDay(t, addDays(today, 1))
        case 'next7': return !!t.date && (t.date <= addDays(today, 6)) && (t.date >= today || (t.status === 0 && isOverdue(t)) || coversDay(t, today))
        default: return false
      }
    }
  }
}

export function selectionTitle(sel: Selection, ctx: Pick<Ctx, 'lists' | 'filters'>): string {
  switch (sel.kind) {
    case 'smart':
      return [...SMART_LISTS, ...SMART_BOTTOM].find((s) => s.id === sel.id)?.name ?? ''
    case 'list':
      return ctx.lists.find((l) => l.id === sel.id)?.name ?? 'Lista'
    case 'tag':
      return `#${sel.id}`
    case 'filter':
      return ctx.filters.find((f) => f.id === sel.id)?.name ?? 'Filtro'
  }
}

export function defaultPrefs(sel: Selection): Required<Pick<ViewPrefs, 'viewMode' | 'sortBy' | 'groupBy' | 'showCompleted' | 'showDetails'>> {
  if (sel.kind === 'list') return { viewMode: 'list', sortBy: 'custom', groupBy: 'section', showCompleted: true, showDetails: true }
  if (sel.kind === 'smart' && sel.id === 'all') return { viewMode: 'list', sortBy: 'date', groupBy: 'list', showCompleted: false, showDetails: true }
  if (sel.kind === 'smart' && sel.id === 'inbox') return { viewMode: 'list', sortBy: 'custom', groupBy: 'none', showCompleted: true, showDetails: true }
  return { viewMode: 'list', sortBy: 'date', groupBy: 'date', showCompleted: true, showDetails: true }
}

const byKey = (t: Task) => (t.date ? `${t.date}T${t.time ?? '99:99'}` : '9999')

export function sortTasks(tasks: Task[], sortBy: SortBy): Task[] {
  const arr = [...tasks]
  const prio = (a: Task, b: Task) => b.priority - a.priority
  switch (sortBy) {
    case 'custom':
      return arr.sort((a, b) => a.sortOrder - b.sortOrder || b.createdAt - a.createdAt)
    case 'date':
      return arr.sort((a, b) => byKey(a).localeCompare(byKey(b)) || prio(a, b) || a.sortOrder - b.sortOrder)
    case 'title':
      return arr.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))
    case 'priority':
      return arr.sort((a, b) => prio(a, b) || byKey(a).localeCompare(byKey(b)))
    case 'created':
      return arr.sort((a, b) => b.createdAt - a.createdAt)
  }
}

export interface Group {
  key: string
  title: string
  tasks: Task[]
  /** attributes applied when a task is dropped into this group */
  drop?: Partial<Task>
  color?: string
}

export function groupTasks(tasks: Task[], groupBy: GroupBy, sel: Selection, ctx: Ctx): Group[] {
  const today = ctx.today
  const groups = new Map<string, Group>()
  const add = (g: Omit<Group, 'tasks'>, t: Task) => {
    if (!groups.has(g.key)) groups.set(g.key, { ...g, tasks: [] })
    groups.get(g.key)!.tasks.push(t)
  }
  const pinned = tasks.filter((t) => t.pinned)
  const rest = tasks.filter((t) => !t.pinned)
  const out: Group[] = []
  if (pinned.length) out.push({ key: 'pinned', title: 'Fixadas', tasks: pinned })

  if (groupBy === 'none' || (groupBy === 'section' && sel.kind !== 'list')) {
    out.push({ key: 'all', title: '', tasks: rest })
    return out
  }

  if (groupBy === 'section') {
    const secs = ctx.sections.filter((s) => s.listId === sel.id).sort((a, b) => a.sortOrder - b.sortOrder)
    const ids = new Set(secs.map((s) => s.id))
    out.push({ key: 'sec:none', title: '', tasks: rest.filter((t) => !t.sectionId || !ids.has(t.sectionId)), drop: { sectionId: null } })
    for (const s of secs) out.push({ key: `sec:${s.id}`, title: s.name, tasks: rest.filter((t) => t.sectionId === s.id), drop: { sectionId: s.id } })
    return out
  }

  if (groupBy === 'date') {
    const perDay = sel.kind === 'smart' && sel.id === 'next7'
    const tomorrow = addDays(today, 1)
    const week = addDays(today, 6)
    const rank = new Map<string, string>()
    for (const t of rest) {
      let g: Omit<Group, 'tasks'>
      let r: string
      if (!t.date) [g, r] = [{ key: 'nodate', title: 'Sem data', drop: { date: null, time: null } }, '9']
      else if (t.status === 0 && t.date < today && isOverdue(t)) [g, r] = [{ key: 'overdue', title: 'Atrasadas' }, '0']
      else if (t.date <= today) [g, r] = [{ key: 'today', title: 'Hoje', drop: { date: today } }, '1']
      else if (t.date === tomorrow) [g, r] = [{ key: 'tomorrow', title: 'Amanhã', drop: { date: tomorrow } }, '2']
      else if (t.date <= week && perDay) [g, r] = [{ key: `d:${t.date}`, title: formatDayLabel(t.date), drop: { date: t.date } }, `3${t.date}`]
      else if (t.date <= week) [g, r] = [{ key: 'next7', title: 'Próximos 7 dias' }, '3']
      else [g, r] = [{ key: 'later', title: 'Mais tarde' }, '4']
      rank.set(g.key, r)
      add(g, t)
    }
    out.push(...[...groups.values()].sort((a, b) => rank.get(a.key)!.localeCompare(rank.get(b.key)!)))
    return out
  }

  if (groupBy === 'priority') {
    for (const p of [5, 3, 1, 0]) {
      const ts = rest.filter((t) => t.priority === p)
      if (ts.length) out.push({ key: `p:${p}`, title: `Prioridade ${PRIORITY_LABEL[p].toLowerCase()}`, tasks: ts, drop: { priority: p as Task['priority'] }, color: PRIORITY_COLOR[p] })
    }
    return out
  }

  if (groupBy === 'list') {
    const lists = [...ctx.lists].sort((a, b) => a.sortOrder - b.sortOrder)
    for (const l of lists) {
      const ts = rest.filter((t) => t.listId === l.id)
      if (ts.length) out.push({ key: `l:${l.id}`, title: l.name, tasks: ts, drop: { listId: l.id, sectionId: null }, color: l.color ?? undefined })
    }
    return out
  }

  if (groupBy === 'tag') {
    const tagOrder = [...ctx.tags].sort((a, b) => a.sortOrder - b.sortOrder).map((t) => t.name)
    for (const t of rest) {
      const first = tagOrder.find((n) => t.tags.includes(n)) ?? t.tags[0]
      if (first) add({ key: `t:${first}`, title: `#${first}`, drop: {} }, t)
      else add({ key: 'notag', title: 'Sem etiqueta' }, t)
    }
    out.push(...[...groups.values()].sort((a, b) => (a.key === 'notag' ? 1 : b.key === 'notag' ? -1 : tagOrder.indexOf(a.key.slice(2)) - tagOrder.indexOf(b.key.slice(2)))))
    return out
  }
  return out
}

export function countForSelection(tasks: Task[], sel: Selection, ctx: Ctx): number {
  let n = 0
  for (const t of tasks) if (t.status === 0 && !t.deleted && !t.parentId && t.kind !== 'note' && matchSelection(t, sel, ctx)) n++
  return n
}

export function todayKey() {
  return todayStr()
}
