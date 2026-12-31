//! Whether the AI programs of this PC are there and signed in.

use std::env;
use std::time::Duration;

use crate::shared::process::{Failed, command, output};
use crate::shared::{contracts, files};

async fn probe(program: &str, arguments: [&str; 2]) -> &'static str {
    match output(command(program).args(arguments), Duration::from_secs(5)).await {
        Ok(_) => "signed_in",
        Err(Failed::Missing) => "missing",
        Err(Failed::Late) => "unknown",
        Err(Failed::Refused) => "signed_out",
    }
}

/// How it stands with Claude Code and with Codex.
pub async fn programs() -> (&'static str, &'static str) {
    // Where npm puts Codex. The core starts the same program.
    let own = contracts::file("codex.json")["pathInAppData"].as_str().expect("a path");
    let own = files::join(&env::var("APPDATA").unwrap_or_default(), own);
    let codex = if files::exact(&own).exists() { &own } else { "codex" };
    tokio::join!(probe("claude", ["auth", "status"]), probe(codex, ["login", "status"]))
}

/// The program that will write the answers.
pub async fn program() -> Option<&'static str> {
    match programs().await {
        ("signed_in", _) => Some("claude"),
        (_, "signed_in") => Some("codex"),
        _ => None,
    }
}
