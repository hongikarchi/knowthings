//! Work beside the requests. All of it runs on one thread; only what blocks leaves it.

use std::cell::RefCell;
use std::panic::resume_unwind;
use std::time::Duration;

use futures_util::FutureExt;
use futures_util::future::{self, LocalBoxFuture};
use tokio::runtime::Builder;
use tokio::signal::ctrl_c;
use tokio::task::{AbortHandle, LocalSet, spawn_blocking, spawn_local};
use tokio::time::sleep;

use super::fault::{CORE_FAILED, Fault, fault};

/// The end of some work, for everyone who waits for it.
pub type Shared<T> = future::Shared<LocalBoxFuture<'static, Result<T, Fault>>>;

thread_local!(static TIMERS: RefCell<Vec<AbortHandle>> = const { RefCell::new(Vec::new()) });

/// Runs a program: what `main` does, and then what it left running, such as an answer on its way. Only what was planned for
/// later does not hold the program, and a second Ctrl+C ends it at once.
pub fn run<T>(main: impl Future<Output = T>) -> T {
    let runtime = Builder::new_current_thread().enable_all().build().expect("the system gives a program its events");
    let local = LocalSet::new();
    let result = local.block_on(&runtime, main);
    TIMERS.take().iter().for_each(AbortHandle::abort);
    runtime.block_on(async {
        tokio::select! {
            () = local => {}
            _ = ctrl_c() => {}
        }
    });
    runtime.shutdown_background();
    result
}

/// Does some work when the time has passed and the program still runs.
pub fn later(after: Duration, work: impl FnOnce() + 'static) -> AbortHandle {
    let timer = spawn_local(async move {
        sleep(after).await;
        work();
    });
    let timer = timer.abort_handle();
    TIMERS.with_borrow_mut(|timers| {
        timers.retain(|timer| !timer.is_finished());
        timers.push(timer.clone());
    });
    timer
}

/// Begins work that goes on whoever waits for it. A panic in it is an error like any other.
pub fn begin<T: Clone + 'static>(work: impl Future<Output = Result<T, Fault>> + 'static) -> Shared<T> {
    let task = spawn_local(work);
    async { task.await.unwrap_or_else(|_| Err(fault(CORE_FAILED))) }.boxed_local().shared()
}

/// Work that has ended already.
pub fn done() -> Shared<()> {
    future::ready(Ok(())).boxed_local().shared()
}

/// Does on another thread what may block, such as reading a file.
pub async fn aside<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> T {
    match spawn_blocking(work).await {
        Ok(result) => result,
        Err(error) => resume_unwind(error.into_panic()),
    }
}

/// Does its work when it goes out of scope, also after a panic.
pub struct Finally<F: FnMut()>(pub F);

impl<F: FnMut()> Drop for Finally<F> {
    fn drop(&mut self) {
        (self.0)();
    }
}
