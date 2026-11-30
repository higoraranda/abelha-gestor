import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { approach, manualLead, scoreLead, searchInput } from './lead-intelligence'

const now = new Date('2026-11-29T15:00:00Z')
const observation = { kind: 'request', url: 'https://empresa.example.com/novidades', fact: 'A empresa publicou uma solicitação de integração.', publishedOn: '2026-11-23' }
const body = { name: 'Empresa de ensaio', website: 'https://empresa.example.com', evidence: [observation, { ...observation, kind: 'contact', url: 'https://empresa.example.com/contato', fact: 'Página de atendimento comercial.' }] }

test('qualifica por sinais datados e calcula prioridades com pesos do servidor', () => {
  const lead = manualLead(body, now)
  const score = scoreLead(lead, 'Integração', now)
  assert.deepEqual(score.dimensions, { problem: 5, fit: 3, timing: 4, contact: 3, evidence: 3 })
  assert.equal(score.value, 74)
  assert.equal(score.priority, 'promising')
  assert.equal(approach(lead, 'Integração', now).subject, 'integração na Empresa de ensaio')
})

test('sem sinal e serviço, fica fora da lista principal mesmo com evidência de contato', () => {
  const lead = manualLead({ ...body, score: 100, evidence: [body.evidence[1]] }, now)
  assert.equal(scoreLead(lead, '', now).priority, 'potential')
  assert.throws(() => approach(lead, 'Integração', now), /evidência/i)
})

test('evidências desatualizadas ou sem data perdem pontos, sem inferir ausência de canal', () => {
  const current = scoreLead(manualLead(body, now), 'Integração', now)
  for (const publishedOn of ['', '2024-01-01']) {
    const score = scoreLead(manualLead({ ...body, evidence: [{ ...observation, publishedOn }] }, now), 'Integração', now)
    assert.ok(score.value < current.value)
    assert.equal(score.dimensions.timing, 0)
    assert.equal(score.dimensions.contact, 0)
  }
})

test('valida HTTPS, datas e teto de resultados conforme o nível', () => {
  assert.throws(() => manualLead({ ...body, evidence: [{ ...observation, url: 'https://localhost/observacao' }] }, now))
  assert.throws(() => manualLead({ ...body, evidence: [{ ...observation, publishedOn: '2027-01-01' }] }, now))
  assert.throws(() => searchInput({ mode: 'smart', niche: 'Energia solar', city: 'Campinas', state: 'SP', service: 'CRM', level: 'quick', limit: 6 }))
  assert.equal(searchInput({ mode: 'local', niche: 'Energia solar', city: 'Campinas', state: 'sp', limit: 5 }).city, 'Campinas')
})
