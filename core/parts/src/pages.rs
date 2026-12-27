//! The catalogue as SQLite reads it: page by page from the store, or from the file server while it is
//! not there yet.

use std::cell::RefCell;
use std::ffi::{CStr, c_char, c_int, c_void};
use std::sync::{Arc, LazyLock, Mutex};

use anyhow::{Error, Result, ensure};
use rusqlite::{Connection, OpenFlags, ffi};

use crate::store::View;

const VFS: &CStr = c"parts";

pub struct Catalogue {
    db: Connection,
    fault: Fault,
}

/// Why the last read failed. SQLite passes on no more than that it did.
type Fault = Arc<Mutex<Option<Error>>>;

fn reason(fault: &Fault, error: Error) -> Error {
    fault.lock().unwrap().take().unwrap_or(error)
}

struct Pages {
    view: View,
    part: usize,
    fault: Fault,
}

thread_local! {
    /// What the next file opened in this thread reads from.
    static NEXT: RefCell<Option<Pages>> = const { RefCell::new(None) };
}

impl Catalogue {
    pub fn open(view: &View) -> Result<Catalogue> {
        static READY: LazyLock<c_int> = LazyLock::new(register);
        ensure!(*READY == ffi::SQLITE_OK, "SQLite takes no file system");
        let fault = Fault::default();
        NEXT.set(Some(Pages { view: view.clone(), part: view.version().part("catalogue")?, fault: fault.clone() }));
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_URI | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let open = || -> rusqlite::Result<Connection> {
            let db = Connection::open_with_flags_and_vfs("file:catalogue?immutable=1", flags, VFS)?;
            db.execute_batch("PRAGMA temp_store = MEMORY")?;
            Ok(db)
        };
        let db = open().map_err(|e| reason(&fault, e.into()))?;
        Ok(Catalogue { db, fault })
    }

    pub fn ask<T>(&self, ask: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
        ask(&self.db).map_err(|e| reason(&self.fault, e))
    }
}

/// An open file as SQLite holds it.
#[repr(C)]
struct File {
    base: ffi::sqlite3_file,
    pages: *const Pages,
}

fn register() -> c_int {
    // SAFETY: the system's own table, whose clock and random numbers need nothing of it, with this
    // module's functions for files. It lives as long as the program.
    unsafe {
        let mut vfs = *ffi::sqlite3_vfs_find(std::ptr::null());
        vfs.szOsFile = size_of::<File>() as c_int;
        vfs.pNext = std::ptr::null_mut();
        vfs.zName = VFS.as_ptr();
        vfs.xOpen = Some(open);
        vfs.xDelete = Some(delete);
        vfs.xAccess = Some(access);
        vfs.xFullPathname = Some(full_name);
        ffi::sqlite3_vfs_register(Box::leak(Box::new(vfs)), 0)
    }
}

static METHODS: ffi::sqlite3_io_methods = ffi::sqlite3_io_methods {
    iVersion: 1,
    xClose: Some(close),
    xRead: Some(read),
    xWrite: Some(write),
    xTruncate: Some(truncate),
    xSync: Some(number),
    xFileSize: Some(size),
    xLock: Some(number),
    xUnlock: Some(number),
    xCheckReservedLock: Some(reserved),
    xFileControl: Some(control),
    xSectorSize: Some(sector),
    xDeviceCharacteristics: Some(device),
    xShmMap: None,
    xShmLock: None,
    xShmBarrier: None,
    xShmUnmap: None,
    xFetch: None,
    xUnfetch: None,
};

unsafe extern "C" fn open(_: *mut ffi::sqlite3_vfs, _: *const c_char, file: *mut ffi::sqlite3_file, _: c_int, out: *mut c_int) -> c_int {
    let file = file.cast::<File>();
    // SAFETY: SQLite gives `szOsFile` bytes for the file, and room for the flags or none.
    unsafe {
        (*file).base.pMethods = std::ptr::null();
        let Some(pages) = NEXT.take() else { return ffi::SQLITE_CANTOPEN };
        (*file).pages = Box::into_raw(Box::new(pages));
        (*file).base.pMethods = &METHODS;
        if !out.is_null() {
            *out = ffi::SQLITE_OPEN_READONLY;
        }
    }
    ffi::SQLITE_OK
}

unsafe extern "C" fn close(file: *mut ffi::sqlite3_file) -> c_int {
    // SAFETY: `open` made it, and SQLite closes a file once.
    drop(unsafe { Box::from_raw((*file.cast::<File>()).pages.cast_mut()) });
    ffi::SQLITE_OK
}

unsafe extern "C" fn read(file: *mut ffi::sqlite3_file, to: *mut c_void, bytes: c_int, at: i64) -> c_int {
    // SAFETY: `open` made the file, and SQLite gives room for as many bytes as it asks for.
    let (pages, to) = unsafe { (&*(*file.cast::<File>()).pages, std::slice::from_raw_parts_mut(to.cast::<u8>(), bytes as usize)) };
    let end = pages.view.version().head.parts[pages.part].bytes;
    let there = to.len().min(end.saturating_sub(at as u64) as usize);
    let (bytes, rest) = to.split_at_mut(there);
    match pages.view.bytes(pages.part, at as u64..at as u64 + there as u64) {
        Ok(found) => bytes.copy_from_slice(&found),
        Err(e) => {
            *pages.fault.lock().unwrap() = Some(e);
            return ffi::SQLITE_IOERR_READ;
        }
    }
    rest.fill(0);
    if rest.is_empty() { ffi::SQLITE_OK } else { ffi::SQLITE_IOERR_SHORT_READ }
}

unsafe extern "C" fn size(file: *mut ffi::sqlite3_file, out: *mut i64) -> c_int {
    // SAFETY: `open` made the file, and there is room for one number.
    unsafe {
        let pages = &*(*file.cast::<File>()).pages;
        *out = pages.view.version().head.parts[pages.part].bytes as i64;
    }
    ffi::SQLITE_OK
}

unsafe extern "C" fn write(_: *mut ffi::sqlite3_file, _: *const c_void, _: c_int, _: i64) -> c_int {
    ffi::SQLITE_READONLY
}

unsafe extern "C" fn truncate(_: *mut ffi::sqlite3_file, _: i64) -> c_int {
    ffi::SQLITE_READONLY
}

unsafe extern "C" fn number(_: *mut ffi::sqlite3_file, _: c_int) -> c_int {
    ffi::SQLITE_OK
}

unsafe extern "C" fn reserved(_: *mut ffi::sqlite3_file, out: *mut c_int) -> c_int {
    // SAFETY: there is room for one number.
    unsafe { *out = 0 };
    ffi::SQLITE_OK
}

unsafe extern "C" fn control(_: *mut ffi::sqlite3_file, _: c_int, _: *mut c_void) -> c_int {
    ffi::SQLITE_NOTFOUND
}

unsafe extern "C" fn sector(_: *mut ffi::sqlite3_file) -> c_int {
    4096
}

unsafe extern "C" fn device(_: *mut ffi::sqlite3_file) -> c_int {
    ffi::SQLITE_IOCAP_IMMUTABLE
}

unsafe extern "C" fn delete(_: *mut ffi::sqlite3_vfs, _: *const c_char, _: c_int) -> c_int {
    ffi::SQLITE_READONLY
}

/// No journal and no other file stands beside it.
unsafe extern "C" fn access(_: *mut ffi::sqlite3_vfs, _: *const c_char, _: c_int, out: *mut c_int) -> c_int {
    // SAFETY: there is room for one number.
    unsafe { *out = 0 };
    ffi::SQLITE_OK
}

unsafe extern "C" fn full_name(_: *mut ffi::sqlite3_vfs, name: *const c_char, room: c_int, out: *mut c_char) -> c_int {
    // SAFETY: a name that ends in zero, and `room` bytes for it.
    unsafe {
        let name = CStr::from_ptr(name).to_bytes_with_nul();
        if name.len() > room as usize {
            return ffi::SQLITE_CANTOPEN;
        }
        std::ptr::copy_nonoverlapping(name.as_ptr().cast(), out, name.len());
    }
    ffi::SQLITE_OK
}
