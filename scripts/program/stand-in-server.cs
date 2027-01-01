// A made-up server for check-window.mjs. It speaks with the window as the real one does; files in the settings
// folder tell it how to behave, and server.log there tells what happened.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

static class StandIn
{
    static readonly string home = Environment.GetEnvironmentVariable("KNOWTHINGS_HOME");

    const string Page = @"<!doctype html><meta charset=utf-8><title>page</title><p>시험 화면</p><input autofocus>
<script>
window.heard = [];
chrome.webview.addEventListener('message', event => heard.push(event.data));
chrome.webview.postMessage('state');
</script>";

    static bool Has(string name) { return File.Exists(Path.Combine(home, name)); }
    static void Log(string line) { File.AppendAllText(Path.Combine(home, "server.log"), line + "\r\n"); }

    static void Main()
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.In.ReadLine();
        // A program of its own, which has to end with it.
        var own = Process.Start(new ProcessStartInfo("ping.exe", "-n 900 127.0.0.1") {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true });
        Log("start " + Environment.CurrentDirectory + "|" + Environment.GetEnvironmentVariable("NODE_OPTIONS")
            + "|" + Environment.GetEnvironmentVariable("NODE_PATH") + "|" + own.Id);
        while (Has("slow")) Thread.Sleep(50);
        if (Has("dead")) return;
        var web = new TcpListener(IPAddress.Loopback, 0);
        web.Start();
        new Thread(() => { while (true) Answer(web.AcceptTcpClient()); }) { IsBackground = true }.Start();
        Console.Out.WriteLine(Has("wrong") ? "no address" : "http://127.0.0.1:" + ((IPEndPoint)web.LocalEndpoint).Port);
        while (Console.In.ReadLine() != null)
        {
            Log("asked");
            while (Has("hold")) Thread.Sleep(50);
            Console.Out.WriteLine(Has("busy") ? "busy" : "ok");
        }
        Log("end");
    }

    static void Answer(TcpClient caller)
    {
        ThreadPool.QueueUserWorkItem(_ =>
        {
            try
            {
                using (caller)
                {
                    var stream = caller.GetStream();
                    var reader = new StreamReader(stream);
                    for (string line = reader.ReadLine(); !string.IsNullOrEmpty(line); line = reader.ReadLine()) { }
                    var body = Encoding.UTF8.GetBytes(Page);
                    var head = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nConnection: close\r\n"
                        + "Content-Length: " + body.Length + "\r\n\r\n");
                    stream.Write(head, 0, head.Length);
                    stream.Write(body, 0, body.Length);
                }
            }
            catch (IOException) { }
        });
    }
}
