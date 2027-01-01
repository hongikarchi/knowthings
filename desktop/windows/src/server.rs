//! The server, a hidden child process. Its first line of output is the address of the page. Every line it is sent
//! after the first asks whether the reader may end.

use std::io::{self, BufRead, BufReader, Write};
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::os::windows::process::CommandExt;
use std::process::{ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::Duration;

use tao::event_loop::EventLoopProxy;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation, SetInformationJobObject,
};
use windows::Win32::System::Threading::CREATE_NO_WINDOW;

use crate::program::Told;

pub struct Server {
    input: ChildStdin,
    ended: Receiver<()>,
    /// Gives the server and all its descendants one lifetime, even when the window crashes.
    _job: OwnedHandle,
}

impl Server {
    pub fn start(tell: &EventLoopProxy<Told>) -> io::Result<Server> {
        let folder = std::env::current_exe()?.with_file_name("program");
        let job = job()?;
        let mut child = Command::new(folder.join("server.exe"))
            .current_dir(&folder)
            .creation_flags(CREATE_NO_WINDOW.0)
            .env_remove("NODE_OPTIONS")
            .env_remove("NODE_PATH")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        if let Err(fault) =
            unsafe { AssignProcessToJobObject(HANDLE(job.as_raw_handle()), HANDLE(child.as_raw_handle())) }
        {
            let _ = child.kill();
            return Err(fault.into());
        }
        let (mut input, output) = (child.stdin.take().expect("piped"), child.stdout.take().expect("piped"));
        // The server starts nothing of its own before it has this line.
        let _ = input.write_all(b"\n");

        let told = tell.clone();
        thread::spawn(move || {
            let mut lines = BufReader::new(output).lines().map_while(Result::ok);
            let Some(address) = lines.next() else { return };
            let _ = told.send_event(if is_address(&address) { Told::Address(address) } else { Told::ServerLost });
            for line in lines {
                let _ = told.send_event(Told::MayEnd(line == "ok"));
            }
        });
        let (end, ended) = mpsc::channel();
        let told = tell.clone();
        thread::spawn(move || {
            let _ = child.wait();
            let _ = end.send(());
            let _ = told.send_event(Told::ServerLost);
        });
        Ok(Server { input, ended, _job: job })
    }

    /// The server looks for work and takes no more of it in one turn. `Told::MayEnd` is its answer.
    pub fn ask_to_end(&mut self) {
        let _ = self.input.write_all(b"\n");
    }

    /// Closing its input ends the server. What still runs after three seconds ends with the job.
    pub fn end(self) {
        drop(self.input);
        let _ = self.ended.recv_timeout(Duration::from_secs(3));
    }
}

fn job() -> windows::core::Result<OwnedHandle> {
    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    unsafe {
        let job = OwnedHandle::from_raw_handle(CreateJobObjectW(None, None)?.0);
        SetInformationJobObject(
            HANDLE(job.as_raw_handle()),
            JobObjectExtendedLimitInformation,
            (&raw const limits).cast(),
            size_of_val(&limits) as u32,
        )?;
        Ok(job)
    }
}

fn is_address(line: &str) -> bool {
    let port = line.strip_prefix("http://127.0.0.1:");
    port.is_some_and(|port| !port.is_empty() && port.bytes().all(|digit| digit.is_ascii_digit()))
}

#[cfg(test)]
mod tests {
    #[test]
    fn takes_only_an_address_of_this_pc() {
        assert!(super::is_address("http://127.0.0.1:47190"));
        for other in
            ["", "ok", "http://127.0.0.1:", "http://127.0.0.1:47190/", "http://127.0.0.1:1@x", "https://127.0.0.1:1"]
        {
            assert!(!super::is_address(other), "{other}");
        }
    }
}
