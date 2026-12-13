import {build} from 'esbuild'
import {mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import {installationBrowser,chromeInstallLink} from '../src/lib/install-browser.mjs'
const events=new EventTarget(),mode=new EventTarget();mode.matches=false
globalThis.window={matchMedia:()=>mode,addEventListener:events.addEventListener.bind(events)}
Object.defineProperty(globalThis,'navigator',{value:{standalone:false},configurable:true})
const temp=path.resolve('node_modules/.tmp');await mkdir(temp,{recursive:true})
await build({entryPoints:['src/lib/install.ts'],bundle:true,platform:'node',format:'esm',packages:'external',outfile:path.join(temp,'install.mjs')})
const api=await import(pathToFileURL(path.join(temp,'install.mjs')).href)
assert.equal(await api.prepareInstallService(),false)
window.isSecureContext=true;let registrations=0;navigator.serviceWorker={register:async(_path,opts)=>{registrations++;assert.equal(opts.updateViaCache,'none');return {active:{}}}}
assert.equal(await api.prepareInstallService(),true);assert.equal(await api.prepareInstallService(),true);assert.equal(registrations,1)
let prompts=0;const event=new Event('beforeinstallprompt',{cancelable:true});event.prompt=async()=>{prompts++};event.userChoice=Promise.resolve({outcome:'accepted'})
events.dispatchEvent(event)
assert.equal(event.defaultPrevented,true);assert.equal(await api.requestInstall(),'accepted');assert.equal(prompts,1);assert.equal(await api.requestInstall(),'unavailable')
const failed=new Event('beforeinstallprompt',{cancelable:true});failed.prompt=async()=>{throw Error('blocked')};events.dispatchEvent(failed);assert.equal(await api.requestInstall(),'unavailable')
assert.equal(installationBrowser('Mozilla Android; wv) Chrome/120').embedded,true)
assert.equal(installationBrowser('Mozilla iPhone Safari/605').device,'iphone')
assert.equal(installationBrowser('Mozilla Android Chrome/120').embedded,false)
assert.equal(installationBrowser('Mozilla Macintosh Safari/605',5).device,'iphone')
assert.ok(chromeInstallLink('https://example.invalid').startsWith('intent://example.invalid/instalar#Intent;'))
assert.ok(chromeInstallLink('https://example.invalid').includes('package=com.android.chrome'))
console.log('PASS early install event, native prompt once, blocked fallback, immediate service preparation, browser detection and Chrome handoff link')
