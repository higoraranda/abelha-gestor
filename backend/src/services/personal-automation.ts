import webpush from 'web-push'
import type { Database } from './platform-db'
import { notice, type Scope } from '../routes/personal'
import { subscriptionInput } from './personal'
import { businessDay } from './crm'
import { scheduledOccurrence } from './scheduling'
import { invoiceNoticePending, invoiceRecorded } from './invoice-reminder'
import { currentPersonalNotice } from './personal-notifications'

export async function automationTick(sql:Database,owner:Scope,now=new Date()) {
  const today=businessDay(now)
  const {org,user}=owner
  const [preferences]=await sql.query('SELECT morning_time FROM personal_preferences WHERE organization_id=$1 AND user_id=$2',[org,user])
  const morning=preferences?.morning_time?scheduledOccurrence(now,String(preferences.morning_time)):null
  if(morning)await sql.transaction(async tx=>{
    await tx.query('SELECT id FROM users WHERE organization_id=$1 AND id=$2 FOR UPDATE',[org,user])
    const day=businessDay(morning)
    if(!await invoiceRecorded(tx,owner,day))await notice(tx,owner,'invoice-reminder:'+day,'Como está sua fatura hoje?','Registre o valor atual para acompanhar a variação entre registros.','/?space=personal&view=personal-finance')
  })
  const subscriptions=await sql.query("SELECT id,name,due_on::text FROM personal_subscriptions WHERE organization_id=$1 AND user_id=$2 AND active AND due_on<=$3::date+reminder_days*interval '1 day' ORDER BY due_on LIMIT 200",[org,user,today])
  for(const subscription of subscriptions)await notice(sql,owner,'subscription:'+subscription.id+':'+subscription.due_on,'Uma assinatura precisa de atenção',subscription.name+' · vencimento '+subscription.due_on+'. Confirme o pagamento somente depois de realizá-lo.','/?space=personal&view=personal-subscriptions')
  return {processed_on:today,push:await sendPendingPush(sql,owner)}
}
export async function sendPendingPush(sql:Database,owner:Scope,transport:(subscription:any,payload:string,options:any)=>Promise<unknown>=(subscription,payload,options)=>webpush.sendNotification(subscription,payload,options)) {
  if(!process.env.VAPID_PUBLIC_KEY||!process.env.VAPID_PRIVATE_KEY||!process.env.VAPID_SUBJECT)return {configured:false,sent:0}
  webpush.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY)
  const {org,user}=owner
  // Each device has its own pending batch. One unavailable device cannot keep
  // later notifications from reaching healthy devices on subsequent ticks.
  return sql.transaction(async tx=>{
    await tx.query('SELECT id FROM users WHERE organization_id=$1 AND id=$2 FOR UPDATE',[org,user])
    const subscriptions=await tx.query('SELECT id,endpoint,p256dh,auth FROM push_subscriptions WHERE organization_id=$1 AND user_id=$2',[org,user])
    let sent=0,expired=0
    for(const subscription of subscriptions) {
      const notifications=await tx.query('SELECT n.id,n.event_key,n.url FROM personal_notifications n WHERE n.organization_id=$1 AND n.user_id=$2 AND n.push_sent_at IS NULL AND NOT n.dismissed AND n.read_at IS NULL AND '+currentPersonalNotice+' AND '+invoiceNoticePending+' AND NOT EXISTS(SELECT 1 FROM personal_push_deliveries d WHERE d.organization_id=n.organization_id AND d.user_id=n.user_id AND d.notification_id=n.id AND d.subscription_id=$3) ORDER BY n.created_at,n.id LIMIT 10 FOR UPDATE OF n SKIP LOCKED',[org,user,subscription.id])
      for(const notification of notifications) {
        try {
          const input=subscriptionInput({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}})
          await transport(input,JSON.stringify({key:notification.event_key,url:notification.url}),{TTL:3600,timeout:8000,topic:notification.id.replace(/-/g,'').slice(0,32)})
        } catch(error:any) {
          if([404,410].includes(error.statusCode)){await tx.query('DELETE FROM push_subscriptions WHERE organization_id=$1 AND user_id=$2 AND id=$3',[org,user,subscription.id]);expired++}
          break
        }
        await tx.query('INSERT INTO personal_push_deliveries(organization_id,user_id,notification_id,subscription_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[org,user,notification.id,subscription.id]);sent++
      }
    }
    await tx.query('UPDATE personal_notifications n SET push_sent_at=now() WHERE n.organization_id=$1 AND n.user_id=$2 AND n.push_sent_at IS NULL AND '+currentPersonalNotice+' AND EXISTS(SELECT 1 FROM personal_push_deliveries d WHERE d.organization_id=n.organization_id AND d.user_id=n.user_id AND d.notification_id=n.id) AND NOT EXISTS(SELECT 1 FROM push_subscriptions s WHERE s.organization_id=n.organization_id AND s.user_id=n.user_id AND NOT EXISTS(SELECT 1 FROM personal_push_deliveries d WHERE d.organization_id=n.organization_id AND d.user_id=n.user_id AND d.notification_id=n.id AND d.subscription_id=s.id))',[org,user])
    return {configured:true,sent,expired}
  })
}
