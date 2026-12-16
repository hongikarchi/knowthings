using System;
using System.Drawing;
using System.IO;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace KnowThings;

internal sealed class WindowPlace
{
    private static readonly string FileName = Path.Combine(Startup.Home, "window.json");
    public int X { get; set; }
    public int Y { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public bool Maximized { get; set; }
    public bool TrayHintShown { get; set; }

    public static WindowPlace Restore(Form form)
    {
        WindowPlace place = null;
        try
        {
            if (File.Exists(FileName))
                place = new JavaScriptSerializer().Deserialize<WindowPlace>(File.ReadAllText(FileName));
        }
        catch (Exception) { /* Ignore damaged settings. */ }
        place ??= new WindowPlace();
        var bounds = new Rectangle(place.X, place.Y, place.Width, place.Height);
        if (Array.Exists(Screen.AllScreens, screen =>
        {
            var seen = Rectangle.Intersect(screen.WorkingArea, bounds);
            return seen.Width >= 200 && seen.Height >= 100;
        }))
        {
            form.StartPosition = FormStartPosition.Manual;
            form.Bounds = bounds;
        }
        else
        {
            form.StartPosition = FormStartPosition.CenterScreen;
            var area = Screen.PrimaryScreen.WorkingArea;
            form.Size = new Size(area.Width * 3 / 4, area.Height * 3 / 4);
        }
        if (place.Maximized) form.WindowState = FormWindowState.Maximized;
        form.SizeChanged += (_, _) =>
        {
            if (form.WindowState != FormWindowState.Minimized)
                place.Maximized = form.WindowState == FormWindowState.Maximized;
        };
        return place;
    }

    public void Keep(Form form)
    {
        var bounds = form.WindowState == FormWindowState.Normal ? form.Bounds : form.RestoreBounds;
        X = bounds.X;
        Y = bounds.Y;
        Width = bounds.Width;
        Height = bounds.Height;
        try
        {
            Directory.CreateDirectory(Startup.Home);
            File.WriteAllText(FileName, new JavaScriptSerializer().Serialize(this));
        }
        catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
        {
            // Use the previous position next time.
        }
    }
}
