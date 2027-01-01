//! What goes wrong, with what the user reads about it.

use std::panic::Location;

use serde_json::{Map, Value};

use super::contracts;

/// A code of the contracts and its sentence.
pub type Said = (&'static str, &'static str);

pub const BAD_INPUT: Said = ("bad_input", "입력한 내용을 확인해 주세요.");
pub const CORE_FAILED: Said = ("core_failed", "자료 처리 프로그램에 연결할 수 없습니다.");
pub const NO_SERVER: Said = ("no_server", "사무실 네트워크에 연결해 주세요.");
pub const NO_SPACE: Said = ("no_space", "PC에 남은 공간이 부족합니다. 공간을 비운 뒤 다시 받아 주세요.");
pub const NOT_FOUND: Said = ("not_found", "요청한 항목을 찾을 수 없습니다.");

#[derive(Clone, Debug)]
pub struct Fault {
    /// A code of the contracts, or one of the system's such as `ENOENT`.
    pub code: Option<String>,
    pub message: String,
    /// The line that raised it. The diagnostics tell it, and never the message, which may hold a document's name.
    pub at: &'static Location<'static>,
}

#[track_caller]
pub fn fault((code, message): Said) -> Fault {
    Fault { code: Some(code.into()), message: message.into(), at: Location::caller() }
}

impl Fault {
    /// One without a code: the user reads that the program cannot be reached.
    #[track_caller]
    pub fn unknown(message: impl Into<String>) -> Self {
        Fault { code: None, message: message.into(), at: Location::caller() }
    }

    /// The error of a message of the core.
    #[track_caller]
    pub fn read(error: &Value) -> Self {
        let text = |key: &str| error[key].as_str().map(str::to_owned);
        Fault { code: text("code"), message: text("message").unwrap_or_default(), at: Location::caller() }
    }

    pub fn is(&self, code: &str) -> bool {
        self.code.as_deref() == Some(code)
    }

    pub fn to_json(&self) -> Value {
        let mut error = Map::new();
        error.insert("code".into(), self.code.clone().into());
        error.insert("message".into(), self.message.clone().into());
        error.into()
    }

    /// What a client is told: only an error of the contracts.
    pub fn shown(&self) -> Value {
        let error = self.to_json();
        if contracts::error().fits(&error) { error } else { fault(CORE_FAILED).to_json() }
    }
}

impl From<std::io::Error> for Fault {
    #[track_caller]
    fn from(error: std::io::Error) -> Self {
        let code = match error.raw_os_error() {
            Some(2 | 3 | 15 | 123 | 126 | 161 | 203) => "ENOENT",
            Some(267) => "ENOTDIR",
            Some(5 | 1314) => "EPERM",
            Some(740 | 998 | 1920) => "EACCES",
            Some(32 | 33 | 231) => "EBUSY",
            Some(39 | 82 | 112 | 277 | 1100) => "ENOSPC",
            Some(23 | 31 | 1117) => "EIO",
            _ => return Fault::unknown(error.to_string()),
        };
        Fault { code: Some(code.into()), message: error.to_string(), at: Location::caller() }
    }
}
