import { RRule, Weekday, type Options } from 'rrule'
import { WEEKDAYS_SHORT } from './dates'

const pad = (n: number) => String(n).padStart(2, '0')
const RR_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

function toUTC(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function fromUTC(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

const KNOWN = new Set([
  'FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH',
  'BYSETPOS', 'BYYEARDAY', 'BYWEEKNO', 'WKST',
])

/** Keeps only standard RRULE parts (TickTick adds TT_SKIP etc.). */
export function cleanRule(repeat: string): string {
  const body = repeat.replace(/^RRULE:/i, '').trim()
  const parts = body
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p && KNOWN.has(p.split('=')[0].toUpperCase()))
  return parts.join(';')
}

export function parseOptions(repeat: string): Partial<Options> | null {
  try {
    const body = cleanRule(repeat)
    if (!body.includes('FREQ=')) return null
    return RRule.parseString(body)
  } catch {
    return null
  }
}

function makeRule(repeat: string, dtstart: string): RRule | null {
  const opts = parseOptions(repeat)
  if (!opts) return null
  try {
    return new RRule({ ...opts, dtstart: toUTC(dtstart) })
  } catch {
    return null
  }
}

/** First occurrence strictly after `after`, using `base` as the rule's start. */
export function nextOccurrence(repeat: string, base: string, after: string): string | null {
  const rule = makeRule(repeat, base)
  if (!rule) return null
  const next = rule.after(toUTC(after), false)
  return next ? fromUTC(next) : null
}

export function occurrencesBetween(repeat: string, base: string, from: string, to: string, limit = 400): string[] {
  const rule = makeRule(repeat, base)
  if (!rule) return []
  const out: string[] = []
  rule.between(toUTC(from), toUTC(to), true, (d) => {
    out.push(fromUTC(d))
    return out.length < limit
  })
  return out
}

function jsDay(w: Weekday | number | string): number {
  if (typeof w === 'number') return (w + 1) % 7
  if (typeof w === 'string') return RR_DAYS.indexOf(w)
  return (w.weekday + 1) % 7
}

const ORD = ['', '1ª', '2ª', '3ª', '4ª', '5ª']

export function describeRepeat(repeat?: string | null, repeatFrom?: 'due' | 'completion'): string {
  if (!repeat) return ''
  const o = parseOptions(repeat)
  if (!o || o.freq === undefined) return 'Personalizado'
  const interval = o.interval ?? 1
  const days = (Array.isArray(o.byweekday) ? o.byweekday : o.byweekday != null ? [o.byweekday] : []) as (Weekday | number)[]
  let s: string
  switch (o.freq) {
    case RRule.DAILY:
      s = interval === 1 ? 'Diariamente' : `A cada ${interval} dias`
      break
    case RRule.WEEKLY: {
      const js = days.map(jsDay).sort()
      if (js.join(',') === '1,2,3,4,5' && interval === 1) {
        s = 'Dias úteis'
      } else {
        s = interval === 1 ? 'Semanalmente' : `A cada ${interval} semanas`
        if (js.length) s += ` (${js.map((d) => WEEKDAYS_SHORT[d]).join(', ')})`
      }
      break
    }
    case RRule.MONTHLY: {
      s = interval === 1 ? 'Mensalmente' : `A cada ${interval} meses`
      const md = Array.isArray(o.bymonthday) ? o.bymonthday : o.bymonthday != null ? [o.bymonthday] : []
      if (md.length) s += `, dia ${md.join(', ')}`
      else if (days.length) {
        const w = days[0]
        const n = w instanceof Weekday ? w.n : undefined
        const setpos = Array.isArray(o.bysetpos) ? o.bysetpos[0] : o.bysetpos
        const nth = n ?? setpos
        const name = WEEKDAYS_SHORT[jsDay(w)]
        s += nth === -1 ? `, última ${name}` : nth ? `, ${ORD[nth] ?? nth} ${name}` : ''
      }
      break
    }
    case RRule.YEARLY:
      s = interval === 1 ? 'Anualmente' : `A cada ${interval} anos`
      break
    default:
      s = 'Personalizado'
  }
  if (o.count) s += `, ${o.count} vezes`
  if (o.until) {
    const u = o.until
    s += `, até ${pad(u.getUTCDate())}/${pad(u.getUTCMonth() + 1)}/${u.getUTCFullYear()}`
  }
  if (repeatFrom === 'completion') s += ' (após conclusão)'
  return s
}

export interface RepeatSpec {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  interval: number
  weekdays?: number[]
  monthDay?: number | null
  nthWeekday?: { n: number; day: number } | null
  count?: number | null
  until?: string | null
}

export function buildRule(spec: RepeatSpec): string {
  const parts = [`FREQ=${spec.freq}`, `INTERVAL=${Math.max(1, spec.interval)}`]
  if (spec.freq === 'WEEKLY' && spec.weekdays?.length) {
    parts.push(`BYDAY=${[...spec.weekdays].sort().map((d) => RR_DAYS[d]).join(',')}`)
  }
  if (spec.freq === 'MONTHLY') {
    if (spec.nthWeekday) parts.push(`BYDAY=${spec.nthWeekday.n}${RR_DAYS[spec.nthWeekday.day]}`)
    else if (spec.monthDay) parts.push(`BYMONTHDAY=${spec.monthDay}`)
  }
  if (spec.count) parts.push(`COUNT=${spec.count}`)
  if (spec.until) parts.push(`UNTIL=${spec.until.replace(/-/g, '')}T235959Z`)
  return `RRULE:${parts.join(';')}`
}

export function specFromRule(repeat: string | null | undefined, date: string): RepeatSpec {
  const o = repeat ? parseOptions(repeat) : null
  const base: RepeatSpec = { freq: 'DAILY', interval: 1 }
  if (!o || o.freq === undefined) return base
  const freq = ((['YEARLY', 'MONTHLY', 'WEEKLY', 'DAILY'] as const)[o.freq as 0 | 1 | 2 | 3] ?? 'DAILY') as RepeatSpec['freq']
  const days = (Array.isArray(o.byweekday) ? o.byweekday : o.byweekday != null ? [o.byweekday] : []) as (Weekday | number)[]
  const md = Array.isArray(o.bymonthday) ? o.bymonthday[0] : o.bymonthday
  const w0 = days[0]
  return {
    freq,
    interval: o.interval ?? 1,
    weekdays: freq === 'WEEKLY' ? days.map(jsDay) : undefined,
    monthDay: md ?? (freq === 'MONTHLY' && !days.length ? Number(date.slice(8)) : null),
    nthWeekday: freq === 'MONTHLY' && w0 instanceof Weekday && w0.n ? { n: w0.n, day: jsDay(w0) } : null,
    count: o.count ?? null,
    until: o.until ? fromUTC(o.until) : null,
  }
}

export function presetRules(date: string) {
  const d = new Date(date + 'T00:00:00')
  const wd = d.getDay()
  const md = d.getDate()
  return [
    { label: 'Diariamente', rule: 'RRULE:FREQ=DAILY;INTERVAL=1' },
    { label: `Semanalmente (${WEEKDAYS_SHORT[wd]})`, rule: `RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=${RR_DAYS[wd]}` },
    { label: 'Dias úteis (seg–sex)', rule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR' },
    { label: `Mensalmente (dia ${md})`, rule: `RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=${md}` },
    { label: 'Anualmente', rule: 'RRULE:FREQ=YEARLY;INTERVAL=1' },
  ]
}
