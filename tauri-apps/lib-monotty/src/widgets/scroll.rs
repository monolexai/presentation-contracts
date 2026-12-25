#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScrollWindow {
    total: usize,
    viewport: usize,
    offset: usize,
}

impl ScrollWindow {
    pub fn new(total: usize, viewport: usize) -> Self {
        Self {
            total,
            viewport: viewport.max(1),
            offset: 0,
        }
    }

    pub fn total(&self) -> usize {
        self.total
    }

    pub fn viewport(&self) -> usize {
        self.viewport
    }

    pub fn offset(&self) -> usize {
        self.offset
    }

    pub fn set_total(&mut self, total: usize) {
        self.total = total;
        self.clamp();
    }

    pub fn set_viewport(&mut self, viewport: usize) {
        self.viewport = viewport.max(1);
        self.clamp();
    }

    pub fn max_offset(&self) -> usize {
        self.total.saturating_sub(self.viewport)
    }

    fn clamp(&mut self) {
        let max = self.max_offset();
        if self.offset > max {
            self.offset = max;
        }
    }

    pub fn visible(&self) -> std::ops::Range<usize> {
        let start = self.offset.min(self.total);
        let end = (start + self.viewport).min(self.total);
        start..end
    }

    pub fn ensure_visible(&mut self, index: usize) {
        if self.total == 0 {
            return;
        }
        let i = index.min(self.total - 1);
        if i < self.offset {
            self.offset = i;
        } else if i >= self.offset + self.viewport {
            self.offset = i + 1 - self.viewport;
        }
        self.clamp();
    }

    pub fn line_up(&mut self) {
        self.offset = self.offset.saturating_sub(1);
    }

    pub fn line_down(&mut self) {
        self.offset = (self.offset + 1).min(self.max_offset());
    }

    pub fn page_up(&mut self) {
        self.offset = self.offset.saturating_sub(self.viewport);
    }

    pub fn page_down(&mut self) {
        self.offset = (self.offset + self.viewport).min(self.max_offset());
    }

    pub fn home(&mut self) {
        self.offset = 0;
    }

    pub fn end(&mut self) {
        self.offset = self.max_offset();
    }

    pub fn thumb(&self, track: u16) -> Option<(u16, u16)> {
        if self.total <= self.viewport || track == 0 {
            return None;
        }
        let track = track as usize;
        let h = ((self.viewport * track) / self.total).max(1).min(track);
        let max_off = self.max_offset();
        let y = if max_off == 0 {
            0
        } else {
            (self.offset * (track - h) + max_off / 2) / max_off
        };
        Some((y as u16, h as u16))
    }
}

