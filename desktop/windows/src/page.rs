//! The server's page in WebView2, and the text that stands in its place while there is none.

use std::cell::OnceCell;
use std::rc::Rc;

use serde_json::Value;
use tao::event_loop::EventLoopProxy;
use tao::platform::windows::WindowExtWindows;
use tao::window::Window;
use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    DEFAULT_GUI_FONT, DT_CALCRECT, DT_CENTER, DT_WORDBREAK, DrawTextW, GetDC, GetStockObject, ReleaseDC, SelectObject,
    UpdateWindow,
};
use windows::Win32::UI::Input::KeyboardAndMouse::SetFocus;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, GetClientRect, SW_HIDE, SW_SHOWNA, SWP_NOACTIVATE, SWP_NOZORDER, SendMessageW, SetWindowPos,
    SetWindowTextW, ShowWindow, WINDOW_EX_STYLE, WINDOW_STYLE, WM_SETFONT, WS_CHILD, WS_VISIBLE,
};
use windows::core::{HSTRING, w};
use wry::{NewWindowResponse, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows};

use crate::program::Told;
use crate::startup;

const OPENING: &str = "알것을 여는 중입니다…";
const NO_RUNTIME: &str = "Microsoft Edge WebView2 런타임을 설치한 뒤 알것을 다시 여세요.";
const FAILED: &str = "알것을 열 수 없습니다. 알림 영역에서 알것을 종료한 뒤 다시 여세요.";

pub struct Page {
    window: HWND,
    status: HWND,
    text: &'static str,
    view: Option<WebView>,
    /// The server's address, once it is known.
    origin: Rc<OnceCell<String>>,
    /// The page stands in the window, and not the text.
    shown: bool,
    failed: bool,
    tell: EventLoopProxy<Told>,
}

impl Page {
    pub fn new(window: &Window, tell: &EventLoopProxy<Told>) -> Page {
        let window = HWND(window.hwnd() as *mut _);
        const SS_CENTER: WINDOW_STYLE = WINDOW_STYLE(1);
        let style = WS_CHILD | WS_VISIBLE | SS_CENTER;
        let status = unsafe {
            let status = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                w!("STATIC"),
                None,
                style,
                0,
                0,
                0,
                0,
                Some(window),
                None,
                None,
                None,
            )
            .unwrap_or_default();
            let font = WPARAM(GetStockObject(DEFAULT_GUI_FONT).0 as usize);
            SendMessageW(status, WM_SETFONT, Some(font), Some(LPARAM(0)));
            status
        };
        let mut page = Page {
            window,
            status,
            text: "",
            view: None,
            origin: Rc::default(),
            shown: false,
            failed: false,
            tell: tell.clone(),
        };
        page.say(OPENING);
        page
    }

    /// Makes the view, when the window is opened for the first time. The server starts meanwhile.
    pub fn open(&mut self, window: &Window) {
        if self.failed {
            return;
        }
        let _ = unsafe { UpdateWindow(self.status) };
        if wry::webview_version().is_err() {
            return self.say(NO_RUNTIME);
        }
        let (origin, tell) = (self.origin.clone(), self.tell.clone());
        let (own, told) = (self.origin.clone(), self.tell.clone());
        let mut context = WebContext::new(Some(startup::HOME.join("webview")));
        let view = WebViewBuilder::new_with_web_context(&mut context)
            .with_visible(false)
            .with_focused(false)
            // As WebView2 has it by itself: wry would turn SmartScreen, the zoom and the swipe off.
            .with_additional_browser_args("")
            .with_hotkeys_zoom(true)
            .with_back_forward_navigation_gestures(true)
            .with_devtools(false)
            .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
            .with_navigation_handler(move |to| {
                let goes = is_of(origin.get(), &to);
                if goes {
                    let _ = tell.send_event(Told::PageLeaves);
                }
                goes
            })
            .with_ipc_handler(move |said| {
                if is_of(own.get(), &said.uri().to_string()) {
                    let _ = told.send_event(Told::Page(said.into_body()));
                }
            })
            .build(window);
        match view {
            Ok(view) => self.view = Some(view),
            Err(_) => return self.fail(),
        }
        self.go();
    }

    pub fn server_is_at(&mut self, origin: String) {
        let _ = self.origin.set(origin);
        self.go();
    }

    /// Once both the view and the server are there.
    fn go(&mut self) {
        if let (Some(view), Some(origin), false) = (&self.view, self.origin.get(), self.failed) {
            let _ = view.load_url(&format!("{origin}/"));
            let _ = unsafe { ShowWindow(self.status, SW_HIDE) };
            let _ = view.set_visible(true);
            self.shown = true;
        }
    }

    pub fn fail(&mut self) {
        (self.failed, self.shown) = (true, false);
        if let Some(view) = &self.view {
            let _ = view.set_visible(false);
        }
        self.say(FAILED);
        let _ = unsafe { ShowWindow(self.status, SW_SHOWNA) };
    }

    fn say(&mut self, text: &'static str) {
        self.text = text;
        let _ = unsafe { SetWindowTextW(self.status, &HSTRING::from(text)) };
        self.lay_out();
    }

    /// The text in the middle of the window. wry does the same for the view.
    pub fn lay_out(&self) {
        let mut text: Vec<u16> = self.text.encode_utf16().collect();
        unsafe {
            let mut window = RECT::default();
            let _ = GetClientRect(self.window, &mut window);
            let mut needs = window;
            let paper = GetDC(Some(self.status));
            SelectObject(paper, GetStockObject(DEFAULT_GUI_FONT));
            let height = DrawTextW(paper, &mut text, &mut needs, DT_CALCRECT | DT_CENTER | DT_WORDBREAK);
            ReleaseDC(Some(self.status), paper);
            let (top, flags) = ((window.bottom - height) / 2, SWP_NOZORDER | SWP_NOACTIVATE);
            let _ = SetWindowPos(self.status, None, 0, top, window.right, height, flags);
        }
    }

    /// The keyboard goes to the page. WebView2's own call for it does nothing while the window is not in front.
    pub fn focus(&self) {
        let mut around = HWND::default();
        if let (Some(view), true) = (&self.view, self.shown)
            && unsafe { view.controller().ParentWindow(&mut around) }.is_ok()
        {
            let _ = unsafe { SetFocus(Some(around)) };
        }
    }

    pub fn post(&self, what: &Value) {
        if let Some(view) = &self.view {
            let _ = unsafe { view.webview().PostWebMessageAsJson(&HSTRING::from(what.to_string())) };
        }
    }
}

fn is_of(origin: Option<&String>, address: &str) -> bool {
    origin.and_then(|origin| address.strip_prefix(origin.as_str())).is_some_and(|rest| rest.starts_with('/'))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_servers_own_pages_are_shown_and_heard() {
        let origin = "http://127.0.0.1:47190".to_owned();
        assert!(is_of(Some(&origin), "http://127.0.0.1:47190/"));
        assert!(is_of(Some(&origin), "http://127.0.0.1:47190/x?y=1"));
        for other in ["http://127.0.0.1:471900/", "http://127.0.0.1:47190@x.test/", "https://x.test/", "about:blank"] {
            assert!(!is_of(Some(&origin), other), "{other}");
        }
        assert!(!is_of(None, "http://127.0.0.1:47190/"));
    }
}
