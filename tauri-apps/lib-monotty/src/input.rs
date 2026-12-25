use crate::text::{char_width, str_width};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InputLayout {
    pub rows: Vec<String>,
    pub first_visible_row: usize,
    pub visible_rows: Vec<String>,
    pub cursor_row: usize,
    pub cursor_col: usize,
    pub cursor_visible_row: usize,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct InputBuffer {
    text: String,
    cursor_chars: usize,
}

impl InputBuffer {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn from_text(text: impl Into<String>) -> Self {
        let text = text.into();
        let cursor_chars = text.chars().count();
        Self { text, cursor_chars }
    }

    pub fn as_str(&self) -> &str {
        &self.text
    }

    pub fn cursor(&self) -> usize {
        self.cursor_chars
    }

    pub fn set_cursor(&mut self, cursor: usize) {
        self.cursor_chars = cursor.min(self.text.chars().count());
    }

    pub fn move_left(&mut self) {
        self.cursor_chars = self.cursor_chars.saturating_sub(1);
    }

    pub fn move_right(&mut self) {
        self.cursor_chars = (self.cursor_chars + 1).min(self.text.chars().count());
    }

    pub fn move_home(&mut self) {
        self.cursor_chars = 0;
    }

    pub fn move_end(&mut self) {
        self.cursor_chars = self.text.chars().count();
    }

    pub fn insert_char(&mut self, ch: char) {
        let idx = self.byte_index(self.cursor_chars);
        self.text.insert(idx, ch);
        self.cursor_chars += 1;
    }

    pub fn insert_str(&mut self, text: &str) {
        let idx = self.byte_index(self.cursor_chars);
        self.text.insert_str(idx, text);
        self.cursor_chars += text.chars().count();
    }

    pub fn insert_newline(&mut self) {
        self.insert_char('\n');
    }

    pub fn backspace(&mut self) -> bool {
        if self.cursor_chars == 0 {
            return false;
        }
        let start = self.byte_index(self.cursor_chars - 1);
        let end = self.byte_index(self.cursor_chars);
        self.text.replace_range(start..end, "");
        self.cursor_chars -= 1;
        true
    }

    pub fn delete(&mut self) -> bool {
        if self.cursor_chars >= self.text.chars().count() {
            return false;
        }
        let start = self.byte_index(self.cursor_chars);
        let end = self.byte_index(self.cursor_chars + 1);
        self.text.replace_range(start..end, "");
        true
    }

    pub fn clear(&mut self) {
        self.text.clear();
        self.cursor_chars = 0;
    }

    pub fn measure(
        &self,
        width: usize,
        max_visible_rows: usize,
        cursor_margin: usize,
    ) -> InputLayout {
        let wrap_width = width.saturating_sub(cursor_margin).max(1);
        let max_visible_rows = max_visible_rows.max(1);
        let mut rows = vec![String::new()];
        let mut row_width = 0usize;
        let mut cursor_row = 0usize;
        let mut cursor_col = 0usize;
        let mut saw_cursor = false;

        for (char_idx, ch) in self.text.chars().enumerate() {
            if char_idx == self.cursor_chars {
                cursor_row = rows.len() - 1;
                cursor_col = row_width;
                saw_cursor = true;
            }

            if ch == '\n' {
                rows.push(String::new());
                row_width = 0;
                continue;
            }

            let cw = char_width(ch);
            if row_width + cw > wrap_width {
                rows.push(String::new());
                row_width = 0;
            }
            rows.last_mut().expect("at least one row").push(ch);
            row_width += cw;
        }

        if !saw_cursor {
            cursor_row = rows.len() - 1;
            cursor_col = row_width;
        }

        if self.cursor_chars == self.text.chars().count()
            && !self.text.ends_with('\n')
            && str_width(rows.last().map(|s| s.as_str()).unwrap_or("")) >= wrap_width
        {
            rows.push(String::new());
            cursor_row = rows.len() - 1;
            cursor_col = 0;
        }

        let visible_len = rows.len().min(max_visible_rows);
        let mut first_visible_row = rows.len().saturating_sub(visible_len);
        if cursor_row < first_visible_row {
            first_visible_row = cursor_row;
        } else if cursor_row >= first_visible_row + visible_len {
            first_visible_row = cursor_row + 1 - visible_len;
        }
        let visible_rows = rows[first_visible_row..first_visible_row + visible_len].to_vec();
        let cursor_visible_row = cursor_row.saturating_sub(first_visible_row);

        InputLayout {
            rows,
            first_visible_row,
            visible_rows,
            cursor_row,
            cursor_col,
            cursor_visible_row,
        }
    }

    fn byte_index(&self, char_index: usize) -> usize {
        self.text
            .char_indices()
            .nth(char_index)
            .map(|(idx, _)| idx)
            .unwrap_or(self.text.len())
    }
}

