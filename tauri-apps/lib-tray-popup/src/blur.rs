use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

pub(crate) static LAST_SHOWN_MS: AtomicU64 = AtomicU64::new(0);
pub(crate) static SHOW_GENERATION: AtomicU64 = AtomicU64::new(0);

pub(crate) fn mark_shown() {
    LAST_SHOWN_MS.store(now_ms(), Ordering::SeqCst);
    SHOW_GENERATION.fetch_add(1, Ordering::SeqCst);
}

pub(crate) fn should_hide(generation: u64, current: u64, focused: bool, dialog_open: bool, elapsed_ms: u64) -> bool {
    generation == current && !focused && !dialog_open && elapsed_ms >= GRACE_PERIOD_MS
}

pub(crate) static DIALOG_OPEN: AtomicBool = AtomicBool::new(false);

pub(crate) const GRACE_PERIOD_MS: u64 = 400;

pub(crate) const DEBOUNCE_MS: u64 = 200;

pub fn set_dialog_open(open: bool) {
    DIALOG_OPEN.store(open, Ordering::Relaxed);
}

pub(crate) fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

