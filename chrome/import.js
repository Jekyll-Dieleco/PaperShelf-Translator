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
let job;
if(key){
 const data=await chrome.storage.session.get(key);
 job=data[key];
 for(const item of job?.links||[])add(item);
 if(job?.message)$('errors').textContent=job.message;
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
$('home').onclick=()=>navigate('home');
$('library').onclick=()=>navigate('library');
function status(text){$('status').textContent=text;$('hint').textContent=text}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const guidance='在桌面版托盘菜单选择「连接 Chrome 扩展」，输入扩展 ID '+chrome.runtime.id+'。';
$('connect').textContent=guidance;
async function available(){
 try{
  const r=await fetch(home+'reader/article.html',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1500)});
  return r.ok&&(await r.text()).includes('papershelf-article-v1');
 }catch{return false}
}
async function ensure(){
 if(await available())return;
 status('正在唤起本机 PaperShelf…');
 let response;
 try{response=await chrome.runtime.sendNativeMessage('org.papershelf.launcher',{op:'start'})}
 catch{throw Error('无法唤起程序，请先双击桌面版。'+guidance)}
 if(!response?.ok)throw Error('请先安装并启动 PaperShelf 1.3 或更高版本。');
 for(let i=0;i<100;i++){
  await wait(600);
  if(await available())return;
 }
 throw Error('服务仍未就绪，请检查系统托盘，稍后重试。');
}
async function navigate(mode){
 try{
  await ensure();
  location.replace(home+({settings:'?settings=1',library:'reader/',home:''})[mode]);
 }catch(e){status(e.message)}
}
async function inject(tabId,func,...args){
 const [r]=await chrome.scripting.executeScript({target:{tabId},func,args});
 if(!r||r.result===false)throw Error('工作台连接已失效，请重新导入。');
 return r.result;
}
async function workspace(){
 const current=await chrome.tabs.getCurrent();
 const tab=await chrome.tabs.create({url:home,windowId:current.windowId,index:current.index+1,active:false});
 for(let i=0;i<100;i++){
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
 throw Error('工作台连接失败，请先运行 PaperShelf 1.3 或更新版本，再点击导入。');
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
// Read only the PDF rendered in the original document. A navigation invalidates the document ID.
async function viewerFile(item,name){
 if(!item.source)return null;
 const target={tabId:item.source.tab,documentIds:[item.source.docId]};
 const id=crypto.randomUUID();
 async function call(func,...args){
  const [r]=await chrome.scripting.executeScript({target,func,args});
  return r.result;
 }
 const size=await call(async(raw,key,limit)=>{
  const url=new URL(raw);
  if(!['https:','blob:','http:'].includes(url.protocol)||url.origin!==location.origin||url.origin==='null')return 0;
  if(document.contentType==='application/pdf'&&location.href.split('#')[0]!==url.href)return 0;
  const response=await fetch(url.href,{cache:'force-cache',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(45000)});
  if(!response.ok||response.status===206||Number(response.headers.get('content-length'))>limit)return 0;
  const blocks=[],reader=response.body.getReader();let size=0;
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>limit){await reader.cancel();return 0}blocks.push(value);
  }
  const file=new Blob(blocks,{type:'application/pdf'});
  if(!(await file.slice(0,1024).text()).includes('%PDF-'))return 0;
  const storage=globalThis.paperPDFs??=new Map();
  storage.set(key,file);
  setTimeout(()=>storage.delete(key),180000);
  return file.size;
 },item.url,id,limit);
 if(!size)return null;
 const blocks=[];
 for(let start=0;start<size;start+=786432){
  const encoded=await call((key,start)=>{
   const file=globalThis.paperPDFs?.get(key);
   if(!file)return null;
   return new Promise(resolve=>{
    const r=new FileReader();
    r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>resolve(null);
    r.readAsDataURL(file.slice(start,start+786432));
    if(start+786432>=file.size)globalThis.paperPDFs.delete(key);
   });
  },id,start);
  if(!encoded)throw Error('PDF 阅读页已关闭，请重新打开原件。');
  const decoded=atob(encoded),bytes=new Uint8Array(decoded.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i);
  blocks.push(bytes);
 }
 const file=new File(blocks,name,{type:'application/pdf'});
 if(file.size!==size)throw Error('原始 PDF 未传输完整。');
 return file;
}
async function fileFor(item){
 if(item.file)return item.file;
 const u=new URL(item.url);
 if(u.username||u.password)throw Error('链接中不能包含凭据。');
 const filename=decodeURIComponent(u.pathname.split('/').pop()||'paper').replace(/\.pdf$/i,'').replace(/[^\w.\- \u4e00-\u9fff]/gu,'_').slice(0,90);
 const name=(filename||'paper')+'.pdf';
 if(item.source){
  const original=await viewerFile(item,name).catch(()=>null);
  if(original)return original;
 }
 if(u.protocol==='file:'){
  if(!await chrome.extension.isAllowedFileSchemeAccess())throw Error('当前未开启本地文件访问。可在 Chrome 扩展详情中允许访问文件网址，或直接把 PDF 拖到此处。');
 }else if(u.protocol!=='https:')throw Error('无法取得完整原件，请下载 PDF 后拖到此处。');
 const response=await fetch(u.href,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(60000)});
 if(!response.ok||response.status===206)throw Error('无法取得完整原件，请下载后拖到此处。');
 if(Number(response.headers.get('content-length'))>limit)throw Error('文件超过 128 MB');
 const reader=response.body.getReader(),blocks=[];
 let size=0;
 for(;;){
  const {value,done}=await reader.read();if(done)break;
  size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('文件超过 128 MB')}
  blocks.push(value);
 }
 return new File(blocks,name,{type:'application/pdf'});
}
$('send').onclick=async()=>{
 if(running)return;
 const batch=selected(),problems=[];
 const hosts=[...new Set(batch.filter(c=>c.url).map(c=>'https://'+new URL(c.url).hostname+'/*'))];
 running=true;update();$('errors').textContent='';
 try{
  if(hosts.length&&!await chrome.permissions.request({origins:hosts}))throw Error('未获得所选网站的访问权限，请改用本地 PDF。');
  status('正在连接本机工作台…');
  await ensure();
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
  await deliver(tab,sent.length,false);
  for(const c of sent)c.box.checked=false;
  status('已送入工作台 '+sent.length+' 篇，请在工作台确认翻译。');
  await chrome.tabs.update(tab,{active:true});
 }catch(e){$('errors').textContent=e.message;status('导入未完成。')}
 finally{running=false;update()}
};
async function deliver(tab,count,quick,page=0){
  await inject(tab,(expected,count,quick,page)=>{
   const data=globalThis.paperTransfer;
   const input=document.querySelector('#panel .input-file input[type=file]');
   if(location.origin+'/'!==expected||!input||!data||data.listing.files.length!==count)return false;
   if(quick){
    let started=false,watch;
    const finish=id=>{
     if(!/^[a-f0-9]{32}$/.test(id))return;
     clearInterval(watch);location.replace('/reader/?doc='+id+(page?'&page='+page:''));
    };
    let checking=false;
    watch=setInterval(async()=>{
     if(checking)return;
     checking=true;
     try{
      const frame=document.querySelector('#shelf iframe');
      if(!frame||!frame.src)return;
      const query=new URL(frame.src).searchParams;
      if(query.has('doc')&&started){finish(query.get('doc'));return}
      if(query.has('resolve')){
       const token=query.get('resolve');
       if(!/^[a-f0-9]{32}$/.test(token))return;
       const result=await fetch('/paper-api/options/'+token).then(r=>r.json());
       const match=result.items[0].matches.find(r=>r.versions.dual||r.versions.mono);
       if(match)finish(match.versions.dual||match.versions.mono);
       else if(!started){
        const next=frame.contentDocument?.querySelector('#apply');
        if(next&&!next.disabled&&frame.contentDocument.querySelector('#choices input[value="new"]:checked')){
         started=true;next.click();
        }
       }
       return;
      }
      if(!started&&query.has('upload')&&document.querySelector('#panel .input-file')){
       const button=document.querySelector('#start-paper');
       const plan=document.querySelector('#paper-plan textarea,#paper-plan input');
       if(button&&!button.disabled&&plan){
        started=true;
        plan.value='papershelf-layout';plan.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
        await new Promise(r=>setTimeout(r,220));
        if(document.querySelector('#shelf iframe')?.src===frame.src)button.click();
       }
      }
      if(started&&document.querySelector('.jobs .bad'))clearInterval(watch);
     }finally{checking=false}
    },350);
    setTimeout(()=>{if(!started)clearInterval(watch)},90000);
   }
   input.files=data.listing.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
   delete globalThis.paperTransfer;return true;
  },home,count,quick,page);
}
async function translate(){
 $('quick').hidden=false;$('batch').hidden=true;$('again').disabled=true;$('fallback').disabled=true;
 $('what').textContent='翻译当前 PDF';
 status('正在连接本机工作台…');
 try{
  await ensure();
  status('正在读取原始 PDF…');
  const file=await fileFor(job);
  if(!(await file.slice(0,1024).text()).includes('%PDF-'))throw Error('页面没有返回 PDF 原件，请下载后拖到此处。');
  status('正在传入原始 PDF，保留版式并生成双语对照…');
  const tab=await workspace();
  await transfer(tab,file);await deliver(tab,1,true,job.page||0);
  await chrome.tabs.update(tab,{active:true});
  window.close();
 }catch(e){
  $('what').textContent='尚未开始翻译';
  status(e.message==='Failed to fetch'?'无法直接取得 PDF。请将原始文件拖到此处，或改用批量导入。':e.message);
  $('again').disabled=false;$('fallback').disabled=false;
 }
}
$('fallback').onclick=()=>{
 $('quick').hidden=true;$('batch').hidden=false;status('');
 if(job?.url&&job.url.startsWith('https://'))add({url:job.url});
 job=null;
};
$('again').onclick=()=>job.mode==='pdf'?translate():navigate(job.mode);
$('quick').ondragover=e=>e.preventDefault();
$('quick').ondrop=e=>{
 e.preventDefault();
 const file=e.dataTransfer.files[0];
 if(job.mode!=='pdf'||$('again').disabled||!file)return;
 if(file.size>limit||!file.name.toLowerCase().endsWith('.pdf')){status('请拖入 128 MB 以内的 PDF。');return}
 job={mode:'pdf',file};translate();
};
if(job?.mode==='pdf')translate();
else if(['settings','home','library'].includes(job?.mode)){
 $('quick').hidden=false;$('batch').hidden=true;$('what').textContent='正在打开 PaperShelf';navigate(job.mode);
}
