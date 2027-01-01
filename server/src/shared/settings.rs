//! The small files of a program: its settings, and what it remembers from one start to the next.

use std::fs;

use serde_json::Value;

use super::fault::Fault;
use super::{files, json};

/// What a file holds, or nothing when it is not there.
pub fn read(file: &str) -> Result<Option<Value>, Fault> {
    let bytes = match fs::read(files::exact(file)) {
        Ok(bytes) => bytes,
        Err(error) => {
            let fault = Fault::from(error);
            return if fault.is("ENOENT") { Ok(None) } else { Err(fault) };
        }
    };
    let text = String::from_utf8_lossy(&bytes);
    let read = json::parse(text.strip_prefix('\u{feff}').unwrap_or(&text));
    read.map(Some).ok_or_else(|| Fault::unknown(format!("{file} is not JSON")))
}

/// Writes a file so that it is never half there.
pub fn save(file: &str, data: &Value) -> Result<(), Fault> {
    let path = files::exact(file);
    fs::create_dir_all(path.parent().expect("a file lies in a folder"))?;
    let half = files::exact(&format!("{file}.tmp"));
    fs::write(&half, json::text(data))?;
    fs::rename(half, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_file_is_read_as_it_was_written() {
        let folder = tempfile::tempdir().unwrap();
        let file = files::join(folder.path().to_str().unwrap(), "new/settings.json");
        assert!(read(&file).unwrap().is_none());
        let data = json!({ "z": 1.0, "a": ["가", null] });
        save(&file, &data).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), r#"{"z":1,"a":["가",null]}"#);
        assert_eq!(json::text(&read(&file).unwrap().unwrap()), json::text(&data));
        assert!(!files::exact(&format!("{file}.tmp")).exists());
        // An editor of Windows puts a mark at the start.
        fs::write(&file, "\u{feff}\"D:\\\\a\"\r\n").unwrap();
        assert_eq!(read(&file).unwrap().unwrap(), r"D:\a");
        fs::write(&file, "{\"a\":").unwrap();
        assert!(read(&file).unwrap_err().code.is_none());
    }
}
