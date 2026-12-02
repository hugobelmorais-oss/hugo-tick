import { CalendarDays, Flag, Hash, Inbox, Plus, Repeat } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { addTask } from '../db/ops'
import { useSettings } from '../db/settings'
import type { Priority, Task } from '../db/types'
import { useCtx } from '../hooks/data'
import { formatTaskWhen } from '../lib/dates'
import { parseQuickAdd } from '../lib/parse'
import { describeRepeat } from '../lib/recurrence'
import { PRIORITY_COLOR } from '../lib/views'
import { useUI } from '../store/ui'
import { DatePickerPanel, dateValueOf, listLabel, listMenuItems, priorityItems, TagPicker } from './pickers'
import { MenuList, Popover, usePopover } from './ui'
import { useFolders } from '../hooks/data'

export function QuickAdd({
  defaults,
  placeholder,
  compact = false,
  focusTick,
  onCreated,
}: {
  defaults: Partial<Task>
  placeholder?: string
  compact?: boolean
  focusTick?: number
  onCreated?: (t: Task) => void
}) {
  const ctx = useCtx()
  const folders = useFolders()
  const settings = useSettings()
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  const [manual, setManual] = useState<Partial<Task>>({})
  const inputRef = useRef<HTMLInputElement>(null)
  const datePop = usePopover()
  const prioPop = usePopover()
  const listPop = usePopover()
  const tagPop = usePopover()

  useEffect(() => {
    if (focusTick) inputRef.current?.focus()
  }, [focusTick])

  const parsed = parseQuickAdd(text, {
    today: ctx.today,
    lists: ctx.lists.filter((l) => !l.archived),
    enabled: settings.smartRecognition,
    removeText: settings.removeRecognizedText,
  })

  const merged: Partial<Task> = {
    ...defaults,
    ...manual,
    ...(parsed.date ? { date: parsed.date } : {}),
    ...(parsed.time !== undefined ? { time: parsed.time } : {}),
    ...(parsed.endTime ? { endTime: parsed.endTime, endDate: parsed.date ?? manual.date ?? defaults.date } : {}),
    ...(parsed.repeat ? { repeat: parsed.repeat } : {}),
    ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
    ...(parsed.listId ? { listId: parsed.listId, sectionId: null } : {}),
    tags: Array.from(new Set([...(defaults.tags ?? []), ...(manual.tags ?? []), ...parsed.tags])),
  }
  const list = ctx.lists.find((l) => l.id === (merged.listId ?? settings.defaultListId)) ?? ctx.lists.find((l) => l.id === 'inbox')
  const isNote = merged.kind === 'note' || list?.kind === 'note'

  const submit = async () => {
    const title = parsed.title.trim()
    if (!title) return
    const reminders =
      merged.reminders ??
      (merged.date && settings.defaultReminder !== null ? [merged.time ? settings.defaultReminder : 540] : [])
    const payload = { ...merged, title, listId: list?.id ?? 'inbox', kind: isNote ? ('note' as const) : ('task' as const), reminders }
    setText('')
    setManual({})
    const t = await addTask(payload)
    onCreated?.(t)
  }

  const chip = 'flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] hover:bg-hover'
  return (
    <div
      className={`rounded-xl border bg-bg transition-colors ${focused ? 'border-accent' : 'border-line'} ${compact ? '' : 'mb-2'}`}
    >
      <div className="flex items-center gap-2 px-3">
        <Plus size={17} className={focused ? 'text-accent' : 'text-ink-3'} />
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit()
            if (e.key === 'Escape') {
              setText('')
              inputRef.current?.blur()
            }
          }}
          placeholder={placeholder ?? `Adicionar ${isNote ? 'nota' : 'tarefa'} em “${listLabel(list)}”`}
          aria-label="Adicionar tarefa"
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-3 ${compact ? 'py-2' : 'py-2.5'}`}
        />
        {(focused || text) && (
          <div className="flex items-center text-ink-3">
            <button title="Data" aria-label="Data" onMouseDown={(e) => e.preventDefault()} onClick={datePop.toggle} className="rounded p-1 hover:bg-hover">
              <CalendarDays size={16} className={merged.date ? 'text-accent' : ''} />
            </button>
            <button title="Prioridade" aria-label="Prioridade" onMouseDown={(e) => e.preventDefault()} onClick={prioPop.toggle} className="rounded p-1 hover:bg-hover">
              <Flag size={16} style={{ color: merged.priority ? PRIORITY_COLOR[merged.priority] : undefined }} />
            </button>
            <button title="Etiquetas" aria-label="Etiquetas" onMouseDown={(e) => e.preventDefault()} onClick={tagPop.toggle} className="rounded p-1 hover:bg-hover">
              <Hash size={16} />
            </button>
            <button title="Lista" aria-label="Lista" onMouseDown={(e) => e.preventDefault()} onClick={listPop.toggle} className="rounded p-1 hover:bg-hover">
              <Inbox size={16} />
            </button>
          </div>
        )}
      </div>
      {text && (merged.date || merged.repeat || merged.tags?.length || merged.priority || parsed.listId) ? (
        <div className="flex flex-wrap gap-1 border-t border-line px-3 py-1.5 text-ink-2">
          {merged.date && (
            <span className={`${chip} bg-accent-soft text-accent`}>
              <CalendarDays size={12} /> {formatTaskWhen(merged, settings.timeFormat)}
            </span>
          )}
          {merged.repeat && (
            <span className={`${chip} bg-accent-soft text-accent`}>
              <Repeat size={12} /> {describeRepeat(merged.repeat)}
            </span>
          )}
          {!!merged.priority && (
            <span className={chip} style={{ color: PRIORITY_COLOR[merged.priority] }}>
              <Flag size={12} /> {({ 5: 'Alta', 3: 'Média', 1: 'Baixa' } as Record<number, string>)[merged.priority]}
            </span>
          )}
          {merged.tags?.map((t) => (
            <span key={t} className={chip}>#{t}</span>
          ))}
          {parsed.listId && <span className={chip}>~{listLabel(list)}</span>}
        </div>
      ) : null}

      {datePop.open && (
        <Popover anchor={datePop.anchor} onClose={datePop.close} align="end">
          <DatePickerPanel
            initial={dateValueOf(merged)}
            onCancel={datePop.close}
            onDone={(v) => {
              setManual({ ...manual, ...v })
              datePop.close()
              inputRef.current?.focus()
            }}
          />
        </Popover>
      )}
      {prioPop.open && (
        <Popover anchor={prioPop.anchor} onClose={prioPop.close} align="end">
          <MenuList items={priorityItems(merged.priority ?? 0, (p: Priority) => setManual({ ...manual, priority: p }))} onClose={prioPop.close} />
        </Popover>
      )}
      {tagPop.open && (
        <Popover anchor={tagPop.anchor} onClose={tagPop.close} align="end">
          <TagPicker tags={ctx.tags} value={manual.tags ?? []} onChange={(tags) => setManual({ ...manual, tags })} />
        </Popover>
      )}
      {listPop.open && (
        <Popover anchor={listPop.anchor} onClose={listPop.close} align="end">
          <MenuList
            items={listMenuItems(ctx.lists, folders, list?.id, (id) => setManual({ ...manual, listId: id, sectionId: null }))}
            onClose={listPop.close}
          />
        </Popover>
      )}
    </div>
  )
}

export function useQuickAddFocus() {
  return useUI((s) => s.quickAddFocusTick)
}
