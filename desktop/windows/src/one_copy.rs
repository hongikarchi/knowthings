//! One reader per user: a mutex, and two events through which a later start reaches the first one. An old and a new
//! version meet here during an update, so the names stay.

use std::thread;

use tao::event_loop::EventLoopProxy;
use windows::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError, HANDLE, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{CreateEventW, CreateMutexW, INFINITE, SetEvent, WaitForMultipleObjects};
use windows::core::HSTRING;

use crate::program::Told;
use crate::startup;

pub struct Signals {
    show: HANDLE,
    quit: HANDLE,
}

/// The signals to listen to when this start goes on. Otherwise it has told the reader that runs, if there is one.
pub fn first(quit: bool, background: bool) -> Option<Signals> {
    let name = format!(r"Local\{}", *startup::NAME);
    unsafe {
        let event = |end| CreateEventW(None, false, false, &HSTRING::from(format!("{name}{end}")));
        let signals = Signals { show: event(".Show").ok()?, quit: event(".Quit").ok()? };
        // Never closed: Windows does that when the program has ended.
        CreateMutexW(None, true, &HSTRING::from(&name)).ok()?;
        if GetLastError() == ERROR_ALREADY_EXISTS {
            if quit || !background {
                let _ = SetEvent(if quit { signals.quit } else { signals.show });
            }
            return None;
        }
        (!quit).then_some(signals)
    }
}

impl Signals {
    pub fn listen(self, tell: &EventLoopProxy<Told>) {
        let (signals, tell) = ([self.show, self.quit].map(|signal| signal.0 as usize), tell.clone());
        thread::spawn(move || {
            let signals = signals.map(|signal| HANDLE(signal as *mut _));
            loop {
                let heard = unsafe { WaitForMultipleObjects(&signals, false, INFINITE) };
                let _ = tell.send_event(if heard == WAIT_OBJECT_0 { Told::Show } else { Told::Quit });
            }
        });
    }
}
