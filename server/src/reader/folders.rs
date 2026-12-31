//! The folder that publishes, as the settings name it: one or more addresses of the same folder, with `;` between.

use crate::shared::names::{is_space, valid_part, valid_server};

pub fn addresses(value: &str) -> impl Iterator<Item = &str> {
    value.split(';').map(|address| address.trim_matches(is_space))
}

/// Whether each address is a folder of a share or of a drive.
pub fn valid_folders(value: &str) -> bool {
    addresses(value).all(|address| {
        let address = address.replace('/', "\\");
        let (share, folders) = match address.strip_prefix(r"\\") {
            Some(share) => (true, share),
            None => match address.as_bytes() {
                [drive, b':', b'\\', ..] if drive.is_ascii_alphabetic() => (false, &address[3..]),
                _ => return false,
            },
        };
        let parts: Vec<&str> = folders.strip_suffix('\\').unwrap_or(folders).split('\\').collect();
        (!share || parts.len() > 1 && valid_server(parts[0])) && parts.into_iter().all(valid_part)
    })
}

/// Whether the addresses can be built into the program for every PC: no local drive, no share alone, nobody's own folder.
pub fn packed_folders(value: &str) -> bool {
    let fits = |address: &str| {
        let address = address.replace('/', "\\").to_lowercase();
        let parts: Vec<&str> = address.split('\\').filter(|part| !part.is_empty()).collect();
        !address.ends_with('\\')
            && parts[0] != "c:"
            && (!address.starts_with('\\') || parts.len() > 2)
            && !parts.iter().any(|part| matches!(*part, "users" | "documents and settings"))
    };
    valid_folders(value) && addresses(value).all(fits)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_address_is_a_folder_of_a_share_or_a_drive() {
        let name = r"\\example-host\share\data";
        assert!(valid_folders(&format!(r"{name}; \\192.0.2.1\share\data; Z:\data; c:/data/")));
        assert!(packed_folders(&format!(r"{name}; \\192.0.2.1\share\data; Z:\data")));
        for bad in ["", "relative", "Z:folder", "Z:\\", r"\\other", r"\\?\C:\data", r"Z:\..\data"] {
            assert!(!valid_folders(&format!("{name};{bad}")), "{bad}");
            assert!(!packed_folders(&format!("{name};{bad}")), "{bad}");
        }
        for own in [r"C:\data", r"Z:\data\", r"\\example-host\share", r"Z:\Users\sample\test"] {
            assert!(valid_folders(own) && !packed_folders(own), "{own}");
        }
    }
}
