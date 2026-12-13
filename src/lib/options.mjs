import {cents,makeSchedule} from './finance.mjs'
export const frequencies=[{value:'semanal',label:'Semanal'},{value:'bisemanal',label:'Cada 14 días'},{value:'mensual',label:'Mensual'}]
export const terms=[6,12,18,24,36,48,60]
export function optionFor({price,downPayment,rate,months,startDate},frequency){
 if([price,downPayment,rate].some(v=>String(v).trim()===''))return null
 const cost=Number(price),down=Number(downPayment),annualRate=Number(rate),term=Number(months)
 if(!Number.isFinite(cost)||!Number.isFinite(down)||cost<=0||down<0||down>=cost||cents(cost)/100!==cost||cents(down)/100!==down)return null
 const principal=(cents(cost)-cents(down))/100,schedule=makeSchedule(principal,annualRate,term,frequency,startDate)
 if(!schedule.length)return null
 const total=schedule.reduce((sum,r)=>sum+cents(r.amount),0)/100
 return {principal,down_payment:down,annual_rate:annualRate,term_months:term,payment_frequency:frequency,start_date:startDate,count:schedule.length,payment:schedule[0].amount,lastPayment:schedule.at(-1).amount,total,interest:(cents(total)-cents(principal))/100,totalWithDown:(cents(total)+cents(down))/100,firstDue:schedule[0].due,lastDue:schedule.at(-1).due}
}
