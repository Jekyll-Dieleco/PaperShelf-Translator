const $=id=>document.getElementById(id);
const show=text=>$('status').textContent=text;
let items=[],nodes=[],active,done=0;
$('toggle').onclick=()=>{$('toggle').textContent=document.body.classList.toggle('single')?'双语对照':'只看译文'};
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(nodes.map(n=>n.textContent).filter(Boolean).join('\n\n'));$('copy').textContent='已复制';setTimeout(()=>$('copy').textContent='复制译文',1400)}
 catch{show('请选中译文后按 Ctrl+C 复制')}
};
$('action').onclick=()=>active?active.abort():run();
async function run(){
 const start=done;
 if(active||start>=items.length)return;
 active=new AbortController();
 $('action').textContent='停止';$('action').disabled=false;show('正在连接翻译服务…');
 const pending=items.slice(start);
 nodes[start].textContent='';
 try{
  const res=await fetch('/paper-api/article',{method:'POST',headers:{'Content-Type':'application/json','X-Paper-Library':'local'},body:JSON.stringify({paragraphs:pending}),signal:active.signal});
  if(!res.ok)throw Error('无法翻译，请检查正文长度和本机服务。');
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer='',complete=false;
  for(;;){
   const chunk=await reader.read();if(chunk.done)break;
   buffer+=chunk.value;
   const lines=buffer.split('\n');buffer=lines.pop();
   for(const line of lines){
    const msg=JSON.parse(line);
    if(msg.error)throw Error(msg.error);
    if(msg.language)$('target').textContent='译文 · '+msg.language;
    if(msg.done){complete=true;continue}
    if(Number.isInteger(msg.index)){
     const i=start+msg.index;
     nodes[i].textContent+=(nodes[i].textContent?' ':'')+msg.text;
     done=i+(msg.last?1:0);
     $('copy').disabled=false;
     $('progress').value=(i+1)/items.length;
     show('正在翻译  '+(i+1)+' / '+items.length+' 段');
    }
   }
  }
  if(!complete)throw Error('连接中断，点击继续重试。');
  done=items.length;show('已完成  '+done+' 段');$('progress').value=1;
 }catch(e){show(active.signal.aborted?'已停止，保留当前译文':e.message)}
 finally{
  active=null;
  $('action').textContent=done===items.length?'已完成':'继续翻译';
  $('action').disabled=done===items.length;
 }
}
document.addEventListener('paper-article',event=>{
 const data=JSON.parse(event.detail);
 items=data.paragraphs;
 $('domain').textContent=data.domain+'   /   网页翻译';
 $('title').textContent=data.title;document.title=data.title+' · PaperShelf';
 if(data.limited)$('note').textContent='正文超过单次上限，只导入了前 '+items.length+' 段。可以选中剩余文字后再次翻译。';
 for(const value of items){
  const row=document.createElement('section'),p=document.createElement('p'),out=document.createElement('p');
  p.textContent=value;row.append(p,out);document.querySelector('article').append(row);nodes.push(out);
 }
 run();
},{once:true});
document.documentElement.dataset.paperArticle='ready';
