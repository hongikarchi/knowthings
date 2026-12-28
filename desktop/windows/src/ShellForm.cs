using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using System;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace KnowThings;

internal sealed class ShellForm : Form
{
    private readonly ServerProcess server;
    private readonly WebView2 view = new() { Dock = DockStyle.Fill, Visible = false };
    private readonly Label status = new() { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter };
    private readonly NotifyIcon tray = new() { ContextMenuStrip = new ContextMenuStrip() };
    private readonly Timer timer = new() { Interval = 60_000 };
    private readonly Updater updater = new();
    private readonly ToolStripMenuItem update = new();
    private readonly ToolStripMenuItem startup = new("PC를 켤 때 같이 켜기");
    private readonly WindowPlace place;
    private bool pageReady, settingsAsked, asking, quitting, restart;

    public ShellForm()
    {
        Text = tray.Text = "알것";
        using (var stream = typeof(ShellForm).Assembly.GetManifestResourceStream("app.ico"))
            Icon = new Icon(stream);
        place = WindowPlace.Restore(this);
        status.Text = "알것을 여는 중입니다…";
        Controls.Add(view);
        Controls.Add(status);

        var menu = tray.ContextMenuStrip.Items;
        var open = menu.Add("알것 열기", null, (_, _) => ComeForward());
        open.Font = new Font(open.Font, FontStyle.Bold);
        menu.Add("설정", null, (_, _) =>
        {
            settingsAsked = true;
            ComeForward();
            PostState();
        });
        menu.Add(new ToolStripSeparator());
        startup.Checked = Startup.Enabled;
        startup.Click += (_, _) => SetStartup(!startup.Checked);
        menu.Add(startup);
        menu.Add(new ToolStripSeparator());
        update.Click += (_, _) => UpdateNow();
        menu.Add(update);
        menu.Add(new ToolStripSeparator());
        menu.Add("종료", null, (_, _) => Quit());
        tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) ComeForward(); };
        ShowTrayIcon();
        tray.Visible = true;
        SystemEvents.UserPreferenceChanged += OnPreferenceChanged;
        SystemEvents.DisplaySettingsChanged += OnPreferenceChanged;

        // Create a message target and start the server even on a background launch.
        _ = Handle;
        server = new ServerProcess(() =>
        {
            if (IsHandleCreated) BeginInvoke(new Action(ShowFailure));
        });
        timer.Tick += (_, _) =>
        {
            timer.Interval = 6 * 60 * 60_000;
            _ = updater.Check();
        };
        timer.Start();
        updater.Changed += UpdateChanged;
        UpdateChanged();
    }

    private void ShowTrayIcon()
    {
        const string theme = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
        string icon = Equals(Registry.GetValue(theme, "SystemUsesLightTheme", 0), 1) ? "tray-light.ico" : "tray-dark.ico";
        int size = SystemInformation.SmallIconSize.Width switch { <= 16 => 16, <= 20 => 20, <= 24 => 24, _ => 32 };
        using var stream = typeof(ShellForm).Assembly.GetManifestResourceStream(icon);
        var previous = tray.Icon;
        tray.Icon = new Icon(stream, size, size);
        previous?.Dispose();
    }

    private void OnPreferenceChanged(object sender, EventArgs e)
    {
        if (IsHandleCreated) BeginInvoke(new Action(ShowTrayIcon));
    }

    public void ComeForward()
    {
        Show();
        if (WindowState == FormWindowState.Minimized)
            WindowState = place.Maximized ? FormWindowState.Maximized : FormWindowState.Normal;
        Activate();
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        Update();
        try
        {
            // The server starts meanwhile.
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Startup.Home, "webview"));
            await view.EnsureCoreWebView2Async(environment);
            var origin = await server.Address;
            var browser = view.CoreWebView2;
            browser.Settings.AreDevToolsEnabled = false;
            browser.Settings.IsStatusBarEnabled = false;
            browser.NewWindowRequested += (_, args) => args.Handled = true;
            browser.NavigationStarting += (_, args) =>
            {
                args.Cancel = !args.Uri.StartsWith(origin + "/", StringComparison.Ordinal);
                if (!args.Cancel) pageReady = false;
            };
            browser.WebMessageReceived += (_, args) =>
            {
                if (!args.Source.StartsWith(origin + "/", StringComparison.Ordinal)) return;
                string message;
                try { message = args.TryGetWebMessageAsString(); }
                catch (ArgumentException) { return; }
                switch (message)
                {
                    case "state": pageReady = true; PostState(); break;
                    case "autostart-on": SetStartup(true); break;
                    case "autostart-off": SetStartup(false); break;
                    case "update-now": UpdateNow(); break;
                }
            };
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
        view.Visible = pageReady = false;
        status.Visible = true;
        status.Text = "알것을 열 수 없습니다. 알림 영역에서 알것을 종료한 뒤 다시 여세요.";
    }

    private void PostState()
    {
        if (!pageReady) return;
        var browser = view.CoreWebView2;
        browser.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new
        {
            type = "state",
            version = updater.Version,
            autostart = startup.Checked,
            label = update.Text,
            enabled = update.Enabled,
        }));
        if (settingsAsked) browser.PostWebMessageAsJson("{\"type\":\"open-settings\"}");
        settingsAsked = false;
    }

    private void SetStartup(bool on)
    {
        try
        {
            Startup.Set(on);
            startup.Checked = on;
        }
        catch (Exception error) when (error is IOException || error is UnauthorizedAccessException || error is System.Security.SecurityException)
        {
            tray.ShowBalloonTip(5000, Text, "PC를 켤 때 같이 켜기를 바꾸지 못했습니다.", ToolTipIcon.Warning);
        }
        PostState();
    }

    private void UpdateChanged()
    {
        update.Text = updater.Label;
        update.Enabled = updater.Enabled;
        if (updater.State == "ready")
            tray.ShowBalloonTip(5000, "알것 업데이트 준비됨", $"{updater.Available} 버전을 설치할 수 있습니다. 종료하면 적용됩니다.", ToolTipIcon.Info);
        PostState();
    }

    private void UpdateNow()
    {
        if (updater.State == "ready") Quit(true);
        else _ = updater.Check();
    }

    public async void Quit(bool applyNow = false)
    {
        if (asking) return;
        asking = true;
        if (!await server.PrepareQuit())
        {
            asking = false;
            const string busy = "답을 쓰는 중입니다. 끝난 뒤 다시 눌러 주세요.";
            tray.ShowBalloonTip(5000, Text, busy, ToolTipIcon.Info);
            if (applyNow)
            {
                update.Text = busy;
                PostState();
                await Task.Delay(5000);
                if (!IsDisposed)
                {
                    update.Text = updater.Label;
                    PostState();
                }
            }
            return;
        }
        restart = applyNow;
        quitting = true;
        Close();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (quitting || e.CloseReason is not (CloseReason.UserClosing or CloseReason.None)) return;
        e.Cancel = true;
        if (!place.TrayHintShown)
        {
            place.TrayHintShown = true;
            tray.ShowBalloonTip(5000, Text, "창을 닫아도 알림 영역에서 계속 실행됩니다. 끝내려면 알림 영역 메뉴의 종료를 누르세요.", ToolTipIcon.Info);
        }
        place.Keep(this);
        Hide();
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        if (Visible) place.Keep(this);
        SystemEvents.UserPreferenceChanged -= OnPreferenceChanged;
        SystemEvents.DisplaySettingsChanged -= OnPreferenceChanged;
        timer.Dispose();
        tray.Visible = false;
        tray.ContextMenuStrip.Dispose();
        tray.Icon.Dispose();
        tray.Dispose();
        view.Dispose();
        server.Dispose();
        if (quitting) updater.Apply(restart);
        base.OnFormClosed(e);
        Application.ExitThread();
    }
}
