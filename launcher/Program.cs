using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Diagnostics;
using System.Drawing;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Security.Cryptography;

[assembly: AssemblyTitle("PaperShelf · PDF 论文翻译")]
[assembly: AssemblyProduct("PaperShelf Translator")]
[assembly: AssemblyVersion("1.2.0.0")]
[assembly: AssemblyFileVersion("1.2.0.0")]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

internal static partial class Program {
    const string Archive = "pdf2zh-v2.10.2-BabelDOC-v0.7.1-with-assets-win64.zip";
    const string Url = "https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/releases/download/v2.10.2/" + Archive;
    const string Sha = "7ac1811b0f82078a86bcce88e185efff75fc55a3752c7f9c015186e5214b3c0b";
    const string Title = "PaperShelf · PDF 论文翻译";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string AppDir = Path.Combine(Root, "pdf2zh");
    static readonly string Exe = Path.Combine(AppDir, "pdf2zh.exe");
    static int port = 7861;
    static string Home {get {return "http://127.0.0.1:" + port + "/";}}
    static Process child;
    static NotifyIcon tray;
    static bool silent, library, prepare;
    static ToolStripMenuItem info;

    [STAThread]
    static int Main(string[] args) {
        AppContext.SetSwitch("Switch.System.IO.UseLegacyPathHandling",false);
        AppContext.SetSwitch("Switch.System.IO.BlockLongPaths",false);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if(args.Length>0 && args[0].StartsWith("chrome-extension://")) return NativeStart(args[0]);
        if(args.Length==1 && args[0].StartsWith("--connect-chrome="))
            return ConnectChrome(args[0].Substring("--connect-chrome=".Length)) ? 0 : 2;
        silent = Array.IndexOf(args, "--no-browser") >= 0;
        library = Array.IndexOf(args, "--library") >= 0;
        prepare = Array.IndexOf(args, "--prepare") >= 0;
        foreach (var arg in args) {
            if (arg.StartsWith("--port=") && (!int.TryParse(arg.Substring(7), out port) || port<1024 || port>65535)) return 2;
        }
        bool owner;
        using (var gate = new Mutex(true, @"Local\PaperShelf.Translator." + port, out owner)) {
            try {
                if (!owner) {
                    for(int n=0; n<180; n++){
                        if (Healthy()) { OpenHome(); return 0; }
                        Thread.Sleep(500);
                    }
                    throw new Exception("程序仍在启动。请稍候再试，或查看系统托盘。");
                }
                if (!prepare && Healthy()) {OpenHome(); return 0;}
                var menu = new ContextMenuStrip();
                info = new ToolStripMenuItem("PaperShelf · 正在启动"); info.Enabled=false;
                menu.Items.Add(info); menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("翻译与阅读", null, delegate {if(Healthy()) Open(Home);});
                menu.Items.Add("打开论文库", null, delegate {if(Healthy()) Open(Home+"reader/");});
                menu.Items.Add("翻译设置", null, delegate {if(Healthy()) Open(Home+"?settings=1");});
                menu.Items.Add("连接 Chrome 扩展…", null, delegate {ChromeDialog();});
                menu.Items.Add("打开软件目录", null, delegate {Open(Root);});
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("重启翻译服务", null, delegate {ControlService(true);});
                menu.Items.Add("完全退出 PaperShelf", null, delegate {ControlService(false);});
                menu.Opening+=delegate {RefreshStatus();};
                tray = new NotifyIcon {Text=Title, Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath), ContextMenuStrip=menu, Visible=!prepare};
                tray.DoubleClick += delegate {if(Healthy()) Open(Home);};
                EnsureInstall();
                if (prepare) return 0;
                Start();
                for(int n=0; n<240; n++) {
                    if (child.HasExited) throw new Exception("翻译服务未能启动。请检查端口和安装目录。");
                    if (Healthy()) {
                        RefreshStatus();
                        OpenHome();
                        var timer = new System.Windows.Forms.Timer {Interval=3500};
                        timer.Tick += delegate {if(child.HasExited) Application.ExitThread();else RefreshStatus();};
                        timer.Start();
                        Application.Run();
                        timer.Dispose();
                        return 0;
                    }
                    Thread.Sleep(450);
                    Application.DoEvents();
                }
                throw new Exception("服务启动超时。请检查本机端口和网络设置。");
            } catch(Exception ex) {
                try { File.WriteAllText(Path.Combine(Root,"PaperShelf-error.log"),ex.Message); } catch {}
                if (!silent) MessageBox.Show(ex.Message,Title,MessageBoxButtons.OK,MessageBoxIcon.Error);
                return 1;
            } finally {
                if(tray!=null){tray.Visible=false;tray.Dispose();}
                if(owner)gate.ReleaseMutex();
            }
        }
    }
    static void OpenHome(){ if(!silent)Open(Home+(library?"reader/":"")); }
    static void Open(string target) {
        Process.Start(new ProcessStartInfo(target){UseShellExecute=true});
    }
    static string Status(){
        try {
            var request=(HttpWebRequest)WebRequest.Create(Home+"paper-api/status");
            request.Proxy=null;request.AllowAutoRedirect=false;request.Timeout=850;request.ReadWriteTimeout=850;
            using(var r=request.GetResponse())
            using(var s=new StreamReader(r.GetResponseStream())) return s.ReadToEnd();
        } catch {return "";}
    }
    static bool Healthy(){return Status().Contains("papershelf-v1");}
    static bool controlling;
    static void RefreshStatus(){
        if(child==null || child.HasExited)return;
        string state=Status();
        string text=state.Contains("idle")?"空闲":state.Contains("busy")?"翻译中":"等待服务";
        tray.Text="PaperShelf · "+text+" · 端口 "+port;
        info.Text="PaperShelf 1.2  ·  "+text+"  ·  PID "+child.Id;
    }
    static void ControlService(bool restart){
        if(controlling || child==null || child.HasExited)return;
        controlling=true;
        try {
            if(!Status().Contains("idle")){
                MessageBox.Show("服务正在启动或任务尚未结束。请先停止队列或等待完成，再重试。",Title);
                return;
            }
            string question=restart?"重启本机翻译服务？重启完成后请刷新已打开的工作台。":
                "完全退出并停止本机服务？下次可从桌面或已连接的 Chrome 扩展启动。";
            if(MessageBox.Show(question,Title,MessageBoxButtons.OKCancel)!=DialogResult.OK)return;
            if(!Status().Contains("idle")){MessageBox.Show("服务状态已改变，请稍后重试。",Title);return;}
            child.Kill();
            if(!child.WaitForExit(5000))throw new Exception("服务还未停止，请稍后重试。");
            if(!restart){Application.ExitThread();return;}
            var old=child;
            Start();
            old.Dispose();
            RefreshStatus();
        } catch(Exception ex){MessageBox.Show(ex.Message,Title);}
        finally{controlling=false;}
    }
    static void Start(){
        var psi=new ProcessStartInfo(Exe,"--gui --ui-lang zh --server-port "+port){
            WorkingDirectory=AppDir,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden
        };
        var env=psi.EnvironmentVariables;
        var data=Path.Combine(AppDir,"data");
        string temp=Path.Combine(data,"temp");
        Directory.CreateDirectory(temp);
        env["GRADIO_TEMP_DIR"]=Path.Combine(data,"gradio");
        env["GRADIO_ANALYTICS_ENABLED"]="False";
        env["PAPER_NO_BROWSER"]="1";
        env["NO_PROXY"]="127.0.0.1,localhost,"+env["NO_PROXY"];
        env["TEMP"]=env["TMP"]=env["PDF2ZH_PORTABLE_TEMP"]=temp;
        var glossary=Path.Combine(Root,"EE-CS-ML-RL-IC-Glossary.zh-CN.csv");
        if(File.Exists(glossary)) env["PDF2ZH_DEFAULT_GLOSSARY"]=glossary;
        child=Process.Start(psi);
    }
    static void EnsureInstall(){
        if(File.Exists(Exe) && File.Exists(Path.Combine(AppDir,@"reader\index.html")) &&
            File.Exists(Path.Combine(AppDir,@"site-packages\pdf2zh_next\library.py")))return;
        if(Directory.Exists(AppDir))throw new Exception("当前目录已有其他 pdf2zh 安装。请将 PaperShelf.exe 放进一个新的可写目录。");
        string source=Path.Combine(Root,Archive);
        if(!File.Exists(source) && !prepare && !silent &&
            MessageBox.Show("首次运行将从 GitHub 下载约 607 MB 的翻译环境。请预留 3 GB 空间。安装位置为\r\n"+Root,Title,MessageBoxButtons.OKCancel)!=DialogResult.OK)Environment.Exit(0);
        Exception error=null;
        using(var form=new Form {Text=Title,Width=480,Height=150,MaximizeBox=false,ControlBox=false,
            StartPosition=FormStartPosition.CenterScreen,FormBorderStyle=FormBorderStyle.FixedDialog,
            Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath)}) {
            var label=new Label {Left=24,Top=22,Width=418,Height=26,Text="正在准备首次安装…"};
            var bar=new ProgressBar {Left=24,Top=58,Width=416,Height=14};
            form.Controls.Add(label);form.Controls.Add(bar);
            Action<string,int> show=(s,n)=>form.Invoke((Action)delegate {label.Text=s;bar.Value=n;});
            form.Shown+=async delegate {
                try {await Task.Run(()=>Install(source,show));}
                catch(Exception e){error=e;}
                finally{form.Close();}
            };
            if(silent){Install(source,delegate{});return;}
            form.ShowDialog();
        }
        if(error!=null)throw error;
    }
    static void Install(string source,Action<string,int> show){
        string staging=Path.Combine(Root,".ps-"+Guid.NewGuid().ToString("N").Substring(0,12));
        Directory.CreateDirectory(staging);
        try {
            if(!File.Exists(source)){
                source=Path.Combine(staging,"runtime.zip");
                ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
                using(var web=new WebClient()){
                    web.Headers[HttpRequestHeader.UserAgent]="PaperShelf/1.2";
                    web.DownloadProgressChanged+=(s,e)=>show("正在下载翻译环境  "+e.ProgressPercentage+"%",e.ProgressPercentage/2);
                    web.DownloadFileTaskAsync(new Uri(Url),source).GetAwaiter().GetResult();
                }
            }
            show("正在核对软件包 SHA-256…",51);
            using(var stream=File.OpenRead(source))
            using(var sha=SHA256.Create()){
                if(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant()!=Sha)
                    throw new InvalidDataException("软件包校验失败，已取消安装。请检查网络或离线包。");
                stream.Position=0;
                Extract(stream,staging,show,53,94);
            }
            using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("overrides.zip")){
                Extract(stream,staging,show,94,100);
            }
            Directory.Move(Path.Combine(staging,"pdf2zh"),AppDir);
        } finally {
            if(Directory.Exists(staging))Directory.Delete(staging,true);
        }
    }
    static void Extract(Stream input,string target,Action<string,int> show,int lo,int hi){
        using(var pack=new ZipArchive(input,ZipArchiveMode.Read,true)){
            int n=0;
            foreach(var item in pack.Entries){
                if(n++%200==0) show("正在安装翻译环境及阅读器…",lo+(hi-lo)*n/pack.Entries.Count);
                if(item.FullName.Contains("/__pycache__/"))continue;
                string dest=Path.GetFullPath(Path.Combine(target,item.FullName));
                if(!dest.StartsWith(Path.Combine(target,"pdf2zh")+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("无效的安装路径。");
                if(item.Name.Length==0)continue;
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                item.ExtractToFile(dest,true);
            }
        }
    }
}
