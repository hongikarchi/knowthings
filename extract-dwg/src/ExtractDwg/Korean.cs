using System.Text;
using System.Text.RegularExpressions;

/// Text of drawings saved before Unicode. Such a drawing names code 949 whatever the big fonts of its
/// texts hold, and with many old fonts that is the combination code (1361). One drawing can hold both,
/// so every string is judged by itself.
sealed partial class Korean : Encoding
{
    const char Lost = '\uFFFD';

    // KS X 1001 assigns the 2,350 common syllables to rows B0..C8 of CP949.
    static readonly HashSet<char> Common = new();
    static readonly Encoding Plain, Wansung, Johab;

    static Korean()
    {
        var pages = CodePagesEncodingProvider.Instance;
        var lost = new DecoderReplacementFallback($"{Lost}");
        Plain = pages.GetEncoding(949)!;
        Wansung = pages.GetEncoding(949, new EncoderReplacementFallback(""), lost)!;
        Johab = pages.GetEncoding(1361, EncoderFallback.ReplacementFallback, lost)!;
        for (int row = 0xB0; row <= 0xC8; row++)
            for (int col = 0xA1; col <= 0xFE; col++)
                Common.Add(Plain.GetString([(byte)row, (byte)col])[0]);
    }

    /// Makes the drawing reader decode code 949 through this class. .NET asks the provider registered first.
    public static void Register()
    {
        RegisterProvider(new Provider());
        RegisterProvider(CodePagesEncodingProvider.Instance);
    }

    sealed class Provider : EncodingProvider
    {
        readonly Korean korean = new();
        public override Encoding? GetEncoding(int page) => page == 949 ? korean : null;
        public override Encoding? GetEncoding(string name) => null;
    }

    static bool Syllable(char c) => c is >= '가' and <= '힣';
    static bool Hanja(char c) => c is >= '\u4E00' and <= '\u9FFF' or >= '\uF900' and <= '\uFAFF';
    // Code 1361 gives some of its unused bytes a private character.
    static bool Unread(char c) => c is Lost or >= '\uE000' and <= '\uF8FF';
    static int Rare(string text) => text.Count(c => Syllable(c) && !Common.Contains(c));

    public static bool Broken(string text) => Rare(text) * 10 > text.Count(Syllable);

    /// A Unicode drawing keeps what an older one was misread as when it was converted.
    public static string Repair(string text) =>
        Rare(text) > 0 || text.Contains(@"\M+3") ? Combination(text.SelectMany(Bytes).ToArray()) ?? text : text;

    static string Decode(byte[] bytes) => Combination(bytes) ?? Plain.GetString(bytes);

    // Null unless the other code reads better and gives common syllables only.
    static string? Combination(byte[] bytes)
    {
        // AutoCAD writes a character it could not place, or half of one, as an escape.
        bytes = Latin1.GetBytes(Escape().Replace(Latin1.GetString(bytes), m => Latin1.GetString(m.Groups[1].Success
            ? Bytes((char)System.Convert.ToInt32(m.Groups[1].Value, 16))
            : System.Convert.FromHexString(m.Groups[2].Value))));
        string plain = Wansung.GetString(bytes);
        int bad = Rare(plain) + plain.Count(c => c == Lost);
        if (bad == 0) return null;
        var best = new[] { bytes, Moved(bytes) }.Select(Johab.GetString)
            .Where(text => text.Any(Syllable) && Rare(text) == 0 && text.Count(Unread) < bad)
            .MinBy(text => text.Count(c => Unread(c) || Hanja(c)));
        return best is null ? null : string.Concat(best.Select(c => Unread(c) ? '?' : c));
    }

    // Some fonts keep the lead bytes from BB on 2C higher.
    static byte[] Moved(byte[] bytes)
    {
        bytes = [.. bytes];
        for (int i = 0; i < bytes.Length; i++)
        {
            if (bytes[i] < 0x80) continue;
            if (bytes[i] >= 0xE7) bytes[i] -= 0x2C;
            i++;
        }
        return bytes;
    }

    static byte[] Bytes(char c) => Wansung.GetBytes([c]) is { Length: > 0 } bytes ? bytes : [c < 256 ? (byte)c : (byte)0xFF];

    [GeneratedRegex(@"\\U\+([0-9a-fA-F]{4})|\\M\+3([0-9a-fA-F]{4})")]
    private static partial Regex Escape();

    public override int GetByteCount(char[] chars, int index, int count) => Plain.GetByteCount(chars, index, count);
    public override int GetBytes(char[] chars, int index, int count, byte[] bytes, int at) => Plain.GetBytes(chars, index, count, bytes, at);
    public override int GetCharCount(byte[] bytes, int index, int count) => Decode(bytes[index..(index + count)]).Length;
    public override int GetChars(byte[] bytes, int index, int count, char[] chars, int at)
    {
        string text = Decode(bytes[index..(index + count)]);
        text.CopyTo(0, chars, at, text.Length);
        return text.Length;
    }
    public override int GetMaxByteCount(int count) => Plain.GetMaxByteCount(count);
    public override int GetMaxCharCount(int count) => Plain.GetMaxCharCount(count);
}
