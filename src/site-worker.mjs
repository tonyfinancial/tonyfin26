const routes=new Set(['/','/instalar','/portal','/portal/login','/login','/recuperar','/restablecer','/soporte','/privacidad','/eliminar-cuenta','/clientes','/vehiculos','/financiamientos','/pagos','/comprobantes','/cobranza','/cuenta-bancaria'])
export default {
 async fetch(request,env){
  const url=new URL(request.url),path=url.pathname.replace(/\/$/,'')||'/'
  // Fixed destination: the function independently verifies the signed-in owner.
  if(path==='/api/aviso-prueba' && request.method==='POST'){
   const authorization=request.headers.get('authorization')||''
   if(!/^Bearer \S+$/.test(authorization))return new Response('Acceso requerido',{status:401})
   return fetch('https://vlysbfsacrnayjxsyuge.supabase.co/functions/v1/tf-aviso-prueba',{
    method:'POST',headers:{authorization,'content-type':'application/json'},body:'{}'
   })
  }
  const shell=()=>{const root=new URL('/',url);return env.ASSETS.fetch(new Request(root,request))}
  // Fetch the canonical root asset, not /index.html (which redirects to /).
  if(['GET','HEAD'].includes(request.method)&&routes.has(path))return shell()
  const response=await env.ASSETS.fetch(request)
  if(response.status===404&&request.method==='GET'&&!path.split('/').at(-1).includes('.'))return shell()
  return response
 }
}
