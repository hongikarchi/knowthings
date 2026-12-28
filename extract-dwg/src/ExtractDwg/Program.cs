using System.Diagnostics;
using System.Text;
using System.Text.Json;

Console.OutputEncoding = new UTF8Encoding(false);
if (args is ["--stdin"])
{
    try { Console.WriteLine(JsonSerializer.Serialize(Drawing.Attachment())); }
    catch { Console.WriteLine(JsonSerializer.Serialize(Drawing.Unread(0, "error"))); }
    return;
}

Console.InputEncoding = Encoding.UTF8;
Process? worker = null;
try
{
    while (Console.ReadLine() is { } line)
    {
        long id = 0;
        string result;
        try
        {
            using var request = JsonDocument.Parse(line);
            id = request.RootElement.GetProperty("id").GetInt64();
            var path = request.RootElement.GetProperty("path").GetString()!;
            if (args is ["--worker"])
                result = JsonSerializer.Serialize(Drawing.Read(id, path));
            else
            {
                // Keep ACadSharp warm, but replace the process if it hangs or crashes.
                worker ??= StartWorker();
                worker.StandardInput.WriteLine(line);
                using var cap = new CancellationTokenSource(Limits.Current.TotalMs);
                var idle = TimeSpan.FromMilliseconds(Limits.Current.IdleMs);
                do
                {
                    result = await worker.StandardOutput.ReadLineAsync().WaitAsync(idle, cap.Token)
                        ?? throw new EndOfStreamException();
                } while (result == "progress");
            }
        }
        catch
        {
            StopWorker();
            result = JsonSerializer.Serialize(Drawing.Unread(id, "error"));
        }
        Console.WriteLine(result);
    }
}
finally { StopWorker(); }

static Process StartWorker()
{
    var start = new ProcessStartInfo(Environment.ProcessPath!)
    {
        UseShellExecute = false,
        RedirectStandardInput = true,
        RedirectStandardOutput = true,
        CreateNoWindow = true,
        StandardInputEncoding = new UTF8Encoding(false),
        StandardOutputEncoding = Encoding.UTF8,
    };
    if (Path.GetFileNameWithoutExtension(start.FileName).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
        start.ArgumentList.Add(typeof(Program).Assembly.Location);
    start.ArgumentList.Add("--worker");
    return Process.Start(start)!;
}

void StopWorker()
{
    if (worker is null) return;
    if (!worker.HasExited) worker.Kill();
    worker.WaitForExit();
    worker.Dispose();
    worker = null;
}

public sealed record Limits(int IdleMs, int TotalMs, long MaxBytes, long DrawingMemoryBytes, long DrawingMemoryPerByte, long DrawingMemoryMaxBytes)
{
    public static readonly Limits Current = JsonSerializer.Deserialize<Limits>(
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "extract-limits.json")),
        new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
}
