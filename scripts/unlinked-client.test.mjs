import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {build} from 'esbuild'
import {mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
const dom=new JSDOM('<div id="root"></div>',{url:'https://example.invalid/portal'})
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true})
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
globalThis.qaSupabase={rpc:async()=>({data:null,error:null}),from(){const q={select(){return q},eq(){return q},maybeSingle:async()=>({data:null,error:null})};return q}}
await mkdir('node_modules/.tmp',{recursive:true})
await build({entryPoints:['src/pages/ClientPortal.tsx'],bundle:true,jsx:'automatic',platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},outfile:'node_modules/.tmp/unlinked-client.mjs',plugins:[{name:'mock',setup(b){b.onResolve({filter:/\/lib\/supabase$/},()=>({path:'db',namespace:'qa'}));b.onLoad({filter:/.*/,namespace:'qa'},()=>({contents:'export const supabase=globalThis.qaSupabase'}));b.onResolve({filter:/\/lib\/print$/},()=>({path:'print',namespace:'qa-print'}));b.onLoad({filter:/.*/,namespace:'qa-print'},()=>({contents:'export const printStatement=()=>{}'}))}}]})
const {default:Portal}=await import(pathToFileURL(path.resolve('node_modules/.tmp/unlinked-client.mjs')).href)
const root=createRoot(document.getElementById('root'))
await act(async()=>{root.render(React.createElement(Portal,{user:{id:'qa',email:'qa@example.invalid'}}));await new Promise(r=>setTimeout(r,0))})
assert.ok(document.body.textContent.includes('Expediente no vinculado'))
assert.equal(document.querySelector('.portal-stats'),null)
assert.equal(document.body.textContent.includes('$0.00'),false)
await act(async()=>root.unmount())
console.log('PASS: una cuenta sin expediente no muestra saldos de cero')
