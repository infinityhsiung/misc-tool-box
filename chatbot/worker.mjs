// Cloudflare Worker module. Configure both secrets in the Workers dashboard.
const origin='https://infinityhsiung.github.io';
export default {
 async fetch(req,env){
  const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
  const reject=status=>new Response(null,{status,headers:cors});
  if(req.headers.get('Origin')!==origin||new URL(req.url).pathname!=='/')return reject(403);
  if(req.method==='OPTIONS')return reject(204);
  if(req.method!=='POST')return reject(405);
  if(!env.OPENAI_API_KEY||!env.CHAT_TOKEN||env.CHAT_TOKEN.length<32)return reject(503);
  if(req.headers.get('Authorization')!=='Bearer '+env.CHAT_TOKEN)return reject(401);
  const body=await req.json().catch(()=>null);
  if(!['gpt-6.2-sol','gpt-6.1-terra','gpt-6.3-astra'].includes(body?.model)||
     !Array.isArray(body.input)||!body.input.every(m=>['user','assistant'].includes(m?.role)&&typeof m.content==='string'))return reject(400);
  const r=await fetch('https://api.openai.com/v1/responses',{
   method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
   body:JSON.stringify({model:body.model,input:body.input.map(({role,content})=>({role,content})),store:false,stream:true})
  });
  return new Response(r.body,{status:r.status,headers:{...cors,'Content-Type':r.headers.get('Content-Type')||'text/event-stream'}});
 }
};
