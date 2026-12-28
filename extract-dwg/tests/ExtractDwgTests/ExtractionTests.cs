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

    static Process Start(params string[] args) => StartIn("", args);

    static Process StartIn(string program, params string[] args)
    {
        var start = new ProcessStartInfo("dotnet")
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            ArgumentList = { Path.Combine(program, "ExtractDwg.dll") }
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
        drawing.Entities.Add(new TextEntity(@"축열\M+30041"));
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
        foreach (var word in new[] { "도면 가", "축열A", "층별", "범례", "표제란", "배치도" })
            Assert.Contains(word, (string?)doc["text"]);
    }

    [Fact]
    public async Task ReadsOnAfterADrawingOverTheMemoryLimit()
    {
        string small = Path.Combine(folder.FullName, "small.dwg"), large = Path.Combine(folder.FullName, "large.dwg");
        var drawing = new CadDocument(ACadVersion.AC1027);
        drawing.Entities.Add(new TextEntity("위치"));
        DwgWriter.Write(small, drawing);
        drawing = new CadDocument(ACadVersion.AC1027);
        for (int i = 0; i < 40000; i++) drawing.Entities.Add(new TextEntity("위치"));
        DwgWriter.Write(large, drawing);

        // A copy of the program with a limit of its own.
        foreach (var file in new DirectoryInfo(".").EnumerateFiles()) file.CopyTo(Path.Combine(folder.FullName, file.Name));
        string settings = Path.Combine(folder.FullName, "extract-limits.json");
        var limits = JsonNode.Parse(File.ReadAllText(settings))!;
        limits["drawingMemoryBytes"] = 32 << 20;
        limits["drawingMemoryPerByte"] = 1;
        File.WriteAllText(settings, limits.ToJsonString());

        async Task<string[]> States(Process process)
        {
            using (process)
            {
                var states = new List<string>();
                foreach (var path in new[] { small, large, small })
                {
                    await process.StandardInput.WriteLineAsync(JsonSerializer.Serialize(new { id = 1, path }));
                    var result = await Response(process, 1);
                    states.Add((string?)result["reason"] ?? (string)result["state"]!);
                }
                process.StandardInput.Close();
                await process.WaitForExitAsync();
                return [.. states];
            }
        }
        Assert.Equal(["read", "read", "read"], await States(Start()));
        Assert.Equal(["read", "error", "read"], await States(StartIn(folder.FullName)));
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
        Assert.Equal(expected, await LinesOf(drawing));
    }

    async Task<string[]> LinesOf(CadDocument drawing)
    {
        string file = Path.Combine(folder.FullName, "old.dwg");
        DwgWriter.Write(file, drawing);
        if (drawing.Header.Version < ACadVersion.AC1021)
        {
            using var stream = File.OpenWrite(file);
            stream.Position = 0x13;
            stream.WriteByte(40); // The file header's number for code 949.
        }
        using var process = Start();
        await process.StandardInput.WriteLineAsync(JsonSerializer.Serialize(new { id = 1, path = file }));
        var doc = (await Response(process, 1))["documents"]![0]!;
        Assert.Empty(doc["flags"]!.AsArray());
        return [.. ((string)doc["text"]!).Split('\n').Select(line => line.Trim()).Where(line => line != "Layout1")];
    }

    // Adds texts, given as bytes, in a style with a big font of its own.
    static void Add(CadDocument drawing, string font, params byte[][] texts)
    {
        var style = new TextStyle(font) { BigFontFilename = font + ".shx" };
        drawing.TextStyles.Add(style);
        foreach (var bytes in texts)
            drawing.Entities.Add(new TextEntity(CodePagesEncodingProvider.Instance.GetEncoding(1252)!.GetString(bytes)) { Style = style });
    }

    static byte[] Named(string text) => CodePagesEncodingProvider.Instance.GetEncoding(949)!.GetBytes(text);

    static byte[] Combination(string text, int move = 0)
    {
        byte[] bytes = CodePagesEncodingProvider.Instance.GetEncoding(1361)!.GetBytes(text);
        for (int i = 0; i < bytes.Length; i++)
        {
            if (bytes[i] < 0x80) continue;
            if (bytes[i] >= 0xBB) bytes[i] += (byte)move;
            i++;
        }
        return bytes;
    }

    [Theory]
    [InlineData(0)]
    [InlineData(0x1C)]
    [InlineData(0x1D)]
    [InlineData(0x2C)]
    public async Task JudgesTheStringsOfAFontTogether(int move)
    {
        var drawing = new CadDocument(ACadVersion.AC1015);
        // Alone, the last word reads as common Korean or as Chinese characters in the named code.
        string[] texts = ["콘크리트 타설", "창호 평면도", "층별 계획", "코킹"];
        Add(drawing, "moved", [.. texts.Select(text => Combination(text, move))]);
        // Another font of the same drawing is in the named code.
        Add(drawing, "named", Named("위치 확인"), Named("위치"));
        string[] expected = [.. texts, "위치 확인", "위치"];
        Assert.Equal(expected, await LinesOf(drawing));
    }

    [Fact]
    public async Task KeepsCommonKoreanOfAFontWithBothCodes()
    {
        var drawing = new CadDocument(ACadVersion.AC1015);
        Add(drawing, "both", Combination("콘크리트 옹벽"), Named("현장 확인"), Named("담당 승인"), Named("위치"));
        // The last one reads as Chinese characters in the named code.
        Add(drawing, "moved", Combination("콘크리트 타설", 0x1D), Combination("창호 평면도", 0x1D), Named("현장 확인"), Combination("코킹", 0x1D));
        string[] expected = ["콘크리트 옹벽", "현장 확인", "담당 승인", "위치", "콘크리트 타설", "창호 평면도", "현장 확인", "코킹"];
        Assert.Equal(expected, await LinesOf(drawing));
    }

    [Fact]
    public async Task KeepsWesternTextOfANewerDrawing()
    {
        var drawing = new CadDocument(ACadVersion.AC1027);
        drawing.Entities.Add(new TextEntity("FAÇADE ±0.00"));
        drawing.Entities.Add(new TextEntity("평면도 25°C"));
        Assert.Equal(["FAÇADE ±0.00", "평면도 25°C"], await LinesOf(drawing));
    }

    [Theory]
    [InlineData(@"설계\H", "설계H")]
    [InlineData(@"\fArial|b0 설계", "fArial|b0 설계")]
    [InlineData(@"설계 \C1 도면\P범례", "설계 C1 도면", "범례")]
    [InlineData(@"\H2.5x;설계;\A1 도면\P범례 \pxqc", "설계;A1 도면", "범례 pxqc")]
    [InlineData(@"\A1;설계\\H 도면\~\{범례\}\", @"설계\H 도면~{범례}\")]
    public async Task KeepsTheTextAfterAnUnfinishedFormatCode(string stored, params string[] shown)
    {
        var drawing = new CadDocument(ACadVersion.AC1027);
        drawing.Entities.Add(new MText(stored));
        drawing.Entities.Add(new TextEntity("위치"));
        Assert.Equal(shown.Append("위치"), await LinesOf(drawing));
    }

    [Fact]
    public async Task ReadsSecondBytesMovedDownAndSingleLetters()
    {
        var drawing = new CadDocument(ACadVersion.AC1015);
        byte[] room = Combination("화장실");
        Assert.Equal(0xC1, room[1]);
        room[1] -= 0x94;
        Add(drawing, "converted", Combination("설계 도면"), room, [0x94, 0x41, .. "-100x50"u8]);
        Assert.Equal(["설계 도면", "화장실", "ㄷ-100x50"], await LinesOf(drawing));
    }

    [Fact]
    public async Task PutsSyllablesTogetherFromLetterParts()
    {
        static byte[] Parts(string text) => [.. text.SelectMany(c =>
        {
            int code = c - '가', final = code % 28;
            if (c == ' ') return "| "u8.ToArray();
            byte[] parts = [(byte)'|', (byte)(0x21 + code / 588), (byte)'|', (byte)(0xD6 + code / 28 % 21)];
            return final == 0 ? parts : [.. parts, (byte)'~', (byte)(0x20 + final)];
        })];
        var drawing = new CadDocument(ACadVersion.AC1015);
        Add(drawing, "parts", Parts("설계 도면"), Parts("위치"), "A | B"u8.ToArray());
        Assert.Equal(["설계 도면", "위치", "A | B"], await LinesOf(drawing));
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
