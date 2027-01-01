//! Reads an address of the web as Windows does: through the proxy that the person or the office has set, and with the
//! certificates that Windows trusts.

use std::ffi::c_void;
use std::io::{self, Write};
use std::time::Duration;

use windows::Win32::Networking::WinHttp::{
    URL_COMPONENTS, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_FLAG_REFRESH, WINHTTP_FLAG_SECURE,
    WINHTTP_INTERNET_SCHEME_HTTPS, WINHTTP_OPEN_REQUEST_FLAGS, WINHTTP_OPTION_RECEIVE_RESPONSE_TIMEOUT,
    WINHTTP_QUERY_CONTENT_LENGTH, WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE, WinHttpCloseHandle,
    WinHttpConnect, WinHttpCrackUrl, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryHeaders, WinHttpReadData,
    WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption, WinHttpSetTimeouts,
};
use windows::core::{Error, HSTRING, PCWSTR, w};

/// Closes what WinHTTP has opened.
struct Handle(*mut c_void);

impl Handle {
    fn new(opened: *mut c_void) -> io::Result<Handle> {
        if opened.is_null() { Err(Error::from_thread().into()) } else { Ok(Handle(opened)) }
    }
}

impl Drop for Handle {
    fn drop(&mut self) {
        let _ = unsafe { WinHttpCloseHandle(self.0) };
    }
}

/// Writes what the address holds. An error when it is not there, when it ends too early, or when nothing comes for as
/// long as `silence`. A redirect is followed, but never from https to http.
pub fn get(address: &str, silence: Duration, to: &mut dyn Write) -> io::Result<()> {
    let address = HSTRING::from(address);
    let mut parts = URL_COMPONENTS {
        dwStructSize: size_of::<URL_COMPONENTS>() as u32,
        dwHostNameLength: u32::MAX,
        dwUrlPathLength: u32::MAX,
        ..Default::default()
    };
    unsafe { WinHttpCrackUrl(&address, 0, &mut parts) }.map_err(io::Error::from)?;
    let host = unsafe { std::slice::from_raw_parts(parts.lpszHostName.0, parts.dwHostNameLength as usize) };
    let host = HSTRING::from_wide(host);
    let secure = parts.nScheme == WINHTTP_INTERNET_SCHEME_HTTPS;
    // No old answer of a proxy.
    let flags = WINHTTP_FLAG_REFRESH | if secure { WINHTTP_FLAG_SECURE } else { WINHTTP_OPEN_REQUEST_FLAGS(0) };
    let wait = silence.as_millis() as i32;
    unsafe {
        let access = WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY;
        let session = Handle::new(WinHttpOpen(w!("Velopack"), access, PCWSTR::null(), PCWSTR::null(), 0))?;
        WinHttpSetTimeouts(session.0, wait, wait, wait, wait)?;
        WinHttpSetOption(Some(session.0), WINHTTP_OPTION_RECEIVE_RESPONSE_TIMEOUT, Some(&wait.to_ne_bytes()))?;
        let server = Handle::new(WinHttpConnect(session.0, &host, parts.nPort, 0))?;
        let path = PCWSTR(parts.lpszUrlPath.0);
        let request = Handle::new(WinHttpOpenRequest(
            server.0,
            w!("GET"),
            path,
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            flags,
        ))?;
        WinHttpSendRequest(request.0, None, None, 0, 0, 0)?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut())?;

        let status = number(&request, WINHTTP_QUERY_STATUS_CODE)?;
        if status != 200 {
            return Err(io::Error::other(format!("status {status}")));
        }
        // WinHTTP takes a lost connection for the end.
        let length = number(&request, WINHTTP_QUERY_CONTENT_LENGTH).ok();
        let (mut piece, mut got) = (vec![0; 64 * 1024], 0);
        loop {
            let mut read = 0;
            WinHttpReadData(request.0, piece.as_mut_ptr().cast(), piece.len() as u32, &mut read)?;
            if read == 0 {
                let whole = length.is_none_or(|length| length == got);
                return if whole { Ok(()) } else { Err(io::ErrorKind::UnexpectedEof.into()) };
            }
            to.write_all(&piece[..read as usize])?;
            got += read;
        }
    }
}

/// A number in the head of the answer.
fn number(request: &Handle, which: u32) -> windows::core::Result<u32> {
    let (mut number, mut size) = (0_u32, 4);
    let (which, to) = (which | WINHTTP_QUERY_FLAG_NUMBER, (&raw mut number).cast());
    unsafe {
        WinHttpQueryHeaders(request.0, which, PCWSTR::null(), Some(to), &mut size, std::ptr::null_mut())?;
    }
    Ok(number)
}

#[cfg(test)]
pub mod tests {
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;
    use std::thread;

    use super::*;

    /// A server on this PC that gives each request the next of the answers, and then returns what it was asked.
    pub fn serve(answers: Vec<Vec<u8>>) -> (String, thread::JoinHandle<Vec<String>>) {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", server.local_addr().unwrap());
        let asked = thread::spawn(move || {
            let answer = |answer: Vec<u8>| {
                let (mut caller, _) = server.accept().unwrap();
                let lines = BufReader::new(caller.try_clone().unwrap()).lines().map(Result::unwrap);
                let request: Vec<String> = lines.take_while(|line| !line.is_empty()).collect();
                caller.write_all(&answer).unwrap();
                // An answer that stalls: nothing more comes, and no end.
                if answer.ends_with(b"...") {
                    std::mem::forget(caller);
                }
                request.join("\n")
            };
            answers.into_iter().map(answer).collect()
        });
        (address, asked)
    }

    pub fn answer(head: &str, body: &[u8]) -> Vec<u8> {
        let length = body.len();
        [format!("HTTP/1.1 {head}\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n").as_bytes(), body].concat()
    }

    fn read(address: &str) -> io::Result<Vec<u8>> {
        let mut read = Vec::new();
        get(address, Duration::from_secs(1), &mut read).map(|()| read)
    }

    #[test]
    fn reads_all_of_it_and_no_old_copy() {
        let body = vec![7; 300_000];
        let (address, asked) = serve(vec![answer("200 OK", &body)]);
        assert_eq!(read(&format!("{address}/a/b.json?c=1")).unwrap(), body);
        let asked = asked.join().unwrap().remove(0);
        assert!(asked.starts_with("GET /a/b.json?c=1 HTTP/1.1"), "{asked}");
        assert!(asked.to_lowercase().contains("no-cache"), "{asked}");
    }

    #[test]
    fn follows_a_redirect() {
        let (address, asked) = serve(vec![answer("302 Found\r\nLocation: /there", b""), answer("200 OK", b"here")]);
        assert_eq!(read(&address).unwrap(), b"here");
        assert!(asked.join().unwrap()[1].starts_with("GET /there "));
    }

    #[test]
    fn a_status_that_is_not_200_is_an_error() {
        for status in ["404 Not Found", "500 Oh", "204 No Content", "407 Proxy Authentication Required"] {
            let (address, _) = serve(vec![answer(status, b"")]);
            assert!(read(&address).is_err(), "{status}");
        }
    }

    #[test]
    fn what_ends_too_early_is_an_error() {
        let (address, _) =
            serve(vec![b"HTTP/1.1 200 OK\r\nContent-Length: 10\r\nConnection: close\r\n\r\nhalf".into()]);
        assert!(read(&address).is_err());
    }

    #[test]
    fn a_body_that_stalls_is_an_error() {
        let (address, _) = serve(vec![b"HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\n...".into()]);
        assert!(read(&address).is_err());
    }

    #[test]
    fn a_head_that_stalls_is_an_error() {
        let (address, _) = serve(vec![b"HTTP/1.1 200 OK\r\nX: ...".into()]);
        assert!(read(&address).is_err());
    }
}
