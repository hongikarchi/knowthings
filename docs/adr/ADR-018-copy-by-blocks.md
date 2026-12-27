# ADR-018 Copy by blocks

Status: accepted, 2026-12-28 (the user), for #62.

The packed parts of [ADR-020](ADR-020-packed-parts-on-the-pc.md) are published as these blocks, without the whole files beside them. See [Taking the database](../SPEC.md#taking-the-database)
for the wire format and compatibility rules.

SQLite changes are scattered ([ADR-004](ADR-004-database.md)). Independent
64 KiB frames let a reader reuse a verified block at any offset, even after
skipping versions. One immutable pack per publication and coalesced range
reads avoid thousands of file opens. The publisher keeps a hash index so it
need not download the full history of manifests on every update.

On the local trial, zstd levels 1, 3 and 6 produced 2,093, 2,049 and 2,005 MB
in 7, 15 and 42 seconds respectively (whole database, single-threaded probe).
Choose 3 for both files. The model shrank by 19%. Vector and bit payloads alone
accounted for 1,488 MB, still 1,117 MB compressed separately at level 3.
Adding 300 documents as in [ADR-016](ADR-016-keeper-updates.md), replaying
existing text, index terms and vectors for 4,937 passages, required 87.3 MB
including the new manifest. No live extraction or inference was timed.

Keep incomplete output on local disk. Recheck it after a restart instead of
trusting a progress marker. The old pointer remains the sole authority for
the final hash. The cost during migration is storing both representations.

A lost connection is retried from one minute, doubling to the hourly refresh:
a short outage or a PC that starts before its network costs a minute, and a PC
away from the office does not keep probing. Failures that another try would
only repeat (a wrong hash, a version the core cannot open, a full disk) are not
retried early.

No time limit proves an old reader has finished, so an update keeps every version and
pack. A pack may be removed only with **all** publishers and readers stopped (no suspended
sessions), and only if no version that stays names it. No program does this yet: a usual
update adds 14 to 48 MB ([ADR-020](ADR-020-packed-parts-on-the-pc.md)). A returning reader
takes the current pointer and reuses the blocks it has.
