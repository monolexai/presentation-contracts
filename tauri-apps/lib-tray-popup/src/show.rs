use tauri::{tray::TrayIcon, AppHandle, Emitter, WebviewWindow};

trait Popup {
    fn restore(&self) -> Result<(), String>;
    fn refresh(&self) -> Result<(), String>;
    fn anchor(&self) -> Result<(), String>;
    fn mark_shown(&self);
    fn show(&self) -> Result<(), String>;
    fn focus(&self) -> Result<(), String>;
    fn visible(&self) -> Result<bool, String>;
    fn minimized(&self) -> Result<bool, String>;
    fn focused(&self) -> Result<bool, String>;
}

fn transaction(popup: &impl Popup) -> Result<(), String> {
    popup.restore()?;
    popup.refresh()?;
    popup.anchor()?;
    popup.mark_shown();
    popup.show()?;
    popup.focus()?;
    popup.anchor()?;
    if !popup.visible()? || popup.minimized()? || !popup.focused()? {
        return Err("popup Show completed without native visible, restored and focused readback".into());
    }
    Ok(())
}

struct NativePopup<'a> { app: &'a AppHandle, window: &'a WebviewWindow, tray: &'a TrayIcon }
impl Popup for NativePopup<'_> {
    fn restore(&self) -> Result<(), String> {
        #[cfg(target_os = "macos")]
        self.app.show().map_err(|e| e.to_string())?;
        self.window.unminimize().map_err(|e| e.to_string())
    }
    fn refresh(&self) -> Result<(), String> { self.app.emit_to(self.window.label(), "tray-popup-show", ()).map_err(|e| e.to_string()) }
    fn anchor(&self) -> Result<(), String> { crate::position_window_near_tray(self.window, self.tray).map_err(|e| e.to_string()) }
    fn mark_shown(&self) { crate::blur::mark_shown(); }
    fn show(&self) -> Result<(), String> { self.window.show().map_err(|e| e.to_string()) }
    fn focus(&self) -> Result<(), String> { self.window.set_focus().map_err(|e| e.to_string()) }
    fn visible(&self) -> Result<bool, String> { self.window.is_visible().map_err(|e| e.to_string()) }
    fn minimized(&self) -> Result<bool, String> { self.window.is_minimized().map_err(|e| e.to_string()) }
    fn focused(&self) -> Result<bool, String> { self.window.is_focused().map_err(|e| e.to_string()) }
}

pub(crate) fn native(app: &AppHandle, window: &WebviewWindow, tray: &TrayIcon) -> Result<(), String> {
    transaction(&NativePopup { app, window, tray })
}

