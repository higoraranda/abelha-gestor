import { InputError } from './personal'
import { calculateQuote, parseQuoteModel } from './quote-model'

type Totals = ReturnType<typeof calculateQuote>
type Snapshot = { title:string; briefing:string; client_name:string; quote:Totals; quantities:Record<string,number>; approved_at?:string|null; refused_at?:string|null; terms?:string }
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'})
const brl=(cents:number)=>money.format(cents/100)

export function parseProposal(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Informe os dados do orçamento.')
  const body=input as Record<string,unknown>
  if(Object.keys(body).some(key=>!['clientId','title','briefing','model','quantities','terms'].includes(key))) throw new InputError('Campo inválido no orçamento.')
  function read(key:string,max:number,label:string){
    const value=typeof body[key]==='string'?body[key].trim():''
    if(!value||value.length>max||value.includes(String.fromCharCode(0)))throw new InputError(label+' precisa ter de 1 a '+max+' caracteres.')
    return value
  }
  const terms=typeof body.terms==='string'?body.terms.trim():''
  if(body.terms!==undefined && (typeof body.terms!=='string'||terms.length>2000||terms.includes(String.fromCharCode(0)))) throw new InputError('As condições comerciais devem ter até 2.000 caracteres.')
  const model=parseQuoteModel(body.model)
  const quantities=body.quantities??{}
  const quote=calculateQuote(model,quantities)
  return {terms,title:read('title',100,'O título'),briefing:read('briefing',5000,'O briefing'),model,quantities:quantities as Record<string,number>,quote}
}

export function proposalText({title,briefing,client_name,quote,quantities,terms}:Snapshot){
  const lines=quote.lines.filter(item=>(quantities[item.id]??0)>0).map(item=>'- '+item.label+': '+brl(item.amountCents)+(item.period==='monthly'?' / mês':''))
  return ['PROPOSTA | '+title,'Cliente: '+client_name,'Escopo solicitado:\n'+briefing,
    ...(lines.length?['Itens:\n'+lines.join('\n')]:[]),
    'Investimento único: '+brl(quote.oneTimeCents),'Mensalidade: '+brl(quote.monthlyCents),
    ...(quote.discountCents?['Desconto sobre a cobrança única: '+brl(quote.discountCents)]:[]),
    ...(terms?['Condições comerciais:\n'+terms]:[]),
    'Próxima etapa: confirme o escopo antes do início da contratação.'].join('\n\n')
}
