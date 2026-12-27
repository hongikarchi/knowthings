# The packed parts, form 1

The bytes of what a reader's PC receives (SPEC "Packed parts"; why: ADR-020). The publisher in `core/parts` writes them, the reader's core reads them. Names and JSON are in [parts.schema.json](parts.schema.json), the tables of the catalogue in [catalogue.sql](catalogue.sql).

A change that a reader of this form cannot read gets the next form and its own pointer. What this form already leaves room for: a reader ignores a part or a section it does not know, unless the part is `required`; it refuses a required part whose `form` it does not know.

## Files in the publication folder

| File | Holds |
|---|---|
| `parts-1.json` | the pointer: the name and SHA-256 of the newest version file, and the meaning model |
| `<version>.parts` | the version file: `u32` length of the head, the head as JSON, then 28 bytes per block |
| `parts-<n>.pack` | blocks as they are stored, end to end. One or more new files per publication, never changed |

A row of the version file: the first 16 bytes of the SHA-256 of the stored block, `u32` n of the pack, `u40` offset, `u24` length. The rows follow the parts in the order of the head, which is the order in which a PC receives them.

## Rules for all parts

- Numbers are little-endian. `varint`: 7 bits a byte, low bits first, the top bit set while more follow. `zigzag(d) = (d << 1) ^ (d >> 63)`.
- Passages, texts and documents are numbered from 0 without gaps. A number is given once and never means anything else. New ones follow at the end.
- A document whose id, name, folder or text changes gets a new number, and the old number is dead. Date, project, copy group and version group may change under the same number.
- A dead document has no bit in `live`. A passage or a text that no live document holds stays where it is and is skipped. Counts and averages of the word scores are taken over the live ones, so the ranking is that of parts made anew.
- A part is cut into blocks. A block is the unit of transport, of the hash and of the store on the PC. `raw`: stored as it is. `zstd`: one frame per block that names its unpacked size. Where a block has a fixed size, only the last one of a part or section is shorter.
- The mean vector and the group centres stay as they are until all parts are made anew. The mean is part of every vector's code.

## Parts, in the order of arrival

| Part | Holds | Block before packing | Packing |
|---|---|---|---|
| `first` | the sections below | 262,144 bytes; a section starts on a new block | zstd |
| `passage-bytes` | per passage `u16`: bytes of its text | 262,144 | zstd |
| `catalogue` | the SQLite file of `catalogue.sql` | 65,536 | zstd |
| `high` | per passage 128 bytes | 262,144 | raw |
| `scale` | per passage `u16` f1, `u16` f2 | 262,144 | raw |
| `dictionary-<k>` | the words of layer k | up to 16,384, whole entries | zstd |
| `lists-<k>` | the passages of each word of layer k | 65,536 | zstd |
| `names-dictionary-<k>`, `names-lists-<k>` | the same for the names, folders and first lines of documents | up to 16,384, whole entries; 16,384 | zstd |
| `low` | per passage 128 bytes | 262,144 | raw |
| `text` | the texts of the passages, end to end | up to 262,144, whole passages | zstd |
| `groups` | the vectors a second time, by nearness. Not kept on a PC | one group | raw |

## Sections of `first`

| Section | Holds |
|---|---|
| `words` | words per passage, `u16`. Per 131,072 passages all low bytes, then all high bytes |
| `text-counts` | per text varint: its number of passages |
| `text-runs` | per text its passages in order, as runs of numbers that follow each other: varint `zigzag(first - last - 1)`, varint length. `last` starts at the highest passage of all texts before (-1 for none), and is then the last passage of the run before |
| `documents` | columns, one after the other, one entry per document: `text`, varint zigzag of the difference to the document before; `project`, varint, 0 for none; `year`, varint, 0 when not known; `copy`, varint, 0 when it leads its copy group, else 1 + the document that does; `order`, `u16`, the top 16 of the 53 bits of its id, which decides between equal scores; `live`, 1 bit |
| `names-words` | per document varint: the words of its name, folder and first line |
| `mean` | 1,024 `f32` |
| `centres` | the centres of the groups, coded like passages: all high bytes, all low bytes, then f1 and f2 of each |
| `text-blocks` | per block of `text` `u32`: its first passage |
| `dictionary-<k>`, `names-dictionary-<k>` | per block of the part of that name: varint `bytes << 2 \| column` and the bytes of its first word, varint start of that word's list, counted from the start of the block before |

## Vectors

`x` is the fine vector (`passage_vector`, 1,024 signed bytes), `f = x / |x| - mean`, `nn = sum of f_i * f_i`, `s = sqrt(nn / 1024) * 0.996`, `code_i = clamp(floor(f_i / s), -2, 1) + 2`.

- Bit `i % 8` of byte `i / 8` in `high` is `code_i >> 1`, in `low` it is `code_i & 1`.
- `f1 = floor(nn / sum |f_i| * 2^19)`, `f2 = floor(nn / sum(f_i * (code_i - 1.5)) * 2^19)`, both at most 65,535.
- Nearness to the question `q` with both bits: `f2 / 2^19 * sum((code_i - 1.5) * q_i) + mean . q`. With the high bits alone: `f1 / 2^19 * sum((2 * high_i - 1) * q_i) + mean . q`. Both stand for the cosine.

A block of `groups`: `u32` n, n times `u32` passage in ascending order, n times 128 bytes high, n times 128 bytes low, n times `u16` f1 and `u16` f2. The last group holds the passages added since the groups were made and is read with every question. A question reads it and the groups whose centres are nearest.

## Words

- A list: per passage in ascending order varint `gap << 1 | 1` when the word stands in it once, else varint `gap << 1` and varint count. The first gap counts from the first passage of the layer. The lists stand in the order of the dictionary, end to end.
- A dictionary entry: `u8` bytes shared with the word before (0 at the start of a block), varint `rest << 2 | column`, the rest of the word, varint number of passages, varint bytes of its list. Words are in the order of their bytes, then of the column. Columns: 0 words and 1 pairs of characters; in the names 0 file name, 1 folder, 2 first line.
- Layer 0 starts at number 0. Each later layer holds the passages, or documents, from its `first` to the next layer's. A question adds up all layers.

## Text

A block of `text` is closed before a passage that would take it over 262,144 bytes. `text-blocks` gives the block of a passage and `passage-bytes`, added up from the block's first passage, the place in it. A text is its passages in order with nothing between, so the same sum gives the start of a passage in a document. The publisher checks that for every text and publishes nothing when one does not fit.

## Files that were not read

A row of `unread` in the catalogue holds up to 262,144 bytes of paths of one project, in the order of their bytes. Its `files` is one zstd frame: varint number of files, then columns, one entry per file: the path as varint bytes shared with the path before, varint rest and the rest; `u8` reason (1 model, 2 photograph, 3 render, 4 duplicate, 5 too_large, 6 error, 7 no_reader, 8 empty), plus 16 when it has a date; varint size in bytes; varint zigzag of the seconds since 1970 when it was changed; and for those with a date varint length and `YYYY-MM-DD` followed by the precision (`day`, `month` or `year`). The file's id is the hash of its path, as in `database.sql`.
