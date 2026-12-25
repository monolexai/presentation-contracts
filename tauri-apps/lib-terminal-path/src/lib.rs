use std::path::Path;

use lib_atomic_renderer::atomic_state::source_text_lines;
use lib_atomic_renderer::{AtomicState, DisplayTimingShared};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GridRow {
    pub text: String,
    pub wrapped: bool,
}

pub fn rows_from_lines(lines: &[String]) -> Vec<GridRow> {
    lines
        .iter()
        .map(|text| GridRow {
            text: text.trim_end().to_string(),
            wrapped: false,
        })
        .collect()
}

pub fn rows_from_pty_bytes(bytes: &[u8], cols: u16, rows: u16) -> Vec<GridRow> {
    let mut state = AtomicState::new(cols, rows.max(4), DisplayTimingShared::default());
    state.feed(bytes);
    if !bytes.ends_with(b"\n") {
        state.feed(b"\n");
    }
    let Some(commit) = state.pull_commit() else {
        return Vec::new();
    };
    let texts = source_text_lines(&commit.snapshot);
    let mut out: Vec<GridRow> = Vec::with_capacity(commit.snapshot.lines.len());
    let mut previous_wraps = false;
    for (line, (_, text)) in commit.snapshot.lines.iter().zip(texts) {
        out.push(GridRow {
            text: text.trim_end().to_string(),
            wrapped: previous_wraps,
        });
        previous_wraps = line.wraps_to_next;
    }
    while out
        .last()
        .is_some_and(|row| row.text.is_empty() && !row.wrapped)
    {
        out.pop();
    }
    out
}

pub fn resolve_from_grid(rows: &[GridRow], selected: usize) -> String {
    if rows.is_empty() {
        return String::new();
    }
    let selected = selected.min(rows.len() - 1);

    let mut start = selected;
    while start > 0 && rows[start].wrapped {
        start -= 1;
    }
    let mut end = selected;
    while end + 1 < rows.len() && rows[end + 1].wrapped {
        end += 1;
    }

    let mut block = String::new();
    for row in rows.iter().take(end + 1).skip(start) {
        let text = row.text.trim_end();
        if block.is_empty() {
            block.push_str(text);
        } else if row.wrapped {
            block.push_str(text);
        } else {
            block.push('\n');
            block.push_str(text);
        }
    }

    let above = if start > 0 {
        rows[start - 1].text.trim_end().to_string()
    } else {
        String::new()
    };
    let below = if end + 1 < rows.len() {
        rows[end + 1].text.clone()
    } else {
        String::new()
    };

    extract_path(&reconstruct(&block, &above, &below))
}

pub fn path_exists(path: &str) -> bool {
    !path.is_empty() && Path::new(path).exists()
}

fn collapse_wrapped_lines(text: &str) -> String {
    let mut out = String::new();
    let mut first = true;
    for line in text.replace("\r\n", "\n").split('\n') {
        if first {
            out.push_str(line);
            first = false;
            continue;
        }
        let indent = line.starts_with(' ') || line.starts_with('\t');
        let rest = line.trim_start();
        if indent && starts_path_token(rest) {
            out.push_str(rest);
        } else {
            out.push('\n');
            out.push_str(line);
        }
    }
    out
}

fn reconstruct(selection: &str, above: &str, below: &str) -> String {
    let mut text = collapse_wrapped_lines(selection);
    let above = above.trim_end();
    let selection_is_absolute = contains_absolute(&text);
    let selection_as_continuation =
        looks_like_hard_continuation(&text) || looks_like_hard_continuation(&format!(" {text}"));

    if !above.is_empty()
        && looks_like_unfinished(above)
        && selection_as_continuation
        && !selection_is_absolute
    {
        text = format!("{above}{}", text.trim_start());
    }

    if looks_like_unfinished(&text) && looks_like_hard_continuation(below) {
        text = format!("{}{}", text.trim_end(), below.trim_start());
    }

    text
}

fn extract_path(text: &str) -> String {
    let joined = collapse_wrapped_lines(text);
    let joined = joined.trim();
    if joined.is_empty() {
        return String::new();
    }

    if let Some(path) = extract_tool_path(joined) {
        return strip_trailing_junk(&path);
    }
    if let Some(path) = extract_absolute(joined) {
        return strip_trailing_junk(&path);
    }
    strip_trailing_junk(joined)
}

fn extract_tool_path(text: &str) -> Option<String> {
    const TOOLS: &[&str] = &[
        "Read",
        "Write",
        "Edit",
        "MultiEdit",
        "NotebookRead",
        "Glob",
        "Grep",
    ];
    for tool in TOOLS {
        let needle = format!("{tool}(");
        if let Some(start) = text.find(&needle) {
            let after = &text[start + needle.len()..];
            let after = after.trim_start();
            if let Some(quoted) = strip_quoted(after) {
                return Some(quoted);
            }
            let end = after
                .find(|c: char| c == ')' || c.is_whitespace())
                .unwrap_or(after.len());
            if end > 0 {
                return Some(after[..end].to_string());
            }
        }
    }
    None
}

fn strip_quoted(after: &str) -> Option<String> {
    let bytes = after.as_bytes();
    let quote = *bytes.first()?;
    if quote != b'"' && quote != b'\'' {
        return None;
    }
    let rest = &after[1..];
    let end = rest.find(quote as char)?;
    Some(rest[..end].to_string())
}

fn extract_absolute(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'/' || (bytes[i] == b'~' && bytes.get(i + 1) == Some(&b'/')) {
            if i > 0 {
                let prev = bytes[i - 1];
                if !(prev.is_ascii_whitespace() || matches!(prev, b'(' | b'`')) {
                    i += 1;
                    continue;
                }
            }
            let rest = &text[i..];
            let end = rest
                .find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '('))
                .unwrap_or(rest.len());
            return Some(rest[..end].to_string());
        }
        i += 1;
    }
    None
}

fn looks_like_hard_continuation(line: &str) -> bool {
    if !(line.starts_with(' ') || line.starts_with('\t')) {
        return false;
    }
    let trimmed = line.trim_start();
    if trimmed.is_empty() || is_new_row_marker(trimmed) || is_result_line(trimmed) {
        return false;
    }
    if trimmed.starts_with('/') || trimmed.starts_with("~/") {
        return false;
    }
    starts_path_token(trimmed)
}

fn looks_like_unfinished(line: &str) -> bool {
    let trimmed = line.trim_end();
    if trimmed.is_empty() || !(trimmed.contains('/') || trimmed.contains('~')) {
        return false;
    }
    if is_complete_file(trimmed) {
        return false;
    }
    trimmed
        .chars()
        .last()
        .is_some_and(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '/' | '-'))
}

fn is_complete_file(line: &str) -> bool {
    let stripped = line.trim_end_matches(|c| matches!(c, ')' | '"' | '\''));
    let Some((_, ext)) = stripped.rsplit_once('.') else {
        return false;
    };
    (1..=10).contains(&ext.len()) && ext.chars().all(|c| c.is_ascii_alphanumeric())
}

fn is_new_row_marker(s: &str) -> bool {
    s.starts_with('⏺')
        || s.starts_with('✓')
        || s.starts_with('✗')
        || s.starts_with('✔')
        || s.starts_with('✘')
        || s.starts_with('❯')
        || s.starts_with('$')
        || s.starts_with('●')
        || s.starts_with('○')
        || s.starts_with('⎿')
        || s.starts_with('›')
        || s.starts_with('»')
}

fn is_result_line(s: &str) -> bool {
    (s.starts_with("Read ") || s.starts_with("Wrote ") || s.starts_with("Edited "))
        && s.contains(" line")
}

fn starts_path_token(s: &str) -> bool {
    s.starts_with(|c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '~'))
}

fn contains_absolute(text: &str) -> bool {
    extract_absolute(text).is_some()
}

fn strip_trailing_junk(path: &str) -> String {
    path.trim_end_matches(|c| matches!(c, ')' | ',' | '.' | ';'))
        .to_string()
}

