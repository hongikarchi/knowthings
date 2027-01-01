//! Looks for a newer version, fetches it, and has Velopack put it in place after the reader has ended.

use std::io::Write;
use std::path::Path;
use std::sync::mpsc::Sender;
use std::time::Duration;
use std::{env, fs, thread};

use tao::event_loop::EventLoopProxy;
use velopack::bundle::Manifest;
use velopack::sources::{FileSource, UpdateSource};
use velopack::{Error, UpdateCheck, UpdateManager, VelopackAsset, VelopackAssetFeed};

use crate::fetch;
use crate::program::Told;

pub const VERSION: &str = env!("KNOWTHINGS_VERSION");
const RELEASES: &str = "https://github.com/hongikarchi/knowthings/releases";
/// A firewall may look through the whole package before it passes on the first of it.
const SILENCE: Duration = Duration::from_secs(5 * 60);

pub enum State {
    Idle,
    Checking,
    Downloading(String),
    Ready(VelopackAsset),
    Current,
    Error,
    /// This copy is not installed.
    Unavailable,
}

pub struct Updates {
    manager: Option<UpdateManager>,
    pub state: State,
}

impl Updates {
    pub fn new() -> Updates {
        let manager = UpdateManager::new_boxed(source(), None, None).ok();
        let state = match &manager {
            None => State::Unavailable,
            Some(manager) => manager.get_update_pending_restart().map_or(State::Idle, State::Ready),
        };
        Updates { manager, state }
    }

    /// What the menu and the page say of it, and whether it can be pressed.
    pub fn line(&self) -> (String, bool) {
        match &self.state {
            State::Idle => ("업데이트 확인".into(), true),
            State::Checking => ("업데이트 확인 중…".into(), false),
            State::Downloading(version) => (format!("업데이트 받는 중 ({version})…"), false),
            State::Ready(next) => (format!("업데이트하고 다시 시작 ({})", next.Version), true),
            State::Current => (format!("최신 버전 {VERSION}"), true),
            State::Error => ("업데이트 확인 실패 · 다시 시도".into(), true),
            State::Unavailable => ("업데이트 없음 (설치본 아님)".into(), false),
        }
    }

    /// `Told::Updates` says how far it is. Nothing happens while it looks or fetches, or when a version waits.
    pub fn check(&mut self, tell: &EventLoopProxy<Told>) {
        let (Some(manager), State::Idle | State::Current | State::Error) = (&self.manager, &self.state) else {
            return;
        };
        // At once, so that a second press does not start it twice.
        self.state = State::Checking;
        let (manager, tell) = (manager.clone(), tell.clone());
        thread::spawn(move || {
            let say = |state| drop(tell.send_event(Told::Updates(state)));
            say(State::Checking);
            say(look(&manager, say).unwrap_or(State::Error));
        });
    }

    /// Velopack waits for the end of this program. When it cannot, the next start offers the version again.
    pub fn apply(&self, restart: bool) {
        if let (Some(manager), State::Ready(next)) = (&self.manager, &self.state) {
            let _ = manager.wait_exit_then_apply_updates(next, true, restart, [""; 0]);
        }
    }
}

fn look(manager: &UpdateManager, say: impl Fn(State)) -> Result<State, Error> {
    let UpdateCheck::UpdateAvailable(next) = manager.check_for_updates()? else {
        return Ok(State::Current);
    };
    say(State::Downloading(next.TargetFullRelease.Version.clone()));
    manager.download_updates(&next, None)?;
    Ok(State::Ready(next.TargetFullRelease))
}

/// The published releases, or what a trial names: a folder or an address with the packages.
fn source() -> Box<dyn UpdateSource> {
    let trial = env::var("KNOWTHINGS_TEST_UPDATES").unwrap_or_default();
    let trial = trial.trim();
    if trial.is_empty() {
        // GitHub's own word for the newest release that is no prerelease. Its API would tell it too, but only 60 times an
        // hour for a whole office behind one address.
        let (feed, packages) = (format!("{RELEASES}/latest/download"), format!("{RELEASES}/download/v{{version}}"));
        Box::new(Web { feed, packages })
    } else if trial.starts_with("http://") || trial.starts_with("https://") {
        let at = trial.trim_end_matches('/');
        Box::new(Web { feed: at.into(), packages: at.into() })
    } else {
        Box::new(FileSource::new(trial))
    }
}

/// Velopack's own sources bring their own certificates and know no proxy of Windows.
struct Web {
    feed: String,
    packages: String,
}

impl UpdateSource for Web {
    fn get_release_feed(&self, channel: &str, _: &Manifest, _: &str) -> Result<VelopackAssetFeed, Error> {
        let mut feed = Vec::new();
        fetch::get(&format!("{}/releases.{channel}.json", self.feed), SILENCE, &mut feed)?;
        Ok(serde_json::from_slice(&feed)?)
    }

    fn download_release_entry(&self, next: &VelopackAsset, to: &Path, _: Option<Sender<i16>>) -> Result<(), Error> {
        let folder = self.packages.replace("{version}", &next.Version);
        let mut file = fs::File::create(to)?;
        fetch::get(&format!("{folder}/{}", next.FileName), SILENCE, &mut file)?;
        Ok(file.flush()?)
    }
}

#[cfg(test)]
mod tests {
    use velopack::locator::VelopackLocatorConfig;

    use super::*;
    use crate::fetch::tests::{answer, serve};

    /// An installed reader in a folder of its own, which takes its updates from `address`.
    fn installed(root: &Path, address: &str) -> UpdateManager {
        let current = root.join("current");
        fs::create_dir_all(&current).unwrap();
        fs::write(root.join("Update.exe"), "").unwrap();
        fs::write(
            current.join("sq.version"),
            "<package><metadata><id>KnowThings.Reader</id><version>1.0.0</version><title>알것</title>\
             <channel>win</channel><mainExe>KnowThings.exe</mainExe></metadata></package>",
        )
        .unwrap();
        let locator = VelopackLocatorConfig {
            RootAppDir: root.into(),
            UpdateExePath: root.join("Update.exe"),
            PackagesDir: root.join("packages"),
            ManifestPath: current.join("sq.version"),
            CurrentBinaryDir: current,
            IsPortable: false,
        };
        let source = Web { feed: format!("{address}/new"), packages: format!("{address}/v{{version}}") };
        UpdateManager::new_boxed(Box::new(source), None, Some(locator)).unwrap()
    }

    fn feed(version: &str) -> Vec<u8> {
        // The checksum is of "package".
        let feed = format!(
            r#"{{"Assets":[{{"PackageId":"KnowThings.Reader","Version":"{version}","Type":"Full","FileName":"p.nupkg",
            "Size":7,"SHA1":"","SHA256":"BC4A71180870F7945155FBB02F4B0A2E3FAA2A62D6D31B7039013055ED19869A"}}]}}"#
        );
        answer("200 OK", feed.as_bytes())
    }

    #[test]
    fn takes_the_package_of_the_version_that_the_feed_names() {
        let root = tempfile::tempdir().unwrap();
        let (address, asked) = serve(vec![feed("1.2.0"), answer("200 OK", b"package")]);
        let Ok(State::Ready(next)) = look(&installed(root.path(), &address), |_| ()) else { panic!() };
        assert_eq!(next.Version, "1.2.0");
        assert_eq!(fs::read(root.path().join("packages/p.nupkg")).unwrap(), b"package");
        let asked = asked.join().unwrap();
        assert!(asked[0].starts_with("GET /new/releases.win.json "), "{}", asked[0]);
        assert!(asked[1].starts_with("GET /v1.2.0/p.nupkg "), "{}", asked[1]);
    }

    #[test]
    fn a_package_that_is_not_the_released_one_is_refused() {
        for body in [&b"pockage"[..], b"pack"] {
            let root = tempfile::tempdir().unwrap();
            let (address, _) = serve(vec![feed("1.2.0"), answer("200 OK", body)]);
            assert!(look(&installed(root.path(), &address), |_| ()).is_err());
            assert!(!root.path().join("packages/p.nupkg").exists());
        }
    }

    #[test]
    fn the_same_or_an_older_version_is_none() {
        for version in ["1.0.0", "0.9.9"] {
            let root = tempfile::tempdir().unwrap();
            let (address, _) = serve(vec![feed(version)]);
            assert!(matches!(look(&installed(root.path(), &address), |_| ()), Ok(State::Current)));
        }
    }

    /// By hand, with a connection: cargo test -- --ignored
    #[test]
    #[ignore = "reads GitHub"]
    fn reads_the_released_feed() {
        let feed = source().get_release_feed("win", &Manifest::default(), "").unwrap();
        for asset in &feed.Assets {
            println!("{} {} {}", asset.Version, asset.FileName, asset.Size);
        }
        assert!(feed.Assets.iter().any(|asset| asset.PackageId == "KnowThings.Reader"));
    }
}
