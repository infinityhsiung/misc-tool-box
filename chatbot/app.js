'use strict';
const $=id=>document.getElementById(id), el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
// Only suppress page zoom in an installed window. Keep the photo viewer zoomable.
if(window.navigator.standalone||window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui)').matches){
 document.body.classList.add('installed');
 const preventZoom=e=>{
  if(!$('zoom').open&&e.cancelable)e.preventDefault();
 };
 for(const type of ['gesturestart','gesturechange'])document.addEventListener(type,preventZoom,{passive:false});
 for(const type of ['touchstart','touchmove'])document.addEventListener(type,e=>{
  if(e.touches.length>1)preventZoom(e);
 },{passive:false});
 document.addEventListener('wheel',e=>{if(e.ctrlKey)preventZoom(e)},{passive:false});
}
const db='quill.history.v1', api='https://api.openai.com/v1/responses';
let chats=[], current, auth, controller, snapshot;
function validate(data){
 if(!Array.isArray(data)||!data.every(c=>Array.isArray(c?.turns)&&c.turns.every(t=>typeof t?.q==='string'&&typeof t.a==='string'&&typeof t.model==='string'&&(t.images==null||Array.isArray(t.images)&&t.images.every(imageData)))))throw Error('记录格式无效');
 return data;
}
let historyDB,revision=0;
function openHistory(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('quill.chat',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('data');
  req.onerror=req.onblocked=()=>reject(Error('无法打开记录'));
  req.onsuccess=()=>{
   const con=req.result;
   con.onversionchange=()=>con.close();
   const read=con.transaction('data').objectStore('data').get('history');
   read.onerror=()=>reject(read.error);
   read.onsuccess=()=>{
    try{
     if(read.result){chats=validate(read.result.chats);revision=read.result.revision}
     else{snapshot=localStorage.getItem(db);chats=validate(JSON.parse(snapshot||'[]'))}
     historyDB=con;resolve();
    }catch(e){reject(e)}
   };
  };
 });
}
function storageError(){
 $('warning').textContent='历史记录未能读写。可能存储不足或其他标签页已修改记录，请先导出备份。';
}
function save(){
 if(!historyDB)return storageError();
 try{
  const tx=historyDB.transaction('data','readwrite'),store=tx.objectStore('data');
  const version=store.get('revision'),expected=revision++,record={revision,chats:chats.slice()};
  tx.onabort=()=>{historyDB=null;storageError()};
  version.onsuccess=()=>{
   if((version.result??0)!==expected){tx.abort();return}
   store.put(record,'history');store.put(record.revision,'revision');
  };
  tx.oncomplete=()=>{
   try{if(snapshot&&localStorage.getItem(db)===snapshot){localStorage.removeItem(db);snapshot=null}}catch{}
  };
 }catch{historyDB=null;storageError()}
}
const imageData=s=>typeof s==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(s);
let images=[],loading=false;
function showImages(node,items,edit=false){
 node.replaceChildren();
 items.forEach((url,i)=>{
  const tile=el('div'),button=el('button'),img=el('img');
  tile.className='tile';button.className='thumb';img.alt='图片 '+(i+1);img.src=url;img.loading='lazy';
  button.onclick=()=>{$('large').src=url;$('zoom').showModal()};
  button.append(img);tile.append(button);
  if(edit){
   const remove=el('button','×');remove.className='remove';remove.ariaLabel='移除图片 '+(i+1);
   remove.onclick=()=>{images.splice(i,1);preview()};tile.append(remove);
  }
  node.append(tile);
 });
}
$('closeZoom').onclick=()=>$('zoom').close();
$('zoom').onclose=()=>$('large').removeAttribute('src');
function preview(){showImages($('previews'),images,true)}
function readImage(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(Error('图片读取失败'));
  reader.onload=async()=>{
   try{
    if(!imageData(reader.result))throw Error();
    const img=new Image();img.src=reader.result;await img.decode();resolve(reader.result);
   }catch{reject(Error('无法读取图片，请使用 PNG、JPEG 或 WebP。'))}
  };
  reader.readAsDataURL(file);
 });
}
async function attach(files){
 if(!files.length||loading||controller||!auth)return;
 const owner=current;
 loading=true;$('send').disabled=true;$('notice').textContent='正在读取图片…';
 try{
  if(files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)))throw Error('支持 PNG、JPEG、WebP 图片。');
  if(images.reduce((n,s)=>n+s.length*.75,0)+files.reduce((n,f)=>n+f.size,0)>20*1024*1024)throw Error('每条消息的图片合计请控制在 20 MiB 内。');
  const results=[];
  for(const f of files)results.push(await readImage(f));
  if(current===owner&&auth){images.push(...results);preview()}
  $('notice').textContent='';
 }catch(e){$('notice').textContent=e.message}
 finally{loading=false;$('send').disabled=false;$('photos').value=''}
}
$('attach').onclick=()=>$('photos').click();
$('photos').onchange=()=>attach([...$('photos').files]);
$('msg').onpaste=e=>{
 const files=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));
 if(files.length){e.preventDefault();attach(files)}
};
$('box').ondragover=e=>{e.preventDefault();$('box').classList.add('drag')};
$('box').ondragleave=()=>$('box').classList.remove('drag');
$('box').ondrop=e=>{e.preventDefault();$('box').ondragleave();attach([...e.dataTransfer.files])};
function userMessage(t){
 if(!t.images?.length)return {role:'user',content:t.q};
 const content=t.images.map(image_url=>({type:'input_image',image_url,detail:'auto'}));
 if(t.q)content.push({type:'input_text',text:t.q});
 return {role:'user',content};
}
function setEffort(){
 const hide=$('model').value!=='gpt-6.1-terra'||$('web').checked||$('python').checked;
 if(hide&&$('effort').value==='none')$('effort').value='';
 $('none').disabled=$('none').hidden=hide;
}
$('model').onchange=$('web').onchange=$('python').onchange=setEffort;
function request(t,input){
 const body={model:t.model,input,stream:true,store:false},tools=[];
 if(t.effort)body.reasoning={effort:t.effort};
 if(t.web)tools.push({type:'web_search'});
 if(t.python)tools.push({type:'code_interpreter',container:{type:'auto'}});
 if(tools.length)body.tools=tools;
 return body;
}
function finish(t,output){
 let answer='',refs=[],calls=[];
 for(const item of output||[]){
  if(item.type==='web_search_call'||item.type==='code_interpreter_call'){
   calls.push({id:item.id,name:item.type==='web_search_call'?'联网搜索':'Python',status:item.status,code:item.code});continue;
  }
  if(item.type!=='message')continue;
  for(const p of item.content||[]){
   const s=p.text||p.refusal||'';
   if(answer)answer+='\n\n';
   for(const a of p.annotations||[]){
    if(a.type==='url_citation'||a.type==='container_file_citation'){
     refs.push({...a,start:answer.length+a.start_index,end:answer.length+a.end_index});
    }
   }
   answer+=s;
  }
 }
 if(answer)t.a=answer;
 t.refs=refs;t.calls=calls;
}
async function downloadFile(ref,b){
 if(!auth)return;
 b.disabled=true;
 try{
  const r=await fetch('https://api.openai.com/v1/containers/'+ref.container_id+'/files/'+ref.file_id+'/content',
   {headers:{Authorization:'Bearer '+auth.key},redirect:'error',credentials:'omit'});
  if(!r.ok)throw Error();
  const link=el('a');link.download=ref.filename||'result';link.href=URL.createObjectURL(await r.blob());
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 }catch{$('notice').textContent='下载失败，请检查密钥。Python 容器也可能已过期。'}
 finally{b.disabled=false}
}
function answerBody(body,t){
 let pos=0;
 for(const a of Array.isArray(t.refs)?t.refs:[]){
  if(!a)continue;
  let link;
  if(a.type==='url_citation'){
   try{
    const u=new URL(a.url);if(!['http:','https:'].includes(u.protocol))continue;
    link=el('a',u.hostname);link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';link.title=a.title||u.href;
   }catch{continue}
  }else if(a.type==='container_file_citation'&&/^cntr_[a-zA-Z0-9_-]+$/.test(a.container_id)&&/^cfile_[a-zA-Z0-9_-]+$/.test(a.file_id)){
   link=el('button','↓ '+a.filename);link.onclick=()=>downloadFile(a,link);
  }else continue;
  link.className='cite';
  const range=Number.isInteger(a.start)&&Number.isInteger(a.end)&&a.start>=pos&&a.end>=a.start&&a.end<=t.a.length;
  const start=range?a.start:t.a.length;
  format(body,t.a.slice(pos,start));body.append(' ',link,' ');pos=range?a.end:start;
 }
 format(body,t.a.slice(pos));
}
function toolDetails(a,t){
 for(const c of Array.isArray(t.calls)?t.calls:[]){
  if(!c)continue;
  const label=c.name+' · '+(c.status==='completed'?'已完成':c.status||'已调用');
  if(c.code){const d=el('details');d.append(el('summary',label),el('pre',c.code));a.append(d)}
  else a.append(el('small',label+'  '));
 }
}
function format(node,s){
 const tick=String.fromCharCode(96);
 s.split(tick.repeat(3)).forEach((part,i)=>{
  if(i%2){node.append(el('pre',part.replace(/^[\w+#.-]*\n/,'')));return}
  for(const p of part.split(/(\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60)/g)){
   if(p.startsWith('**')&&p.endsWith('**')&&p.length>4)node.append(el('strong',p.slice(2,-2)));
   else if(p.startsWith(tick)&&p.endsWith(tick)&&p.length>2)node.append(el('code',p.slice(1,-1)));
   else node.append(p);
  }
 });
}
// Standard USD per million tokens, scaled by 100 for integer arithmetic.
// Columns: ordinary input, cache read, 30m write, 12h write, output.
// https://developers.openai.com/api/docs/pricing
const rates=new Map([
 ['gpt-6.1-terra',[[100,5,125,250,500],[200,10,250,500,750]]],
 ['gpt-6.2-sol',[[200,10,250,500,1000],[400,20,500,1000,1500]]],
 ['gpt-6.3-astra',[[800,40,1000,2000,4000],[1600,80,2000,4000,6000]]]
]);
function price(t){
 const u=t.usage,rate=rates.get(t.model)?.[u?.input_tokens>272000?1:0];
 if(!u||!rate)return null;
 const i=u.input_tokens,o=u.output_tokens,d=u.input_tokens_details||{};
 const c=d.cached_tokens??0,split=d.cache_write_tokens_details;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 if(![i,o,c].every(count)||c>i)return null;
 let short=split?.ttl_30m_tokens,long=split?.ttl_12h_tokens;
 const w=d.cache_write_tokens;
 if(![short,long,w].every(n=>n==null||count(n)))return null;
 const notes=[];let lower=false;
 if(d.cached_tokens==null&&i>=1024)return null;
 if(short==null&&long==null){
  // Quill does not override the API's default 30-minute retention.
  short=w??0;long=0;
  if(w>0)notes.push('未返回期限，按默认 30 分钟计算');
  lower=w==null&&i>=1024&&c<i;
  if(lower)notes.push('未返回写入量，仅显示费用下限');
 }else if(short==null||long==null){
  if(w==null)return null;
  short??=w-long;long??=w-short;
 }
 const writes=short+long,ordinary=i-c-writes;
 if(![short,long,ordinary].every(count)||(w!=null&&writes!==w))return null;
 const tokens=[ordinary,c,short,long,o];
 const parts=tokens.map((n,k)=>n*rate[k]);
 const amount=parts.reduce((a,b)=>a+b,0);
 if(!count(amount))return null;
 return {amount,tokens,parts,writes,notes,lower};
}
// Integer amounts use millionths of a cent. Standard web search: 1 cent per call.
const SEARCH_FEE=1_000_000;
function cents(amount){
 return (amount/1e6).toFixed(6).replace(/(\.\d{2,5}?)0+$/,'$1')+'¢';
}
function toolCost(t){
 const seen=new Set();
 let searches=0,python=false,unknown=false;
 for(const c of Array.isArray(t.calls)?t.calls:[]){
  if(c?.name==='Python'){python=true;continue}
  if(c?.name!=='联网搜索')continue;
  if(c.status!=='completed'){unknown=true;continue}
  if(c.id&&seen.has(c.id))continue;
  if(c.id)seen.add(c.id);
  searches++;
 }
 if((t.web||t.python)&&!Array.isArray(t.calls))unknown=true;
 return {searches,amount:searches*SEARCH_FEE,python,unknown};
}
function breakdown(p){
 const names=['普通输入','缓存读取','写入 30 分钟','写入 12 小时','输出'];
 const lines=names.map((name,k)=>name+'  '+p.tokens[k].toLocaleString()+'  '+cents(p.parts[k]));
 if(p.lower){
  lines[0]='未命中输入（按普通价）  '+p.tokens[0].toLocaleString()+'  '+cents(p.parts[0]);
  lines.splice(2,2);
 }
 return [...lines,...p.notes].join('\n');
}
function bottom(){const s=$('scroll');s.scrollTop=s.scrollHeight}
function render(){
 $('list').replaceChildren();$('log').replaceChildren();
 for(const c of chats){
  const b=el('button',c.turns[0]?.q||(c.turns[0]?.images?.length?'图片对话':'新对话'));
  if(c===current)b.className='active';
  b.disabled=!!controller;b.onclick=()=>choose(c);$('list').append(b);
 }
 const turns=current.turns;
 $('intro').hidden=!!turns.length;
 for(const id of ['add','new','model','limit','settings','effort','attach','web','python','import'])$(id).disabled=!!controller;
 $('del').disabled=!!controller||!turns.length;
 $('send').textContent=controller?'■':'↑';
 $('send').ariaLabel=controller?'停止':'发送';
 let total=0,cost=0,count=0,lower=false,partial=false,assumed=false;
 let searches=0,python=false,unverified=false;
 for(const t of turns){
  const q=el('article',t.q);q.className='user body';
  if(t.images?.length){const pics=el('div');pics.className='photos';showImages(pics,t.images);q.append(pics)}
  const a=el('article'),body=el('div');body.className='body';
  answerBody(body,t);a.append(el('small',t.model+' · '+(t.effort||'默认')+'  '));toolDetails(a,t);a.append(body);
  if(!t.done)a.append(el('small',controller&&t===turns.at(-1)?'正在生成…':'未完成 · 不计入后续上下文'));
  const copy=el('button','复制');
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(t.a);copy.textContent='已复制'}catch{copy.textContent='请手动复制'}};
  if(t.a)a.append(copy);
  if(!controller){
   const edit=el('button','重新编辑问题');edit.onclick=()=>{images=[...(t.images||[])];preview();draft(t.q)};a.append(edit);
  }
  const tools=toolCost(t);
  if(t.usage||tools.searches||tools.python){
   const u=t.usage,p=price(t),d=el('details');
   total+=Number(u?.total_tokens) || (Number(u?.input_tokens)+Number(u?.output_tokens)||0);
   if(p){
    cost+=p.amount;count++;
    lower||=p.lower;assumed||=!p.lower&&p.notes.length>0;
   }else partial=true;
   searches+=tools.searches;cost+=tools.amount;
   python||=tools.python;unverified||=tools.unknown;
   const parts=[];
   if(u){
    const read=u.input_tokens_details?.cached_tokens??(u.input_tokens<1024?0:'未知');
    parts.push('输入 '+u.input_tokens,'命中 '+read,'写入 '+(p&&!p.lower?p.writes:'未知'),'输出 '+u.output_tokens);
   }
   if(tools.searches)parts.push('搜索 × '+tools.searches);
   const sum=(p?.amount??0)+tools.amount;
   const fee=p||tools.searches?(p?.lower?'至少 ':'约 ')+cents(sum):'费用未知';
   parts.push(fee+(p?.notes.length?' *':''));
   if(!p)parts.push('Token 费未知');
   if(tools.python)parts.push('未含 Python 容器费');
   if(tools.unknown)parts.push('工具用量不完整');
   d.append(el('summary',parts.join(' · ')));
   const lines=p?[breakdown(p),'Token 小计  '+cents(p.amount)]:['Token 费未知'];
   if(tools.searches)lines.push('联网搜索 × '+tools.searches+'  '+cents(tools.amount));
   if(tools.python)lines.push('Python 容器费未计入');
   if(tools.unknown)lines.push('仅统计已确认完成的搜索');
   if(p||tools.searches)lines.push('已统计合计  '+fee);
   d.append(el('pre',lines.join('\n')));
   if(u)d.append(el('pre',JSON.stringify(u,null,2)));
   a.append(d);
  }else if(t.done||t!==turns.at(-1)||!controller)partial=true;
  $('log').append(q,a);
 }
 const notes=[python&&'未含 Python 容器费',unverified&&'工具用量不完整',lower&&'写入量缺失',assumed&&'部分按默认期限',partial&&'部分用量未计入'].filter(Boolean);
 const stats=['累计 '+total.toLocaleString()+' tokens'];
 if(searches)stats.push('搜索 × '+searches);
 stats.push(count||searches?(lower?'至少 ':'约 ')+cents(cost):'费用未知');
 $('stats').textContent=total||count||searches||python?stats.join(' · ')+(notes.length?'（'+notes.join('，')+'）':''):partial?'未取得用量':'Enter 发送 · Shift + Enter 换行';
 bottom();
}
function draft(s){$('msg').value=s;$('msg').oninput();$('msg').focus()}
function choose(c){
 if(controller)return;
 current=c||{turns:[]};document.body.classList.remove('open');$('notice').textContent='';
 images=[];preview();draft('');render();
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
$('settings').onclick=()=>lock();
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
 return (n<0?[]:valid.slice(-n)).flatMap(t=>[userMessage(t),{role:'assistant',content:t.a}]);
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
   if(e.type==='response.output_item.added'){
    if(e.item.type==='web_search_call')$('notice').textContent='正在联网搜索…';
    if(e.item.type==='code_interpreter_call')$('notice').textContent='正在运行 Python…';
   }
   if(e.type==='response.output_item.done')$('notice').textContent='';
   if(e.response?.usage)t.usage=e.response.usage;
   if(e.type==='response.completed'){
    finish(t,e.response?.output);$('notice').textContent='';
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
 const q=$('msg').value.trim();if(loading||(!q&&!images.length))return;
 if(!auth)return $('settings').click();
 const t={q,a:'',model:$('model').value,done:false,images,effort:$('effort').value,web:$('web').checked,python:$('python').checked};
 const input=context(current.turns,Number($('limit').value));input.push(userMessage(t));
 images=[];preview();
 current.turns.push(t);chats=[current,...chats.filter(c=>c!==current)];
 controller=new AbortController();$('notice').textContent='';draft('');save();render();
 const body=$('log').lastChild.querySelector('.body'),s=$('scroll');
 try{
  const res=await fetch(api,{method:'POST',redirect:'error',credentials:'omit',signal:controller.signal,
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.key},
   body:JSON.stringify(request(t,input))});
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
 finally{controller=null;save();render();if(!t.a&&!$('msg').value){images=[...t.images];preview();draft(q)}}
}
$('send').onclick=send;
$('msg').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&!controller){e.preventDefault();send()}};
[...$('intro').querySelectorAll('button')].forEach((b,i)=>b.onclick=()=>draft(i===0?'ping':i===1?'请审查以下代码，指出潜在错误并给出最小修改方案。\n':'请检查下述论证的隐含假设，并尝试构造反例。\n'));
async function start(){
 try{await openHistory()}catch{storageError()}
 current=chats[0]||{turns:[]};setEffort();render();
 $('connect').disabled=false;

try{
 const key=sessionStorage.getItem(slot);
 if(key&&/^sk-[!-~]+$/.test(key))auth={key,remember:true};
}catch{}
$('remember').checked=!!auth;
if(auth)unlock();else lock();
}
start();
