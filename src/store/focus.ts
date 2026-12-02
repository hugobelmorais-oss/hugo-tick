import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type FocusPhase = 'focus' | 'short' | 'long'

interface FocusState {
  mode: 'pomo' | 'stopwatch'
  phase: FocusPhase
  status: 'idle' | 'running' | 'paused'
  segmentStart: number | null
  elapsed: number
  duration: number
  sessionStart: number | null
  taskId: string | null
  cyclePomos: number
  setMode: (m: 'pomo' | 'stopwatch') => void
  setTask: (id: string | null) => void
  start: (duration: number, phase?: FocusPhase) => void
  pause: () => void
  resume: () => void
  reset: () => void
}

export function focusElapsed(s: Pick<FocusState, 'elapsed' | 'segmentStart' | 'status'>, now = Date.now()): number {
  return s.elapsed + (s.status === 'running' && s.segmentStart ? (now - s.segmentStart) / 1000 : 0)
}

export const useFocus = create<FocusState>()(
  persist(
    (set, get) => ({
      mode: 'pomo',
      phase: 'focus',
      status: 'idle',
      segmentStart: null,
      elapsed: 0,
      duration: 25 * 60,
      sessionStart: null,
      taskId: null,
      cyclePomos: 0,
      setMode: (mode) => get().status === 'idle' && set({ mode, phase: 'focus' }),
      setTask: (taskId) => set({ taskId }),
      start: (duration, phase = 'focus') =>
        set({ status: 'running', phase, duration, elapsed: 0, segmentStart: Date.now(), sessionStart: Date.now() }),
      pause: () => {
        const s = get()
        if (s.status !== 'running') return
        set({ status: 'paused', elapsed: focusElapsed(s), segmentStart: null })
      },
      resume: () => get().status === 'paused' && set({ status: 'running', segmentStart: Date.now() }),
      reset: () => set({ status: 'idle', elapsed: 0, segmentStart: null, sessionStart: null }),
    }),
    { name: 'hugo-tick-focus' },
  ),
)
