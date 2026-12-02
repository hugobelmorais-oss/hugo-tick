import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ModuleKey, SmartListKey } from '../db/settings'

export type Selection =
  | { kind: 'smart'; id: SmartListKey }
  | { kind: 'list'; id: string }
  | { kind: 'tag'; id: string }
  | { kind: 'filter'; id: string }

export function selectionKey(s: Selection): string {
  return `${s.kind}:${s.id}`
}

export interface Toast {
  id: number
  text: string
  actionLabel?: string
  action?: () => void
}

interface UIState {
  module: ModuleKey
  selection: Selection
  selectedTaskId: string | null
  drawerOpen: boolean
  sidebarCollapsed: boolean
  toasts: Toast[]
  quickAddFocusTick: number
  setModule: (m: ModuleKey) => void
  select: (s: Selection) => void
  openTask: (id: string | null) => void
  setDrawer: (open: boolean) => void
  toggleSidebar: () => void
  toast: (t: Omit<Toast, 'id'>) => void
  dismissToast: (id: number) => void
  focusQuickAdd: () => void
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      module: 'tasks',
      selection: { kind: 'smart', id: 'today' },
      selectedTaskId: null,
      drawerOpen: false,
      sidebarCollapsed: false,
      toasts: [],
      quickAddFocusTick: 0,
      setModule: (module) => set({ module, drawerOpen: false }),
      select: (selection) => set({ selection, module: 'tasks', selectedTaskId: null, drawerOpen: false }),
      openTask: (selectedTaskId) => set({ selectedTaskId }),
      setDrawer: (drawerOpen) => set({ drawerOpen }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      toast: (t) => {
        const id = Date.now() + Math.random()
        set((s) => ({ toasts: [...s.toasts.slice(-2), { ...t, id }] }))
        setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), 4500)
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
      focusQuickAdd: () => set((s) => ({ quickAddFocusTick: s.quickAddFocusTick + 1, module: 'tasks' })),
    }),
    {
      name: 'hugo-tick-ui',
      partialize: (s) => ({ module: s.module, selection: s.selection, sidebarCollapsed: s.sidebarCollapsed }),
    },
  ),
)
