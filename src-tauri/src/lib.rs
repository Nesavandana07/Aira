use tauri::{Emitter, Manager};

#[cfg(not(any(target_os = "android", target_os = "ios")))]
const KEYRING_SERVICE: &str = "app.aira.companion";

/// Toggle click-through pass-through on the Windows overlay window.
#[tauri::command]
fn set_ignore_cursor_events(window: tauri::Window, ignore: bool) -> Result<(), String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        window
            .set_ignore_cursor_events(ignore)
            .map_err(|e| e.to_string())?;
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (window, ignore);
    }
    Ok(())
}

/// Show a local notification on Windows or Android.
#[tauri::command]
fn show_aira_notification(
    app: tauri::AppHandle,
    title: String,
    body: String,
    task_id: Option<String>,
) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(&title)
        .body(&body)
        .show()
        .map_err(|e| e.to_string())?;
    let _ = task_id;
    Ok(())
}

/// Store auth token securely via OS keyring on desktop.
#[tauri::command]
fn secure_store_set(key: String, value: String) -> Result<(), String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
        entry.set_password(&value).map_err(|e| e.to_string())?;
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (key, value);
    }
    Ok(())
}

#[tauri::command]
fn secure_store_get(key: String) -> Result<Option<String>, String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = key;
        Ok(None)
    }
}

#[tauri::command]
fn secure_store_delete(key: String) -> Result<(), String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
        let _ = entry.delete_credential();
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = key;
    }
    Ok(())
}

/// Launch only explicitly allowlisted URLs or executables.
#[tauri::command]
fn launch_allowlisted_target(
    app: tauri::AppHandle,
    kind: String,
    value: String,
) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    match kind.as_str() {
        "url" => {
            if !(value.starts_with("https://") || value.starts_with("http://")) {
                return Err("Only http/https URLs are permitted.".into());
            }
            app.opener()
                .open_url(&value, None::<&str>)
                .map_err(|e| e.to_string())
        }
        "app" => {
            #[cfg(target_os = "windows")]
            {
                let allowed_bins = ["notepad.exe", "calc.exe"];
                if !allowed_bins.iter().any(|b| b.eq_ignore_ascii_case(&value)) {
                    return Err(format!("Executable '{value}' is not in the native allowlist."));
                }
                std::process::Command::new(&value)
                    .spawn()
                    .map_err(|e| e.to_string())?;
                return Ok(());
            }
            #[cfg(not(target_os = "windows"))]
            {
                Err("Desktop executable launching is Windows-only.".into())
            }
        }
        _ => Err("Unsupported target kind.".into()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            set_ignore_cursor_events,
            show_aira_notification,
            secure_store_set,
            secure_store_get,
            secure_store_delete,
            launch_allowlisted_target,
        ]);

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        use tauri::tray::{TrayIconBuilder, TrayIconEvent};
        use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

        builder = builder
            .plugin(
                tauri_plugin_global_shortcut::Builder::new()
                    .with_handler(|app, _shortcut, event| {
                        if event.state == ShortcutState::Pressed {
                            if let Some(win) = app.get_webview_window("main") {
                                let _ = win.show();
                                let _ = win.set_focus();
                                let _ = win.eval(
                                    "window.dispatchEvent(new CustomEvent('aira:summon', { detail: { reason: 'hotkey' } }));",
                                );
                            }
                        }
                    })
                    .build(),
            )
            .setup(|app| {
                // Register Alt+Space global hotkey to summon Aira
                let _ = app.global_shortcut().register("Alt+Space");

                // System tray icon to summon Aira anytime
                let _ = TrayIconBuilder::new()
                    .tooltip("Aira Companion")
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click { .. } = event {
                            let app = tray.app_handle();
                            if let Some(win) = app.get_webview_window("main") {
                                let _ = win.show();
                                let _ = win.set_focus();
                                let _ = win.emit("aira:summon", "tray");
                            }
                        }
                    })
                    .build(app)?;
                Ok(())
            });
    }

    builder
        .run(tauri::generate_context!())
        .expect("error while running Aira Tauri application");
}
