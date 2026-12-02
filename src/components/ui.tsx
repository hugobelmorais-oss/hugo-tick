import { Check, ChevronRight, X } from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent as RMouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { PRIORITY_COLOR } from '../lib/views'
import { useUI } from '../store/ui'

/* ---------- popover ---------- */

export function usePopover() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return {
    anchor,
    open: !!anchor,
    toggle: (e: RMouseEvent<HTMLElement>) => {
      e.stopPropagation()
      const el = e.currentTarget
      setAnchor((a) => (a ? null : el))
    },
    openAt: (el: HTMLElement) => setAnchor(el),
    close: () => setAnchor(null),
  }
}

type Anchor = HTMLElement | { x: number; y: number }

function anchorRect(a: Anchor) {
  if (a instanceof HTMLElement) return a.getBoundingClientRect()
  return { left: a.x, right: a.x, top: a.y, bottom: a.y }
}

export function Popover({
  anchor,
  onClose,
  children,
  className = '',
  align = 'start',
  width,
}: {
  anchor: Anchor | null
  onClose: () => void
  children: ReactNode
  className?: string
  align?: 'start' | 'end'
  width?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return
    const place = () => {
      const a = anchorRect(anchor)
      const p = ref.current!.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      let left = align === 'end' ? a.right - p.width : a.left
      left = Math.max(8, Math.min(left, vw - p.width - 8))
      let top = a.bottom + 4
      if (top + p.height > vh - 8) top = Math.max(8, a.top - p.height - 4)
      setPos({ top, left })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [anchor, align])

  useEffect(() => {
    if (!anchor) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (ref.current?.contains(target) || (anchor instanceof HTMLElement && anchor.contains(target))) return
      if ((target as HTMLElement).closest?.('[data-popover-layer]')) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose())
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [anchor, onClose])

  if (!anchor) return null
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      data-popover-layer
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width }}
      className={`fixed z-50 rounded-xl border border-line bg-panel text-ink shadow-pop ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  )
}

/* ---------- menu ---------- */

export interface MenuItem {
  label?: string
  icon?: ReactNode
  onClick?: () => void
  danger?: boolean
  checked?: boolean
  divider?: boolean
  hint?: string
  submenu?: MenuItem[]
  disabled?: boolean
}

export function MenuList({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const [sub, setSub] = useState<{ el: HTMLElement; items: MenuItem[] } | null>(null)
  return (
    <div className="py-1 min-w-48 max-h-[70vh] overflow-y-auto scroll-thin">
      {items.map((it, i) =>
        it.divider ? (
          <div key={i} className="my-1 border-t border-line" />
        ) : (
          <button
            key={i}
            disabled={it.disabled}
            onMouseEnter={(e) => it.submenu ? setSub({ el: e.currentTarget, items: it.submenu }) : setSub(null)}
            onClick={(e) => {
              if (it.submenu) {
                setSub({ el: e.currentTarget, items: it.submenu })
                return
              }
              it.onClick?.()
              onClose()
            }}
            className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13.5px] hover:bg-hover disabled:opacity-40 ${it.danger ? 'text-p-high' : ''}`}
          >
            <span className="flex w-4 justify-center text-ink-2">{it.icon}</span>
            <span className="flex-1 truncate">{it.label}</span>
            {it.hint && <span className="text-xs text-ink-3">{it.hint}</span>}
            {it.checked && <Check size={15} className="text-accent" />}
            {it.submenu && <ChevronRight size={14} className="text-ink-3" />}
          </button>
        ),
      )}
      {sub && (
        <Popover anchor={sub.el} onClose={() => setSub(null)}>
          <MenuList items={sub.items} onClose={() => { setSub(null); onClose() }} />
        </Popover>
      )}
    </div>
  )
}

export function MenuButton({
  items,
  children,
  className = '',
  title,
  align = 'start',
}: {
  items: MenuItem[] | (() => MenuItem[])
  children: ReactNode
  className?: string
  title?: string
  align?: 'start' | 'end'
}) {
  const p = usePopover()
  return (
    <>
      <button type="button" title={title} aria-label={title} onClick={p.toggle} className={className}>
        {children}
      </button>
      {p.open && (
        <Popover anchor={p.anchor} onClose={p.close} align={align}>
          <MenuList items={typeof items === 'function' ? items() : items} onClose={p.close} />
        </Popover>
      )}
    </>
  )
}

/* ---------- context menu (right click) ---------- */

export function useContextMenu() {
  const [state, setState] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const open = (e: RMouseEvent, items: MenuItem[]) => {
    e.preventDefault()
    e.stopPropagation()
    setState({ x: e.clientX, y: e.clientY, items })
  }
  const node = state ? (
    <Popover anchor={{ x: state.x, y: state.y }} onClose={() => setState(null)}>
      <MenuList items={state.items} onClose={() => setState(null)} />
    </Popover>
  ) : null
  return { open, node }
}

/* ---------- modal ---------- */

export function Modal({
  title,
  onClose,
  children,
  footer,
  width = 440,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: number
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div data-popover-layer className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ maxWidth: width }}
        className="flex max-h-[90vh] w-full flex-col rounded-2xl border border-line bg-panel shadow-pop"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-[16px] font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Fechar" className="rounded-md p-1 text-ink-3 hover:bg-hover">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-4 scroll-thin">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Btn({
  children,
  onClick,
  kind = 'ghost',
  type = 'button',
  className = '',
  disabled,
}: {
  children: ReactNode
  onClick?: () => void
  kind?: 'primary' | 'ghost' | 'danger'
  type?: 'button' | 'submit'
  className?: string
  disabled?: boolean
}) {
  const k =
    kind === 'primary'
      ? 'bg-accent text-white hover:bg-accent-strong'
      : kind === 'danger'
        ? 'bg-p-high text-white hover:opacity-90'
        : 'text-ink-2 hover:bg-hover'
  return (
    <button type={type} disabled={disabled} onClick={onClick} className={`rounded-lg px-3.5 py-1.5 text-[13.5px] font-semibold disabled:opacity-40 ${k} ${className}`}>
      {children}
    </button>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-[12.5px] font-semibold text-ink-2">{label}</span>
      {children}
    </label>
  )
}

export const inputCls =
  'w-full rounded-lg border border-line bg-bg px-3 py-1.5 outline-none focus:border-accent'

/* ---------- checkbox ---------- */

export function TaskCheckbox({
  priority,
  status,
  onToggle,
  size = 17,
  round = false,
  label,
}: {
  priority: number
  status: number
  onToggle: () => void
  size?: number
  round?: boolean
  label?: string
}) {
  const [pop, setPop] = useState(false)
  const done = status === 2
  const wont = status === -1
  const color = done || wont ? 'var(--ink-3)' : PRIORITY_COLOR[priority]
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label ?? (done ? 'Reabrir tarefa' : 'Concluir tarefa')}
      onClick={(e) => {
        e.stopPropagation()
        if (!done) setPop(true)
        onToggle()
      }}
      onAnimationEnd={() => setPop(false)}
      style={{
        width: size,
        height: size,
        borderColor: color,
        background: done ? 'var(--ink-3)' : priority && !wont ? `color-mix(in srgb, ${color} 10%, transparent)` : 'transparent',
        borderRadius: round ? 999 : 5,
      }}
      className={`flex shrink-0 items-center justify-center border-[1.6px] ${pop ? 'tick-pop' : ''}`}
    >
      {done && <Check size={size - 5} strokeWidth={3} className="text-white dark:text-bg" />}
      {wont && <X size={size - 5} strokeWidth={2.5} style={{ color }} />}
    </button>
  )
}

/* ---------- toasts ---------- */

export function Toasts() {
  const toasts = useUI((s) => s.toasts)
  const dismiss = useUI((s) => s.dismissToast)
  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2 md:bottom-6">
      {toasts.map((t) => (
        <div key={t.id} role="status" className="pointer-events-auto flex items-center gap-4 rounded-lg bg-ink px-4 py-2 text-[13.5px] text-bg shadow-pop">
          <span>{t.text}</span>
          {t.action && (
            <button
              className="font-bold text-sun"
              onClick={() => {
                t.action!()
                dismiss(t.id)
              }}
            >
              {t.actionLabel ?? 'Desfazer'}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

export const COLORS = [
  '#D9453B', '#E8793A', '#E39A2D', '#F2C14E', '#8DBA3F', '#3FA36B', '#127C77', '#2FA4B8',
  '#3C7FD6', '#5B5FD6', '#8A5CD6', '#C056B5', '#D65C8A', '#8B6B55', '#6F7B84', '#2B3A44',
]

export function ColorPicker({ value, onChange, allowNone = true }: { value?: string | null; onChange: (c: string | null) => void; allowNone?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {allowNone && (
        <button
          type="button"
          aria-label="Sem cor"
          onClick={() => onChange(null)}
          className={`h-6 w-6 rounded-full border border-line bg-bg ${!value ? 'ring-2 ring-accent ring-offset-1 ring-offset-panel' : ''}`}
        >
          <X size={12} className="mx-auto text-ink-3" />
        </button>
      )}
      {COLORS.map((c) => (
        <button
          type="button"
          key={c}
          aria-label={c}
          onClick={() => onChange(c)}
          style={{ background: c }}
          className={`h-6 w-6 rounded-full ${value?.toLowerCase() === c.toLowerCase() ? 'ring-2 ring-accent ring-offset-1 ring-offset-panel' : ''}`}
        />
      ))}
    </div>
  )
}

export function Empty({ icon, title, text }: { icon: ReactNode; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center text-ink-3">
      <div className="mb-3 text-ink-3">{icon}</div>
      <p className="font-semibold text-ink-2">{title}</p>
      {text && <p className="mt-1 max-w-xs text-[13px]">{text}</p>}
    </div>
  )
}
