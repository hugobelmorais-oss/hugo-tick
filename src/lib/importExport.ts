import { db, INBOX_ID } from '../db/db'
import type {
  Attachment,
  ChecklistItem,
  Countdown,
  FocusRecord,
  Folder,
  Priority,
  Section,
  Tag,
  Task,
  TaskList,
} from '../db/types'

/* ---------------- Hugo Tick native backup ---------------- */

const TABLES = ['folders', 'lists', 'sections', 'tasks', 'tags', 'filters', 'habits', 'checkins', 'focus', 'countdowns', 'settings'] as const

export async function exportBackup(): Promise<Blob> {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  return new Blob([JSON.stringify({ format: 'hugo-tick/backup@1', exportedAt: new Date().toISOString(), data })], { type: 'application/json' })
}

export async function importBackup(json: unknown): Promise<number> {
  const b = json as { format?: string; data?: Record<string, unknown[]> }
  if (b.format !== 'hugo-tick/backup@1' || !b.data) throw new Error('Este arquivo não é um backup do Hugo Tick.')
  let n = 0
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      const rows = b.data![t] ?? []
      await db.table(t).bulkPut(rows)
      n += rows.length
    }
  })
  return n
}

export async function wipeAll() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
  })
}

/* ---------------- TickTick raw import ---------------- */

interface TTGroup { id: string; name: string; sortOrder?: number | null }
interface TTProject { id: string; name: string; color?: string | null; sortOrder?: number | null; closed?: boolean | null; groupId?: string | null; viewMode?: string | null; kind?: string | null }
interface TTColumn { id: string; projectId: string; name: string; sortOrder?: number | null }
interface TTTag { name: string; label?: string; color?: string | null; parent?: string | null; sortOrder?: number | null }
interface TTItem { id: string; title: string; status: number; sortOrder?: number | null; completedTime?: string | null }
export interface TTTask {
  id: string
  projectId: string
  sortOrder?: number | null
  title?: string | null
  content?: string | null
  desc?: string | null
  startDate?: string | null
  dueDate?: string | null
  timeZone?: string | null
  isAllDay?: boolean | null
  priority?: number | null
  reminders?: string[] | null
  repeatFlag?: string | null
  repeatFrom?: string | null
  completedTime?: string | null
  status?: number | null
  items?: TTItem[] | null
  tags?: string[] | null
  columnId?: string | null
  parentId?: string | null
  kind?: string | null
  createdTime?: string | null
  modifiedTime?: string | null
}
interface TTCountdown { id: string; type?: number; color?: string | null; name: string; date: number; repeatFlag?: string | null; remark?: string | null; status?: number; sortOrder?: number | null; createdTime?: string; modifiedTime?: string }
interface TTFocus { id: string; _type?: number; type?: number; taskId?: string | null; tasks?: { taskId?: string | null }[] | null; startTime: string; endTime: string; pauseDuration?: number | null; duration?: number | null; note?: string | null; createdTime?: string; modifiedTime?: string }

export interface TTBundle {
  format: 'hugo-tick/ticktick-raw@1'
  timeZone?: string
  inboxIds?: string[]
  groups: TTGroup[]
  projects: TTProject[]
  columns?: TTColumn[]
  tags: TTTag[]
  tasks: TTTask[]
  countdowns?: TTCountdown[]
  focus?: TTFocus[]
  attachmentLinks?: { attachmentId: string; webViewLink: string; size?: number }[]
}

export function parseTTDate(s?: string | null): number | null {
  if (!s) return null
  const iso = s.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

function partsIn(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

function safeTz(tz: string | null | undefined, fallback: string) {
  if (!tz) return fallback
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return tz
  } catch {
    return fallback
  }
}

/** "TRIGGER:-PT30M" → -30, "TRIGGER:P0DT9H0M0S" → 540, "TRIGGER:-P1D" → -1440 */
export function parseTrigger(s: string): number | null {
  const m = s.replace(/^TRIGGER:/, '').match(/^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/)
  if (!m) return null
  const mins = (+(m[2] ?? 0)) * 10080 + (+(m[3] ?? 0)) * 1440 + (+(m[4] ?? 0)) * 60 + (+(m[5] ?? 0)) + Math.round(+(m[6] ?? 0) / 60)
  return m[1] ? -mins : mins
}

const ATTACH_RE = /!\[(?:file|image)(?:\|[^\]]*)?\]\(([0-9a-f]{24})\/([^)]+)\)\s*/g

export function convertTask(t: TTTask, ctx: { tz: string; inboxIds: Set<string>; projectIds: Set<string> }): Task {
  const tz = ctx.tz
  const listId = ctx.inboxIds.has(t.projectId) || !ctx.projectIds.has(t.projectId) ? INBOX_ID : t.projectId
  const allDay = !!t.isAllDay
  const startMs = parseTTDate(t.startDate) ?? parseTTDate(t.dueDate)
  const dueMs = parseTTDate(t.dueDate)
  let date: string | null = null
  let time: string | null = null
  let endDate: string | null = null
  let endTime: string | null = null
  if (startMs !== null) {
    const p = partsIn(startMs, allDay ? safeTz(t.timeZone, tz) : tz)
    date = p.date
    time = allDay ? null : p.time
    if (dueMs !== null && dueMs !== startMs) {
      if (allDay) {
        const e = partsIn(dueMs - 86400000, safeTz(t.timeZone, tz))
        if (e.date > date) endDate = e.date
      } else {
        const e = partsIn(dueMs, tz)
        endDate = e.date
        endTime = e.time
      }
    }
  }
  const kind: Task['kind'] = t.kind === 'NOTE' ? 'note' : t.kind === 'CHECKLIST' || (t.items?.length ?? 0) > 0 ? 'checklist' : 'task'
  let content = (kind === 'checklist' ? t.desc || t.content : t.content) ?? ''
  const attachments: Attachment[] = []
  content = content.replace(ATTACH_RE, (_m, id: string, name: string) => {
    let decoded = name
    try {
      decoded = decodeURIComponent(name)
    } catch {
      /* keep raw */
    }
    attachments.push({ id, name: decoded, createdAt: parseTTDate(t.createdTime) ?? Date.now() })
    return ''
  })
  const items: ChecklistItem[] = (t.items ?? []).map((i, idx) => ({
    id: i.id,
    title: i.title ?? '',
    done: i.status !== 0,
    sortOrder: i.sortOrder ?? idx,
    completedAt: parseTTDate(i.completedTime) ?? undefined,
  }))
  const repeat = t.repeatFlag && t.repeatFlag.startsWith('RRULE') ? t.repeatFlag : null
  const status = t.status === -1 ? -1 : t.status && t.status > 0 ? 2 : 0
  const created = parseTTDate(t.createdTime) ?? Date.now()
  return {
    id: t.id,
    listId,
    sectionId: t.columnId ?? null,
    parentId: t.parentId ?? null,
    kind,
    title: (t.title ?? '').trim(),
    content: content.trim(),
    items,
    status,
    completedAt: status !== 0 ? parseTTDate(t.completedTime) ?? parseTTDate(t.modifiedTime) : null,
    priority: ([0, 1, 3, 5].includes(t.priority ?? 0) ? t.priority ?? 0 : 0) as Priority,
    date,
    time,
    endDate,
    endTime,
    reminders: date ? (t.reminders ?? []).map(parseTrigger).filter((x): x is number => x !== null) : [],
    repeat,
    repeatFrom: t.repeatFrom === '1' ? 'completion' : 'due',
    repeatBase: repeat ? date : null,
    tags: (t.tags ?? []).map((x) => x.toLowerCase()),
    pinned: null,
    sortOrder: t.sortOrder ?? 0,
    deleted: 0,
    attachments,
    comments: [],
    links: [],
    createdAt: created,
    updatedAt: parseTTDate(t.modifiedTime) ?? created,
    sourceId: t.id,
  }
}

const COUNTDOWN_KIND: Record<number, Countdown['kind']> = { 1: 'holiday', 2: 'birthday', 3: 'anniversary', 4: 'countdown' }
const COUNTDOWN_ICON: Record<Countdown['kind'], string> = { holiday: '🎉', birthday: '🎂', anniversary: '💍', countdown: '⏳' }

export interface ImportResult {
  folders: number
  lists: number
  sections: number
  tags: number
  tasks: number
  countdowns: number
  focus: number
  attachmentsReferenced: number
}

export function convertBundle(b: TTBundle) {
  if (b.format !== 'hugo-tick/ticktick-raw@1') throw new Error('Este arquivo não é uma exportação do TickTick preparada para o Hugo Tick.')
  const tz = safeTz(b.timeZone, 'America/Recife')
  const now = Date.now()
  const inboxIds = new Set(['inbox', ...(b.inboxIds ?? [])])
  const projects = b.projects.filter((p) => !inboxIds.has(p.id))
  const projectIds = new Set(projects.map((p) => p.id))
  const groupIds = new Set(b.groups.map((g) => g.id))

  const folders: Folder[] = b.groups.map((g) => ({ id: g.id, name: g.name, sortOrder: g.sortOrder ?? 0, createdAt: now, updatedAt: now }))
  const lists: TaskList[] = projects.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color ?? null,
    folderId: p.groupId && groupIds.has(p.groupId) ? p.groupId : null,
    kind: p.kind === 'NOTE' ? 'note' : 'task',
    viewMode: p.viewMode === 'kanban' ? 'kanban' : p.viewMode === 'timeline' ? 'timeline' : 'list',
    sortOrder: p.sortOrder ?? 0,
    archived: !!p.closed,
    createdAt: now,
    updatedAt: now,
    sourceId: p.id,
  }))
  const sections: Section[] = (b.columns ?? [])
    .filter((c) => projectIds.has(c.projectId) || inboxIds.has(c.projectId))
    .map((c) => ({ id: c.id, listId: inboxIds.has(c.projectId) ? INBOX_ID : c.projectId, name: c.name, sortOrder: c.sortOrder ?? 0, createdAt: now, updatedAt: now, sourceId: c.id }))
  const links = new Map((b.attachmentLinks ?? []).map((l) => [l.attachmentId, l]))
  const seenTask = new Set<string>()
  const tasks: Task[] = []
  for (const t of b.tasks) {
    if (seenTask.has(t.id)) continue
    seenTask.add(t.id)
    const task = convertTask(t, { tz, inboxIds, projectIds })
    task.attachments = task.attachments.map((a) => {
      const l = links.get(a.id)
      return l ? { ...a, url: l.webViewLink, size: l.size ?? a.size } : a
    })
    tasks.push(task)
  }
  const tagNames = new Set(b.tags.map((t) => t.name.toLowerCase()))
  const tags: Tag[] = b.tags.map((t) => ({
    name: t.name.toLowerCase(),
    color: t.color ?? null,
    parent: t.parent ? t.parent.toLowerCase() : null,
    sortOrder: t.sortOrder ?? 0,
    createdAt: now,
    updatedAt: now,
  }))
  for (const t of tasks) for (const n of t.tags) if (!tagNames.has(n)) {
    tagNames.add(n)
    tags.push({ name: n, color: null, parent: null, sortOrder: 0, createdAt: now, updatedAt: now })
  }
  const countdowns: Countdown[] = (b.countdowns ?? []).map((c) => {
    const kind = COUNTDOWN_KIND[c.type ?? 4] ?? 'countdown'
    const d = String(c.date)
    return {
      id: c.id,
      name: c.name,
      date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
      kind,
      repeat: c.repeatFlag ?? null,
      color: c.color && c.color.toUpperCase() !== '#FFFFFF' ? c.color : '#127C77',
      icon: COUNTDOWN_ICON[kind],
      note: c.remark ?? '',
      archived: c.status && c.status !== 0 ? 1 : 0,
      sortOrder: c.sortOrder ?? 0,
      createdAt: parseTTDate(c.createdTime) ?? now,
      updatedAt: parseTTDate(c.modifiedTime) ?? now,
      sourceId: c.id,
    }
  })
  const focus: FocusRecord[] = (b.focus ?? []).flatMap((f) => {
    const start = parseTTDate(f.startTime)
    const end = parseTTDate(f.endTime)
    if (start === null || end === null) return []
    const type = (f._type ?? f.type) === 1 ? 'stopwatch' : 'pomo'
    const secs = f.duration ? Math.round(f.duration / 1000) : Math.max(0, Math.round((end - start - (f.pauseDuration ?? 0)) / 1000))
    return [{
      id: f.id,
      taskId: f.taskId ?? f.tasks?.find((x) => x.taskId)?.taskId ?? null,
      type,
      start,
      end,
      duration: secs,
      note: f.note ?? undefined,
      createdAt: parseTTDate(f.createdTime) ?? end,
      updatedAt: parseTTDate(f.modifiedTime) ?? end,
      sourceId: f.id,
    } satisfies FocusRecord]
  })
  return { folders, lists, sections, tags, tasks, countdowns, focus }
}

export async function importTickTick(b: TTBundle): Promise<ImportResult> {
  const c = convertBundle(b)
  await db.transaction('rw', [db.folders, db.lists, db.sections, db.tags, db.tasks, db.countdowns, db.focus], async () => {
    await db.folders.bulkPut(c.folders)
    await db.lists.bulkPut(c.lists)
    await db.sections.bulkPut(c.sections)
    await db.tags.bulkPut(c.tags)
    const existing = new Map((await db.tasks.bulkGet(c.tasks.map((t) => t.id))).filter(Boolean).map((t) => [t!.id, t!]))
    await db.tasks.bulkPut(
      c.tasks.map((t) => {
        const prev = existing.get(t.id)
        if (!prev) return t
        // keep attachment blobs and app-only fields from an earlier import
        const blobs = new Map(prev.attachments.map((a) => [a.id, a.blobKey]))
        return { ...t, attachments: t.attachments.map((a) => ({ ...a, blobKey: blobs.get(a.id) ?? a.blobKey })), links: prev.links ?? [], comments: prev.comments ?? [], pinned: prev.pinned }
      }),
    )
    await db.countdowns.bulkPut(c.countdowns)
    await db.focus.bulkPut(c.focus)
  })
  return {
    folders: c.folders.length,
    lists: c.lists.length,
    sections: c.sections.length,
    tags: c.tags.length,
    tasks: c.tasks.length,
    countdowns: c.countdowns.length,
    focus: c.focus.length,
    attachmentsReferenced: c.tasks.reduce((s, t) => s + t.attachments.length, 0),
  }
}

/** Files named "<attachmentId>__<original name>" are matched to imported attachment references. */
export async function importAttachmentFiles(files: File[]): Promise<{ matched: number; unmatched: string[] }> {
  const byId = new Map<string, File>()
  const unmatched: string[] = []
  for (const f of files) {
    const m = f.name.match(/^([0-9a-f]{24})__/)
    if (m) byId.set(m[1], f)
    else unmatched.push(f.name)
  }
  let matched = 0
  const tasks = await db.tasks.filter((t) => t.attachments.some((a) => byId.has(a.id))).toArray()
  for (const t of tasks) {
    const atts: Attachment[] = []
    for (const a of t.attachments) {
      const f = byId.get(a.id)
      if (f) {
        const key = `att:${a.id}`
        await db.blobs.put({ key, blob: f })
        atts.push({ ...a, blobKey: key, size: f.size, mime: f.type })
        byId.delete(a.id)
        matched++
      } else atts.push(a)
    }
    await db.tasks.update(t.id, { attachments: atts })
  }
  unmatched.push(...[...byId.values()].map((f) => f.name))
  return { matched, unmatched }
}

/** Applies a list of remote copies (e.g. Google Drive links) to imported attachment references. */
export async function importAttachmentLinks(json: unknown): Promise<{ matched: number; total: number }> {
  if (!Array.isArray(json)) throw new Error('Arquivo de links de anexos inválido.')
  const links = new Map<string, { webViewLink: string; size?: number }>()
  for (const r of json as { attachmentId?: string; webViewLink?: string; size?: number }[]) {
    if (r?.attachmentId && r.webViewLink && /^https:\/\//.test(r.webViewLink)) links.set(r.attachmentId, { webViewLink: r.webViewLink, size: r.size })
  }
  let matched = 0
  const tasks = await db.tasks.filter((t) => t.attachments.some((a) => links.has(a.id))).toArray()
  for (const t of tasks) {
    await db.tasks.update(t.id, {
      attachments: t.attachments.map((a) => {
        const l = links.get(a.id)
        if (!l) return a
        matched++
        return { ...a, url: l.webViewLink, size: l.size ?? a.size }
      }),
    })
  }
  return { matched, total: links.size }
}
