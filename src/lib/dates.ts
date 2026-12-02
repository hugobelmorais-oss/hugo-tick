import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'

export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const WEEKDAYS_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
export const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const MONTHS_LONG = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

const pad = (n: number) => String(n).padStart(2, '0')

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function toTimeStr(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fromDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function todayStr(): string {
  return toDateStr(new Date())
}

export function addDays(s: string, n: number): string {
  const d = fromDateStr(s)
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

export function addMonths(s: string, n: number): string {
  const d = fromDateStr(s)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, last))
  return toDateStr(d)
}

export function diffDays(a: string, b: string): number {
  const da = fromDateStr(a)
  const dbb = fromDateStr(b)
  return Math.round((da.getTime() - dbb.getTime()) / 86400000)
}

export function weekday(s: string): number {
  return fromDateStr(s).getDay()
}

export function startOfWeek(s: string, weekStart: 0 | 1): string {
  const wd = weekday(s)
  const delta = (wd - weekStart + 7) % 7
  return addDays(s, -delta)
}

export function startOfMonth(s: string): string {
  return s.slice(0, 8) + '01'
}

export function endOfMonth(s: string): string {
  const d = fromDateStr(s)
  return toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0))
}

export function dateTimeMs(date: string, time?: string | null): number {
  const d = fromDateStr(date)
  if (time) {
    const [h, m] = time.split(':').map(Number)
    d.setHours(h, m, 0, 0)
  }
  return d.getTime()
}

export function formatTime(time: string, fmt: '24h' | '12h' = '24h'): string {
  if (fmt === '24h') return time
  const [h, m] = time.split(':').map(Number)
  const suffix = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${pad(m)} ${suffix}`
}

export function formatDayLabel(date: string, today = todayStr()): string {
  const diff = diffDays(date, today)
  if (diff === 0) return 'Hoje'
  if (diff === 1) return 'Amanhã'
  if (diff === -1) return 'Ontem'
  const d = fromDateStr(date)
  if (diff > 1 && diff < 7) return capitalize(WEEKDAYS_LONG[d.getDay()])
  const sameYear = date.slice(0, 4) === today.slice(0, 4)
  return sameYear
    ? `${d.getDate()} de ${MONTHS_SHORT[d.getMonth()]}`
    : `${d.getDate()} de ${MONTHS_SHORT[d.getMonth()]} de ${d.getFullYear()}`
}

export function formatTaskWhen(
  t: { date?: string | null; time?: string | null; endDate?: string | null; endTime?: string | null },
  fmt: '24h' | '12h' = '24h',
): string {
  if (!t.date) return ''
  let s = formatDayLabel(t.date)
  if (t.time) s += `, ${formatTime(t.time, fmt)}`
  if (t.endDate && (t.endDate !== t.date || t.endTime)) {
    if (t.endDate === t.date && t.endTime) s += ` – ${formatTime(t.endTime, fmt)}`
    else s += ` – ${formatDayLabel(t.endDate)}${t.endTime ? `, ${formatTime(t.endTime, fmt)}` : ''}`
  }
  return s
}

export function formatLongDate(date: string): string {
  return capitalize(format(fromDateStr(date), "EEEE, d 'de' MMMM", { locale: ptBR }))
}

export function formatMonthYear(date: string): string {
  return capitalize(format(fromDateStr(date), "MMMM 'de' yyyy", { locale: ptBR }))
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function isOverdue(t: { date?: string | null; time?: string | null; endDate?: string | null; endTime?: string | null }, now = new Date()): boolean {
  if (!t.date) return false
  const today = toDateStr(now)
  const lastDate = t.endDate ?? t.date
  const lastTime = t.endDate ? t.endTime : t.time
  if (lastDate < today) return true
  if (lastDate > today) return false
  if (!lastTime) return false
  return dateTimeMs(lastDate, lastTime) < now.getTime()
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h && m) return `${h}h ${m}min`
  if (h) return `${h}h`
  return `${m}min`
}

export function rangeDays(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}
