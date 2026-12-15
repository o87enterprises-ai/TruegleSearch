// Truegle desktop shell. No plugins, no commands, no telemetry: it is a window onto truegle.info.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Truegle");
}
