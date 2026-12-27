use alacritty_terminal::term::cell::{Cell, Flags};
use alacritty_terminal::vte::ansi::{Color as AlacrittyColor, NamedColor};
use serde::{Deserialize, Serialize};

use lru::LruCache;
use std::cell::RefCell;
use std::num::NonZeroUsize;

use crate::theme_cache::{ThemeMode, ThemeTransformCache};
use crate::theme_transform::transform_truecolor;
use crate::{
    SourceAttributes, SourceCell, SourceColor, SourceColumnKind, SourceNamedColor, SourcePalette,
    SourceUnderlineStyle,
};

pub const TRUECOLOR_CACHE_CAPACITY: usize = 1024;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct StripPolicy {
    pub canvas_bg: Vec<(u8, u8, u8)>,
}

impl StripPolicy {
    pub fn off() -> Self {
        Self::default()
    }

    pub fn from_hex(colors: &[String]) -> Self {
        let canvas_bg = colors
            .iter()
            .filter_map(|hex| {
                let h = hex.trim().trim_start_matches('#');
                if h.len() != 6 {
                    return None;
                }
                let r = u8::from_str_radix(&h[0..2], 16).ok()?;
                let g = u8::from_str_radix(&h[2..4], 16).ok()?;
                let b = u8::from_str_radix(&h[4..6], 16).ok()?;
                Some((r, g, b))
            })
            .collect();
        Self { canvas_bg }
    }

    pub fn is_off(&self) -> bool {
        self.canvas_bg.is_empty()
    }
}

pub fn substitute_source_bg(bg: &AlacrittyColor, policy: &StripPolicy) -> AlacrittyColor {
    if policy.is_off() {
        return *bg;
    }
    if let AlacrittyColor::Spec(rgb) = bg {
        if policy.canvas_bg.contains(&(rgb.r, rgb.g, rgb.b)) {
            return AlacrittyColor::Named(NamedColor::Background);
        }
    }
    *bg
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CellColorPipeline {
    Themed,
    XtermClean,
}

pub fn create_truecolor_cache() -> RefCell<LruCache<u32, u32>> {
    RefCell::new(LruCache::sparse(
        NonZeroUsize::new(TRUECOLOR_CACHE_CAPACITY).unwrap(),
    ))
}

pub mod content {
    pub const CODEPOINT_MASK: u32 = 0x1FFFFF;
    pub const IS_COMBINED_MASK: u32 = 0x200000;
    pub const WIDTH_SHIFT: u32 = 22;
}

pub mod color_mode {
    pub const CM_DEFAULT: u32 = 0x0000000;
    pub const CM_P16: u32 = 0x1000000;
    pub const CM_P256: u32 = 0x2000000;
    pub const CM_RGB: u32 = 0x3000000;
}

pub mod fg_flags {
    pub const INVERSE: u32 = 0x04000000;
    pub const BOLD: u32 = 0x08000000;
    pub const UNDERLINE: u32 = 0x10000000;
    pub const INVISIBLE: u32 = 0x40000000;
    pub const STRIKETHROUGH: u32 = 0x80000000;
}

pub mod bg_flags {
    pub const ITALIC: u32 = 0x04000000;
    pub const DIM: u32 = 0x08000000;
    pub const HAS_EXTENDED: u32 = 0x10000000;
    #[allow(dead_code)]
    pub const PROTECTED: u32 = 0x20000000;
    #[allow(dead_code)]
    pub const OVERLINE: u32 = 0x40000000;
    pub const DIM_SOURCE: u32 = 0x80000000;
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct XtermCell {
    pub content: u32,
    pub fg: u32,
    pub bg: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub combined: Option<String>,
    #[serde(default, skip_serializing_if = "is_zero_u8")]
    pub underline_style: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub underline_color: Option<u32>,
}

fn is_zero_u8(v: &u8) -> bool {
    *v == 0
}

impl XtermCell {
    pub fn from_alacritty_themed_cached(
        cell: &Cell,
        cache: Option<&ThemeTransformCache>,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
        strip: &StripPolicy,
    ) -> Self {
        Self::from_alacritty_cached_with_pipeline(
            cell,
            cache,
            truecolor_lru,
            CellColorPipeline::Themed,
            strip,
        )
    }

    pub fn from_alacritty_xterm_clean_cached(
        cell: &Cell,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
        strip: &StripPolicy,
    ) -> Self {
        Self::from_alacritty_cached_with_pipeline(
            cell,
            None,
            truecolor_lru,
            CellColorPipeline::XtermClean,
            strip,
        )
    }

    fn from_alacritty_cached_with_pipeline(
        cell: &Cell,
        cache: Option<&ThemeTransformCache>,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
        pipeline: CellColorPipeline,
        strip: &StripPolicy,
    ) -> Self {
        let color_cache = match pipeline {
            CellColorPipeline::Themed => cache,
            CellColorPipeline::XtermClean => None,
        };

        let codepoint = cell.c as u32;
        let flags = cell.flags;

        let width = if flags.contains(Flags::WIDE_CHAR_SPACER)
            || flags.contains(Flags::LEADING_WIDE_CHAR_SPACER)
        {
            0u32
        } else if flags.contains(Flags::WIDE_CHAR) {
            2u32
        } else {
            1u32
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

        let content = (codepoint & content::CODEPOINT_MASK)
            | is_combined_bit
            | (width << content::WIDTH_SHIFT);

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
            .map(|c| Self::convert_color_themed_cached(&c, color_cache, truecolor_lru));

        let mut fg_color = Self::convert_color_themed_cached(&cell.fg, color_cache, truecolor_lru);

        let dim_precomputed = if pipeline == CellColorPipeline::Themed && flags.contains(Flags::DIM)
            && !matches!(cell.fg, AlacrittyColor::Spec(_))
        {
            if let Some(c) = color_cache {
                fg_color = Self::apply_dim_fg(&cell.fg, fg_color, c, truecolor_lru);
                true
            } else {
                false
            }
        } else {
            false
        };

        if pipeline == CellColorPipeline::Themed
            && flags.contains(Flags::BOLD)
            && !flags.contains(Flags::DIM)
        {
            if let Some(c) = color_cache {
                if matches!(cell.fg, AlacrittyColor::Named(NamedColor::Foreground)) {
                    fg_color = color_mode::CM_RGB | c.default_fg_bold_hex;
                }
            }
        }

        let fg = fg_color | Self::convert_fg_flags(flags);

        let has_extended = if underline_style > 0 || underline_color.is_some() {
            bg_flags::HAS_EXTENDED
        } else {
            0
        };
        let mut bg_bits = Self::convert_bg_flags(flags);
        if dim_precomputed {
            bg_bits &= !bg_flags::DIM;
        }
        let source_bg = substitute_source_bg(&cell.bg, strip);
        let bg = Self::convert_color_themed_cached(&source_bg, color_cache, truecolor_lru)
            | bg_bits
            | has_extended;

        Self {
            content,
            fg,
            bg,
            combined,
            underline_style,
            underline_color,
        }
    }

    pub(crate) fn from_source_legacy_cached(
        cell: &SourceCell,
        palette: Option<&SourcePalette>,
        cache: Option<&ThemeTransformCache>,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
        pipeline: CellColorPipeline,
        strip: &StripPolicy,
    ) -> Self {
        let color_cache = match pipeline {
            CellColorPipeline::Themed => cache,
            CellColorPipeline::XtermClean => None,
        };
        let width = match cell.column_kind {
            SourceColumnKind::WideContinuation | SourceColumnKind::LeadingWideSpacer => 0,
            SourceColumnKind::WideLead => 2,
            SourceColumnKind::Narrow => 1,
        };
        let combined = cell
            .zero_width
            .as_ref()
            .filter(|value| !value.is_empty())
            .map(|value| {
                let mut combined = cell.base.to_string();
                combined.extend(value.iter());
                combined
            });
        let content = (cell.base as u32 & content::CODEPOINT_MASK)
            | if combined.is_some() {
                content::IS_COMBINED_MASK
            } else {
                0
            }
            | (width << content::WIDTH_SHIFT);

        let underline_style = match cell.underline_style {
            SourceUnderlineStyle::None => 0,
            SourceUnderlineStyle::Single => 1,
            SourceUnderlineStyle::Double => 2,
            SourceUnderlineStyle::Curly => 3,
            SourceUnderlineStyle::Dotted => 4,
            SourceUnderlineStyle::Dashed => 5,
        };
        let underline_color = cell.underline_color.map(|color| {
            Self::convert_source_color_cached(color, palette, color_cache, truecolor_lru)
        });

        let mut fg_color =
            Self::convert_source_color_cached(cell.fg, palette, color_cache, truecolor_lru);
        let dim_precomputed =
            pipeline == CellColorPipeline::Themed && cell.attributes.dim && color_cache.is_some()
                && !matches!(Self::resolve_source_palette_color(cell.fg, palette), SourceColor::Rgb(_));
        if dim_precomputed {
            fg_color = Self::apply_dim_source_fg(
                cell.fg,
                fg_color,
                palette,
                color_cache.expect("checked above"),
                truecolor_lru,
            );
        }
        if pipeline == CellColorPipeline::Themed
            && cell.attributes.bold
            && !cell.attributes.dim
            && matches!(cell.fg, SourceColor::Named(SourceNamedColor::Foreground))
        {
            if let Some(cache) = color_cache {
                fg_color = color_mode::CM_RGB | cache.default_fg_bold_hex;
            }
        }

        let fg = fg_color | Self::convert_source_fg_flags(cell);
        let has_extended = if underline_style > 0 || underline_color.is_some() {
            bg_flags::HAS_EXTENDED
        } else {
            0
        };
        let mut bg_bits = Self::convert_source_bg_flags(cell.attributes, pipeline);
        if dim_precomputed {
            bg_bits &= !bg_flags::DIM;
        }
        let source_bg = match Self::resolve_source_palette_color(cell.bg, palette) {
            SourceColor::Rgb(rgb) if strip.canvas_bg.contains(&(rgb.r, rgb.g, rgb.b)) => {
                SourceColor::Named(SourceNamedColor::Background)
            }
            other => other,
        };
        let bg = Self::convert_source_color_cached(source_bg, None, color_cache, truecolor_lru)
            | bg_bits
            | has_extended;

        Self {
            content,
            fg,
            bg,
            combined,
            underline_style,
            underline_color,
        }
    }

    fn convert_source_color_cached(
        color: SourceColor,
        palette: Option<&SourcePalette>,
        cache: Option<&ThemeTransformCache>,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
    ) -> u32 {
        let color = Self::resolve_source_palette_color(color, palette);
        match color {
            SourceColor::Named(named) => {
                if let Some(index) = source_named_ansi_index(named) {
                    return if let Some(cache) = cache {
                        color_mode::CM_RGB | cache.ansi_16_hex[index]
                    } else {
                        color_mode::CM_P16 | index as u32
                    };
                }
                if let Some(index) = source_named_dim_base_index(named) {
                    return if let Some(cache) = cache {
                        color_mode::CM_RGB | cache.ansi_16_dim_hex[index]
                    } else {
                        color_mode::CM_P16 | index as u32
                    };
                }

                match named {
                    SourceNamedColor::Foreground => cache.map_or(color_mode::CM_DEFAULT, |cache| {
                        let color = if cache.mode == ThemeMode::Dark {
                            cache.core_light_hex
                        } else {
                            cache.core_dark_hex
                        };
                        color_mode::CM_RGB | color
                    }),
                    SourceNamedColor::Background => cache.map_or(color_mode::CM_DEFAULT, |cache| {
                        let color = if cache.mode == ThemeMode::Dark {
                            cache.core_dark_hex
                        } else {
                            cache.core_light_hex
                        };
                        color_mode::CM_RGB | color
                    }),
                    SourceNamedColor::BrightForeground => cache
                        .map_or(color_mode::CM_DEFAULT, |cache| {
                            color_mode::CM_RGB | cache.default_fg_bold_hex
                        }),
                    SourceNamedColor::DimForeground => cache
                        .map_or(color_mode::CM_DEFAULT, |cache| {
                            color_mode::CM_RGB | cache.default_fg_dim_hex
                        }),
                    SourceNamedColor::Cursor => cache
                        .and_then(|cache| cache.cursor_hex)
                        .map_or(color_mode::CM_DEFAULT, |color| color_mode::CM_RGB | color),
                    _ => color_mode::CM_DEFAULT,
                }
            }
            SourceColor::Indexed(index) => {
                let index = index as usize;
                if index < 16 {
                    cache.map_or(color_mode::CM_P16 | index as u32, |cache| {
                        color_mode::CM_RGB | cache.ansi_16_hex[index]
                    })
                } else if let Some(cache) = cache {
                    let extended = index - 16;
                    if extended < 240 {
                        color_mode::CM_RGB | cache.extended_256_hex[extended]
                    } else {
                        color_mode::CM_P256 | index as u32
                    }
                } else {
                    color_mode::CM_P256 | index as u32
                }
            }
            SourceColor::Rgb(rgb) => {
                let input = ((rgb.r as u32) << 16) | ((rgb.g as u32) << 8) | rgb.b as u32;
                if let Some(cache) = cache {
                    let mut lru = truecolor_lru.borrow_mut();
                    if let Some(cached) = lru.get(&input) {
                        return color_mode::CM_RGB | *cached;
                    }
                    let output = transform_truecolor(input, cache);
                    lru.put(input, output);
                    color_mode::CM_RGB | output
                } else {
                    color_mode::CM_RGB | input
                }
            }
        }
    }

    fn resolve_source_palette_color(
        color: SourceColor,
        palette: Option<&SourcePalette>,
    ) -> SourceColor {
        let index = match color {
            SourceColor::Named(named) => Self::source_named_palette_index(named),
            SourceColor::Indexed(index) => Some(usize::from(index)),
            SourceColor::Rgb(_) => None,
        };
        index
            .and_then(|index| palette.and_then(|palette| palette.overrides[index]))
            .map(SourceColor::Rgb)
            .unwrap_or(color)
    }

    fn source_named_palette_index(color: SourceNamedColor) -> Option<usize> {
        Some(match color {
            SourceNamedColor::Black => 0,
            SourceNamedColor::Red => 1,
            SourceNamedColor::Green => 2,
            SourceNamedColor::Yellow => 3,
            SourceNamedColor::Blue => 4,
            SourceNamedColor::Magenta => 5,
            SourceNamedColor::Cyan => 6,
            SourceNamedColor::White => 7,
            SourceNamedColor::BrightBlack => 8,
            SourceNamedColor::BrightRed => 9,
            SourceNamedColor::BrightGreen => 10,
            SourceNamedColor::BrightYellow => 11,
            SourceNamedColor::BrightBlue => 12,
            SourceNamedColor::BrightMagenta => 13,
            SourceNamedColor::BrightCyan => 14,
            SourceNamedColor::BrightWhite => 15,
            SourceNamedColor::Foreground => 256,
            SourceNamedColor::Background => 257,
            SourceNamedColor::Cursor => 258,
            SourceNamedColor::DimBlack => 259,
            SourceNamedColor::DimRed => 260,
            SourceNamedColor::DimGreen => 261,
            SourceNamedColor::DimYellow => 262,
            SourceNamedColor::DimBlue => 263,
            SourceNamedColor::DimMagenta => 264,
            SourceNamedColor::DimCyan => 265,
            SourceNamedColor::DimWhite => 266,
            SourceNamedColor::BrightForeground => 267,
            SourceNamedColor::DimForeground => 268,
        })
    }

    fn convert_source_fg_flags(cell: &SourceCell) -> u32 {
        let mut flags = 0;
        if cell.attributes.inverse {
            flags |= fg_flags::INVERSE;
        }
        if cell.attributes.bold {
            flags |= fg_flags::BOLD;
        }
        if cell.underline_style == SourceUnderlineStyle::Single {
            flags |= fg_flags::UNDERLINE;
        }
        if cell.attributes.hidden {
            flags |= fg_flags::INVISIBLE;
        }
        if cell.attributes.strike {
            flags |= fg_flags::STRIKETHROUGH;
        }
        flags
    }

    fn convert_source_bg_flags(attributes: SourceAttributes, pipeline: CellColorPipeline) -> u32 {
        let mut flags = 0;
        if attributes.italic {
            flags |= bg_flags::ITALIC;
        }
        if attributes.dim {
            flags |= bg_flags::DIM;
            if pipeline == CellColorPipeline::Themed {
                flags |= bg_flags::DIM_SOURCE;
            }
        }
        flags
    }

    fn apply_dim_source_fg(
        original: SourceColor,
        converted: u32,
        palette: Option<&SourcePalette>,
        cache: &ThemeTransformCache,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
    ) -> u32 {
        match original {
            SourceColor::Named(named) => {
                let dim = source_named_to_dim(named);
                if dim == named {
                    converted
                } else {
                    Self::convert_source_color_cached(
                        SourceColor::Named(dim),
                        palette,
                        Some(cache),
                        truecolor_lru,
                    )
                }
            }
            SourceColor::Indexed(index) if index < 16 => {
                color_mode::CM_RGB | cache.ansi_16_dim_hex[index as usize]
            }
            SourceColor::Indexed(index) => {
                let extended = index as usize - 16;
                if extended < 240 {
                    color_mode::CM_RGB | cache.extended_256_dim_hex[extended]
                } else {
                    converted
                }
            }
            SourceColor::Rgb(_) => converted,
        }
    }

    pub fn empty() -> Self {
        let content = (32u32 & content::CODEPOINT_MASK) | (1 << content::WIDTH_SHIFT);
        Self {
            content,
            fg: color_mode::CM_DEFAULT,
            bg: color_mode::CM_DEFAULT,
            combined: None,
            underline_style: 0,
            underline_color: None,
        }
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

    fn convert_color_themed_cached(
        color: &AlacrittyColor,
        cache: Option<&ThemeTransformCache>,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
    ) -> u32 {
        match color {
            AlacrittyColor::Named(named) => {
                if let Some(index) = Self::named_ansi_index(*named) {
                    if let Some(cache) = cache {
                        return color_mode::CM_RGB | cache.ansi_16_hex[index];
                    }
                    return color_mode::CM_P16 | (index as u32);
                }

                if let Some(index) = Self::named_dim_base_index(*named) {
                    if let Some(cache) = cache {
                        return color_mode::CM_RGB | cache.ansi_16_dim_hex[index];
                    }
                    return color_mode::CM_P16 | (index as u32);
                }

                match *named {
                    NamedColor::Foreground => {
                        if let Some(cache) = cache {
                            let fg_hex = if cache.mode == ThemeMode::Dark {
                                cache.core_light_hex
                            } else {
                                cache.core_dark_hex
                            };
                            color_mode::CM_RGB | fg_hex
                        } else {
                            color_mode::CM_DEFAULT
                        }
                    }
                    NamedColor::Background => {
                        if let Some(cache) = cache {
                            let bg_hex = if cache.mode == ThemeMode::Dark {
                                cache.core_dark_hex
                            } else {
                                cache.core_light_hex
                            };
                            color_mode::CM_RGB | bg_hex
                        } else {
                            color_mode::CM_DEFAULT
                        }
                    }
                    NamedColor::BrightForeground => {
                        if let Some(cache) = cache {
                            color_mode::CM_RGB | cache.default_fg_bold_hex
                        } else {
                            color_mode::CM_DEFAULT
                        }
                    }
                    NamedColor::DimForeground => {
                        if let Some(cache) = cache {
                            color_mode::CM_RGB | cache.default_fg_dim_hex
                        } else {
                            color_mode::CM_DEFAULT
                        }
                    }
                    NamedColor::Cursor => {
                        if let Some(cache) = cache {
                            if let Some(cursor_hex) = cache.cursor_hex {
                                color_mode::CM_RGB | cursor_hex
                            } else {
                                color_mode::CM_DEFAULT
                            }
                        } else {
                            color_mode::CM_DEFAULT
                        }
                    }
                    other => {
                        let raw = other as usize;
                        if raw < 16 {
                            if let Some(cache) = cache {
                                color_mode::CM_RGB | cache.ansi_16_hex[raw]
                            } else {
                                color_mode::CM_P16 | (raw as u32)
                            }
                        } else {
                            color_mode::CM_DEFAULT
                        }
                    }
                }
            }

            AlacrittyColor::Indexed(idx) => {
                let index = *idx as usize;
                if index < 16 {
                    if let Some(cache) = cache {
                        return color_mode::CM_RGB | cache.ansi_16_hex[index];
                    }
                    color_mode::CM_P16 | (index as u32)
                } else {
                    if let Some(cache) = cache {
                        let ext_index = index - 16;
                        if ext_index < 240 {
                            return color_mode::CM_RGB | cache.extended_256_hex[ext_index];
                        }
                    }
                    color_mode::CM_P256 | (index as u32)
                }
            }

            AlacrittyColor::Spec(rgb) => {
                if let Some(theme_cache) = cache {
                    let input_hex = ((rgb.r as u32) << 16) | ((rgb.g as u32) << 8) | (rgb.b as u32);

                    let mut lru = truecolor_lru.borrow_mut();

                    if let Some(&cached) = lru.get(&input_hex) {
                        return color_mode::CM_RGB | cached;
                    }

                    let output_hex = transform_truecolor(input_hex, theme_cache);
                    lru.put(input_hex, output_hex);

                    color_mode::CM_RGB | output_hex
                } else {
                    color_mode::CM_RGB
                        | ((rgb.r as u32) << 16)
                        | ((rgb.g as u32) << 8)
                        | (rgb.b as u32)
                }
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
            result |= bg_flags::DIM | bg_flags::DIM_SOURCE;
        }

        result
    }

    fn apply_dim_fg(
        original: &AlacrittyColor,
        converted: u32,
        cache: &ThemeTransformCache,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
    ) -> u32 {
        match original {
            AlacrittyColor::Named(named) => {
                let dim_named = named.to_dim();
                if dim_named == *named {
                    return converted;
                }

                Self::convert_color_themed_cached(
                    &AlacrittyColor::Named(dim_named),
                    Some(cache),
                    truecolor_lru,
                )
            }
            AlacrittyColor::Indexed(idx) => {
                let index = *idx as usize;
                if index < 16 {
                    color_mode::CM_RGB | cache.ansi_16_dim_hex[index]
                } else {
                    let ext_index = index - 16;
                    if ext_index < 240 {
                        color_mode::CM_RGB | cache.extended_256_dim_hex[ext_index]
                    } else {
                        converted
                    }
                }
            }
            AlacrittyColor::Spec(_) => converted,
        }
    }
}

fn source_named_ansi_index(named: SourceNamedColor) -> Option<usize> {
    match named {
        SourceNamedColor::Black => Some(0),
        SourceNamedColor::Red => Some(1),
        SourceNamedColor::Green => Some(2),
        SourceNamedColor::Yellow => Some(3),
        SourceNamedColor::Blue => Some(4),
        SourceNamedColor::Magenta => Some(5),
        SourceNamedColor::Cyan => Some(6),
        SourceNamedColor::White => Some(7),
        SourceNamedColor::BrightBlack => Some(8),
        SourceNamedColor::BrightRed => Some(9),
        SourceNamedColor::BrightGreen => Some(10),
        SourceNamedColor::BrightYellow => Some(11),
        SourceNamedColor::BrightBlue => Some(12),
        SourceNamedColor::BrightMagenta => Some(13),
        SourceNamedColor::BrightCyan => Some(14),
        SourceNamedColor::BrightWhite => Some(15),
        _ => None,
    }
}

fn source_named_dim_base_index(named: SourceNamedColor) -> Option<usize> {
    match named {
        SourceNamedColor::DimBlack => Some(0),
        SourceNamedColor::DimRed => Some(1),
        SourceNamedColor::DimGreen => Some(2),
        SourceNamedColor::DimYellow => Some(3),
        SourceNamedColor::DimBlue => Some(4),
        SourceNamedColor::DimMagenta => Some(5),
        SourceNamedColor::DimCyan => Some(6),
        SourceNamedColor::DimWhite => Some(7),
        _ => None,
    }
}

fn source_named_to_dim(named: SourceNamedColor) -> SourceNamedColor {
    match named {
        SourceNamedColor::Black => SourceNamedColor::DimBlack,
        SourceNamedColor::Red => SourceNamedColor::DimRed,
        SourceNamedColor::Green => SourceNamedColor::DimGreen,
        SourceNamedColor::Yellow => SourceNamedColor::DimYellow,
        SourceNamedColor::Blue => SourceNamedColor::DimBlue,
        SourceNamedColor::Magenta => SourceNamedColor::DimMagenta,
        SourceNamedColor::Cyan => SourceNamedColor::DimCyan,
        SourceNamedColor::White => SourceNamedColor::DimWhite,
        SourceNamedColor::Foreground => SourceNamedColor::DimForeground,
        SourceNamedColor::BrightBlack => SourceNamedColor::Black,
        SourceNamedColor::BrightRed => SourceNamedColor::Red,
        SourceNamedColor::BrightGreen => SourceNamedColor::Green,
        SourceNamedColor::BrightYellow => SourceNamedColor::Yellow,
        SourceNamedColor::BrightBlue => SourceNamedColor::Blue,
        SourceNamedColor::BrightMagenta => SourceNamedColor::Magenta,
        SourceNamedColor::BrightCyan => SourceNamedColor::Cyan,
        SourceNamedColor::BrightWhite => SourceNamedColor::White,
        SourceNamedColor::BrightForeground => SourceNamedColor::Foreground,
        other => other,
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub enum DiffHint {
    #[default]
    Full,
    Partial { start_row: u32, end_row: u32 },
    None,
    Skip,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct LineData {
    pub index: u32,
    pub cells: Vec<XtermCell>,
    #[serde(default)]
    pub is_wrapped: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct GridUpdate {
    pub epoch: u64,
    pub lines: Vec<LineData>,
    pub ybase: u32,
    #[serde(default)]
    pub ydisp: u32,
    pub cursor_x: u16,
    pub cursor_y: u16,
    pub cursor_visible: bool,
    pub total_rows: u16,
    pub total_cols: u16,
    pub alt_buffer_active: bool,
    #[serde(default)]
    pub inverse_cursor: Option<(u16, u16)>,
    #[serde(default)]
    pub diff_hint: DiffHint,
    #[serde(default)]
    pub buffer_length: u32,
    #[serde(default)]
    pub viewport_rows: u16,
    #[serde(default)]
    pub scroll_delta: i16,
    #[serde(default)]
    pub terminal_mode: u16,
    #[serde(default)]
    pub keyboard_flags: u8,
    #[serde(default)]
    pub cursor_shape: u8,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub links: Vec<LineLink>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct LineLink {
    pub row: u32,
    pub col: u16,
    pub width: u16,
    pub uri: String,
}

pub mod binary {
    pub const HEADER_SIZE: usize = 64;
    pub const GUI_V2_HEADER_SIZE: usize = 80;
    pub const GUI_V3_HEADER_SIZE: usize = 112;
    pub const LINE_HEADER_SIZE: usize = 8;
    pub const CELL_SIZE: usize = 12;
    pub const MAGIC: u32 = 0x4D4F4E4F;
    pub const VERSION: u8 = 1;
    pub const GUI_V2_VERSION: u8 = 2;
    pub const GUI_V3_VERSION: u8 = 3;
    pub const LINE_WRAPPED: u8 = 1;
    pub const LINE_GOES_ON: u8 = 2;
}

impl XtermCell {
    #[inline]
    pub fn write_to_buffer(&self, buf: &mut [u8]) {
        buf[0..4].copy_from_slice(&self.content.to_le_bytes());
        buf[4..8].copy_from_slice(&self.fg.to_le_bytes());
        buf[8..12].copy_from_slice(&self.bg.to_le_bytes());
    }

    #[inline]
    pub fn has_extended(&self) -> bool {
        self.combined.is_some() || self.underline_style > 0
    }
}

impl DiffHint {
    fn to_byte(&self) -> u8 {
        match self {
            DiffHint::Full => 0,
            DiffHint::Partial { .. } => 1,
            DiffHint::None => 2,
            DiffHint::Skip => 3,
        }
    }

    fn partial_range(&self) -> Option<(u32, u32)> {
        match self {
            DiffHint::Partial { start_row, end_row } => Some((*start_row, *end_row)),
            _ => None,
        }
    }
}

impl GridUpdate {
    pub fn to_binary(&self) -> Vec<u8> {
        let cell_count: usize = self.lines.iter().map(|l| l.cells.len()).sum();

        let size = binary::HEADER_SIZE
            + self.lines.len() * binary::LINE_HEADER_SIZE
            + cell_count * binary::CELL_SIZE
            + self.estimate_extended_size();

        let mut buf = vec![0u8; size];
        let offset = self.write_header(&mut buf, 0, cell_count);
        self.write_payload(&mut buf, offset, false);
        buf
    }

    fn write_payload(&self, buf: &mut Vec<u8>, mut offset: usize, short_lines_go_on: bool) {
        for line in &self.lines {
            buf[offset..offset + 4].copy_from_slice(&line.index.to_le_bytes());
            buf[offset + 4..offset + 6].copy_from_slice(&(line.cells.len() as u16).to_le_bytes());
            buf[offset + 6] = if line.is_wrapped { binary::LINE_WRAPPED } else { 0 };
            if short_lines_go_on && line.cells.len() < usize::from(self.total_cols) {
                buf[offset + 6] |= binary::LINE_GOES_ON;
            }
            buf[offset + 7] = if line.cells.iter().any(|c| c.has_extended()) {
                1
            } else {
                0
            };
            offset += 8;
        }

        for line in &self.lines {
            for cell in &line.cells {
                cell.write_to_buffer(&mut buf[offset..offset + 12]);
                offset += 12;
            }
        }

        offset = self.write_extended_data(buf, offset);

        buf.truncate(offset);

        let padding = (4 - (buf.len() % 4)) % 4;
        buf.extend(std::iter::repeat(0).take(padding));
    }

    pub fn to_gui_binary_v2(&self, commit_id: u64, delivery_id: u64) -> Vec<u8> {
        let v1 = self.to_binary();
        let mut v2 = Vec::with_capacity(v1.len() + 16);
        v2.extend_from_slice(&v1[..binary::HEADER_SIZE]);
        v2[4] = binary::GUI_V2_VERSION;
        v2.extend_from_slice(&commit_id.to_le_bytes());
        v2.extend_from_slice(&delivery_id.to_le_bytes());
        v2.extend_from_slice(&v1[binary::HEADER_SIZE..]);
        v2
    }

    pub fn to_gui_binary_v3(
        &self,
        commit_id: u64,
        delivery_id: u64,
        base: Option<(u64, u64, u64)>,
    ) -> Vec<u8> {
        self.gui_binary_v3(commit_id, delivery_id, base, false)
    }

    pub fn to_gui_binary_v3_with_short_history(
        &self,
        commit_id: u64,
        delivery_id: u64,
        base: Option<(u64, u64, u64)>,
    ) -> Vec<u8> {
        self.gui_binary_v3(commit_id, delivery_id, base, true)
    }

    fn gui_binary_v3(
        &self,
        commit_id: u64,
        delivery_id: u64,
        base: Option<(u64, u64, u64)>,
        short_lines_go_on: bool,
    ) -> Vec<u8> {
        let cell_count = self.lines.iter().map(|l| l.cells.len()).sum();
        let size = binary::GUI_V3_HEADER_SIZE + self.lines.len() * binary::LINE_HEADER_SIZE
            + cell_count * binary::CELL_SIZE + self.estimate_extended_size();
        let mut v3 = self.gui_v3_header(commit_id, delivery_id, base, cell_count, size);
        let start = v3.len();
        v3.resize(size, 0);
        self.write_payload(&mut v3, start, short_lines_go_on);
        v3
    }

    pub fn gui_v3_header(&self, commit_id: u64, delivery_id: u64,
        base: Option<(u64, u64, u64)>, cell_count: usize, size: usize) -> Vec<u8> {
        let mut v3 = Vec::with_capacity(size);
        v3.resize(binary::HEADER_SIZE, 0);
        self.write_header(&mut v3, 0, cell_count);
        v3[4] = binary::GUI_V3_VERSION;
        v3.extend_from_slice(&commit_id.to_le_bytes());
        v3.extend_from_slice(&delivery_id.to_le_bytes());
        if let Some((base_commit_id, base_delivery_id, base_epoch)) = base {
            v3.extend_from_slice(&base_commit_id.to_le_bytes());
            v3.extend_from_slice(&base_delivery_id.to_le_bytes());
            v3.extend_from_slice(&base_epoch.to_le_bytes());
            v3.push(1);
        } else {
            v3.extend_from_slice(&[0; 24]);
            v3.push(0);
        }
        v3.extend_from_slice(&[0; 6]);
        v3.push(self.keyboard_flags >> 7 | self.cursor_shape << 1);
        v3
    }

    fn write_header(&self, buf: &mut [u8], mut offset: usize, cell_count: usize) -> usize {
        buf[offset..offset + 4].copy_from_slice(&binary::MAGIC.to_le_bytes());
        offset += 4;

        buf[offset] = binary::VERSION;
        offset += 1;

        buf[offset] = self.diff_hint.to_byte();
        offset += 1;

        buf[offset..offset + 2].copy_from_slice(&self.terminal_mode.to_le_bytes());
        offset += 2;

        buf[offset..offset + 8].copy_from_slice(&self.epoch.to_le_bytes());
        offset += 8;

        buf[offset..offset + 4].copy_from_slice(&self.ybase.to_le_bytes());
        offset += 4;

        buf[offset..offset + 4].copy_from_slice(&self.ydisp.to_le_bytes());
        offset += 4;

        buf[offset..offset + 2].copy_from_slice(&self.cursor_x.to_le_bytes());
        offset += 2;

        buf[offset..offset + 2].copy_from_slice(&self.cursor_y.to_le_bytes());
        offset += 2;

        buf[offset..offset + 2].copy_from_slice(&self.total_rows.to_le_bytes());
        offset += 2;

        buf[offset..offset + 2].copy_from_slice(&self.total_cols.to_le_bytes());
        offset += 2;

        buf[offset..offset + 4].copy_from_slice(&(self.lines.len() as u32).to_le_bytes());
        offset += 4;

        buf[offset..offset + 4].copy_from_slice(&(cell_count as u32).to_le_bytes());
        offset += 4;

        buf[offset] = if self.cursor_visible { 1 } else { 0 };
        offset += 1;

        buf[offset] = if self.alt_buffer_active { 1 } else { 0 };
        offset += 1;

        match self.inverse_cursor {
            Some((x, y)) => {
                buf[offset..offset + 2].copy_from_slice(&x.to_le_bytes());
                buf[offset + 2..offset + 4].copy_from_slice(&y.to_le_bytes());
            }
            None => {
                buf[offset..offset + 4].copy_from_slice(&[0xFF, 0xFF, 0xFF, 0xFF]);
            }
        }
        offset += 4;

        let (start, end) = self.diff_hint.partial_range().unwrap_or((0, 0));
        buf[offset..offset + 4].copy_from_slice(&start.to_le_bytes());
        offset += 4;
        buf[offset..offset + 4].copy_from_slice(&end.to_le_bytes());
        offset += 4;

        let viewport_rows = if self.viewport_rows != 0 {
            self.viewport_rows
        } else {
            self.total_rows.saturating_sub(self.ybase as u16)
        };

        let buffer_length = if self.buffer_length != 0 {
            self.buffer_length
        } else {
            self.ybase + (viewport_rows as u32 * 2)
        };

        buf[offset..offset + 4].copy_from_slice(&buffer_length.to_le_bytes());
        offset += 4;

        buf[offset..offset + 2].copy_from_slice(&viewport_rows.to_le_bytes());
        offset += 2;

        buf[offset] = if self.inverse_cursor.is_some() { 1 } else { 0 };
        offset += 1;

        buf[offset..offset + 2].copy_from_slice(&self.scroll_delta.to_le_bytes());
        offset += 2;

        buf[offset] = self.keyboard_flags & 0x1f;
        offset += 1;

        offset
    }

    fn estimate_extended_size(&self) -> usize {
        let mut size = 4;
        for line in &self.lines {
            for cell in &line.cells {
                if let Some(combined) = &cell.combined {
                    size += 8 + combined_record_bytes(combined).len();
                }
                if cell.underline_style > 0 {
                    size += 13;
                }
            }
        }
        if !self.links.is_empty() {
            size += 4 + self.links.len() * 12;
            for link in &self.links {
                size += 2 + link.uri.len();
            }
        }
        size
    }

    fn write_extended_data(&self, buf: &mut [u8], mut offset: usize) -> usize {
        let count_offset = offset;
        offset += 4;

        let mut count: u32 = 0;

        for (_line_idx, line) in self.lines.iter().enumerate() {
            for (cell_idx, cell) in line.cells.iter().enumerate() {
                if let Some(combined) = &cell.combined {
                    let bytes = combined_record_bytes(combined);
                    if offset + 8 + bytes.len() <= buf.len() {
                        buf[offset..offset + 4].copy_from_slice(&(line.index as u32).to_le_bytes());
                        buf[offset + 4..offset + 6]
                            .copy_from_slice(&(cell_idx as u16).to_le_bytes());
                        buf[offset + 6] = 0;
                        buf[offset + 7] = bytes.len() as u8;
                        buf[offset + 8..offset + 8 + bytes.len()].copy_from_slice(bytes);
                        offset += 8 + bytes.len();
                        count += 1;
                    }
                }

                if cell.underline_style > 0 {
                    if offset + 13 <= buf.len() {
                        buf[offset..offset + 4].copy_from_slice(&(line.index as u32).to_le_bytes());
                        buf[offset + 4..offset + 6]
                            .copy_from_slice(&(cell_idx as u16).to_le_bytes());
                        buf[offset + 6] = 1;
                        buf[offset + 7] = 5;
                        buf[offset + 8] = cell.underline_style;
                        let color = cell.underline_color.unwrap_or(0xFFFFFFFF);
                        buf[offset + 9..offset + 13].copy_from_slice(&color.to_le_bytes());
                        offset += 13;
                        count += 1;
                    }
                }
            }
        }

        let mut uris: Vec<&str> = Vec::new();
        let mut spans: u32 = 0;
        for link in &self.links {
            if link.uri.len() > u16::MAX as usize {
                continue;
            }
            let uri_index = match uris.iter().position(|uri| *uri == link.uri.as_str()) {
                Some(index) => index,
                None => {
                    if uris.len() >= u16::MAX as usize {
                        continue;
                    }
                    uris.push(link.uri.as_str());
                    uris.len() - 1
                }
            };
            if offset + 12 <= buf.len() {
                buf[offset..offset + 4].copy_from_slice(&link.row.to_le_bytes());
                buf[offset + 4..offset + 6].copy_from_slice(&link.col.to_le_bytes());
                buf[offset + 6] = 2;
                buf[offset + 7] = 4;
                buf[offset + 8..offset + 10].copy_from_slice(&link.width.to_le_bytes());
                buf[offset + 10..offset + 12].copy_from_slice(&(uri_index as u16).to_le_bytes());
                offset += 12;
                count += 1;
                spans += 1;
            }
        }

        buf[count_offset..count_offset + 4].copy_from_slice(&count.to_le_bytes());

        if spans > 0 {
            buf[offset..offset + 4].copy_from_slice(&(uris.len() as u32).to_le_bytes());
            offset += 4;
            for uri in uris {
                let bytes = uri.as_bytes();
                buf[offset..offset + 2].copy_from_slice(&(bytes.len() as u16).to_le_bytes());
                buf[offset + 2..offset + 2 + bytes.len()].copy_from_slice(bytes);
                offset += 2 + bytes.len();
            }
        }

        offset
    }
}

fn combined_record_bytes(combined: &str) -> &[u8] {
    let mut end = combined.len().min(u8::MAX as usize);
    while !combined.is_char_boundary(end) {
        end -= 1;
    }
    &combined.as_bytes()[..end]
}

