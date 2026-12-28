// Inspect only the tab where the user clicked the extension.
chrome.action.onClicked.addListener(async tab=>{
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
 const k=crypto.randomUUID();
 await chrome.storage.session.set({[k]:Array.from(list.values()).slice(0,100)});
 await chrome.tabs.create({url:chrome.runtime.getURL('import.html#'+k)});
});
