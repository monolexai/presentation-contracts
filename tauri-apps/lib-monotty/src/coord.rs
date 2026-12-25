use crate::text::cell_width;

pub fn code_units_to_cells(text: &str, utf16_offset: i64) -> usize {
    if utf16_offset <= 0 {
        return 0;
    }
    let utf16_len: usize = text.chars().map(|c| c.len_utf16()).sum();
    let clamped = (utf16_offset as usize).min(utf16_len);
    let mut cells = 0;
    let mut i = 0usize;
    for ch in text.chars() {
        if i >= clamped {
            break;
        }
        cells += cell_width(ch as u32);
        i += ch.len_utf16();
    }
    cells
}

pub fn utf16_to_char_idx(text: &str, utf16: usize) -> usize {
    let mut u = 0usize;
    for (ci, ch) in text.chars().enumerate() {
        let next = u + ch.len_utf16();
        if utf16 < next {
            return ci;
        }
        u = next;
    }
    text.chars().count()
}

pub fn char_idx_to_utf16(text: &str, char_idx: usize) -> usize {
    text.chars().take(char_idx).map(|c| c.len_utf16()).sum()
}

pub fn offset_to_cell(text: &str, utf16_offset: usize, wrap_width: usize) -> (usize, usize) {
    let wrap_width = wrap_width.max(1);
    let target = utf16_to_char_idx(text, utf16_offset);
    let mut row = 0usize;
    let mut row_width = 0usize;
    for (ci, ch) in text.chars().enumerate() {
        if ch == '\n' {
            if ci == target {
                return (row_width, row);
            }
            row += 1;
            row_width = 0;
            continue;
        }
        let cw = cell_width(ch as u32);
        if row_width + cw > wrap_width {
            row += 1;
            row_width = 0;
        }
        if ci == target {
            return (row_width, row);
        }
        row_width += cw;
    }
    (row_width, row)
}

