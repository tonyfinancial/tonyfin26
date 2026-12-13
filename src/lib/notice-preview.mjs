import {account} from './finance.mjs'
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
export function noticePreview(snapshot,asOf){
 if(!snapshot||!Array.isArray(snapshot.financings)||!Array.isArray(snapshot.payments)||!validDate(asOf))throw new Error('Datos incompletos')
 const ids=new Set()
 return snapshot.financings.flatMap(f=>{
  if(!f||!f.id||ids.has(f.id)||f.status!=='activo'||f.terms_version!==2||!Array.isArray(f.repayment_schedule)||!f.repayment_schedule.length||f.repayment_schedule.some((r,i,a)=>!validDate(r.due)||!Number.isFinite(Number(r.amount))||Number(r.amount)<=0||(i>0&&r.due<a[i-1].due)))throw new Error('Hay un financiamiento que requiere revisión')
  ids.add(f.id)
  const paid=snapshot.payments.filter(p=>p.financing_id===f.id)
  if(paid.some(p=>!Number.isFinite(Number(p.amount))||Number(p.amount)<=0||!validDate(p.paid_at)||!['registrado','pagado','pendiente','fallido','reembolsado'].includes(p.payment_status)))throw new Error('Hay un pago que requiere revisión')
  const result=account(f,paid,asOf)
  return result.overdue>0?[{overdue:result.overdue,daysLate:result.daysLate}]:[]
 })
}
