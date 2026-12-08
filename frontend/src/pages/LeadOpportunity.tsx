import { useState } from 'react'
import { ArrowUpRight, Star } from 'lucide-react'
import { dimensions, evidenceKinds, localDate, priorities, qualifications, safeLink, type Opportunity, type Outreach } from './leadIntelligence'

export function SourceLink({ url, children }: { url?: string | null; children: React.ReactNode }) {
  const href = safeLink(url)
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">{children} <ArrowUpRight size={13} aria-hidden="true"/></a> : null
}

function DraftFields({ outreach, onCopy }: { outreach: Outreach; onCopy: (value: string) => void }) {
  const [draft, setDraft] = useState(outreach)
  const labels = { subject: 'Assunto do e-mail', whatsapp: 'WhatsApp', email: 'E-mail' }
  return <div className="lead-outreach">
    <p><strong>Sinal comercial</strong> {outreach.diagnosis} <SourceLink url={outreach.source}>Ver evidência</SourceLink></p>
    <p><strong>Serviço sugerido</strong> {outreach.service}. {outreach.rationale}</p>
    {(['subject', 'whatsapp', 'email'] as const).map(key => <div className="lead-copy" key={key}>
      <label>{labels[key]}
        <textarea aria-label={labels[key]} rows={key === 'subject' ? 1 : 4} value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value })}/>
      </label>
      <button type="button" className="button button-secondary" onClick={() => onCopy(draft[key])}>Copiar</button>
    </div>)}
    <p className="lead-muted">{outreach.next}</p>
  </div>
}

type Props = {
  item: Opportunity; checked: boolean; busy: boolean; allowApproach: boolean
  onSelect: () => void; onImport: () => void; onClient?: () => void; onGrowth?: () => void; onQuote?: () => void
  onFeedback: (decision: Opportunity['decision'], reason?: string) => void
  onApproach: () => void; onCopy: (value: string) => void
}

export default function LeadOpportunity({ item, checked, busy, allowApproach, onSelect, onImport, onClient, onGrowth, onQuote, onFeedback, onApproach, onCopy }: Props) {
  const [reason, setReason] = useState('')
  const [discard, setDiscard] = useState(false)
  const { data, score } = item
  const contact = data.evidence.some(evidence => evidence.kind === 'contact')
  const canDraft = Boolean(allowApproach && score && score.value >= 50 && score.priority !== 'potential')
  return <li className="lead-result" data-selected={checked || undefined}>
    <div className="lead-result-main">
      <input type="checkbox" aria-label={'Selecionar ' + data.name} checked={checked}
        disabled={busy || Boolean(item.client_id) || item.decision === 'dismissed'} onChange={onSelect}/>
      <div className="lead-result-name">
        <h3>{data.name}</h3>
        <p>{data.address || 'Endereço não encontrado'} · {data.source}</p>
        {data.activity && <p>{data.activity} · Atividade e localidade verificadas na fonte</p>}
      </div>
      <div className="lead-result-state">
        {score && <span className="lead-score" data-priority={score.priority}>{score.qualification === 'potential' ? qualifications.potential : score.value + ' · ' + (qualifications[score.qualification ?? ''] || priorities[score.priority])}</span>}
        {item.client_id && <span className="lead-score lead-imported">No CRM</span>}
      </div>
      <button type="button" className="button button-secondary lead-star" disabled={busy} aria-label={'Favoritar ' + data.name}
        aria-pressed={item.decision === 'favorite'} onClick={() => onFeedback(item.decision === 'favorite' ? null : 'favorite')}>
        <Star size={17} fill={item.decision === 'favorite' ? 'currentColor' : 'none'} aria-hidden="true"/>
      </button>
    </div>
    <details className="lead-details">
      <summary>Evidências e ações</summary>
      <div className="lead-detail-body">
        <p>Consultada em {localDate(data.checkedAt)} · <SourceLink url={data.sourceUrl}>Fonte original</SourceLink></p>
        {data.provenance?.map(row => <p key={row.source}><SourceLink url={row.url}>{row.source}</SourceLink></p>)}
        {score?.qualification === 'potential' && <p className="lead-muted">Confirme com a empresa se o serviço se aplica ao processo atual.</p>}
        <p>{data.website ? <SourceLink url={data.website}>Site informado</SourceLink> : 'Site não encontrado na fonte'} · {contact ? 'Canal registrado na fonte pelo usuário' : data.phone ? 'Telefone não verificado' : 'Canal comercial não encontrado na fonte'}</p>
        {data.phone && <p>Telefone {data.phone}</p>}
        {data.email && <p>E-mail {data.email}</p>}
        {data.evidence.length > 0 && <ul className="lead-evidence-list">{data.evidence.map((row, index) => <li key={index}>
          <strong>{evidenceKinds[row.kind]}</strong> · {row.publishedOn ? localDate(row.publishedOn) : 'Data de publicação não encontrada'}
          {row.publishedOn && (Date.parse(data.checkedAt) - Date.parse(row.publishedOn)) / 86400000 > 180 && ' · Evidência antiga'}
          <p>{row.fact}</p><SourceLink url={row.url}>Abrir evidência</SourceLink>
        </li>)}</ul>}
        {data.source === 'Pesquisa manual' && <p className="lead-muted">Fonte informada pelo usuário. A informação depende da revisão da página original.</p>}
        {score && <details>
          <summary>Como a pontuação foi calculada</summary>
          <dl className="lead-dimensions">{Object.entries(score.dimensions).map(([key, value]) => <div key={key}><dt>{dimensions[key]}</dt><dd>{value}/5</dd></div>)}</dl>
          <p className="lead-muted">A pontuação indica prioridade comercial. A compatibilidade com o serviço é uma inferência para validar.</p>
        </details>}
        {item.decision === 'dismissed' && <p className="lead-muted">Descartada · {item.reason}</p>}
        <div className="lead-actions">
          {onClient && <button type="button" className="button button-secondary" onClick={onClient}>Abrir no CRM</button>}
          {onGrowth && <button type="button" className="button button-secondary" onClick={onGrowth}>Preparar no Growth</button>}
          {onQuote && <button type="button" className="button button-secondary" onClick={onQuote}>Criar orçamento</button>}
          {!item.client_id && item.decision !== 'dismissed' && <button type="button" className="button button-secondary" disabled={busy} onClick={onImport}>Importar para o CRM</button>}
          {canDraft && !item.outreach && <button type="button" className="button button-secondary" disabled={busy} onClick={onApproach}>Gerar abordagem</button>}
          <button type="button" className="button button-secondary" disabled={busy} onClick={() => item.decision === 'dismissed' ? onFeedback(null) : setDiscard(value => !value)}>
            {item.decision === 'dismissed' ? 'Restaurar' : 'Descartar'}
          </button>
        </div>
        {discard && <form className="crm-form lead-feedback" onSubmit={event => { event.preventDefault(); onFeedback('dismissed', reason); setDiscard(false) }}>
          <label>Motivo do descarte<input required maxLength={360} value={reason} onChange={event => setReason(event.target.value)}/></label>
          <button type="submit" className="button button-secondary" disabled={busy}>Confirmar descarte</button>
        </form>}
        {item.outreach && <DraftFields key={item.outreach.email} outreach={item.outreach} onCopy={onCopy}/>}
      </div>
    </details>
  </li>
}
