using System;
using System.Threading.Tasks;
using Velopack;
using Velopack.Sources;

namespace KnowThings;

internal sealed class Updater
{
    private readonly UpdateManager manager;
    private VelopackAsset ready;
    public string State { get; private set; } = "idle";
    public string Version => typeof(Updater).Assembly.GetName().Version.ToString(3);
    public string Available { get; private set; }
    public bool Enabled => State is not ("checking" or "downloading" or "unavailable");
    public event Action Changed;

    public string Label => State switch
    {
        "checking" => "업데이트 확인 중…",
        "downloading" => $"업데이트 받는 중 ({Available})…",
        "ready" => $"업데이트하고 다시 시작 ({Available})",
        "current" => $"최신 버전 {Version}",
        "error" => "업데이트 확인 실패 · 다시 시도",
        "unavailable" => "업데이트 없음 (설치본 아님)",
        _ => "업데이트 확인",
    };

    public Updater()
    {
        try
        {
            const string repository = "https://github.com/hongikarchi/knowthings";
            string local = Environment.GetEnvironmentVariable("KNOWTHINGS_TEST_UPDATES");
            manager = string.IsNullOrWhiteSpace(local)
                ? new UpdateManager(new GithubSource(repository, null, false))
                : new UpdateManager(local);
            if (!manager.IsInstalled) State = "unavailable";
            else if ((ready = manager.UpdatePendingRestart) != null)
            {
                Available = ready.Version.ToString();
                State = "ready";
            }
        }
        catch (Exception) { State = "unavailable"; }
    }

    private void Set(string state)
    {
        State = state;
        Changed?.Invoke();
    }

    public async Task Check()
    {
        if (!Enabled || ready != null) return;
        Set("checking");
        try
        {
            var next = await manager.CheckForUpdatesAsync();
            if (next == null)
            {
                Set("current");
                return;
            }
            Available = next.TargetFullRelease.Version.ToString();
            Set("downloading");
            await manager.DownloadUpdatesAsync(next);
            ready = next.TargetFullRelease;
            Set("ready");
        }
        catch (Exception) { Set("error"); }
    }

    public void Apply(bool restart)
    {
        if (ready == null) return;
        try { manager.WaitExitThenApplyUpdates(ready, silent: true, restart: restart); }
        catch (Exception) { /* The next launch will offer the pending package again. */ }
    }
}
