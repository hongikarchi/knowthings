using System.Text;
using System.Text.RegularExpressions;
using ACadSharp;
using ACadSharp.Entities;
using ACadSharp.IO;
using ACadSharp.Tables;

static class Drawing
{
    static Drawing() => Korean.Register();

    // The page numbers of \M+N escapes.
    static readonly Encoding[] Pages = [.. new[] { 932, 950, 949, 1361, 936 }.Select(page => CodePagesEncodingProvider.Instance.GetEncoding(page)!)];

    static string Decode(Korean korean, string font, string value) =>
        Regex.Replace(korean.Read(font, value), @"\\M\+[1-5][0-9a-fA-F]{4}", m =>
            Pages[m.Value[3] - '1'].GetString(Convert.FromHexString(m.Value[4..]))).Replace("\0", ""); // A single byte is filled up with 00.

    static string Font(TextStyle style) => string.IsNullOrEmpty(style.BigFontFilename)
        ? $"{style.Name}/{style.Filename}"
        : Path.GetFileNameWithoutExtension(style.BigFontFilename).ToLowerInvariant();

    static IEnumerable<string> Lines(CadDocument drawing)
    {
        var texts = Texts(drawing).ToList();
        var korean = new Korean(texts.Select(text => (text.Font, text.Multi?.Value ?? text.Value)));
        foreach (var layout in drawing.Layouts)
            if (layout.IsPaperSpace) yield return Decode(korean, "", layout.Name);
        foreach (var (font, value, multi) in texts)
        {
            if (multi is not null) multi.Value = Finished(Decode(korean, font, multi.Value));
            yield return multi?.PlainText ?? Decode(korean, font, value);
        }
    }

    // The library needs the ; that ends a format code. A code without one is kept as text.
    static string Finished(string value)
    {
        int rest = value.LastIndexOf(';') + 1;
        return value[..rest] + Regex.Replace(value[rest..], @"\\(?:([ACcFfHhp])|[\\{}Pn])", m => m.Groups[1].Success ? m.Groups[1].Value : m.Value);
    }

    static IEnumerable<(string Font, string Value, MText? Multi)> Texts(CadDocument drawing)
    {
        // Includes the model, paper spaces and reusable blocks once each.
        foreach (var entity in drawing.BlockRecords.SelectMany(block => block.Entities))
        {
            switch (entity)
            {
                case Insert insert:
                    foreach (var attr in insert.Attributes) yield return (Font(attr.Style), attr.Value, attr.MText);
                    break;
                case MText multi:
                    yield return (Font(multi.Style), "", multi);
                    break;
                case TextEntity single when single is not AttributeDefinition:
                    yield return (Font(single.Style), single.Value, null);
                    break;
            }
        }
    }

    public static object Attachment()
    {
        using var input = Console.OpenStandardInput();
        using var data = new MemoryStream();
        byte[] chunk = new byte[65536];
        int count;
        while ((count = input.Read(chunk)) != 0)
        {
            if (data.Length + count > Limits.Current.MaxBytes) return Unread(0, "too_large");
            data.Write(chunk, 0, count);
        }
        data.Position = 0;
        return Read(0, data, Console.Error);
    }

    public static object Read(long id, string path)
    {
        if (path.Split('/', '\\').Any(part => part.StartsWith("._", StringComparison.Ordinal)
            || part.Equals("__MACOSX", StringComparison.OrdinalIgnoreCase)
            || part.Equals(".AppleDouble", StringComparison.OrdinalIgnoreCase))
            || !Path.GetExtension(path).Equals(".dwg", StringComparison.OrdinalIgnoreCase))
            return Unread(id, "no_reader");

        using var stream = File.OpenRead(path);
        return Read(id, stream, Console.Out);
    }

    static object Read(long id, Stream stream, TextWriter progress)
    {
        if (stream.Length > Limits.Current.MaxBytes) return Unread(id, "too_large");
        if (stream.Length == 0) return Unread(id, "empty");
        LimitMemory(stream.Length);
        using var reader = new DwgReader(stream);
        (ReadStage, ulong?)? previous = null;
        long next = Environment.TickCount64;
        reader.OnProgress += (_, e) =>
        {
            var current = (e.Stage, e.Current.Handle);
            if (previous == current) return;
            previous = current;
            long now = Environment.TickCount64;
            if (now < next) return;
            progress.WriteLine("progress");
            next = now + 1000;
        };
        var drawing = reader.Read();
        var text = string.Join('\n', Lines(drawing).Where(line => !string.IsNullOrWhiteSpace(line)));
        if (text.Length == 0) return Unread(id, "empty");
        var updated = drawing.Header.UpdateDateTime;
        DateOnly? date = updated == default ? null : DateOnly.FromDateTime(updated);
        string[] flags = Korean.Broken(text) ? ["broken_korean"] : [];
        var doc = new { name = (string?)null, kind = "dwg", text, pages = (int?)null, flags };
        return new { id, state = "read", reason = (string?)null, date, documents = new[] { doc } };
    }

    // Past the limit the reading ends with an exception, and the next drawing can be read.
    static void LimitMemory(long size)
    {
        var limits = Limits.Current;
        long bytes = Math.Min(limits.DrawingMemoryBytes + limits.DrawingMemoryPerByte * size, limits.DrawingMemoryMaxBytes);
        AppContext.SetData("GCHeapHardLimit", (ulong)bytes);
        try { GC.RefreshMemoryLimit(); }
        catch (InvalidOperationException)
        {
            // The heap still holds more than that of the drawing before.
            GC.Collect(2, GCCollectionMode.Aggressive, true, true);
            GC.RefreshMemoryLimit();
        }
    }

    public static object Unread(long id, string reason) =>
        new { id, state = "not_read", reason, date = (DateOnly?)null, documents = Array.Empty<object>() };
}
