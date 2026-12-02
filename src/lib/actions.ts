import { db } from '../db/db'
import { completeTask, reopenTask, trashTask, restoreTask, wontDoTask } from '../db/ops'
import { getSettings } from '../db/settings'
import type { Task } from '../db/types'
import { useUI } from '../store/ui'
import { formatDayLabel } from './dates'

let ctx: AudioContext | null = null

export function playDing() {
  try {
    ctx ??= new AudioContext()
    const t0 = ctx.currentTime
    for (const [i, f] of [880, 1318.5].entries()) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t0 + i * 0.09)
      g.gain.exponentialRampToValueAtTime(0.18, t0 + i * 0.09 + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.09 + 0.35)
      o.connect(g).connect(ctx.destination)
      o.start(t0 + i * 0.09)
      o.stop(t0 + i * 0.09 + 0.4)
    }
  } catch {
    /* audio unavailable */
  }
}

export async function toggleDone(task: Task) {
  const toast = useUI.getState().toast
  if (task.status !== 0) {
    await reopenTask(task.id)
    return
  }
  const settings = await getSettings()
  const snapshot = { ...task }
  const { next, cloneId } = await completeTask(task)
  if (settings.completionSound) playDing()
  toast({
    text: next ? `Concluída · próxima: ${formatDayLabel(next)}` : 'Tarefa concluída',
    action: async () => {
      if (cloneId) {
        await db.tasks.delete(cloneId)
        await db.tasks.put(snapshot)
      } else {
        await db.tasks.put(snapshot)
        const subs = await db.tasks.where('parentId').equals(task.id).toArray()
        for (const s of subs) if (s.completedAt && s.completedAt >= Date.now() - 10_000) await reopenTask(s.id)
      }
    },
  })
}

export async function trashWithUndo(task: Task) {
  await trashTask(task.id)
  if (useUI.getState().selectedTaskId === task.id) useUI.getState().openTask(null)
  useUI.getState().toast({ text: 'Movida para a lixeira', action: () => restoreTask(task.id) })
}

export async function wontDoWithUndo(task: Task) {
  await wontDoTask(task.id)
  useUI.getState().toast({ text: 'Marcada como “Não farei”', action: () => reopenTask(task.id) })
}
