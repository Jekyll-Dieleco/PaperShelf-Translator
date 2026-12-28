<p align="center"><img src="assets/PaperShelf.png" width="100" alt="PaperShelf"></p>

# PaperShelf Translator

在 Windows 上批量翻译 PDF 论文，在同一个窗口对照原文和译文，管理不同修订稿与阅读进度。

[下载 Windows 版](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/releases/latest) · [上游与逐文件改动](NOTICE.md) · [AGPL-3.0 许可证](LICENSE)

## 开源来源与 Fork 关系

PaperShelf 是基于 [PDFMathTranslate-next v2.10.2](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/tree/v2.10.2) 和 [BabelDOC v0.7.1](https://github.com/funstory-ai/BabelDOC/tree/v0.7.1) 的**非官方衍生项目**，由本仓库独立维护。感谢两个项目的作者和贡献者提供翻译流程、文档解析、排版与原始界面。

本仓库从上游 Windows 发行包中的部分源码开始二次开发，自行初始化了 Git 历史，未通过 GitHub 的 Fork 功能创建。这里维护的是修改过的上游文件和新增模块。首次安装时，启动器会取得并校验上游原版运行包，再安装本项目的修改。

| 来源 | 在 PaperShelf 中的作用 |
|---|---|
| [PDFMathTranslate-next](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next) | 提供翻译服务接入、任务流程和 Gradio 界面。PaperShelf 改造了操作界面、译后阅读流程和配置存储路径。 |
| [BabelDOC](https://github.com/funstory-ai/BabelDOC) | 提供 PDF 解析、排版和译文生成。本仓库对该项目的源码改动仅涉及缓存位置。 |
| [Mozilla PDF.js](https://github.com/mozilla/pdf.js/tree/v5.4.624) | 提供浏览器端 PDF 渲染与文字层。PaperShelf 在此基础上实现连续阅读、缩放、版本切换和页码记忆。 |
| [PDFMathTranslate 1.x](https://github.com/PDFMathTranslate/PDFMathTranslate) | 上游项目的历史来源，原仓库名为 Byaidu/PDFMathTranslate。这里列为溯源参考。 |

**PaperShelf 新增的部分**包括 [Windows 启动器与托盘菜单](launcher/Program.cs)、[本地论文库与回收站](app/library.py)、[阅读器界面](app/reader/)、[图标](assets/PaperShelf.svg)和[构建脚本](scripts/build.ps1)。本项目不代表上游团队。与这些改动有关的问题请提交到 [本仓库 Issues](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/issues)。

## 下载与运行

1. 从 [Releases](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/releases) 下载 `PaperShelf.exe` 和 `SHA256SUMS.txt`。支持 Windows x64 和 .NET Framework 4.8。
2. 把 EXE 放在单独的可写短路径目录，预留至少 3 GB 磁盘空间。首次运行会在旁边建立 `pdf2zh`，请保留这个目录。程序没有数字签名，可用 `Get-FileHash .\PaperShelf.exe` 比对版本页的 SHA-256。
3. 双击启动。首次使用会询问是否下载约 607 MB 的上游 Windows 翻译环境，并核验 SHA-256。也可以事先把下方指定的离线包放在 EXE 同一目录。
4. 在「翻译设置」里选择服务，填写自己的凭据，确认源语言和目标语言。把 PDF 拖入左侧，点击「开始翻译」。已完成的文件可在右侧直接翻阅。
5. 再次启动会复用当前服务。双击右下角托盘图标打开工作台，右键可查看状态和进程号、进入翻译设置、连接 Chrome、重启服务或完全退出。如果图标被折叠，在任务栏上箭头菜单中查找。关闭浏览器标签页不会停止服务。翻译时请先停止队列或等任务结束再重启、退出。

应用使用 [本机主页](http://127.0.0.1:7861/) 与 [独立论文库](http://127.0.0.1:7861/reader/)。可传入 `--library` 直接打开论文库，或通过 `--port=7864` 为独立的测试安装选用其他端口。不要在多个进程中同时写入同一份资料库。

### 批量翻译与阅读

把多篇 PDF 一起拖到上传区，或在论文库点「批量管理」并勾选版本，再点「批量翻译」。确认重复项处理方式与翻译设置后启动。队列逐篇运行，同批相同内容只处理一次。每篇成功后立即入库，失败会继续下一篇。运行时请保持工作台页面打开。

「停止队列」保留已完成结果。「重新载入未完成项」只取回失败、取消或尚未执行的文件，检查设置后再点开始。可在「本次下载与用量」下载成功项的 ZIP。右侧预览使用高分辨率画布，点「宽屏」可暂时收起操作区，按 Esc 返回。

### Chrome 扩展

1. 先运行 PaperShelf 1.3 或更高版本并保存翻译设置。扩展连接默认端口 7861。下载 [PaperShelf-Chrome.zip](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/releases/latest/download/PaperShelf-Chrome.zip)，解压到长期保留的文件夹。
2. 用 Chrome 116 或更高版本打开 `chrome://extensions/`，开启开发者模式，点「加载未打包的扩展程序」，选择含 `manifest.json` 的目录。参见 [Chrome 加载指南](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)。
3. 复制该扩展的 ID，右键桌面版托盘图标，选「连接 Chrome 扩展」并粘贴。连接一次即可使用网页原位翻译和自动唤起。可在同一窗口断开。此设置仅在当前 Windows 用户下注册本机消息主机 `org.papershelf.launcher`，只接受指定扩展的启动请求，不随系统开机启动。
4. 在网页上点击扩展图标，译文会逐段出现在原文下方。先选中文字则仅翻译所选内容。可在右下角暂停、继续、只看原文或移除译文。再次点击图标可隐藏或显示译文。网页不入库，每次最多 500 段或 8 万字符。页面提取会跳过表单、导航、代码等内容，复杂排版和动态加载内容可能无法完整提取。
5. 在 PDF 阅读页点击图标，扩展会尝试取得 PDF 原件，在同一浏览器窗口的相邻标签页启动排版翻译。原标签页保留。完成后自动入库并打开双语对照，已保存的译本会优先打开。快速翻译处理全文，保留富文本和线条，生成单语版与左右对照版。译文字数和字体可能影响排版。原文按钮始终提供未经翻译的原件。
6. 要改语言或翻译多个文件，右键扩展图标选「批量导入 PDF」，可粘贴 arXiv 地址或选择本地 PDF。点击导入后在工作台确认翻译。单篇限 128 MB，每批限 256 MB。

**点击即使用已保存的翻译服务，可能产生费用。** 请勿对未获准外发的页面使用此功能。扩展优先从当前阅读页同源读取 PDF，可使用该站点现有会话，不把登录凭据交给翻译服务。跨站或批量下载不附带登录凭据。Chrome 受限页面、需要跳转的站点和部分 PDF 查看器可能禁止读取原件。可将下载的 PDF 直接拖到导入提示区。本地文件网址受 Chrome 的文件访问设置限制。扩展不保存翻译密钥。

### 离线安装

使用 [PDFMathTranslate-next 2.10.2 + BabelDOC 0.7.1 Windows x64 离线包](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/releases/download/v2.10.2/pdf2zh-v2.10.2-BabelDOC-v0.7.1-with-assets-win64.zip)，文件名保持为 `pdf2zh-v2.10.2-BabelDOC-v0.7.1-with-assets-win64.zip`。预期 SHA-256 为 `7ac1811b0f82078a86bcce88e185efff75fc55a3752c7f9c015186e5214b3c0b`。安装完成后可移走下载包。离线阅读无需翻译 API，使用在线翻译仍需网络和服务凭据。

## 阅读与管理

- 支持原文、译文和双语对照切换，滚动、页码跳转、缩放、全屏和独立窗口。浏览器本地保存阅读页码。
- 相同原文按内容归组。上传重复文件可以直接阅读、保留新版本、覆盖指定版本、另存副本或跳过。覆盖前先验证生成文件，旧版移到回收站。
- 每个版本的「···」菜单可改名、重新翻译、下载或移入回收站。批量模式按版本选择，ZIP 导出可只选原文、译文、对照版或术语表。永久删除只作用于回收站中的关联文件。
- 完成任务后会生成翻译文件及术语表（取决于所选设置）。如需默认术语表，可自行把格式兼容的 CSV 命名为 `EE-CS-ML-RL-IC-Glossary.zh-CN.csv` 并放到 EXE 同级。

## 数据与安全

服务只监听本机回环地址，无公网分享。请仅在可信的单用户环境运行。翻译文本可能会发送给所选服务商，使用前确认论文允许外发。配置文件可能包含明文密钥。请使用受限目录，勿上传整个安装文件夹。

| 目录（相对于 EXE） | 内容 |
|---|---|
| `pdf2zh/pdf2zh_files` | 任务、原文、译文及导出包 |
| `pdf2zh/data/paper-library` | 版本索引、操作日志与回收站 |
| `pdf2zh/data/config` | 本地翻译设置 |
| `pdf2zh/data/translation-cache` | 翻译缓存 |
| `pdf2zh/data/gradio` | 上传与下载临时文件 |
| `早期译文` | 可选旧资料导入目录 |

备份前退出托盘程序，整体备份应用与上述目录。使用网页管理文件，避免手工改名使索引失效。回收站清理不会清除其他副本、缓存或备份。此版本不自动覆盖已有安装，尝试新版本时使用新的空目录。

## 开发

需要 Windows x64、.NET Framework 4.8、PowerShell 7、Node.js 22 或更新版本及 npm。从仓库根目录执行以下命令。

```powershell
pwsh -NoProfile -File .\scripts\build.ps1
```

构建脚本安装锁定的前端依赖、生成多分辨率图标、打包白名单源码及阅读器资源，使用系统 C# 编译器生成 `dist/PaperShelf.exe`，同时生成 `dist/PaperShelf-Chrome.zip` 与 `dist/SHA256SUMS.txt`。构建目录不纳入 Git。

将 EXE 放入空的测试目录，准备好离线包。可用下面的命令只安装不启动，再执行隔离测试。

```powershell
Start-Process -FilePath .\PaperShelf.exe -ArgumentList '--prepare --no-browser' -Wait
```

从源码目录运行测试，传入刚安装的运行环境。

```powershell
$runtime = 'D:\PaperShelf-Test\pdf2zh'
& "$runtime\runtime\python.exe" -B .\tests\test_library.py $runtime
& "$runtime\runtime\python.exe" -B .\tests\test_batch.py $runtime
& "$runtime\runtime\python.exe" -B .\tests\test_article.py $runtime
```

测试只在临时目录生成测试 PDF，不调用外部翻译。源码目录 `app/` 是上游可移植运行包的补充和修改文件，安装映射在 `scripts/build.ps1`。详见 [第三方声明](NOTICE.md) 和 [AGPL 授权文本](LICENSE)。
