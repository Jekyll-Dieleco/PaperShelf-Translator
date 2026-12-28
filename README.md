<p align="center"><img src="assets/PaperShelf.png" width="100" alt="PaperShelf"></p>

# PaperShelf Translator

Windows 本地 PDF 论文翻译与阅读工具。可批量翻译、对照阅读、按原文归组并管理历史版本。基于 PDFMathTranslate-next、BabelDOC 和 PDF.js。

## 下载与运行

1. 从 [Releases](https://github.com/Jekyll-Dieleco/PaperShelf-Translator/releases) 下载 `PaperShelf.exe` 和 `SHA256SUMS.txt`。支持 Windows x64 和 .NET Framework 4.8。
2. 把 EXE 放在单独的可写短路径目录，预留至少 3 GB 磁盘空间。首次运行会在旁边建立 `pdf2zh`，请保留这个目录。程序没有数字签名，可用 `Get-FileHash .\PaperShelf.exe` 比对版本页的 SHA-256。
3. 双击启动。首次使用会询问是否下载约 607 MB 的上游 Windows 翻译环境，并核验 SHA-256。也可以事先把下方指定的离线包放在 EXE 同一目录。
4. 在「翻译设置」里选择服务，填写自己的凭据，确认源语言和目标语言。把 PDF 拖入左侧，点击「开始翻译」。已完成的文件可在右侧直接翻阅。
5. 再次启动会复用当前服务。右键系统托盘图标可打开主页、论文库、软件目录或退出。关闭浏览器标签页不会停止服务。

应用使用 [本机主页](http://127.0.0.1:7861/) 与 [独立论文库](http://127.0.0.1:7861/reader/)。可传入 `--library` 直接打开论文库，或通过 `--port=7864` 为独立的测试安装选用其他端口。不要在多个进程中同时写入同一份资料库。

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

构建脚本安装锁定的前端依赖、生成多分辨率图标、打包白名单源码及阅读器资源，使用系统 C# 编译器生成 `dist/PaperShelf.exe` 与 `dist/SHA256SUMS.txt`。构建目录不纳入 Git。发布仅上传 EXE 和校验清单。

将 EXE 放入空的测试目录，准备好离线包。可用下面的命令只安装不启动，再执行隔离测试。

```powershell
Start-Process -FilePath .\PaperShelf.exe -ArgumentList '--prepare --no-browser' -Wait
```

从源码目录运行测试，传入刚安装的运行环境。

```powershell
$runtime = 'D:\PaperShelf-Test\pdf2zh'
& "$runtime\runtime\python.exe" -B .\tests\test_library.py $runtime
```

测试只在临时目录生成测试 PDF，不调用外部翻译。源码目录 `app/` 是上游可移植运行包的补充和修改文件，安装映射在 `scripts/build.ps1`。详见 [第三方声明](NOTICE.md) 和 [AGPL 授权文本](LICENSE)。
