export const money = new Intl.NumberFormat('es-US', {style:'currency',currency:'USD'})
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
export const cents = x => Math.round((Number(x)+Number.EPSILON)*100)
export const settled = p => !p.payment_status || ['registrado','pagado'].includes(p.payment_status)
export function dueDate(start, frequency, index){
 const d=new Date(`${start}T12:00:00Z`)
 if(frequency==='mensual'){
  const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+index)
  const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last))
 }else d.setUTCDate(d.getUTCDate()+index*(frequency==='semanal'?7:14))
 return d.toISOString().slice(0,10)
}
export function makeSchedule(principal, annualRate, months, frequency, start){
 if(!Number.isFinite(principal)||principal<=0||!Number.isFinite(annualRate)||annualRate<0||annualRate>100||!Number.isInteger(months)||months<1||months>600||!['mensual','semanal','bisemanal'].includes(frequency)||!/^\d{4}-\d{2}-\d{2}$/.test(start)||Number.isNaN(Date.parse(start)))return []
 const periods={mensual:12,semanal:52,bisemanal:26}[frequency],n=Math.ceil(months*periods/12),rate=annualRate/100/periods
 const payment=cents(rate===0?principal/n:principal*rate/(1-Math.pow(1+rate,-n)))
 let balance=cents(principal)
 return Array.from({length:n},(_,i)=>{const interest=Math.round(balance*rate);const paidPrincipal=i===n-1?balance:Math.min(balance,Math.max(0,payment-interest));const row={number:i+1,due:dueDate(start,frequency,i+1),amount:(paidPrincipal+interest)/100,principal:paidPrincipal/100,interest:interest/100};balance-=paidPrincipal;return row})
}
export function scheduleFor(f){
 if(Array.isArray(f.repayment_schedule)&&f.repayment_schedule.length)return f.repayment_schedule
 // Existing contracts keep their original principal-only balance until reviewed.
 return makeSchedule(Number(f.principal),0,Number(f.term_months),'mensual',f.start_date)
}
export function account(f,payments,asOf=today()){
 const schedule=scheduleFor(f),paidCents=payments.filter(p=>settled(p)&&p.paid_at<=asOf).reduce((sum,p)=>sum+cents(p.amount),0)
 let remaining=paidCents
 const rows=schedule.map(row=>{const amount=cents(row.amount),applied=Math.min(amount,remaining);remaining-=applied;return {...row,paid:applied/100,pending:(amount-applied)/100}})
 const total=schedule.reduce((sum,r)=>sum+cents(r.amount),0),overdue=rows.filter(r=>r.pending>0&&r.due<asOf),next=rows.find(r=>r.pending>0)
 return {rows,total:total/100,paid:paidCents/100,balance:Math.max(0,total-paidCents)/100,overdue:overdue.reduce((s,r)=>s+cents(r.pending),0)/100,daysLate:overdue.length?Math.floor((Date.parse(asOf+'T12:00:00Z')-Date.parse(overdue[0].due+'T12:00:00Z'))/86400000):0,next}
}
