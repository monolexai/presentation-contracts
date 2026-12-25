use crate::geometry::Rect;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CursorPosition {
    pub screen_x: u16,
    pub screen_y: u16,
    pub visible: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CursorUpdate {
    pub cursor_x: u16,
    pub cursor_y: u16,
    pub at_bottom: bool,
    pub cursor_visible: bool,
    pub inverse_cursor: Option<(u16, u16)>,
    pub cache_inverse: Option<(u16, u16)>,
}

#[derive(Debug, Clone)]
pub struct CursorTracker {
    prev_cursor: Option<CursorPosition>,
    current_cursor: Option<CursorPosition>,
    prev_inverse: Option<CursorPosition>,
    current_inverse: Option<CursorPosition>,
    hold_position: Option<CursorPosition>,
    hold_frames_remaining: u8,
    inverse_mode: bool,
    viewport: Rect,
    hold_frames: u8,
    max_hold_jump_x: u16,
    max_hold_jump_y: u16,
}

const CARET_COINCIDENCE_X: u16 = 2;

impl Default for CursorTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl CursorTracker {
    pub fn new() -> Self {
        Self {
            prev_cursor: None,
            current_cursor: None,
            prev_inverse: None,
            current_inverse: None,
            hold_position: None,
            hold_frames_remaining: 0,
            inverse_mode: false,
            viewport: Rect::default(),
            hold_frames: 6,
            max_hold_jump_x: 10,
            max_hold_jump_y: 3,
        }
    }

    pub fn set_viewport(&mut self, viewport: Rect) {
        self.viewport = viewport;
    }

    pub fn set_hold_policy(&mut self, hold_frames: u8, max_jump_x: u16, max_jump_y: u16) {
        self.hold_frames = hold_frames;
        self.max_hold_jump_x = max_jump_x;
        self.max_hold_jump_y = max_jump_y;
    }

    pub fn is_inverse_mode(&self) -> bool {
        self.inverse_mode
    }

    pub fn is_virtual_cursor_mode(&self, cursor_visible: bool, alt_buffer: bool) -> bool {
        if !self.inverse_mode {
            return false;
        }
        if !cursor_visible {
            return true;
        }
        if !alt_buffer {
            return false;
        }
        match (self.stable_cursor(), self.current_cursor) {
            (Some(inv), Some(caret)) => {
                inv.screen_y == caret.screen_y
                    && inv.screen_x.abs_diff(caret.screen_x) <= CARET_COINCIDENCE_X
            }
            _ => false,
        }
    }

    pub fn hold_frames_remaining(&self) -> u8 {
        self.hold_frames_remaining
    }

    pub fn update(&mut self, update: CursorUpdate) {
        self.prev_cursor = self.current_cursor;
        let real = CursorPosition {
            screen_x: self.viewport.x + update.cursor_x,
            screen_y: self.viewport.y + update.cursor_y,
            visible: update.at_bottom
                && update.cursor_visible
                && update.cursor_x < self.viewport.width
                && update.cursor_y < self.viewport.height,
        };
        self.current_cursor = Some(real);

        self.prev_inverse = self.current_inverse;
        let effective_inverse = update.inverse_cursor.or(update.cache_inverse);

        if let Some((inv_x, inv_y)) = effective_inverse {
            let new_pos = CursorPosition {
                screen_x: self.viewport.x + inv_x,
                screen_y: self.viewport.y + inv_y,
                visible: update.at_bottom
                    && inv_x < self.viewport.width
                    && inv_y < self.viewport.height,
            };
            if self.hold_frames_remaining > 0 {
                if let Some(hold) = self.hold_position {
                    let dx = new_pos.screen_x.abs_diff(hold.screen_x);
                    let dy = new_pos.screen_y.abs_diff(hold.screen_y);
                    if dx > self.max_hold_jump_x || dy > self.max_hold_jump_y {
                        self.current_inverse = None;
                        self.hold_frames_remaining = self.hold_frames_remaining.saturating_sub(1);
                        if self.hold_frames_remaining == 0 {
                            self.accept_inverse(new_pos);
                        }
                    } else {
                        self.accept_inverse(new_pos);
                        self.hold_frames_remaining = 0;
                    }
                } else {
                    self.accept_inverse(new_pos);
                }
            } else {
                self.accept_inverse(new_pos);
            }
        } else if self.inverse_mode {
            self.current_inverse = None;
            if self.hold_frames_remaining == 0 {
                self.hold_frames_remaining = self.hold_frames;
            } else {
                self.hold_frames_remaining -= 1;
                if self.hold_frames_remaining == 0 {
                    self.inverse_mode = false;
                    self.hold_position = None;
                }
            }
        } else {
            self.current_inverse = None;
        }
    }

    pub fn stable_cursor(&self) -> Option<CursorPosition> {
        if self.inverse_mode {
            self.hold_position
                .or(self.current_inverse)
                .or(self.prev_inverse)
                .or(self.current_cursor)
        } else {
            self.current_cursor.or(self.prev_cursor)
        }
    }

    pub fn real_cursor(&self) -> Option<CursorPosition> {
        self.current_cursor.or(self.prev_cursor)
    }

    fn accept_inverse(&mut self, pos: CursorPosition) {
        self.current_inverse = Some(pos);
        self.hold_position = Some(pos);
        self.inverse_mode = true;
    }
}

