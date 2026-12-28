import sys,tempfile,shutil,zipfile
from pathlib import Path
v=Path(__file__).resolve().parent
app=Path(sys.argv[1])
sys.path[:0]=[str(v.parent/'app'),str(app/'site-packages')]
import library as m
import pymupdf
with tempfile.TemporaryDirectory(dir=v) as tmp:
    m.ROOT=Path(tmp)/'pdf2zh'
    m.DOCS=m.ROOT/'pdf2zh_files'
    m.DB=m.ROOT/'data'/'paper-library'
    m.BIN=m.DB/'trash'
    m.OLD=Path(tmp)/'early'
    m.UPLOAD=m.ROOT/'gradio'
    job=m.DOCS/'test'
    job.mkdir(parents=True)
    def pdf(p):
        with pymupdf.open() as d:
            d.new_page();d.save(p)
    for n in ('test','test.a'):
        pdf(job/(n+'.pdf'))
        pdf(job/(n+'.zh-CN.mono.pdf'))
        (job/(n+'.zh-CN.glossary.csv')).write_text('a,b')
    rows=m.refresh()
    assert len(rows)==2
    a,b=sorted(rows,key=lambda k:len(rows[k]['title']))
    keys=rows[a]['keys']
    assert len(keys)==3
    m.manage('rename',[a],'测试重命名')
    assert (job/'测试重命名.zh-CN.glossary.csv').exists() and m.read()[a]['keys']==keys
    for n in ('../a','..','nul.pdf','test.a'):
        try:m.manage('rename',[a],n)
        except ValueError:pass
        else:raise AssertionError(n)
    assert (job/'测试重命名.pdf').is_file()
    m.manage('trash',[a])
    with zipfile.ZipFile(job/'all_translations.zip') as z:assert len(z.namelist())==1
    assert not (job/'测试重命名.pdf').exists()
    m.manage('restore',[a])
    with zipfile.ZipFile(job/'all_translations.zip') as z:assert len(z.namelist())==2
    try:m.manage('purge',[a],confirm=True)
    except ValueError:pass
    else:raise AssertionError()
    original=m.read()
    try:
        with m.transaction(original) as mv:
            mv(job/'测试重命名.pdf',mv.stage/'temp.pdf')
            raise OSError('simulated failure')
    except OSError:pass
    assert (job/'测试重命名.pdf').exists() and m.read()==original
    new=m.DOCS/'later'
    new.mkdir()
    newraw=new/'dev.pdf'
    shutil.copy(job/'测试重命名.pdf',newraw)
    fake=new/'dev.zh-CN.dual.pdf'
    fake.write_bytes(b'broken file')
    try:m.commit([({'raw':newraw,'dual':fake},{'op':'replace','id':a,'sha':original[a]['sha']})])
    except Exception:pass
    else:raise AssertionError('accepted invalid PDF')
    assert (job/'测试重命名.pdf').exists() and m.read()==original and not original[a]['trash']
    print('PASS rename + glossary + group, conflict, ZIP regeneration, rollback, corrupt replacement, active record purge denied')
