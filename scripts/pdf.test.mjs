import {build} from 'esbuild'
import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {makeSchedule} from '../src/lib/finance.mjs'
const temp=path.resolve('node_modules/.tmp');await fs.mkdir(temp,{recursive:true})
await build({entryPoints:['src/lib/pdf.ts','src/lib/print.ts'],bundle:true,platform:'node',format:'esm',packages:'external',outdir:temp,outExtension:{'.js':'.mjs'}})
const {receiptPDF,statementPDF,quotationPDF,contractPDF}=await import(pathToFileURL(path.join(temp,'pdf.mjs')).href)
const {optionFor}=await import('../src/lib/options.mjs')
const {printReceipt}=await import(pathToFileURL(path.join(temp,'print.mjs')).href)
const f={id:'QA-CONTRATO-SIN-VALIDEZ',client_id:'QA',vehicle_id:null,principal:20000,annual_rate:12,term_months:48,start_date:'2025-01-31',status:'activo',terms_version:2,repayment_schedule:makeSchedule(20000,12,48,'mensual','2025-01-31'),clients:{full_name:'CLIENTE DE PRUEBA - NO REAL'}}
const p={id:'QA-RECIBO-SIN-VALIDEZ',amount:500,paid_at:'2026-10-17',method:'efectivo',reference:'PRUEBA - sin valor comercial'}
const receipt=receiptPDF(p,f),statement=statementPDF(f,[p])
assert.equal(receipt.getNumberOfPages(),1);assert.ok(statement.getNumberOfPages()>1)
assert.ok(receiptPDF({...p,reference:'Referencia larga '.repeat(200)},f).getNumberOfPages()>1)
const out=path.resolve(process.env.TF_QA_OUTPUT||'../qa-pdf');await fs.mkdir(out,{recursive:true})
const contract=contractPDF({...f,down_payment:2000,payment_frequency:'mensual',vehicles:{make:'QA',model:'NO REAL',year:2026}},{seller:'Tony Financial',buyer:'CLIENTE DE EJEMPLO - NO REAL',buyerAddress:'DIRECCIÓN FICTICIA',vehicle:'QA NO REAL 2026',vin:'PENDIENTE',place:'Midland, Texas',date:'2026-10-17',clauses:'EJEMPLO SIN VALIDEZ. Las condiciones deben revisarse antes de firma.'})
assert.ok(contract.getNumberOfPages()>1);assert.ok(contract.output().includes('BORRADOR'));assert.ok(contract.output().includes('Comprador:'))
await fs.writeFile(path.join(out,'Tony-Financial-contrato-BORRADOR-EJEMPLO.pdf'),new Uint8Array(contract.output('arraybuffer')))
for(const frequency of ['mensual','semanal','bisemanal']){
 const q=optionFor({price:12000,downPayment:2000,rate:12,months:12,startDate:'2026-10-17'},frequency)
 const quote=quotationPDF(q,{client:'CLIENTE DE EJEMPLO - NO REAL',vehicle:'VEHÍCULO DE EJEMPLO'})
 const content=quote.output()
 assert.ok(content.includes('Cotizaci'));assert.ok(content.includes(q.lastDue));assert.ok(content.includes('Saldo'))
 if(frequency==='semanal')assert.ok(quote.getNumberOfPages()>1)
 await fs.writeFile(path.join(out,`Tony-Financial-cotizacion-${frequency}-EJEMPLO.pdf`),new Uint8Array(quote.output('arraybuffer')))
}
const longQuote=quotationPDF(optionFor({price:12000,downPayment:0,rate:0,months:600,startDate:'2026-10-17'},'mensual'))
assert.ok(longQuote.getNumberOfPages()>15)
assert.throws(()=>quotationPDF({principal:-1,annual_rate:12,term_months:12,payment_frequency:'mensual',start_date:'2026-10-17'}))
await fs.writeFile(path.join(out,'Tony-Financial-recibo-PRUEBA.pdf'),new Uint8Array(receipt.output('arraybuffer')))
await fs.writeFile(path.join(out,'Tony-Financial-estado-PRUEBA.pdf'),new Uint8Array(statement.output('arraybuffer')))
let html='',blobUrl;let done;const ready=new Promise(r=>{done=r})
const timer=setTimeout;globalThis.setTimeout=(fn,ms)=>{const t=timer(fn,ms);t.unref();return t}
const popup={closed:false,opener:{},location:{set href(value){blobUrl=value;done()}},document:{write:s=>{html=s},close:()=>{},getElementById:()=>({})}}
globalThis.window={open:()=>popup};globalThis.alert=()=>{throw Error('Unexpected popup block')}
printReceipt({...p,reference:'<script>bad()</script>'},{...f,clients:{full_name:'<img src=x onerror=bad()>'}})
await ready
assert.ok(!html.includes('<script>bad()'))
assert.ok(html.includes('&lt;script&gt;'))
assert.ok(html.includes('&lt;img'))
assert.equal(popup.opener,null)
const finalHtml=await(await fetch(blobUrl)).text()
assert.ok(finalHtml.includes('href="data:application/pdf'))
assert.ok(finalHtml.includes('download="recibo-QA-RECIBO-SIN-VALIDEZ.pdf"'))
console.log(`PASS receipt PDF, ${statement.getNumberOfPages()}-page statement PDF, download link, HTML escaping, isolated popup`)
