const home='http://127.0.0.1:7861/';
const $=id=>document.getElementById(id);
const choices=[],limit=128*1024*1024;
let running=false;
const selected=()=>choices.filter(c=>c.box.checked);
function update(){
 $('count').textContent='已选 '+selected().length+' 篇';
 $('send').disabled=running||!selected().length;
 $('select').textContent=choices.length&&selected().length===choices.length?'取消全选':'全选';
 $('select').disabled=running||!choices.length;
}
function add(source){
 const remote=!!source.url;
 if(remote&&choices.some(c=>c.url===source.url))return;
 const el=document.createElement('label');el.className='entry';
 const box=document.createElement('input');box.type='checkbox';box.checked=!remote||choices.length===0;
 const info=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small');
 title.textContent=source.name||source.url;
 sub.textContent=remote?source.url:(source.file.size/1048576).toFixed(2)+' MB';
 info.append(title,sub);el.append(box,info);
 $(remote?'links':'local').append(el);
 box.addEventListener('change',update);choices.push({...source,box});update();
}
const key=location.hash.slice(1);
if(key){
 const data=await chrome.storage.session.get(key);
 for(const item of data[key]||[])add(item);
 await chrome.storage.session.remove(key);
 history.replaceState(null,'',location.pathname);
}
update();
$('select').onclick=()=>{const value=selected().length!==choices.length;for(const c of choices)c.box.checked=value;update()};
$('add').onclick=()=>{
 try{
  const u=new URL($('url').value.trim());
  if(u.protocol!=='https:'||u.username||u.password)throw Error();
  if(u.hostname==='arxiv.org')u.pathname=u.pathname.replace(/^\/abs\//,'/pdf/');
  u.hash='';
  add({url:u.href});
  choices.find(c=>c.url===u.href).box.checked=true;
  $('url').value='';$('errors').textContent='';update();
 }catch{$('errors').textContent='请使用 HTTPS 的 PDF 直链。'}
};
$('url').onkeydown=e=>{if(e.key==='Enter')$('add').click()};
function files(list){
 for(const file of list){
  if(!/\.pdf$/i.test(file.name)){$('errors').textContent='已跳过非 PDF 文件。';continue}
  add({file,name:file.name});
 }
}
$('files').onchange=e=>{files(e.target.files);e.target.value=''};
$('upload').ondragover=e=>e.preventDefault();
$('upload').ondrop=e=>{e.preventDefault();files(e.dataTransfer.files)};
$('home').onclick=()=>chrome.tabs.create({url:home});
$('library').onclick=()=>chrome.tabs.create({url:home+'reader/'});
function status(text){$('status').textContent=text}
async function inject(tabId,func,...args){
 const [r]=await chrome.scripting.executeScript({target:{tabId},func,args});
 if(!r||r.result===false)throw Error('工作台连接已失效，请重新导入。');
 return r.result;
}
async function workspace(){
 const tab=await chrome.tabs.create({url:home,active:false});
 for(let i=0;i<60;i++){
  await new Promise(r=>setTimeout(r,350));
  try{
   const ready=await inject(tab.id,async expected=>{
    if(location.origin+'/'!==expected||location.pathname!=='/'||!document.querySelector('#panel .input-file input[type=file]'))return null;
    const data=await fetch('/paper-api/status',{cache:'no-store'}).then(r=>r.json());
    if(data.app!=='papershelf-v1'||!data.version)return 'old';
    globalThis.paperTransfer={listing:new DataTransfer(),buffers:[]};
    return 'ready';
   },home);
   if(ready==='ready')return tab.id;
   if(ready==='old')break;
  }catch{}
 }
 throw Error('连接失败，请先运行 PaperShelf 1.1 或更新版本，再点击导入。');
}
async function transfer(tab,file){
 // No background upload endpoint: hand off only to this fresh local tab's file input.
 for(let n=0;n<file.size;n+=786432){
  const end=Math.min(n+786432,file.size);
  const chunk=await new Promise((resolve,reject)=>{
   const fr=new FileReader();fr.onerror=reject;fr.onload=()=>resolve(fr.result.split(',')[1]);
   fr.readAsDataURL(file.slice(n,end));
  });
  await inject(tab,(expected,data,first,final,name)=>{
   const state=globalThis.paperTransfer;
   if(location.origin+'/'!==expected||!state)return false;
   if(first)state.buffers=[];
   const decoded=atob(data),bytes=new Uint8Array(decoded.length);
   for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);
   state.buffers.push(bytes);
   if(final){state.listing.items.add(new File(state.buffers,name,{type:'application/pdf'}));state.buffers=[]}
   return true;
  },home,chunk,n===0,end===file.size,file.name);
 }
}
async function fileFor(item){
 if(item.file)return item.file;
 const u=new URL(item.url);
 if(u.protocol!=='https:'||u.username||u.password)throw Error('只支持 HTTPS');
 const response=await fetch(u.href,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(60000)});
 if(!response.ok)throw Error('请先下载 PDF 再导入');
 if(Number(response.headers.get('content-length'))>limit)throw Error('文件超过 128 MB');
 const reader=response.body.getReader(),blocks=[];
 let size=0;
 for(;;){
  const {value,done}=await reader.read();if(done)break;
  size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('文件超过 128 MB')}
  blocks.push(value);
 }
 const filename=decodeURIComponent(u.pathname.split('/').pop()||'paper').replace(/\.pdf$/i,'').replace(/[^\w.\- \u4e00-\u9fff]/gu,'_').slice(0,90);
 return new File(blocks,(filename||'paper')+'.pdf',{type:'application/pdf'});
}
$('send').onclick=async()=>{
 if(running)return;
 const batch=selected(),problems=[];
 const hosts=[...new Set(batch.filter(c=>c.url).map(c=>'https://'+new URL(c.url).hostname+'/*'))];
 running=true;update();$('errors').textContent='';
 try{
  if(hosts.length&&!await chrome.permissions.request({origins:hosts}))throw Error('未获得所选网站的访问权限，请改用本地 PDF。');
  status('正在连接本机工作台…');
  const tab=await workspace(),sent=[];
  let size=0;
  for(const [i,c] of batch.entries()){
   status('正在载入 '+(i+1)+' / '+batch.length);
   try{
    const file=await fileFor(c);
    if(file.size>limit||size+file.size>limit*2)throw Error('请拆分导入（单篇 128 MB，单批 256 MB）');
    if(!(await file.slice(0,1024).text()).includes('%PDF-'))throw Error('未取得 PDF，请手动下载后导入');
    await transfer(tab,file);size+=file.size;sent.push(c);
   }catch(e){problems.push((c.name||new URL(c.url).hostname)+' · '+(e.message==='Failed to fetch'?'无法直接下载，请改用本地 PDF':e.message))}
  }
  $('errors').textContent=problems.join('\n');
  if(!sent.length){status('没有成功导入的 PDF。');return}
  await inject(tab,(expected,count)=>{
   const data=globalThis.paperTransfer;
   const input=document.querySelector('#panel .input-file input[type=file]');
   if(location.origin+'/'!==expected||!input||!data||data.listing.files.length!==count)return false;
   input.files=data.listing.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
   delete globalThis.paperTransfer;return true;
  },home,sent.length);
  for(const c of sent)c.box.checked=false;
  status('已送入工作台 '+sent.length+' 篇，请在工作台确认翻译。');
  await chrome.tabs.update(tab,{active:true});
 }catch(e){$('errors').textContent=e.message;status('导入未完成。')}
 finally{running=false;update()}
};
