"""Local HTTP integration checks. The translator is a stub with no network access."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

sys.path[:0] = [str(Path(__file__).resolve().parents[1] / "app"),
                str(Path(sys.argv[1]).resolve() / "site-packages")]
from fastapi import FastAPI
from fastapi.testclient import TestClient
import library

class Translator:
    def translate(self, text, ignore_cache):
        assert ignore_cache
        assert library.pending
        if text == "fail":
            raise ValueError("private error")
        return "RESULT " + text

sys.modules["pdf2zh_next.translator"] = SimpleNamespace(get_translator=lambda _: Translator())
config = SimpleNamespace(basic=SimpleNamespace(), translation=SimpleNamespace(lang_out="zh-CN"),
                         validate_settings=lambda: None)

with TemporaryDirectory() as tmp:
    library.ROOT = root = Path(tmp) / "app"
    library.DB = root / "data" / "paper-library"
    library.DOCS = root / "pdf2zh_files"
    library.BIN = library.DB / "trash"
    library.OLD = root / "early"
    library.WEB = root / "reader"
    library.WEB.mkdir(parents=True)
    app = FastAPI()
    library.install(SimpleNamespace(app=app, block_thread=lambda: None), False, lambda: config)
    origin = "http://127.0.0.1:7861"
    headers = {"Origin": origin, "X-Paper-Library": "local"}
    endpoint = "/paper-api/article"
    with TestClient(app, base_url=origin) as client:
        payload = {"paragraphs": ["line", "A"*1350]}
        assert client.post(endpoint, json=payload).status_code == 403
        assert client.post(endpoint, json=payload, headers={**headers, "Origin": "https://example.org"}).status_code == 403
        extension = "chrome-extension://" + "a"*32
        other = "chrome-extension://" + "b"*32
        paired = {**headers, "Origin": extension, "Sec-Fetch-Site": "cross-site"}
        assert client.post(endpoint, json=payload, headers=paired).status_code == 403
        manifest = root.parent / "papershelf-native.json"
        manifest.write_text(json.dumps({"name":"org.papershelf.launcher","allowed_origins":[extension+"/"]}))
        assert client.post(endpoint, json=payload, headers=paired).status_code == 200
        assert client.post(endpoint, json=payload, headers={**paired,"Origin":other}).status_code == 403
        assert client.post("/paper-api/manage", json={}, headers=paired).status_code == 403
        manifest.unlink()
        assert client.post(endpoint, json=payload, headers=paired).status_code == 403
        response = client.post(endpoint, json=payload, headers=headers)
        rows = [json.loads(s) for s in response.text.splitlines()]
        assert rows[0] == {"total": 3, "language": "zh-CN"}
        assert rows[1]["text"] == "RESULT line"
        assert not rows[2]["last"] and rows[3]["last"] and rows[4]["done"]
        for invalid in ([], [""], ["x"*80001], ["x"]*501):
            assert client.post(endpoint, json={"paragraphs": invalid}, headers=headers).status_code == 400
        failure = client.post(endpoint, json={"paragraphs": ["fail"]}, headers=headers)
        assert '"error"' in failure.text and "private error" not in failure.text
        assert not library.pending
print("PASS article streaming, bounds, local origin, error handling and idle state")
