//! Where the settings are, and the entry with which Windows starts the reader.

use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::{env, path};

use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
use windows::Win32::System::Registry::{
    HKEY_CURRENT_USER, REG_SZ, RRF_RT_ANY, RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW,
};
use windows::Win32::UI::Shell::{SHCNE_ASSOCCHANGED, SHCNF_FLAGS, SHCNF_FLUSHNOWAIT, SHChangeNotify};
use windows::core::{HSTRING, PCWSTR, w};

pub const BACKGROUND: &str = "--background";
const RUN: PCWSTR = w!(r"Software\Microsoft\Windows\CurrentVersion\Run");

pub static HOME: LazyLock<PathBuf> = LazyLock::new(|| {
    let home = env::var_os("KNOWTHINGS_HOME").map_or_else(default_home, PathBuf::from);
    path::absolute(&home).unwrap_or(home)
});

/// Of the mutex, the events and the entry in Windows. A trial with a folder of its own has its own.
pub static NAME: LazyLock<String> = LazyLock::new(|| name(&HOME, &default_home()));

fn default_home() -> PathBuf {
    PathBuf::from(env::var_os("LOCALAPPDATA").unwrap_or_default()).join(r"knowthings\reader")
}

fn name(home: &Path, default: &Path) -> String {
    let [home, default] = [home, default].map(|folder| folder.to_string_lossy().to_lowercase());
    if home == default {
        return "KnowThings.Reader".into();
    }
    // FNV-1a
    let hash = home
        .bytes()
        .fold(0xcbf2_9ce4_8422_2325_u64, |hash, byte| (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3));
    format!("KnowThings.Reader.{hash:016x}")
}

pub fn is_on() -> bool {
    let name = HSTRING::from(&*NAME);
    unsafe { RegGetValueW(HKEY_CURRENT_USER, RUN, &name, RRF_RT_ANY, None, None, None) == ERROR_SUCCESS }
}

pub fn set(on: bool) -> windows::core::Result<()> {
    let name = HSTRING::from(&*NAME);
    unsafe {
        if !on {
            let gone = RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN, &name);
            return if gone == ERROR_FILE_NOT_FOUND { Ok(()) } else { gone.ok() };
        }
        let line = HSTRING::from(format!("\"{}\" {BACKGROUND}", launcher(&env::current_exe()?).display()));
        let size = (line.len() + 1) * 2;
        RegSetKeyValueW(HKEY_CURRENT_USER, RUN, &name, REG_SZ.0, Some(line.as_ptr().cast()), size as u32).ok()
    }
}

/// Velopack leaves the launcher beside the folder that it replaces.
fn launcher(program: &Path) -> PathBuf {
    let beside = program.ancestors().nth(2).map(|root| root.join("알것.exe"));
    beside.filter(|launcher| launcher.is_file()).unwrap_or_else(|| program.into())
}

/// Asks Explorer to read the icons of the shortcuts again after the program was replaced.
pub fn refresh_icons() {
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_FLUSHNOWAIT | SHCNF_FLAGS(0), None, None) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_usual_folder_has_the_names_of_the_versions_before() {
        let usual = Path::new(r"C:\Made\Up\knowthings\reader");
        assert_eq!(name(Path::new(r"c:\made\up\KnowThings\Reader"), usual), "KnowThings.Reader");
        assert_eq!(name(Path::new(r"C:\Trial\알것"), usual), name(Path::new(r"c:\trial\알것"), usual));
        assert_ne!(name(Path::new(r"C:\Trial\1"), usual), name(Path::new(r"C:\Trial\2"), usual));
        assert_eq!(name(Path::new("a"), usual), "KnowThings.Reader.af63dc4c8601ec8c");
    }

    #[test]
    fn windows_starts_the_launcher_of_an_installed_reader() {
        let root = tempfile::tempdir().unwrap();
        let program = root.path().join(r"current\KnowThings.exe");
        assert_eq!(launcher(&program), program);
        std::fs::write(root.path().join("알것.exe"), "").unwrap();
        assert_eq!(launcher(&program), root.path().join("알것.exe"));
    }
}
