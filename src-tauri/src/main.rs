//! PDF Toolbox desktop shell (Tauri 2.13).
//!
//! No custom Rust commands: all desktop behaviour — the native save
//! dialog, file read/write, drag-drop — goes through the official
//! dialog and fs plugins. The app logic stays 100% in the existing
//! TypeScript code (doc 08 §9: one codebase, thin shells).

// Prevents an additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
