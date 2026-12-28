importScripts('stream.js');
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
 if(mode==='batch')return batch(tab);
 if(!['translate','link'].includes(mode))return openJob({mode},tab);
 const raw=href||tab.url;
 if(!raw||raw.startsWith(studio))return batch(tab);
 let u=new URL(raw),docId,fromViewer=false;
 if(u.protocol==='chrome-extension:'){
  const file=u.searchParams.get('file')||u.searchParams.get('url');
  if(!/^https:\/\//i.test(file||''))return batch(tab);
  u=new URL(file);fromViewer=true;
 }
 if(!['https:','http:','file:','blob:'].includes(u.protocol)||u.username||u.password)return batch(tab);
 if(mode==='link'&&u.hostname==='arxiv.org')u.pathname=u.pathname.replace(/^\/abs\//,'/pdf/');
 const looksPDF=/\.pdf(?:$|[?/])/i.test(u.pathname+u.search)||/^\/pdf\//i.test(u.pathname);
 if(!href&&!fromViewer){
  let probe;
  try{
   const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:inspectDocument});
   if(r.result?.href!==raw)return;
   probe=r.result;
   docId=r.documentId;
  }catch{}
  if(probe?.pdf){
   u=new URL(probe.pdf);
   fromViewer=true;
  }else if(!looksPDF&&u.protocol!=='file:'&&u.protocol!=='blob:'){
   if(!probe)return batch(tab);
   const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[docId]},files:['inline.js']});
   if(r.result==='empty')return openJob({mode:'batch',message:'没有找到可翻译的正文。可以先选中文字，再点击图标。'},tab);
   return;
  }
 }
 if(u.username||u.password||!['http:','https:','file:','blob:'].includes(u.protocol))return batch(tab);
 const page=Number(new URLSearchParams(u.hash.slice(1)).get('page'))||Number(new URLSearchParams(new URL(raw).hash.slice(1)).get('page'));
 u.hash='';
 return openJob({mode:'pdf',url:u.href,page:Number.isSafeInteger(page)&&page>0?page:0,
  source:fromViewer&&docId?{tab:tab.id,docId}:null},tab);
}
function inspectDocument(){
 const href=location.href;
 if(document.contentType==='application/pdf')return {href,pdf:href};
 for(const pdf of document.querySelectorAll('embed[type="application/pdf"],object[type="application/pdf"],iframe[src],embed[src],object[data]')){
  const raw=pdf.getAttribute('src')||pdf.getAttribute('data');
  if(pdf.type!=='application/pdf'&&!/^blob:|\.pdf(?:$|[?#/])|\/(?:pdf|stampPDF)\/|getPDF[./?]|viewer\.html\?[^#]*file=/i.test(raw))continue;
  const rect=pdf.getBoundingClientRect();
  if(raw&&rect.width>=innerWidth*.45&&rect.height>=Math.min(360,innerHeight*.45)&&getComputedStyle(pdf).visibility==='visible'){
   try{
    let file=new URL(raw,location.href);
    if(/viewer\.html$/i.test(file.pathname)&&file.searchParams.has('file'))file=new URL(file.searchParams.get('file'),file);
    if(['https:','blob:'].includes(file.protocol))return {href,pdf:file.href};
   }catch{}
  }
 }
 if(/viewer\.html$/i.test(location.pathname)&&document.querySelector('#viewerContainer,.pdfViewer')){
  const file=new URL(href).searchParams.get('file');
  if(file)return {href,pdf:new URL(file,href).href};
 }
 return {href};
}
async function openJob(item,tab){
 const k=crypto.randomUUID();
 await chrome.storage.session.set({[k]:item});
 try{
  const target={url:chrome.runtime.getURL('import.html#'+k)};
  if(tab?.id>=0)Object.assign(target,{windowId:tab.windowId,index:tab.index+1,openerTabId:tab.id});
  await chrome.tabs.create(target);
 }catch(e){await chrome.storage.session.remove(k);throw e}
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
 await openJob({mode:'batch',links:Array.from(list.values()).slice(0,100)},tab);
}
