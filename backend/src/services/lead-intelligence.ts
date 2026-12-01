import { date, hash, InputError, integer, overpassQuery, publicUrl, resolveLeadNiche, text } from './personal'

export const skillLevels = { quick: 5, standard: 10, deep: 20 }
const signals = { request: 5, pain: 4, workaround: 3, change: 2, identity: 0, contact: 0 }
type Signal = keyof typeof signals
type Evidence = { kind: Signal; url: string; fact: string; publishedOn: string | null }
export type Opportunity = {
  name: string; address: string; website: string | null; source: 'Pesquisa manual' | 'OpenStreetMap' | 'Geoapify' | 'Exa'
  sourceKey: string; sourceUrl: string; checkedAt: string; evidence: Evidence[]
  provenance?: { source: 'Geoapify' | 'Exa'; url: string }[]
  confidence?: 'mapped' | 'verified'
  activity?: string
  phone?: string | null; email?: string | null
}

export function searchInput(value: Record<string, unknown>) {
  const mode = value?.mode
  if (mode !== 'local' && mode !== 'smart') throw new InputError('Escolha um modo de busca.')
  const niche = text(value.niche, 80)
  resolveLeadNiche(niche)
  const city = text(value.city ?? '', 80, true)
  const state = text(value.state ?? '', 2, mode === 'smart').toUpperCase()
  if(state && !/^(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(state))throw new InputError('Informe uma UF brasileira válida.')
  const location = [city, state].filter(Boolean).join(', ')
  if (city) overpassQuery(niche, location, 1)
  const region = text(value.region ?? '', 120, true)
  if(region && !/^[\p{L}\p{M}\p{N} .,'’()/-]+$/u.test(region))throw new InputError('Informe uma região válida.')
  if(mode==='local'&&!city&&!region)throw new InputError('Informe uma cidade ou região.')
  const level = mode === 'local' ? 'deep' : value.level
  if (typeof level !== 'string' || !Object.hasOwn(skillLevels, level)) throw new InputError('Escolha um nível de pesquisa.')
  const service = mode === 'smart' ? text(value.service, 120) : ''
  return {
    mode, niche, city, state, region, level,
    limit: integer(value.limit, 1, skillLevels[level as keyof typeof skillLevels]),
    service, product: text(value.product ?? '', 600, true), profile: text(value.profile ?? '', 600, true),
    needs: text(value.needs ?? '', 600, true), preferences: text(value.preferences ?? '', 600, true),
    onlyContact: value.onlyContact === true, newOnly: value.newOnly === true,
  } as const
}
export type SearchInput = ReturnType<typeof searchInput>

export function businessUrl(value: unknown, optional = false) {
  if (typeof value !== 'string') throw new InputError('Informe a URL original da fonte.')
  const url = publicUrl(text(value, 1000, optional), optional)
  if (!url) return null
  const parsed = new URL(url)
  if (parsed.hostname.endsWith('.') || /\.(?:test|invalid|onion|home|lan)$/.test(parsed.hostname)) {
    throw new InputError('Use um link público da fonte original.')
  }
  if ([...parsed.searchParams.keys()].some(key => /^(?:password|token|key|api[_-]?key|access[_-]?token|auth|signature|sig)$/i.test(key))) {
    throw new InputError('Use uma URL pública sem parâmetros de autenticação.')
  }
  parsed.hash = ''
  return parsed.href
}

export function manualLead(value: Record<string, unknown>, now = new Date()): Opportunity {
  if (!Array.isArray(value.evidence) || value.evidence.length < 1 || value.evidence.length > 8) {
    throw new InputError('Registre de uma a oito evidências públicas.')
  }
  const evidence = value.evidence.map((row: Partial<Evidence> | null): Evidence => {
    if (!row || typeof row.kind !== 'string' || !Object.hasOwn(signals, row.kind)) throw new InputError('Tipo de evidência inválido.')
    const publishedOn = row.publishedOn ? date(row.publishedOn) : null
    if (publishedOn && publishedOn > now.toISOString().slice(0, 10)) throw new InputError('A data da evidência está no futuro.')
    return { kind: row.kind, url: businessUrl(row.url)!, fact: text(row.fact, 360), publishedOn }
  })
  const name = text(value.name, 160)
  const sourceUrl = evidence[0].url
  const address = text(value.address ?? '', 200, true)
  const website = businessUrl(value.website ?? '', true)
  const contact = evidence.some(item => item.kind === 'contact')
  const phone = contact ? text(value.phone ?? '', 30, true).replace(/[\s()+-]/g, '') : ''
  const email = contact ? text(value.email ?? '', 160, true).toLowerCase() : ''
  if ((phone && !/^\d{8,15}$/.test(phone)) || (email && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))) {
    throw new InputError('Informe somente contatos comerciais válidos publicados na fonte.')
  }
  return { name, address, website, phone, email, evidence, source: 'Pesquisa manual', sourceUrl, sourceKey: hash(normalized(name) + '|' + normalized(address) + '|' + sourceUrl), checkedAt: now.toISOString() }
}

const normalized = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')
export const searchScope = ({ mode, niche, city, state, region, service, product }: SearchInput) =>
  hash(JSON.stringify([mode, niche, city, state, region, service, product].map(normalized)))

export const commercialBrand = (name:string)=>normalized(name).replace(/\b(?:restaurantes?|cafeterias?|cafe|e)\b/g,'').replace(/[^a-z0-9]/g,'')
export const commercialStreet = (address:string)=>normalized(address).match(/\b(?:rua|avenida|av\.?|alameda|travessa)\s+[a-z0-9 ]{3,70},?\s+(\d{1,6})\b/)?.[0]
export const commercialUnit = (address:string)=>commercialStreet(address)?.replace(/^av\.?\s/,'avenida ').replace(/[^a-z0-9]/g,'')

export function legacyLeadIdentity(lead: Opportunity, location: Pick<SearchInput, 'city' | 'state' | 'region'>) {
  const where = normalized([location.city, location.state, location.region].join(' '))
  const address = normalized(lead.address)
  const domain = lead.website && new URL(lead.website).hostname.replace(/^www\./, '')
  if (where && address && /\d/.test(address)) return hash(JSON.stringify([normalized(lead.name), where, address]))
  if (where && domain) return hash(JSON.stringify([normalized(lead.name), where, domain]))
  return hash(JSON.stringify([lead.source, lead.sourceKey]))
}

export function leadIdentity(lead: Opportunity, location: Pick<SearchInput, 'city' | 'state' | 'region'>) {
  const unit=commercialUnit(lead.address)
  if((lead.source==='Geoapify'||lead.source==='Exa')&&lead.website&&location.city&&location.state&&unit) {
    const host=new URL(lead.website).hostname.replace(/^www\./,'')
    return hash(JSON.stringify([host,commercialBrand(lead.name),normalized(location.city),normalized(location.state),unit]))
  }
  return legacyLeadIdentity(lead,location)
}

function daysOld(item: Evidence, now: Date) {
  return item.publishedOn ? Math.floor((now.valueOf() - Date.parse(item.publishedOn)) / 86_400_000) : Infinity
}

export function scoreLead(lead: Opportunity, service: string, now = new Date()) {
  const relevant = lead.evidence.filter(item => signals[item.kind] > 0)
  const fresh = relevant.filter(item => daysOld(item, now) <= 180)
  const freshSignals = new Set(fresh.map(item => new URL(item.url).hostname.replace(/^www\./, '')))
  const distinct = new Set(lead.evidence.map(item => item.url))
  const terms = (value:string) => normalized(value).split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>2).map(word=>word.replace(/s$/,''))
  const serviceTerms = terms(service)
  const directFit = relevant.some(item => {
    const observed = new Set(terms(item.fact))
    return serviceTerms.some(term => observed.has(term))
  })
  const dimensions = {
    problem: Math.max(0, ...relevant.map(item => Math.min(signals[item.kind], daysOld(item, now) <= 365 ? 5 : 2))),
    fit: directFit ? (freshSignals.size > 1 ? 5 : 3) : service ? 1 : 0,
    timing: fresh.filter(item => daysOld(item, now) <= 30).length > 1 && freshSignals.size > 1 ? 5
      : fresh.some(item => daysOld(item, now) <= 30) ? 4 : fresh.length ? 2 : 0,
    contact: lead.evidence.some(item => item.kind === 'contact') ? (lead.email || lead.phone ? 5 : 3) : 0,
    evidence: freshSignals.size > 1 ? 5 : fresh.length && distinct.size > 1 ? 3 : distinct.size ? 1 : 0,
  }
  const value = dimensions.problem * 5 + dimensions.fit * 5 + dimensions.timing * 4 + dimensions.contact * 3 + dimensions.evidence * 3
  const priority = !directFit ? 'potential' : value >= 80 ? 'high' : value >= 65 ? 'promising' : value >= 50 ? 'investigate' : 'excluded'
  const matching = fresh.filter(item=>terms(item.fact).some(term=>serviceTerms.includes(term)))
  const qualification = !matching.length ? 'potential' : matching.some(item=>item.kind==='request') ? 'demand' : 'observable'
  return { value, dimensions, priority, qualification }
}

export function approach(lead: Opportunity, service: string, now = new Date()) {
  const score = scoreLead(lead, service, now)
  const signal = lead.evidence.find(item => signals[item.kind] > 0 && daysOld(item, now) <= 180)
  if (!signal || score.value < 50 || score.priority === 'potential') {
    throw new InputError('Registre evidência comercial recente e um serviço compatível para gerar a abordagem.', 422)
  }
  const opener = 'Vi esta informação publicada sobre ' + lead.name + '. ' + signal.fact
  const ask = 'Faz sentido conversar sobre como ' + service + ' poderia ajudar nesse contexto?'
  return {
    diagnosis: signal.fact, service, rationale: 'A evidência indica um contexto para avaliar ' + service + ' com a empresa.',
    source: signal.url, subject: service.toLocaleLowerCase('pt-BR') + ' na ' + lead.name,
    whatsapp: 'Oi! ' + opener + ' ' + ask,
    email: 'Olá, equipe da ' + lead.name + ',\n\n' + opener + '\n\n' + ask,
    next: 'Confira a fonte e o canal comercial antes de iniciar uma conversa.',
  }
}
