import {useSyncExternalStore} from 'react'
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
const mode=window.matchMedia('(display-mode: standalone)')
const isStandalone=()=>mode.matches||Boolean((navigator as Navigator&{standalone?:boolean}).standalone)
declare global{interface Window{tonyInstallEvent?:InstallEvent}}
let snapshot:{prompt:InstallEvent|null;installed:boolean}={prompt:window.tonyInstallEvent??null,installed:isStandalone()}
const listeners=new Set<()=>void>()
const update=(value:typeof snapshot)=>{snapshot=value;listeners.forEach(fn=>fn())}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();update({installed:false,prompt:e as InstallEvent})})
window.addEventListener('appinstalled',()=>update({prompt:null,installed:true}))
mode.addEventListener('change',()=>update({...snapshot,installed:isStandalone()}))
export const useInstall=()=>useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn)}},()=>snapshot)
export async function requestInstall(){
 const event=snapshot.prompt;if(!event)return 'unavailable'
 delete window.tonyInstallEvent
 update({...snapshot,prompt:null})
 try{await event.prompt();return (await event.userChoice).outcome}catch{return 'unavailable'}
}
let preparation:Promise<boolean>|null=null
export function prepareInstallService():Promise<boolean>{
 if(preparation)return preparation
 preparation=(async()=>{
  if(!('serviceWorker' in navigator)||!window.isSecureContext)return false
  try{
   const registration=await navigator.serviceWorker.register('/service-worker.js',{updateViaCache:'none'})
   if(registration.active)return true
   const worker=registration.installing??registration.waiting
   if(!worker)return false
   return await new Promise<boolean>(resolve=>{
    const finish=(ok:boolean)=>{clearTimeout(timer);worker.removeEventListener('statechange',changed);resolve(ok)}
    const changed=()=>{if(worker.state==='activated')finish(true);else if(worker.state==='redundant')finish(false)}
    const timer=setTimeout(()=>finish(false),12000)
    worker.addEventListener('statechange',changed);changed()
   })
  }catch{return false}
 })()
 void preparation.then(ok=>{if(!ok)preparation=null})
 return preparation
}
