//! What tao does not pass on, or does in its own way.

use tao::event_loop::EventLoopProxy;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowRect, IsIconic, IsWindowVisible, IsZoomed, SC_CLOSE, WM_DISPLAYCHANGE, WM_DPICHANGED, WM_SETTINGCHANGE,
    WM_SYSCOMMAND, WM_WINDOWPOSCHANGED,
};

use crate::program::Told;

pub fn attach(window: HWND, tell: &EventLoopProxy<Told>) {
    // Lives as long as the program.
    let tell = Box::leak(Box::new(tell.clone()));
    let _ = unsafe { SetWindowSubclass(window, Some(hear), 1, &raw const *tell as usize) };
}

unsafe extern "system" fn hear(
    window: HWND,
    message: u32,
    wide: WPARAM,
    long: LPARAM,
    _: usize,
    tell: usize,
) -> LRESULT {
    let tell = unsafe { &*(tell as *const EventLoopProxy<Told>) };
    match message {
        // The cross and Alt+F4. A WM_CLOSE alone comes from another program.
        WM_SYSCOMMAND if wide.0 & 0xFFF0 == SC_CLOSE as usize => {
            let _ = tell.send_event(Told::Close);
            return LRESULT(0);
        }
        // tao would resize the window for the new scale, also while the kept place is put back.
        WM_DPICHANGED => return LRESULT(0),
        WM_SETTINGCHANGE | WM_DISPLAYCHANGE => {
            let _ = tell.send_event(Told::Look);
        }
        // As it is now: tao tells it later, when the window may already be maximized.
        WM_WINDOWPOSCHANGED => unsafe {
            if IsWindowVisible(window).as_bool() && !IsIconic(window).as_bool() {
                let mut bounds = RECT::default();
                let _ = GetWindowRect(window, &mut bounds);
                let _ = tell.send_event(Told::Placed((!IsZoomed(window).as_bool()).then_some(bounds)));
            }
        },
        _ => {}
    }
    unsafe { DefSubclassProc(window, message, wide, long) }
}
