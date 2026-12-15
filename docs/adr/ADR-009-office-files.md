# ADR-009 The office's files: what the chosen extractors read, and what a first full build costs

Status: accepted, 2026-12-16 (the user, issue #17). The open points are decided: the first full build runs on the keeper's PC with its graphics card and several worker processes; `.eml` files in the archive are read with their attachments, through a mail parser and the same extractors; `.doc` files are read by the `word-extractor` package (MIT) inside `extract/`, with no office program installed.

## Context

- ADR-006 chose `kordoc` (Node) for HWP, HWPX, PDF, DOCX, XLSX and the character recognition of scans, and `ACadSharp` (.NET) for the text of DWG, and asked that both be measured on a sample of the office's own files before the extraction code (PLAN, "Before the first code": Office files, Cost of a full build). Issue #17.
- PRD, Not in scope: the text of drawings and of scanned documents is read; photographs, renders and models are listed as not read.
- The repository is public: this record holds counts, rates and times only. No name, path or text of the archive.

## How it was measured

| Item | Value |
|---|---|
| PC | Intel Core Ultra 7 265K (20 cores), Windows 11, NVMe; RTX 5070 Ti used only for the one GPU comparison. Other programs ran at the same time (the NAS listing, another session), so CPU times are on the slow side |
| Archive | the NAS project shares, read only, about 10 MB/s. A sample was copied to a git-ignored folder and read from there |
| Versions | kordoc 4.25.92 (npm), its built-in OCR (PP-OCRv5 Korean, ONNX runtime); ACadSharp 3.8.67 on .NET 8 |
| Sample | drawn at random, round robin over the project years 2011 to 2026, from the old index (documents) and from a listing of the NAS (DWG, images): 105 HWP and HWPX, 55 PDF with text, 56 DOCX and XLSX, 75 scanned PDF (30 pages at most), 40 JPG and PNG whose folder or file name suggests a document, 112 DWG. Extra: 15 HWP the old system failed on, 8 each of XLS, PPTX and DOC |
| Read | each file once, in one process, one after another; time per file is wall time of the parse call |
| Usable text | at least 50 characters after markup is removed |
| Broken Korean | share of Hangul syllables outside the 2,350 common KS X 1001 syllables; above 10% a file counts as broken (wrongly decoded Korean is full of rare syllables) |
| OCR quality | by eye: four pages (two scanned forms, one screen capture, one scanned letter) put side by side with the recognised text |

## Results

17 of the sampled files (9 DWG, 4 HWP, 3 DOCX, 1 XLSX) are not documents but macOS resource forks: 741-byte files with the right extension inside `.AppleDouble` folders. In the first part of the NAS listing about a fifth of all entries sat in such folders. They are left out of every rate below and must be skipped by the builder by path, before any reader sees them.

| Kind | Files | Read without error | Usable text | Typical problems | Time per file (median / mean) | Per MB or page |
|---|---|---|---|---|---|---|
| HWP | 81 | 81 (100%) | 81 | none seen; 65 have tables (kept as HTML tables); 5 embedded pictures skipped | 0.005 s / 0.09 s | 0.05 s/MB |
| HWP the old system failed on | 15 | 14 | 13 | the 15th is a plain text file named `.hwp` | 0.004 s / 0.01 s | — |
| HWPX | 20 | 20 | 20 | none | 0.009 s / 0.04 s | 0.04 s/MB |
| PDF with text | 55 | 55 | 51 | 8 have pages without a text layer (flagged for OCR), 3 are image only; 1 with many unmapped glyphs; no broken Korean | 0.16 s / 0.90 s | 0.05 s/page |
| DOCX | 25 | 25 | 24 | none | 0.02 s / 0.05 s | — |
| XLSX | 27 | 27 | 27 | none; every sheet comes as a table | 0.01 s / 0.11 s | 0.22 s/MB |
| XLS, PPTX | 8 + 8 | 16 | 16 | none | under 0.1 s | — |
| DOC (Word 97-2003) | 8 | 0 | 0 | not supported by kordoc | — | — |
| Scanned PDF, OCR on CPU | 75 (282 pages) | 75 | 74 | low-confidence warning on 64; handwriting, stamps and signatures come out as noise; table cells partly shifted | 10.5 s / 23.5 s | 6.2 s/page |
| Same, OCR on the GPU (DirectML), 10 files | 10 (33 pages) | 10 | 10 | identical text to the CPU run | — | 3.9 s/page against 12.1 s/page on CPU for the same pages |
| JPG, PNG named like documents | 40 | 40 | 28 | the other 12 are photographs or nearly empty; 3 OCR failures on parts of a picture | 3.9 s / 4.9 s | — |
| DWG | 103 | 103 (100%) | 90 with any text, 84 with Korean | 2 files (2% of those with Korean) have most of their Korean wrongly decoded (old big-font text); 1 file carries `\M+` escape codes that must be decoded; 13 files have no text at all | 0.63 s / 2.3 s (90th percentile 5.5 s, max 35 s) | 0.65 s/MB |

DWG versions read: R14 (AC1014) 6, 2000 (AC1015) 11, 2004 (AC1018) 16, 2007 (AC1021) 39, 2010 (AC1024) 17, 2013 (AC1027) 7, 2018 (AC1032) 7. None failed. Text, multi-line text, block attributes (title blocks: 38 of 103 files have attribute values) and layout names (101 of 103 have more than the model layout) all come out. Korean in the old versions (R14 to 2004) is read through the drawing's code page: 25 of 33 such files have Korean and read correctly but for the two noted above.

OCR quality by eye: printed Korean in scans and screen captures is close to every character right (a few spaces lost, a character under a stamp wrong); handwriting is not read; table layout is approximate. Good enough for search on printed scans; not for quoting handwriting.

## Decision

ADR-006's choice holds: kordoc reads the office's HWP, HWPX, PDF, DOCX, XLSX (and XLS, PPTX) without error and recognises printed Korean in scans well; ACadSharp opens every real DWG from R14 to 2018 with Korean text and title-block attributes.

What the extraction parts must add, found here:

- Skip `.AppleDouble`, `__MACOSX` and `._*` entries by path before reading.
- `extract-dwg/`: decode `\M+` (multi-byte) escapes; detect wrongly decoded Korean by the rare-syllable share and record such a file as read with a reason rather than index noise.
- `.doc` (Word 97-2003, about 275 files) and `.eml` (about 18,700 files) need readers of their own; kordoc does not cover them. `.eml` was not measured.
- OCR runs on pages without a text layer only (kordoc's default), on the GPU where there is one (`KORDOC_ORT_PROVIDERS=dml`), with the low-confidence flag kept per file.
- Photographs are not read (PRD); images are recognised only when they are likely documents. Choosing them by folder or file name alone found documents in 28 of 40; the rule needs its own small test before the builder is written.

## Cost of a first full build

Counts: the old index (130,388 files, deferred and not-read ones included) for documents; a read-only listing of the two NAS project shares for DWG and images. The listing was stopped before it finished, so its numbers are lower bounds: at least 724,000 files besides the macOS resource forks, of them at least 115,000 DWG (398 GB) and 354,000 JPG, PNG and TIFF (838 GB); office documents in it take at least 750 GB, of which PDF 467 GB.

| Part | Count | Measured time | One process, CPU |
|---|---|---|---|
| HWP, HWPX, DOCX, XLSX, XLS, PPTX | about 23,000 (copies of the same file excluded) | about 0.1 s each | under 1 hour |
| PDF text layer, drawings' PDF included | about 63,000 | 0.9 s each | about 16 hours |
| OCR of pages without a text layer | 28,000 pages known to be scans; up to about 85,000 with the PDF the old system could not judge and the scanned pages inside text PDFs | 6.2 s per page on CPU; about a third of that on GPU | 2 to 6 days on CPU; about 16 hours to 2 days on GPU |
| DWG | 115,000 or more | 2.3 s each | 3 days or more |
| Images likely to be documents | about 4,000 by name (of 354,000 images) | 4.9 s each | about 5 hours |
| Reading the files over the NAS | about 1.15 TB of documents and drawings | about 10 MB/s | about 32 hours |

On this PC in one process the first build takes about one to two weeks. Reading all 354,000 images with OCR would add about 20 days and is not done.

What would shorten it, in order of effect:

1. OCR on a graphics card: about three times faster with the same text.
2. Several worker processes: PDF parsing and DWG reading use one core each, so 8 workers cut their 3.5 days to about half a day; the NAS read then sets the pace.
3. A wired, faster path to the NAS, or the build run next to it: at 10 MB/s the read alone is about 32 hours.
4. Skip known copies before reading (same size and hash; the old index marked 25,000 copies) and the macOS resource forks.
5. Later builds read only new and changed files (SPEC, Builder), so the first build is paid once.

With 1 to 4 the first build fits in about two to three days on one PC, most of it OCR and the NAS read.

## Consequences

- PLAN rows "Office files" and "Cost of a full build" pass with this record; the additions above go to SPEC (Builder, reasons for not read) before the extraction code.
- The keeper's PC should have a graphics card, or the first build is run once on one that has.
- Readers for `.doc` and `.eml`, and the rule that picks document images, are open and are decided before the extraction code.
