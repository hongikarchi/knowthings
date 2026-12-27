//! The tools and screens get from the packed parts what the archive holds.

#[allow(dead_code)]
#[path = "../../parts/tests/office/mod.rs"]
mod office;

use std::sync::Mutex;

use anyhow::{Context, Result};
use common::layout::stable_id;
use office::{Paper, database, papers};
use parts::ModelFile;
use parts::make::{self, publish};
use parts::store::{Store, View};
use rusqlite::{Connection, params};
use search::archive::{query, reference};
use search::packed::Packed;
use serde_json::{Value, json};

fn paper(path: &str, part: Option<&str>, date: &str, passages: &[&str]) -> Paper {
    Paper { path: path.into(), part: part.map(String::from), date: Some(date.into()), passages: passages.iter().map(|p| p.to_string()).collect() }
}

/// The parts of a made-up office with a project of which every row is known.
fn office(dir: &std::path::Path) -> Result<Packed> {
    let mut all = papers(100, 1);
    all.push(paper("share/Blue Hall/A/a.PDF", None, "2024-01-02", &["별", "별별"]));
    all.push(paper("share/Blue Hall/A/b.pdf", None, "2024-01-03", &["별", "별별"]));
    all.push(paper("share/Blue Hall/mail.msg", Some("plan.pdf"), "2024-01-04", &["하늘 ", "별 ", "하늘 "]));
    let (file, folder) = (dir.join("working.sqlite"), dir.join("published"));
    database(&file, &all, 0)?;
    let (hall, a) = (stable_id("Blue Hall"), stable_id("share/Blue Hall/A/a.PDF"));
    let db = Connection::open(&file)?;
    db.execute_batch("PRAGMA foreign_keys = OFF; UPDATE meta SET value = '\\\\sample\\archive' WHERE key = 'archive_root';")?;
    db.execute("UPDATE project SET name = '파란 집', start_month = '2024-02' WHERE project_id = ?1", [hall])?;
    db.execute("INSERT INTO card_source SELECT card_id, ?2 FROM card WHERE project_id = ?1", [hall, a])?;
    db.execute("INSERT INTO partial_file VALUES (?1)", [a])?;
    let outside = "INSERT INTO file VALUES (?1, NULL, ?2, 'share', ?3, ?4, 7, '2020-02-03T04:05:06+00:00', 'not_read', 'error', NULL, NULL)";
    for (name, extension) in [("one", ""), ("two.X.Tar", "tar")] {
        let path = format!("share/{name}");
        db.execute(outside, params![stable_id(&path), path, name, extension])?;
    }
    drop(db);
    std::fs::create_dir(&folder)?;
    let model = ModelFile { name: "model.onnx".into(), size: 1, sha256: "0".repeat(64) };
    publish(&file, &folder, &model, &make::Settings { groups: 8, loose: 700, anew: false }, &Mutex::new(false))?;
    let parts = Store::open(&dir.join("pc"))?;
    parts.follow(&folder, |_| {})?;
    let version = parts.current().context("nothing has arrived")?;
    Packed::open(View::new(parts, version))
}

fn fails(packed: &Packed, op: &str, input: Value) -> String {
    query(packed, op, &input).unwrap_err().to_string()
}

#[test]
fn documents_and_quotes() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let packed = office(dir.path())?;
    let ask = |op: &str, input: Value| query(&packed, op, &input);
    let (a, b) = (stable_id("share/Blue Hall/A/a.PDF"), stable_id("share/Blue Hall/A/b.pdf"));
    let part = stable_id("share/Blue Hall/mail.msg\nplan.pdf");

    let other = json!({"doc_id": b, "file_id": b, "part": null, "path": "share/Blue Hall/A/b.pdf", "file_name": "b.pdf", "date": "2024-01-03",
        "date_precision": "day", "kind": "pdf", "project": {"project_id": stable_id("Blue Hall"), "name": "파란 집"}});
    assert_eq!(reference(&packed, packed.document(b)?)?, other);
    let doc = ask("get_document", json!({"doc_id": a, "start_byte": 3, "end_byte": 6}))?;
    assert_eq!((&doc["text"], &doc["start_byte"], &doc["end_byte"]), (&json!("별"), &json!(3), &json!(6)));
    assert_eq!((&doc["char_count"], &doc["byte_count"], &doc["pages"]), (&json!(3), &json!(9), &json!(3)));
    assert_eq!((&doc["copies"], &doc["versions"]), (&json!(["share/Blue Hall/A/b.pdf"]), &json!([other])));
    assert_eq!(doc["folder"], r"\\sample\archive\share\Blue Hall\A");
    assert_eq!(doc["database_version"], packed.version());
    assert_eq!(ask("get_document", json!({"doc_id": b}))?["copies"], json!(["share/Blue Hall/A/a.PDF"]));

    let doc = ask("get_document", json!({"doc_id": part, "database_version": packed.version()}))?;
    assert_eq!((&doc["text"], &doc["part"]), (&json!("하늘 별 하늘 "), &json!("plan.pdf")));
    assert_eq!((&doc["file_id"], &doc["copies"]), (&json!(stable_id("share/Blue Hall/mail.msg")), &json!([])));
    assert_eq!(packed.starts(packed.document(part)?)?, [0, 7, 11]);

    assert_eq!(fails(&packed, "get_document", json!({"doc_id": a, "end_byte": 2})), "bad_input");
    assert_eq!(fails(&packed, "get_document", json!({"doc_id": a, "database_version": "v0"})), "not_found");
    // of a mail only its parts are documents
    assert_eq!(fails(&packed, "get_document", json!({"doc_id": stable_id("share/Blue Hall/mail.msg")})), "not_found");
    let checked = ask("check_quote", json!({"doc_id": a, "quote": "별별"}))?;
    assert_eq!(checked["matches"], json!([{"start_byte": 0, "byte_length": 6}, {"start_byte": 3, "byte_length": 6}]));
    assert_eq!(ask("check_quote", json!({"doc_id": a, "quote": "별 별"}))?["found"], false);
    Ok(())
}

#[test]
fn projects_and_files() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let packed = office(dir.path())?;
    let ask = |op: &str, input: Value| query(&packed, op, &input);
    let (hall, a) = (stable_id("Blue Hall"), stable_id("share/Blue Hall/A/a.PDF"));

    // the last to begin comes first, and a name that begins so before one that holds it
    let all = ask("list_projects", json!({}))?;
    assert_eq!((all["projects"].as_array().unwrap().len(), &all["projects"][0]["name"]), (9, &json!("파란 집")));
    assert_eq!(ask("list_projects", json!({"text": "blueh all"}))?["projects"], json!([all["projects"][0]]));
    assert_eq!(ask("list_projects", json!({"text": "project 3"}))?["projects"][0]["folder_name"], "project 3");
    assert_eq!(all["projects"][0]["aliases"], json!(["Blue Hall", "P 0"]));

    let project = ask("get_project", json!({"project_id": hall}))?;
    assert_eq!(project["files"], json!({"files": 4, "read": 3, "not_read": {"model": 1}}));
    assert_eq!(project["cards"], json!([{"field": "use", "text": "housing 0", "doc_ids": [a]}]));
    assert_eq!(fails(&packed, "get_project", json!({"project_id": 1})), "not_found");

    // page by page: what was read by id, then the rest by path
    let (mut listed, mut page) = (Vec::new(), json!({"project_id": hall, "limit": 1}));
    loop {
        let found = ask("list_project_files", page.clone())?;
        listed.extend(found["files"].as_array().unwrap().clone());
        page["cursor"] = found["next_cursor"].clone();
        if page["cursor"].is_null() {
            break;
        }
    }
    let ids: Vec<i64> = listed.iter().map(|f| f["file_id"].as_i64().unwrap()).collect();
    assert_eq!((ids.len(), ids[..3].is_sorted()), (4, true));
    let unread = json!({"file_id": ids[3], "path": "share/Blue Hall/unread/한글 0.skp", "folder": "share/Blue Hall/unread", "name": "한글 0.skp",
        "extension": "skp", "size_bytes": 0, "modified_at": "2020-02-03T04:05:06Z", "state": "not_read", "reason": "model", "date": null,
        "date_precision": null, "project": {"project_id": hall, "name": "파란 집"}, "doc_ids": []});
    assert_eq!(listed[3], unread);
    assert_eq!(ask("list_project_files", json!({"project_id": hall}))?, json!({"files": listed, "next_cursor": null}));
    assert_eq!(ask("list_project_files", json!({"folder_name": "Blue Hall"}))?["files"], json!(listed));
    for file in &listed {
        assert_eq!(&ask("get_file", json!({"file_id": file["file_id"]}))?, file);
        assert_eq!(&ask("get_file", json!({"path": file["path"]}))?, file);
    }
    let read = ask("get_file", json!({"path": r"\\Sample\archive\share\Blue Hall\A\a.PDF"}))?;
    assert_eq!((&read["extension"], &read["state"], &read["reason"]), (&json!("pdf"), &json!("read"), &json!(null)));
    assert_eq!((&read["modified_at"], &read["doc_ids"]), (&json!("2021-02-03T04:05:06Z"), &json!([a])));
    assert_eq!(fails(&packed, "get_file", json!({"path": "share/Blue Hall/unread/한글 7.skp"})), "not_found");
    assert_eq!(fails(&packed, "get_file", json!({"file_id": 1})), "not_found");

    // a cursor fits its own project and version only
    let next = ask("list_project_files", json!({"project_id": hall, "limit": 2}))?["next_cursor"].clone();
    assert_eq!(fails(&packed, "list_project_files", json!({"project_id": stable_id("project 1"), "cursor": next})), "bad_input");
    let gone = next.as_str().unwrap().rsplit_once('.').unwrap().0.to_string() + ".5";
    assert_eq!(fails(&packed, "list_project_files", json!({"project_id": hall, "cursor": gone})), "bad_input");

    // the keeper's view: files outside every project come first
    let archive = ask("get_archive", json!({}))?;
    assert_eq!((&archive["read_up_to"], &archive["partial"]), (&json!("2024-05-06"), &json!(["share/Blue Hall/A/a.PDF"])));
    assert_eq!(archive["projects"][0], json!({"project": null, "folder_name": "", "counts": {"files": 2, "read": 0, "not_read": {"error": 2}}}));
    assert_eq!((&archive["projects"][1]["folder_name"], &archive["projects"][1]["counts"]), (&json!("Blue Hall"), &project["files"]));
    let outside = ask("list_project_files", json!({"folder_name": ""}))?;
    let names: Vec<_> = outside["files"].as_array().unwrap().iter().map(|f| (f["name"].as_str(), f["extension"].as_str(), f["project"].is_null())).collect();
    assert_eq!(names, [(Some("one"), Some(""), true), (Some("two.X.Tar"), Some("tar"), true)]);
    Ok(())
}
