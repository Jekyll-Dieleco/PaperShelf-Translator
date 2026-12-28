(()=>{
 const href=location.href;
 const selected=getSelection(),range=selected?.rangeCount&&!selected.isCollapsed?selected.getRangeAt(0):null;
 const old=globalThis.paperInline;
 if(old?.connected()&&old.href===href&&!range){old.toggle();return 'existing'}
 old?.close();
 const ignore='nav,footer,aside,form,script,style,noscript,button,input,textarea,select,[contenteditable],[hidden],[aria-hidden=true],[role=navigation],[role=dialog],pre,code,svg,math,.katex,.MathJax,[translate=no],[data-ps-inline]';
 const scope=range?document.body:(document.querySelector('main,[role=main]')||(document.querySelectorAll('article').length===1&&document.querySelector('article'))||document.body);
 if(!scope||document.activeElement?.matches('input,textarea,[contenteditable=true]'))return 'empty';
 const walk=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT);
 const groups=[];let size=0,limited=false;
 while(walk.nextNode()){
  const n=walk.currentNode,el=n.parentElement;
  if(!el||!n.textContent.trim()||el.closest(ignore)||!el.getClientRects().length)continue;
  if(range&&!range.intersectsNode(n))continue;
  if(getComputedStyle(el).visibility!=='visible'||(el.checkVisibility&&!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})))continue;
  const value=n.textContent.slice(range?.startContainer===n?range.startOffset:0,range?.endContainer===n?range.endOffset:undefined);
  if(!value.trim())continue;
  const block=el.closest('p,li,dt,dd,section,td,th,h1,h2,h3,h4,h5,h6,blockquote,figcaption,div,article,main,body')||scope;
  const last=groups.at(-1);
  if(size>=80000||(last?.block!==block&&groups.length>=500)){limited=true;break}
  const part=value.slice(0,80000-size);
  if(part.length<value.length)limited=true;
  size+=part.length;
  if(last?.block===block){last.source+=' '+part;last.anchor=n}
  else groups.push({source:part,block,anchor:n});
 }
 const rows=groups.filter(r=>/[\p{L}\p{N}]/u.test(r.source));
 if(!rows.length)return 'empty';
 const host=document.createElement('div');
 host.dataset.psInline='tools';
 host.style.cssText='all:initial!important;position:fixed!important;right:16px!important;bottom:20px!important;z-index:2147483647!important;display:block!important;max-width:calc(100vw - 32px)!important;color-scheme:light!important';
 const root=host.attachShadow({mode:'closed'});
 const style=document.createElement('style');
 style.textContent='div{font:13px/1.45 system-ui,"Microsoft YaHei",sans-serif;display:flex;align-items:center;gap:7px;flex-wrap:wrap;padding:9px 11px;border:1px solid #cbdedc;color:#143c40;background:#fff;border-radius:15px;box-shadow:0 5px 30px #0d39332b;max-width:min(485px,86vw)}strong{color:#08695e;font-size:14px}span{max-width:250px}button{font:inherit;font-weight:550;background:#edf6f4;color:#12695d;border:0;padding:6px 9px;border-radius:8px;cursor:pointer}button:hover{background:#d5efe9}button:last-child{color:#536d70;background:white;font-size:18px;padding:2px 6px}';
 const bar=document.createElement('div'),name=document.createElement('strong'),msg=document.createElement('span');
 msg.setAttribute('role','status');name.textContent='PaperShelf';
 bar.append(name,msg);root.append(style,bar);
 document.documentElement.append(host);
 let show=true,done=0,port,pulse,closed=false;
 function button(label,fn){
  const el=document.createElement('button');el.textContent=label;el.type='button';
  el.addEventListener('click',e=>{if(e.isTrusted)fn()});bar.append(el);return el;
 }
 const visibility=button('仅原文',toggle);
 const action=button('暂停',()=>{if(port){disconnect();msg.textContent='已暂停 '+done+'/'+rows.length;action.textContent='继续'}else run()});
 button('×',close).title='移除译文并关闭';
 function toggle(){
  show=!show;visibility.textContent=show?'仅原文':'显示译文';
  for(const r of rows)r.host?.style.setProperty('display',show?'block':'none','important');
 }
 function disconnect(){
  clearInterval(pulse);
  const prev=port;port=null;prev?.disconnect();
 }
 function close(){
  if(closed)return;
  closed=true;disconnect();clearInterval(monitor);host.remove();
  for(const r of rows)r.host?.remove();
  window.removeEventListener('pagehide',close);
  delete globalThis.paperInline;
 }
 function paint(r,text){
  if(!r.anchor.isConnected)return;
  if(!r.host){
   const el=document.createElement('span');
   el.dataset.psInline='translation';el.setAttribute('translate','no');
   el.style.cssText='display:'+(show?'block':'none')+'!important;width:auto!important;position:static!important;white-space:normal!important;clear:none!important;float:none!important;max-width:100%!important;margin:6px 0 12px!important;text-indent:0!important;';
   const printed=document.createElement('span');
   printed.dir='auto';
   printed.style.cssText='display:block;box-sizing:border-box;font:400 '+Math.max(14,Math.min(21,parseFloat(getComputedStyle(r.block).fontSize)||16))+'px/1.72 system-ui,"Microsoft YaHei",sans-serif;letter-spacing:normal;text-transform:none;overflow-wrap:anywhere;background:rgba(14,154,132,.075);color:inherit;border-inline-start:3px solid #21a390;padding:5px 12px;border-radius:3px 8px 8px 3px;user-select:text;';
   el.attachShadow({mode:'closed'}).append(printed);
   let anchor=r.anchor;
   while(anchor.parentNode&&anchor.parentNode!==r.block&&anchor.parentNode!==document.body)anchor=anchor.parentNode;
   if(r.block.matches('p,h1,h2,h3,h4,h5,h6,figcaption,blockquote')&&!r.block.parentElement?.matches('a,button'))r.block.after(el);
   else anchor.after(el);
   r.host=el;r.out=printed;
  }
  r.out.textContent+=(r.out.textContent?' ':'')+text;
 }
 function fail(text){disconnect();msg.textContent=text;action.textContent='重试'}
 function run(){
  if(closed||port||done===rows.length)return;
  const start=done;
  if(rows[start]?.out)rows[start].out.textContent='';
  const channel=port=chrome.runtime.connect({name:'paper-inline'});
  msg.textContent='正在连接…';action.textContent='暂停';
  pulse=setInterval(()=>{if(port===channel)channel.postMessage({ping:true})},18000);
  channel.onDisconnect.addListener(()=>{void chrome.runtime.lastError;if(port===channel)fail('连接已断开')});
  channel.onMessage.addListener(data=>{
   if(port!==channel||closed)return;
   if(data.error){fail(data.error);return}
   if(data.status)msg.textContent=data.status;
   if(Number.isInteger(data.index)){
    const i=start+data.index;
    paint(rows[i],data.text);done=i+(data.last?1:0);
    msg.textContent='翻译中 '+(i+1)+'/'+rows.length;
   }
   if(data.done){
    disconnect();action.hidden=true;
    msg.textContent=limited?'已达上限，可选中余下文字翻译':'已完成 '+rows.length+' 段';
   }
  });
  channel.postMessage({paragraphs:rows.slice(start).map(r=>r.source.replace(/\s+/g,' ').trim())});
 }
 const monitor=setInterval(()=>{if(!host.isConnected||location.href.split('#')[0]!==href.split('#')[0])close()},1000);
 globalThis.paperInline={href,connected:()=>host.isConnected,toggle,close};
 window.addEventListener('pagehide',close,{once:true});run();return 'inline';
})()
