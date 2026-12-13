// Desplegado por Supabase Edge Functions. Invocable solo con clave secreta.
import {withSupabase} from 'jsr:@supabase/server@^1'
const validDate=(d:unknown)=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const cents=(x:unknown)=>Math.round((Number(x)+Number.EPSILON)*100)
function countLate(loans:any,payments:any,day:string){
 if(!Array.isArray(loans)||!Array.isArray(payments)||!validDate(day))throw Error('Datos incompletos')
 const ids=new Set();let count=0
 for(const f of loans){if(!f||!f.id||ids.has(f.id)||f.status!=='activo'||f.terms_version!==2||!Array.isArray(f.repayment_schedule)||!f.repayment_schedule.length||f.repayment_schedule.some((r:any,i:number,a:any[])=>!validDate(r.due)||!Number.isFinite(Number(r.amount))||Number(r.amount)<=0||(i>0&&r.due<a[i-1].due)))throw Error('Contrato requiere revisión');ids.add(f.id)
  const ps=payments.filter((p:any)=>p.financing_id===f.id);if(ps.some((p:any)=>!Number.isFinite(Number(p.amount))||Number(p.amount)<=0||!validDate(p.paid_at)||!['registrado','pagado','pendiente','fallido','reembolsado'].includes(p.payment_status)))throw Error('Pago requiere revisión')
  let remaining=ps.filter((p:any)=>['registrado','pagado'].includes(p.payment_status)&&p.paid_at<=day).reduce((s:number,p:any)=>s+cents(p.amount),0);let late=false
  for(const r of f.repayment_schedule){const amount=cents(r.amount);const used=Math.min(amount,remaining);remaining-=used;if(r.due<day&&amount-used>0)late=true}if(late)count++
 }return count
}
export default {fetch:withSupabase({auth:'secret'},async(req,ctx)=>{
 if(req.method!=='POST')return new Response('Método no permitido',{status:405})
 const rpc=async(name:string,args:Record<string,unknown>={})=>{const {data,error}=await ctx.supabaseAdmin.rpc(name,args);if(error)throw Error('Error de base de datos');return data}
 let checkId:string|undefined
 try{
  const body=await req.json().catch(()=>({}));const source=body?.source==='scheduled'?'scheduled':'manual'
  checkId=await rpc('tf_notice_check_start_source',{p_source:source});if(!checkId)throw Error('No se registró la revisión')
  const key=Deno.env.get('RESEND_API_KEY');if(!key)throw Error('Configuración incompleta')
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const data=await rpc('tf_overdue_notice_snapshot');const count=countLate(data?.loans,data?.payments,day)
  if(!count){await rpc('tf_notice_check_finish',{p_id:checkId,p_status:'no_overdue'});return Response.json({status:'no_overdue'})}
  const claimed=await rpc('tf_overdue_notice_claim',{p_day:day})
  if(claimed!==true){await rpc('tf_notice_check_finish',{p_id:checkId,p_status:'already_claimed'});return Response.json({status:'already_claimed'})}
  let state='unknown';try{const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'overdue-admin-'+day},body:JSON.stringify({from:'Tony Financial <no-reply@auth.tonyfinancialtx.com>',to:['tonylegolas69@gmail.com'],subject:'Tony Financial: revisión de pagos atrasados',text:'Se detectaron '+count+' contrato(s) con pagos atrasados. Inicia sesión en tu panel administrativo para revisar los detalles.'})});if(!result.ok)throw Error('Proveedor no confirmó');const body=await result.json();if(typeof body?.id!=='string'||!body.id)throw Error('Respuesta incompleta');state='sent'}catch{}
  await rpc('tf_overdue_notice_finish',{p_day:day,p_status:state});await rpc('tf_notice_check_finish',{p_id:checkId,p_status:state})
  return Response.json({status:state},{status:state==='sent'?200:502})
 }catch{if(checkId){try{await rpc('tf_notice_check_finish',{p_id:checkId,p_status:'error'})}catch{}}return new Response('No se pudo completar la revisión',{status:503})}
})}
