import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {build} from 'esbuild'
import {mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
const dom=new JSDOM('<div id="root"></div>',{url:'https://example.invalid/'})
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true})
const loan={id:'loan-a',client_id:'client-a',principal:1000,annual_rate:0,term_months:1,start_date:'2026-01-01',status:'activo',terms_version:2,repayment_schedule:[{number:1,due:'2026-02-01',amount:1000,principal:1000,interest:0}],clients:{full_name:'Cliente QA'}}
const payment={id:'pay-a',financing_id:'loan-a',amount:100,paid_at:'2026-01-02',method:'efectivo',payment_status:'registrado'}
let failPayments=false,receiptMode=false
const balances=new Map()
globalThis.qaSupabase={rpc:async()=>({data:false,error:null}),from(table){let filter;const q={select(){return q},order(){return q},eq(_k,v){filter=v;return q},in(){return q},limit(){return q},single(){return new Promise(resolve=>balances.set(filter,resolve))},then(resolve,reject){let result={data:[],error:null};if(table==='financings')result.data=[loan];if(table==='payments')result=failPayments?{data:null,error:{message:'QA payment request failed'}}:{data:[payment],error:null};if(table==='payment_receipts'&&receiptMode)result.data=['a','b'].map(x=>({id:x,financing_id:'loan-'+x,file_name:x+'.pdf',status:'pendiente',clients:{full_name:'Cliente QA'}}));return Promise.resolve(result).then(resolve,reject)}};return q}}
await mkdir('node_modules/.tmp',{recursive:true})
await build({stdin:{contents:"export {default as Financings} from './src/pages/Financings';export {default as ClientFile} from './src/pages/ClientFile';export {default as Receipts} from './src/pages/Receipts';export {default as Collections} from './src/pages/Collections'",resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'node_modules/.tmp/ui-regressions.mjs',plugins:[{name:'mock-services',setup(b){b.onResolve({filter:/\/lib\/supabase$/},()=>({path:'db',namespace:'qa'}));b.onLoad({filter:/.*/,namespace:'qa'},()=>({contents:'export const supabase=globalThis.qaSupabase'}));b.onResolve({filter:/\/lib\/print$/},()=>({path:'pdf',namespace:'qa-print'}));b.onLoad({filter:/.*/,namespace:'qa-print'},()=>({contents:'export const printStatement=()=>{};export const printReceipt=()=>{}'}))}}]})
const pages=await import(pathToFileURL(path.resolve('node_modules/.tmp/ui-regressions.mjs')).href)
let root
async function mount(component,props={}){root=createRoot(document.getElementById('root'));await act(async()=>{root.render(React.createElement(component,props));await new Promise(r=>setTimeout(r,0))})}
async function unmount(){await act(async()=>root.unmount())}
const buttons=text=>[...document.querySelectorAll('button')].filter(b=>b.textContent===text)
async function click(text,index=0){const button=buttons(text)[index];assert.ok(button,'Missing button '+text);await act(async()=>{button.click();await new Promise(r=>setTimeout(r,0))})}
await mount(pages.Financings);assert.ok(document.body.textContent.includes('$900.00'));failPayments=true;await click('Actualizar contratos y pagos');assert.ok(document.body.textContent.includes('Pendiente de verificar'));assert.equal(buttons('Estado de cuenta')[0].disabled,true);assert.equal(document.body.textContent.includes('$900.00'),false);await unmount()
await mount(pages.ClientFile,{client:{id:'client-a',full_name:'Cliente QA'},onClose:()=>{}});assert.ok(document.body.textContent.includes('Pendiente de verificar'));assert.equal(buttons('Estado de cuenta y calendario')[0].disabled,true);failPayments=false;await click('Actualizar expediente');assert.ok(document.body.textContent.includes('$900.00'));assert.equal(buttons('Estado de cuenta y calendario')[0].disabled,false);await unmount()
await mount(pages.Collections);assert.ok(document.body.textContent.includes('$900.00'));failPayments=true;await click('Actualizar cobranza');assert.equal(document.body.textContent.includes('$900.00'),false);assert.ok(document.body.textContent.includes('No se pudieron verificar los saldos'));await unmount()
receiptMode=true;await mount(pages.Receipts);await click('Revisar',0);await click('Revisar',1);await act(async()=>balances.get('loan-b')({data:{balance:200},error:null}));await act(async()=>balances.get('loan-a')({data:{balance:100},error:null}));assert.ok(document.body.textContent.includes('Saldo del contrato: $200.00'));assert.equal(document.body.textContent.includes('Saldo del contrato: $100.00'),false);await unmount()
console.log('PASS actual React screens: payment load errors hide unverified balances and disable PDFs, retry recovers, collections hides stale totals, late receipt response cannot replace current balance. All backend calls mocked; production untouched.')
