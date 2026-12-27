use std::sync::{Mutex, MutexGuard};
use std::time::Duration;
#[cfg(not(target_arch = "wasm32"))]
use std::time::Instant;
#[cfg(target_arch = "wasm32")]
use web_time::Instant;

use alacritty_terminal::vte::ansi::Timeout;
use alacritty_terminal::vte::{Params, Parser, Perform};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum CsiSyncTransition {
    Begin,
    Extend,
    Released,
}

#[derive(Debug)]
pub(super) struct ObservedSyncTimeout {
    deadline: Option<Instant>,
    transitions: Mutex<Vec<CsiSyncTransition>>,
}

impl Default for ObservedSyncTimeout {
    fn default() -> Self {
        Self {
            deadline: None,
            transitions: Mutex::new(Vec::new()),
        }
    }
}

impl ObservedSyncTimeout {
    fn lock_transitions(&self) -> MutexGuard<'_, Vec<CsiSyncTransition>> {
        self.transitions
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub(super) fn deadline(&self) -> Option<Instant> {
        self.deadline
    }

    pub(super) fn take_transitions(&self) -> Vec<CsiSyncTransition> {
        std::mem::take(&mut *self.lock_transitions())
    }

    fn record(&self, transition: CsiSyncTransition) {
        self.lock_transitions().push(transition);
    }
}

impl Timeout for ObservedSyncTimeout {
    fn set_timeout(&mut self, duration: Duration) {
        let transition = if self.deadline.is_some() {
            CsiSyncTransition::Extend
        } else {
            CsiSyncTransition::Begin
        };
        self.deadline = Some(Instant::now() + duration);
        self.record(transition);
    }

    fn clear_timeout(&mut self) {
        if self.deadline.take().is_some() {
            self.record(CsiSyncTransition::Released);
        }
    }

    fn pending_timeout(&self) -> bool {
        self.deadline.is_some()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum ProtocolObservation {
    LegacyBegin,
    LegacyEnd,
    HardReset,
    CursorStyle(u8),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LegacyDcsMarker {
    Begin,
    End,
}

#[derive(Default)]
struct LegacyDcsPerformer {
    hooked: Option<LegacyDcsMarker>,
    unhooked: Option<LegacyDcsMarker>,
    events: Vec<ProtocolObservation>,
}

impl Perform for LegacyDcsPerformer {
    fn hook(&mut self, params: &Params, intermediates: &[u8], ignore: bool, action: char) {
        self.unhooked = None;
        self.hooked = if ignore || intermediates != b"=" || action != 's' {
            None
        } else {
            let mut parameters = params.iter();
            let first = parameters.next();
            if parameters.next().is_some() {
                None
            } else {
                match first {
                    Some([1]) => Some(LegacyDcsMarker::Begin),
                    Some([2]) => Some(LegacyDcsMarker::End),
                    _ => None,
                }
            }
        };
    }

    fn unhook(&mut self) {
        self.unhooked = self.hooked.take();
    }

    fn execute(&mut self, byte: u8) {
        if matches!(byte, 0x18 | 0x1a) {
            self.unhooked = None;
        }
    }

    fn esc_dispatch(&mut self, intermediates: &[u8], ignore: bool, byte: u8) {
        if !ignore && intermediates.is_empty() && byte == b'\\' {
            if let Some(marker) = self.unhooked.take() {
                self.events.push(match marker {
                    LegacyDcsMarker::Begin => ProtocolObservation::LegacyBegin,
                    LegacyDcsMarker::End => ProtocolObservation::LegacyEnd,
                });
            }
        } else {
            self.unhooked = None;
        }
        if !ignore && intermediates.is_empty() && byte == b'c' {
            self.events.push(ProtocolObservation::HardReset);
        }
    }

    fn csi_dispatch(&mut self, params: &Params, intermediates: &[u8], ignore: bool, action: char) {
        if !ignore && intermediates == b" " && action == 'q' {
            let style = params.iter().next().map_or(0, |param| param[0]);
            if style <= 6 {
                self.events.push(ProtocolObservation::CursorStyle(style as u8));
            }
        }
        if !ignore && intermediates == b"!" && action == 'p' {
            self.events.push(ProtocolObservation::CursorStyle(0));
        }
    }
}

#[derive(Default)]
pub(super) struct ProtocolObserver {
    parser: Parser,
    performer: LegacyDcsPerformer,
}

impl ProtocolObserver {
    pub(super) fn observe(&mut self, data: &[u8]) -> Vec<ProtocolObservation> {
        self.parser.advance(&mut self.performer, data);
        std::mem::take(&mut self.performer.events)
    }

    pub(super) fn reset(&mut self) {
        *self = Self::default();
    }

    #[cfg(feature = "exact-cut")]
    pub(super) fn is_ground(&self) -> bool {
        self.parser.is_ground()
    }
}

