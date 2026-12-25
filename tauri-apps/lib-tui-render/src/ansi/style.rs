use std::io::{self, Write};

use lib_terminal_io::style::{
    Attribute, Color, Print, SetAttribute, SetBackgroundColor, SetForegroundColor,
    SetUnderlineColor,
};
use lib_terminal_io::QueueableCommand;
use lib_atomic_renderer::{bg_flags, content, fg_flags, XtermCell};

use super::model::{AnsiCell, AnsiHyperlink};
use crate::decode_color;

const OSC8_CLOSE: &[u8] = b"\x1b]8;;\x1b\\";

#[derive(Debug, Clone, PartialEq, Eq)]
struct ResolvedStyle {
    fg: Color,
    bg: Color,
    bold: bool,
    dim: bool,
    italic: bool,
    underline_style: u8,
    underline_color: Color,
    strike: bool,
    reverse: bool,
}

impl Default for ResolvedStyle {
    fn default() -> Self {
        Self {
            fg: Color::Reset,
            bg: Color::Reset,
            bold: false,
            dim: false,
            italic: false,
            underline_style: 0,
            underline_color: Color::Reset,
            strike: false,
            reverse: false,
        }
    }
}

impl ResolvedStyle {
    fn from_cell(cell: &XtermCell) -> Self {
        let fg = decode_color(cell.fg);
        let bg = decode_color(cell.bg);
        let underlined = cell.fg & fg_flags::UNDERLINE != 0 || cell.underline_style > 0;
        Self {
            fg,
            bg,
            bold: cell.fg & fg_flags::BOLD != 0,
            dim: cell.bg & bg_flags::DIM != 0,
            italic: cell.bg & bg_flags::ITALIC != 0,
            underline_style: if underlined {
                cell.underline_style.clamp(1, 5)
            } else {
                0
            },
            underline_color: cell
                .underline_color
                .map(decode_color)
                .unwrap_or(Color::Reset),
            strike: cell.fg & fg_flags::STRIKETHROUGH != 0,
            reverse: cell.fg & fg_flags::INVERSE != 0,
        }
    }
}

#[derive(Debug, Default)]
pub(crate) struct EmitState {
    style: ResolvedStyle,
    link: Option<AnsiHyperlink>,
}

impl EmitState {
    pub(crate) fn begin_row<W: Write>(&mut self, writer: &mut W) -> io::Result<()> {
        writer.write_all(b"\x1b[0m")?;
        self.style = ResolvedStyle::default();
        self.link = None;
        Ok(())
    }

    fn set_link<W: Write>(
        &mut self,
        writer: &mut W,
        target: Option<&AnsiHyperlink>,
    ) -> io::Result<()> {
        if self.link.as_ref() == target {
            return Ok(());
        }
        if self.link.is_some() {
            writer.write_all(OSC8_CLOSE)?;
        }
        if let Some(link) = target {
            writer.write_all(b"\x1b]8;;")?;
            writer.write_all(link.uri.as_bytes())?;
            writer.write_all(b"\x1b\\")?;
        }
        self.link = target.cloned();
        Ok(())
    }

    fn transition<W: Write>(&mut self, writer: &mut W, target: &ResolvedStyle) -> io::Result<()> {
        if self.style.fg != target.fg {
            writer.queue(SetForegroundColor(target.fg))?;
            self.style.fg = target.fg;
        }
        if self.style.bg != target.bg {
            writer.queue(SetBackgroundColor(target.bg))?;
            self.style.bg = target.bg;
        }

        let turns_intensity_off =
            (self.style.bold && !target.bold) || (self.style.dim && !target.dim);
        if turns_intensity_off {
            writer.queue(SetAttribute(Attribute::NormalIntensity))?;
            self.style.bold = false;
            self.style.dim = false;
        }
        if target.bold && !self.style.bold {
            writer.queue(SetAttribute(Attribute::Bold))?;
            self.style.bold = true;
        }
        if target.dim && !self.style.dim {
            writer.queue(SetAttribute(Attribute::Dim))?;
            self.style.dim = true;
        }

        if self.style.italic != target.italic {
            writer.queue(SetAttribute(if target.italic {
                Attribute::Italic
            } else {
                Attribute::NoItalic
            }))?;
            self.style.italic = target.italic;
        }

        if self.style.underline_style != target.underline_style {
            let attribute = match target.underline_style {
                0 => Attribute::NoUnderline,
                2 => Attribute::DoubleUnderlined,
                3 => Attribute::Undercurled,
                4 => Attribute::Underdotted,
                5 => Attribute::Underdashed,
                _ => Attribute::Underlined,
            };
            writer.queue(SetAttribute(attribute))?;
            self.style.underline_style = target.underline_style;
        }

        if self.style.underline_color != target.underline_color {
            writer.queue(SetUnderlineColor(target.underline_color))?;
            self.style.underline_color = target.underline_color;
        }

        if self.style.strike != target.strike {
            writer.queue(SetAttribute(if target.strike {
                Attribute::CrossedOut
            } else {
                Attribute::NotCrossedOut
            }))?;
            self.style.strike = target.strike;
        }

        if self.style.reverse != target.reverse {
            writer.queue(SetAttribute(if target.reverse {
                Attribute::Reverse
            } else {
                Attribute::NoReverse
            }))?;
            self.style.reverse = target.reverse;
        }
        Ok(())
    }

    pub(crate) fn emit_cell<W: Write>(
        &mut self,
        writer: &mut W,
        cell: &XtermCell,
        hyperlink: Option<&AnsiHyperlink>,
    ) -> io::Result<u16> {
        let width = ((cell.content >> content::WIDTH_SHIFT) & 0x3) as u16;
        if width == 0 {
            return Ok(0);
        }
        self.set_link(writer, hyperlink)?;
        self.transition(writer, &ResolvedStyle::from_cell(cell))?;

        if cell.fg & fg_flags::INVISIBLE != 0 {
            emit_blank_columns(writer, width)?;
        } else if cell.content & content::IS_COMBINED_MASK != 0 {
            if let Some(combined) = cell.combined.as_deref() {
                writer.queue(Print(combined))?;
            } else {
                emit_blank_columns(writer, width)?;
            }
        } else {
            let codepoint = cell.content & content::CODEPOINT_MASK;
            if let Some(character) = char::from_u32(codepoint).filter(|c| codepoint > 0 && !c.is_control()) {
                writer.queue(Print(character))?;
            } else {
                emit_blank_columns(writer, width)?;
            }
        }
        Ok(width)
    }

    pub(crate) fn finish_row<W: Write>(&mut self, writer: &mut W) -> io::Result<()> {
        if self.link.take().is_some() {
            writer.write_all(OSC8_CLOSE)?;
        }
        writer.write_all(b"\x1b[0m")?;
        self.style = ResolvedStyle::default();
        Ok(())
    }
}

fn emit_blank_columns<W: Write>(writer: &mut W, width: u16) -> io::Result<()> {
    match width {
        0 => Ok(()),
        1 => writer.write_all(b" "),
        2 => writer.write_all(b"  "),
        _ => writer.write_all(b"   "),
    }
}

pub(crate) fn emit_ansi_row<W: Write>(
    writer: &mut W,
    cells: &[AnsiCell],
    area_width: u16,
) -> io::Result<()> {
    let mut state = EmitState::default();
    state.begin_row(writer)?;
    let mut column = 0u16;
    for cell in cells {
        if column >= area_width {
            break;
        }
        let width = cell.column_width();
        if width > area_width - column {
            break;
        }
        column += state.emit_cell(writer, &cell.cell, cell.hyperlink.as_ref())?;
    }
    if column < area_width {
        state.set_link(writer, None)?;
        state.transition(writer, &ResolvedStyle::default())?;
        for _ in column..area_width {
            writer.queue(Print(' '))?;
        }
    }
    state.finish_row(writer)
}

pub(crate) fn emit_xterm_row<W: Write>(
    writer: &mut W,
    cells: &[XtermCell],
    area_width: u16,
) -> io::Result<()> {
    let mut state = EmitState::default();
    state.begin_row(writer)?;
    let mut column = 0u16;
    for cell in cells {
        if column >= area_width {
            break;
        }
        let width = ((cell.content >> content::WIDTH_SHIFT) & 0x3) as u16;
        if width > area_width - column {
            break;
        }
        column += state.emit_cell(writer, cell, None)?;
    }
    if column < area_width {
        state.transition(writer, &ResolvedStyle::default())?;
        for _ in column..area_width {
            writer.queue(Print(' '))?;
        }
    }
    state.finish_row(writer)
}

