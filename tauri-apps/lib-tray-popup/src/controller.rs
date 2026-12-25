use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::tray::TrayIcon;
use tauri::{AppHandle, Emitter, Manager};

use crate::blur::{self, DEBOUNCE_MS, DIALOG_OPEN, LAST_SHOWN_MS, SHOW_GENERATION};
use crate::positioning::position_window_near_tray;

#[derive(Clone)]
pub struct TrayPopupController {
    window_label: String,
}

impl TrayPopupController {
    pub fn new(window_label: impl Into<String>) -> Self {
        Self {
            window_label: window_label.into(),
        }
    }

    pub fn window_label(&self) -> &str {
        &self.window_label
    }

    pub async fn show(&self, app: &AppHandle, tray: &TrayIcon) -> Result<(), String> {
        let app = app.clone(); let owned_app = app.clone(); let tray = tray.clone(); let label = self.window_label.clone();
        let (sender, receiver) = std::sync::mpsc::sync_channel(1);
        app.run_on_main_thread(move || {
            let result = owned_app.get_webview_window(&label).ok_or_else(|| format!("window '{label}' not found"))
                .and_then(|window| crate::show::native(&owned_app, &window, &tray));
            let _ = sender.send(result);
        }).map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || receiver.recv_timeout(Duration::from_secs(5)))
            .await.map_err(|_| "popup Show completion worker failed".to_owned())?
            .map_err(|_| "popup Show native completion timed out; outcome unavailable".to_owned())?
    }

    pub fn toggle(
        &self,
        app: &AppHandle,
        tray: &TrayIcon,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let window = app
            .get_webview_window(&self.window_label)
            .ok_or_else(|| format!("window '{}' not found", self.window_label))?;

        let visible = window.is_visible().unwrap_or(false);
        if visible {
            window.hide()?;
        } else {
            let _ = app.emit("tray-popup-show", ());
            position_window_near_tray(&window, tray)?;
            blur::mark_shown();
            window.show()?;
            window.set_focus()?;
            let _ = position_window_near_tray(&window, tray);
        }
        Ok(())
    }

    pub fn hide(&self, app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
        if let Some(window) = app.get_webview_window(&self.window_label) {
            window.hide()?;
        }
        Ok(())
    }

    pub fn setup_blur_handler(&self, app: &AppHandle) {
        let window = match app.get_webview_window(&self.window_label) {
            Some(w) => w,
            None => return,
        };
        let win_clone = window.clone();
        window.on_window_event(move |event| {
            if let tauri::WindowEvent::Focused(focused) = event {
                if !*focused {
                    if DIALOG_OPEN.load(Ordering::Relaxed) {
                        return;
                    }
                    let win = win_clone.clone();
                    let generation = SHOW_GENERATION.load(Ordering::SeqCst);
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_millis(DEBOUNCE_MS));
                        let app = win.app_handle().clone();
                        let _ = app.run_on_main_thread(move || {
                            let elapsed = blur::now_ms().saturating_sub(LAST_SHOWN_MS.load(Ordering::SeqCst));
                            if blur::should_hide(generation, SHOW_GENERATION.load(Ordering::SeqCst), win.is_focused().unwrap_or(true), DIALOG_OPEN.load(Ordering::Relaxed), elapsed) {
                                let _ = win.hide();
                            }
                        });
                    });
                }
            }
        });
    }

    pub fn promote_to_panel(&self, app: &AppHandle) {
        #[cfg(target_os = "macos")]
        {
            if let Some(window) = app.get_webview_window(&self.window_label) {
                crate::macos::promote_to_panel(&window);
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = app;
    }

    pub fn ensure_transparent_bg(&self, app: &AppHandle) {
        #[cfg(target_os = "macos")]
        {
            if let Some(window) = app.get_webview_window(&self.window_label) {
                crate::macos::clear_window_bg(&window);
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = app;
    }

    pub fn prepare_macos_space_behavior(&self, app: &AppHandle) {
        #[cfg(target_os = "macos")]
        {
            if let Some(window) = app.get_webview_window(&self.window_label) {
                crate::macos::prepare_window_space_behavior(&window);
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = app;
    }

    pub fn disable_macos_shadow(&self, app: &AppHandle) {
        #[cfg(target_os = "macos")]
        {
            if let Some(window) = app.get_webview_window(&self.window_label) {
                crate::macos::disable_window_shadow(&window);
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = app;
    }

    pub fn hide_standard_window_buttons(&self, app: &AppHandle) {
        #[cfg(target_os = "macos")]
        {
            if let Some(window) = app.get_webview_window(&self.window_label) {
                crate::macos::hide_standard_window_buttons(&window);
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = app;
    }

    pub fn update_tray_title(app: &AppHandle, tray_id: &str, title: &str) {
        let app_clone = app.clone();
        let tray_id = tray_id.to_string();
        let title = title.to_string();
        let _ = app.run_on_main_thread(move || {
            if let Some(tray) = app_clone.tray_by_id(&tray_id) {
                #[cfg(target_os = "macos")]
                let _ = tray.set_title(Some(&title));
                #[cfg(not(target_os = "macos"))]
                let _ = (&tray, &title);
            }
        });
    }

    pub fn update_tray_title_and_tooltip(
        app: &AppHandle,
        tray_id: &str,
        title: &str,
        tooltip: &str,
    ) {
        let app_clone = app.clone();
        let tray_id = tray_id.to_string();
        let title = title.to_string();
        let tooltip = tooltip.to_string();
        let _ = app.run_on_main_thread(move || {
            if let Some(tray) = app_clone.tray_by_id(&tray_id) {
                #[cfg(target_os = "macos")]
                let _ = tray.set_title(Some(&title));
                let _ = tray.set_tooltip(Some(&tooltip));
                #[cfg(not(target_os = "macos"))]
                let _ = &title;
            }
        });
    }
}
