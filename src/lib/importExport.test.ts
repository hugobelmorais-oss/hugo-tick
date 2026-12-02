import { describe, expect, it } from 'vitest'
import { convertBundle, convertTask, parseTrigger, type TTBundle } from './importExport'

const ctx = { tz: 'America/Recife', inboxIds: new Set(['inbox', 'inbox123']), projectIds: new Set(['p1']) }

describe('TickTick conversion', () => {
  it('parses reminder triggers', () => {
    expect(parseTrigger('TRIGGER:PT0S')).toBe(0)
    expect(parseTrigger('TRIGGER:-PT30M')).toBe(-30)
    expect(parseTrigger('TRIGGER:-PT1H')).toBe(-60)
    expect(parseTrigger('TRIGGER:-P1D')).toBe(-1440)
    expect(parseTrigger('TRIGGER:P0DT9H0M0S')).toBe(540)
    expect(parseTrigger('TRIGGER:-P0DT15H0M0S')).toBe(-900)
  })

  it('converts a timed range in the user time zone', () => {
    const t = convertTask(
      {
        id: 'a',
        projectId: 'p1',
        title: 'Reunião',
        startDate: '2021-10-21T13:30:00-0300',
        dueDate: '2021-10-21T15:30:00-0300',
        timeZone: 'America/Recife',
        isAllDay: false,
        priority: 5,
        reminders: ['TRIGGER:PT0S', 'TRIGGER:-PT30M'],
        status: 2,
        completedTime: '2021-10-21T12:33:19-0300',
        columnId: 'c1',
        kind: 'CHECKLIST',
        desc: 'pauta',
        items: [{ id: 'i1', title: 'x', status: 1, sortOrder: 3 }],
      },
      ctx,
    )
    expect(t.date).toBe('2021-10-21')
    expect(t.time).toBe('13:30')
    expect(t.endDate).toBe('2021-10-21')
    expect(t.endTime).toBe('15:30')
    expect(t.reminders).toEqual([0, -30])
    expect(t.status).toBe(2)
    expect(t.kind).toBe('checklist')
    expect(t.content).toBe('pauta')
    expect(t.items[0].done).toBe(true)
    expect(t.sectionId).toBe('c1')
  })

  it('converts all-day dates from UTC storage and exclusive end', () => {
    const single = convertTask({ id: 'b', projectId: 'inbox123', startDate: '2026-12-02T03:00:00.000+0000', dueDate: '2026-12-02T03:00:00.000+0000', isAllDay: true, timeZone: 'America/Recife' }, ctx)
    expect(single.listId).toBe('inbox')
    expect(single.date).toBe('2026-12-02')
    expect(single.time).toBeNull()
    expect(single.endDate).toBeNull()
    const range = convertTask({ id: 'c', projectId: 'p1', startDate: '2026-12-02T00:00:00-0300', dueDate: '2026-12-05T00:00:00-0300', isAllDay: true, timeZone: 'America/Recife' }, ctx)
    expect(range.date).toBe('2026-12-02')
    expect(range.endDate).toBe('2026-12-04')
  })

  it('extracts embedded attachments from content', () => {
    const n = convertTask({ id: 'd', projectId: 'p1', kind: 'NOTE', content: 'Veja:\n![file](6293a5e8002eb145cb444a8f/Arquivo%20X.pdf)\n![image](6293a5e8002eb145cb444a90/foto.png)' }, ctx)
    expect(n.kind).toBe('note')
    expect(n.content).toBe('Veja:')
    expect(n.attachments.map((a) => a.name)).toEqual(['Arquivo X.pdf', 'foto.png'])
  })

  it('converts a whole bundle and creates missing tags', () => {
    const b: TTBundle = {
      format: 'hugo-tick/ticktick-raw@1',
      inboxIds: ['inbox123'],
      groups: [{ id: 'g1', name: 'Trabalho' }],
      projects: [{ id: 'p1', name: '📚Aulas', groupId: 'g1', kind: 'TASK', viewMode: 'kanban' }],
      columns: [{ id: 'c1', projectId: 'p1', name: 'A fazer', sortOrder: 1 }],
      tags: [{ name: 'Aula', color: '#ff0000' }],
      tasks: [{ id: 't1', projectId: 'p1', title: 'x', tags: ['aula', 'nova'] }],
      countdowns: [{ id: 'k', name: 'Ano novo', date: 20270101, type: 1, repeatFlag: 'RRULE:FREQ=YEARLY;INTERVAL=1' }],
      focus: [{ id: 'f', _type: 0, startTime: '2021-10-29T19:39:47+0000', endTime: '2021-10-29T20:04:47+0000', duration: 1500017, tasks: [{ taskId: 't1' }] }],
    }
    const c = convertBundle(b)
    expect(c.lists[0].viewMode).toBe('kanban')
    expect(c.lists[0].folderId).toBe('g1')
    expect(c.tags.map((t) => t.name).sort()).toEqual(['aula', 'nova'])
    expect(c.countdowns[0].date).toBe('2027-01-01')
    expect(c.focus[0].duration).toBe(1500)
    expect(c.focus[0].taskId).toBe('t1')
  })
})
