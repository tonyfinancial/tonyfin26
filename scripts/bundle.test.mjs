import {readFileSync,statSync} from 'node:fs'
import assert from 'node:assert/strict'
const manifest=JSON.parse(readFileSync(new URL('../dist/.vite/manifest.json',import.meta.url),'utf8'))
const entry=Object.keys(manifest).find(k=>manifest[k].isEntry)
assert.ok(entry,'Build entry exists')
const seen=new Set();const visit=k=>{if(seen.has(k))return;seen.add(k);for(const dependency of manifest[k].imports??[])visit(dependency)};visit(entry)
assert.ok(![...seen].some(k=>k.includes('lib/pdf')),'PDF tools must stay outside initial static imports')
const initialBytes=[...seen].reduce((sum,k)=>sum+statSync(new URL('../dist/'+manifest[k].file,import.meta.url)).size,0)
assert.ok(initialBytes<650000,`Initial JavaScript exceeded 650 kB: ${initialBytes}`)
console.log(JSON.stringify({result:'PASS',initialJavaScriptBytes:initialBytes,pdfLoadedOnDemand:true,physicalPhoneInstallVerified:false}))
