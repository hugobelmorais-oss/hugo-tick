import { useEffect } from 'react'
import { db } from '../db/db'
import { addFocusRecord } from '../db/ops'
import { getSettings } from '../db/settings'
import { playDing } from '../lib/actions'
import { dateTimeMs, formatTaskWhen } from '../lib/dates'
import { focusElapsed, useFocus } from '../store/focus'
import { useUI } from '../store/ui'

export async function notify(title: string, body: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(title, { body, icon: './icon-192.png', tag: `${title}:${body}` })
    else new Notification(title, { body, icon: './icon-192.png' })
  } catch {
    /* notifications blocked */
  }
}

const FIRED_KEY = 'hugo-fired-reminders'

function readFired(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}')
  } catch {
    return {}
  }
}

function writeFired(f: Record<string, number>) {
  const cutoff = Date.now() - 3 * 86400000
  const pruned = Object.fromEntries(Object.entries(f).filter(([, t]) => t > cutoff))
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(pruned))
  } catch {
    /* storage unavailable */
  }
}

async function checkReminders() {
  const now = Date.now()
  const fired = readFired()
  const tasks = await db.tasks.where('status').equals(0).filter((t) => !t.deleted && !!t.date && t.reminders.length > 0).toArray()
  let changed = false
  for (const t of tasks) {
    const base = dateTimeMs(t.date!, t.time)
    for (const r of t.reminders) {
      const at = base + r * 60000
      const key = `${t.id}:${t.date}:${t.time ?? ''}:${r}`
      if (at <= now && at > now - 15 * 60000 && !fired[key]) {
        fired[key] = now
        changed = true
        notify(t.title, formatTaskWhen(t))
        useUI.getState().toast({ text: `Lembrete: ${t.title}`, actionLabel: 'Abrir', action: () => useUI.getState().openTask(t.id) })
      }
    }
  }
  if (changed) writeFired(fired)
}

async function tickFocus() {
  const s = useFocus.getState()
  const baseTitle = 'Hugo Tick'
  if (s.status === 'idle') {
    if (document.title !== baseTitle) document.title = baseTitle
    return
  }
  const elapsed = focusElapsed(s)
  if (s.mode === 'stopwatch') {
    const m = Math.floor(elapsed / 60)
    document.title = `${String(m).padStart(2, '0')}:${String(Math.floor(elapsed % 60)).padStart(2, '0')} · ${baseTitle}`
    return
  }
  const left = Math.max(0, s.duration - elapsed)
  document.title = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(Math.floor(left % 60)).padStart(2, '0')} · ${s.phase === 'focus' ? 'Foco' : 'Pausa'}`
  if (s.status !== 'running' || left > 0) return

  const settings = await getSettings()
  if (s.phase === 'focus') {
    await addFocusRecord({ taskId: s.taskId, type: 'pomo', start: s.sessionStart ?? Date.now() - s.duration * 1000, end: Date.now(), duration: Math.round(s.duration) })
    const cycle = s.cyclePomos + 1
    const long = cycle % settings.pomo.longEvery === 0
    const next = long ? 'long' : 'short'
    const dur = (long ? settings.pomo.long : settings.pomo.short) * 60
    if (settings.pomo.sound) playDing()
    notify('Foco concluído', long ? 'Hora de uma pausa longa.' : 'Hora de uma pausa curta.')
    useFocus.setState({ cyclePomos: cycle })
    if (settings.pomo.autoStartBreak) useFocus.getState().start(dur, next)
    else useFocus.setState({ status: 'idle', phase: next, duration: dur, elapsed: 0, segmentStart: null, sessionStart: null })
  } else {
    if (settings.pomo.sound) playDing()
    notify('Pausa encerrada', 'Pronto para o próximo foco?')
    const dur = settings.pomo.focus * 60
    if (settings.pomo.autoStartFocus) useFocus.getState().start(dur, 'focus')
    else useFocus.setState({ status: 'idle', phase: 'focus', duration: dur, elapsed: 0, segmentStart: null, sessionStart: null })
  }
}

export function Background() {
  useEffect(() => {
    checkReminders()
    const r = setInterval(checkReminders, 30_000)
    const f = setInterval(tickFocus, 1000)
    const onVis = () => document.visibilityState === 'visible' && checkReminders()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(r)
      clearInterval(f)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
  return null
}
