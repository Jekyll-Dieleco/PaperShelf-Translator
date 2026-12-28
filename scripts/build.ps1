param([switch]$SkipInstall)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
if(!$SkipInstall){
    npm.cmd ci --ignore-scripts --no-audit --no-fund
    if($LASTEXITCODE){throw 'npm ci failed'}
}
node.exe scripts/icon.cjs
if($LASTEXITCODE){throw 'Icon build failed'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$dist=New-Item -ItemType Directory -Path .\dist -Force
$file=Join-Path $dist.FullName 'overrides.zip'
$zip=[IO.Compression.ZipArchive]::new([IO.File]::Create($file),[IO.Compression.ZipArchiveMode]::Create)
function Add-AppFile([string]$src,[string]$dest){
    $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Get-Item -LiteralPath $src).FullName,"pdf2zh/$dest",[IO.Compression.CompressionLevel]::Optimal)
}
try{
    foreach($p in 'gui.py','const.py','library.py'){Add-AppFile "app\$p" "site-packages/pdf2zh_next/$p"}
    Add-AppFile 'app\translation_cache.py' 'site-packages/pdf2zh_next/translator/cache.py'
    Add-AppFile 'app\babeldoc_const.py' 'site-packages/babeldoc/const.py'
    foreach($f in 'studio.css','reader.js','reader.css','index.html','article.html','article.js','article.css'){Add-AppFile "app\reader\$f" "reader/$f"}
    Add-AppFile 'assets\PaperShelf.png' 'reader/PaperShelf.png'
    Add-AppFile 'LICENSE' 'reader/AGPL.txt'
    $vendor=(Get-Item -LiteralPath 'node_modules\pdfjs-dist').FullName
    foreach($p in 'build\pdf.min.mjs','build\pdf.worker.min.mjs','web\pdf_viewer.css','LICENSE'){
        Add-AppFile "$vendor\$p" ("reader/vendor/"+[IO.Path]::GetFileName($p))
    }
    foreach($dir in 'cmaps','iccs','wasm','standard_fonts'){
        Get-ChildItem -LiteralPath "$vendor\$dir" -File -Recurse | ForEach-Object {
            Add-AppFile $_.FullName ("reader/vendor/"+$_.FullName.Substring($vendor.Length+1).Replace('\','/'))
        }
    }
} finally {$zip.Dispose()}
$csc="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /win32icon:assets\PaperShelf.ico /resource:dist\overrides.zip,overrides.zip /reference:System.Web.Extensions.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /out:dist\PaperShelf.exe launcher\Program.cs launcher\Chrome.cs
if($LASTEXITCODE){throw 'Build failed'}
$extensionFiles=@('manifest.json','worker.js','inline.js','stream.js','import.js','import.html','import.css','icon16.png','icon32.png','icon48.png','icon128.png') | ForEach-Object {"chrome\$_"}
Compress-Archive -LiteralPath ($extensionFiles + @('LICENSE','NOTICE.md')) -DestinationPath .\dist\PaperShelf-Chrome.zip -Force
$files=Get-Item '.\dist\PaperShelf.exe','.\dist\PaperShelf-Chrome.zip'
$files | ForEach-Object {
    (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+$_.Name
} | Set-Content -LiteralPath '.\dist\SHA256SUMS.txt' -Encoding ascii
$files | Select-Object Name,Length
