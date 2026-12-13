export function installationBrowser(ua,touch=0){
 const iphone=/iphone|ipad|ipod/i.test(ua)||(/macintosh/i.test(ua)&&touch>1)
 const android=/android/i.test(ua)
 const embedded=/FBAN|FBAV|Instagram|WhatsApp|Line\/|MicroMessenger|; wv\)|\bwv\b/i.test(ua)
 return {device:iphone?'iphone':android?'android':'computer',embedded,android,iphone}
}
export function chromeInstallLink(origin){
 const url=new URL('/instalar',origin)
 return `intent://${url.host}${url.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.href)};end`
}
