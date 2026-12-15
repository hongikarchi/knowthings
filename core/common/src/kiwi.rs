//! Our own binding to Kiwi's C library (`kiwi.dll` 0.26.0), loaded at run time (ADR-008).
//!
//! Only the dozen functions the core needs. Positions are Kiwi's UTF-16 units, as the analysed
//! text is passed as UTF-16 (ADR-008, decision 4).

use std::ffi::{CStr, CString, c_char, c_void};
use std::path::Path;

use anyhow::{Context, Result, anyhow, bail};
use libloading::Library;

/// The analyser settings fixed by ADR-008 and recorded in `meta.analyzer_settings`.
pub const MATCH_OPTIONS: i32 = 0x0080_013F; // URL | EMAIL | HASHTAG | MENTION | SERIAL | EMOJI | OOV_CHR_MODEL | Z_CODA
const BUILD_DEFAULT: i32 = 15; // integrate allomorphs, default, typo and multi dictionaries
const BUILD_MODEL_TYPE_CONG: i32 = 0x0400;
const DIALECT_STANDARD: i32 = 0;

#[repr(C)]
#[derive(Clone, Copy)]
struct AnalyzeOption {
    match_options: i32,
    blocklist: *mut c_void,
    open_ending: i32,
    allowed_dialects: i32,
    dialect_cost: f32,
    typo_transformer: *mut c_void,
    typo_threshold: f32,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct TokenInfo {
    chr_position: u32,
    word_position: u32,
    sent_position: u32,
    line_number: u32,
    length: u16,
    tag: u8,
    sense_or_script: u8,
    score: f32,
    typo_cost: f32,
    typo_form_id: u32,
    paired_token: u32,
    sub_sent_position: u32,
    dialect: u16,
}

type Handle = *mut c_void;

struct Api {
    version: unsafe extern "C" fn() -> *const c_char,
    error: unsafe extern "C" fn() -> *const c_char,
    builder_init: unsafe extern "C" fn(*const c_char, i32, i32, i32) -> Handle,
    builder_build: unsafe extern "C" fn(Handle, Handle, f32) -> Handle,
    builder_close: unsafe extern "C" fn(Handle) -> i32,
    analyze_w: unsafe extern "C" fn(Handle, *const u16, i32, AnalyzeOption, Handle) -> Handle,
    res_word_num: unsafe extern "C" fn(Handle, i32) -> i32,
    res_token_info: unsafe extern "C" fn(Handle, i32, i32) -> *const TokenInfo,
    res_form: unsafe extern "C" fn(Handle, i32, i32) -> *const c_char,
    res_tag: unsafe extern "C" fn(Handle, i32, i32) -> *const c_char,
    res_close: unsafe extern "C" fn(Handle) -> i32,
    close: unsafe extern "C" fn(Handle) -> i32,
}

/// A loaded analyser. Kiwi's analysis is safe to call from several threads at once.
pub struct Kiwi {
    api: Api,
    handle: Handle,
    version: String,
    _lib: Library,
}

unsafe impl Send for Kiwi {}
unsafe impl Sync for Kiwi {}

/// One morpheme: its form as Kiwi gives it, its tag, and where it lies in UTF-16 units.
#[derive(Debug, Clone)]
pub struct Morpheme {
    pub form: String,
    pub tag: String,
    pub start: usize,
    pub len: usize,
}

impl Kiwi {
    /// Loads `kiwi.dll` from `dir` and its model from `dir/model`.
    pub fn load(dir: &Path) -> Result<Kiwi> {
        let lib = unsafe { Library::new(dir.join("kiwi.dll")) }
            .with_context(|| format!("load kiwi.dll from {}", dir.display()))?;
        let api = unsafe {
            Api {
                version: *lib.get(b"kiwi_version\0")?,
                error: *lib.get(b"kiwi_error\0")?,
                builder_init: *lib.get(b"kiwi_builder_init\0")?,
                builder_build: *lib.get(b"kiwi_builder_build\0")?,
                builder_close: *lib.get(b"kiwi_builder_close\0")?,
                analyze_w: *lib.get(b"kiwi_analyze_w\0")?,
                res_word_num: *lib.get(b"kiwi_res_word_num\0")?,
                res_token_info: *lib.get(b"kiwi_res_token_info\0")?,
                res_form: *lib.get(b"kiwi_res_form\0")?,
                res_tag: *lib.get(b"kiwi_res_tag\0")?,
                res_close: *lib.get(b"kiwi_res_close\0")?,
                close: *lib.get(b"kiwi_close\0")?,
            }
        };
        let model = dir.join("model");
        let model = CString::new(model.to_str().ok_or_else(|| anyhow!("model path is not UTF-8"))?)?;
        let version = unsafe { CStr::from_ptr((api.version)()) }.to_string_lossy().into_owned();
        let handle = unsafe {
            let b = (api.builder_init)(model.as_ptr(), 1, BUILD_DEFAULT | BUILD_MODEL_TYPE_CONG, DIALECT_STANDARD);
            if b.is_null() {
                bail!("kiwi_builder_init: {}", last_error(&api));
            }
            let k = (api.builder_build)(b, std::ptr::null_mut(), 0.0);
            (api.builder_close)(b);
            if k.is_null() {
                bail!("kiwi_builder_build: {}", last_error(&api));
            }
            k
        };
        Ok(Kiwi { api, handle, version, _lib: lib })
    }

    pub fn version(&self) -> &str {
        &self.version
    }

    /// Analyses one piece of text (UTF-16) with the fixed settings and returns the best result.
    pub fn analyze(&self, text: &[u16]) -> Result<Vec<Morpheme>> {
        let mut z = Vec::with_capacity(text.len() + 1);
        z.extend_from_slice(text);
        z.push(0);
        let opt = AnalyzeOption {
            match_options: MATCH_OPTIONS,
            blocklist: std::ptr::null_mut(),
            open_ending: 0,
            allowed_dialects: DIALECT_STANDARD,
            dialect_cost: 3.0,
            typo_transformer: std::ptr::null_mut(),
            typo_threshold: 2.5,
        };
        unsafe {
            let res = (self.api.analyze_w)(self.handle, z.as_ptr(), 1, opt, std::ptr::null_mut());
            if res.is_null() {
                bail!("kiwi_analyze_w: {}", last_error(&self.api));
            }
            let n = (self.api.res_word_num)(res, 0).max(0);
            let mut out = Vec::with_capacity(n as usize);
            for i in 0..n {
                let info = &*(self.api.res_token_info)(res, 0, i);
                let form = CStr::from_ptr((self.api.res_form)(res, 0, i)).to_string_lossy().into_owned();
                let tag = CStr::from_ptr((self.api.res_tag)(res, 0, i)).to_string_lossy().into_owned();
                out.push(Morpheme { form, tag, start: info.chr_position as usize, len: info.length as usize });
            }
            (self.api.res_close)(res);
            Ok(out)
        }
    }
}

impl Drop for Kiwi {
    fn drop(&mut self) {
        unsafe {
            (self.api.close)(self.handle);
        }
    }
}

fn last_error(api: &Api) -> String {
    unsafe {
        let p = (api.error)();
        if p.is_null() { "unknown error".into() } else { CStr::from_ptr(p).to_string_lossy().into_owned() }
    }
}
