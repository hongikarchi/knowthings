//! Steps 8 and 9: the answer call through the AI program signed in on the PC (ADR-010), and the
//! word-for-word check of its quotes, with one correction call (SPEC "Settings of the search").

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use anyhow::{Context, Result, anyhow, bail};
use serde::{Deserialize, Serialize};

use crate::reader::{Reader, SearchResult, same_passage};

/// The reader's own instruction for the answer call.
pub const INSTRUCTION: &str = r#"You answer a question from the staff of an architecture office, using only the numbered sources given with it. Each source is one or more passages of an office document, after a line with its id, project, file name and date. A source with the id P holds basic facts of the project the question names.

Reply with exactly one JSON object and nothing else, in this form:
{"found": true, "answer": "...", "sources": ["S1"], "quotes": [{"source": "S1", "text": "..."}]}

- answer: in Korean, short: the point in a few sentences.
- found: false when the sources do not hold the answer; then say so briefly in answer and leave sources and quotes empty. Never answer from your own knowledge.
- sources: the ids of the sources you used, most important first, at most 10.
- quotes: one to three quotes that support the answer. Each is copied character for character from the source it names, exact to spacing and punctuation, never shortened, never joined from two places, never translated."#;

/// Added to the instruction when the AI may ask once for more passages (ADR-012).
pub const MORE_RULE: &str = r#"

- more: when a source looks like the right document but its passages stop short of the answer, you may instead reply once with {"found": false, "more": ["S3"]} naming at most three such sources, and you will get more passages of them. Use this only when you would otherwise say the sources do not hold the answer."#;

pub const WIDEN: &str = r#"Write about 8 other Korean search words for the question below: other words the office's documents may use for the same things (synonyms, the formal or written term, a broader or narrower term). Reply with exactly one JSON object and nothing else: {"words": ["..."]}"#;

pub const CORRECTION: &str = r#"The quotes below were not found word for word in the sources they name. For each, copy the exact words from that source that it was meant to quote, character for character, exact to spacing and punctuation, never shortened; or null when the source holds no such words.

Reply with exactly one JSON object and nothing else: {"quotes": [{"source": "S1", "text": "..." or null}]}, in the same order."#;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub enum Program {
    Claude,
    Codex,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
pub struct Quote {
    pub source: String,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
pub struct AiAnswer {
    #[serde(default)]
    pub found: bool,
    #[serde(default)]
    pub answer: String,
    #[serde(default)]
    pub sources: Vec<String>,
    #[serde(default)]
    pub quotes: Vec<Quote>,
    /// sources the AI asks more passages of (only when `Asker::allow_more`)
    #[serde(default)]
    pub more: Vec<String>,
}

/// How each quote ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum QuoteState {
    /// found word for word in its source's document
    Exact,
    /// found once runs of white space are taken as one space
    SpacingOnly,
    /// found after the correction call
    Corrected,
    /// still not found: taken out, its sentence marked as not checked against the source
    Removed,
}

#[derive(Debug, Clone, Serialize)]
pub struct CheckedQuote {
    pub source: String,
    pub doc_id: Option<i64>,
    pub text: String,
    pub state: QuoteState,
}

#[derive(Debug, Clone, Serialize)]
pub struct Call {
    pub program: Program,
    pub seconds: f64,
    pub first_output_seconds: Option<f64>,
    pub ok: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Outcome {
    /// None when the AI did not answer in time or failed: the screen shows the sources only.
    pub answer: Option<AiAnswer>,
    pub timed_out: bool,
    /// Documents of the sources the AI named, in its order, at most `max_sources`.
    pub cited: Vec<i64>,
    pub quotes: Vec<CheckedQuote>,
    pub calls: Vec<Call>,
    /// Seconds from the start of the answer call to the checked answer.
    pub seconds: f64,
}

pub struct Asker {
    pub programs: Vec<Program>,
    pub claude: PathBuf,
    pub codex: PathBuf,
    /// An empty folder the AI program runs in.
    pub workdir: PathBuf,
    /// Whether the AI may ask once for more passages of named sources.
    pub allow_more: bool,
}

impl Asker {
    /// Claude Code first, Codex when Claude Code is missing or fails (ADR-010).
    pub fn default_programs(workdir: &Path) -> Asker {
        // The server's sign-in check asks the same program.
        let place: serde_json::Value = serde_json::from_str(include_str!("../../../contracts/codex.json")).unwrap();
        let codex = std::env::var_os("APPDATA")
            .map(|a| PathBuf::from(a).join(place["pathInAppData"].as_str().unwrap()))
            .filter(|p| p.is_file())
            .unwrap_or_else(|| PathBuf::from("codex"));
        Asker { programs: vec![Program::Claude, Program::Codex], claude: PathBuf::from("claude"), codex, workdir: workdir.to_path_buf(), allow_more: true }
    }

    /// Writes the answer for a search result within `limit` seconds, checks its quotes, and asks
    /// once to correct the ones not found.
    pub fn answer(&self, reader: &Reader, question: &str, found: &SearchResult, limit: f64) -> Result<Outcome> {
        let t0 = Instant::now();
        let (mut input, ids) = sources_text(question, found);
        let instruction = if self.allow_more { format!("{INSTRUCTION}{MORE_RULE}") } else { INSTRUCTION.to_string() };
        let mut calls = Vec::new();
        let mut answer: Option<AiAnswer> = None;
        let mut timed_out = false;
        for &p in &self.programs {
            let left = limit - t0.elapsed().as_secs_f64();
            if left <= 0.0 {
                timed_out = true;
                break;
            }
            let r = self.run(p, &instruction, &input, left);
            match r {
                Ok((text, call)) => {
                    calls.push(call);
                    match parse_json::<AiAnswer>(&text) {
                        Ok(a) => {
                            answer = Some(a);
                            break;
                        }
                        Err(e) => calls.last_mut().unwrap().error = Some(format!("bad answer form: {e}")),
                    }
                }
                Err((e, call)) => {
                    let to = e.to_string().contains("timed out");
                    calls.push(call);
                    if to {
                        timed_out = true;
                        break;
                    }
                }
            }
        }
        // the one request for more passages: a second call over the sources and the added passages
        if let Some(asked) = answer.as_ref().filter(|a| !a.more.is_empty()).map(|a| a.more.clone()) {
            let mut added = String::from("More passages:\n\n");
            for id in asked.iter().take(reader.settings.more_documents) {
                let Some(Some(d)) = ids.get(id) else { continue };
                let texts = reader.store.texts(found.next.get(d).map_or(&[], Vec::as_slice))?;
                if !texts.is_empty() {
                    let texts: Vec<&str> = texts.iter().map(|t| t.trim()).collect();
                    added.push_str(&format!("{id} (more) {}{}\n\n", found.headers[d], texts.join("\n…\n")));
                }
            }
            input.push_str(&added);
            answer = None;
            let p = calls.last().map(|c| c.program).unwrap_or(Program::Codex);
            let left = limit - t0.elapsed().as_secs_f64();
            if left <= 0.0 {
                timed_out = true;
            } else {
                match self.run(p, INSTRUCTION, &input, left) {
                    Ok((text, call)) => {
                        calls.push(call);
                        match parse_json::<AiAnswer>(&text) {
                            Ok(a) => answer = Some(a),
                            Err(e) => calls.last_mut().unwrap().error = Some(format!("bad answer form: {e}")),
                        }
                    }
                    Err((e, call)) => {
                        timed_out = e.to_string().contains("timed out");
                        calls.push(call);
                    }
                }
            }
        }
        let Some(mut a) = answer else {
            return Ok(Outcome { answer: None, timed_out, cited: Vec::new(), quotes: Vec::new(), calls, seconds: t0.elapsed().as_secs_f64() });
        };
        a.sources.retain(|s| ids.contains_key(s));
        a.sources.dedup();
        let cited: Vec<i64> = a.sources.iter().filter_map(|s| ids.get(s).copied().flatten()).take(reader.settings.max_sources).collect();

        // 9. check the quotes
        let mut texts: HashMap<String, String> = HashMap::new();
        let source_text = |s: &str, texts: &mut HashMap<String, String>| -> Result<String> {
            if let Some(t) = texts.get(s) {
                return Ok(t.clone());
            }
            let t = match ids.get(s) {
                Some(Some(d)) => reader.document_text(found.picked.iter().find(|p| p.doc_id == *d).context("not read")?.document)?,
                Some(None) => found.project_facts.clone().unwrap_or_default(),
                None => String::new(),
            };
            texts.insert(s.to_string(), t.clone());
            Ok(t)
        };
        let mut checked = Vec::new();
        let mut failed = Vec::new();
        for q in &a.quotes {
            let Some(text) = q.text.clone().filter(|t| !t.trim().is_empty()) else { continue };
            let doc = source_text(&q.source, &mut texts)?;
            let state = check_quote(&doc, &text);
            checked.push(CheckedQuote { source: q.source.clone(), doc_id: ids.get(&q.source).copied().flatten(), text, state: state.unwrap_or(QuoteState::Removed) });
            if state.is_none() {
                failed.push(checked.len() - 1);
            }
        }
        if !failed.is_empty() {
            let mut msg = String::from("Quotes:\n");
            for &i in &failed {
                msg.push_str(&serde_json::to_string(&serde_json::json!({"source": checked[i].source, "text": checked[i].text}))?);
                msg.push('\n');
            }
            msg.push_str("\nSources:\n");
            msg.push_str(&input);
            let program = calls.last().map(|c| c.program).unwrap_or(Program::Claude);
            let left = (limit - t0.elapsed().as_secs_f64()).max(15.0);
            if let Ok((text, call)) = self.run(program, CORRECTION, &msg, left) {
                calls.push(call);
                #[derive(Deserialize)]
                struct Fix {
                    quotes: Vec<Quote>,
                }
                if let Ok(fix) = parse_json::<Fix>(&text) {
                    for (k, &i) in failed.iter().enumerate() {
                        let Some(t) = fix.quotes.get(k).and_then(|q| q.text.clone()) else { continue };
                        let doc = source_text(&checked[i].source, &mut texts)?;
                        if check_quote(&doc, &t).is_some() {
                            checked[i].text = t;
                            checked[i].state = QuoteState::Corrected;
                        }
                    }
                }
            }
        }
        Ok(Outcome { answer: Some(a), timed_out: false, cited, quotes: checked, calls, seconds: t0.elapsed().as_secs_f64() })
    }

    /// The retry's other words for a question: one small AI call (SPEC "Settings of the search").
    pub fn widen(&self, question: &str, limit: f64) -> (Vec<String>, Option<Call>) {
        #[derive(Deserialize)]
        struct Words {
            words: Vec<String>,
        }
        let p = self.programs.first().copied().unwrap_or(Program::Codex);
        match self.run(p, WIDEN, &format!("Question: {question}"), limit) {
            Ok((text, call)) => (parse_json::<Words>(&text).map(|w| w.words).unwrap_or_default(), Some(call)),
            Err((_, call)) => (Vec::new(), Some(call)),
        }
    }

    /// Runs one AI call; returns the model's final text.
    fn run(&self, p: Program, instruction: &str, input: &str, limit: f64) -> std::result::Result<(String, Call), (anyhow::Error, Call)> {
        let t0 = Instant::now();
        let mut call = Call { program: p, seconds: 0.0, first_output_seconds: None, ok: false, error: None };
        let res = self.run_inner(p, instruction, input, limit, t0, &mut call.first_output_seconds);
        call.seconds = t0.elapsed().as_secs_f64();
        match res {
            Ok(t) => {
                call.ok = true;
                Ok((t, call))
            }
            Err(e) => {
                call.error = Some(e.to_string());
                Err((e, call))
            }
        }
    }

    /// Share ADR-010's isolation flags between the harness and the conversation runner.
    pub fn command(&self, p: Program, instruction: &str, conversation: bool) -> Result<Command> {
        std::fs::create_dir_all(&self.workdir)?;
        let mut cmd = match p {
            Program::Claude => {
                let mut c = Command::new(&self.claude);
                c.args(["-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--system-prompt"])
                    .arg(instruction)
                    .args(["--output-format", "stream-json", "--verbose", "--include-partial-messages", "--model", "sonnet"]);
                c
            }
            Program::Codex => {
                let file = self.workdir.with_extension(format!("instruction-{}.txt", std::process::id()));
                std::fs::write(&file, instruction)?;
                let mut c = Command::new(&self.codex);
                c.args(["exec", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", "-s", "read-only"]);
                if !conversation {
                    c.arg("--ephemeral");
                }
                for f in ["hooks", "plugins", "apps", "memories", "shell_tool", "multi_agent", "goals", "view_image", "image_generation", "tool_suggest", "sleep_tool"] {
                    c.args(["--disable", f]);
                }
                c.args(["-c", "project_doc_max_bytes=0", "-c"])
                    .arg(format!("model_instructions_file=\"{}\"", file.display().to_string().replace('\\', "\\\\")))
                    .args(["-c", "skills.bundled.enabled=false", "-c", "skills.include_instructions=false", "-c", "web_search=\"disabled\"", "-c", "approval_policy=\"never\"", "--json"]);
                if !conversation {
                    c.arg("-");
                }
                c
            }
        };
        cmd.current_dir(&self.workdir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        Ok(cmd)
    }

    fn run_inner(&self, p: Program, instruction: &str, input: &str, limit: f64, t0: Instant, first: &mut Option<f64>) -> Result<String> {
        let mut cmd = self.command(p, instruction, false)?;
        let mut child = cmd.spawn().with_context(|| format!("{p:?} could not be started"))?;
        child.stdin.take().unwrap().write_all(input.as_bytes())?;
        let out = child.stdout.take().unwrap();
        let (tx, rx) = mpsc::channel::<String>();
        std::thread::spawn(move || {
            for line in BufReader::new(out).lines().map_while(|l| l.ok()) {
                if tx.send(line).is_err() {
                    break;
                }
            }
        });
        let mut result: Option<String> = None;
        let mut checked_start = false;
        loop {
            let left = limit - t0.elapsed().as_secs_f64();
            if left <= 0.0 {
                let _ = child.kill();
                let _ = child.wait();
                bail!("timed out after {limit:.0} s");
            }
            match rx.recv_timeout(Duration::from_secs_f64(left)) {
                Ok(line) => {
                    let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) else { continue };
                    match p {
                        Program::Claude => {
                            if v["type"] == "system" && v["subtype"] == "init" && !checked_start {
                                checked_start = true;
                                let busy = |k: &str| v[k].as_array().is_some_and(|a| !a.is_empty());
                                if busy("tools") || busy("mcp_servers") || busy("skills") {
                                    let _ = child.kill();
                                    bail!("Claude Code started with tools, MCP servers or skills; answer dropped");
                                }
                            }
                            if first.is_none() && v["type"] == "stream_event" && v["event"]["delta"]["type"] == "text_delta" {
                                *first = Some(t0.elapsed().as_secs_f64());
                            }
                            if v["type"] == "result" {
                                if v["is_error"] == true {
                                    bail!("Claude Code: {}", v["result"]);
                                }
                                result = v["result"].as_str().map(str::to_string);
                            }
                        }
                        Program::Codex => {
                            if let Err(e) = only_wrote(&v) {
                                let _ = child.kill();
                                return Err(e);
                            }
                            if v["type"] == "item.completed" && v["item"]["type"] == "agent_message" {
                                result = v["item"]["text"].as_str().map(str::to_string);
                                first.get_or_insert(t0.elapsed().as_secs_f64());
                            }
                        }
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => continue,
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
        let status = child.wait()?;
        match result {
            Some(r) => Ok(r),
            None => Err(anyhow!("{p:?} gave no answer (exit {status})")),
        }
    }
}

/// Fails on an event of a Codex run that shows anything but writing. An `error` item is a notice: what ends a run
/// comes as an event of its own.
pub fn only_wrote(event: &serde_json::Value) -> Result<()> {
    match event.get("item").map(|item| item["type"].as_str()) {
        None | Some(Some("agent_message" | "reasoning" | "error")) => Ok(()),
        _ => bail!("Codex did more than write; answer dropped"),
    }
}

/// The text the AI reads: the question, then each document's passages under one source id, then
/// the project facts. Returns the id of each source's document (None for the facts).
pub fn sources_text(question: &str, found: &SearchResult) -> (String, HashMap<String, Option<i64>>) {
    let mut order: Vec<i64> = Vec::new();
    let mut by: HashMap<i64, String> = HashMap::new();
    let mut last: HashMap<i64, usize> = HashMap::new();
    let mut given: HashMap<u32, String> = HashMap::new();
    for p in &found.picked {
        if !by.contains_key(&p.doc_id) {
            order.push(p.doc_id);
        }
        let t = by.entry(p.doc_id).or_default();
        if !t.is_empty() {
            // passages that follow each other in the document are joined; a gap is marked
            t.push_str(if last.get(&p.doc_id).is_some_and(|l| l + 1 == p.position) { "\n" } else { "\n…\n" });
        }
        match given.get(&p.passage) {
            Some(source) => t.push_str(&same_passage(source)),
            None => t.push_str(&p.text),
        }
        given.entry(p.passage).or_insert_with(|| format!("S{}", order.len()));
        last.insert(p.doc_id, p.position);
    }
    let mut s = format!("Question: {question}\n\n");
    let mut ids = HashMap::new();
    for (k, d) in order.iter().enumerate() {
        let id = format!("S{}", k + 1);
        s.push_str(&format!("{id} {}", found.headers[d]));
        s.push_str(&by[d]);
        s.push_str("\n\n");
        ids.insert(id, Some(*d));
    }
    if let Some(f) = &found.project_facts {
        s.push_str(&format!("P {f}\n"));
        ids.insert("P".to_string(), None);
    }
    (s, ids)
}

/// Whether a quote occurs in a text word for word, or once runs of white space count as one.
pub fn check_quote(text: &str, quote: &str) -> Option<QuoteState> {
    if text.contains(quote) {
        return Some(QuoteState::Exact);
    }
    let squash = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
    let q = squash(quote);
    (!q.is_empty() && squash(text).contains(&q)).then_some(QuoteState::SpacingOnly)
}

/// The first JSON object in a reply, also inside a code fence.
pub fn parse_json<T: for<'de> Deserialize<'de>>(reply: &str) -> Result<T> {
    let a = reply.find('{').ok_or_else(|| anyhow!("no JSON object"))?;
    let b = reply.rfind('}').ok_or_else(|| anyhow!("no JSON object"))?;
    let s = reply.get(a..=b).context("bad JSON object")?;
    serde_json::from_str(s).or_else(|_| serde_json::from_str(&escape_controls(s))).map_err(Into::into)
}

/// The sentences that are finished in a reply still being written. None before the reply has said that the answer
/// was found, in the form it is asked for: `{"found":true,"sentences":[`.
pub fn finished_sentences<T: for<'de> Deserialize<'de>>(reply: &str) -> Vec<T> {
    let reply = escape_controls(reply);
    let mut finished = Vec::new();
    let Some((head, mut rest)) = reply.split_once('[') else { return finished };
    let head: String = head.chars().skip_while(|c| *c != '{').filter(|c| !c.is_whitespace()).collect();
    if head != r#"{"found":true,"sentences":"# {
        return finished;
    }
    loop {
        rest = rest.trim_start_matches(|c: char| c == ',' || c.is_whitespace());
        let mut values = serde_json::Deserializer::from_str(rest).into_iter();
        let Some(Ok(sentence)) = values.next() else { return finished };
        finished.push(sentence);
        rest = &rest[values.byte_offset()..];
    }
}

/// Escapes raw control characters inside JSON strings (a line break written as is).
fn escape_controls(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let (mut in_str, mut esc) = (false, false);
    for c in s.chars() {
        if in_str && !esc && c.is_control() {
            out.push_str(&format!("\\u{:04x}", c as u32));
            continue;
        }
        if in_str && !esc && c == '\\' {
            esc = true;
        } else {
            if c == '"' && !esc {
                in_str = !in_str;
            }
            esc = false;
        }
        out.push(c);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quotes_word_for_word_or_by_spacing() {
        let t = "회의 결과\n설계 변경을  승인함.";
        assert_eq!(check_quote(t, "설계 변경을  승인함."), Some(QuoteState::Exact));
        assert_eq!(check_quote(t, "회의 결과 설계 변경을 승인함."), Some(QuoteState::SpacingOnly));
        assert_eq!(check_quote(t, "설계 변경 승인"), None);
    }

    #[test]
    fn json_with_a_raw_line_break_in_a_string() {
        let a: AiAnswer = parse_json("{\"found\": true, \"answer\": \"첫 줄\n둘째 줄\", \"sources\": []}").unwrap();
        assert_eq!(a.answer, "첫 줄\n둘째 줄");
    }

    #[test]
    fn a_request_for_more_passages() {
        let a: AiAnswer = parse_json("{\"found\": false, \"more\": [\"S2\", \"S5\"]}").unwrap();
        assert!(!a.found && a.sources.is_empty());
        assert_eq!(a.more, ["S2", "S5"]);
    }

    #[test]
    fn sentences_are_finished_one_by_one() {
        let of = |reply: &str| finished_sentences::<Quote>(reply).into_iter().map(|q| q.source).collect::<Vec<_>>();
        let whole = "```json\n{ \"found\": true,\n \"sentences\": [ {\"source\": \"첫\n줄\"},\n {\"source\": \"{둘]\"} ]}\n```";
        assert_eq!(of(whole), ["첫\n줄", "{둘]"]);
        // at every place the reply can break off, only what is complete, in order
        let mut most = 0;
        for (end, _) in whole.char_indices() {
            let now = of(&whole[..end]);
            assert!(now.len() >= most && now.iter().zip(["첫\n줄", "{둘]"]).all(|(a, b)| a == b));
            most = now.len();
        }
        assert_eq!(most, 2);
        // not in the form that was asked for, or not found
        assert!(of(r#"{"sentences":[{"source":"S1"}],"found":true}"#).is_empty());
        assert!(of(r#"{"found":false,"sentences":[{"source":"S1"}]}"#).is_empty());
        assert!(of(r#"{"found":true,"sentences":[{"text":"no source"},{"source":"S1"}]}"#).is_empty());
    }

    #[test]
    fn a_codex_run_counts_when_it_only_wrote() {
        let dir = tempfile::tempdir().unwrap();
        let codex = dir.path().join("codex.cmd");
        std::fs::write(&codex, "@type \"%~dp0lines.txt\"").unwrap();
        let asker = Asker { programs: vec![Program::Codex], claude: PathBuf::new(), codex, workdir: dir.path().join("empty"), allow_more: false };
        let run = |kind: &str| {
            let item = |kind: &str| serde_json::json!({"type":"item.completed","item":{"type":kind,"text":"{}"}});
            let lines = [item(kind), item("agent_message"), serde_json::json!({"type":"turn.completed"})];
            std::fs::write(dir.path().join("lines.txt"), lines.map(|l| l.to_string()).join("\n")).unwrap();
            asker.run(Program::Codex, "", "", 20.0).map(|(text, _)| text).map_err(|(_, call)| call.error)
        };
        assert_eq!(run("reasoning"), Ok("{}".into()));
        assert!(run("command_execution").is_err());
        assert!(run("a later kind").is_err());
    }

    #[test]
    fn json_inside_a_fence() {
        let a: AiAnswer = parse_json("```json\n{\"found\": true, \"answer\": \"예\", \"sources\": [\"S1\"], \"quotes\": []}\n```").unwrap();
        assert!(a.found);
        assert_eq!(a.sources, ["S1"]);
    }
}
