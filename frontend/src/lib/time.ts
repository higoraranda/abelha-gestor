export const APP_TIME_ZONE = 'America/Sao_Paulo'
// Interpreta o campo civil no fuso do produto, independentemente do fuso do computador.
export function localDateTimeToIso(value:string):string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Informe uma data e horário válidos.')
  const [year,month,day,hour,minute]=value.split(/[-T:]/).map(Number)
  const civil=Date.UTC(year,month-1,day,hour,minute)
  if(month<1||month>12||hour>23||minute>59||new Date(civil).toISOString().slice(0,10)!==value.slice(0,10)) throw new Error('Informe uma data e horário válidos.')
  const formatter=new Intl.DateTimeFormat('en-US',{timeZone:APP_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  let timestamp=civil
  for(let i=0;i<3;i++) {const parts=Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(p=>[p.type,p.value]));const represented=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute));timestamp+=civil-represented}
  return new Date(timestamp).toISOString()
}

const dayInSaoPaulo = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
})
const timeInSaoPaulo = new Intl.DateTimeFormat('pt-BR', {
  timeZone: APP_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function agendaDate(instant: string | Date) {
  const parts = dayInSaoPaulo.formatToParts(typeof instant === 'string' ? new Date(instant) : instant)
  const { year, month, day } = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return year + '-' + month + '-' + day
}

export function agendaTime(instant: string) {
  const parts = timeInSaoPaulo.formatToParts(new Date(instant))
  const { hour, minute } = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return hour + ':' + minute
}

export function rescheduledAgendaTime(instant: string, day: string) {
  const original = new Date(instant)
  const updated = new Date(localDateTimeToIso(day + 'T' + agendaTime(instant)))
  updated.setUTCSeconds(original.getUTCSeconds(), original.getUTCMilliseconds())
  return updated.toISOString()
}

export function shiftAgendaDate(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function weekDateKeys(day: string) {
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay()
  const mondayOffset = (weekday + 6) % 7
  return Array.from({ length: 7 }, (_, index) => shiftAgendaDate(day, index - mondayOffset))
}