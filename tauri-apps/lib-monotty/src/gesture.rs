#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SpaceTap<T> {
    Armed,
    Accept(T),
    DoubleTap,
}

#[derive(Debug, Clone)]
pub struct DoubleTapSpace<T> {
    armed: bool,
    armed_at: u64,
    captured: Option<T>,
    window: u64,
}

impl<T> Default for DoubleTapSpace<T> {
    fn default() -> Self {
        Self::new()
    }
}

impl<T> DoubleTapSpace<T> {
    pub fn new() -> Self {
        Self {
            armed: false,
            armed_at: 0,
            captured: None,
            window: 1200,
        }
    }

    pub fn set_window(&mut self, window: u64) {
        self.window = window;
    }

    pub fn is_armed(&self) -> bool {
        self.armed
    }

    pub fn on_space(&mut self, suggestion: Option<T>, now: u64) -> SpaceTap<T> {
        if self.armed && now.saturating_sub(self.armed_at) <= self.window {
            self.armed = false;
            return match self.captured.take() {
                Some(s) => SpaceTap::Accept(s),
                None => SpaceTap::DoubleTap,
            };
        }
        self.armed = true;
        self.armed_at = now;
        self.captured = suggestion;
        SpaceTap::Armed
    }

    pub fn on_other(&mut self) -> bool {
        let was = self.armed;
        self.armed = false;
        self.captured = None;
        was
    }

    pub fn tick(&mut self, now: u64) -> bool {
        if self.armed && now.saturating_sub(self.armed_at) > self.window {
            self.armed = false;
            self.captured = None;
            return true;
        }
        false
    }
}

