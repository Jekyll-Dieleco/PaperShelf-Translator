const studio='http://127.0.0.1:7861/';
async function running(){
 try{
  const r=await fetch(studio+'reader/article.html',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1600)});
  return r.ok&&(await r.text()).includes('papershelf-article-v1');
 }catch{return false}
}
async function translatePage(port,paragraphs,signal){
 if(!await running()){
  port.postMessage({status:'正在唤起桌面版…'});
  const host=await chrome.runtime.sendNativeMessage('org.papershelf.launcher',{op:'start'}).catch(()=>null);
  if(!host?.ok)throw Error('请先连接或启动桌面版');
  for(let i=0;!await running();i++){
   if(i>=100||signal.aborted)throw Error('本机服务未就绪');
   await new Promise(r=>setTimeout(r,600));
  }
 }
 port.postMessage({status:'正在翻译…'});
 const response=await fetch(studio+'paper-api/article',{method:'POST',headers:{'Content-Type':'application/json','X-Paper-Library':'local'},body:JSON.stringify({paragraphs}),credentials:'omit',redirect:'error',signal});
 if(response.status===403)throw Error('请在托盘连接此扩展并使用桌面版 1.3');
 if(!response.ok)throw Error('本机服务无法读取正文');
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
 let buffer='';
 for(;;){
  const {done,value}=await reader.read();
  if(done)throw Error('翻译中断');
  buffer+=value;
  const lines=buffer.split('\n');buffer=lines.pop();
  for(const line of lines){
   if(!line)continue;
   const item=JSON.parse(line);
   port.postMessage(item);
   if(item.done||item.error)return;
  }
 }
}
chrome.runtime.onConnect.addListener(port=>{
 if(port.name!=='paper-inline'||port.sender?.id!==chrome.runtime.id||port.sender.frameId!==0||!/^https?:\/\//i.test(port.sender.url||''))return;
 const controller=new AbortController();
 let started=false;
 port.onDisconnect.addListener(()=>controller.abort());
 port.onMessage.addListener(data=>{
  if(started||!Array.isArray(data.paragraphs))return;
  started=true;
  translatePage(port,data.paragraphs,controller.signal).catch(e=>{
   if(!controller.signal.aborted)port.postMessage({error:e.message==='Failed to fetch'?'请检查桌面版连接':e.message});
  });
 });
});
