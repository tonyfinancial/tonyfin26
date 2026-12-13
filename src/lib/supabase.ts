import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = Boolean(url && key && !url.includes('TU-PROYECTO'))
export const supabase = configured ? createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: window.localStorage,
    storageKey: 'tony-financial-session',
  },
}) : null

// Capture recovery before route components mount; Supabase consumes the URL hash.
supabase?.auth.onAuthStateChange((event)=>{
  if(event==='PASSWORD_RECOVERY')sessionStorage.setItem('tf-recovery','yes')
  if(event==='SIGNED_OUT')sessionStorage.removeItem('tf-recovery')
})
