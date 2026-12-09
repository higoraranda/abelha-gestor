import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

test('web-only worker retires on activation and deletes only legacy Abelha caches', async () => {
  const handlers = new Map()
  const calls = []
  const self = {
    addEventListener: (event, callback) => handlers.set(event, callback),
    skipWaiting: async () => calls.push('skipWaiting'),
    clients: { claim: async () => calls.push('claim') },
    registration: { unregister: async () => calls.push('unregister') },
  }
  const caches = {
    keys: async () => ['abelha-shell-old', 'abelha-shell-new', 'another-app'],
    delete: async key => calls.push(key),
  }
  vm.runInNewContext(await readFile(new URL('../../pwa/retire.js', import.meta.url), 'utf8'), { self, caches })
  async function dispatch(event) {
    let finished
    handlers.get(event)({ waitUntil: promise => { finished = promise } })
    await finished
  }
  await dispatch('install')
  await dispatch('activate')
  assert.deepEqual(calls, ['skipWaiting', 'abelha-shell-old', 'abelha-shell-new', 'claim', 'unregister'])
  assert.equal(handlers.has('fetch'), false)
  assert.equal(handlers.has('push'), false)
})
