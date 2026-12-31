//! Writes the core's messages as the reader gets them: without those of the keeper, and without the descriptions, which
//! tell of the keeper's commands too. Refuses to build in a folder that not every PC has.

use std::path::Path;
use std::{env, fs};

use serde_json::Value;

#[path = "src/reader/folders.rs"]
#[allow(dead_code)]
mod folders;
#[path = "src/shared/names.rs"]
#[allow(dead_code)]
mod names;
mod shared {
    pub(crate) use crate::names;
}

fn main() {
    println!("cargo::rerun-if-env-changed=KNOWTHINGS_READER");
    if let Ok(packed) = env::var("KNOWTHINGS_READER") {
        let packed: Value = serde_json::from_str(&packed).expect("the packed settings are JSON");
        let folder = packed["folder"].as_str().expect("a folder, or an empty text");
        assert!(
            folder.is_empty() || folders::packed_folders(folder),
            "expected UNC or mapped drive subfolders separated by semicolons"
        );
    }
    let contract = "../contracts/core.schema.json";
    println!("cargo::rerun-if-changed={contract}");
    let mut core: Value =
        serde_json::from_slice(&fs::read(contract).expect("the contract is there")).expect("it is JSON");
    let messages = core["$defs"].as_object_mut().expect("the messages");
    messages.retain(|name, _| !matches!(name.as_str(), "KeeperRequest" | "KeeperReply"));
    for name in ["Request", "Reply"] {
        let forms = messages[name]["oneOf"].as_array_mut().expect("the forms of a message");
        forms.retain(|form| !form["$ref"].as_str().is_some_and(|to| to.contains("Keeper")));
    }
    remove_descriptions(&mut core);
    let to = Path::new(&env::var_os("OUT_DIR").expect("Cargo names a folder")).join("core.schema.json");
    fs::write(to, core.to_string()).expect("the folder can be written");
}

fn remove_descriptions(value: &mut Value) {
    match value {
        Value::Array(list) => list.iter_mut().for_each(remove_descriptions),
        Value::Object(map) => {
            map.retain(|key, _| key != "description");
            map.values_mut().for_each(remove_descriptions);
        }
        _ => {}
    }
}
