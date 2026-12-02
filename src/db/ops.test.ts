import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db, ensureSeed } from './db'
import { addTask, completeTask, renameTag, trashTask } from './ops'
import { describeRepeat, nextOccurrence } from '../lib/recurrence'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await ensureSeed()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 2, 10, 0))
})

describe('recurrence', () => {
  it('computes next occurrences', () => {
    expect(nextOccurrence('RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO', '2026-12-07', '2026-12-07')).toBe('2026-12-14')
    expect(nextOccurrence('RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=31', '2026-12-31', '2026-12-31')).toBe('2027-01-31')
    expect(nextOccurrence('RRULE:FREQ=DAILY;INTERVAL=1;TT_SKIP=HOLIDAY', '2026-12-02', '2026-12-02')).toBe('2026-12-03')
    expect(nextOccurrence('RRULE:FREQ=DAILY;COUNT=2', '2026-12-01', '2026-12-02')).toBeNull()
  })

  it('describes rules in Portuguese', () => {
    expect(describeRepeat('RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR')).toBe('Dias úteis')
    expect(describeRepeat('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE')).toBe('A cada 2 semanas (seg, qua)')
    expect(describeRepeat('RRULE:FREQ=MONTHLY;BYMONTHDAY=5')).toBe('Mensalmente, dia 5')
  })
})

describe('task ops', () => {
  it('completing a recurring task logs a copy and moves the original', async () => {
    const t = await addTask({
      title: 'Aula',
      date: '2026-12-02',
      repeat: 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=WE',
      items: [{ id: 'i', title: 'slides', done: true, sortOrder: 0 }],
    })
    const { next } = await completeTask(t)
    expect(next).toBe('2026-12-09')
    const all = await db.tasks.toArray()
    expect(all).toHaveLength(2)
    const orig = all.find((x) => x.id === t.id)!
    expect(orig.status).toBe(0)
    expect(orig.date).toBe('2026-12-09')
    expect(orig.items[0].done).toBe(false)
    const done = all.find((x) => x.id !== t.id)!
    expect(done.status).toBe(2)
    expect(done.repeat).toBeNull()
  })

  it('completing a parent completes its subtasks', async () => {
    const parent = await addTask({ title: 'Projeto' })
    await addTask({ title: 'Parte 1', parentId: parent.id })
    await completeTask(parent)
    const all = await db.tasks.toArray()
    expect(all.every((x) => x.status === 2)).toBe(true)
  })

  it('trash and tag rename/merge', async () => {
    const a = await addTask({ title: 'A', tags: ['reuniao'] })
    await addTask({ title: 'B', tags: ['reunião', 'reuniao'] })
    await renameTag('reuniao', 'reunião')
    const all = await db.tasks.toArray()
    expect(all.map((x) => x.tags)).toEqual([['reunião'], ['reunião']])
    expect(await db.tags.get('reuniao')).toBeUndefined()
    await trashTask(a.id)
    expect((await db.tasks.get(a.id))!.deleted).toBe(1)
  })
})
