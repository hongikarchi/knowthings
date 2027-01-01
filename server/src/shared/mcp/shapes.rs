//! The forms of the protocol's messages, as its schema has them.

use super::zod::Rest::{Dropped, Kept, Refused};
use super::zod::{Shape, object};
use std::sync::LazyLock;

pub const VERSION_KEY: &str = "io.modelcontextprotocol/protocolVersion";
pub const CLIENT_KEY: &str = "io.modelcontextprotocol/clientInfo";
pub const CAPABILITIES_KEY: &str = "io.modelcontextprotocol/clientCapabilities";
pub const LOG_LEVEL_KEY: &str = "io.modelcontextprotocol/logLevel";
pub const SERVER_KEY: &str = "io.modelcontextprotocol/serverInfo";
pub const SUBSCRIPTION_KEY: &str = "io.modelcontextprotocol/subscriptionId";
const TASK_KEY: &str = "io.modelcontextprotocol/related-task?";

const VERSION: Shape = Shape::Exactly("2.0");

fn text_or_whole() -> Shape {
    Shape::Either(vec![Shape::Text, Shape::Whole])
}

fn meta() -> Shape {
    let task = object(Dropped, [("taskId", Shape::Text)]);
    object(Kept, [("progressToken?", text_or_whole()), (TASK_KEY, task)])
}

fn params() -> Shape {
    object(Kept, [("_meta?", meta())])
}

pub static REQUEST: LazyLock<Shape> = LazyLock::new(|| {
    let (id, method) = (text_or_whole(), Shape::Text);
    object(Refused, [("jsonrpc", VERSION), ("id", id), ("method", method), ("params?", params())])
});

pub static NOTICE: LazyLock<Shape> =
    LazyLock::new(|| object(Refused, [("jsonrpc", VERSION), ("method", Shape::Text), ("params?", params())]));

/// What a client answers to a request of the server's. This server asks nothing.
pub static ANSWER: LazyLock<Shape> = LazyLock::new(|| {
    let error = object(Dropped, [("code", Shape::Whole), ("message", Shape::Text), ("data?", Shape::Anything)]);
    Shape::Either(vec![
        object(Refused, [("jsonrpc", VERSION), ("id", text_or_whole()), ("result", params())]),
        object(Refused, [("jsonrpc", VERSION), ("id?", text_or_whole()), ("error", error)]),
    ])
});

fn map() -> Shape {
    Shape::MapOf(Box::new(Shape::Anything))
}

fn client() -> Shape {
    let icon = object(
        Dropped,
        [
            ("src", Shape::Text),
            ("mimeType?", Shape::Text),
            ("sizes?", list(Shape::Text)),
            ("theme?", Shape::Choice(vec!["light".into(), "dark".into()])),
        ],
    );
    object(
        Dropped,
        [
            ("name", Shape::Text),
            ("title?", Shape::Text),
            ("icons?", list(icon)),
            ("version", Shape::Text),
            ("websiteUrl?", Shape::Text),
            ("description?", Shape::Text),
        ],
    )
}

fn list(of: Shape) -> Shape {
    Shape::ListOf(Box::new(of))
}

fn capabilities() -> Shape {
    let maps = || Shape::MapOf(Box::new(map()));
    let form = object(Dropped, [("applyDefaults?", Shape::YesNo)]);
    object(
        Dropped,
        [
            ("experimental?", maps()),
            ("sampling?", object(Dropped, [("context?", map()), ("tools?", map())])),
            ("elicitation?", object(Dropped, [("form?", form), ("url?", map())])),
            ("roots?", object(Dropped, [("listChanged?", Shape::YesNo)])),
            ("extensions?", maps()),
        ],
    )
}

/// The older form's first request.
pub static INITIALIZE: LazyLock<Shape> = LazyLock::new(|| {
    let params = object(
        Dropped,
        [
            ("_meta?", meta()),
            ("protocolVersion", Shape::Text),
            ("capabilities", capabilities()),
            ("clientInfo", client()),
        ],
    );
    object(Dropped, [("method", Shape::Exactly("initialize")), ("params", params)])
});

pub static LIST: LazyLock<Shape> = LazyLock::new(|| {
    let params = object(Dropped, [("cursor?", Shape::Text)]);
    object(Dropped, [("params?", params)])
});

pub static CALL: LazyLock<Shape> = LazyLock::new(|| {
    let params = object(Dropped, [("name", Shape::Text), ("arguments?", map())]);
    object(Dropped, [("params", params)])
});

/// What a request of the newer form says of itself, in its `_meta`.
pub static SELF: LazyLock<Shape> = LazyLock::new(|| {
    let levels = "debug info notice warning error critical alert emergency";
    object(
        Kept,
        [
            ("progressToken?", text_or_whole()),
            (VERSION_KEY, Shape::Text),
            (&format!("{CLIENT_KEY}?"), client()),
            (CAPABILITIES_KEY, capabilities()),
            (&format!("{LOG_LEVEL_KEY}?"), Shape::Choice(levels.split(' ').map(str::to_owned).collect())),
        ],
    )
});

/// What a client wants to hear of.
pub static FILTER: LazyLock<Shape> = LazyLock::new(|| {
    object(
        Dropped,
        [
            ("toolsListChanged?", Shape::YesNo),
            ("promptsListChanged?", Shape::YesNo),
            ("resourcesListChanged?", Shape::YesNo),
            ("resourceSubscriptions?", list(Shape::Text)),
        ],
    )
});
