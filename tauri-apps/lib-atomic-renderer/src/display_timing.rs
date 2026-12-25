use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use std::time::Duration;

#[derive(Clone, Debug)]
pub struct DisplayTimingShared {
    effective_hz: Arc<AtomicU32>,
}

impl DisplayTimingShared {
    pub fn fixed(hz: u32) -> Self {
        Self {
            effective_hz: Arc::new(AtomicU32::new(hz)),
        }
    }

    pub fn from_arc(effective_hz: Arc<AtomicU32>) -> Self {
        Self { effective_hz }
    }

    pub fn hz(&self) -> u32 {
        self.effective_hz.load(Ordering::Relaxed)
    }

    pub fn frames(&self, n: u32) -> Duration {
        let hz = self.effective_hz.load(Ordering::Relaxed).max(1);
        let frame_ns = 1_000_000_000u64 / hz as u64;
        Duration::from_nanos(frame_ns * n as u64)
    }
}

impl Default for DisplayTimingShared {
    fn default() -> Self {
        Self::fixed(60)
    }
}
