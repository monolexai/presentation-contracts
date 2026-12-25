#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Rect {
    pub x: u16,
    pub y: u16,
    pub width: u16,
    pub height: u16,
}

impl Rect {
    pub fn right(&self) -> u16 {
        self.x.saturating_add(self.width)
    }

    pub fn bottom(&self) -> u16 {
        self.y.saturating_add(self.height)
    }

    pub fn contains(&self, x: u16, y: u16) -> bool {
        x >= self.x && x < self.right() && y >= self.y && y < self.bottom()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Layout {
    pub total_cols: u16,
    pub total_rows: u16,
    pub sidebar_width: u16,
    pub sidebar_visible: bool,
    pub statusbar_height: u16,
    pub main_footer_height: u16,
    pub sidebar_footer_height: u16,
}

impl Layout {
    pub fn new(cols: u16, rows: u16) -> Self {
        Self {
            total_cols: cols.max(1),
            total_rows: rows.max(1),
            sidebar_width: 30,
            sidebar_visible: true,
            statusbar_height: 2,
            main_footer_height: 0,
            sidebar_footer_height: 0,
        }
    }

    pub fn resize(&mut self, cols: u16, rows: u16) {
        self.total_cols = cols.max(1);
        self.total_rows = rows.max(1);
    }

    pub fn toggle_sidebar(&mut self) {
        self.sidebar_visible = !self.sidebar_visible;
    }

    pub fn set_sidebar_visible(&mut self, visible: bool) {
        self.sidebar_visible = visible;
    }

    pub fn set_sidebar_width(&mut self, width: u16) {
        self.sidebar_width = width;
    }

    pub fn set_statusbar_height(&mut self, height: u16) {
        self.statusbar_height = height;
    }

    pub fn set_main_footer_height(&mut self, height: u16) {
        self.main_footer_height = height;
    }

    pub fn set_sidebar_footer_height(&mut self, height: u16) {
        self.sidebar_footer_height = height;
    }

    pub fn sidebar_area(&self) -> Option<Rect> {
        if !self.sidebar_visible {
            return None;
        }
        let height = self.total_rows.saturating_sub(self.statusbar_height);
        if height == 0 || self.sidebar_width < 2 {
            return None;
        }
        Some(Rect {
            x: 0,
            y: 0,
            width: self.sidebar_width.saturating_sub(1),
            height,
        })
    }

    pub fn main_area(&self) -> Rect {
        let x = if self.sidebar_visible {
            self.sidebar_width.min(self.total_cols.saturating_sub(1))
        } else {
            0
        };
        Rect {
            x,
            y: 0,
            width: self.total_cols.saturating_sub(x).max(1),
            height: self.total_rows.saturating_sub(self.statusbar_height).max(1),
        }
    }

    pub fn statusbar_area(&self) -> Rect {
        let height = self.statusbar_height.min(self.total_rows);
        Rect {
            x: 0,
            y: self.total_rows.saturating_sub(height),
            width: self.total_cols,
            height,
        }
    }

    pub fn border_col(&self) -> Option<u16> {
        if self.sidebar_visible && self.sidebar_width > 0 && self.sidebar_width < self.total_cols {
            Some(self.sidebar_width - 1)
        } else {
            None
        }
    }

    pub fn main_content(&self) -> Rect {
        let main = self.main_area();
        Rect {
            x: main.x,
            y: main.y,
            width: main.width,
            height: main.height.saturating_sub(self.main_footer_height).max(1),
        }
    }

    pub fn main_footer(&self) -> Option<Rect> {
        if self.main_footer_height == 0 {
            return None;
        }
        let main = self.main_area();
        let height = self.main_footer_height.min(main.height);
        Some(Rect {
            x: main.x,
            y: main.y + main.height.saturating_sub(height),
            width: main.width,
            height,
        })
    }

    pub fn sidebar_content(&self) -> Option<Rect> {
        self.sidebar_area().map(|sidebar| Rect {
            x: sidebar.x,
            y: sidebar.y,
            width: sidebar.width,
            height: sidebar
                .height
                .saturating_sub(self.sidebar_footer_height)
                .max(1),
        })
    }

    pub fn sidebar_footer(&self) -> Option<Rect> {
        if self.sidebar_footer_height == 0 {
            return None;
        }
        self.sidebar_area().map(|sidebar| {
            let height = self.sidebar_footer_height.min(sidebar.height);
            Rect {
                x: sidebar.x,
                y: sidebar.y + sidebar.height.saturating_sub(height),
                width: sidebar.width,
                height,
            }
        })
    }
}

