import assert from 'node:assert/strict'
import worker from '../src/site-worker.mjs'
for(const path of ['/privacidad','/soporte','/eliminar-cuenta','/instalar','/portal','/portal/login','/recuperar','/restablecer','/financiamientos','/comprobantes']){
 const seen=[];const env={ASSETS:{fetch:async r=>{seen.push(new URL(r.url).pathname);return new Response('<html>APP</html>',{status:200,headers:{'Content-Type':'text/html'}})}}}
 const r=await worker.fetch(new Request('https://example.invalid'+path),env)
 assert.equal(r.status,200);assert.equal(r.headers.get('Location'),null);assert.deepEqual(seen,['/'])
}
const env={ASSETS:{fetch:async()=>new Response('missing',{status:404})}}
assert.equal((await worker.fetch(new Request('https://example.invalid/missing.js'),env)).status,404)
console.log('PASS direct installation/auth routes return the app without redirecting, missing assets remain 404')
