'use strict';
const $=id=>document.getElementById(id), el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const db='quill.history.v1', api='https://api.openai.com/v1/responses';
let chats=[], current, auth, controller, snapshot;
function validate(data){
 if(!Array.isArray(data)||!data.every(c=>Array.isArray(c?.turns)&&c.turns.every(t=>typeof t?.q==='string'&&typeof t.a==='string'&&typeof t.model==='string')))throw Error('记录格式无效');
 return data;
}
try{snapshot=localStorage.getItem(db);chats=validate(JSON.parse(snapshot||'[]'))}
catch{snapshot=undefined;$('warning').textContent='无法读取本地数据，请先导出新记录。'}
function save(){
 try{
  if(snapshot===undefined||localStorage.getItem(db)!==snapshot)throw Error();
  const value=JSON.stringify(chats);
  localStorage.setItem(db,value);snapshot=value;
 }catch{$('warning').textContent='存储不足、不可用或其他标签页已修改记录。请立即导出备份后刷新。'}
}
function format(node,s){
 const tick=String.fromCharCode(96);
 node.replaceChildren();
 s.split(tick.repeat(3)).forEach((part,i)=>{
  if(i%2){node.append(el('pre',part.replace(/^[\w+#.-]*\n/,'')));return}
  for(const p of part.split(/(\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60)/g)){
   if(p.startsWith('**')&&p.endsWith('**')&&p.length>4)node.append(el('strong',p.slice(2,-2)));
   else if(p.startsWith(tick)&&p.endsWith(tick)&&p.length>2)node.append(el('code',p.slice(1,-1)));
   else node.append(p);
  }
 });
}
function price(t){
 const u=t.usage,r=new Map([['gpt-6.2-sol',2],['gpt-6.1-terra',1],['gpt-6.3-astra',8]]).get(t.model);
 if(!u||!r)return null;
 const i=u.input_tokens,o=u.output_tokens,c=u.input_tokens_details?.cached_tokens||0,long=i>272000;
 if(![i,o,c].every(Number.isFinite))return null;
 return r*((i-c+c*.05)*(long?2:1)+o*(long?7.5:5))/1e6;
}
function bottom(){const s=$('scroll');s.scrollTop=s.scrollHeight}
function render(){
 $('list').replaceChildren();$('log').replaceChildren();
 for(const c of chats){
  const b=el('button',c.turns[0]?.q||'新对话');
  if(c===current)b.className='active';
  b.disabled=!!controller;b.onclick=()=>choose(c);$('list').append(b);
 }
 const turns=current.turns;
 $('intro').hidden=!!turns.length;
 for(const id of ['add','new','model','limit','settings','status','import'])$(id).disabled=!!controller;
 $('del').disabled=!!controller||!turns.length;
 $('send').textContent=controller?'■':'↑';
 $('send').ariaLabel=controller?'停止':'发送';
 let total=0, cost=0, count=0;
 for(const t of turns){
  const q=el('article',t.q);q.className='user body';
  const a=el('article'),body=el('div');body.className='body';
  format(body,t.a);a.append(el('small',t.model),body);
  if(!t.done)a.append(el('small',controller&&t===turns.at(-1)?'正在生成…':'未完成 · 不计入后续上下文'));
  const copy=el('button','复制');
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(t.a);copy.textContent='已复制'}catch{copy.textContent='请手动复制'}};
  if(t.a)a.append(copy);
  if(!controller){
   const edit=el('button','重新编辑问题');edit.onclick=()=>draft(t.q);a.append(edit);
  }
  if(t.usage){
   const u=t.usage,p=price(t),d=el('details');
   total+=Number(u.total_tokens)||0;
   if(p!==null){cost+=p;count++}
   d.append(el('summary','输入 '+u.input_tokens+' · 缓存命中 '+(u.input_tokens_details?.cached_tokens||0)+' · 输出 '+u.output_tokens+(p===null?'':' · 约 $'+p.toFixed(5))),el('pre',JSON.stringify(u,null,2)));
   a.append(d);
  }
  $('log').append(q,a);
 }
 $('stats').textContent=total?'累计 '+total.toLocaleString()+' tokens'+(count?' · 约 $'+cost.toFixed(5)+'（标准价，未计缓存写入差价）':''):'Enter 发送 · Shift + Enter 换行';
 bottom();
}
function draft(s){$('msg').value=s;$('msg').oninput();$('msg').focus()}
function choose(c){
 if(controller)return;
 current=c||{turns:[]};document.body.classList.remove('open');$('notice').textContent='';
 draft('');render();
}
$('msg').oninput=()=>{const m=$('msg');m.style.height='auto';m.style.height=m.scrollHeight+'px'};
$('new').onclick=$('add').onclick=()=>choose();
$('menu').onclick=()=>document.body.classList.add('open');
$('shade').onclick=()=>document.body.classList.remove('open');
$('del').onclick=()=>{if(confirm('删除当前对话？')){chats=chats.filter(c=>c!==current);save();choose()}};
$('export').onclick=()=>{
 const a=el('a');a.download='quill-'+Date.now()+'.json';
 a.href=URL.createObjectURL(new Blob([JSON.stringify(chats)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
 try{
  const data=validate(JSON.parse(await $('file').files[0].text()));
  if(!controller&&data.length&&confirm('追加 '+data.length+' 个对话？')){chats=data.concat(chats);save();choose(chats[0])}
 }catch{alert('无法导入，请选择 Quill 导出的 JSON 文件。')}
 $('file').value='';
};
const slot='quill.tab.key';
function rememberHint(){
 $('hint').textContent=$('remember').checked?'刷新可继续。同一标签页内的同源脚本可读取密钥，使用后请清除。':'刷新后需要重新输入。请仅在可信设备上使用。';
}
$('remember').onchange=rememberHint;
function lock(message=''){
 document.body.classList.remove('open');
 document.body.classList.add('locked');
 $('secret').value='';
 $('err').textContent=message;
 $('cancel').hidden=$('disconnect').hidden=!auth;
 $('title').textContent=auth?'更换 OpenAI API Key':'输入 OpenAI API Key';
 $('connect').textContent=auth?'应用新密钥':'开始对话 →';
 rememberHint();$('secret').focus();
}
function unlock(){
 $('secret').value='';
 document.body.classList.remove('locked');
 bottom();$('msg').focus();
}
function clearKey(message=''){
 auth=null;
 try{sessionStorage.removeItem(slot)}catch{}
 $('remember').checked=false;
 lock(message);
}
$('settings').onclick=$('status').onclick=()=>lock();
$('cancel').onclick=()=>{if(auth){$('remember').checked=auth.remember;unlock()}};
$('disconnect').onclick=()=>clearKey();
$('login').onsubmit=e=>{
 e.preventDefault();
 const key=$('secret').value.trim(),remember=$('remember').checked;
 if(!/^sk-[!-~]+$/.test(key)){$('err').textContent='请输入以 sk- 开头的完整密钥。';$('secret').focus();return}
 try{
  if(remember)sessionStorage.setItem(slot,key);
  else sessionStorage.removeItem(slot);
 }catch{
  if(remember){$('err').textContent='浏览器禁止会话存储，请取消勾选后继续。';return}
 }
 auth={key,remember};unlock();
};
function context(turns,n){
 const valid=turns.filter(t=>t.done);
 return (n<0?[]:valid.slice(-n)).flatMap(t=>[{role:'user',content:t.q},{role:'assistant',content:t.a}]);
}
async function stream(reader,t,paint){
 let pending='';
 while(true){
  const {done,value}=await reader.read();
  pending+=done?'\n':value;
  const lines=pending.split('\n');pending=lines.pop();
  for(const line of lines){
   if(!line.startsWith('data:'))continue;
   const data=line.slice(5).trim();if(!data||data==='[DONE]')continue;
   const e=JSON.parse(data);
   if(e.type==='response.output_text.delta'||e.type==='response.refusal.delta'){t.a+=e.delta;paint()}
   if(e.response?.usage)t.usage=e.response.usage;
   if(e.type==='response.completed'){
    if(!t.a)throw Error('模型没有返回文本。');
    t.done=true;return;
   }
   if(['error','response.failed','response.incomplete'].includes(e.type))throw Error(e.response?.error?.code||e.response?.incomplete_details?.reason||e.code||'响应未完成');
  }
  if(done)throw Error('数据流意外中断。');
 }
}
async function send(){
 if(controller)return controller.abort();
 const q=$('msg').value.trim();if(!q)return;
 if(!auth)return $('settings').click();
 const input=context(current.turns,Number($('limit').value));input.push({role:'user',content:q});
 const t={q,a:'',model:$('model').value,done:false};
 current.turns.push(t);chats=[current,...chats.filter(c=>c!==current)];
 controller=new AbortController();$('notice').textContent='';draft('');save();render();
 const body=$('log').lastChild.querySelector('.body'),s=$('scroll');
 try{
  const res=await fetch(api,{method:'POST',redirect:'error',credentials:'omit',signal:controller.signal,
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.key},
   body:JSON.stringify({model:t.model,input,stream:true,store:false})});
  if(res.status===401){
   clearKey('密钥验证失败，请重新输入。原问题已保留。');
   return;
  }
  if(!res.ok){
   const code=(await res.json().catch(()=>null))?.error?.code;
   throw Error('HTTP '+res.status+' '+(code||({401:'请检查凭证',429:'请检查额度或稍后重试'}[res.status]||'请求失败')));
  }
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  try{await stream(reader,t,()=>{
   const follow=s.scrollHeight-s.scrollTop-s.clientHeight<90;
   body.textContent=t.a;if(follow)bottom();
  })}finally{reader.cancel().catch(()=>{})}
 }catch(e){$('notice').textContent=controller.signal.aborted?'已停止生成':e instanceof TypeError?'连接失败，请检查网络或浏览器设置。':e.message}
 finally{controller=null;save();render();if(!t.a&&!$('msg').value)draft(q)}
}
$('send').onclick=send;
$('msg').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&!controller){e.preventDefault();send()}};
[...$('intro').querySelectorAll('button')].forEach((b,i)=>b.onclick=()=>draft(i===0?'ping':i===1?'请审查以下代码，指出潜在错误并给出最小修改方案。\n':'请检查下述论证的隐含假设，并尝试构造反例。\n'));
current=chats[0]||{turns:[]};render();

try{
 const key=sessionStorage.getItem(slot);
 if(key&&/^sk-[!-~]+$/.test(key))auth={key,remember:true};
}catch{}
$('remember').checked=!!auth;
if(auth)unlock();else lock();
