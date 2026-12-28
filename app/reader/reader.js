const $=id=>document.getElementById(id);
const labels={raw:'原文',mono:'译文',dual:'双语对照'};
const params=new URLSearchParams(location.search);
if(self!==top && new URL(parent.location.href).searchParams.get('settings')==='1'){
 const dest=new URL(parent.location.href);
 dest.searchParams.delete('settings');
 parent.history.replaceState(null,'',dest);
 parent.document.querySelector('#open-settings')?.click();
}
const vendor='/reader/vendor/';
const state=k=>{try{return localStorage.getItem('paper.'+k)}catch{return null}};
const save=(k,v)=>{try{localStorage.setItem('paper.'+k,v)}catch{}};
let records=[],kind='all',current=null,uid='',page=1,zoom=1,task,pdf,engine,observer,epoch=0,layout=0,scale,boxWidth=0;
const view=$('viewport');
const status=message=>{$('status').hidden=!message;$('status').textContent=message};
const find=id=>records.find(x=>Object.values(x.versions).includes(id));
const preferred=r=>r.versions.dual||r.versions.mono||r.versions.raw;
const ready=r=>Boolean(r.versions.dual||r.versions.mono);
if(top===self) for(const a of document.querySelectorAll('.open'))a.hidden=true;
function node(name,cls,text){
 const el=document.createElement(name);el.className=cls;el.textContent=text;return el;
}
let trash=false,batch=false,selected=new Set(),expanded=new Set(),filtered=[],toastTimer;
const modal=$('modal'), box=$('content'), foot=$('foot');
const button=(text,fn,cls='')=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b};
function toast(msg,undo){
 clearTimeout(toastTimer);$('toast').replaceChildren(document.createTextNode(msg));
 if(undo)$('toast').append(button('撤销',()=>change('restore',undo)));
 $('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4800);
}
function dialog(title,description){
 $('dialogTitle').textContent=title;box.replaceChildren();foot.replaceChildren();$('warning').textContent='';
 $('dialogForm').onsubmit=e=>e.preventDefault();
 if(description)box.append(node('p','subtitle',description));
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
}
$('close').onclick=()=>modal.close();
function confirmBtn(label,fn,cls='primary'){
 const submit=button(label,async()=>{
  if(submit.disabled)return;
  submit.disabled=true;
  try{await fn()}catch(e){$('warning').textContent=e.message}finally{submit.disabled=false}
 },cls);
 foot.append(button('取消',()=>modal.close()),submit);
 $('dialogForm').onsubmit=e=>{e.preventDefault();submit.click()};
}
function setBridge(id,data){
 if(self===top)throw Error('请在翻译主页操作。');
 const t=parent.document.querySelector('#'+id+' textarea,#'+id+' input');
 if(!t)throw Error('请刷新翻译主页后重试。');
 t.value=data;t.dispatchEvent(new parent.Event('input',{bubbles:true,composed:true}));
}
function retry(r){
 const raw=r.versions.raw;if(!raw)return;
 if(self===top){window.open('/?retry='+raw,'_blank','noopener');return}
 if(parent.document.querySelector('.input-file a[download]')){
  dialog('改用这篇论文？','将替换左侧待翻译的文件列表。原文件不受影响，确认翻译前不会调用翻译服务。');
  confirmBtn('载入原文',()=>loadRaw(raw));return;
 }
 loadRaw(raw);
}
function loadRaw(raw){
 parent.sessionStorage.setItem('paper.retry',raw);
 setBridge('paper-retry',raw+':'+Date.now());modal.close();toast('正在载入原文…');
}
async function post(op,ids,extra={},zip=false){
 const r=await fetch('/paper-api/'+(zip?'export':'manage'),{method:'POST',
 headers:{'Content-Type':'application/json','X-Paper-Library':'local'},body:JSON.stringify({op,ids,...extra})});
 if(!r.ok){const err=await r.json().catch(()=>({}));throw Error(err.detail||'操作未完成，请刷新后重试。')}
 return zip?r.blob():r.json();
}
const actions={rename:'重命名',trash:'移入回收站',restore:'恢复',purge:'永久删除'};
async function change(op,ids,extra={}){
 try{
  const next=await post(op,ids,extra);
  records=next;modal.close();selected.clear();
  if(!$('reader').hidden){
   const updated=records.find(x=>x.id===current.id&&!x.trash);
   if(updated){current=updated;$('title').textContent=updated.title;$('title').title=updated.title}
   else{wide(false);reset();$('reader').hidden=true;$('library').hidden=false;if(top===self)history.replaceState(null,'','/reader/')}
  }
  draw();toast('已'+actions[op]+(ids.length>1?' · '+ids.length+' 个版本':''),op==='trash'?ids:null);
 }catch(e){if(modal.open)throw e;else toast(e.message)}
}
function rename(r){
 dialog('重命名这个版本','同步更新这个版本的原文、译文和术语表。阅读页码会保留，同组其他版本不变。');
 const f=node('input','','');f.type='text';f.value=r.title;f.maxLength=110;f.required=true;box.append(f);
 confirmBtn('保存',()=>change('rename',[r.id],{name:f.value}));f.focus();f.select();
}
function verify(op,ids){
 if(!ids.length)return;
 const one=records.find(x=>x.id===ids[0]);
 const label=ids.length===1?'「'+one.title+'」 · '+one.date:ids.length+' 个版本';
 const warn={trash:'关联原文、译文和术语表将一起移入回收站，可以恢复。',restore:'将恢复到论文库原来的分组中。',purge:'将永久删除回收站中所选版本的文件。此操作无法撤销。外部原件、软件缓存和独立备份不会被清除。'};
 dialog(actions[op]+'？',label+'。'+warn[op]);
 let check;
 if(op==='purge'){
  const line=node('label','item','');check=node('input','','');check.type='checkbox';line.append(check,'我确认永久删除所选版本');box.append(line);
 }
 confirmBtn(actions[op],()=>{if(check&&!check.checked)throw Error('请勾选永久删除确认。');return change(op,ids,{confirm:op==='purge'})},op==='purge'?'danger':'primary');
}
function exportZip(ids){
 dialog('批量下载','已选择 '+ids.length+' 个版本。每个版本会放在压缩包内独立的文件夹中。');
 const s=node('select','','');for(const [value,name] of Object.entries({all:'全部文件（含术语表）',raw:'仅原文',mono:'仅译文',dual:'仅双语对照',glossary:'仅术语表'}))s.add(new Option(name,value));
 box.append(s);
 confirmBtn('下载 ZIP',async()=>{
  const blob=await post('zip',ids,{kind:s.value},true);
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='论文库-'+ids.length+'份.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);modal.close();
 });
}
function optionViews(r){
 const group=records.filter(x=>x.group===r.group&&!x.trash).sort((a,b)=>b.stamp-a.stamp);
 dialog('历史版本',group.length+' 个版本 · 按原文内容归组。点击名称阅读，点击右侧菜单管理单个版本。');
 for(const v of group){
  const line=node('div','version','');line.append(row(v),button('···',()=>menu(v),'more'));box.append(line);
 }
}
function menu(r){
 dialog(r.title,r.date+' · '+(r.origin==='早期译文'?'早期译文':ready(r)?'已翻译':'仅原文'));
 if(r.locked){box.append(node('p','note','任务处理中，请稍后刷新。'));return}
 if(r.trash){
  box.append(button('恢复到论文库',()=>verify('restore',[r.id]),'action'),button('永久删除',()=>verify('purge',[r.id]),'action red'));return;
 }
 box.append(button('重命名',()=>rename(r),'action'));
 if(r.versions.raw)box.append(button(ready(r)?'重新翻译':'翻译原文',()=>retry(r),'action'));
 if(records.filter(x=>!x.trash&&x.group===r.group).length>1)box.append(button('查看历史版本',()=>optionViews(r),'action'));
 const links=node('div','links','');
 for(const [k,v] of Object.entries({...r.versions,glossary:r.glossary})){
  if(!v)continue;const a=node('a','','下载'+(labels[k]||'术语表'));a.href='/paper-api/pdf/'+v;a.download='';links.append(a);
 }
 box.append(links,button('移入回收站',()=>verify('trash',[r.id]),'action red'));
}
$('more').onclick=()=>menu(current);
function row(r,resume){
 const id=resume||preferred(r), b=node('button','paper'+(ready(r)?'':' pending'),'');
 const details=node('span','info',''), p=state(id)||1;
 details.append(node('b','',r.title));b.title=r.title;
 const meta=resume?'上次读到第 '+p+' 页 · '+labels[Object.keys(r.versions).find(k=>r.versions[k]===id)]:
 r.date+'　'+(r.origin==='早期译文'?'早期译文 · ':'')+(ready(r)?['raw','mono','dual'].filter(k=>r.versions[k]).map(k=>labels[k]).join(' · '):'仅原文');
 details.append(node('span','meta',meta));
 b.append(node('span','icon','PDF'),details,node('span','go',r.trash?'恢复':resume?'继续阅读 ›':'阅读 ›'));
 b.onclick=()=>{
  if(r.trash)return verify('restore',[r.id]);
  modal.close();$('duplicates').hidden=true;openBook(r,id);
 };
 return b;
}
function entry(r,group){
 const wrap=node('div','item','');
 if(batch){
  const c=node('input','','');c.type='checkbox';c.checked=selected.has(r.id);c.disabled=r.locked;
  c.setAttribute('aria-label','选择 '+r.title+' '+r.date);
  c.onchange=()=>{if(c.checked)selected.add(r.id);else selected.delete(r.id);countSelected()};
  wrap.append(c);
 }
 const main=row(r);
 if(batch){main.onclick=()=>wrap.querySelector('input').click();main.lastChild.remove()}
 wrap.append(main);
 if(group?.length>1&&!batch)wrap.append(button(expanded.has(r.group)?'收起版本 ▴':group.length+' 个版本 ▾',()=>{if(expanded.has(r.group))expanded.delete(r.group);else expanded.add(r.group);draw()},'tag'));
 if(!batch){
  const m=button('···',()=>menu(r),'more');m.setAttribute('aria-label','管理 '+r.title);m.title='管理此版本';
  wrap.append(m);
 }
 return wrap;
}
function translateSelected(ids){
 const papers=records.filter(r=>ids.includes(r.id)&&r.versions.raw&&!r.trash);
 if(!papers.length){toast("选中的记录没有可用原文");return}
 const originals=[...new Set(papers.map(r=>r.versions.raw))].join(',');
 dialog("批量翻译", "将 "+papers.length+" 篇原文载入翻译队列。"+(ids.length>papers.length?"没有原文的版本会被跳过。":"")+"请在下一步确认版本处理方式和翻译语言。");
 confirmBtn("载入队列",()=>{
  if(self===top){window.open('/?retry='+originals,'_blank','noopener');modal.close()}
  else loadRaw(originals);
 });
}
function countSelected(){
 const ids=[...selected],n=ids.length;
 $('total').textContent='已选 '+n+' / '+filtered.length;
 $('all').checked=n>0&&n===filtered.length;$('all').indeterminate=n>0&&n<filtered.length;
 $('bulk').replaceChildren();
 const ops=trash?[['恢复',()=>verify('restore',ids)],['永久删除',()=>verify('purge',ids)]]:[['批量翻译',()=>translateSelected(ids)],['批量下载',()=>exportZip(ids)],['移入回收站',()=>verify('trash',ids)]];
 for(const [text,fn] of ops){const b=button(text,fn,text==='恢复'||text==='批量翻译'?'primary':'red');b.disabled=n===0;$('bulk').append(b)}
}
function draw(){
 const q=$('search').value.trim().toLowerCase(),last=state('last'),prev=find(last);
 const all=records.filter(x=>Boolean(x.trash)===trash), groups=new Map();
 for(const r of all){
  if(!r.title.toLowerCase().includes(q)||(kind!=='all'&&(kind==='ready')!==ready(r)))continue;
  if(!groups.has(r.group))groups.set(r.group,[]);groups.get(r.group).push(r);
 }
 const count=records.filter(r=>r.trash).length;
 $('heading').textContent=trash?'回收站':'论文库';$('trash').textContent=trash?'‹ 返回论文库':'回收站'+(count?' ('+count+')':'');
 $('batch').textContent=batch?'退出批量':'批量管理';$('bar').hidden=!batch;
 $('count').textContent=trash?count+' 个可恢复版本':new Set(all.map(r=>r.group)).size+' 组论文 · '+all.length+' 条记录';
 $('rows').replaceChildren();filtered=[];
 for(const group of groups.values()){
  group.sort((a,b)=>Number(ready(b))-Number(ready(a))||b.stamp-a.stamp);
  filtered.push(...group.filter(r=>!r.locked).map(r=>r.id));
  if(batch||trash){for(const r of group)$('rows').append(entry(r));continue}
  $('rows').append(entry(group[0],group));
  if(group.length>1&&expanded.has(group[0].group)){
   const v=node('div','history','');for(const r of group.slice(1))v.append(entry(r));$('rows').append(v);
  }
 }
 selected=new Set([...selected].filter(x=>filtered.includes(x)));countSelected();
 if(!groups.size)$('rows').append(node('div','empty',all.length?'没有匹配的记录，请更换关键词或筛选条件。':trash?'回收站为空。':'上传 PDF，翻译后会自动放入这里。'));
 $('recent').hidden=!prev||!!prev?.trash||!!q||kind!=='all'||batch||trash;
 if(prev&&!prev.trash)$('recent').replaceChildren(row(prev,last));
}
async function reload(){
 try{
  const res=await fetch('/paper-api/library',{cache:'no-store'});if(!res.ok)throw Error();
  records=await res.json();draw();
 }catch{$('count').textContent='无法读取记录，请确认服务正在运行后刷新。'}
}
$('all').onchange=()=>{selected=new Set($('all').checked?filtered:[]);draw()};
$('batch').onclick=()=>{batch=!batch;selected.clear();draw()};
$('trash').onclick=()=>{trash=!trash;batch=false;selected.clear();$('search').value='';$('filters').firstElementChild.click();reload()};
$('search').oninput=()=>{selected.clear();draw()};$('refresh').onclick=reload;
for(const btn of $('filters').children)btn.onclick=()=>{
 selected.clear();kind=btn.dataset.kind;for(const b of $('filters').children)b.classList.toggle('selected',b===btn);draw();
};
async function resolveDup(token){
 const res=await fetch('/paper-api/options/'+token);
 if(!res.ok){toast('选择已过期，请重新上传。');return}
 const {items}=await res.json();$('library').hidden=true;$('duplicates').hidden=false;
 const refs=[];
 if(items.length>1){
  const bulk=node('div','actions','');
  for(const [value,label] of [['new','全部保留新版'],['replace','全部覆盖所选版本'],['skip','全部跳过']]){
   bulk.append(button(label,()=>{for(const el of $('choices').querySelectorAll('input[value="'+value+'"]'))el.click()}));
  }
  $('choices').append(bulk);
 }
 for(const d of items){
  const s=node('section','',''), sel=node('select','',''),pair=node('div','pair','');
  s.append(node('h3','',d.name),node('p','note','已保存的版本'));
  for(const r of d.matches)sel.add(new Option(r.title+' · '+r.date+' · '+(ready(r)?'已翻译':'仅原文'),r.id));
  const retryId=sessionStorage.getItem('paper.retry');
  const match=d.matches.find(x=>x.versions.raw===retryId?.split(',')[d.i]);if(match)sel.value=match.id;
  const chosen=()=>d.matches.find(x=>x.id===sel.value);
  pair.append(sel,button('直接阅读',()=>{$('duplicates').hidden=true;const r=chosen();openBook(r,preferred(r))}));s.append(pair);
  const f=node('input','','');f.type='text';f.maxLength=110;f.placeholder='另存名称';f.value=chosen().title+' 副本';f.hidden=true;
  for(const [op,label] of [['new','保留旧版本，创建新版本'],['replace','翻译成功后覆盖所选版本'],['copy','修改名称另存为独立论文'],['skip','跳过这个文件']]){
   const l=node('label','',''),c=node('input','','');c.type='radio';c.value=op;c.name='dup'+d.i;c.checked=op==='new';
   c.onchange=()=>f.hidden=op!=='copy';l.append(c,label);s.append(l);
  }
  s.append(f);refs.push({d,s,sel,f});$('choices').append(s);
 }
 const start=self===top?null:parent.document.getElementById('start-paper');
 let forwarding=false;
 const redirect=e=>{
  if(forwarding||$('duplicates').hidden)return;
  e.stopImmediatePropagation();e.preventDefault();$('apply').click();
 };
 start?.addEventListener('click',redirect,true);
 addEventListener('pagehide',()=>start?.removeEventListener('click',redirect,true),{once:true});
 $('apply').onclick=async()=>{
  const decision={};
  for(const {d,s,sel,f} of refs){
   const op=s.querySelector('input:checked').value;
   if(op==='copy'&&(!f.value.trim()||/[<>:"/\\|?*]/.test(f.value))){f.focus();toast('请填写有效的另存名称');return}
   decision[d.i]={op,id:sel.value,sha:d.sha,name:f.value.trim()};
  }
  try{
   sessionStorage.removeItem('paper.retry');setBridge('paper-plan',JSON.stringify(decision));$('apply').disabled=true;
   await new Promise(r=>setTimeout(r,220));
   forwarding=true;start.click();forwarding=false;
   setTimeout(()=>{$('apply').disabled=false},1600);
  }catch(e){toast(e.message);$('apply').disabled=false}
 };
}
$('leave').onclick=()=>{$('duplicates').hidden=true;$('library').hidden=false;reload()};

function releaseCanvas(el){
 el.wanted=false;
 el.job?.cancel();
 const cv=el.querySelector('canvas');
 if(cv)cv.width=cv.height=0;
 el.replaceChildren();
}
function clearPages(){
 observer?.disconnect();
 for(const el of view.children)releaseCanvas(el);
}
function wide(on){
 if(self===top)return;
 parent.document.body.classList.toggle('read-wide',on);
 $('wide').textContent=on?'还原':'宽屏';
}
$('wide').hidden=self===top;
$('wide').onclick=()=>wide(!parent.document.body.classList.contains('read-wide'));
addEventListener('pagehide',()=>wide(false));
function reset(){
 epoch++;layout++;clearPages();pdf=null;
 if(task)task.destroy().catch(()=>{});task=null;
 view.replaceChildren();status('');
}
$('back').onclick=()=>{
 wide(false);reset();$('library').hidden=false;$('reader').hidden=true;
 if(top===self)history.replaceState(null,'','/reader/');
 reload();
};
function update(n){
 page=Math.min(Math.max(1,n),pdf.numPages);
 $('number').value=page;$('prev').disabled=page===1;$('next').disabled=page===pdf.numPages;
 save(uid,page);
 if(!current.upload)save('last',uid);
}
function go(n){
 if(!pdf)return;
 update(Math.round(Number(n)||page));
 view.scrollTop=view.children[page-1].offsetTop-12;
}
async function renderPage(el,token){
 if(el.busy||el.firstChild||!pdf)return;
 el.busy=true;
 try{
  const sheet=await pdf.getPage(+el.dataset.n);
  if(token!==layout||!el.wanted)return;
  const vp=sheet.getViewport({scale});
  // Supersample text and line art, including when the preview pane is narrow.
  // Match the standalone backing resolution before downsampling to CSS pixels.
  const native=window.devicePixelRatio||1;
  const wideWidth=self===top?view.clientWidth:Math.max(view.clientWidth,parent.innerWidth);
  const desired=Math.max(2,native*1.5)*Math.max(1,(wideWidth-24)/Math.max(1,view.clientWidth-24));
  const dpr=Math.min(desired,Math.sqrt(13000000/(vp.width*vp.height)),8192/Math.max(vp.width,vp.height));
  el.style.width=Math.floor(vp.width)+'px';el.style.height=Math.floor(vp.height)+'px';
  el.style.setProperty('--scale-factor',scale);el.style.setProperty('--total-scale-factor',scale*sheet.userUnit);
  const cv=document.createElement('canvas');cv.width=Math.ceil(vp.width*dpr);cv.height=Math.ceil(vp.height*dpr);
  el.append(cv);
  const context=cv.getContext('2d',{alpha:false});
  context.imageSmoothingQuality='high';
  const job=sheet.render({canvasContext:context,viewport:vp,transform:[cv.width/vp.width,0,0,cv.height/vp.height,0,0]});
  el.job=job;await job.promise;
  if(token!==layout||!el.wanted)return;
  const layer=node('div','textLayer','');el.append(layer);
  const txt=new engine.TextLayer({container:layer,viewport:vp,textContentSource:sheet.streamTextContent()});
  await txt.render().catch(()=>layer.remove());
 }catch(e){
  if(token===layout&&el.wanted&&e.name!=='RenderingCancelledException')el.replaceChildren(node('div','empty','本页无法渲染，请下载 PDF 查看。'));
 }finally{
  el.busy=false;el.job=null;
  if(token===layout&&el.wanted&&!el.firstChild)renderPage(el,token);
 }
}
async function arrange(target){
 if(!pdf)return;
 const token=++layout;
 clearPages();
 const first=await pdf.getPage(1);
 if(token!==layout)return;
 const base=first.getViewport({scale:1});
 boxWidth=view.clientWidth;
 scale=Math.max(.1,(boxWidth-24)/base.width*zoom);
 const w=Math.floor(base.width*scale),h=Math.floor(base.height*scale);
 const list=document.createDocumentFragment();
 for(let i=1;i<=pdf.numPages;i++){
  const el=node('div','sheet','');el.dataset.n=i;
  el.style.width=w+'px';el.style.height=h+'px';list.append(el);
 }
 view.replaceChildren(list);
 observer=new IntersectionObserver(entries=>{
  if(token!==layout)return;
  for(const e of entries){
   const el=e.target;el.wanted=e.isIntersecting;
   if(el.wanted)renderPage(el,token);
   else releaseCanvas(el)
  }
 },{root:view,rootMargin:'260px 0px'});
 for(const el of view.children)observer.observe(el);
 $('fit').textContent=zoom===1?'适宽':Math.round(zoom*100)+'%';
 go(target);view.scrollLeft=Math.max(0,(w-boxWidth)/2);
}
let scheduled=false;
view.onscroll=()=>{
 if(scheduled)return;
 scheduled=true;
 requestAnimationFrame(()=>{
  scheduled=false;if(!pdf||!view.children.length)return;
  let l=0,r=view.children.length-1;
  const y=view.scrollTop+view.clientHeight*.38;
  while(l<r){const m=Math.ceil((l+r)/2);if(view.children[m].offsetTop<=y)l=m;else r=m-1}
  if(l+1!==page)update(l+1);
 });
};
async function openBook(r,id,target){
 reset();$('more').hidden=!!r.upload;current=r;uid=id;const token=epoch;
 $('library').hidden=true;$('reader').hidden=false;
 $('title').textContent=r.title;$('title').title=r.title;
 const url='/reader/?'+(r.upload?'upload':'doc')+'='+id;
 $('pop').href=url;if(top===self)history.replaceState(null,'',url);
 $('download').href='/paper-api/pdf/'+id;
 $('versions').replaceChildren();
 for(const k of ['raw','mono','dual']){
  const v=r.versions[k];if(!v)continue;
  const b=node('button',v===id?'selected':'',labels[k]);
  b.onclick=()=>{if(v!==id)openBook(r,v,page)};
  $('versions').append(b);
 }
 status('正在载入 PDF…');
 try{
  engine=await import('/reader/vendor/pdf.min.mjs');
  if(token!==epoch)return;
  engine.GlobalWorkerOptions.workerSrc=vendor+'pdf.worker.min.mjs';
  task=engine.getDocument({url:$('download').href,cMapUrl:vendor+'cmaps/',cMapPacked:true,standardFontDataUrl:vendor+'standard_fonts/',wasmUrl:vendor+'wasm/',iccUrl:vendor+'iccs/',isEvalSupported:false});
  const doc=await task.promise;if(token!==epoch)return;
  pdf=doc;$('pages').textContent='/ '+doc.numPages;$('number').max=doc.numPages;
  await arrange(target||Number(state(id))||1);
  if(token===epoch)status('');
 }catch(e){if(token===epoch){status('无法打开这份 PDF，可点击「下载」查看或返回论文库刷新。');console.error(e.message)}}
}
$('number').onchange=()=>go($('number').value);
$('number').onkeydown=e=>{if(e.key==='Enter'){$('number').blur();view.focus()}};
$('prev').onclick=()=>go(page-1);$('next').onclick=()=>go(page+1);
function resize(z){zoom=Math.max(.5,Math.min(3,Math.round(z*10)/10));arrange(page)}
$('fit').onclick=()=>resize(1);$('minus').onclick=()=>resize(zoom-.2);$('plus').onclick=()=>resize(zoom+.2);
$('full').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{window.open($('pop').href,'_blank','noopener')}
};
document.onfullscreenchange=()=>{$('full').textContent=document.fullscreenElement?'退出全屏':'全屏'};
document.onkeydown=e=>{
 if(e.key==='Escape'&&!modal.open&&!document.fullscreenElement)wide(false);
 if(modal.open||!pdf||e.target.tagName==='INPUT'||e.altKey||e.ctrlKey||e.metaKey)return;
 if(['ArrowRight','ArrowLeft','PageDown','PageUp'].includes(e.key)){e.preventDefault();go(page+(['ArrowRight','PageDown'].includes(e.key)?1:-1))}
};
let timer,lastDpr=window.devicePixelRatio;
function watchDensity(){
 const mq=matchMedia('(resolution: '+window.devicePixelRatio+'dppx)');
 mq.addEventListener('change',()=>{if(pdf&&lastDpr!==window.devicePixelRatio)arrange(page);lastDpr=window.devicePixelRatio;watchDensity()},{once:true});
}
watchDensity();
new ResizeObserver(()=>{clearTimeout(timer);timer=setTimeout(()=>{if(pdf&&boxWidth&&view.clientWidth!==boxWidth)arrange(page)},130)}).observe(view);
const upload=params.get('upload'),doc=params.get('doc');
if(upload&&/^[a-f0-9]{32}$/.test(upload)){
 openBook({title:'上传预览',versions:{raw:upload},upload:true},upload);
}else{
 await reload();
 if(params.has('resolve'))await resolveDup(params.get('resolve'));
 else if(doc&&find(doc)&&!find(doc).trash)openBook(find(doc),doc,Number(params.get('page'))||undefined);
 else if(self!==top){
  const link=new URL(parent.location.href),retryId=link.searchParams.get('retry');
  if(retryId&&retryId.split(',').every(id=>records.some(r=>r.versions.raw===id&&!r.trash))){
   link.searchParams.delete('retry');parent.history.replaceState(null,'',link.href);
   setTimeout(()=>loadRaw(retryId),1200);
  }
 }
}
