import { BarChart3, CalendarDays, CircleCheckBig, Grid2x2, Hourglass, Search, Settings, Target, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { useSettings, type ModuleKey } from '../db/settings'
import { useFocus } from '../store/focus'
import { useUI } from '../store/ui'

export const MODULES: { key: ModuleKey; label: string; icon: ReactNode }[] = [
  { key: 'tasks', label: 'Tarefas', icon: <CircleCheckBig size={21} /> },
  { key: 'calendar', label: 'Calendário', icon: <CalendarDays size={21} /> },
  { key: 'matrix', label: 'Matriz', icon: <Grid2x2 size={21} /> },
  { key: 'focus', label: 'Foco', icon: <Timer size={21} /> },
  { key: 'habits', label: 'Hábitos', icon: <Target size={21} /> },
  { key: 'countdown', label: 'Contagem', icon: <Hourglass size={21} /> },
  { key: 'search', label: 'Buscar', icon: <Search size={21} /> },
  { key: 'stats', label: 'Estatísticas', icon: <BarChart3 size={21} /> },
]

function Logo() {
  return (
    <svg viewBox="0 0 64 64" width="30" height="30" aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="var(--accent)" />
      <path d="M19 15v34M45 15v15" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      <path d="M19 32h10l6 8 13-17" fill="none" stroke="var(--sun)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function NavRail() {
  const settings = useSettings()
  const module = useUI((s) => s.module)
  const setModule = useUI((s) => s.setModule)
  const focusRunning = useFocus((s) => s.status === 'running')
  const items = MODULES.filter((m) => m.key === 'tasks' || settings.modules[m.key as keyof typeof settings.modules])
  const btn = (key: ModuleKey, label: string, icon: ReactNode) => (
    <button
      key={key}
      onClick={() => setModule(key)}
      aria-label={label}
      aria-current={module === key ? 'page' : undefined}
      title={label}
      className={`relative flex flex-col items-center justify-center rounded-xl md:h-10 md:w-10 ${
        module === key ? 'text-accent md:bg-accent-soft' : 'text-ink-3 hover:text-ink-2 md:hover:bg-hover'
      } h-12 min-w-14 flex-1 md:flex-none`}
    >
      {icon}
      <span className="mt-0.5 text-[10.5px] md:hidden">{label}</span>
      {key === 'focus' && focusRunning && <span className="absolute top-1.5 right-2 h-2 w-2 rounded-full bg-p-high md:top-1 md:right-1" />}
    </button>
  )
  return (
    <>
      <div className="hidden w-14 shrink-0 flex-col items-center gap-1.5 border-r border-line bg-rail py-3 md:flex">
        <div className="mb-3">
          <Logo />
        </div>
        {items.map((m) => btn(m.key, m.label, m.icon))}
        <div className="flex-1" />
        {btn('settings', 'Configurações', <Settings size={21} />)}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-line bg-rail pb-[env(safe-area-inset-bottom)] md:hidden">
        {items.map((m) => btn(m.key, m.label, m.icon))}
        {btn('settings', 'Ajustes', <Settings size={21} />)}
      </div>
    </>
  )
}
