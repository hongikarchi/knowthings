//! Where the window stands, and whether the tray was explained: window.json of the settings folder.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, HMONITOR, IntersectRect, MONITOR_DEFAULTTONULL, MONITOR_DEFAULTTOPRIMARY, MONITORINFO,
    MonitorFromPoint, MonitorFromRect,
};
use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, SWP_NOACTIVATE, SWP_NOZORDER, SetWindowPos};

use crate::startup;

#[derive(Default, Deserialize, Serialize, Debug, PartialEq)]
#[serde(default, rename_all = "PascalCase")]
pub struct Place {
    /// Where it stands when it is not maximized.
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    pub maximized: bool,
    pub tray_hint_shown: bool,
}

impl Place {
    /// Puts the window where it was, or in the middle when that is on no screen any more.
    pub fn restore(window: HWND) -> Place {
        let mut place = read(&file());
        let bounds = place.bounds();
        if !is_seen(&bounds, &unsafe { work_area(MonitorFromRect(&bounds, MONITOR_DEFAULTTONULL)) }) {
            let mut mouse = POINT::default();
            let (main, here) = unsafe {
                let _ = GetCursorPos(&mut mouse);
                (POINT::default(), mouse)
            };
            let area = |point| unsafe { work_area(MonitorFromPoint(point, MONITOR_DEFAULTTOPRIMARY)) };
            place.set(first(&area(main), &area(here)));
        }
        let Place { x, y, width, height, .. } = place;
        let _ = unsafe { SetWindowPos(window, None, x, y, width, height, SWP_NOZORDER | SWP_NOACTIVATE) };
        place
    }

    /// The window moved or changed its size; no bounds when it is maximized.
    pub fn follow(&mut self, bounds: Option<RECT>) {
        self.maximized = bounds.is_none();
        if let Some(bounds) = bounds {
            self.set(bounds);
        }
    }

    /// When it cannot be written, the window opens at the place before.
    pub fn keep(&self) {
        let _ = fs::create_dir_all(&*startup::HOME);
        let _ = fs::write(file(), serde_json::to_string(self).unwrap_or_default());
    }

    fn bounds(&self) -> RECT {
        RECT {
            left: self.x,
            top: self.y,
            right: self.x.saturating_add(self.width),
            bottom: self.y.saturating_add(self.height),
        }
    }

    fn set(&mut self, bounds: RECT) {
        (self.x, self.y) = (bounds.left, bounds.top);
        (self.width, self.height) = (bounds.right - bounds.left, bounds.bottom - bounds.top);
    }
}

fn file() -> PathBuf {
    startup::HOME.join("window.json")
}

/// A damaged file counts as none.
fn read(file: &Path) -> Place {
    fs::read(file).ok().and_then(|kept| serde_json::from_slice(&kept).ok()).unwrap_or_default()
}

/// What a screen has beside the taskbar; nothing for no screen.
fn work_area(screen: HMONITOR) -> RECT {
    let mut about = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    let _ = unsafe { GetMonitorInfoW(screen, &mut about) };
    about.rcWork
}

fn is_seen(bounds: &RECT, area: &RECT) -> bool {
    let mut seen = RECT::default();
    let _ = unsafe { IntersectRect(&mut seen, bounds, area) };
    seen.right - seen.left >= 200 && seen.bottom - seen.top >= 100
}

/// Three quarters of the main screen, in the middle of the screen with the mouse.
fn first(main: &RECT, here: &RECT) -> RECT {
    let (width, height) = ((main.right - main.left) * 3 / 4, (main.bottom - main.top) * 3 / 4);
    let left = here.left.max(here.left + (here.right - here.left - width) / 2);
    let top = here.top.max(here.top + (here.bottom - here.top - height) / 2);
    RECT { left, top, right: left + width, bottom: top + height }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: RECT = RECT { left: 0, top: 0, right: 1920, bottom: 1032 };

    #[test]
    fn reads_and_writes_the_file_of_the_versions_before() {
        let text = r#"{"X":-8,"Y":20,"Width":1200,"Height":800,"Maximized":true,"TrayHintShown":true}"#;
        let place: Place = serde_json::from_str(text).unwrap();
        assert_eq!(place.bounds(), RECT { left: -8, top: 20, right: 1192, bottom: 820 });
        assert!(place.maximized && place.tray_hint_shown);
        assert_eq!(serde_json::to_string(&place).unwrap(), text);
    }

    #[test]
    fn a_damaged_file_counts_as_none() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("window.json");
        assert_eq!(read(&file), Place::default());
        fs::write(&file, r#"{"X":1,"#).unwrap();
        assert_eq!(read(&file), Place::default());
    }

    #[test]
    fn a_place_counts_when_enough_of_it_is_on_a_screen() {
        let at = |left, top| RECT { left, top, right: left + 800, bottom: top + 600 };
        assert!(is_seen(&at(1720, 932), &SCREEN));
        assert!(!is_seen(&at(1721, 0), &SCREEN));
        assert!(!is_seen(&at(0, 933), &SCREEN));
        assert!(!is_seen(&RECT::default(), &SCREEN));
    }

    #[test]
    fn the_first_place_is_the_middle_of_the_screen_with_the_mouse() {
        assert_eq!(first(&SCREEN, &SCREEN), RECT { left: 240, top: 129, right: 1680, bottom: 903 });
        let small = RECT { left: 1920, top: 0, right: 3200, bottom: 720 };
        assert_eq!(first(&SCREEN, &small).left, 1920);
    }
}
