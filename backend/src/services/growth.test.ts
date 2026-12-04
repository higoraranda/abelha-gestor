import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { existsSync } from 'node:fs'

test('Growth inicia cadência no envio e suspende próximos contatos após resposta', async () => {
  assert.ok(existsSync('dist/services/growth.js'), 'O serviço de cadência ainda não existe')
  const { advanceSequence } = require('./growth')
  const at = '2026-12-01T15:00:00.000Z'
  const waiting = { status: 'waiting', step: 0, offsets: [0, 3, 7, 14], startedAt: null, dueAt: null }
  assert.deepEqual(advanceSequence(waiting, 'sent', at), {
    ...waiting, status: 'active', startedAt: at, step: 1, dueAt: '2026-12-04T15:00:00.000Z',
  })
  const answered = advanceSequence(advanceSequence(waiting, 'sent', at), 'reply', at)
  assert.equal(answered.status, 'review')
  assert.equal(answered.dueAt, null)
  assert.throws(() => advanceSequence(answered, 'sent', at), /retome/i)
})
