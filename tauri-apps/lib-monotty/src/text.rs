pub fn cell_width(cp: u32) -> usize {
    if cp == 0x200B || cp == 0x200C || cp == 0x200D || cp == 0xFEFF {
        return 0;
    }
    if (0x0300..=0x036F).contains(&cp) {
        return 0;
    }
    if (0x1AB0..=0x1AFF).contains(&cp) {
        return 0;
    }
    if (0x1DC0..=0x1DFF).contains(&cp) {
        return 0;
    }
    if (0x20D0..=0x20FF).contains(&cp) {
        return 0;
    }
    if (0xFE00..=0xFE0F).contains(&cp) {
        return 0;
    }
    if (0xFE20..=0xFE2F).contains(&cp) {
        return 0;
    }
    if (0xE0100..=0xE01EF).contains(&cp) {
        return 0;
    }

    if cp < 0x1100 {
        return 1;
    }

    if cp <= 0x115F
        || (0x2329..=0x232A).contains(&cp)
        || (0x2E80..=0x303E).contains(&cp)
        || (0x3041..=0x33FF).contains(&cp)
        || (0x3400..=0x4DBF).contains(&cp)
        || (0x4E00..=0x9FFF).contains(&cp)
        || (0xA000..=0xA4CF).contains(&cp)
        || (0xAC00..=0xD7A3).contains(&cp)
        || (0xF900..=0xFAFF).contains(&cp)
        || (0xFE30..=0xFE4F).contains(&cp)
        || (0xFF00..=0xFF60).contains(&cp)
        || (0xFFE0..=0xFFE6).contains(&cp)
        || (0x1F300..=0x1F64F).contains(&cp)
        || (0x1F680..=0x1F6FF).contains(&cp)
        || (0x1F700..=0x1F77F).contains(&cp)
        || (0x1F780..=0x1F7FF).contains(&cp)
        || (0x1F800..=0x1F8FF).contains(&cp)
        || (0x1F900..=0x1F9FF).contains(&cp)
        || (0x1FA00..=0x1FAFF).contains(&cp)
        || (0x1FB00..=0x1FBFF).contains(&cp)
        || (0x20000..=0x2FFFD).contains(&cp)
        || (0x30000..=0x3FFFD).contains(&cp)
    {
        return 2;
    }

    1
}

pub fn char_width(c: char) -> usize {
    cell_width(c as u32)
}

pub fn str_width(s: &str) -> usize {
    s.chars().map(char_width).sum()
}

pub fn visible_width(s: &str) -> usize {
    let mut width = 0;
    let mut in_escape = false;
    for c in s.chars() {
        if in_escape {
            if c.is_ascii_alphabetic() {
                in_escape = false;
            }
            continue;
        }
        if c == '\x1b' {
            in_escape = true;
            continue;
        }
        width += char_width(c);
    }
    width
}

pub fn strip_sgr(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_escape = false;
    for c in s.chars() {
        if in_escape {
            if c.is_ascii_alphabetic() {
                in_escape = false;
            }
            continue;
        }
        if c == '\x1b' {
            in_escape = true;
            continue;
        }
        out.push(c);
    }
    out
}

pub fn truncate_to_width(s: &str, max_width: usize) -> &str {
    let mut width = 0;
    for (i, c) in s.char_indices() {
        let w = char_width(c);
        if width + w > max_width {
            return &s[..i];
        }
        width += w;
    }
    s
}

pub fn pad_to_width(s: &str, target: usize) -> String {
    let w = str_width(s);
    if w >= target {
        truncate_to_width(s, target).to_string()
    } else {
        format!("{}{}", s, " ".repeat(target - w))
    }
}

pub fn wrap_logical_lines(text: &str, width: usize) -> Vec<String> {
    let width = width.max(1);
    let mut rows = Vec::new();
    for logical in text.split('\n') {
        if logical.is_empty() {
            rows.push(String::new());
            continue;
        }
        let mut rest = logical;
        while !rest.is_empty() {
            let chunk = truncate_to_width(rest, width);
            if chunk.is_empty() {
                break;
            }
            rows.push(chunk.to_string());
            rest = &rest[chunk.len()..];
        }
    }
    if rows.is_empty() {
        rows.push(String::new());
    }
    rows
}

pub fn terminal_char_width(c: char) -> usize {
    unicode_width::UnicodeWidthChar::width(c).unwrap_or(0)
}

pub fn terminal_str_width(s: &str) -> usize {
    unicode_width::UnicodeWidthStr::width(s)
}

pub fn terminal_truncate_to_width(s: &str, max_width: usize) -> &str {
    let mut width = 0;
    for (i, c) in s.char_indices() {
        let w = terminal_char_width(c);
        if width + w > max_width {
            return &s[..i];
        }
        width += w;
    }
    s
}

pub fn terminal_fit_to_width(s: &str, max: usize) -> String {
    let mut out = String::new();
    let mut used = 0usize;
    let mut chars_iter = s.chars().peekable();
    while let Some(ch) = chars_iter.next() {
        let w = terminal_char_width(ch);
        if used + w > max.saturating_sub(1) && chars_iter.peek().is_some() {
            out.push('…');
            used += 1;
            break;
        }
        if used + w > max {
            break;
        }
        out.push(ch);
        used += w;
    }
    while used < max {
        out.push(' ');
        used += 1;
    }
    out
}

pub fn terminal_pad_to_width(s: &str, target: usize) -> String {
    let w = terminal_str_width(s);
    if w >= target {
        let t = terminal_truncate_to_width(s, target);
        let tw = terminal_str_width(t);
        format!("{}{}", t, " ".repeat(target - tw))
    } else {
        format!("{}{}", s, " ".repeat(target - w))
    }
}

