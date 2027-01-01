//! Finds the address by which the publication folder is in reach.

use std::cell::RefCell;
use std::collections::HashSet;
use std::rc::Rc;
use std::time::Duration;

use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;
use tokio::task::spawn_local;
use tokio::time::timeout;

use super::folders::addresses;
use crate::shared::daily::Locate;
use crate::shared::fault::Fault;
use crate::shared::work::{Finally, Shared, begin};
use crate::shared::{contracts, files, settings};

/// Whether a folder publishes.
pub type Probe = Rc<dyn Fn(String) -> LocalBoxFuture<'static, bool>>;

struct Publication {
    folders: Vec<String>,
    /// Remembers the address that worked last.
    file: String,
    preferred: RefCell<String>,
    probe: Probe,
    /// The addresses that have not answered yet.
    pending: RefCell<HashSet<String>>,
    checking: RefCell<Option<Shared<String>>>,
}

pub fn publication(home: &str, value: &str) -> Result<Locate, Fault> {
    probed(home, value, Rc::new(|folder| contracts::published(folder).boxed_local()))
}

/// One search serves the copies, the logs and the connection check. Windows can take longer over a network read than we
/// wait for it, and no second one is lined up behind it.
pub fn probed(home: &str, value: &str, probe: Probe) -> Result<Locate, Fault> {
    let mut folders: Vec<String> = Vec::new();
    for address in addresses(value) {
        if !address.is_empty() && !folders.iter().any(|folder| folder == address) {
            folders.push(address.into());
        }
    }
    let file = files::join(home, "address.json");
    let preferred = settings::read(&file)?.unwrap_or_default().as_str().unwrap_or_default().to_owned();
    let publication = Rc::new(Publication {
        folders,
        file,
        preferred: preferred.into(),
        probe,
        pending: RefCell::default(),
        checking: RefCell::default(),
    });
    Ok(Rc::new(move || {
        let search = || {
            let publication = publication.clone();
            begin(async move {
                let _ended = Finally(|| drop(publication.checking.take()));
                Ok(publication.find().await)
            })
        };
        let found = publication.checking.borrow_mut().get_or_insert_with(search).clone();
        async { found.await.unwrap_or_default() }.boxed_local()
    }))
}

impl Publication {
    async fn find(self: &Rc<Self>) -> String {
        let preferred = self.preferred.borrow().clone();
        let mut order = self.folders.clone();
        order.sort_by_key(|folder| *folder != preferred);
        for folder in order {
            if !self.pending.borrow_mut().insert(folder.clone()) {
                continue;
            }
            let (publication, asked) = (self.clone(), folder.clone());
            let answer = spawn_local(async move {
                let _answered = Finally(|| {
                    publication.pending.borrow_mut().remove(&asked);
                });
                (publication.probe)(asked.clone()).await
            });
            if !matches!(timeout(Duration::from_millis(750), answer).await, Ok(Ok(true))) {
                continue;
            }
            if preferred != folder {
                self.preferred.replace(folder.clone());
                // A profile that cannot be written still knows the address until the program ends.
                let _ = settings::save(&self.file, &folder.as_str().into());
            }
            return folder;
        }
        String::new()
    }
}

#[cfg(test)]
mod tests {
    use tokio::time::sleep;

    use super::*;
    use crate::shared::trial::folder;
    use crate::shared::work::run;

    const NAME: &str = r"\\example-host\share\data";
    const NUMBER: &str = r"\\192.0.2.1\share\data";

    /// Remembers what is asked. The address by name takes a while, and answers as told.
    fn probe(tried: &Rc<RefCell<Vec<String>>>, name_only: bool) -> Probe {
        let tried = tried.clone();
        Rc::new(move |folder| {
            tried.borrow_mut().push(folder.clone());
            async move {
                if folder == NAME && !name_only {
                    sleep(Duration::from_millis(1200)).await;
                }
                folder == NAME || !name_only
            }
            .boxed_local()
        })
    }

    #[test]
    fn a_slow_address_gives_way_to_a_remembered_one_until_it_answers_again() {
        run(async {
            let (_home, home) = folder();
            let list = format!(r"{NAME}; {NUMBER}; Z:\data");
            let tried = Rc::new(RefCell::new(Vec::new()));
            let locate = probed(&home, &list, probe(&tried, false)).unwrap();
            assert_eq!(tokio::join!(locate(), locate()), (NUMBER.into(), NUMBER.into()));
            assert_eq!(tried.take(), [NAME, NUMBER]);
            let restarted = probed(&home, &list, probe(&tried, true)).unwrap();
            assert_eq!(restarted().await, NAME);
            assert_eq!(restarted().await, NAME);
            assert_eq!(tried.take(), [NUMBER, NAME, NAME]);
        });
    }
}
