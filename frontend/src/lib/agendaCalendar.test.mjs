import assert from 'node:assert/strict'
import test from 'node:test'
import { agendaDate, agendaTime, rescheduledAgendaTime, shiftAgendaDate, weekDateKeys } from './time.ts'

test('agenda dates and appointment times use São Paulo across midnight UTC', () => {
  assert.equal(agendaDate('2026-12-07T01:30:00Z'), '2026-12-06')
  assert.equal(agendaTime('2026-12-07T01:30:00Z'), '22:30')
  assert.equal(agendaTime('2026-12-07T03:00:00Z'), '00:00')
})

test('agenda weeks start on Monday and include the same Sunday after a year boundary', () => {
  assert.deepEqual(weekDateKeys('2027-01-03'), [
    '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
  ])
  assert.equal(shiftAgendaDate('2026-12-31', 7), '2027-01-07')
  assert.equal(shiftAgendaDate('2028-03-01', -1), '2028-02-29')
})

test('dragging to another day keeps the appointment time and precision', () => {
  assert.equal(rescheduledAgendaTime('2026-12-07T01:30:12.345Z', '2026-12-08'), '2026-12-09T01:30:12.345Z')
})