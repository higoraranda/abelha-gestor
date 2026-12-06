import type { Database } from './platform-db'
import type { Scope } from '../routes/personal'

const localDay = "(statement_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date"

function dailyEntry(org: string, user: string, day: string) {
  return `EXISTS (SELECT 1 FROM personal_invoice_entries e
    WHERE e.organization_id=${org} AND e.user_id=${user} AND e.recorded_on=${day})`
}

export const invoiceNoticePending = `(n.event_key NOT LIKE 'invoice-reminder:%' OR
  (n.event_key='invoice-reminder:'||${localDay}::text
    AND NOT ${dailyEntry('n.organization_id','n.user_id',localDay)}))`

export async function invoiceRecorded(db: Database, { org, user }: Scope, day: string) {
  const [row] = await db.query<{ recorded: boolean }>(
    `SELECT ${dailyEntry('$1','$2','$3::date')} AS recorded`, [org,user,day])
  return row.recorded
}

export async function invoiceReminderDue(db: Database, { org, user }: Scope) {
  const [row] = await db.query<{ due: boolean }>(`
    SELECT COALESCE(morning_time <= (statement_timestamp() AT TIME ZONE 'America/Sao_Paulo')::time, false)
      AND NOT ${dailyEntry('$1','$2',localDay)} AS due
    FROM personal_preferences WHERE organization_id=$1 AND user_id=$2`, [org,user])
  return row?.due === true
}
