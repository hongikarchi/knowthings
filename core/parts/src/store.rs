//! The PC's side: one store of blocks, filled by the background copy and by the questions. What it
//! does not hold yet, and what a PC never keeps, a question reads from the file server.

use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::{self, File};
use std::io;
use std::ops::{Deref, Range};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex, Weak};
use std::thread;
use std::time::{Duration, Instant};

use anyhow::{Context, Result, bail, ensure};
use memmap2::Mmap;
use rayon::prelude::*;

use crate::folder::unpack;
use crate::version::{Block, Hash, Packing, Version, hash};
use crate::{Pointer, Trouble, disk, hex, missing, pack_name, read_pointer, version_name};

/// Bytes of one read on the file server.
const READ: usize = 256 * 1024;
const QUESTION_READS: usize = 16;
const COPY_READS: usize = 8;
/// How long a read that fails is tried again.
const RETRY: Duration = Duration::from_secs(if cfg!(test) { 1 } else { 5 });
/// How long nothing at all may arrive: a lost share can hold a read back for minutes.
const SILENCE: Duration = Duration::from_secs(20);
/// The copy keeps away this long after a question's read, because another round may follow.
const PAUSE: Duration = Duration::from_millis(300);
/// How often the copy records on the disk what has arrived.
const RECORD: Duration = Duration::from_secs(5);
/// Unpacked blocks that stay in memory, in bytes.
const UNPACKED: usize = 64 << 20;
/// Bytes of a row of the index: hash, place, length.
const ROW: usize = 28;

/// A version whose block list has arrived.
pub struct Adopted {
    pub pointer: Pointer,
    pub version: Version,
    complete: AtomicBool,
    /// The whole store as it was when the version was adopted: its places are all in it.
    held: Mmap,
}

impl Adopted {
    /// Everything a PC keeps has arrived.
    pub fn complete(&self) -> bool {
        self.complete.load(Ordering::Acquire)
    }

    fn kept(&self) -> impl Iterator<Item = &Block> {
        let v = &self.version;
        (0..v.head.parts.len()).filter(|&p| v.head.parts[p].kept).flat_map(|p| v.of(p))
    }
}

#[derive(Clone, Copy)]
struct Slot {
    place: u64,
    length: u32,
    held: bool,
}

impl Slot {
    /// Where the next block may begin.
    fn end(&self) -> u64 {
        self.place + room(self.length)
    }
}

/// Bytes that a block takes in the store.
fn room(length: u32) -> u64 {
    (length as u64).next_multiple_of(64)
}

pub struct Store {
    home: PathBuf,
    _lock: File,
    /// The publication folder under the address that answered last.
    folder: Mutex<PathBuf>,
    /// Blocks as they were sent.
    data: File,
    slots: Mutex<HashMap<Hash, Slot>>,
    /// Whether `data` holds blocks that the index on the disk does not name.
    unrecorded: AtomicBool,
    unpacked: Mutex<Unpacked>,
    /// The newest first, then the complete older ones.
    versions: Mutex<Vec<Arc<Adopted>>>,
    /// Also the versions that only a question still holds.
    alive: Mutex<Vec<Weak<Adopted>>>,
    /// Open packs. Windows lets one read at a time through a handle, so each has its own.
    packs: Mutex<HashMap<u32, Vec<File>>>,
    /// Questions that read right now, and when the last one ended.
    asking: Mutex<(usize, Option<Instant>)>,
    following: Mutex<()>,
}

/// Bytes of a version's kept blocks, as they travel.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Progress {
    pub total: u64,
    pub left: u64,
}

impl Store {
    pub fn open(home: &Path) -> Result<Arc<Store>> {
        fs::create_dir_all(home)?;
        let file = |name| File::options().read(true).write(true).create(true).truncate(false).open(home.join(name));
        let (data, lock) = (file("blocks.bin")?, file("blocks.lock")?);
        lock.try_lock().context("the store is in use")?;
        disk::sparse(&data)?;
        let end = data.metadata()?.len();
        let index = fs::read(home.join("blocks.idx")).unwrap_or_default();
        let slots = index
            .as_chunks::<ROW>()
            .0
            .iter()
            .map(|r| {
                let (place, length) = (r[16..24].try_into().unwrap(), r[24..].try_into().unwrap());
                (r[..16].try_into().unwrap(), Slot { place: u64::from_le_bytes(place), length: u32::from_le_bytes(length), held: true })
            })
            .filter(|(_, slot)| slot.end() <= end)
            .collect();
        let store = Store {
            home: home.into(),
            _lock: lock,
            folder: Mutex::default(),
            data,
            slots: Mutex::new(slots),
            unrecorded: false.into(),
            unpacked: Mutex::default(),
            versions: Mutex::default(),
            alive: Mutex::default(),
            packs: Mutex::default(),
            asking: Mutex::default(),
            following: Mutex::default(),
        };
        let known: Vec<Pointer> =
            fs::read(home.join("versions.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        for pointer in known {
            // Without its block list a version is received again. Its blocks are still there.
            if let Ok(bytes) = fs::read(home.join(version_name(&pointer.version)))
                && let Ok(version) = store.version(pointer, &bytes)
            {
                store.versions.lock().unwrap().push(version);
            }
        }
        Ok(Arc::new(store))
    }

    /// The version a new question uses: the newest complete one, or else the newest.
    pub fn current(&self) -> Option<Arc<Adopted>> {
        let versions = self.versions.lock().unwrap();
        versions.iter().find(|v| v.complete()).or(versions.first()).cloned()
    }

    /// The version that was adopted last, complete or not.
    pub fn newest(&self) -> Option<Arc<Adopted>> {
        self.versions.lock().unwrap().first().cloned()
    }

    pub fn named(&self, name: &str) -> Option<Arc<Adopted>> {
        self.versions.lock().unwrap().iter().find(|v| v.pointer.version == name).cloned()
    }

    /// Follows the pointer in the folder and receives what the PC still misses of its version.
    /// Returns when that is complete. After an error, the next call goes on from there. `report` is
    /// called before anything is received, and ends the copy with its own error.
    pub fn follow(self: &Arc<Self>, folder: &Path, mut report: impl FnMut(Progress) -> Result<()>) -> Result<Arc<Adopted>> {
        let _alone = self.following.lock().unwrap();
        *self.folder.lock().unwrap() = folder.into();
        self.packs.lock().unwrap().clear();
        let pointer = read_pointer(folder)?;
        let newest = self.versions.lock().unwrap().first().filter(|v| v.pointer == pointer).cloned();
        let version = match newest {
            Some(version) => version,
            None => self.adopt(folder, pointer)?,
        };
        self.record()?;

        let mut runs = Vec::new();
        let (mut total, mut left, mut space) = (0, 0, 0);
        {
            let slots = self.slots.lock().unwrap();
            let (mut seen, parts) = (HashSet::new(), &version.version.head.parts);
            for p in (0..parts.len()).filter(|&p| parts[p].kept) {
                let mut missing = Vec::new();
                for block in version.version.of(p).iter().filter(|b| seen.insert(b.hash)) {
                    total += block.length as u64;
                    if !slots[&block.hash].held {
                        left += block.length as u64;
                        space += room(block.length);
                        missing.push(*block);
                    }
                }
                runs.extend(join(missing));
            }
        }
        report(Progress { total, left })?;
        if let Some(free) = disk::free(&self.home)
            && free < space
        {
            bail!(Trouble::NoSpace { missing: space - free });
        }
        let mut recorded = Instant::now();
        let received = self.fetch(&version, runs, COPY_READS, true, |block, _, stored| {
            ensure!(stored, Trouble::NoSpace { missing: space });
            left -= block.length as u64;
            space -= room(block.length);
            report(Progress { total, left })?;
            if recorded.elapsed() > RECORD {
                self.record()?;
                recorded = Instant::now();
            }
            Ok(())
        });
        self.record()?;
        received?;
        version.complete.store(true, Ordering::Release);
        self.keep(|versions| {
            versions.retain(|v| v.complete());
            versions.truncate(2);
        })?;
        self.packs.lock().unwrap().clear();
        Ok(version)
    }

    fn adopt(&self, folder: &Path, pointer: Pointer) -> Result<Arc<Adopted>> {
        let name = version_name(&pointer.version);
        let bytes = fs::read(folder.join(&name)).map_err(|e| unread(folder, &e))?;
        ensure!(hex(&bytes) == pointer.sha256, Trouble::Damaged);
        let version = self.version(pointer, &bytes)?;
        fs::write(self.home.join(&name), &bytes)?;
        self.keep(|versions| {
            versions.retain(|v| v.complete() && v.pointer.version != version.pointer.version);
            versions.insert(0, version.clone());
        })?;
        Ok(version)
    }

    /// Gives every block of a version that a PC keeps a place, in the order of the parts, so that a
    /// first copy lies on the disk in one piece.
    fn version(&self, pointer: Pointer, bytes: &[u8]) -> Result<Arc<Adopted>> {
        ensure!(hex(bytes) == pointer.sha256, Trouble::Damaged);
        let version = Version::read(bytes)?;
        let mut slots = self.slots.lock().unwrap();
        let mut used: Vec<(u64, u64)> = slots.values().map(|s| (s.place, s.end())).collect();
        used.sort_unstable();
        let (mut gaps, mut end) = (Vec::new(), 0);
        for (from, to) in used {
            if from > end {
                gaps.push((end, from));
            }
            end = to;
        }
        gaps.push((end, u64::MAX));
        let mut complete = true;
        for p in (0..version.head.parts.len()).filter(|&p| version.head.parts[p].kept) {
            for block in version.of(p) {
                let slot = slots.entry(block.hash).or_insert_with(|| {
                    let gap = gaps.iter_mut().find(|(from, to)| to - from >= room(block.length)).unwrap();
                    let slot = Slot { place: gap.0, length: block.length, held: false };
                    gap.0 = slot.end();
                    slot
                });
                complete &= slot.held;
            }
        }
        let end = slots.values().map(Slot::end).max().unwrap_or(0).max(1);
        self.data.set_len(self.data.metadata()?.len().max(end))?;
        // SAFETY: the file is this program's alone (`_lock`) and never gets shorter while it is open.
        // A place is written before it counts as held, and not again while a version uses it, but to
        // put right a packed block, whose hash is asked for at every use.
        let held = unsafe { Mmap::map(&self.data)? };
        let version = Arc::new(Adopted { pointer, version, complete: complete.into(), held });
        self.alive.lock().unwrap().push(Arc::downgrade(&version));
        Ok(version)
    }

    /// Changes the list of versions, and frees the places that no version uses any more.
    fn keep(&self, change: impl FnOnce(&mut Vec<Arc<Adopted>>)) -> Result<()> {
        let mut versions = self.versions.lock().unwrap();
        change(&mut versions);
        let pointers: Vec<&Pointer> = versions.iter().map(|v| &v.pointer).collect();
        self.replace("versions.json", &serde_json::to_vec(&pointers)?)?;
        for entry in fs::read_dir(&self.home)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.ends_with(".parts") && !pointers.iter().any(|p| version_name(&p.version) == name) {
                fs::remove_file(entry.path())?;
            }
        }

        let mut alive = self.alive.lock().unwrap();
        alive.retain(|v| v.strong_count() > 0);
        let alive: Vec<_> = alive.iter().filter_map(Weak::upgrade).collect();
        let used: HashSet<Hash> = alive.iter().flat_map(|v| v.kept()).map(|b| b.hash).collect();
        let mut slots = self.slots.lock().unwrap();
        if slots.keys().any(|hash| !used.contains(hash)) {
            // Forgotten on the disk before another block can take the place.
            slots.retain(|hash, _| used.contains(hash));
            self.write_index(&slots)?;
        }
        Ok(())
    }

    /// Names on the disk what has arrived.
    fn record(&self) -> Result<()> {
        if self.unrecorded.swap(false, Ordering::AcqRel) {
            let slots = self.slots.lock().unwrap().clone();
            self.write_index(&slots)?;
        }
        Ok(())
    }

    /// The index may only name blocks that are on the disk, also after a power cut.
    fn write_index(&self, slots: &HashMap<Hash, Slot>) -> Result<()> {
        self.data.sync_data()?;
        let mut rows = Vec::with_capacity(slots.len() * ROW);
        for (hash, slot) in slots.iter().filter(|(_, s)| s.held) {
            rows.extend(hash);
            rows.extend(slot.place.to_le_bytes());
            rows.extend(slot.length.to_le_bytes());
        }
        self.replace("blocks.idx", &rows)
    }

    fn replace(&self, name: &str, bytes: &[u8]) -> Result<()> {
        let mut file = tempfile::NamedTempFile::new_in(&self.home)?;
        std::io::Write::write_all(&mut file, bytes)?;
        file.as_file().sync_data()?;
        file.persist(self.home.join(name))?;
        Ok(())
    }

    /// Reads blocks from the file server and stores them. `got` receives each as it was sent, and
    /// whether the store has it.
    fn fetch(
        self: &Arc<Self>,
        version: &Arc<Adopted>,
        runs: Vec<Vec<Block>>,
        reads: usize,
        copy: bool,
        mut got: impl FnMut(&Block, Vec<u8>, bool) -> Result<()>,
    ) -> Result<()> {
        let runs = Arc::new(runs);
        let next = Arc::new(AtomicUsize::new(0));
        let (sender, receiver) = mpsc::channel();
        for _ in 0..reads.min(runs.len()) {
            let (store, runs, next, sender) = (self.clone(), runs.clone(), next.clone(), sender.clone());
            // Its places stay the version's while a read that nobody waits for any more is under way.
            let version = version.clone();
            thread::spawn(move || {
                loop {
                    while copy && store.asked_within(PAUSE) {
                        thread::sleep(PAUSE / 10);
                    }
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    let Some(run) = runs.get(i) else { break };
                    let result = store.receive(run);
                    let failed = result.is_err();
                    if sender.send((i, result)).is_err() || failed {
                        break;
                    }
                }
                drop(version);
            });
        }
        let mut waiting = runs.len();
        while waiting > 0 {
            match receiver.recv_timeout(SILENCE) {
                Ok((i, result)) => {
                    for (block, (bytes, stored)) in runs[i].iter().zip(result?) {
                        got(block, bytes, stored)?;
                    }
                    waiting -= 1;
                }
                Err(RecvTimeoutError::Timeout) if copy && self.asked_within(SILENCE) => {}
                Err(_) => bail!(Trouble::NoServer),
            }
        }
        Ok(())
    }

    /// One read, checked and stored.
    fn receive(&self, run: &[Block]) -> Result<Vec<(Vec<u8>, bool)>> {
        let (first, last) = (&run[0], &run[run.len() - 1]);
        let mut bytes = vec![0; (last.offset - first.offset) as usize + last.length as usize];
        let started = Instant::now();
        let folder = self.folder.lock().unwrap().clone();
        let mut damaged = false;
        loop {
            let pooled = self.packs.lock().unwrap().get_mut(&first.pack).and_then(Vec::pop);
            let read = pooled
                .map_or_else(|| File::open(folder.join(pack_name(first.pack))), Ok)
                .and_then(|file| disk::read(&file, &mut bytes, first.offset).map(|()| file));
            match read {
                Ok(file) => {
                    let block = |b: &Block| &bytes[(b.offset - first.offset) as usize..][..b.length as usize];
                    if run.iter().all(|b| hash(block(b)) == b.hash) {
                        self.packs.lock().unwrap().entry(first.pack).or_default().push(file);
                        return Ok(run.iter().map(|b| (block(b).to_vec(), self.put(&b.hash, block(b)))).collect());
                    }
                    ensure!(!damaged, Trouble::Damaged);
                    damaged = true;
                }
                Err(_) if started.elapsed() < RETRY => thread::sleep(RETRY / 20),
                Err(e) => bail!(unread(&folder, &e)),
            }
        }
    }

    /// Gives up blocks whose bytes on this PC went bad. Whoever reads them next receives them again.
    fn give_up(&self, bad: &[Hash]) {
        let mut slots = self.slots.lock().unwrap();
        for hash in bad {
            if let Some(slot) = slots.get_mut(hash) {
                slot.held = false;
            }
        }
        self.unrecorded.store(true, Ordering::Release);
    }

    /// Whether the store holds the block now: not when it has no place for it or the disk no room.
    fn put(&self, hash: &Hash, bytes: &[u8]) -> bool {
        let slot = self.slots.lock().unwrap().get(hash).copied();
        match slot {
            Some(slot) if slot.held => true,
            Some(slot) if disk::write(&self.data, bytes, slot.place).is_ok() => {
                self.slots.lock().unwrap().get_mut(hash).unwrap().held = true;
                self.unrecorded.store(true, Ordering::Release);
                true
            }
            _ => false,
        }
    }

    fn asked_within(&self, time: Duration) -> bool {
        let (reading, last) = *self.asking.lock().unwrap();
        reading > 0 || last.is_some_and(|t| t.elapsed() < time)
    }
}

/// Why a file that the version names could not be read: it is missing or too short, or the file
/// server is out of reach.
fn unread(folder: &Path, error: &io::Error) -> Trouble {
    if missing(folder, error) || error.kind() == io::ErrorKind::UnexpectedEof { Trouble::Damaged } else { Trouble::NoServer }
}

/// Joins blocks that lie side by side in a pack into one read.
fn join(mut blocks: Vec<Block>) -> Vec<Vec<Block>> {
    blocks.sort_by_key(|b| (b.pack, b.offset));
    let mut runs: Vec<Vec<Block>> = Vec::new();
    for block in blocks {
        match runs.last_mut() {
            Some(run)
                if run[0].pack == block.pack
                    && run[run.len() - 1].offset + run[run.len() - 1].length as u64 == block.offset
                    && (block.offset - run[0].offset) as usize + block.length as usize <= READ =>
            {
                run.push(block)
            }
            _ => runs.push(vec![block]),
        }
    }
    runs
}

/// The blocks unpacked last.
#[derive(Default)]
struct Unpacked {
    blocks: HashMap<Hash, Arc<Vec<u8>>>,
    order: VecDeque<Hash>,
    bytes: usize,
}

impl Unpacked {
    fn add(&mut self, hash: Hash, block: Arc<Vec<u8>>) {
        self.bytes += block.len();
        if self.blocks.insert(hash, block).is_none() {
            self.order.push_back(hash);
        }
        while self.bytes > UNPACKED {
            let Some(oldest) = self.order.pop_front().and_then(|h| self.blocks.remove(&h)) else { break };
            self.bytes -= oldest.len();
        }
    }
}

/// A block, unpacked.
#[derive(Clone)]
pub enum Data<'a> {
    /// Where it lies in the store.
    Held(&'a [u8]),
    Own(Arc<Vec<u8>>),
}

impl Deref for Data<'_> {
    type Target = [u8];

    fn deref(&self) -> &[u8] {
        match self {
            Data::Held(bytes) => bytes,
            Data::Own(bytes) => bytes,
        }
    }
}

/// One version as the questions see it.
#[derive(Clone)]
pub struct View {
    store: Arc<Store>,
    pub adopted: Arc<Adopted>,
}

impl View {
    pub fn new(store: Arc<Store>, adopted: Arc<Adopted>) -> View {
        View { store, adopted }
    }

    pub fn version(&self) -> &Version {
        &self.adopted.version
    }

    /// Whether this PC holds a whole part.
    pub fn holds(&self, part: usize) -> bool {
        self.adopted.complete() && self.version().head.parts[part].kept || {
            let slots = self.store.slots.lock().unwrap();
            self.version().of(part).iter().all(|b| slots.get(&b.hash).is_some_and(|s| s.held))
        }
    }

    /// Blocks of parts, unpacked: (part, block). What is missing on this PC comes from the file
    /// server, all at once. So a question asks in one call for everything it knows it will read.
    pub fn get(&self, wanted: &[(usize, usize)]) -> Result<Vec<Data<'_>>> {
        let (version, store) = (self.version(), &self.store);
        let block = |&(p, b): &(usize, usize)| Ok((version.head.parts[p].packing, version.of(p).get(b).context("outside a part")?));
        let blocks: Vec<(Packing, &Block)> = wanted.iter().map(block).collect::<Result<_>>()?;
        let (mut found, mut sent, mut missing) = (HashMap::new(), HashMap::new(), HashMap::new());
        {
            let (unpacked, slots) = (store.unpacked.lock().unwrap(), store.slots.lock().unwrap());
            for (packing, b) in &blocks {
                if let Some(bytes) = unpacked.blocks.get(&b.hash) {
                    found.insert(b.hash, Data::Own(bytes.clone()));
                } else if let Some(slot) = slots.get(&b.hash).filter(|s| s.held) {
                    let held = Data::Held(&self.adopted.held[slot.place as usize..][..b.length as usize]);
                    if *packing == Packing::Zstd { &mut sent } else { &mut found }.insert(b.hash, held);
                } else {
                    missing.insert(b.hash, (*packing, **b));
                }
            }
        }
        // A packed block is as it was sent, so its hash shows whether its bytes went bad on this PC.
        let bad: Vec<Hash> = sent.par_iter().filter(|(own, bytes)| hash(bytes) != **own).map(|(own, _)| *own).collect();
        if !bad.is_empty() {
            store.give_up(&bad);
            for (packing, b) in blocks.iter().filter(|(_, b)| bad.contains(&b.hash)) {
                sent.remove(&b.hash);
                missing.insert(b.hash, (*packing, **b));
            }
        }
        if !missing.is_empty() {
            store.asking.lock().unwrap().0 += 1;
            let runs = join(missing.values().map(|m| m.1).collect());
            let result = store.fetch(&self.adopted, runs, QUESTION_READS, false, |block, bytes, _| {
                let bytes = Arc::new(bytes);
                if missing[&block.hash].0 == Packing::Zstd {
                    sent.insert(block.hash, Data::Own(bytes));
                } else {
                    store.unpacked.lock().unwrap().add(block.hash, bytes.clone());
                    found.insert(block.hash, Data::Own(bytes));
                }
                Ok(())
            });
            let mut asking = store.asking.lock().unwrap();
            *asking = (asking.0 - 1, Some(Instant::now()));
            result?;
        }
        let unpacked = sent.into_par_iter().map(|(hash, bytes)| Ok((hash, Arc::new(unpack(&bytes)?))));
        for (hash, bytes) in unpacked.collect::<Result<Vec<_>>>()? {
            store.unpacked.lock().unwrap().add(hash, bytes.clone());
            found.insert(hash, Data::Own(bytes));
        }
        Ok(blocks.iter().map(|(_, b)| found[&b.hash].clone()).collect())
    }

    /// Bytes of parts whose blocks have a fixed size before packing: (part, bytes), all at once.
    pub fn ranges(&self, wanted: &[(usize, Range<u64>)]) -> Result<Vec<Vec<u8>>> {
        let size = |part: usize| self.version().head.parts[part].block as u64;
        let blocks = |(part, bytes): &(usize, Range<u64>)| {
            let first = bytes.start / size(*part);
            first..bytes.end.div_ceil(size(*part)).max(first)
        };
        let all: Vec<_> = wanted.iter().flat_map(|w| blocks(w).map(|b| (w.0, b as usize))).collect();
        let mut data = self.get(&all)?.into_iter();
        let cut = |w: &(usize, Range<u64>)| {
            let (size, mut out) = (size(w.0), Vec::with_capacity((w.1.end - w.1.start) as usize));
            for (b, block) in blocks(w).zip(&mut data) {
                let (from, to) = (w.1.start.saturating_sub(b * size), (w.1.end - b * size).min(size));
                out.extend(block.get(from as usize..to as usize).context("outside a part")?);
            }
            Ok(out)
        };
        wanted.iter().map(cut).collect()
    }

    /// All blocks of a part.
    pub fn whole(&self, part: usize) -> Result<Vec<Data<'_>>> {
        self.get(&(0..self.version().of(part).len()).map(|b| (part, b)).collect::<Vec<_>>())
    }

    pub fn bytes(&self, part: usize, bytes: Range<u64>) -> Result<Vec<u8>> {
        Ok(self.ranges(&[(part, bytes)])?.remove(0))
    }
}

#[cfg(test)]
mod tests {
    use sha2::{Digest, Sha256};

    use super::*;
    use crate::folder::{Folder, Writer};
    use crate::version::Part;
    use crate::version::tests::{head, part};
    use crate::{ModelFile, POINTER};

    const SIZE: usize = 65536;

    struct Setup {
        dir: tempfile::TempDir,
    }

    impl Setup {
        fn new() -> Result<Setup> {
            let dir = tempfile::tempdir()?;
            fs::create_dir(dir.path().join("published"))?;
            Ok(Setup { dir })
        }

        fn folder(&self) -> PathBuf {
            self.dir.path().join("published")
        }

        fn store(&self) -> Result<Arc<Store>> {
            Store::open(&self.dir.path().join("pc"))
        }

        /// What a call to `follow` says when it fails.
        fn refused(&self, store: &Arc<Store>) -> Trouble {
            trouble(store.follow(&self.folder(), |_| Ok(())).err().unwrap())
        }

        /// Publishes the parts `first` (packed), `text` and, for the file server only, `groups`.
        fn publish(&self, parts: [&[u8]; 3]) -> Result<String> {
            let folder = Folder::new(&self.folder());
            let (before, gate) = (folder.newest().unwrap_or(None), Mutex::new(false));
            let mut writer = Writer::new(&folder, before.as_ref(), &gate)?;
            let (mut all, mut blocks) = (Vec::new(), Vec::new());
            for (name, bytes) in ["first", "text", "groups"].into_iter().zip(parts) {
                let (cut, zstd) = (bytes.chunks(SIZE).collect::<Vec<_>>(), name == "first");
                blocks.extend(writer.put(zstd.then_some(3), &cut)?);
                let packing = if zstd { Packing::Zstd } else { Packing::Raw };
                let (block, size, kept) = (SIZE as u32, bytes.len() as u64, name != "groups");
                all.push(Part { packing, block, kept, bytes: size, ..part(name, cut.len() as u32) });
            }
            let model = ModelFile { name: "model-1.onnx".into(), size: 5, sha256: hex(b"model") };
            writer.publish(&Version::new(head(all), blocks)?, &model)
        }

        fn pack(&self) -> PathBuf {
            let packs = fs::read_dir(self.folder()).unwrap().map(|e| e.unwrap().path());
            packs.filter(|p| p.extension().unwrap() == "pack").max_by_key(|p| p.metadata().unwrap().modified().unwrap()).unwrap()
        }
    }

    /// Bytes that differ from block to block and do not pack well.
    fn noise(seed: u8, size: usize) -> Vec<u8> {
        (0u32..).flat_map(|i| Sha256::digest([&[seed][..], &i.to_le_bytes()].concat())).take(size).collect()
    }

    fn trouble(error: anyhow::Error) -> Trouble {
        error.downcast().unwrap()
    }

    fn view(store: &Arc<Store>, version: Option<Arc<Adopted>>) -> View {
        View::new(store.clone(), version.unwrap())
    }

    fn whole(view: &View, name: &str) -> Result<Vec<u8>> {
        let part = view.version().part(name)?;
        view.bytes(part, 0..view.version().head.parts[part].bytes)
    }

    #[test]
    fn a_question_and_the_copy_fill_one_store() -> Result<()> {
        let setup = Setup::new()?;
        let first = [noise(1, SIZE), noise(2, 100)].concat();
        // The same block twice.
        let text = [noise(3, SIZE), noise(4, 9 * SIZE), noise(3, SIZE), noise(5, 7)].concat();
        let groups = noise(6, 3 * SIZE);
        let name = setup.publish([&first, &text, &groups])?;
        let store = setup.store()?;
        assert!(store.current().is_none());

        // The pack is gone, and then the whole share.
        let (pack, away) = (setup.pack(), setup.dir.path().join("away"));
        fs::rename(&pack, &away)?;
        assert_eq!(setup.refused(&store), Trouble::Damaged);
        let asked = view(&store, store.current());
        assert_eq!(trouble(asked.get(&[(0, 0)]).err().unwrap()), Trouble::Damaged);
        let gone = setup.dir.path().join("gone");
        fs::rename(setup.folder(), &gone)?;
        assert_eq!(trouble(asked.get(&[(0, 0)]).err().unwrap()), Trouble::NoServer);
        assert_eq!(setup.refused(&store), Trouble::NoServer);
        fs::rename(&gone, setup.folder())?;
        // A folder without a pointer is another matter.
        let pointer = setup.folder().join(POINTER);
        fs::rename(&pointer, &gone)?;
        assert_eq!(setup.refused(&store), Trouble::Unpublished);
        fs::rename(&gone, &pointer)?;
        fs::rename(&away, &pack)?;

        // A question reads what it needs, across blocks, before the copy has brought anything.
        let (at, to) = (SIZE as u64 - 5, 2 * SIZE as u64 + 5);
        assert_eq!(asked.bytes(1, at..to)?, &text[at as usize..to as usize]);
        assert!(asked.bytes(1, 5..5)?.is_empty() && asked.bytes(1, text.len() as u64..text.len() as u64 + 1).is_err());
        assert_eq!(whole(&asked, "groups")?, groups);
        assert!(!asked.adopted.complete() && !asked.holds(1));

        // The copy brings the rest. What the question read is not received again.
        let mut progress = Vec::new();
        let version = store.follow(&setup.folder(), |p| {
            progress.push(p);
            Ok(())
        })?;
        assert!(version.complete() && asked.holds(0) && asked.holds(1) && !asked.holds(2));
        let (start, end) = (progress[0], progress[progress.len() - 1]);
        assert!(start.left < start.total - 2 * SIZE as u64 && end.left == 0);
        assert_eq!((whole(&asked, "first")?, whole(&asked, "text")?), (first, text.clone()));
        drop((asked, version, store));

        // After a restart everything is there without the share, but not what a PC does not keep.
        fs::rename(setup.folder(), setup.dir.path().join("gone"))?;
        let store = setup.store()?;
        assert!(setup.store().is_err());
        let asked = view(&store, store.current());
        assert!(asked.adopted.complete() && asked.adopted.pointer.version == name);
        assert_eq!(whole(&asked, "text")?, text);
        assert!(matches!(asked.get(&[(1, 0)])?[0], Data::Held(_)));
        assert_eq!(trouble(whole(&asked, "groups").err().unwrap()), Trouble::NoServer);
        assert_eq!(setup.refused(&store), Trouble::NoServer);
        Ok(())
    }

    #[test]
    fn a_new_version_brings_only_its_changes_and_leaves_running_questions_alone() -> Result<()> {
        let setup = Setup::new()?;
        let first = noise(1, 100);
        let text = |change: u8| [noise(2, 6 * SIZE), noise(change, SIZE), noise(3, 6 * SIZE)].concat();
        let old = setup.publish([&first, &text(10), &[]])?;
        let store = setup.store()?;
        store.follow(&setup.folder(), |_| Ok(()))?;
        let question = view(&store, store.current());

        let second = setup.publish([&first, &text(11), &[]])?;
        let mut progress = Vec::new();
        store.follow(&setup.folder(), |p| {
            // Until it is complete, a new question still gets the version before.
            assert_eq!(store.current().unwrap().pointer.version, old);
            progress.push(p);
            Ok(())
        })?;
        assert_eq!(progress[0].left, SIZE as u64);
        assert_eq!(store.current().unwrap().pointer.version, second);
        assert_eq!(whole(&question, "text")?, text(10));
        assert_eq!(whole(&view(&store, store.named(&old)), "text")?, text(10));

        // One older version stays. The places of the one before it are used again.
        for change in 12..20 {
            setup.publish([&first, &text(change), &[]])?;
            store.follow(&setup.folder(), |_| Ok(()))?;
        }
        assert!(store.named(&old).is_none() && store.named(&second).is_none());
        assert_eq!(whole(&question, "text")?, text(10));
        assert!(store.data.metadata()?.len() <= 18 * SIZE as u64);
        assert_eq!(whole(&view(&store, store.current()), "text")?, text(19));
        drop((question, store));
        let store = setup.store()?;
        let versions = store.versions.lock().unwrap().clone();
        assert_eq!(versions.len(), 2);
        for (version, change) in versions.into_iter().zip([19, 18]) {
            assert_eq!(whole(&view(&store, Some(version)), "text")?, text(change));
        }
        Ok(())
    }

    #[test]
    fn a_copy_that_was_cut_off_goes_on_after_the_next_start() -> Result<()> {
        let setup = Setup::new()?;
        let (first, long) = (noise(1, 100), (COPY_READS + 8) * READ);
        // Quits after the first blocks. Reads under way hold the store for a moment longer.
        let quit = |store: Arc<Store>| -> Result<Arc<Store>> {
            let mut calls = 0;
            let stopped = store.follow(&setup.folder(), |_| {
                calls += 1;
                ensure!(calls < 4, "stopped");
                Ok(())
            });
            assert_eq!(stopped.err().unwrap().to_string(), "stopped");
            drop(store);
            let started = Instant::now();
            loop {
                match setup.store() {
                    Err(_) if started.elapsed() < SILENCE => thread::sleep(PAUSE / 10),
                    opened => return opened,
                }
            }
        };
        let finish = |store: &Arc<Store>| -> Result<Progress> {
            let mut start = None;
            store.follow(&setup.folder(), |p| {
                start.get_or_insert(p);
                Ok(())
            })?;
            Ok(start.unwrap())
        };

        // The first version.
        let old = setup.publish([&first, &noise(2, long), &[]])?;
        let store = quit(setup.store()?)?;
        assert!(!store.current().unwrap().complete());
        let start = finish(&store)?;
        assert!(0 < start.left && start.left < start.total);
        assert_eq!(whole(&view(&store, store.current()), "text")?, noise(2, long));

        // The next one: the version in use stays, whole and without the file server.
        let new = setup.publish([&first, &noise(3, long), &[]])?;
        let store = quit(store)?;
        assert_eq!(store.current().unwrap().pointer.version, old);
        let gone = setup.dir.path().join("gone");
        fs::rename(setup.folder(), &gone)?;
        assert_eq!(whole(&view(&store, store.current()), "text")?, noise(2, long));
        fs::rename(&gone, setup.folder())?;
        let start = finish(&store)?;
        assert!(0 < start.left && start.left < long as u64);
        assert_eq!(store.current().unwrap().pointer.version, new);
        assert_eq!(whole(&view(&store, store.current()), "text")?, noise(3, long));
        Ok(())
    }

    #[test]
    fn the_index_names_no_block_that_was_given_up() -> Result<()> {
        let setup = Setup::new()?;
        setup.publish([&noise(1, 100), &noise(2, 3 * SIZE), &[]])?;
        let store = setup.store()?;
        let (pack, away) = (setup.pack(), setup.dir.path().join("away"));
        fs::rename(&pack, &away)?;
        assert_eq!(setup.refused(&store), Trouble::Damaged);
        fs::rename(&away, &pack)?;
        // Only a question has read this version when the next one takes its place.
        whole(&view(&store, store.current()), "text")?;
        setup.publish([&noise(1, 100), &noise(3, 2 * SIZE), &[]])?;
        store.follow(&setup.folder(), |_| Ok(()))?;

        let index = fs::read(store.home.join("blocks.idx"))?;
        let named: HashSet<Hash> = index.as_chunks::<ROW>().0.iter().map(|r| r[..16].try_into().unwrap()).collect();
        assert_eq!(named, store.current().unwrap().kept().map(|b| b.hash).collect());
        Ok(())
    }

    #[test]
    fn a_block_that_went_bad_on_the_pc_is_received_again() -> Result<()> {
        let setup = Setup::new()?;
        let first = [noise(1, SIZE), noise(2, 100)].concat();
        setup.publish([&first, &noise(3, SIZE), &[]])?;
        let store = setup.store()?;
        let version = store.follow(&setup.folder(), |_| Ok(()))?;
        drop(store);
        let spoil = |store: &Store| disk::write(&store.data, &[0; 9], store.slots.lock().unwrap()[&version.version.of(0)[1].hash].place + 50);
        let gone = setup.dir.path().join("gone");

        // Without the file server the question fails, and the next copy brings the block.
        let store = setup.store()?;
        spoil(&store)?;
        fs::rename(setup.folder(), &gone)?;
        assert_eq!(trouble(whole(&view(&store, store.current()), "first").err().unwrap()), Trouble::NoServer);
        fs::rename(&gone, setup.folder())?;
        let mut progress = Vec::new();
        store.follow(&setup.folder(), |p| {
            progress.push(p);
            Ok(())
        })?;
        assert_eq!(progress[0].left, version.version.of(0)[1].length as u64);
        assert_eq!(whole(&view(&store, store.current()), "first")?, first);
        drop(store);

        // With it, the question itself repairs the store.
        let store = setup.store()?;
        store.follow(&setup.folder(), |_| Ok(()))?;
        spoil(&store)?;
        assert_eq!(whole(&view(&store, store.current()), "first")?, first);
        store.record()?;
        drop(store);
        fs::rename(setup.folder(), &gone)?;
        let store = setup.store()?;
        assert!(store.current().unwrap().complete());
        assert_eq!(whole(&view(&store, store.current()), "first")?, first);
        Ok(())
    }

    #[test]
    fn damage_changes_nothing() -> Result<()> {
        let setup = Setup::new()?;
        setup.publish([&noise(1, 100), &noise(2, 3 * SIZE), &[]])?;
        let pack = setup.pack();
        let good = fs::read(&pack)?;
        let mut bad = good.clone();
        let middle = bad.len() / 2;
        bad[middle] ^= 1;
        fs::write(&pack, bad)?;
        let store = setup.store()?;
        assert_eq!(setup.refused(&store), Trouble::Damaged);
        assert!(!store.current().unwrap().complete());
        fs::write(&pack, good)?;
        store.follow(&setup.folder(), |_| Ok(()))?;
        assert_eq!(whole(&view(&store, store.current()), "text")?, noise(2, 3 * SIZE));

        fs::write(setup.folder().join(version_name(&store.current().unwrap().pointer.version)), b"bad")?;
        assert_eq!(setup.refused(&Store::open(&setup.dir.path().join("other"))?), Trouble::Damaged);
        Ok(())
    }
}
