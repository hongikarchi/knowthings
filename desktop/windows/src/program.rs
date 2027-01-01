//! The program as a whole. All of it runs on the main thread, which waits for nothing but the browser view: what takes
//! time says `Told` when it is done.

use std::thread;
use std::time::Duration;

use serde_json::json;
use tao::event_loop::{EventLoop, EventLoopProxy};
use tao::platform::windows::{IconExtWindows, WindowBuilderExtWindows, WindowExtWindows};
use tao::window::{Icon, Theme, Window, WindowBuilder};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Gdi::{COLOR_3DFACE, GetSysColor};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, GWL_STYLE, GetSystemMetrics, GetWindowLongPtrW, GetWindowThreadProcessId, IsIconic, SM_CXSMICON,
    SW_RESTORE, SetForegroundWindow, SetWindowLongPtrW, ShowWindow, WS_VISIBLE,
};
use windows::core::w;

use crate::page::Page;
use crate::place::Place;
use crate::server::Server;
use crate::tray::Tray;
use crate::updates::{State, Updates};
use crate::{hook, startup};

pub const TITLE: &str = "알것";
const BUSY: &str = "답을 쓰는 중입니다. 끝난 뒤 다시 눌러 주세요.";

/// What reaches the main thread from elsewhere.
pub enum Told {
    Show,
    Settings,
    Startup,
    Update,
    Quit,
    /// The cross.
    Close,
    /// Where the window is now; None when it is maximized.
    Placed(Option<RECT>),
    /// The look of the taskbar or the screens changed.
    Look,
    Address(String),
    MayEnd(bool),
    ServerLost,
    /// The page goes to another address of the server, or loads again.
    PageLeaves,
    /// What the page sends (web/src/lib/reader-shell.ts).
    Page(String),
    CheckUpdates,
    Updates(State),
    /// The menu has said for long enough that the server is busy.
    BusyRead,
}

pub struct Program {
    window: Window,
    place: Place,
    page: Page,
    tray: Tray,
    /// None: it did not start, or it has ended.
    server: Option<Server>,
    /// It has said where it is.
    serves: bool,
    updates: Updates,
    /// The line about updates, and whether it can be pressed.
    line: (String, bool),
    startup: bool,
    opened: bool,
    /// The page runs and listens.
    page_ready: bool,
    settings_asked: bool,
    /// The server is asked whether the reader may end, for an update or for good.
    asking: Option<bool>,
    /// The reader ends, and a fetched version is put in place: with a new start or without one.
    applies: Option<bool>,
    tell: EventLoopProxy<Told>,
}

impl Program {
    pub fn new(events: &EventLoop<Told>, tell: &EventLoopProxy<Told>) -> Program {
        let small = unsafe { GetSystemMetrics(SM_CXSMICON) } as u32;
        let [red, green, blue, _] = unsafe { GetSysColor(COLOR_3DFACE) }.to_le_bytes();
        let window = WindowBuilder::new()
            .with_title(TITLE)
            .with_visible(false)
            .with_theme(Some(Theme::Light))
            .with_background_color((red, green, blue, 255))
            .with_window_icon(Icon::from_resource(1, Some((small, small).into())).ok())
            .with_taskbar_icon(Icon::from_resource(1, None).ok())
            .build(events)
            .expect("a window");
        hook::attach(handle(&window), tell);
        let place = Place::restore(handle(&window));
        window.set_maximized(place.maximized);

        let later = tell.clone();
        thread::spawn(move || {
            for wait in [60].into_iter().chain(std::iter::repeat(6 * 60 * 60)) {
                thread::sleep(Duration::from_secs(wait));
                let _ = later.send_event(Told::CheckUpdates);
            }
        });
        let mut program = Program {
            page: Page::new(&window, tell),
            window,
            place,
            tray: Tray::new(tell).expect("the icon in the notification area"),
            server: Server::start(tell).ok(),
            serves: false,
            updates: Updates::new(),
            line: Default::default(),
            startup: startup::is_on(),
            opened: false,
            page_ready: false,
            settings_asked: false,
            asking: None,
            applies: None,
            tell: tell.clone(),
        };
        program.tray.tick_startup(program.startup);
        program.say_update();
        if program.server.is_none() {
            program.page.fail();
        }
        program
    }

    /// Whether the program ends now.
    pub fn told(&mut self, told: Told) -> bool {
        match told {
            Told::Show => self.show(),
            Told::Settings => {
                self.settings_asked = true;
                self.show();
                self.post_state();
            }
            Told::Startup => self.set_startup(!self.startup),
            Told::Update => return self.update(),
            Told::Quit => return self.quit(false),
            Told::Close => self.close(),
            Told::Placed(bounds) => {
                self.place.follow(bounds);
                self.page.lay_out();
            }
            Told::Look => self.tray.look(),
            Told::Address(origin) => {
                self.serves = true;
                self.page.server_is_at(origin);
                if self.asking.is_some() {
                    self.ask_to_end();
                }
            }
            Told::MayEnd(may) => return self.answered(may),
            Told::ServerLost => {
                (self.server, self.page_ready) = (None, false);
                self.page.fail();
                return self.asking.is_some() && self.answered(true);
            }
            Told::PageLeaves => self.page_ready = false,
            Told::Page(said) => match said.as_str() {
                "state" => {
                    self.page_ready = true;
                    self.post_state();
                }
                "autostart-on" => self.set_startup(true),
                "autostart-off" => self.set_startup(false),
                "update-now" => return self.update(),
                _ => {}
            },
            Told::CheckUpdates => self.updates.check(&self.tell),
            Told::Updates(state) => {
                self.updates.state = state;
                self.say_update();
            }
            Told::BusyRead => {
                self.line = self.updates.line();
                self.say_line();
            }
        }
        false
    }

    fn show(&mut self) {
        self.window.set_visible(true);
        let window = handle(&self.window);
        unsafe {
            if IsIconic(window).as_bool() {
                // Windows brings it to the front with this, but not while the program has another window that counts as
                // visible. As it was before: maximized or not.
                show_helper(false);
                let _ = ShowWindow(window, SW_RESTORE);
                show_helper(true);
            }
            let _ = SetForegroundWindow(window);
        }
        if !self.opened {
            self.opened = true;
            self.page.open(&self.window);
        }
    }

    /// The reader goes on in the notification area.
    fn close(&mut self) {
        if !self.place.tray_hint_shown {
            let hint = "창을 닫아도 알림 영역에서 계속 실행됩니다. 끝내려면 알림 영역 메뉴의 종료를 누르세요.";
            self.place.tray_hint_shown = self.tray.notify(TITLE, hint, false);
        }
        self.place.keep();
        self.window.set_visible(false);
    }

    pub fn focused(&self) {
        self.page.focus();
    }

    fn post_state(&mut self) {
        if !self.page_ready {
            return;
        }
        let (label, enabled) = &self.line;
        self.page.post(&json!({
            "type": "state",
            "version": crate::updates::VERSION,
            "autostart": self.startup,
            "label": label,
            "enabled": enabled,
        }));
        if std::mem::take(&mut self.settings_asked) {
            self.page.post(&json!({ "type": "open-settings" }));
        }
    }

    fn set_startup(&mut self, on: bool) {
        if startup::set(on).is_ok() {
            self.startup = on;
        } else {
            self.tray.notify(TITLE, "PC를 켤 때 같이 켜기를 바꾸지 못했습니다.", true);
        }
        // The menu has ticked itself.
        self.tray.tick_startup(self.startup);
        self.post_state();
    }

    fn say_update(&mut self) {
        self.line = self.updates.line();
        if let State::Ready(next) = &self.updates.state {
            let text = format!("{} 버전을 설치할 수 있습니다. 종료하면 적용됩니다.", next.Version);
            self.tray.notify("알것 업데이트 준비됨", &text, false);
        }
        self.say_line();
    }

    fn say_line(&mut self) {
        self.tray.say_update(&self.line);
        self.post_state();
    }

    fn update(&mut self) -> bool {
        if let State::Ready(_) = self.updates.state {
            return self.quit(true);
        }
        self.updates.check(&self.tell);
        false
    }

    fn quit(&mut self, update: bool) -> bool {
        if self.asking.is_some() {
            return false;
        }
        self.asking = Some(update);
        if self.server.is_none() {
            return self.answered(true);
        }
        // One that is still starting is asked as soon as it has said where it is.
        if self.serves {
            self.ask_to_end();
        }
        false
    }

    fn ask_to_end(&mut self) {
        if let Some(server) = &mut self.server {
            server.ask_to_end();
        }
    }

    fn answered(&mut self, may: bool) -> bool {
        let Some(update) = self.asking.take() else { return false };
        if may {
            self.applies = Some(update);
            return true;
        }
        self.tray.notify(TITLE, BUSY, false);
        if update {
            self.line.0 = BUSY.into();
            self.say_line();
            let tell = self.tell.clone();
            thread::spawn(move || {
                thread::sleep(Duration::from_secs(5));
                let _ = tell.send_event(Told::BusyRead);
            });
        }
        false
    }

    /// The last that runs, also when Windows shuts down or another program closes the window.
    pub fn end(self) {
        if self.window.is_visible() {
            self.place.keep();
        }
        drop(self.tray);
        drop(self.page);
        if let Some(server) = self.server {
            server.end();
        }
        if let Some(restart) = self.applies {
            self.updates.apply(restart);
        }
    }
}

fn handle(window: &Window) -> HWND {
    HWND(window.hwnd() as *mut _)
}

/// The window without a size in which tao hears its events. It has to count as visible for some of them.
fn show_helper(shown: bool) {
    let mut last = None;
    while let Ok(one) = unsafe { FindWindowExW(None, last, w!("Tao Thread Event Target"), None) } {
        last = Some(one);
        unsafe {
            if GetWindowThreadProcessId(one, None) == GetCurrentThreadId() {
                let (style, visible) = (GetWindowLongPtrW(one, GWL_STYLE), WS_VISIBLE.0 as isize);
                SetWindowLongPtrW(one, GWL_STYLE, if shown { style | visible } else { style & !visible });
            }
        }
    }
}
