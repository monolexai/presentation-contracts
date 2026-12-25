use alacritty_terminal::term::cell::{Cell, Flags};
use alacritty_terminal::vte::ansi::{Color as AlacrittyColor, NamedColor};
use lru::LruCache;
use std::cell::RefCell;
use unicode_width::UnicodeWidthChar;

use crate::atomic_cell_converter::XtermCell;

mod content {
    pub const CODEPOINT_MASK: u32 = 0x1FFFFF;
    pub const IS_COMBINED_MASK: u32 = 0x200000;
    pub const WIDTH_SHIFT: u32 = 22;
}

mod color_mode {
    pub const CM_DEFAULT: u32 = 0x0000000;
    pub const CM_P16: u32 = 0x1000000;
    pub const CM_P256: u32 = 0x2000000;
    pub const CM_RGB: u32 = 0x3000000;
}

mod fg_flags {
    pub const INVERSE: u32 = 0x04000000;
    pub const BOLD: u32 = 0x08000000;
    pub const UNDERLINE: u32 = 0x10000000;
    pub const INVISIBLE: u32 = 0x40000000;
    pub const STRIKETHROUGH: u32 = 0x80000000;
}

mod bg_flags {
    pub const ITALIC: u32 = 0x04000000;
    pub const DIM: u32 = 0x08000000;
    pub const HAS_EXTENDED: u32 = 0x10000000;
}

#[inline]
fn named_ansi_index(named: NamedColor) -> Option<usize> {
    match named {
        NamedColor::Black => Some(0),
        NamedColor::Red => Some(1),
        NamedColor::Green => Some(2),
        NamedColor::Yellow => Some(3),
        NamedColor::Blue => Some(4),
        NamedColor::Magenta => Some(5),
        NamedColor::Cyan => Some(6),
        NamedColor::White => Some(7),
        NamedColor::BrightBlack => Some(8),
        NamedColor::BrightRed => Some(9),
        NamedColor::BrightGreen => Some(10),
        NamedColor::BrightYellow => Some(11),
        NamedColor::BrightBlue => Some(12),
        NamedColor::BrightMagenta => Some(13),
        NamedColor::BrightCyan => Some(14),
        NamedColor::BrightWhite => Some(15),
        _ => None,
    }
}

#[inline]
fn named_dim_base_index(named: NamedColor) -> Option<usize> {
    match named {
        NamedColor::DimBlack => Some(0),
        NamedColor::DimRed => Some(1),
        NamedColor::DimGreen => Some(2),
        NamedColor::DimYellow => Some(3),
        NamedColor::DimBlue => Some(4),
        NamedColor::DimMagenta => Some(5),
        NamedColor::DimCyan => Some(6),
        NamedColor::DimWhite => Some(7),
        _ => None,
    }
}

fn convert_color_xterm_clean(color: &AlacrittyColor) -> u32 {
    match color {
        AlacrittyColor::Named(named) => {
            if let Some(index) = named_ansi_index(*named) {
                return color_mode::CM_P16 | (index as u32);
            }
            if let Some(index) = named_dim_base_index(*named) {
                return color_mode::CM_P16 | (index as u32);
            }

            match *named {
                NamedColor::Foreground
                | NamedColor::Background
                | NamedColor::BrightForeground
                | NamedColor::DimForeground
                | NamedColor::Cursor => color_mode::CM_DEFAULT,
                other => {
                    let raw = other as usize;
                    if raw < 16 {
                        color_mode::CM_P16 | (raw as u32)
                    } else {
                        color_mode::CM_DEFAULT
                    }
                }
            }
        }
        AlacrittyColor::Indexed(idx) => {
            let index = *idx as usize;
            if index < 16 {
                color_mode::CM_P16 | (index as u32)
            } else {
                color_mode::CM_P256 | (index as u32)
            }
        }
        AlacrittyColor::Spec(rgb) => {
            color_mode::CM_RGB | ((rgb.r as u32) << 16) | ((rgb.g as u32) << 8) | (rgb.b as u32)
        }
    }
}

fn convert_fg_flags(flags: Flags) -> u32 {
    let mut result: u32 = 0;

    if flags.contains(Flags::INVERSE) {
        result |= fg_flags::INVERSE;
    }
    if flags.contains(Flags::BOLD) {
        result |= fg_flags::BOLD;
    }
    if flags.contains(Flags::UNDERLINE) {
        result |= fg_flags::UNDERLINE;
    }
    if flags.contains(Flags::HIDDEN) {
        result |= fg_flags::INVISIBLE;
    }
    if flags.contains(Flags::STRIKEOUT) {
        result |= fg_flags::STRIKETHROUGH;
    }

    result
}

fn convert_bg_flags(flags: Flags) -> u32 {
    let mut result: u32 = 0;

    if flags.contains(Flags::ITALIC) {
        result |= bg_flags::ITALIC;
    }
    if flags.contains(Flags::DIM) {
        result |= bg_flags::DIM;
    }

    result
}

pub fn from_alacritty_xterm_clean_network(
    cell: &Cell,
    _truecolor_lru: &RefCell<LruCache<u32, u32>>,
    strip: &crate::atomic_cell_converter::StripPolicy,
) -> XtermCell {
    let codepoint = cell.c as u32;
    let flags = cell.flags;

    let width = if flags.contains(Flags::WIDE_CHAR_SPACER)
        || flags.contains(Flags::LEADING_WIDE_CHAR_SPACER)
    {
        0u32
    } else if flags.contains(Flags::WIDE_CHAR) {
        2u32
    } else {
        cell.c.width().unwrap_or(1) as u32
    };

    let combined = cell.zerowidth().and_then(|zw| {
        if zw.is_empty() {
            None
        } else {
            let mut s = cell.c.to_string();
            for &c in zw {
                s.push(c);
            }
            Some(s)
        }
    });

    let is_combined_bit = if combined.is_some() {
        content::IS_COMBINED_MASK
    } else {
        0
    };

    let content =
        (codepoint & content::CODEPOINT_MASK) | is_combined_bit | (width << content::WIDTH_SHIFT);

    let underline_style = if flags.contains(Flags::UNDERCURL) {
        3
    } else if flags.contains(Flags::DOTTED_UNDERLINE) {
        4
    } else if flags.contains(Flags::DASHED_UNDERLINE) {
        5
    } else if flags.contains(Flags::DOUBLE_UNDERLINE) {
        2
    } else if flags.contains(Flags::UNDERLINE) {
        1
    } else {
        0
    };

    let underline_color = cell
        .underline_color()
        .map(|c| convert_color_xterm_clean(&c));
    let fg = convert_color_xterm_clean(&cell.fg) | convert_fg_flags(flags);

    let has_extended = if underline_style > 0 || underline_color.is_some() {
        bg_flags::HAS_EXTENDED
    } else {
        0
    };
    let source_bg = crate::atomic_cell_converter::substitute_source_bg(&cell.bg, strip);
    let bg = convert_color_xterm_clean(&source_bg) | convert_bg_flags(flags) | has_extended;

    XtermCell {
        content,
        fg,
        bg,
        combined,
        underline_style,
        underline_color,
    }
}
