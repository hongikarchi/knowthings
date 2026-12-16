using System;
using System.Threading;
using System.Windows.Forms;
using Velopack;

namespace KnowThings;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        VelopackApp.Build().Run();
        const string name = @"Local\KnowThings.Reader";
        using var show = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".Show");
        using var quit = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".Quit");
        using var one = new Mutex(true, name, out bool first);
        bool stop = Array.IndexOf(args, "--quit") >= 0;
        if (!first)
        {
            (stop ? quit : show).Set();
            return;
        }
        if (stop) return;

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using var form = new ShellForm();
        using var signals = new System.Windows.Forms.Timer { Interval = 250 };
        signals.Tick += (_, _) =>
        {
            if (show.WaitOne(0)) form.ComeForward();
            if (quit.WaitOne(0)) Application.Exit();
        };
        signals.Start();
        Application.Run(form);
    }
}
