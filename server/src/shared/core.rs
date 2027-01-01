//! The core: a program of its own that answers many requests at a time, a line of JSON for each message. One line that
//! breaks the contract ends it, and the next request starts it again.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::process::Stdio;
use std::rc::Rc;

use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::{ChildStdin, ChildStdout, Command};
use tokio::sync::{mpsc, oneshot};
use tokio::task::spawn_local;

use super::fault::{CORE_FAILED, Fault, fault};
use super::work::{Finally, Shared};
use super::{contracts, json, process};

pub type Progress = Rc<dyn Fn(Value)>;
pub type Reply = LocalBoxFuture<'static, Result<Value, Fault>>;
/// Asks the core: the operation, its input, who hears how far it is, and the id by which it can be stopped. The message
/// is on its way when the call returns, whether or not the reply is waited for.
pub type Call = Rc<dyn Fn(&str, Value, Option<Progress>, Option<String>) -> Reply>;

struct Pending {
    op: String,
    progress: Option<Progress>,
    done: oneshot::Sender<Result<Value, Fault>>,
}

type Waiting = Rc<RefCell<HashMap<String, Pending>>>;

#[derive(Clone)]
pub struct Core {
    waiting: Waiting,
    lines: Rc<RefCell<Option<mpsc::UnboundedSender<String>>>>,
}

/// An id that no other request of this program has.
pub fn next_id() -> String {
    thread_local!(static LAST: Cell<u64> = const { Cell::new(0) });
    LAST.set(LAST.get() + 1);
    format!("request-{}", LAST.get())
}

impl Core {
    /// `on_exit` hears once that this core answers no more.
    pub fn start(mut command: Command, on_exit: impl FnMut() + 'static) -> Core {
        let (sender, lines) = mpsc::unbounded_channel();
        let core = Core { waiting: Rc::default(), lines: Rc::new(RefCell::new(Some(sender))) };
        let started = process::start(command.stdin(Stdio::piped()).stdout(Stdio::piped()));
        let (waiting, sender) = (core.waiting.clone(), core.lines.clone());
        spawn_local(async move {
            let ended = Finally(on_exit);
            // Whoever waits is told when its sender goes.
            let told = Finally(|| {
                sender.take();
                waiting.take();
            });
            let Ok(mut child) = started else { return };
            let (Some(input), Some(output)) = (child.stdin.take(), child.stdout.take()) else { return };
            let broken = tokio::select! {
                () = write(input, lines) => true,
                broken = read(output, &waiting) => broken,
            };
            if !broken {
                let _ = child.wait().await;
            }
            drop(told);
            drop(ended);
            let _ = child.kill().await;
        });
        core
    }

    pub fn call(&self, op: &str, input: Value, progress: Option<Progress>, id: Option<String>) -> Reply {
        let id = id.unwrap_or_else(next_id);
        let (done, reply) = oneshot::channel();
        let line = json::text(&json!({ "id": id, "op": op, "input": input })) + "\n";
        let mut waiting = self.waiting.borrow_mut();
        let sent =
            !waiting.contains_key(&id) && self.lines.borrow().as_ref().is_some_and(|lines| lines.send(line).is_ok());
        if sent {
            waiting.insert(id, Pending { op: op.into(), progress, done });
        }
        async { reply.await.unwrap_or_else(|_| Err(fault(CORE_FAILED))) }.boxed_local()
    }

    /// No more requests. The core ends when it has answered what it has.
    pub fn close(&self) {
        self.lines.take();
    }
}

/// A program of the core that starts with the first request, and again after it has ended.
pub struct Program {
    command: Box<dyn Fn() -> Command>,
    core: RefCell<Option<Core>>,
    ready: RefCell<Option<Shared<()>>>,
}

impl Program {
    pub fn new(command: impl Fn() -> Command + 'static) -> Rc<Self> {
        Rc::new(Program { command: Box::new(command), core: RefCell::default(), ready: RefCell::default() })
    }

    pub fn call(self: &Rc<Self>) -> Call {
        let program = self.clone();
        Rc::new(move |op, input, progress, id| match &*program.core.borrow() {
            Some(core) => core.call(op, input, progress, id),
            None => async { Err(fault(CORE_FAILED)) }.boxed_local(),
        })
    }

    /// Ends when the program has done what comes first. `begin` asks for it, before anything else is asked.
    pub fn ready(self: &Rc<Self>, begin: impl FnOnce() -> Shared<()>) -> Shared<()> {
        if let Some(ready) = &*self.ready.borrow() {
            return ready.clone();
        }
        let program = self.clone();
        let core = Core::start((self.command)(), move || {
            program.core.take();
            program.ready.take();
        });
        self.core.replace(Some(core));
        let ready = begin();
        self.ready.replace(Some(ready.clone()));
        ready
    }

    pub fn close(&self) {
        if let Some(core) = &*self.core.borrow() {
            core.close();
        }
    }
}

/// Ends only when the core does not take what it is told.
async fn write(mut input: ChildStdin, mut lines: mpsc::UnboundedReceiver<String>) {
    while let Some(line) = lines.recv().await {
        if input.write_all(line.as_bytes()).await.is_err() {
            return;
        }
    }
    drop(input);
    std::future::pending().await
}

/// Gives each line to who waits for it; true when one breaks the contract. A line ends at `\n` and nowhere else: the
/// text of a document may hold U+2028. Bytes are joined before they are read as text, for a character can come in two parts.
async fn read(mut output: ChildStdout, waiting: &Waiting) -> bool {
    let mut held = Vec::new();
    loop {
        let from = held.len();
        match output.read_buf(&mut held).await {
            Ok(0) => return false,
            Err(_) => return true,
            Ok(_) => {}
        }
        let Some(end) = held[from..].iter().rposition(|&byte| byte == b'\n') else { continue };
        let rest = held.split_off(from + end + 1);
        for line in held[..from + end].split(|&byte| byte == b'\n') {
            if take(&String::from_utf8_lossy(line), waiting).is_none() {
                return true;
            }
        }
        held = rest;
    }
}

fn take(line: &str, waiting: &Waiting) -> Option<()> {
    let mut reply = json::parse(line)?;
    let id = reply["id"].as_str()?.to_owned();
    let (op, progress) = {
        let waiting = waiting.borrow();
        let task = waiting.get(&id)?;
        (task.op.clone(), task.progress.clone())
    };
    let failed = reply.get("error").is_some();
    if !contracts::schema("core.schema.json#/$defs/Reply").fits(&reply) || !failed && reply["op"] != op {
        return None;
    }
    if let Some(value) = reply.get_mut("progress") {
        if let Some(progress) = progress {
            progress(value.take());
        }
        return Some(());
    }
    let task = waiting.borrow_mut().remove(&id)?;
    // Who asked may be gone.
    let _ = task.done.send(if failed { Err(Fault::read(&reply["error"])) } else { Ok(reply["result"].take()) });
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shared::work::run;

    /// A program that does what a script says, and how often its end was told.
    fn start(script: &str) -> (Core, Rc<Cell<u32>>) {
        let utf8 = "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)";
        let mut command = process::command("powershell.exe");
        command.args(["-NoProfile", "-NonInteractive", "-Command", &format!("{utf8}; {script}")]).stderr(Stdio::null());
        let ended = Rc::new(Cell::new(0));
        let told = ended.clone();
        (Core::start(command, move || told.set(told.get() + 1)), ended)
    }

    #[test]
    fn progress_an_error_and_the_answer_to_a_stop_come_between_each_other() {
        run(async {
            let (core, ended) = start(
                r#"while ($null -ne ($line = [Console]::In.ReadLine())) {
                    $asked = $line | ConvertFrom-Json
                    if ($asked.op -eq 'create_answer') {
                        [Console]::WriteLine('{"id":"a","op":"create_answer","progress":{"step":"search"}}')
                    } else {
                        [Console]::WriteLine('{"id":"' + $asked.input.target_id + '","error":{"code":"stopped","message":"중지"}}')
                        [Console]::WriteLine('{"id":"' + $asked.id + '","op":"stop","result":{}}')
                    }
                }"#,
            );
            let steps = Rc::new(RefCell::new(Vec::new()));
            let heard = steps.clone();
            let progress: Progress = Rc::new(move |step| heard.borrow_mut().push(step));
            let answer = core.call("create_answer", json!({}), Some(progress), Some("a".into()));
            let stop = core.call("stop", json!({ "target_id": "a" }), None, None);
            assert!(answer.await.unwrap_err().is("stopped"));
            assert_eq!(stop.await.unwrap(), json!({}));
            assert_eq!(*steps.borrow(), [json!({ "step": "search" })]);
            assert_eq!(ended.get(), 0);
            // It ends when nothing more is asked.
            core.close();
            while ended.get() == 0 {
                tokio::task::yield_now().await;
            }
        });
    }

    #[test]
    fn a_reply_is_one_line_whatever_separators_its_text_holds_and_however_it_arrives() {
        run(async {
            let (core, _) = start(
                r#"$text = '{"id":"a","error":{"code":"stopped","message":"가' + [char]0x2028 + '나' + [char]0x2029 + '다"}}'
                $bytes = [Text.Encoding]::UTF8.GetBytes($text + [char]10)
                $out = [Console]::OpenStandardOutput()
                $out.Write($bytes, 0, 52); $out.Flush(); Start-Sleep -Milliseconds 50
                $out.Write($bytes, 52, $bytes.Length - 52); $out.Flush(); [Console]::In.ReadToEnd()"#,
            );
            let error = core.call("stop", json!({ "target_id": "b" }), None, Some("a".into())).await.unwrap_err();
            assert_eq!(error.message, "가\u{2028}나\u{2029}다");
            core.close();
        });
    }

    #[test]
    fn a_wrong_line_or_an_unexpected_end_fails_every_request() {
        run(async {
            let wrong =
                r#"[Console]::WriteLine('{"id":"a","op":"get_project","result":{}}'); [Console]::In.ReadToEnd()"#;
            for script in ["exit 1", wrong] {
                let (core, ended) = start(script);
                let ask = |id: &str| core.call("get_project", json!({ "project_id": 1 }), None, Some(id.into()));
                let (a, b) = tokio::join!(ask("a"), ask("b"));
                assert!(a.unwrap_err().is("core_failed") && b.unwrap_err().is("core_failed"));
                while ended.get() == 0 {
                    tokio::task::yield_now().await;
                }
                // Nothing waits for an answer that cannot come.
                assert!(ask("c").await.unwrap_err().is("core_failed"));
            }
        });
    }

    #[test]
    fn a_program_that_ended_or_is_not_there_is_started_again() {
        run(async {
            let starts = Rc::new(Cell::new(0));
            let counted = starts.clone();
            let program = Program::new(move || {
                counted.set(counted.get() + 1);
                process::command(r"C:\none\search.exe")
            });
            for time in 1..=2 {
                let asked = program.clone();
                let ready = program.ready(|| {
                    let reply = asked.call()("open_database", json!({}), None, None);
                    crate::shared::work::begin(async { reply.await.map(drop) })
                });
                assert!(ready.await.unwrap_err().is("core_failed"));
                while program.core.borrow().is_some() {
                    tokio::task::yield_now().await;
                }
                assert_eq!(starts.get(), time);
            }
        });
    }
}
