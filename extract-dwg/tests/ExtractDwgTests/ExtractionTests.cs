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
