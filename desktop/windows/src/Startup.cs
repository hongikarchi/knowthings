using Microsoft.Win32;
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace KnowThings;

internal static class Startup
{
    public const string Background = "--background";
    private const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private static readonly string DefaultHome = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "knowthings", "reader");
    public static readonly string Home = Path.GetFullPath(Environment.GetEnvironmentVariable("KNOWTHINGS_HOME") ?? DefaultHome);
    public static readonly string Name = Home.Equals(DefaultHome, StringComparison.OrdinalIgnoreCase)
        ? "KnowThings.Reader" : "KnowThings.Reader." + Home.ToLowerInvariant().GetHashCode();

    public static bool Enabled
    {
        get
        {
            using var key = Registry.CurrentUser.OpenSubKey(Run);
            return key?.GetValue(Name) != null;
        }
    }

    public static void Set(bool on)
    {
        using var key = Registry.CurrentUser.CreateSubKey(Run);
        if (!on) key.DeleteValue(Name, false);
        else
        {
            // Velopack leaves the launcher beside the replaceable current folder.
            string launcher = Path.GetFullPath(Path.Combine(Application.StartupPath, "..", "알것.exe"));
            if (!File.Exists(launcher)) launcher = Application.ExecutablePath;
            key.SetValue(Name, $"\"{launcher}\" {Background}");
        }
    }

    // Ask Explorer to reread cached shortcut icons after replacing the executable.
    public static void RefreshIcons() => SHChangeNotify(0x08000000, 0x3000, IntPtr.Zero, IntPtr.Zero);

    [DllImport("shell32.dll")]
    private static extern void SHChangeNotify(int change, uint flags, IntPtr first, IntPtr second);
}
