//! Opens an original of the archive, or its folder, with the program that Windows has for it.

use std::time::Duration;

use serde_json::{Value, json};

use super::core::Call;
use super::fault::{BAD_INPUT, Fault, NO_SERVER, Said, fault};
use super::files;
use super::names::{is_space, valid_part, valid_server};
use super::process::{Failed, command, output};
use super::work::aside;

/// The plain documents, drawings and pictures of an archive. Every other kind opens by its folder.
const OPENABLE: [&str; 24] = [
    "hwp", "hwpx", "pdf", "doc", "docx", "xls", "xlsx", "pptx", "txt", "csv", "md", "rtf", "eml", "dwg", "jpg", "jpeg",
    "png", "tif", "tiff", "gif", "bmp", "webp", "heic", "avif",
];
const FOLDER_ONLY: Said =
    ("bad_input", "이 종류의 파일은 알것에서 바로 열지 않습니다. 폴더 열기를 눌러 폴더에서 여세요.");

/// Runs one PowerShell command without a window and gives what it printed.
pub async fn powershell(script: &str, original: Option<&str>, limit: Duration) -> Result<String, Failed> {
    let mut command = command("powershell.exe");
    command.args(["-NoProfile", "-NonInteractive", "-Command", script]);
    if let Some(original) = original {
        command.env("KNOWTHINGS_ORIGINAL", original);
    }
    Ok(output(&mut command, limit).await?.trim_matches(is_space).to_owned())
}

/// The share behind a drive's letter.
async fn drive_root(letter: char) -> Result<String, Fault> {
    let script = format!("[Console]::OutputEncoding = [Text.Encoding]::UTF8; (Get-PSDrive -Name {letter}).DisplayRoot");
    powershell(&script, None, Duration::from_secs(3)).await.map_err(|_| fault(NO_SERVER))
}

/// The publication folder as an address of the file server.
async fn publication_unc(
    publication: &str,
    root: impl AsyncFnOnce(char) -> Result<String, Fault>,
) -> Result<String, Fault> {
    if publication.is_empty() {
        return Err(fault(NO_SERVER));
    }
    let [letter, b':', b'\\' | b'/', ..] = *publication.as_bytes() else { return Ok(publication.into()) };
    if !letter.is_ascii_alphabetic() {
        return Ok(publication.into());
    }
    let remote = root(letter.into()).await?;
    if !remote.starts_with(r"\\") {
        return Err(fault(NO_SERVER));
    }
    Ok(remote.strip_suffix('\\').unwrap_or(&remote).to_owned() + &publication[2..])
}

/// Where the file or its folder lies on the file server.
fn original_path(publication_unc: &str, archive_path: &str, file_name: &str, folder: bool) -> Result<String, Fault> {
    let unc = publication_unc.replace('/', "\\");
    let share = unc.strip_prefix(r"\\").ok_or_else(|| fault(NO_SERVER))?;
    let mut publication = share.strip_suffix('\\').unwrap_or(share).split('\\');
    let server = publication.next().filter(|name| valid_server(name)).ok_or_else(|| fault(NO_SERVER))?;
    let mut publication = publication.peekable();
    if publication.peek().is_none() || !publication.all(valid_part) {
        return Err(fault(NO_SERVER));
    }
    // Raw components are checked before Windows can take a way up or a second host out of them.
    let mut parts: Vec<&str> = archive_path.split(['\\', '/']).collect();
    if parts.len() < 2 || !parts.iter().all(|part| valid_part(part)) || parts.last() != Some(&file_name) {
        return Err(fault(BAD_INPUT));
    }
    if folder {
        parts.pop();
    } else {
        let ending = file_name.rsplit_once('.').map_or("", |(_, ending)| ending);
        if ending.is_empty() || !OPENABLE.iter().any(|one| one.eq_ignore_ascii_case(ending)) {
            return Err(fault(FOLDER_ONLY));
        }
    }
    Ok(format!(r"\\{server}\{}", parts.join("\\")))
}

pub async fn open_file(call: &Call, input: &Value, publication: &str) -> Result<Value, Fault> {
    // An older database's display folder can include a stale host. Only path is share-relative.
    let document = call("get_document", json!({ "doc_id": input["doc_id"], "end_byte": 0 }), None, None).await?;
    let unc = publication_unc(publication, drive_root).await?;
    let text = |key: &str| document[key].as_str().unwrap_or_default();
    let folder = input["what"] == "folder";
    let path = original_path(&unc, text("path"), text("file_name"), folder)?;
    let there = path.clone();
    let is_folder = aside(move || std::fs::metadata(files::exact(&there)).map(|found| found.is_dir())).await;
    if is_folder.ok() != Some(folder) {
        return Err(fault(NO_SERVER));
    }
    let script = "$ErrorActionPreference='Stop'; Invoke-Item -LiteralPath $env:KNOWTHINGS_ORIGINAL";
    match powershell(script, Some(&path), Duration::MAX).await {
        Ok(_) => Ok(json!({})),
        Err(_) => Err(fault(NO_SERVER)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shared::work::run;

    const PUBLICATION: &str = r"\\example-host\updates\data";

    #[test]
    fn a_mapped_drive_is_resolved_and_a_local_one_is_never_a_server() {
        run(async {
            let mapped = publication_unc(r"Z:\data", async |letter| {
                assert_eq!(letter, 'Z');
                Ok(r"\\example-host\updates\".into())
            });
            assert_eq!(mapped.await.unwrap(), PUBLICATION);
            let local = publication_unc("Y://other/share", async |_| Ok(String::new()));
            assert!(local.await.unwrap_err().is("no_server"));
        });
    }

    #[test]
    fn an_original_lies_on_the_server_of_the_folder_in_the_share_of_the_archive() {
        let path = |publication, path, name, folder| original_path(publication, path, name, folder).unwrap();
        assert_eq!(
            path(PUBLICATION, "자료/첫 폴더\\둘/표 [1].pdf", "표 [1].pdf", false),
            r"\\example-host\자료\첫 폴더\둘\표 [1].pdf"
        );
        assert_eq!(path("//192.0.2.7/updates/data/", r"photos\a.png", "a.png", true), r"\\192.0.2.7\photos");
    }

    #[test]
    fn a_missing_share_a_local_path_and_a_device_name_no_server() {
        for source in ["", "//server", r"C:\local", "//?/UNC/server/share", "//./share"] {
            assert!(original_path(source, "docs/a.pdf", "a.pdf", false).unwrap_err().is("no_server"), "{source}");
        }
    }

    #[test]
    fn a_path_of_the_archive_chooses_no_other_host_drive_parent_or_stream() {
        let is_refused = |path: &str, name: &str, folder| {
            let refused = original_path(PUBLICATION, path, name, folder).unwrap_err();
            assert_eq!((refused.code.as_deref(), &*refused.message), (Some(BAD_INPUT.0), BAD_INPUT.1), "{path}");
        };
        for folder in [
            "",
            "/docs",
            r"\\other\docs",
            "docs//other/share",
            r"docs/\other",
            r"C:\docs",
            "../docs",
            r"docs\.. \other",
            "docs/./sub",
        ] {
            is_refused(&format!("{folder}/a.pdf"), "a.pdf", true);
        }
        is_refused("a.pdf", "a.pdf", false);
        is_refused("docs/a.pdf", "b.pdf", true);
        for name in ["", "..", "x/a", r"\a", "a.pdf:s", "c.cmd ."] {
            is_refused(&format!("docs/{name}"), name, false);
        }
    }

    #[test]
    fn documents_drawings_and_pictures_open_as_a_file_and_every_other_kind_by_its_folder() {
        let open = |name: &str, folder| original_path(PUBLICATION, &format!("docs/{name}"), name, folder);
        let documents = "hwp HWPX pdf doc docx xls XLSX pptx txt csv md rtf eml dwg";
        let pictures = "jpg JPEG png tif tiff gif bmp webp heic avif";
        for ending in documents.split(' ').chain(pictures.split(' ')) {
            assert_eq!(open(&format!("a.{ending}"), false).unwrap(), format!(r"\\example-host\docs\a.{ending}"));
        }
        for name in "a.xlsm a.zip a.html a.3dm a.mp4 a.db b.EXE d.LnK a.pdf.ai a.pdfx pdf a".split(' ') {
            assert_eq!(open(name, false).unwrap_err().message, FOLDER_ONLY.1);
            assert_eq!(open(name, true).unwrap(), r"\\example-host\docs");
        }
    }
}
