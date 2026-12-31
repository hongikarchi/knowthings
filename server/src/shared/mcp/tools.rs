//! The tools, the same in both forms of the protocol: the operations that the contract marks with `x-mcp`.

use std::cell::Cell;
use std::rc::Rc;

use serde_json::{Map, Value, json};

use super::shapes::CALL;
use super::zod::error_text;
use super::{Refusal, WRONG_PARAMS};
use crate::shared::http::Handler;
use crate::shared::json as text;
use crate::shared::schema::Schema;
use crate::shared::work::begin;

pub struct Tools {
    server: Value,
    /// Each operation, as a client gets it.
    tools: Vec<(&'static str, Value)>,
    handle: Handler,
    /// How many clients wait for news of the tools.
    pub listening: Cell<usize>,
}

/// A schema that stands alone: each reference is replaced by what it names in the file that owns it.
fn expand(schema: Schema, value: &Value) -> Value {
    match value {
        Value::Array(list) => list.iter().map(|one| expand(schema, one)).collect(),
        Value::Object(map) => match map.get("$ref").and_then(Value::as_str) {
            Some(reference) => {
                let there = schema.at(reference);
                let mut whole = expand(there, there.rule);
                for (key, value) in map.iter().filter(|(key, _)| *key != "$ref") {
                    whole[key] = value.clone();
                }
                whole
            }
            None => map.iter().map(|(key, one)| (key.clone(), expand(schema, one))).collect::<Map<_, _>>().into(),
        },
        other => other.clone(),
    }
}

fn answer(text: String, wrong: bool) -> Value {
    let mut answer = json!({ "content": [{ "type": "text", "text": text }] });
    if wrong {
        answer["isError"] = true.into();
    }
    answer
}

impl Tools {
    pub fn new(contract: Schema<'static>, handle: Handler) -> Rc<Self> {
        let doc = contract.rule;
        let body = |part: &Value| expand(contract, &part["content"]["application/json"]["schema"]);
        let marked = doc["paths"].as_object().into_iter().flatten().map(|(_, path)| &path["post"]);
        let tools = marked.filter(|op| op.get("x-mcp").is_some()).map(|op| {
            let tool = json!({
                "name": op["operationId"],
                "description": op["summary"],
                "inputSchema": body(&op["requestBody"]),
                "annotations": op["x-mcp"],
                "outputSchema": body(&op["responses"]["200"]),
            });
            (op["operationId"].as_str().expect("the name of an operation"), tool)
        });
        let server = json!({ "name": doc["info"]["x-mcp-server"], "version": doc["info"]["version"] });
        Rc::new(Tools { server, tools: tools.collect(), handle, listening: Cell::default() })
    }

    pub fn capabilities() -> Value {
        json!({ "tools": { "listChanged": true } })
    }

    pub fn server(&self) -> &Value {
        &self.server
    }

    pub fn list(&self) -> Value {
        json!({ "tools": self.tools.iter().map(|(_, tool)| tool).collect::<Vec<_>>() })
    }

    /// Runs the tool a request names. What the operation refuses is an answer too, which the AI program reads.
    pub(super) async fn call(&self, request: &Value) -> Result<Value, Refusal> {
        let asked = CALL.check(request).map_err(|problems| {
            Refusal::new(WRONG_PARAMS, format!("Invalid tools/call request: {}", error_text(&problems)))
        })?;
        let name = asked["params"]["name"].as_str().unwrap_or_default();
        let tool = self.tools.iter().find(|(one, _)| *one == name);
        let &(name, ref tool) = tool.ok_or_else(|| Refusal::new(WRONG_PARAMS, format!("Tool {name} not found")))?;
        let wrong = |schema: &str, value: &Value| Schema { file: &Value::Null, rule: &tool[schema] }.wrong(value);
        let input = asked["params"].get("arguments").cloned().unwrap_or_else(|| json!({}));
        if let Some(wrong) = wrong("inputSchema", &input) {
            return Ok(answer(format!("Input validation error: Invalid arguments for tool {name}: {wrong}"), true));
        }
        Ok(match begin((self.handle)(name, input, Rc::new(|_| {}))).await {
            Err(fault) => answer(text::text(&fault.shown()), true),
            Ok(result) => match wrong("outputSchema", &result) {
                Some(wrong) => answer(
                    format!("Output validation error: Invalid structured content for tool {name}: {wrong}"),
                    true,
                ),
                None => {
                    let mut answer = answer(text::text(&result), false);
                    answer["structuredContent"] = result;
                    answer
                }
            },
        })
    }
}
