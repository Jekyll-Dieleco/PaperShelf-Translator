"""Exercise the queue with temporary PDFs and no translation API or HTTP server."""
import asyncio
import os
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from types import SimpleNamespace

base = Path(__file__).resolve().parents[1]
runtime = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(runtime / "site-packages"))
sys.argv = ["test", "--gui", "--ui-lang", "zh"]
os.environ["GRADIO_ANALYTICS_ENABLED"] = "False"


async def test(root):
    import pymupdf
    import pdf2zh_next

    module = root / "site-packages" / "pdf2zh_next"
    module.mkdir(parents=True)
    for file in ("library.py", "gui.py"):
        shutil.copyfile(base / "app" / file, module / file)
    upstream = runtime / "site-packages" / "pdf2zh_next"
    shutil.copyfile(upstream / "gui_translation.yaml", module / "gui_translation.yaml")
    shutil.copytree(upstream / "assets", module / "assets")
    shutil.copytree(base / "app" / "reader", root / "reader")
    pdf2zh_next.__path__.insert(0, str(module))
    from pdf2zh_next import gui, library

    assert library.ROOT == root
    state = {}
    gui.build_ui_inputs = lambda: {"state": state}
    gui.settings = SimpleNamespace(clone=lambda: None)
    gui._build_translate_settings = lambda *args: None

    async def translate(settings, path, state, report, **kwargs):
        assert library.DOCS in path.parents
        if path.stem == "broken":
            raise ValueError("PDF")
        if path.stem == "stop":
            await asyncio.sleep(5)
            raise AssertionError("Stop failed")
        out = path.with_suffix(".zh-CN.mono.pdf")
        shutil.copyfile(path, out)
        return out, None, None, {}

    gui._run_translation_task = translate
    sources = []
    for name in ("first", "broken", "last", "stop", "waiting"):
        source = root / (name + ".pdf")
        with pymupdf.open() as doc:
            doc.new_page().insert_text((72, 72), name)
            doc.save(source)
        sources.append(source)

    async for update in gui.translate_files("File", sources[:3] + sources[:1], "", ""):
        assert len(update) == 23
    assert len(library.read()) == 2
    assert [Path(p).stem for p in state["retry_files"]] == ["broken"]
    assert "跳过重复" in update[19]
    with zipfile.ZipFile(update[11]) as archive:
        assert len(archive.namelist()) == 2
        assert archive.testzip() is None
    async for update in gui.translate_files("File", sources[3:], "", ""):
        if state.get("current_task"):
            await gui.stop_translate_file(state)
    assert [Path(p).stem for p in state["retry_files"]] == ["stop", "waiting"]
    assert all(p.exists() for p in sources)
    assert not library.busy and not library.pending and not state["running_batch"]
    assert len(library.read()) == 2
    print("PASS batch continuation, deduplication, archive, stop and retry")


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp).resolve()
    os.environ["GRADIO_TEMP_DIR"] = str(root / "data" / "gradio")
    original = Path.cwd()
    try:
        os.chdir(root)
        asyncio.run(test(root))
    finally:
        os.chdir(original)
