// What a check sees and does on the desktop of Windows from outside a program (desktop.mjs).
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using Accessibility;

public static class Desktop
{
    delegate bool Each(IntPtr window, IntPtr given);
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct IconId { public int Size; public IntPtr Window; public int Number; public Guid Id; }

    [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr given);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr window, Each each, IntPtr given);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr window, int x, int y, int wide, int high, bool draw);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, int message, IntPtr wide, IntPtr narrow);
    [DllImport("user32.dll")] static extern bool SendNotifyMessage(IntPtr window, int message, IntPtr wide, IntPtr narrow);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr window, int message, IntPtr wide, IntPtr narrow, int how, int within, out IntPtr answer);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("shell32.dll")] static extern int Shell_NotifyIconGetRect(ref IconId icon, out Rect rect);
    [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr window, uint what, ref Guid kind, [MarshalAs(UnmanagedType.Interface)] out object found);
    [DllImport("oleacc.dll")] static extern int AccessibleChildren(IAccessible of, int start, int count, [Out] object[] children, out int got);

    static Desktop() { SetProcessDpiAwarenessContext((IntPtr)(-4)); }

    static string Class(IntPtr window) { var text = new StringBuilder(200); GetClassName(window, text, 200); return text.ToString(); }
    static string Text(IntPtr window) { var text = new StringBuilder(500); GetWindowText(window, text, 500); return text.ToString(); }

    static List<IntPtr> Windows(int process)
    {
        var found = new List<IntPtr>();
        EnumWindows((window, _) =>
        {
            int of;
            GetWindowThreadProcessId(window, out of);
            if (of == process) found.Add(window);
            return true;
        }, IntPtr.Zero);
        return found;
    }

    static IntPtr Find(int process, string title) { return Windows(process).FirstOrDefault(window => Text(window) == title); }

    static int[] Sides(Rect rect) { return new[] { rect.Left, rect.Top, rect.Right, rect.Bottom }; }

    public static object Look(int process, string title)
    {
        var window = Find(process, title);
        var texts = new List<string>();
        EnumChildWindows(window == IntPtr.Zero ? (IntPtr)(-1) : window, (child, _) =>
        {
            if (Class(child).ToUpperInvariant().Contains("STATIC") && IsWindowVisible(child)) texts.Add(Text(child));
            return true;
        }, IntPtr.Zero);
        Rect rect;
        GetWindowRect(window, out rect);
        var area = Screen.PrimaryScreen.WorkingArea;
        return new {
            visible = IsWindowVisible(window), small = IsIconic(window), big = IsZoomed(window), rect = Sides(rect),
            front = GetForegroundWindow() == window, texts, area = new[] { area.Left, area.Top, area.Right, area.Bottom } };
    }

    public static void Send(int process, string title, int message, int wide)
    {
        SendNotifyMessage(Find(process, title), message, (IntPtr)wide, IntPtr.Zero);
    }

    public static void Move(int process, string title, int x, int y, int wide, int high)
    {
        MoveWindow(Find(process, title), x, y, wide, high, true);
    }

    /// As Windows does it when it shuts down: a question, which the program may refuse, and the end.
    public static bool ShutDown(int process, string title)
    {
        IntPtr answer;
        var window = Find(process, title);
        SendMessageTimeout(window, 0x11, IntPtr.Zero, IntPtr.Zero, 2, 5000, out answer);
        if (answer == IntPtr.Zero) return false;
        foreach (var one in Windows(process)) SendNotifyMessage(one, 0x16, (IntPtr)1, IntPtr.Zero);
        return true;
    }

    static IEnumerable<KeyValuePair<int, Rect>> FindIcons(int process)
    {
        foreach (var window in Windows(process))
            for (var number = 0; number < 6; number++)
            {
                Rect rect;
                var icon = new IconId { Window = window, Number = number };
                icon.Size = Marshal.SizeOf(icon);
                if (Shell_NotifyIconGetRect(ref icon, out rect) == 0) yield return new KeyValuePair<int, Rect>(number, rect);
            }
    }

    /// The numbers of the program's icons in the notification area.
    public static int[] Icons(int process) { return FindIcons(process).Select(icon => icon.Key).ToArray(); }

    public static int[] IconPlace(int process) { return Sides(FindIcons(process).First().Value); }

    /// What Windows tells a program when its icon is pressed: the crate tray-icon, and .NET.
    static void Press(int process, int down)
    {
        foreach (var window in Windows(process))
        {
            var kind = Class(window);
            var message = kind == "tray_icon_app" ? 6002 : kind.StartsWith("WindowsForms10.Window") && Text(window) == "" ? 0x800 : 0;
            if (message == 0) continue;
            PostMessage(window, message, (IntPtr)1, (IntPtr)down);
            PostMessage(window, message, (IntPtr)1, (IntPtr)(down + 1));
        }
    }

    public static void Click(int process) { Press(process, 0x201); }

    static IntPtr Menu(int process)
    {
        return Windows(process).FirstOrDefault(window => IsWindowVisible(window)
            && (Class(window) == "#32768" || Class(window).StartsWith("WindowsForms10.Window") && Text(window) == ""
                && Items(window).Any(item => item.Name == "종료")));
    }

    class Item { public string Name; public bool Ticked, Enabled; public Action Do; }

    static List<Item> Items(IntPtr window)
    {
        object found;
        var kind = typeof(IAccessible).GUID;
        if (AccessibleObjectFromWindow(window, 0xFFFFFFFC, ref kind, out found) != 0) return new List<Item>();
        var menu = (IAccessible)found;
        var children = new object[menu.accChildCount];
        int got;
        AccessibleChildren(menu, 0, children.Length, children, out got);
        return children.Take(got).Select(child =>
        {
            var of = child as IAccessible ?? menu;
            var at = child is IAccessible ? 0 : child;
            var state = Convert.ToInt32(of.get_accState(at));
            return new Item {
                Name = Convert.ToInt32(of.get_accRole(at)) == 0x15 ? "-" : of.get_accName(at),
                Ticked = (state & 0x10) != 0, Enabled = (state & 1) == 0, Do = () => of.accDoDefaultAction(at) };
        }).ToList();
    }

    static IntPtr Wait(Func<IntPtr> what)
    {
        for (var i = 0; i < 100; i++, System.Threading.Thread.Sleep(50))
        {
            var found = what();
            if (found != IntPtr.Zero) return found;
        }
        throw new Exception("No menu");
    }

    /// Opens the menu of the icon and reads it. Presses one of its lines, or closes it again.
    public static object[] OpenMenu(int process, string press)
    {
        Press(process, 0x204);
        var window = Wait(() => Menu(process));
        System.Threading.Thread.Sleep(150);
        var items = Items(window);
        var read = items.Select(item => (object)new { name = item.Name, ticked = item.Ticked, enabled = item.Enabled }).ToArray();
        if (press != "") items.First(item => item.Name.StartsWith(press)).Do();
        else if (Class(window) == "#32768") foreach (var one in Windows(process)) PostMessage(one, 0x1F, IntPtr.Zero, IntPtr.Zero);
        else PostMessage(window, 0x10, IntPtr.Zero, IntPtr.Zero);
        for (var i = 0; i < 40 && IsWindowVisible(window); i++) System.Threading.Thread.Sleep(50);
        return read;
    }

    public static void Picture(int process, string title, string file)
    {
        Rect rect;
        GetWindowRect(Find(process, title), out rect);
        Picture(rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top, file);
    }

    public static void Screenshot(string file)
    {
        var all = Screen.PrimaryScreen.Bounds;
        Picture(all.Left, all.Top, all.Width, all.Height, file);
    }

    static void Picture(int left, int top, int wide, int high, string file)
    {
        using (var picture = new Bitmap(wide, high))
        {
            using (var paper = Graphics.FromImage(picture)) paper.CopyFromScreen(left, top, 0, 0, picture.Size);
            picture.Save(file);
        }
    }
}
