using System.Text;
using System.Text.RegularExpressions;

/// Korean text of drawings saved before Unicode, and of newer ones converted from them. Such a drawing names code 949
/// whatever its fonts hold. With many old fonts that is the combination code (1361), and some of these move its higher
/// lead bytes up, each by its own distance. A font keeps to one code, so the strings of one font are judged together.
sealed partial class Korean
{
    const char Lost = '\uFFFD';
    const int First = 0xBB; // The first lead byte that some fonts move.
    static readonly int[] Moves = [0, 0x1C, 0x1D, 0x2C];

    // KS X 1001 assigns the 2,350 common syllables to rows B0..C8 of CP949.
    static readonly HashSet<char> Common = new();
    static readonly Encoding Named, Wansung, Johab, Western;

    static Korean()
    {
        var pages = CodePagesEncodingProvider.Instance;
        var none = new EncoderReplacementFallback("");
        var lost = new DecoderReplacementFallback($"{Lost}");
        Named = pages.GetEncoding(949)!;
        Wansung = pages.GetEncoding(949, none, lost)!;
        Johab = pages.GetEncoding(1361, none, lost)!;
        Western = pages.GetEncoding(1252, none, lost)!;
        for (int row = 0xB0; row <= 0xC8; row++)
            for (int col = 0xA1; col <= 0xFE; col++)
                Common.Add(Named.GetString([(byte)row, (byte)col])[0]);
    }

    /// Makes the drawing reader keep the bytes of code 949. .NET asks the provider registered first.
    public static void Register()
    {
        Encoding.RegisterProvider(new Provider());
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
    }

    sealed class Provider : EncodingProvider
    {
        readonly Raw raw = new();
        public override Encoding? GetEncoding(int page) => page == 949 ? raw : null;
        public override Encoding? GetEncoding(string name) => null;
    }

    /// Carries each byte above 7F as half a surrogate pair, which no text holds, until the fonts are known.
    sealed class Raw : Encoding
    {
        public override int GetByteCount(char[] chars, int index, int count) => count;
        public override int GetBytes(char[] chars, int index, int count, byte[] bytes, int at)
        {
            for (int i = 0; i < count; i++) bytes[at + i] = (byte)chars[index + i];
            return count;
        }
        public override int GetCharCount(byte[] bytes, int index, int count) => count;
        public override int GetChars(byte[] bytes, int index, int count, char[] chars, int at)
        {
            for (int i = 0; i < count; i++) chars[at + i] = (char)(bytes[index + i] < 0x80 ? bytes[index + i] : 0xDC00 + bytes[index + i]);
            return count;
        }
        public override int GetMaxByteCount(int count) => count;
        public override int GetMaxCharCount(int count) => count;
    }

    static bool Carried(char c) => c is >= '\uDC80' and <= '\uDCFF';
    static bool Syllable(char c) => c is >= '가' and <= '힣';
    static bool Hanja(char c) => c is >= '\u4E00' and <= '\u9FFF' or >= '\uF900' and <= '\uFAFF';
    static bool Control(char c) => c is >= '\u0080' and < '\u00A0';
    // Code 1361 gives some of its unused bytes a control or private character.
    static bool Unread(char c) => c is Lost or >= '\uE000' and <= '\uF8FF' || Control(c);
    static int Rare(string text) => text.Count(c => Syllable(c) && !Common.Contains(c));
    static int Odd(string text) => Rare(text) + text.Count(c => Unread(c) || Hanja(c));

    public static bool Broken(string text) => Rare(text) * 10 > text.Count(Syllable);

    // The fonts in the combination code: how far they move the lead bytes, and whether they hold nothing else.
    readonly Dictionary<string, (int Move, bool Only)> fonts = new();

    public Korean(IEnumerable<(string Font, string Text)> texts)
    {
        foreach (var font in texts.Distinct().GroupBy(text => text.Font, text => text.Text))
        {
            var strings = font.Where(text => !WesternOnly(text)).Select(Bytes).Where(bytes => !Parts().IsMatch(Latin(bytes[0]))).ToList();
            var broken = strings.Where(bytes => Faults(bytes) > 0).ToList();
            if (broken.Count == 0) continue;
            var costs = Moves.ToDictionary(move => move, move => broken.Sum(bytes => Cost(bytes, move)));
            int least = costs.Values.Min();
            if (least * 3 > broken.Sum(Faults)) continue;
            var best = Moves.Where(move => costs[move] == least).ToList();
            if (broken.Any(bytes => best.Select(move => Combination(Best(bytes, move), move)).Distinct().Count() > 1)) continue;
            int others = strings.Count(bytes => Faults(bytes) == 0 && Cost(bytes, best[0]) > 0);
            fonts[font.Key] = (best[0], others * 20 <= broken.Count);
        }
    }

    public string Read(string font, string text)
    {
        if (WesternOnly(text) && !Parts().IsMatch(text)) return text;
        var readings = Bytes(text);
        if (Parts().IsMatch(Latin(readings[0])))
        {
            string joined = Wansung.GetString(Encoding.Latin1.GetBytes(Parts().Replace(Latin(readings[0]), Joined).Replace("| ", " ")));
            if (!joined.Any(c => c == '|' || Unread(c) || Hanja(c))) return joined;
        }

        string plain = text.Any(Carried) ? Named.GetString([.. text.Select(c => (byte)c)]) : text;
        int faults = Faults(readings);
        bool known = fonts.TryGetValue(font, out var code);
        if (faults == 0)
            // The named code can be right. When the font's code gives common Korean only, it is the likelier one if the
            // font holds nothing else, or if the named code gives Chinese characters.
            return known && (code.Only || plain.Any(Hanja)) && Cost(readings, code.Move) == 0
                ? Shown(Combination(Best(readings, code.Move), code.Move)) : plain;

        int[] moves = known ? [code.Move, 0, 0x2C] : [0, 0x2C];
        var best = moves.SelectMany(move => readings.Select(bytes => (Text: Combination(bytes, move), Named: Odd(Wansung.GetString(bytes)))))
            .Where(read => read.Text.Any(c => Syllable(c) || known && c >= 0x80) && Rare(read.Text) == 0 && Odd(read.Text) < read.Named)
            .Select(read => read.Text).MinBy(Odd);
        return best is null ? plain : Shown(best);
    }

    // Such a text of a newer drawing is what it says. An old one has its upper bytes carried, so only ASCII fits here.
    static bool WesternOnly(string text) => text.All(c => c < 0x100) && !text.Contains(@"\U+") && !text.Contains(@"\M+3");

    // Single letters name steel sections, so they are shown as the letters that people type.
    static string Shown(string text) => string.Concat(text.Select(c =>
        Unread(c) ? '?' : c is >= '\u1100' and <= '\u1112' ? "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"[c - '\u1100'] : c));

    static int Faults(byte[][] readings) => readings.Min(bytes =>
    {
        string text = Wansung.GetString(bytes);
        // Private characters are places of code 949 for a font's own symbols.
        return Rare(text) + text.Count(c => c is Lost || Control(c));
    });

    static byte[] Best(byte[][] readings, int move) => readings.MinBy(bytes => Cost(bytes, move))!;
    static int Cost(byte[][] readings, int move) => readings.Min(bytes => Cost(bytes, move));
    static int Cost(byte[] bytes, int move)
    {
        string text = Combination(bytes, move);
        // A font that moves lead bytes leaves the place of the first ones empty.
        return Leads(bytes).Count(i => bytes[i] >= First && bytes[i] < First + move) + Odd(text);
    }

    static IEnumerable<int> Leads(byte[] bytes)
    {
        for (int i = 0; i < bytes.Length; i++)
            if (bytes[i] >= 0x80) yield return i++;
    }

    static string Combination(byte[] bytes, int move)
    {
        byte[] moved = [.. bytes];
        foreach (int i in Leads(bytes))
        {
            if (move > 0 && bytes[i] >= First + move) moved[i] -= (byte)move;
            // A converter took 94 from some second bytes.
            if (i + 1 < bytes.Length && moved[i] is >= 0x88 and <= 0xD3 && bytes[i + 1] is >= 0x27 and <= 0x3F) moved[i + 1] += 0x94;
        }
        return Johab.GetString(moved);
    }

    // One old font numbers the shapes of the parts of a syllable: | and the initial, | and the vowel, ~ and the final.
    [GeneratedRegex(@"\|([\x21-\xA5])\|([\xD6-\xFF])(?:~([\x21-\x71]))?")]
    private static partial Regex Parts();

    static string Joined(Match parts)
    {
        int Part(int group, int first, int count) => (parts.Groups[group].Value[0] - first) % count;
        int final = parts.Groups[3].Success ? Part(3, 0x21, 27) + 1 : 0;
        return Latin(Named.GetBytes([(char)('가' + (Part(1, 0x21, 19) * 21 + Part(2, 0xD6, 21)) * 28 + final)]));
    }

    static string Latin(byte[] bytes) => Encoding.Latin1.GetString(bytes);

    // The bytes that a text was made from. In a converted drawing a Western letter stands for one byte or for the two
    // that code 949 gives it, so there can be two answers.
    static byte[][] Bytes(string text)
    {
        byte[] two = Bytes(text, false), one = Bytes(text, true);
        return two.SequenceEqual(one) ? [two] : [two, one];
    }

    // AutoCAD writes a character it could not place, or half of one, as an escape.
    static byte[] Bytes(string text, bool one) => Encoding.Latin1.GetBytes(Escape().Replace(
        Latin([.. text.SelectMany(c => Bytes(c, one))]), m => Latin(m.Groups[1].Success
            ? Bytes((char)Convert.ToInt32(m.Groups[1].Value, 16), one)
            : Convert.FromHexString(m.Groups[2].Value))));

    static byte[] Bytes(char c, bool one)
    {
        if (c < 0x80 || Carried(c)) return [(byte)c];
        // Some converters wrote a byte as a negative number.
        byte[] pair = Wansung.GetBytes([c]), single = c is < '\u0100' or >= '\uFFA0' ? [(byte)c] : Western.GetBytes([c]);
        return pair.Length > 0 && !(one && single.Length > 0) ? pair : single.Length > 0 ? single : [0xFF];
    }

    [GeneratedRegex(@"\\U\+([0-9a-fA-F]{4})|\\M\+3([0-9a-fA-F]{4})")]
    private static partial Regex Escape();
}
