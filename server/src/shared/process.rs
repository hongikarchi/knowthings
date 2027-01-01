//! The programs that this one starts: without a window, and gone when this one is, however it ended. What they start in
//! their turn, such as the program that shows an original, lives on.

use std::ffi::OsStr;
use std::io;
use std::mem::size_of;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::process::{Output, Stdio};
use std::ptr::null;
use std::sync::LazyLock;
use std::time::Duration;

use tokio::process::{Child, Command};
use tokio::time::timeout;
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_BREAKAWAY_OK,
    JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
    SetInformationJobObject,
};
use windows_sys::Win32::System::Threading::CREATE_NO_WINDOW;

/// Windows ends what is in it when this program's last handle is closed.
static JOB: LazyLock<io::Result<OwnedHandle>> = LazyLock::new(|| {
    // SAFETY: default attributes, unnamed job. Only the returned owner closes it.
    let handle = unsafe { CreateJobObjectW(null(), null()) };
    if handle.is_null() {
        return Err(io::Error::last_os_error());
    }
    let job = unsafe { OwnedHandle::from_raw_handle(handle) };
    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        | JOB_OBJECT_LIMIT_BREAKAWAY_OK
        | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK
        | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION;
    let size = size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32;
    // SAFETY: the structure is the one this class of information has, and lives through the call.
    let set =
        unsafe { SetInformationJobObject(handle, JobObjectExtendedLimitInformation, (&raw const limits).cast(), size) };
    if set == 0 { Err(io::Error::last_os_error()) } else { Ok(job) }
});

pub fn command(program: impl AsRef<OsStr>) -> Command {
    let mut command = Command::new(program);
    command.creation_flags(CREATE_NO_WINDOW).kill_on_drop(true).stdin(Stdio::null());
    command
}

pub fn start(command: &mut Command) -> io::Result<Child> {
    let child = command.spawn()?;
    if let (Ok(job), Some(process)) = (&*JOB, child.raw_handle()) {
        // SAFETY: both handles are open during the call. Where Windows refuses, the program still runs.
        unsafe { AssignProcessToJobObject(job.as_raw_handle(), process) };
    }
    Ok(child)
}

/// Why a program gave no answer.
#[derive(Debug, PartialEq)]
pub enum Failed {
    Missing,
    Late,
    Refused,
}

/// Runs a program to its end and gives what it printed.
pub async fn output(command: &mut Command, limit: Duration) -> Result<String, Failed> {
    let child = start(command.stdout(Stdio::piped()).stderr(Stdio::piped())).map_err(|error| match error.kind() {
        io::ErrorKind::NotFound => Failed::Missing,
        _ => Failed::Refused,
    })?;
    let ended = timeout(limit, child.wait_with_output()).await.map_err(|_| Failed::Late)?;
    match ended {
        Ok(Output { status, stdout, .. }) if status.success() => Ok(String::from_utf8_lossy(&stdout).into_owned()),
        _ => Err(Failed::Refused),
    }
}
