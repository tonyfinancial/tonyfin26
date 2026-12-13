import {useState} from 'react'
import {supabase} from '../lib/supabase'
import {today,money} from '../lib/finance.mjs'
import {noticePreview} from '../lib/notice-preview.mjs'

export default function NoticePreview(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const check=async()=>{if(!supabase)return;setBusy(true);setMessage('');try{
  const {data,error}=await supabase.rpc('tf_notice_snapshot')
  if(error)throw new Error('No se pudo consultar la información. Inténtalo de nuevo.')
  const rows=noticePreview(data,today())
  const total=rows.reduce((sum,row)=>sum+row.overdue,0)
  setMessage(`Revisión de hoy: ${rows.length} contrato(s) con atraso; importe vencido ${money.format(total)}. Comprueba los detalles en Cobranza.`)
 }catch(e){setMessage(e instanceof Error?e.message:'No se pudo completar la revisión.')}finally{setBusy(false)}}
 return <section className="panel"><h2>Revisar avisos de atraso</h2><p>Consulta los financiamientos y pagos actuales. Esta revisión no envía correos ni activa avisos automáticos.</p><button disabled={busy} onClick={()=>void check()}>{busy?'Revisando…':'Revisar atrasos'}</button>{message&&<p role="status">{message}</p>}</section>
}
