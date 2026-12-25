# ADR-016 Incremental keeper updates

Status: proposed for #26 and #27, 2026-12-16.

## Decision

Use SQLite transactions for a private working copy and an attached fingerprint cache.
The source of truth for resuming extraction is the committed file stamp. For embedding it is
the set of passages still without a vector. Keep full-precision inference on DirectML, sorting
each window by actual token count before batching. Keep the reader's executable beside the
keeper for candidate search. The reader owns its own ONNX environment and a process cannot
initialize a second one.

Store partial reads in an additive relation so older readers can still read layout 1.
The existing reason field is null on a successful read. The keeper needs to distinguish
a partial success from a failure without discarding text. See [SPEC](../SPEC.md#the-database).

Read an `error` once more and then leave it (#66). A fault outside the file, such as a removed
program folder, is over by the next update, while a truly broken file would cost up to its whole
time limit in every update. The second failure is a row without a hash in the local fingerprint
cache, so the published layout does not change. Losing the cache costs one more reading.

## Measurements

On the ADR-011 PC, using copies only, with other workloads on the same PC:

| Check | Result |
|---|---|
| Preview on a subset of the share | 73,423 files in 134 s including first local setup |
| Fixed 2,048 passages, full precision, warm model | Original order in batches of 32 gave 79 passages/s. Sorted batches of 16, 32 and 64 gave 88, 97 and 106/s. Lowest cosine against the stored vectors was 0.9997 in all four runs |
| Adding 300 small files to a copy of the seed | 32.1 s for extraction and word indexing, 77.8 s for 4,937 vectors, 164 s through checked local publication |
| Simulated day on the copy | 283 updated stamps, 12 moves, 5 removals, 1 added broken file. 33.2 s for reading and word indexing (8.5 successful files/s), 113.5 s for 4,749 vectors (42/s including model startup and writes), 197 s through checked local publication. Next preview found zero changes |

The sample was selected from previously readable files below 600,000 bytes. These rates do
not predict OCR or drawing throughput. No full run or publication on the share was attempted.

## Planning range

Allow roughly 3–6 days for the first catch-up, with substantial uncertainty. Using ADR-009's
volume and network assumption gives about 32 hours for source reads, up to about twice that
if fingerprint reads miss the cache. Four drawing workers would take about 18 hours at that
study's rate, overlapping transfers. Allow 16–48 hours for OCR. At the sample's roughly
17 passages per successful file, a scenario of 200,000 reads adds about 15–23 hours for
vectors at the observed end-to-end rates. Overlap, the number of already indexed files,
the size of drawings and the share's actual speed could change this considerably.

## Files with the same content

The archive holds many byte-identical copies, and reading a PDF costs far more than hashing it.
The keeper therefore looks for the content before it reads a file (`core/ingest/src/reuse.rs`).
A hash of all bytes decides. Type and size only pick the files worth hashing, so photographs and
models are still never opened. The keeper's cache records which files were read whole, their hash
and the version of the extractors. Raising that version ends the reuse of older texts. Fingerprints
from before this record count as version 1, because the extractors had not changed since the first
of them, except those of mails, which left no trace of an attachment that could not be read. A page
whose text recognition failed left no trace either. Those older readings stay sources.

## Limits

The handover lacks original sizes, timestamps and file hashes. Its build time is a cutoff,
not evidence against backdated edits. The keeper caches raw fingerprints when extracting
readable files. Without a prior fingerprint it conservatively counts a missing path and a
new path separately. It never scans unchanged file bodies to find moves.
