// Inspect only the tab where the user clicked the extension.
chrome.runtime.onInstalled.addListener(()=>{
 chrome.contextMenus.removeAll(()=>{
  for(const [id,title] of [['batch','批量导入 PDF…'],['settings','翻译设置'],['home','打开工作台'],['library','打开论文库']])
   chrome.contextMenus.create({id,title,contexts:['action']});
  chrome.contextMenus.create({id:'translate',title:'用 PaperShelf 翻译当前页面或选中文字',contexts:['page','selection'],documentUrlPatterns:['https://*/*','http://*/*']});
  chrome.contextMenus.create({id:'link',title:'用 PaperShelf 翻译 PDF 链接',contexts:['link'],targetUrlPatterns:['https://*/*']});
 });
});
chrome.contextMenus.onClicked.addListener((info,tab)=>route(tab,info.menuItemId,info.linkUrl));
chrome.action.onClicked.addListener(tab=>route(tab,'translate'));

async function route(tab,mode,href){
 let item={mode};
 if(mode==='batch')return batch(tab);
 if(mode==='translate'||mode==='link'){
  const raw=href||tab.url;
  if(!raw||!/^https?:\/\//i.test(raw)||/^http:\/\/127\.0\.0\.1:7861\//.test(raw))return batch(tab);
  const u=new URL(raw);
  if(u.username||u.password)return batch(tab);
  u.hash='';
  if(mode==='link'&&u.hostname==='arxiv.org')u.pathname=u.pathname.replace(/^\/abs\//,'/pdf/');
  const pdf=mode==='link'||/\.pdf(?:$|[?/])/i.test(u.pathname+u.search)||/^\/pdf\//i.test(u.pathname);
  if(pdf)item={mode:'pdf',url:u.href};
  else {
   try{
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:extract});
    if(result.href!==tab.url)return batch(tab);
    if(result.pdf)item={mode:'pdf',url:u.href};
    else if(result.paragraphs?.length)item={mode:'article',domain:u.hostname,...result};
    else return batch(tab);
    delete item.href;
   }catch{return batch(tab)}
  }
 }
 await openJob(item);
}
function extract(){
 const href=location.href;
 if(document.contentType==='application/pdf')return {pdf:true,href};
 const body=document.querySelector('article,main,[role="main"]')||document.body;
 const focused=document.activeElement;
 if(focused?.matches('input,textarea,[contenteditable=true]'))return {href};
 const selected=window.getSelection()?.toString().trim();
 const raw=[];
 if(selected)raw.push(selected);
 else{
  const hidden='nav,header nav,footer,aside,form,script,style,noscript,button,input,textarea,select,[contenteditable],[hidden],[aria-hidden=true],[role="navigation"],[role="dialog"]';
  const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
  let prev='',size=0;
  while(walker.nextNode()){
   const n=walker.currentNode,el=n.parentElement,t=n.textContent;
   if(!t.trim()||!el||el.closest(hidden)||!el.getClientRects().length||getComputedStyle(el).visibility!=='visible')continue;
   if(el.checkVisibility&&!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue;
   const block=el.closest('p,div,li,section,td,th,h1,h2,h3,h4,h5,h6,blockquote,pre,figcaption')||body;
   if(prev===block)raw[raw.length-1]+=' '+t;else raw.push(t);
   prev=block;size+=t.length;
   if(size>100000||raw.length>700)break;
  }
 }
 const paragraphs=[];let total=0,limited=false;
 for(const chunk of raw){
  const t=chunk.replace(/\s+/g,' ').trim();
  if(!t||!/[\p{L}\p{N}]/u.test(t))continue;
  if(paragraphs.length===500||total>=80000){limited=true;break}
  const piece=t.slice(0,80000-total);
  if(piece.length<t.length)limited=true;
  paragraphs.push(piece);total+=piece.length;
 }
 return {title:document.title.slice(0,240)||location.hostname,paragraphs,limited,href};
}
async function openJob(item){
 const k=crypto.randomUUID();
 await chrome.storage.session.set({[k]:item});
 try{await chrome.windows.create({url:chrome.runtime.getURL('import.html#'+k),type:'popup',width:900,height:760})}
 catch(e){await chrome.storage.session.remove(k);throw e}
}
async function batch(tab){
 const list=new Map();
 function add(raw,name='',direct=false){
  try{
   const u=new URL(raw);
   if(u.protocol!=='https:'||u.username||u.password)return;
   u.hash='';
   if(/^(www\.)?arxiv\.org$/i.test(u.hostname)&&u.pathname.startsWith('/abs/'))
    u.pathname=u.pathname.replace(/^\/abs\//,'/pdf/');
   if(!/\.pdf(?:$|[?/])/i.test(u.pathname+u.search)&&!/^\/pdf\//i.test(u.pathname)
      &&!/(?:^|\s)pdf(?:$|\s)/i.test(name)&&!direct)return;
   if(!list.has(u.href))list.set(u.href,{url:u.href,name:name.trim().slice(0,140)});
  }catch{}
 }
 if(tab.url)add(tab.url,tab.title||'');
 try{
  const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
   if(!location.href.startsWith('https://'))return [];
   const found=[];
   if(document.contentType==='application/pdf')found.push([location.href,document.title,true]);
   const citation=document.querySelector('meta[name="citation_pdf_url"]');
   if(citation?.content)found.push([new URL(citation.content,location.href).href,document.title,true]);
   for(const a of document.querySelectorAll('a[href]')){
    if(found.length>=100)break;
    const text=(a.innerText||a.title||'').trim().slice(0,140);
    if(/\.pdf(?:$|[?#/])|\/pdf\/|arxiv\.org\/abs\//i.test(a.href)||/\bpdf\b/i.test(text))
     found.push([a.href,text]);
   }
   return found;
  }});
  for(const entry of result)add(...entry);
 }catch{/* Browser PDF viewers may block script injection. The current URL still works. */}
 await openJob({mode:'batch',links:Array.from(list.values()).slice(0,100)});
}
