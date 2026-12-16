using Microsoft.Win32.SafeHandles;
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace KnowThings;

// Give the server and all its descendants one lifetime, even if the window crashes.
internal sealed class ServerProcess : IDisposable
{
    private readonly Process server = new Process();
    private readonly SafeFileHandle job = CreateJobObject(IntPtr.Zero, null);
    private bool started;

    public async Task<string> Start(Action lost)
    {
        var folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "program");
        var start = new ProcessStartInfo(Path.Combine(folder, "server.exe"))
        {
            WorkingDirectory = folder,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
        };
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("NODE_PATH");
        server.StartInfo = start;
        server.Exited += (_, _) => lost();
        server.EnableRaisingEvents = true;
        var limits = new ExtendedLimits { LimitFlags = 0x2000 }; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if (!SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits)))
            throw new Win32Exception();
        started = server.Start();
        if (!AssignProcessToJobObject(job, server.Handle))
        {
            server.Kill();
            throw new Win32Exception();
        }
        // The server cannot launch a child until it receives this line.
        server.StandardInput.WriteLine();
        string origin = await server.StandardOutput.ReadLineAsync();
        if (!Regex.IsMatch(origin ?? "", @"^http://127\.0\.0\.1:\d+$"))
            throw new InvalidDataException();
        return origin;
    }

    public void Dispose()
    {
        using (job)
        using (server)
        {
            if (!started || server.HasExited) return;
            server.EnableRaisingEvents = false;
            server.StandardInput.Close();
            server.WaitForExit(3000);
        }
    }

    // JOBOBJECT_EXTENDED_LIMIT_INFORMATION on Windows x64. All other fields stay zero.
    [StructLayout(LayoutKind.Explicit, Size = 144)]
    private struct ExtendedLimits
    {
        [FieldOffset(16)] public uint LimitFlags;
    }

    [DllImport("kernel32", SetLastError = true)]
    private static extern SafeFileHandle CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32", SetLastError = true)]
    private static extern bool SetInformationJobObject(SafeFileHandle job, int type, ref ExtendedLimits value, int size);
    [DllImport("kernel32", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);
}
