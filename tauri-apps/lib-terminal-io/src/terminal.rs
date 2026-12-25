pub use crate::platform::{enable_raw_mode, disable_raw_mode, is_raw_mode_enabled, size, window_size};
pub use crate::output::{Clear, ClearType, BeginSynchronizedUpdate, EndSynchronizedUpdate,
    EnableLineWrap, DisableLineWrap, EnterAlternateScreen, LeaveAlternateScreen};

#[derive(Debug, Clone, Copy)]
pub struct WindowSize {
    pub columns: u16,
    pub rows: u16,
    pub width: u16,
    pub height: u16,
}

pub fn supports_keyboard_enhancement() -> std::io::Result<bool> {
    #[cfg(unix)]
    return Ok(matches!(crate::event::query(crate::Query::Keyboard)?, crate::event::Packet::Keyboard));
    #[cfg(windows)]
    Ok(false)
}
