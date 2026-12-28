# 开源来源、修改记录与致谢

PaperShelf Translator 由 [Jekyll-Dieleco](https://github.com/Jekyll-Dieleco) 独立维护，项目代码按 [GNU AGPL v3.0](LICENSE) 发布。各上游项目及第三方组件保留各自的版权声明与许可条款。

**Provenance.** PaperShelf is an unofficial derivative of PDFMathTranslate-next and BabelDOC. It has an independent Git history. Selected files were adapted from the upstream Windows distribution. The repository has no GitHub fork connection or upstream endorsement.

## 直接修改的上游代码

首版修改日期为 2026-12-28。原始发行包来自 [PDFMathTranslate-next v2.10.2 Release](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/releases/tag/v2.10.2)，内含 BabelDOC 0.7.1。下表链接到对应版本的源码，便于逐文件对照。

| 本仓库文件 | 上游版本与文件 | PaperShelf 的改动 |
|---|---|---|
| [app/gui.py](app/gui.py) | [PDFMathTranslate-next 2.10.2 · pdf2zh_next/gui.py](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/blob/v2.10.2/pdf2zh_next/gui.py) | 调整布局和上传事件，加入重复检测、译文交接、阅读器及本机服务入口。 |
| [app/const.py](app/const.py) | [PDFMathTranslate-next 2.10.2 · pdf2zh_next/const.py](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/blob/v2.10.2/pdf2zh_next/const.py) | 将配置目录改到应用目录下。 |
| [app/translation_cache.py](app/translation_cache.py) | [PDFMathTranslate-next 2.10.2 · pdf2zh_next/translator/cache.py](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/blob/v2.10.2/pdf2zh_next/translator/cache.py) | 将翻译缓存改到应用目录下。 |
| [app/babeldoc_const.py](app/babeldoc_const.py) | [BabelDOC 0.7.1 · babeldoc/const.py](https://github.com/funstory-ai/BabelDOC/blob/v0.7.1/babeldoc/const.py) | 将资源缓存改到应用目录下。 |

两个项目随发行版本提供 AGPL v3.0 许可文本，见 [PDFMathTranslate-next LICENSE](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/blob/v2.10.2/LICENSE) 和 [BabelDOC LICENSE](https://github.com/funstory-ai/BabelDOC/blob/v0.7.1/LICENSE)。

感谢 [PDFMathTranslate-next 贡献者](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/graphs/contributors) 和 [BabelDOC 贡献者](https://github.com/funstory-ai/BabelDOC/graphs/contributors)。沿用上游原始 GUI 的署名，感谢 [Rongxin](https://github.com/reycn)、[hellofinch](https://github.com/hellofinch)、[awwaawwa](https://github.com/awwaawwa) 和 [zfb132](https://github.com/zfb132)。

## 运行依赖与构建工具

| 组件 | 使用及分发方式 | 许可与来源 |
|---|---|---|
| [PDF.js / pdfjs-dist 5.4.624](https://github.com/mozilla/pdf.js/tree/v5.4.624) | EXE 内含阅读器使用的浏览器模块、Worker、样式、CMap、ICC、标准字体和 WASM 资源。 | [Apache-2.0](https://github.com/mozilla/pdf.js/blob/v5.4.624/LICENSE)。安装后的 `pdf2zh/reader/vendor/` 下保留各组件的许可文件，包括字体和编解码器的单独声明。 |
| [Gradio 5.35.0](https://pypi.org/project/gradio/5.35.0/) | 上游运行包提供 Web 界面框架。 | [Apache-2.0](https://github.com/gradio-app/gradio/blob/main/LICENSE) |
| [@resvg/resvg-js 2.6.2](https://www.npmjs.com/package/@resvg/resvg-js/v/2.6.2) | 构建阶段将本项目 SVG 栅格化为多尺寸图标。 | [resvg-js](https://github.com/thx/resvg-js) · MPL-2.0 |

依赖的精确版本和完整性摘要见 [package-lock.json](package-lock.json)，文件安装映射见 [scripts/build.ps1](scripts/build.ps1)。上游运行包在首次安装时单独取得，其余依赖和数据资源遵循随包提供的许可。

## 历史来源与延伸参考

- [PDFMathTranslate 1.x](https://github.com/PDFMathTranslate/PDFMathTranslate) 是 PDFMathTranslate-next 在[上游致谢](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/blob/v2.10.2/README.md#acknowledgement)中列出的早期项目。PaperShelf 直接修改的版本和文件以上表为准。
- 上游文档列出的相关工作还包括 [PyMuPDF](https://github.com/pymupdf/PyMuPDF)、[DocLayout-YOLO](https://github.com/opendatalab/DocLayout-YOLO) 和 [BabelDOC-Assets](https://github.com/funstory-ai/BabelDOC-Assets)。本项目使用 PyMuPDF 检查生成的 PDF 能否打开。

## 版本与对应源码

[v1.3.0 对应源码](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/tree/v1.3.0) 增加 Chrome 原位双语对照、当前阅读页 PDF 原件传递与相邻标签阅读。网页脚本和翻译流由本项目编写，参照 [Chrome 内容脚本](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) 和 [跨源请求](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) 文档。对上游 gui.py 增加单次 PDF 排版选项，PDF 重排和译文生成仍由 PDFMathTranslate-next 与 BabelDOC 实现。

[v1.2.0 对应源码](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/tree/v1.2.0) 增加本项目编写的 Chrome 本机启动接口、托盘控制和网页双语阅读器。修改上游 gui.py 以提供已保存的翻译配置和设置页入口。网页翻译复用 PDFMathTranslate-next 的翻译引擎接口，PDF 翻译沿用原有工作流。浏览器通信实现参考 [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)。

[v1.1.0 对应源码](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/tree/v1.1.0) 包含 2026-12-28 对上游 gui.py 的进一步修改，增加逐篇入库、失败隔离、重试与队列停止。阅读器继续使用 PDF.js 渲染，新增高分辨率画布与宽屏模式。[Chrome 扩展](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/tree/v1.1.0/chrome) 由本项目新增，使用原生 Manifest V3 接口，参考 Chrome 的 [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) 和 [可选权限](https://developer.chrome.com/docs/extensions/reference/api/permissions) 文档。扩展和 Windows 启动器使用同一份 PaperShelf SVG 图标。

[PaperShelf v1.0.0 的源码](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/tree/v1.0.0)及其[构建脚本](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/blob/v1.0.0/scripts/build.ps1)与[首版下载](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/releases/tag/v1.0.0)对应。此后补充的来源说明和源文件注释位于主分支。分发时请保留上游作者、授权与修改声明，并提供相应版本的源代码和构建资料。
