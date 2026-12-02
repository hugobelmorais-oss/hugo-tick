import type { Priority } from '../db/types'
import { addDays, addMonths, fromDateStr, toDateStr, weekday } from './dates'

export interface ParsedInput {
  title: string
  date?: string
  time?: string | null
  endTime?: string | null
  repeat?: string | null
  tags: string[]
  priority?: Priority
  listId?: string
  recognized: { kind: 'date' | 'time' | 'repeat' | 'tag' | 'priority' | 'list'; text: string }[]
}

const DAY_WORDS: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
}
const RR = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const MONTH_WORDS: Record<string, number> = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4, maio: 5, mai: 5,
  junho: 6, jun: 6, julho: 7, jul: 7, agosto: 8, ago: 8, setembro: 9, set: 9, outubro: 10, out: 10,
  novembro: 11, nov: 11, dezembro: 12, dez: 12,
}
const NUM_WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5 }

/** Lowercase + strip accents keeping string length aligned with the original. */
export function normalize(s: string): string {
  let out = ''
  for (const ch of s) {
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    out += base.length === ch.length ? base : ch.toLowerCase().slice(0, ch.length).padEnd(ch.length, ' ')
  }
  return out
}

export function stripEmoji(s: string): string {
  return s.replace(/[\p{Extended_Pictographic}‍️]/gu, '').trim()
}

const pad = (n: number) => String(n).padStart(2, '0')

function nextWeekday(today: string, target: number, strict: boolean): string {
  const cur = weekday(today)
  let delta = (target - cur + 7) % 7
  if (strict && delta === 0) delta = 7
  return addDays(today, delta)
}

function nextDayOfMonth(today: string, day: number): string {
  const t = fromDateStr(today)
  let d = new Date(t.getFullYear(), t.getMonth(), day)
  if (d.getDate() !== day || toDateStr(d) < today) d = new Date(t.getFullYear(), t.getMonth() + 1, day)
  return toDateStr(d)
}

function makeDate(today: string, day: number, month: number, year?: number): string | undefined {
  const t = fromDateStr(today)
  let y = year ?? t.getFullYear()
  if (y < 100) y += 2000
  const d = new Date(y, month - 1, day)
  if (d.getMonth() !== month - 1) return undefined
  if (!year && toDateStr(d) < today) d.setFullYear(y + 1)
  return toDateStr(d)
}

export function parseQuickAdd(
  input: string,
  opts: { today: string; lists: { id: string; name: string }[]; enabled: boolean; removeText: boolean },
): ParsedInput {
  const norm = normalize(input)
  const used: [number, number][] = []
  const recognized: ParsedInput['recognized'] = []
  const result: ParsedInput = { title: input, tags: [], recognized }

  const free = (s: number, e: number) => used.every(([a, b]) => e <= a || s >= b)
  const take = (re: RegExp, fn: (m: RegExpExecArray) => ParsedInput['recognized'][number]['kind'] | null, removable = true) => {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(norm))) {
      const lead = m[0].length - m[0].trimStart().length
      const s = m.index + lead
      const e = m.index + m[0].length
      if (!free(s, e)) continue
      const kind = fn(m)
      if (!kind) continue
      recognized.push({ kind, text: input.slice(s, e) })
      if (removable) used.push([s, e])
      if (!re.global) break
    }
  }

  // tags, priority, list — always recognized
  take(/(?:^|\s)#([^\s#]+)/g, (m) => {
    const raw = input.slice(m.index + m[0].indexOf('#') + 1, m.index + m[0].length)
    result.tags.push(raw.toLowerCase())
    return 'tag'
  })
  take(/(?:^|\s)(!!!|!!|!alta|!media|!baixa|!nenhuma)(?=\s|$)/g, (m) => {
    const v = m[1]
    result.priority = v === '!!!' || v === '!alta' ? 5 : v === '!!' || v === '!media' ? 3 : v === '!baixa' ? 1 : 0
    return 'priority'
  })
  take(/(?:^|\s)[~^]([^\s]+)/g, (m) => {
    const q = m[1]
    const cands = opts.lists.map((l) => ({ l, n: normalize(stripEmoji(l.name)) }))
    const hit = cands.find((c) => c.n.startsWith(q)) ?? cands.find((c) => c.n.replace(/\s+/g, '').includes(q))
    if (!hit) return null
    result.listId = hit.l.id
    return 'list'
  })

  if (opts.enabled) {
    const today = opts.today
    const W = '(segunda|terca|quarta|quinta|sexta|sabado|domingo)'

    // repeats
    take(new RegExp(`\\b(?:toda|todo|todas as|todos os)\\s+${W}s?(?:-feiras?|\\s+feiras?)?\\b`, 'g'), (m) => {
      const d = DAY_WORDS[m[1]]
      result.repeat = `RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=${RR[d]}`
      result.date ??= nextWeekday(today, d, false)
      return 'repeat'
    })
    take(/\b(?:todos os dias uteis|todo dia util|dias uteis)\b/g, () => {
      result.repeat = 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR'
      return 'repeat'
    })
    take(/\b(?:todo dia|todos os dias|diariamente)\b/g, () => {
      result.repeat = 'RRULE:FREQ=DAILY;INTERVAL=1'
      return 'repeat'
    })
    take(/\b(?:toda semana|todas as semanas|semanalmente)\b/g, () => {
      result.repeat = 'WEEKLY'
      return 'repeat'
    })
    take(/\b(?:todo mes|todos os meses|mensalmente)\b/g, () => {
      result.repeat = 'MONTHLY'
      return 'repeat'
    })
    take(/\b(?:todo ano|todos os anos|anualmente)\b/g, () => {
      result.repeat = 'RRULE:FREQ=YEARLY;INTERVAL=1'
      return 'repeat'
    })
    take(/\ba cada (\d+) (dias|semanas|meses|anos)\b/g, (m) => {
      const f = { dias: 'DAILY', semanas: 'WEEKLY', meses: 'MONTHLY', anos: 'YEARLY' }[m[2]]
      result.repeat = `RRULE:FREQ=${f};INTERVAL=${m[1]}`
      return 'repeat'
    })

    // time range "14h-16h", "das 14h as 16h"
    take(/\b(?:das\s+)?(\d{1,2})(?:[:h](\d{2})|h)\s*(?:-|as|a|ate)\s*(\d{1,2})(?:[:h](\d{2})|h)?(?=\s|$|[,.;])/g, (m) => {
      const h1 = +m[1], h2 = +m[3]
      if (h1 > 23 || h2 > 23) return null
      result.time = `${pad(h1)}:${m[2] ?? '00'}`
      result.endTime = `${pad(h2)}:${m[4] ?? '00'}`
      return 'time'
    })

    // dates
    take(/\bdepois de amanha\b/g, () => ((result.date = addDays(today, 2)), 'date'))
    take(/\b(?:amanha|amnh)\b/g, () => ((result.date = addDays(today, 1)), 'date'))
    take(/\b(?:hoje|hj)\b/g, () => ((result.date = today), 'date'))
    take(/\b(?:semana que vem|proxima semana)\b/g, () => ((result.date = nextWeekday(today, 1, true)), 'date'))
    take(/\b(?:mes que vem|proximo mes)\b/g, () => ((result.date = addMonths(today, 1)), 'date'))
    take(/\b(?:fim de semana|final de semana)\b/g, () => ((result.date = nextWeekday(today, 6, false)), 'date'))
    take(new RegExp(`\\b(?:(na|no|nesta|neste|esta|este|proxima|proximo|na proxima|no proximo)\\s+)?${W}(?:-feira|\\s+feira)?\\b`, 'g'), (m) => {
      const strict = !!m[1] && m[1].includes('prox')
      result.date = nextWeekday(today, DAY_WORDS[m[2]], strict)
      return 'date'
    })
    take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g, (m) => {
      const d = makeDate(today, +m[1], +m[2], m[3] ? +m[3] : undefined)
      if (!d) return null
      result.date = d
      return 'date'
    })
    take(new RegExp(`\\b(?:dia\\s+)?(\\d{1,2})\\s+de\\s+(${Object.keys(MONTH_WORDS).join('|')})\\b(?:\\s+(?:de\\s+)?(\\d{4}))?`, 'g'), (m) => {
      const d = makeDate(today, +m[1], MONTH_WORDS[m[2]], m[3] ? +m[3] : undefined)
      if (!d) return null
      result.date = d
      return 'date'
    })
    take(/\bdia (\d{1,2})\b/g, (m) => {
      const n = +m[1]
      if (n < 1 || n > 31) return null
      result.date = nextDayOfMonth(today, n)
      return 'date'
    })
    take(/\b(?:em|daqui a|daqui)\s+(\d+|um|uma|dois|duas|tres|quatro|cinco)\s+(dias?|semanas?|mes|meses)\b/g, (m) => {
      const n = NUM_WORDS[m[1]] ?? +m[1]
      const u = m[2]
      result.date = u.startsWith('dia') ? addDays(today, n) : u.startsWith('semana') ? addDays(today, n * 7) : addMonths(today, n)
      return 'date'
    })

    // times
    take(/\b(?:meio-dia|meio dia)\b/g, () => ((result.time = '12:00'), 'time'))
    take(/\b(?:meia-noite|meia noite)\b/g, () => ((result.time = '00:00'), 'time'))
    take(/\b(?:as\s+)?(\d{1,2})(?::(\d{2})|h(\d{2})?)(?:\s+da\s+(manha|tarde|noite))?(?=\s|$|[,.;])/g, (m) => {
      let h = +m[1]
      const min = m[2] ?? m[3] ?? '00'
      if (h > 23 || +min > 59) return null
      if ((m[4] === 'tarde' || m[4] === 'noite') && h < 12) h += 12
      result.time = `${pad(h)}:${min}`
      return 'time'
    })
    take(/\bas\s+(\d{1,2})(?:\s+da\s+(manha|tarde|noite))?(?=\s|$|[,.;])/g, (m) => {
      let h = +m[1]
      if (h > 23) return null
      if ((m[2] === 'tarde' || m[2] === 'noite') && h < 12) h += 12
      result.time = `${pad(h)}:00`
      return 'time'
    })

    if ((result.time || result.repeat) && !result.date) result.date = today
    if (result.repeat === 'WEEKLY') result.repeat = `RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=${RR[weekday(result.date!)]}`
    if (result.repeat === 'MONTHLY') result.repeat = `RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=${Number(result.date!.slice(8))}`
  }

  const removeAll = opts.removeText
  const keep = used
    .filter(([s, e]) => {
      const kind = recognized.find((r) => input.slice(s, e) === r.text)?.kind
      return removeAll || kind === 'tag' || kind === 'priority' || kind === 'list'
    })
    .sort((a, b) => b[0] - a[0])
  let title = input
  for (const [s, e] of keep) title = title.slice(0, s) + title.slice(e)
  result.title = title.replace(/\s{2,}/g, ' ').trim()
  return result
}
