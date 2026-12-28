//! Publishes made-up offices and reads back what stands in the folder.

#[allow(dead_code)]
mod office;

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;
use std::sync::Mutex;

use anyhow::{Context, Result};
use office::{Paper, chance, database, pairs, papers};
use parts::bytes::u16s;
use parts::catalogue::{REASONS, read_unread};
use parts::codes::HALF;
use parts::first::First;
use parts::folder::Folder;
use parts::make::{Report, Settings, publish, read_first};
use parts::pages::Catalogue;
use parts::store::{Store, View};
use parts::version::Version;
use parts::words::{Index, read_list};
use parts::{ModelFile, POINTER, Trouble};
use rusqlite::Connection;

fn make(papers: &[Paper], turn: i64, folder: &Path, anew: bool) -> Result<Report> {
    let file = folder.with_extension("working.sqlite");
    database(&file, papers, turn)?;
    make_of(&file, folder, anew)
}

fn make_of(database: &Path, folder: &Path, anew: bool) -> Result<Report> {
    let model = ModelFile { name: "model.onnx".into(), size: 1, sha256: "0".repeat(64) };
    publish(database, folder, &model, &Settings { groups: 8, loose: 700, anew }, &Mutex::new(false))
}

/// All that a version holds, by names that every way of making it gives alike.
struct All {
    version: Version,
    first: First,
    /// By id of the document: its text, project, year, the id of its leader, words of its name.
    documents: BTreeMap<i64, (String, String, u32, i64, u32)>,
    numbers: BTreeMap<i64, u32>,
    /// By word and column: the texts of the passages with their counts, the same for documents by id.
    words: BTreeMap<(String, u8), BTreeSet<(String, u32)>>,
    names: BTreeMap<(String, u8), BTreeSet<(i64, u32)>>,
    /// The vector parts of each live passage by its text.
    codes: BTreeMap<String, Vec<u8>>,
    /// The texts of the live passages in the groups, how often each.
    grouped: BTreeMap<String, u32>,
    catalogue: Vec<String>,
    unread: Vec<String>,
}

/// Gets a word, its column, a passage or document, and how often it stands there.
type Take<'a> = Box<dyn FnMut(&str, u8, u32, u32) + 'a>;

impl All {
    fn read(folder: &Path, papers: &[Paper]) -> Result<All> {
        let folder = Folder::new(folder);
        let version = folder.newest()?.context("nothing is published")?;
        let first = read_first(&folder, &version)?;
        let part = |name: &str| folder.part(&version, version.part(name)?);
        let bytes: Vec<u16> = u16s(&part("passage-bytes")?).collect();
        let mut text = Vec::new();
        for (b, start) in first.text_blocks.iter().enumerate() {
            let block = folder.block(&version, version.part("text")?, b)?;
            assert!(block.len() <= 262_144);
            let (mut at, end) = (0, first.text_blocks.get(b + 1).map_or(bytes.len(), |e| *e as usize));
            for length in &bytes[*start as usize..end] {
                text.push(String::from_utf8(block[at..at + *length as usize].to_vec())?);
                at += *length as usize;
            }
        }

        let file = tempfile::NamedTempFile::new()?;
        fs::write(file.path(), part("catalogue")?)?;
        let db = Connection::open(file.path())?;
        let d = &first.documents;
        let projects: BTreeMap<u32, String> = rows(&db, "SELECT project, name FROM project")?;
        let ids: BTreeMap<u32, i64> = rows(&db, "SELECT document, coalesce(part_id, file_id) FROM document JOIN file USING (file)")?;
        assert!((0..d.live.len()).all(|n| d.live[n] == ids.contains_key(&(n as u32))));
        let mut documents = BTreeMap::new();
        for (&n, &id) in &ids {
            let n = n as usize;
            let whole = first.texts.row(d.text[n] as usize).iter().map(|p| text[*p as usize].as_str()).collect();
            assert_eq!(d.order[n] as i64, id >> 37);
            let project = projects.get(&d.project[n]).cloned().unwrap_or_default();
            documents.insert(id, (whole, project, d.year[n], ids[&d.copy[n]], first.names_words[n]));
        }

        let live: BTreeSet<u32> = ids.keys().flat_map(|n| first.texts.row(d.text[*n as usize] as usize).iter().copied()).collect();
        let mut vocabulary: BTreeSet<String> = BTreeSet::new();
        for paper in papers {
            let whole = paper.text();
            vocabulary.extend(format!("{whole} {} {}", pairs(&whole), paper.path.replace('/', " ")).split_whitespace().map(String::from));
            paper.passages.iter().for_each(|p| vocabulary.extend(pairs(p).split(' ').map(String::from)));
        }
        let lists = |kind: &str, columns: u8, mut take: Take| -> Result<()> {
            for (k, from) in version.layers(kind) {
                let (dictionary, lists) = (format!("{kind}dictionary-{k}"), part(&format!("{kind}lists-{k}"))?);
                let (index, blocks) = (Index::read(first.dictionary(&dictionary)?)?, version.part(&dictionary)?);
                for word in &vocabulary {
                    for column in 0..columns {
                        let Some(block) = index.block(word.as_bytes(), column) else { continue };
                        let bytes = folder.block(&version, blocks, block)?;
                        let Some(found) = index.look_up(block, &bytes, word.as_bytes(), column)? else { continue };
                        let mut count = 0;
                        read_list(&lists[found.list.start as usize..found.list.end as usize], from, |n, c| {
                            take(word, column, n, c);
                            count += 1;
                        })?;
                        assert_eq!(count, found.passages);
                    }
                }
            }
            Ok(())
        };
        let (mut words, mut names) = (BTreeMap::<_, BTreeSet<_>>::new(), BTreeMap::<_, BTreeSet<_>>::new());
        lists("", 2, Box::new(|w, c, p, n| {
            if live.contains(&p) {
                assert!(words.entry((w.to_string(), c)).or_default().insert((text[p as usize].clone(), n)));
            }
        }))?;
        lists("names-", 3, Box::new(|w, c, d, n| {
            if let Some(id) = ids.get(&d) {
                assert!(names.entry((w.to_string(), c)).or_default().insert((*id, n)));
            }
        }))?;

        let (high, scale, low) = (part("high")?, part("scale")?, part("low")?);
        let code = |high: &[u8], low: &[u8], scale: &[u8], i: usize| [&high[i * HALF..][..HALF], &low[i * HALF..][..HALF], &scale[i * 4..][..4]].concat();
        let codes = live.iter().map(|&p| (text[p as usize].clone(), code(&high, &low, &scale, p as usize))).collect();
        let mut grouped = BTreeMap::new();
        let groups = version.part("groups")?;
        for g in 0..version.of(groups).len() {
            let block = folder.block(&version, groups, g)?;
            let n = u32::from_le_bytes(block[..4].try_into()?) as usize;
            let (numbers, rest) = block[4..].split_at(4 * n);
            let (own_high, rest) = rest.split_at(HALF * n);
            let (own_low, own_scale) = rest.split_at(HALF * n);
            for (i, p) in parts::bytes::u32s(numbers).enumerate() {
                assert_eq!(code(own_high, own_low, own_scale, i), code(&high, &low, &scale, p as usize));
                if live.contains(&p) {
                    *grouped.entry(text[p as usize].clone()).or_default() += 1;
                }
            }
        }

        let mut catalogue: Vec<String> = Vec::new();
        for sql in [
            "SELECT 1, folder_name || name || start_month || coalesce(use, '-') FROM project",
            "SELECT 2, p.name || alias_written || source FROM project_alias JOIN project p USING (project)",
            "SELECT 3, p.name || field || card_id || text FROM card JOIN project p USING (project)",
            "SELECT 4, p.name || o.path || f.name || file_id || size_bytes || modified_at || coalesce(date || date_precision, '-')
             FROM file f JOIN folder o USING (folder) JOIN project p USING (project)",
            "SELECT 5, f.file_id || coalesce(d.part || d.part_id, '') || kind || pages ||
               (d.version_group IS NULL) || (SELECT count(*) FROM document v WHERE v.version_group = d.version_group)
             FROM document d JOIN file f USING (file)",
            "SELECT 6, p.name || reason || files FROM unread_count JOIN project p USING (project)",
            "SELECT 7, path FROM folder",
        ] {
            let mut statement = db.prepare(sql)?;
            catalogue.extend(statement.query_map([], |r| Ok(format!("{} {}", r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?.collect::<rusqlite::Result<Vec<_>>>()?);
        }
        catalogue.sort();
        let mut unread = Vec::new();
        for (path, files) in rows::<String, Vec<u8>>(&db, "SELECT first_path, files FROM unread")? {
            let files = read_unread(&files)?;
            assert_eq!(files[0].path, path);
            unread.extend(files.iter().map(|f| format!("{} {} {} {} {:?}", f.path, REASONS[f.reason as usize - 1], f.size, f.changed, f.date)));
        }
        let numbers = ids.iter().map(|(n, id)| (*id, *n)).collect();
        Ok(All { version, first, documents, numbers, words, names, codes, grouped, catalogue, unread })
    }

    /// The same content, whatever the numbers and layers. The codes are the same when the mean is.
    fn is(&self, other: &All) {
        assert_eq!(self.documents, other.documents);
        assert_eq!(self.words, other.words);
        assert_eq!(self.names, other.names);
        assert_eq!((&self.catalogue, &self.unread), (&other.catalogue, &other.unread));
        assert_eq!(self.grouped, other.grouped);
        assert!(self.first.mean != other.first.mean || self.codes == other.codes);
    }
}

fn rows<K: Ord + rusqlite::types::FromSql, V: rusqlite::types::FromSql>(db: &Connection, sql: &str) -> Result<BTreeMap<K, V>> {
    Ok(db.prepare(sql)?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?)
}

#[test]
fn a_first_publication_holds_the_whole_office() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let folder = dir.path().join("published");
    let papers = papers(300, 1);
    let report = make(&papers, 5, &folder, false)?;
    assert_eq!((report.anew.as_deref(), report.version.as_str(), report.dead_passages), (Some("nothing is published"), "4", 0));
    let all = All::read(&folder, &papers)?;
    assert_eq!(all.documents.len(), papers.len());
    for paper in &papers {
        let (text, project, year, _, words) = &all.documents[&paper.id()];
        assert_eq!((text, project), (&paper.text(), &format!("The {}", paper.path.split('/').nth(1).unwrap())));
        assert_eq!(*year, paper.date.as_ref().map_or(0, |d| d[..4].parse().unwrap()));
        assert!(*words > 4);
    }
    let passages: BTreeSet<&String> = papers.iter().flat_map(|p| &p.passages).collect();
    assert_eq!((all.version.head.passages as usize, report.new_passages), (passages.len(), passages.len()));
    for passage in &passages {
        let counts = |text: &str| text.split_whitespace().fold(BTreeMap::new(), |mut m: BTreeMap<String, u32>, w| {
            *m.entry(w.into()).or_default() += 1;
            m
        });
        let (own, own_pairs) = (counts(passage), counts(&pairs(passage)));
        for (column, counts) in [(0, own), (1, own_pairs)] {
            counts.into_iter().for_each(|(word, n)| assert!(all.words[&(word, column)].contains(&(passage.to_string(), n))));
        }
        assert_eq!(all.grouped[*passage], 1);
    }
    // One group for each of the centres, and one for what is added.
    assert_eq!(all.version.of(all.version.part("groups")?).len(), 9);
    assert!(all.unread.contains(&"share/project 1/unread/한글 1.skp photograph 1000 1580702706 Some(\"2020-01-01year\")".to_string()), "{:?}", all.unread);
    let names: Vec<&str> = all.version.head.parts.iter().map(|p| p.name.as_str()).collect();
    let order = ["first", "passage-bytes", "catalogue", "high", "scale", "dictionary-0", "lists-0", "names-dictionary-0", "names-lists-0", "low", "text", "groups"];
    assert_eq!(names, order);
    Ok(())
}

/// Leaves papers out, changes some and adds others.
fn change(papers: &[Paper], seed: u64) -> Vec<Paper> {
    let mut s = seed;
    let mut all: Vec<Paper> = Vec::new();
    for paper in papers {
        let mut paper = paper.clone();
        match chance(&mut s) % 60 {
            0 => continue,
            1 => paper.path = paper.path.replace("folder", "other folder"),
            2 => paper.date = Some("2031-01-01".into()),
            3 => paper.passages.push(format!("added {seed} ")),
            4 => paper.passages[0] = format!("changed {seed} "),
            _ => {}
        }
        all.push(paper);
    }
    all.extend(office::papers(12, seed));
    all
}

#[test]
fn updates_hold_what_parts_made_anew_hold() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let folder = dir.path().join("published");
    let mut office = papers(400, 1);
    make(&office, 5, &folder, false)?;
    let mut before = All::read(&folder, &office)?;
    let mut layers = BTreeSet::new();
    for turn in 1..=12 {
        let next = change(&office, 100 + turn);
        let report = make(&next, turn as i64 * 7, &folder, false)?;
        let all = All::read(&folder, &next)?;
        let anew = dir.path().join(format!("anew {turn}"));
        make(&next, 3, &anew, false)?;
        all.is(&All::read(&anew, &next)?);
        if report.anew.is_none() {
            // What did not change keeps its number, and no number is given twice.
            for (id, (text, ..)) in &all.documents {
                match before.documents.get(id) {
                    Some(b) if b.0 == *text => assert_eq!(all.numbers[id], before.numbers[id]),
                    _ => assert!(all.numbers[id] >= before.version.head.documents),
                }
            }
            assert_eq!(all.first.mean, before.first.mean);
            assert!(report.new_documents > 11 && report.new_documents < 100, "{report:?}");
        } else {
            assert_eq!(report.anew.as_deref(), Some("too many passages are held by no document"));
        }
        layers.insert(all.version.layers("").len());
        (office, before) = (next, all);
    }
    assert!(layers.len() > 1, "{layers:?}");
    // Nothing changed: the same blocks, but for the time of the build.
    let report = make(&office, 1, &folder, false)?;
    assert_eq!((report.anew, report.new_passages, report.new_documents), (None, 0, 0));
    assert_eq!(report.to_receive, 0);
    assert_eq!(All::read(&folder, &office)?.version.blocks, before.version.blocks);
    Ok(())
}

#[test]
fn what_does_not_fit_is_refused_or_made_anew() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let (folder, file) = (dir.path().join("published"), dir.path().join("working.sqlite"));
    let papers = papers(60, 1);
    make(&papers, 5, &folder, false)?;
    let pointer = fs::read(folder.join(POINTER))?;

    let broken = [
        ("UPDATE passage_place SET start_byte = start_byte + 1 WHERE start_byte > 0", "gap or an overlap"),
        ("UPDATE document_text SET byte_count = byte_count + 1", "bytes, its passages"),
        ("DELETE FROM passage_place WHERE start_byte = 0", "gap or an overlap"),
        ("UPDATE document SET project_id = (SELECT max(project_id) FROM project)", "is not that of their file"),
        ("DELETE FROM passage_vector WHERE passage_id > 20", "no vector"),
        ("UPDATE passage SET text = hex(zeroblob(40000)) WHERE passage_id = (SELECT passage_id FROM passage_place)", "a passage of share/project "),
        ("UPDATE meta SET value = '1' WHERE key = 'layout_version'", "layout"),
    ];
    for (sql, message) in broken {
        database(&file, &papers, 5)?;
        Connection::open(&file)?.execute_batch(&format!("PRAGMA foreign_keys = OFF; {sql}"))?;
        // The vectors are only read for what is new.
        let error = format!("{:#}", make_of(&file, &folder, sql.contains("vector")).unwrap_err());
        assert!(error.contains(message), "{sql}: {error}");
        assert_eq!(fs::read(folder.join(POINTER))?, pointer);
    }

    let again = |sql: &str| -> Result<Option<String>> {
        database(&file, &papers, 5)?;
        Connection::open(&file)?.execute_batch(sql)?;
        let report = make_of(&file, &folder, false)?;
        assert_eq!(All::read(&folder, &papers)?.documents.len(), papers.len());
        Ok(report.anew)
    };
    let expect = |why: Option<String>, part: &str| assert!(why.as_ref().is_some_and(|w| w.contains(part)), "{why:?}");
    expect(again("UPDATE meta SET value = '2' WHERE key = 'analyzer_version'")?, "words are cut in another way");
    expect(again("UPDATE meta SET value = '2' WHERE key = 'model_version'")?, "words are cut in another way");
    expect(again("UPDATE meta SET value = '3' WHERE key = 'model_version'")?, "vectors are made in another way");
    // Words that changed under the same version of the analyzer.
    expect(
        again(
            "UPDATE meta SET value = '3' WHERE key = 'model_version';
             INSERT INTO passage_index (rowid, body, body_bigrams) SELECT 9000, 'a', 'b';
             UPDATE passage_index_docsize SET sz = x'0101' WHERE id = (SELECT min(passage_id) FROM passage)",
        )?,
        "words are cut in another way",
    );
    assert_eq!(again("UPDATE meta SET value = '3' WHERE key = 'model_version'")?.as_deref(), Some("the words are cut in another way"));
    assert_eq!(again("UPDATE meta SET value = '3' WHERE key = 'model_version'")?, None);

    // A byte of a pack that changed, and a pack that is gone.
    let folder_ = Folder::new(&folder);
    let version = folder_.newest()?.unwrap();
    let block = version.of(version.part("text")?)[0];
    let pack = folder.join(format!("parts-{}.pack", block.pack));
    let mut bytes = fs::read(&pack)?;
    bytes[block.offset as usize] ^= 1;
    fs::write(&pack, &bytes)?;
    expect(again("UPDATE meta SET value = '3' WHERE key = 'model_version'")?, "damaged");
    let version = Folder::new(&folder).newest()?.unwrap();
    let pack = folder.join(format!("parts-{}.pack", version.of(version.part("text")?)[0].pack));
    // One that is there but cannot be read ends the run: it says nothing about what is published.
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        let pointer = fs::read(folder.join(POINTER))?;
        let taken = fs::File::options().read(true).share_mode(0).open(&pack)?;
        assert!(again("UPDATE meta SET value = '3' WHERE key = 'model_version'").is_err());
        assert_eq!(fs::read(folder.join(POINTER))?, pointer);
        drop(taken);
    }
    fs::remove_file(pack)?;
    assert!(again("UPDATE meta SET value = '3' WHERE key = 'model_version'")?.is_some());
    Ok(())
}

#[test]
fn an_office_without_documents_is_published_too() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let folder = dir.path().join("published");
    make(&[], 5, &folder, false)?;
    assert_eq!(All::read(&folder, &[])?.documents.len(), 0);
    assert_eq!(make(&[], 5, &folder, false)?.new_passages, 0);
    // Its first documents: there is no mean and no group they could be measured by.
    let papers = papers(60, 1);
    assert!(make(&papers, 5, &folder, false)?.anew.is_some());
    assert_eq!(All::read(&folder, &papers)?.documents.len(), papers.len());
    Ok(())
}

#[test]
fn many_passages_added_are_put_into_the_groups() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let folder = dir.path().join("published");
    // Passages in the last group, which holds what was added since the groups were made.
    let loose = |folder: &Path| -> Result<u32> {
        let folder = Folder::new(folder);
        let version = folder.newest()?.unwrap();
        let groups = version.part("groups")?;
        Ok(u32::from_le_bytes(folder.block(&version, groups, version.of(groups).len() - 1)?[..4].try_into()?))
    };
    let mut office = Vec::new();
    let mut seen = Vec::new();
    for turn in 0..5 {
        office.extend(papers(90, 1 + turn));
        let report = make(&office, 5, &folder, false)?;
        assert_eq!(report.anew.is_some(), turn == 0);
        let all = All::read(&folder, &office)?;
        assert!(all.grouped.len() == all.version.head.passages as usize && all.grouped.values().all(|n| *n == 1));
        let (last, now) = (seen.last().copied().unwrap_or(0), loose(&folder)?);
        assert_eq!(now, if turn > 0 && last as usize + report.new_passages <= 700 { last + report.new_passages as u32 } else { 0 });
        seen.push(now);
    }
    assert!(seen[1] > 0 && seen[2..].contains(&0), "{seen:?}");
    Ok(())
}

#[test]
fn the_catalogue_is_read_page_by_page() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let (folder, away) = (dir.path().join("published"), dir.path().join("away"));
    let papers = papers(60, 1);
    make(&papers, 5, &folder, false)?;
    let store = Store::open(&dir.path().join("pc"))?;

    // The version is known, and its packs are gone.
    fs::create_dir(&away)?;
    let packs = |from: &Path, to: &Path| -> Result<()> {
        for entry in fs::read_dir(from)? {
            let path = entry?.path();
            if path.extension().is_some_and(|e| e == "pack") {
                fs::rename(&path, to.join(path.file_name().unwrap()))?;
            }
        }
        Ok(())
    };
    packs(&folder, &away)?;
    assert!(store.follow(&folder, |_| Ok(())).is_err());
    let view = View::new(store.clone(), store.current().unwrap());
    let trouble = |e: anyhow::Error| e.downcast::<Trouble>().unwrap();
    assert_eq!(trouble(Catalogue::open(&view).and_then(|c| c.ask(|db| Ok(db.execute_batch("SELECT * FROM file")?))).err().unwrap()), Trouble::Damaged);

    packs(&away, &folder)?;
    let catalogue = Catalogue::open(&view)?;
    let count = |sql: &str| catalogue.ask(|db| Ok(db.query_row(sql, [], |r| r.get::<_, usize>(0))?));
    assert_eq!(count("SELECT count(*) FROM file JOIN document USING (file)")?, papers.len());
    assert_eq!(count("SELECT count(*) FROM (SELECT name FROM file ORDER BY name || size_bytes)")?, papers.len());
    assert!(catalogue.ask(|db| Ok(db.execute_batch("DELETE FROM file")?)).is_err());
    let whole: String = catalogue.ask(|db| Ok(db.query_row("PRAGMA integrity_check", [], |r| r.get(0))?))?;
    assert_eq!(whole, "ok");
    Ok(())
}
