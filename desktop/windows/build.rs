//! Puts the icons, the manifest and the version details into the program.

fn main() {
    println!("cargo::rerun-if-changed=assets");
    println!("cargo::rerun-if-env-changed=KNOWTHINGS_VERSION");
    let version = std::env::var("KNOWTHINGS_VERSION").unwrap_or_else(|_| "0.0.0".into());
    println!("cargo::rustc-env=KNOWTHINGS_VERSION={version}");
    let numbers = version.replace('.', ",");
    embed_resource::compile("assets/app.rc", [format!("VERSION={numbers},0"), format!("VERSION_TEXT=\"{version}.0\"")])
        .manifest_required()
        .expect("the resource compiler of the Windows SDK");
}
