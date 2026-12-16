using System.Text;
using System.Text.RegularExpressions;
using ACadSharp;
using ACadSharp.Entities;
using ACadSharp.IO;

static class Drawing
{
    // KS X 1001 assigns the 2,350 common syllables to rows B0..C8 of CP949.
    static readonly HashSet<char> Common = new();

    static Drawing()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var korean = Encoding.GetEncoding(949);
        for (int row = 0xB0; row <= 0xC8; row++)
            for (int col = 0xA1; col <= 0xFE; col++)
                Common.Add(korean.GetString([(byte)row, (byte)col])[0]);
    }

    static bool BrokenKorean(string text)
    {
        int total = 0, rare = 0;
        foreach (var c in text)
        {
            if (c is < '가' or > '힣') continue;
            total++;
            if (!Common.Contains(c)) rare++;
        }
        return rare * 10 > total;
    }

    static string Decode(string value)
    {
        if (!value.Contains(@"\M+")) return value;
        int[] pages = [932, 950, 949, 1361, 936];
        return Regex.Replace(value, @"\\M\+[1-5][0-9a-fA-F]{4}", m =>
            Encoding.GetEncoding(pages[m.Value[3] - '1']).GetString(Convert.FromHexString(m.Value[4..])));
    }

    static string Plain(MText text)
    {
        text.Value = Decode(text.Value);
        return text.PlainText;
    }

    static IEnumerable<string> Lines(CadDocument drawing)
    {
        foreach (var layout in drawing.Layouts)
            if (layout.IsPaperSpace) yield return Decode(layout.Name);

        // Includes the model, paper spaces and reusable blocks once each.
        foreach (var entity in drawing.BlockRecords.SelectMany(block => block.Entities))
        {
            switch (entity)
            {
                case Insert insert:
                    foreach (var attr in insert.Attributes)
                        yield return attr.MText is { } multi ? Plain(multi) : Decode(attr.Value);
                    break;
                case MText multi:
                    yield return Plain(multi);
                    break;
                case TextEntity single when single is not AttributeDefinition:
                    yield return Decode(single.Value);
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
        string[] flags = BrokenKorean(text) ? ["broken_korean"] : [];
        var doc = new { name = (string?)null, kind = "dwg", text, pages = (int?)null, flags };
        return new { id, state = "read", reason = (string?)null, date, documents = new[] { doc } };
    }

    public static object Unread(long id, string reason) =>
        new { id, state = "not_read", reason, date = (DateOnly?)null, documents = Array.Empty<object>() };
}
