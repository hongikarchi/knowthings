//! The reader's window: starts the server, shows its page, stays in the notification area when it is closed, and
//! updates the program (docs/adr/ADR-023-window-in-rust.md).
#![cfg_attr(not(test), windows_subsystem = "windows")]

mod fetch;
mod hook;
mod one_copy;
mod page;
mod place;
mod program;
mod server;
mod startup;
mod tray;
mod updates;

use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use velopack::VelopackApp;

use program::{Program, Told};

fn main() {
    // Even a second start or --quit must go through the running server's guard, so nothing is applied here.
    VelopackApp::build()
        .set_auto_apply_on_startup(false)
        .on_before_uninstall_fast_callback(|_| drop(startup::set(false)))
        .on_after_update_fast_callback(|_| startup::refresh_icons())
        .run();
    let asked = |name: &str| std::env::args().skip(1).any(|argument| argument == name);
    let background = asked(startup::BACKGROUND);
    let Some(signals) = one_copy::first(asked("--quit"), background) else {
        return;
    };

    let events = EventLoopBuilder::<Told>::with_user_event().build();
    let tell = events.create_proxy();
    let mut program = Some(Program::new(&events, &tell));
    signals.listen(&tell);
    if !background {
        let _ = tell.send_event(Told::Show);
    }
    events.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        if let Event::LoopDestroyed = event {
            // The last that runs, also when Windows shuts down.
            if let Some(program) = program.take() {
                program.end();
            }
            return;
        }
        let Some(program) = &mut program else { return };
        let ends = match event {
            Event::UserEvent(told) => program.told(told),
            Event::WindowEvent { event, .. } => match event {
                // Not the cross, which is Told::Close: another program asks the reader to end.
                WindowEvent::CloseRequested => true,
                WindowEvent::Focused(true) => {
                    program.focused();
                    false
                }
                _ => false,
            },
            _ => false,
        };
        if ends {
            *flow = ControlFlow::Exit;
        }
    });
}
