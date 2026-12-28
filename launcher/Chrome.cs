using Microsoft.Win32;
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static partial class Program {
    const string Host="org.papershelf.launcher";
    const string RegPath=@"Software\Google\Chrome\NativeMessagingHosts\"+Host;
    static string HostFile {get{return Path.Combine(Root,"papershelf-native.json");}}
    static string Origin(string id){return "chrome-extension://"+id+"/";}
    static bool ConnectChrome(string id){
        if(!Regex.IsMatch(id,@"\A[a-p]{32}\z"))return false;
        var manifest=new {name=Host,description="Start the local PaperShelf desktop service",
            path=Application.ExecutablePath,type="stdio",allowed_origins=new[]{Origin(id)}};
        File.WriteAllText(HostFile,new JavaScriptSerializer().Serialize(manifest),new UTF8Encoding(false));
        using(var k=Registry.CurrentUser.CreateSubKey(RegPath)){k.SetValue("",HostFile);}
        return true;
    }
    static void ChromeDialog(){
        using(var f=new Form {Text="连接 Chrome 扩展",Width=485,Height=202,MaximizeBox=false,MinimizeBox=false,
            StartPosition=FormStartPosition.CenterScreen,FormBorderStyle=FormBorderStyle.FixedDialog}){
            var id=new TextBox {Left=20,Top=66,Width=425,MaxLength=64};
            var apply=new Button {Text="连接",Left=343,Top=107,Width=102,Height=29};
            var remove=new Button {Text="断开本机唤起",Left=20,Top=107,Width=134,Height=29};
            f.Controls.Add(new Label {Left=18,Top=15,Width=429,Height=48,
                Text="请在 chrome://extensions/ 复制 PaperShelf 的扩展 ID。\r\n只授权这个扩展启动本机服务。"});
            f.Controls.Add(id); f.Controls.Add(apply); f.Controls.Add(remove);
            f.AcceptButton=apply;
            try{if(File.Exists(HostFile))id.Text=Regex.Match(File.ReadAllText(HostFile),@"(?<=chrome-extension://)[a-p]{32}").Value;}catch{}
            apply.Click+=delegate{
                try{
                    if(!ConnectChrome(id.Text.Trim())){MessageBox.Show("请提供 32 位 Chrome 扩展 ID。",Title);return;}
                    MessageBox.Show("Chrome 本机唤起已连接。",Title);f.Close();
                }catch(Exception ex){MessageBox.Show(ex.Message,Title);}
            };
            remove.Click+=delegate{
                try{
                    using(var k=Registry.CurrentUser.OpenSubKey(RegPath)){
                        if(k==null || (string)k.GetValue("")!=HostFile)return;
                    }
                    Registry.CurrentUser.DeleteSubKey(RegPath,false);
                    File.Delete(HostFile);
                    MessageBox.Show("本机唤起已断开。",Title);f.Close();
                }catch(Exception ex){MessageBox.Show(ex.Message,Title);}
            };
            f.ShowDialog();
        }
    }
    // Chrome supplies the origin and a length-prefixed UTF-8 JSON message.
    // Accept a single fixed operation. No paths, URLs or arguments from a page.
    static int NativeStart(string origin){
        try{
            if(!Regex.IsMatch(origin,@"\Achrome-extension://[a-p]{32}/\z") || !File.Exists(HostFile))return 2;
            var config=new JavaScriptSerializer().Deserialize<HostConfig>(File.ReadAllText(HostFile));
            if(config.allowed_origins.Length!=1 || config.allowed_origins[0]!=origin || config.path!=Application.ExecutablePath)return 2;
            using(var input=new BinaryReader(Console.OpenStandardInput()))
            using(var output=new BinaryWriter(Console.OpenStandardOutput())){
                int n=input.ReadInt32();
                if(n<1 || n>128)return 2;
                byte[] bytes=input.ReadBytes(n);
                if(bytes.Length!=n || !Regex.IsMatch(Encoding.UTF8.GetString(bytes),
                    "\\A\\s*\\{\\s*\"op\"\\s*:\\s*\"start\"\\s*\\}\\s*\\z"))return 2;
                bool installed=File.Exists(Exe) && File.Exists(Path.Combine(AppDir,@"reader\article.html"));
                if(installed && !Healthy()){
                    Process.Start(new ProcessStartInfo(Application.ExecutablePath,"--no-browser"){
                        UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Root});
                }
                byte[] result=Encoding.UTF8.GetBytes(installed?"{\"ok\":true}":"{\"ok\":false}");
                output.Write(result.Length);output.Write(result);output.Flush();
            }
            return 0;
        }catch{return 1;}
    }
    sealed class HostConfig {
        public string path {get;set;}
        public string[] allowed_origins {get;set;}
    }
}
