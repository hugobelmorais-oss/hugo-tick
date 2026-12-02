import { lazy, Suspense, useEffect } from 'react'
import { ensureSeed } from './db/db'
import { useSettings } from './db/settings'
import { NavRail } from './components/NavRail'
import { TaskDetail } from './components/TaskDetail'
import { Toasts } from './components/ui'
import { TasksModule } from './modules/TasksModule'
import { useUI } from './store/ui'
import { Background } from './modules/Background'

const CalendarModule = lazy(() => import('./modules/CalendarModule'))
const MatrixModule = lazy(() => import('./modules/MatrixModule'))
const FocusModule = lazy(() => import('./modules/FocusModule'))
const HabitsModule = lazy(() => import('./modules/HabitsModule'))
const CountdownModule = lazy(() => import('./modules/CountdownModule'))
const SearchModule = lazy(() => import('./modules/SearchModule'))
const StatsModule = lazy(() => import('./modules/StatsModule'))
const SettingsModule = lazy(() => import('./modules/SettingsModule'))

function useTheme() {
  const { theme } = useSettings()
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches)
      document.documentElement.classList.toggle('dark', dark)
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#13181b' : '#127C77')
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const typing = el.closest('input, textarea, select, [contenteditable=true]')
      const ui = useUI.getState()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ui.setModule('search')
        return
      }
      if (typing) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        ui.focusQuickAdd()
      } else if (e.key === 'Escape' && ui.selectedTaskId && !document.querySelector('[data-popover-layer]')) {
        ui.openTask(null)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

export default function App() {
  const module = useUI((s) => s.module)
  const settings = useSettings()
  useTheme()
  useShortcuts()
  useEffect(() => {
    ensureSeed()
  }, [])

  const enabled = module === 'tasks' || module === 'settings' || settings.modules[module as keyof typeof settings.modules]
  const current = enabled ? module : 'tasks'
  const showDetail = ['tasks', 'calendar', 'matrix', 'search', 'countdown'].includes(current)

  return (
    <div className="flex h-full overflow-hidden pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0">
      <NavRail />
      <main className="flex min-w-0 flex-1">
        <Suspense fallback={<div className="flex-1" />}>
          {current === 'tasks' && <TasksModule />}
          {current === 'calendar' && <CalendarModule />}
          {current === 'matrix' && <MatrixModule />}
          {current === 'focus' && <FocusModule />}
          {current === 'habits' && <HabitsModule />}
          {current === 'countdown' && <CountdownModule />}
          {current === 'search' && <SearchModule />}
          {current === 'stats' && <StatsModule />}
          {current === 'settings' && <SettingsModule />}
        </Suspense>
        {showDetail && <TaskDetail />}
      </main>
      <Toasts />
      <Background />
    </div>
  )
}
