using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ACadSharp;
using ACadSharp.Entities;
using ACadSharp.IO;
using ACadSharp.Tables;
using Json.Schema;
using Xunit;

public class ExtractionTests : IDisposable
{
    readonly DirectoryInfo folder = Directory.CreateTempSubdirectory();
    readonly JsonSchema contract = JsonSchema.FromFile("extract.schema.json");

    public void Dispose() => folder.Delete(true);

    static Process Start(params string[] args)
    {
        var start = new ProcessStartInfo("dotnet")
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            ArgumentList = { "ExtractDwg.dll" }
        };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        return Process.Start(start)!;
    }

    async Task<JsonNode> Response(Process process, long id)
    {
        var result = JsonNode.Parse((await process.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(15)))!)!;
        Assert.True(contract.Evaluate(result).IsValid);
        Assert.Equal(id, result["id"]!.GetValue<long>());
        return result;
    }

    [Fact]
    public async Task ReadsDrawingAfterErrors()
    {
        var drawing = new CadDocument(ACadVersion.AC1027);
        drawing.Header.UpdateDateTime = new DateTime(2020, 4, 3);
        drawing.Entities.Add(new TextEntity(@"도면 \M+3B0A1"));
        drawing.Entities.Add(new MText(@"층별\P범례"));
        var title = new BlockRecord("Title");
        title.Entities.Add(new AttributeDefinition { Tag = "LABEL" });
        drawing.BlockRecords.Add(title);
        var insert = new Insert(title);
        insert.Attributes.Single().Value = "표제란";
        drawing.Entities.Add(insert);
        drawing.Layouts.First(layout => layout.IsPaperSpace).Name = "배치도";
        string file = Path.Combine(folder.FullName, "가상.DWG");
        DwgWriter.Write(file, drawing);
        string invalid = Path.Combine(folder.FullName, "invalid.dwg");
        File.WriteAllText(invalid, "bad data");
        string locked = Path.Combine(folder.FullName, "locked.dwg");
        using var held = File.Create(locked);
        using var process = Start();
        long id = 0;
        async Task<JsonNode> Send(string path)
        {
            var request = JsonSerializer.Serialize(new { id = ++id, path });
            Assert.True(contract.Evaluate(JsonNode.Parse(request)).IsValid);
            await process.StandardInput.WriteLineAsync(request);
            return await Response(process, id);
        }

        foreach (var path in new[] { "__MACOSX/x.dwg", ".AppleDouble\\x.dwg", "a/._x.dwg" })
            Assert.Equal("no_reader", (string?)(await Send(path))["reason"]);
        Assert.Equal("error", (string?)(await Send(invalid))["reason"]);
        Assert.Equal("error", (string?)(await Send(locked))["reason"]);
        using (File.Create(invalid)) { }
        Assert.Equal("empty", (string?)(await Send(invalid))["reason"]);
        using (var large = File.Create(invalid)) large.SetLength(Limits.Current.MaxBytes + 1);
        Assert.Equal("too_large", (string?)(await Send(invalid))["reason"]);
        var result = await Send(file);
        process.StandardInput.Close();
        Assert.Null(await process.StandardOutput.ReadLineAsync());
        Assert.Equal("2020-04-03", (string?)result["date"]);
        var doc = result["documents"]![0]!;
        Assert.Empty(doc["flags"]!.AsArray());
        foreach (var word in new[] { "도면 가", "층별", "범례", "표제란", "배치도" })
            Assert.Contains(word, (string?)doc["text"]);
    }

    [Theory]
    [InlineData(ACadVersion.AC1015)]
    [InlineData(ACadVersion.AC1018)]
    [InlineData(ACadVersion.AC1027)]
    public async Task ReadsBothKoreanCodes(ACadVersion version)
    {
        var pages = CodePagesEncodingProvider.Instance;
        Encoding named = pages.GetEncoding(949)!, combination = pages.GetEncoding(1361)!;
        bool unicode = version >= ACadVersion.AC1021;
        // The writer stores code 1252 before Unicode, which carries any bytes. A newer drawing holds the misread text.
        string Stored(string text, Encoding code) => (unicode ? named : pages.GetEncoding(1252)!).GetString(code.GetBytes(text));
        var drawing = new CadDocument(version);
        drawing.Entities.Add(new TextEntity(Stored("설계 도면", combination)));
        drawing.Entities.Add(new MText(Stored("승인", combination) + @"\P" + Stored("담당", combination)));
        drawing.Entities.Add(new TextEntity(Stored("전 ", combination) + @"\M+3AFA9"));
        drawing.Entities.Add(new TextEntity(Stored("콘크리트틑 타설", named)));
        // These bytes are common Korean in either code.
        drawing.Entities.Add(new TextEntity(Stored("위치", named)));
        string[] expected = ["설계 도면", "승인", "담당", "전 실", "콘크리트틑 타설", "위치"];
        if (!unicode)
        {
            // Code 949 has no character for some of these bytes.
            drawing.Entities.Add(new TextEntity(Stored("콘크리트 옹벽", combination)));
            // "축척" as the fonts with moved lead bytes keep it.
            drawing.Entities.Add(new TextEntity(pages.GetEncoding(1252)!.GetString([0xEE, 0x82, 0xEC, 0xE2])));
            expected = [.. expected, "콘크리트 옹벽", "축척"];
        }
        string file = Path.Combine(folder.FullName, "old.dwg");
        DwgWriter.Write(file, drawing);
        if (!unicode)
        {
            using var stream = File.OpenWrite(file);
            stream.Position = 0x13;
            stream.WriteByte(40); // The file header's number for code 949.
        }
        using var process = Start();
        await process.StandardInput.WriteLineAsync(JsonSerializer.Serialize(new { id = 1, path = file }));
        var doc = (await Response(process, 1))["documents"]![0]!;
        Assert.Empty(doc["flags"]!.AsArray());
        Assert.Equal(expected, ((string)doc["text"]!).Split('\n').Select(line => line.Trim()).Where(line => line != "Layout1"));
    }

    [Fact]
    public async Task FlagsBadKoreanInMailAttachment()
    {
        var drawing = new CadDocument(ACadVersion.AC1027);
        drawing.Entities.Add(new TextEntity("힣힣힣"));
        using var bytes = new MemoryStream();
        DwgWriter.Write(bytes, drawing);
        using var process = Start("--stdin");
        await process.StandardInput.BaseStream.WriteAsync(bytes.ToArray());
        process.StandardInput.Close();
        var result = await Response(process, 0);
        Assert.Equal("progress", await process.StandardError.ReadLineAsync());
        Assert.Equal("broken_korean", (string?)result["documents"]![0]!["flags"]![0]);
    }
}
