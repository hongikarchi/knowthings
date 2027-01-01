//! The icon in the notification area, its menu, and the notices beside it.

use std::sync::Arc;

use tao::event_loop::EventLoopProxy;
use tray_icon::menu::{CheckMenuItem, ContextMenu, IsMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem};
use tray_icon::{Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconAttributes, TrayIconEvent};
use windows::Win32::Foundation::{ERROR_SUCCESS, HWND};
use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RegGetValueW};
use windows::Win32::UI::Shell::{NIF_INFO, NIIF_INFO, NIIF_WARNING, NIM_MODIFY, NOTIFYICONDATAW, Shell_NotifyIconW};
use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, HMENU, SM_CXSMICON, SetMenuDefaultItem};
use windows::core::w;

use crate::program::{TITLE, Told};

pub struct Tray {
    icon: TrayIcon,
    startup: CheckMenuItem,
    update: MenuItem,
}

impl Tray {
    pub fn new(tell: &EventLoopProxy<Told>) -> tray_icon::Result<Tray> {
        let item = |id, text| MenuItem::with_id(id, text, true, None);
        let startup = CheckMenuItem::with_id("startup", "PC를 켤 때 같이 켜기", true, false, None);
        let update = item("update", "");
        let line = PredefinedMenuItem::separator;
        let items: [&dyn IsMenuItem; 8] = [
            &item("show", "알것 열기"),
            &item("settings", "설정"),
            &line(),
            &startup,
            &line(),
            &update,
            &line(),
            &item("quit", "종료"),
        ];
        let menu = Menu::with_items(&items).map_err(|fault| std::io::Error::other(fault.to_string()))?;
        // Bold
        let _ = unsafe { SetMenuDefaultItem(HMENU(menu.hpopupmenu() as *mut _), 0, 1) };

        let told = tell.clone();
        MenuEvent::set_event_handler(Some(Arc::new(move |pressed: MenuEvent| {
            let _ = told.send_event(match pressed.id.0.as_str() {
                "show" => Told::Show,
                "settings" => Told::Settings,
                "startup" => Told::Startup,
                "update" => Told::Update,
                "quit" => Told::Quit,
                _ => return,
            });
        })));
        let told = tell.clone();
        TrayIconEvent::set_event_handler(Some(move |event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                let _ = told.send_event(Told::Show);
            }
        }));
        let attributes = TrayIconAttributes {
            tooltip: Some(TITLE.into()),
            icon: picture(),
            menu: Some(Box::new(menu)),
            menu_on_left_click: false,
            ..Default::default()
        };
        // Through the builder the icon would get the number 2 (ADR-023).
        Ok(Tray { icon: TrayIcon::with_id("reader", attributes)?, startup, update })
    }

    /// The icon that fits the taskbar's colour and the scale.
    pub fn look(&self) {
        let _ = self.icon.set_icon(picture());
    }

    pub fn tick_startup(&self, on: bool) {
        self.startup.set_checked(on);
    }

    pub fn say_update(&self, (text, enabled): &(String, bool)) {
        self.update.set_text(text);
        self.update.set_enabled(*enabled);
    }

    /// Whether Windows took the notice.
    pub fn notify(&self, title: &str, text: &str, warns: bool) -> bool {
        let mut notice = NOTIFYICONDATAW {
            cbSize: size_of::<NOTIFYICONDATAW>() as u32,
            hWnd: HWND(self.icon.window_handle().cast()),
            uID: 1,
            uFlags: NIF_INFO,
            dwInfoFlags: if warns { NIIF_WARNING } else { NIIF_INFO },
            ..Default::default()
        };
        copy(title, &mut notice.szInfoTitle);
        copy(text, &mut notice.szInfo);
        unsafe { Shell_NotifyIconW(NIM_MODIFY, &notice) }.as_bool()
    }
}

/// As much as fits, and a zero.
fn copy(text: &str, to: &mut [u16]) {
    let room = to.len() - 1;
    for (to, unit) in to[..room].iter_mut().zip(text.encode_utf16()) {
        *to = unit;
    }
}

fn picture() -> Option<Icon> {
    let (mut light, mut size) = (0_u32, 4);
    let key = w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
    let (to, room) = ((&raw mut light).cast(), &raw mut size);
    let read = unsafe {
        RegGetValueW(HKEY_CURRENT_USER, key, w!("SystemUsesLightTheme"), RRF_RT_REG_DWORD, None, Some(to), Some(room))
    };
    let resource = if read == ERROR_SUCCESS && light == 1 { 3 } else { 2 };
    let side = side(unsafe { GetSystemMetrics(SM_CXSMICON) });
    Icon::from_resource(resource, Some((side, side))).ok()
}

/// The sizes that the icon files hold.
fn side(wanted: i32) -> u32 {
    match wanted {
        ..=16 => 16,
        17..=20 => 20,
        21..=24 => 24,
        _ => 32,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_icon_has_a_size_of_its_file() {
        assert_eq!([12, 16, 18, 20, 24, 28, 32, 48].map(side), [16, 16, 20, 20, 24, 32, 32, 32]);
    }

    #[test]
    fn a_text_that_is_too_long_is_cut() {
        let mut to = [7; 3];
        copy("알것", &mut to);
        assert_eq!(to[..2], "알것".encode_utf16().collect::<Vec<_>>());
        let mut to = [0; 2];
        copy("알것", &mut to);
        assert_eq!(to[1], 0);
    }
}
