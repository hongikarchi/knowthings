using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Velopack;
using Velopack.Sources;

namespace KnowThings;

internal sealed class ShellForm : Form
{
    private readonly ServerProcess server = new();
    private readonly WebView2 view = new() { Dock = DockStyle.Fill, Visible = false };
    private readonly Label status = new() { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter };
    private readonly NotifyIcon tray = new() { ContextMenuStrip = new ContextMenuStrip() };
    private readonly Timer timer = new() { Interval = 6 * 60 * 60_000 };
    private UpdateManager updates;

    public ShellForm()
    {
        Text = tray.Text = "알것";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        var screen = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(screen.Width * 3 / 4, screen.Height * 3 / 4);
        status.Text = "알것을 여는 중입니다…";
        Controls.Add(view);
        Controls.Add(status);
        var menu = tray.ContextMenuStrip.Items;
        menu.Add("알것 열기", null, (_, _) => ComeForward());
        menu.Add("종료", null, (_, _) => Application.Exit());
        tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) ComeForward(); };
        const string theme = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
        string icon = Equals(Registry.GetValue(theme, "SystemUsesLightTheme", 0), 1) ? "tray-light.ico" : "tray-dark.ico";
        using var stream = typeof(ShellForm).Assembly.GetManifestResourceStream(icon);
        tray.Icon = new Icon(stream, SystemInformation.SmallIconSize);
        tray.Visible = true;
        timer.Tick += (_, _) => CheckUpdates();
    }

    public void ComeForward()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        CheckUpdates();
        try
        {
            var home = Environment.GetEnvironmentVariable("KNOWTHINGS_HOME") ??
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "knowthings", "reader");
            var origin = await server.Start(() =>
            {
                if (IsHandleCreated) BeginInvoke(new Action(ShowFailure));
            });
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(home, "webview"));
            await view.EnsureCoreWebView2Async(environment);
            var browser = view.CoreWebView2;
            browser.Settings.AreDevToolsEnabled = false;
            browser.Settings.IsStatusBarEnabled = false;
            browser.NewWindowRequested += (_, args) => args.Handled = true;
            browser.NavigationStarting += (_, args) =>
                args.Cancel = !args.Uri.StartsWith(origin + "/", StringComparison.Ordinal);
            browser.Navigate(origin + "/");
            status.Visible = false;
            view.Visible = true;
        }
        catch (WebView2RuntimeNotFoundException)
        {
            status.Text = "Microsoft Edge WebView2 런타임을 설치한 뒤 알것을 다시 여세요.";
        }
        catch (Exception) { ShowFailure(); }
    }

    private void ShowFailure()
    {
        view.Visible = false;
        status.Visible = true;
        status.Text = "알것을 열 수 없습니다. 알림 영역에서 알것을 종료한 뒤 다시 여세요.";
    }

    private async void CheckUpdates()
    {
        timer.Stop();
        try
        {
            const string repository = "https://github.com/hongikarchi/knowthings";
            string local = Environment.GetEnvironmentVariable("KNOWTHINGS_TEST_UPDATES");
            updates ??= string.IsNullOrEmpty(local)
                ? new UpdateManager(new GithubSource(repository, null, false))
                : new UpdateManager(local);
            if (!updates.IsInstalled || updates.UpdatePendingRestart != null) return;
            var next = await updates.CheckForUpdatesAsync();
            if (next != null)
            {
                await updates.DownloadUpdatesAsync(next);
                tray.Text = "알것 · 종료하면 업데이트됩니다";
                return;
            }
        }
        catch (Exception) { /* Offline or no published release yet. */ }
        if (!IsDisposed) timer.Start();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (e.CloseReason != CloseReason.UserClosing) return;
        e.Cancel = true;
        Hide();
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        timer.Dispose();
        tray.ContextMenuStrip.Dispose();
        tray.Icon.Dispose();
        tray.Dispose();
        view.Dispose();
        server.Dispose();
        try
        {
            if (updates?.UpdatePendingRestart is VelopackAsset ready)
                updates.WaitExitThenApplyUpdates(ready, silent: true, restart: false);
        }
        catch (Exception) { /* Velopack retries pending updates at launch. */ }
        base.OnFormClosed(e);
    }
}
