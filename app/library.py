"""Local paper catalogue, recoverable file operations and translation handoff."""
from pathlib import Path
from datetime import datetime
from threading import RLock
from collections import OrderedDict
from contextlib import contextmanager
import hashlib, json, os, re, secrets, tempfile, webbrowser, zipfile, time
from fastapi import HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from starlette.background import BackgroundTask

ROOT=Path(__file__).resolve().parents[2]
WEB=ROOT/'reader'
DOCS=ROOT/'pdf2zh_files'
OLD=ROOT.parent/'早期译文'
UPLOAD=ROOT/'data'/'gradio'
DB=ROOT/'data'/'paper-library'
BIN=DB/'trash'
guard=RLock()
uploads=OrderedDict()
prompts=OrderedDict()
busy=set()
pending=set()
modes=('raw','mono','dual','glossary')
archives={'all_translations.zip':('mono','dual'),'all_mono_translations.zip':('mono',),
          'all_dual_translations.zip':('dual',),'all_glossaries.zip':('glossary',)}

def check(ok,msg='记录已变化，请刷新后重试'):
    if not ok: raise ValueError(msg)

def safe(p,b):
    return p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(b)

def rel(p): return str(p.resolve().relative_to(ROOT.parent))
def key(p): return hashlib.sha256(rel(p).encode()).hexdigest()[:32]
def digest(p):
    with p.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def persist(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_suffix('.tmp')
    with temp.open('w',encoding='utf8') as f:
        json.dump(data,f,ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp,path)
def read():
    idx=DB/'records.json'
    return json.loads(idx.read_text('utf8')) if idx.exists() else {}
def save(rows): persist(DB/'records.json',rows)
def path(name):
    p=ROOT.parent/name
    check(any(p.resolve().is_relative_to(b) for b in (DOCS,OLD,BIN)) and not p.is_symlink(),'文件超出论文库范围')
    check(p.suffix.lower() in ('.pdf','.csv') or p.name in archives,'不支持的文件类型')
    return p
def title(name):
    name=str(name).strip()
    name=re.sub(r'(?i)\.pdf$','',name).strip()
    check(0<len(name)<=110 and not re.search(r'[<>:"/\\|?*\x00-\x1f]|[. ]$',name)
          and not re.match(r'^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)',name,re.I),
          '请填写 1 至 110 字的有效文件名，不要包含路径或特殊符号。')
    return name
def make(files,name,origin='任务',sha=None,group=None):
    files={k:p.resolve() for k,p in files.items() if p}
    if sha is None: sha=digest(files['raw']) if 'raw' in files else ''
    rid=key(next(iter(files.values())))
    return dict(id=rid,title=name,keys={k:key(p) for k,p in files.items()},
                files={k:rel(p) for k,p in files.items()},sha=sha,group=group or sha or rid,
                stamp=max(p.stat().st_mtime for p in files.values()),origin=origin,trash=0)
def discover(rows):
    known={v for r in rows.values() for v in r['files'].values()}
    def add(files,name,origin='任务'):
        if not files or any(rel(p) in known for p in files.values()):return
        row=make(files,name,origin)
        if row['id'] not in rows:rows[row['id']]=row
    for folder in DOCS.iterdir() if DOCS.exists() else []:
        if not folder.is_dir() or folder.resolve().parent!=DOCS or folder.name in pending:continue
        if (folder/'.in-progress').exists():continue
        pdfs=[p for p in folder.glob('*.pdf') if safe(p,DOCS) and rel(p) not in known]
        raws=[p for p in pdfs if not re.search(r'\.(dual|mono)\.pdf$',p.name,re.I)]
        others=[p for p in pdfs if p not in raws]+[p for p in folder.glob('*.glossary.csv') if safe(p,DOCS) and rel(p) not in known]
        for p in sorted(raws,key=lambda v:-len(v.stem)):
            files={'raw':p}
            for q in list(others):
                k=q.stem.rsplit('.',1)[-1].lower()
                if q.name.startswith(p.stem+'.') and k in modes and k not in files:
                    files[k]=q
                    others.remove(q)
            add(files,p.stem)
        for p in others:
            if p.suffix.lower()=='.pdf':add({p.stem.rsplit('.',1)[-1].lower():p},p.stem)
    legacy={}
    if OLD.is_dir():
        for p in OLD.glob('*.pdf'):
            if rel(p) in known or not safe(p,OLD):continue
            if ' - 全文' in p.stem:
                legacy.setdefault(p.stem.split(' - 全文')[0],{})['dual' if '对照' in p.stem else 'mono']=p
            else:add({'dual' if '对照' in p.stem else 'mono':p},p.stem,'早期译文')
    for name,files in legacy.items():add(files,name+' · 全文','早期译文')
def refresh():
    with guard:
        rows=read()
        before=len(rows)
        discover(rows)
        if len(rows)!=before:save(rows)
        return rows
def public(r):
    t=r['stamp']
    return dict(id=r['id'],group=r['group'],title=r['title'],origin=r['origin'],stamp=t,
                date=datetime.fromtimestamp(t).strftime('%Y-%m-%d %H:%M'),trash=r['trash'],
                versions={k:v for k,v in r['keys'].items() if k!='glossary'},glossary=r['keys'].get('glossary'),
                locked=r['id'] in busy or any(path(v).parent.name in pending for v in r['files'].values()))
def listings():
    return sorted([public(r) for r in refresh().values()],key=lambda x:-x['stamp'])
def taskdir(r):
    return path(next(iter(r.get('home',r['files']).values()))).parent
def names(r,new):
    old=r['title']
    for k,v in r['files'].items():
        p=path(v)
        if p.stem.startswith(old) and p.name[len(old):].startswith('.') and (k=='raw' or p.stem!=old):
            suffix=p.name[len(old):]
        else:suffix={'raw':'.pdf','dual':'.dual.pdf','mono':'.mono.pdf','glossary':'.glossary.csv'}[k]
        yield k,p,p.with_name(new+suffix)
def zip_set(rows,folder,tx):
    if folder.parent!=DOCS:return
    active=[r for r in rows.values() if not r['trash'] and taskdir(r)==folder]
    for filename,kinds in archives.items():
        dest=folder/filename
        if not dest.exists() and not active:continue
        inputs=[(k,path(r['files'][k])) for r in active for k in kinds if k in r['files']]
        if not inputs and not dest.exists():continue
        if dest.exists():tx(dest,tx.stage/('old-'+secrets.token_hex(8)+'.zip'))
        if inputs:
            tmp=tx.stage/('new-'+secrets.token_hex(8)+'.zip')
            with zipfile.ZipFile(tmp,'w') as z:
                for k,p in inputs:z.write(p,('' if k=='glossary' else k+'_')+p.name)
            tx(tmp,dest)

def recover():
    # All moves are journaled before the operation, and never replace a user file.
    for directory in DB.glob('op-*'):
        if directory.is_symlink() or directory.resolve().parent!=DB:continue
        journal=directory/'journal.json'
        if not journal.exists():continue
        j=json.loads(journal.read_text('utf8'))
        if not j.get('done'):
            for a,b in reversed(j['moves']):
                a,b=ROOT.parent/a,ROOT.parent/b
                check(all(any(x.resolve().is_relative_to(s) for s in (DOCS,OLD,BIN,directory)) for x in (a,b)))
                if b.exists() and not a.exists():
                    a.parent.mkdir(exist_ok=True,parents=True);b.rename(a)
                elif b.exists() and a.exists():raise ValueError('存在文件冲突，请保留备份后检查。')
            save(j['before'])
        for p in directory.iterdir():
            if p!=journal and p.is_file() and not p.is_symlink() and p.suffix.lower() in ('.pdf','.csv','.zip'):p.unlink()
        journal.unlink()
        directory.rmdir()

@contextmanager
def transaction(rows):
    stage=DB/('op-'+secrets.token_hex(10))
    stage.mkdir(parents=True)
    journal=stage/'journal.json'
    j={'before':json.loads(json.dumps(rows)),'moves':[]}
    persist(journal,j)
    def move(a,b):
        if a==b and a.name==b.name:return
        check(a.is_file() and not a.is_symlink() and any(a.resolve().is_relative_to(s) for s in (DOCS,OLD,BIN,stage)),'找不到原文件，请刷新。')
        check(any(b.resolve().is_relative_to(s) for s in (DOCS,OLD,BIN,stage)))
        if a==b:
            temp=stage/(secrets.token_hex(10)+a.suffix)
            move(a,temp);move(temp,b);return
        check(not b.exists(),'目标文件已存在，请先改名。')
        b.parent.mkdir(parents=True,exist_ok=True)
        j['moves'].append([rel(a),rel(b)])
        persist(journal,j)
        a.rename(b)
    move.stage=stage
    try:
        yield move
        save(rows)
        j['done']=True
        persist(journal,j)
    finally:recover()

def recycle(r,move):
    r['home']=r['files'].copy()
    for k,v in r['home'].items():
        p=path(v);q=BIN/r['id']/p.name
        move(p,q);r['files'][k]=rel(q)
    r['trash']=time.time()
def manage(op,ids,name='',confirm=False):
    with guard:
        rows=read()
        check(op in ('rename','trash','restore','purge') and ids and len(set(ids))==len(ids))
        if op=='rename':check(len(ids)==1);name=title(name)
        if op=='purge':check(confirm is True,'请确认永久删除。')
        dirs=set()
        for rid in ids:
            r=rows.get(rid)
            check(r and bool(r['trash'])==(op in ('restore','purge')))
            check(not public(r)['locked'],'正在翻译，请等任务完成后再操作。')
            if op!='purge':dirs.add(taskdir(r))
        with transaction(rows) as move:
            for rid in ids:
                r=rows[rid]
                if op=='rename':
                    for k,p,q in names(r,name):
                        move(p,q);r['files'][k]=rel(q)
                    r['title']=name
                elif op=='trash':recycle(r,move)
                elif op=='restore':
                    for k,v in r['files'].items():move(path(v),path(r['home'][k]))
                    r['files']=r.pop('home');r['trash']=0
                elif op=='purge':
                    for v in r['files'].values():
                        p=path(v);check(safe(p,BIN/rid))
                        move(p,move.stage/(secrets.token_hex(12)+p.suffix))
                    del rows[rid]
            for folder in dirs:zip_set(rows,folder,move)
        return listings()

def remember(table,value):
    token=secrets.token_hex(16)
    with guard:
        table[token]=value
        if len(table)>256:table.popitem(last=False)
    return token
def duplicates(paths):
    data=[]
    with guard:
        rows=read()
        for i,p in enumerate(paths):
            sha=digest(p)
            matches=[public(r) for r in rows.values() if not r['trash'] and r['sha']==sha]
            if matches:
                matches.sort(key=lambda x:(bool(x['versions'].get('dual') or x['versions'].get('mono')),x['stamp']),reverse=True)
                data.append(dict(i=i,name=p.name,sha=sha,matches=matches))
    return data
def prompt(data,auto=False):
    return 'resolve:'+remember(prompts,{'items':data,'auto':auto})
def on_selection(files,default):
    paths=[Path(str(f)).resolve() for f in files or []]
    if not paths or not all(safe(p,UPLOAD) and p.suffix.lower()=='.pdf' for p in paths):return default
    dup=duplicates(paths)
    return prompt(dup) if dup else default

def plan_for(paths,encoded):
    try:choices=json.loads(encoded or '{}')
    except Exception:choices={}
    result={}
    with guard:
        dupe=duplicates(paths)
        for d in dupe:
            i=d['i']
            pick=choices.get(str(i),{}) if isinstance(choices,dict) else {}
            if not isinstance(pick,dict):return None,prompt(dupe,True)
            prev=next((m for m in d['matches'] if m['id']==pick.get('id')),None)
            action=pick.get('op')
            if not prev or pick.get('sha')!=d['sha'] or action not in ('new','replace','copy','skip'):
                return None,prompt(dupe,True)
            check(action!='replace' or not prev['locked'],'指定版本正在使用，请稍后再试。')
            result[i]=dict(id=prev['id'],sha=d['sha'],op=action,group=secrets.token_hex(16) if action=='copy' else prev['group'],
                           name=title(pick.get('name','')) if action=='copy' else prev['title'])
        targets=[p['id'] for p in result.values() if p['op']=='replace']
        check(len(set(targets))==len(targets),'同一批次不能重复覆盖同一个版本。')
        busy.update(targets)
    return result,None

def commit(items):
    import pymupdf
    with guard:
        rows=read()
        new=[]
        for files,choice in items:
            for k,p in files.items():
                if not p:continue
                if k=='glossary':
                    check(safe(p,DOCS) and p.suffix.lower()=='.csv','术语表路径异常，旧版本已保留。')
                    continue
                check(safe(p,DOCS) and p.suffix.lower()=='.pdf','输出文件异常，旧版本已保留。')
                if k!='raw':
                    with pymupdf.open(p) as doc:
                        check(doc.is_pdf and not doc.needs_pass and doc.page_count>0,'译文无效，旧版本已保留。')
                        doc.load_page(0);doc.load_page(doc.page_count-1)
            check(files.get('mono') or files.get('dual'),'没有生成译文，旧版本已保留。')
            r=make(files,choice.get('name',files['raw'].stem),group=choice.get('group'))
            check(r['id'] not in rows)
            if choice:check(r['sha']==choice['sha'])
            new.append((r,choice))
        with transaction(rows) as move:
            olddirs=set()
            for r,c in new:
                if c.get('op')=='replace':
                    old=rows.get(c['id'])
                    check(old and not old['trash'] and old['sha']==r['sha'])
                    olddirs.add(taskdir(old));recycle(old,move)
                rows[r['id']]=r
            for folder in olddirs:zip_set(rows,folder,move)

def frame(value=None):
    link='/reader/'
    if isinstance(value,str) and value.startswith('resolve:') and value[8:] in prompts:
        link+='?resolve='+value[8:]
    elif value:
        p=Path(value).resolve()
        if p.suffix.lower()=='.pdf' and p.is_file():
            if safe(p,UPLOAD):link+='?upload='+remember(uploads,p)
            elif safe(p,DOCS):
                with guard:
                    fid=next((r['keys'][k] for r in read().values() for k,v in r['files'].items() if path(v)==p),key(p))
                link+='?doc='+fid
    return f'<iframe title="论文阅读器" src="{link}" allowfullscreen style="display:block;width:100%;height:clamp(580px,calc(100dvh - 148px),1800px);border:0"></iframe>'

def lookup(uid):
    with guard:
        if uid in uploads and safe(uploads[uid],UPLOAD):return uploads[uid]
        for r in read().values():
            if r['trash']:continue
            for k,v in r['keys'].items():
                if v==uid:return path(r['files'][k])
        for folder in pending:
            for p in (DOCS/folder).glob('*.pdf'):
                if safe(p,DOCS) and key(p)==uid:return p
    raise HTTPException(404)

def paired_extension(origin):
    # Never grant cross-site access to the catalogue, files or management API.
    if not re.fullmatch(r'chrome-extension://[a-p]{32}',origin or ''):return False
    try:
        host=json.loads((ROOT.parent/'papershelf-native.json').read_text(encoding='utf-8-sig'))
        return host.get('name')=='org.papershelf.launcher' and host.get('allowed_origins')==[origin+'/']
    except (OSError,ValueError,AttributeError):return False

def article_parts(paragraphs):
    if not isinstance(paragraphs,list) or not 1<=len(paragraphs)<=500:
        raise HTTPException(400,"网页段落数量异常")
    if not all(isinstance(p,str) and p.strip() for p in paragraphs) or sum(map(len,paragraphs))>80000:
        raise HTTPException(400,"网页正文过长，请选取部分文字")
    for i,p in enumerate(paragraphs):
        while len(p)>1300:
            end=max(p.rfind(sep,500,1300) for sep in (". ","。","！","？","\n"," "))+1 or 1300
            yield i,p[:end]
            p=p[end:]
        if p.strip():yield i,p

def install(demo,inbrowser,article_settings=None):
    app=demo.app
    with guard:
        recover();refresh()
    def local(req,write=False):
        if req.url.hostname not in ('127.0.0.1','localhost') or req.headers.get('sec-fetch-site')=='cross-site':raise HTTPException(403)
        if write and (req.headers.get('origin')!=str(req.base_url).rstrip('/') or req.headers.get('x-paper-library')!='local'):raise HTTPException(403)
    @app.get('/paper-api/library')
    def index(request:Request):
        local(request)
        return JSONResponse(listings(),headers={'Cache-Control':'no-store'})
    @app.get('/paper-api/status')
    def status(request:Request):
        local(request)
        return JSONResponse({'app':'papershelf-v1','version':'1.3.0','state':'busy' if pending else 'idle'},headers={'Cache-Control':'no-store'})

    @app.post('/paper-api/article')
    async def article(data:dict,request:Request):
        if not (request.url.hostname=='127.0.0.1' and request.headers.get('x-paper-library')=='local'
                and paired_extension(request.headers.get('origin'))):
            local(request,True)
        from anyio import to_thread
        from pdf2zh_next.translator import get_translator
        parts=list(article_parts(data.get('paragraphs')))
        def encode(**value):
            return json.dumps(value,ensure_ascii=False)+'\n'
        async def stream():
            handle=secrets.token_hex(16)
            pending.add(handle)
            try:
                try:
                    options=article_settings()
                    options.basic.input_files=set()
                    options.translation.glossaries=None
                    options.validate_settings()
                    engine=await to_thread.run_sync(get_translator,options)
                except Exception:
                    yield encode(error="请先在翻译设置中选择服务并保存有效的配置。")
                    return
                yield encode(total=len(parts),language=options.translation.lang_out)
                for ix,(index,text) in enumerate(parts):
                    if await request.is_disconnected():break
                    try:
                        value=await to_thread.run_sync(lambda:engine.translate(text,ignore_cache=True))
                        if not isinstance(value,str) or not value.strip():raise ValueError()
                    except Exception:
                        yield encode(error="该段翻译失败，请检查翻译设置、网络或服务额度，再继续。")
                        return
                    last=ix+1==len(parts) or parts[ix+1][0]!=index
                    yield encode(index=index,text=value.strip(),last=last)
                yield encode(done=True)
            finally:
                pending.discard(handle)
        return StreamingResponse(stream(),media_type='application/x-ndjson',headers={'Cache-Control':'no-store'})
    @app.get('/paper-api/options/{token}')
    def options(token:str,request:Request):
        local(request)
        if token not in prompts:raise HTTPException(404)
        return JSONResponse(prompts[token],headers={'Cache-Control':'no-store'})
    @app.get('/paper-api/pdf/{uid}')
    def document(uid:str,request:Request):
        local(request)
        p=lookup(uid)
        if not p.is_file():raise HTTPException(404)
        pdf=p.suffix.lower()=='.pdf'
        return FileResponse(p,media_type='application/pdf' if pdf else 'text/csv',filename=p.name,
            content_disposition_type='inline' if pdf else 'attachment',
            headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
    @app.post('/paper-api/manage')
    def edit(data:dict,request:Request):
        local(request,True)
        try:
            ids=data.get('ids')
            check(isinstance(ids,list) and all(isinstance(i,str) for i in ids))
            return manage(data.get('op'),ids,data.get('name',''),data.get('confirm'))
        except ValueError as e:raise HTTPException(409,str(e))
        except OSError:raise HTTPException(409,'文件被占用或无法写入，请关闭外部 PDF 窗口后再试。')
    @app.post('/paper-api/export')
    def bundle(data:dict,request:Request):
        local(request,True)
        out=tempfile.SpooledTemporaryFile(max_size=8*1024**2)
        try:
            with guard,zipfile.ZipFile(out,'w',allowZip64=True) as z:
                rows=read()
                for n,rid in enumerate(dict.fromkeys(data.get('ids',[])),1):
                    r=rows.get(rid)
                    if not r or r['trash']:raise HTTPException(409,'请刷新论文库后再试')
                    for k,v in r['files'].items():
                        p=path(v)
                        if data.get('kind','all') in ('all',k):z.write(p,f'{n:03d}/{p.name}')
                if not z.namelist():raise HTTPException(409,'所选记录中没有这个版本。')
            out.seek(0)
            return StreamingResponse(iter(lambda:out.read(512*1024),b''),media_type='application/zip',
                headers={'Content-Disposition':'attachment; filename="papers.zip"'},background=BackgroundTask(out.close))
        except Exception:out.close();raise
    app.mount('/reader',StaticFiles(directory=WEB,html=True),name='paper_reader')
    if inbrowser and os.getenv('PAPER_NO_BROWSER')!='1':webbrowser.open(demo.local_url)
    demo.block_thread()
