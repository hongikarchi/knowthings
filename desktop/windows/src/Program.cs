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
        // Even a second launch or --quit must go through the running server's guard.
        VelopackApp.Build().SetAutoApplyOnStartup(false)
            .OnBeforeUninstallFastCallback(_ => Startup.Set(false))
            .OnAfterUpdateFastCallback(_ => Startup.RefreshIcons()).Run();
        string name = @"Local\" + Startup.Name;
        using var show = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".Show");
        using var quit = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".Quit");
        using var one = new Mutex(true, name, out bool first);
        bool stop = Array.IndexOf(args, "--quit") >= 0;
        bool background = Array.IndexOf(args, Startup.Background) >= 0;
        if (!first)
        {
            if (stop || !background) (stop ? quit : show).Set();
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
            if (quit.WaitOne(0)) form.Quit();
        };
        signals.Start();
        if (!background) form.Show();
        Application.Run();
    }
}
