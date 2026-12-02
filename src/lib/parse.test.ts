import { describe, expect, it } from 'vitest'
import { parseQuickAdd } from './parse'

// 2026-12-02 is a Wednesday
const today = '2026-12-02'
const lists = [
  { id: 'l1', name: '💬Ppgdh Gole' },
  { id: 'l2', name: '📚Aulas' },
]
const p = (s: string, removeText = true) => parseQuickAdd(s, { today, lists, enabled: true, removeText })

describe('parseQuickAdd', () => {
  it('parses relative day and time', () => {
    const r = p('Reunião amanhã às 15h')
    expect(r.date).toBe('2026-12-03')
    expect(r.time).toBe('15:00')
    expect(r.title).toBe('Reunião')
  })

  it('parses weekday, tags, priority and list', () => {
    const r = p('Enviar parecer sexta #ppgdh #prazo !alta ~aulas')
    expect(r.date).toBe('2026-12-04')
    expect(r.tags).toEqual(['ppgdh', 'prazo'])
    expect(r.priority).toBe(5)
    expect(r.listId).toBe('l2')
    expect(r.title).toBe('Enviar parecer')
  })

  it('parses numeric and written dates', () => {
    expect(p('Banca 15/12').date).toBe('2026-12-15')
    expect(p('Evento 10 de março').date).toBe('2027-03-10')
    expect(p('Pagar dia 5').date).toBe('2026-12-05')
    expect(p('Pagar dia 1').date).toBe('2027-01-01')
    expect(p('Revisar em 3 dias').date).toBe('2026-12-05')
  })

  it('parses repeats', () => {
    const r = p('Aula toda segunda 8h')
    expect(r.repeat).toBe('RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO')
    expect(r.date).toBe('2026-12-07')
    expect(r.time).toBe('08:00')
    expect(p('Ler artigos todo dia').repeat).toBe('RRULE:FREQ=DAILY;INTERVAL=1')
    expect(p('Relatório mensalmente').repeat).toBe('RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=2')
  })

  it('parses time ranges', () => {
    const r = p('Orientação hoje 14h-16h')
    expect(r.date).toBe(today)
    expect(r.time).toBe('14:00')
    expect(r.endTime).toBe('16:00')
  })

  it('keeps date text when removal is off but still strips tags', () => {
    const r = p('Ligar amanhã #casa', false)
    expect(r.date).toBe('2026-12-03')
    expect(r.title).toBe('Ligar amanhã')
  })

  it('does not treat plain numbers as time', () => {
    const r = p('Ler capítulo 3 do livro')
    expect(r.time).toBeUndefined()
    expect(r.date).toBeUndefined()
  })
})
