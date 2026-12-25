use std::collections::HashMap;
use std::fmt;
use std::sync::Arc;

use serde::ser::SerializeSeq;
use serde::{Deserialize, Serialize, Serializer};

use super::application_snapshot::{
    ApplicationSnapshot, SourceAttributes, SourceCell, SourceColor, SourceColumnKind, SourceCursor,
    SourceCursorShape, SourceGeometry, SourceHyperlink, SourceLine, SourceModes, SourceNamedColor,
    SourcePalette, SourcePosition, SourceRgb, SourceScreen, SourceUnderlineStyle, SourceViewport,
    SOURCE_PALETTE_SLOTS,
};
use super::commit_envelope::{CursorGeneration, PaletteGeneration};

pub const SOURCE_SURFACE_FORMAT_V1: &str = "source-cells-json-v1";
pub const SOURCE_SURFACE_FORMAT_V2: &str = "source-cells-compact-json-v2";
pub const SOURCE_ZERO_WIDTH_MAX_SCALARS: usize = 64;
pub const SOURCE_HYPERLINK_ID_MAX_BYTES: usize = 1_024;
pub const SOURCE_HYPERLINK_URI_MAX_BYTES: usize = 8_192;

const ATTRIBUTE_BOLD: u8 = 1 << 0;
const ATTRIBUTE_DIM: u8 = 1 << 1;
const ATTRIBUTE_ITALIC: u8 = 1 << 2;
const ATTRIBUTE_INVERSE: u8 = 1 << 3;
const ATTRIBUTE_HIDDEN: u8 = 1 << 4;
const ATTRIBUTE_STRIKE: u8 = 1 << 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct WireSourceRgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WireSourceNamedColor {
    Black,
    Red,
    Green,
    Yellow,
    Blue,
    Magenta,
    Cyan,
    White,
    BrightBlack,
    BrightRed,
    BrightGreen,
    BrightYellow,
    BrightBlue,
    BrightMagenta,
    BrightCyan,
    BrightWhite,
    Foreground,
    Background,
    Cursor,
    DimBlack,
    DimRed,
    DimGreen,
    DimYellow,
    DimBlue,
    DimMagenta,
    DimCyan,
    DimWhite,
    BrightForeground,
    DimForeground,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "snake_case")]
pub enum WireSourceColor {
    Named(WireSourceNamedColor),
    Indexed(u8),
    Rgb(WireSourceRgb),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WireSourceColumnKind {
    Narrow,
    WideLead,
    WideContinuation,
    LeadingWideSpacer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WireSourceUnderlineStyle {
    None,
    Single,
    Double,
    Curly,
    Dotted,
    Dashed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WireSourceCursorShape {
    Block,
    Underline,
    Beam,
    HollowBlock,
    Hidden,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WireSourceHyperlink {
    pub id: String,
    pub uri: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WireSourceCell {
    pub base: char,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub zero_width: Option<String>,
    pub column_kind: WireSourceColumnKind,
    pub fg: WireSourceColor,
    pub bg: WireSourceColor,
    pub attributes: u8,
    pub underline_style: WireSourceUnderlineStyle,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub underline_color: Option<WireSourceColor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hyperlink: Option<WireSourceHyperlink>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WireSourceLine {
    pub is_wrapped: bool,
    pub cells: Vec<WireSourceCell>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct WirePaletteOverride {
    pub index: u16,
    pub color: WireSourceRgb,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WireSourceSurface {
    pub format: String,
    pub line_start: u32,
    pub line_end: u32,
    pub rows: Vec<WireSourceLine>,
    pub palette: Vec<WirePaletteOverride>,
    pub cursor_shape: WireSourceCursorShape,
    pub cursor_blinking: bool,
    pub cursor_color: WireSourceColor,
    pub terminal_mode: u32,
    pub viewport_origin: u32,
}

struct CompactSourceColor(WireSourceColor);

impl Serialize for CompactSourceColor {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        match self.0 {
            WireSourceColor::Named(named) => {
                let mut tuple = serializer.serialize_seq(Some(2))?;
                tuple.serialize_element(&0u8)?;
                tuple.serialize_element(&compact_named_color(named))?;
                tuple.end()
            }
            WireSourceColor::Indexed(index) => {
                let mut tuple = serializer.serialize_seq(Some(2))?;
                tuple.serialize_element(&1u8)?;
                tuple.serialize_element(&index)?;
                tuple.end()
            }
            WireSourceColor::Rgb(rgb) => {
                let mut tuple = serializer.serialize_seq(Some(4))?;
                tuple.serialize_element(&2u8)?;
                tuple.serialize_element(&rgb.r)?;
                tuple.serialize_element(&rgb.g)?;
                tuple.serialize_element(&rgb.b)?;
                tuple.end()
            }
        }
    }
}

fn compact_named_color(color: WireSourceNamedColor) -> u8 {
    match color {
        WireSourceNamedColor::Black => 0,
        WireSourceNamedColor::Red => 1,
        WireSourceNamedColor::Green => 2,
        WireSourceNamedColor::Yellow => 3,
        WireSourceNamedColor::Blue => 4,
        WireSourceNamedColor::Magenta => 5,
        WireSourceNamedColor::Cyan => 6,
        WireSourceNamedColor::White => 7,
        WireSourceNamedColor::BrightBlack => 8,
        WireSourceNamedColor::BrightRed => 9,
        WireSourceNamedColor::BrightGreen => 10,
        WireSourceNamedColor::BrightYellow => 11,
        WireSourceNamedColor::BrightBlue => 12,
        WireSourceNamedColor::BrightMagenta => 13,
        WireSourceNamedColor::BrightCyan => 14,
        WireSourceNamedColor::BrightWhite => 15,
        WireSourceNamedColor::Foreground => 16,
        WireSourceNamedColor::Background => 17,
        WireSourceNamedColor::Cursor => 18,
        WireSourceNamedColor::DimBlack => 19,
        WireSourceNamedColor::DimRed => 20,
        WireSourceNamedColor::DimGreen => 21,
        WireSourceNamedColor::DimYellow => 22,
        WireSourceNamedColor::DimBlue => 23,
        WireSourceNamedColor::DimMagenta => 24,
        WireSourceNamedColor::DimCyan => 25,
        WireSourceNamedColor::DimWhite => 26,
        WireSourceNamedColor::BrightForeground => 27,
        WireSourceNamedColor::DimForeground => 28,
    }
}

fn expand_named_color(tag: u8) -> Option<WireSourceNamedColor> {
    Some(match tag {
        0 => WireSourceNamedColor::Black,
        1 => WireSourceNamedColor::Red,
        2 => WireSourceNamedColor::Green,
        3 => WireSourceNamedColor::Yellow,
        4 => WireSourceNamedColor::Blue,
        5 => WireSourceNamedColor::Magenta,
        6 => WireSourceNamedColor::Cyan,
        7 => WireSourceNamedColor::White,
        8 => WireSourceNamedColor::BrightBlack,
        9 => WireSourceNamedColor::BrightRed,
        10 => WireSourceNamedColor::BrightGreen,
        11 => WireSourceNamedColor::BrightYellow,
        12 => WireSourceNamedColor::BrightBlue,
        13 => WireSourceNamedColor::BrightMagenta,
        14 => WireSourceNamedColor::BrightCyan,
        15 => WireSourceNamedColor::BrightWhite,
        16 => WireSourceNamedColor::Foreground,
        17 => WireSourceNamedColor::Background,
        18 => WireSourceNamedColor::Cursor,
        19 => WireSourceNamedColor::DimBlack,
        20 => WireSourceNamedColor::DimRed,
        21 => WireSourceNamedColor::DimGreen,
        22 => WireSourceNamedColor::DimYellow,
        23 => WireSourceNamedColor::DimBlue,
        24 => WireSourceNamedColor::DimMagenta,
        25 => WireSourceNamedColor::DimCyan,
        26 => WireSourceNamedColor::DimWhite,
        27 => WireSourceNamedColor::BrightForeground,
        28 => WireSourceNamedColor::DimForeground,
        _ => return None,
    })
}

fn compact_column_kind(kind: WireSourceColumnKind) -> u8 {
    match kind {
        WireSourceColumnKind::Narrow => 0,
        WireSourceColumnKind::WideLead => 1,
        WireSourceColumnKind::WideContinuation => 2,
        WireSourceColumnKind::LeadingWideSpacer => 3,
    }
}

fn expand_column_kind(tag: u8) -> Option<WireSourceColumnKind> {
    Some(match tag {
        0 => WireSourceColumnKind::Narrow,
        1 => WireSourceColumnKind::WideLead,
        2 => WireSourceColumnKind::WideContinuation,
        3 => WireSourceColumnKind::LeadingWideSpacer,
        _ => return None,
    })
}

fn compact_underline_style(style: WireSourceUnderlineStyle) -> u8 {
    match style {
        WireSourceUnderlineStyle::None => 0,
        WireSourceUnderlineStyle::Single => 1,
        WireSourceUnderlineStyle::Double => 2,
        WireSourceUnderlineStyle::Curly => 3,
        WireSourceUnderlineStyle::Dotted => 4,
        WireSourceUnderlineStyle::Dashed => 5,
    }
}

fn expand_underline_style(tag: u8) -> Option<WireSourceUnderlineStyle> {
    Some(match tag {
        0 => WireSourceUnderlineStyle::None,
        1 => WireSourceUnderlineStyle::Single,
        2 => WireSourceUnderlineStyle::Double,
        3 => WireSourceUnderlineStyle::Curly,
        4 => WireSourceUnderlineStyle::Dotted,
        5 => WireSourceUnderlineStyle::Dashed,
        _ => return None,
    })
}

fn compact_cursor_shape(shape: WireSourceCursorShape) -> u8 {
    match shape {
        WireSourceCursorShape::Block => 0,
        WireSourceCursorShape::Underline => 1,
        WireSourceCursorShape::Beam => 2,
        WireSourceCursorShape::HollowBlock => 3,
        WireSourceCursorShape::Hidden => 4,
    }
}

fn expand_cursor_shape(tag: u8) -> Option<WireSourceCursorShape> {
    Some(match tag {
        0 => WireSourceCursorShape::Block,
        1 => WireSourceCursorShape::Underline,
        2 => WireSourceCursorShape::Beam,
        3 => WireSourceCursorShape::HollowBlock,
        4 => WireSourceCursorShape::Hidden,
        _ => return None,
    })
}

#[derive(Serialize)]
struct CompactSourceHyperlink<'a>(&'a str, &'a str);

#[derive(Serialize)]
struct CompactSourceCell<'a>(
    char,
    Option<&'a str>,
    u8,
    CompactSourceColor,
    CompactSourceColor,
    u8,
    u8,
    Option<CompactSourceColor>,
    Option<CompactSourceHyperlink<'a>>,
);

impl<'a> From<&'a WireSourceCell> for CompactSourceCell<'a> {
    fn from(cell: &'a WireSourceCell) -> Self {
        Self(
            cell.base,
            cell.zero_width.as_deref(),
            compact_column_kind(cell.column_kind),
            CompactSourceColor(cell.fg),
            CompactSourceColor(cell.bg),
            cell.attributes,
            compact_underline_style(cell.underline_style),
            cell.underline_color.map(CompactSourceColor),
            cell.hyperlink
                .as_ref()
                .map(|link| CompactSourceHyperlink(&link.id, &link.uri)),
        )
    }
}

#[derive(Serialize)]
struct CompactSourceLine<'a>(u8, Vec<CompactSourceCell<'a>>);

#[derive(Serialize)]
struct CompactPaletteOverride(u16, u8, u8, u8);

#[derive(Serialize)]
struct CompactCursor(u8, u8, CompactSourceColor);

#[derive(Serialize)]
struct CompactSourceSurface<'a> {
    #[serde(rename = "f")]
    format: &'static str,
    #[serde(rename = "s")]
    line_start: u32,
    #[serde(rename = "e")]
    line_end: u32,
    #[serde(rename = "r")]
    rows: Vec<CompactSourceLine<'a>>,
    #[serde(rename = "p")]
    palette: Vec<CompactPaletteOverride>,
    #[serde(rename = "c")]
    cursor: CompactCursor,
    #[serde(rename = "m")]
    terminal_mode: u32,
    #[serde(rename = "v")]
    viewport_origin: u32,
}

impl<'a> From<&'a WireSourceSurface> for CompactSourceSurface<'a> {
    fn from(source: &'a WireSourceSurface) -> Self {
        Self {
            format: SOURCE_SURFACE_FORMAT_V2,
            line_start: source.line_start,
            line_end: source.line_end,
            rows: source
                .rows
                .iter()
                .map(|line| {
                    CompactSourceLine(
                        u8::from(line.is_wrapped),
                        line.cells.iter().map(CompactSourceCell::from).collect(),
                    )
                })
                .collect(),
            palette: source
                .palette
                .iter()
                .map(|entry| {
                    CompactPaletteOverride(entry.index, entry.color.r, entry.color.g, entry.color.b)
                })
                .collect(),
            cursor: CompactCursor(
                compact_cursor_shape(source.cursor_shape),
                u8::from(source.cursor_blinking),
                CompactSourceColor(source.cursor_color),
            ),
            terminal_mode: source.terminal_mode,
            viewport_origin: source.viewport_origin,
        }
    }
}

pub fn encode_compact_source_surface_v2(
    source: &WireSourceSurface,
) -> Result<Vec<u8>, serde_json::Error> {
    serde_json::to_vec(&CompactSourceSurface::from(source))
}

fn compact_u8(value: &serde_json::Value) -> Option<u8> {
    value.as_u64().and_then(|value| u8::try_from(value).ok())
}

fn compact_u16(value: &serde_json::Value) -> Option<u16> {
    value.as_u64().and_then(|value| u16::try_from(value).ok())
}

fn compact_u32(value: &serde_json::Value) -> Option<u32> {
    value.as_u64().and_then(|value| u32::try_from(value).ok())
}

fn decode_compact_color(value: &serde_json::Value) -> Option<WireSourceColor> {
    let tuple = value.as_array()?;
    match (tuple.first()?.as_u64()?, tuple.len()) {
        (0, 2..) => Some(WireSourceColor::Named(expand_named_color(compact_u8(
            &tuple[1],
        )?)?)),
        (1, 2..) => Some(WireSourceColor::Indexed(compact_u8(&tuple[1])?)),
        (2, 4..) => Some(WireSourceColor::Rgb(WireSourceRgb {
            r: compact_u8(&tuple[1])?,
            g: compact_u8(&tuple[2])?,
            b: compact_u8(&tuple[3])?,
        })),
        _ => None,
    }
}

fn decode_compact_cell(value: &serde_json::Value) -> Option<WireSourceCell> {
    let tuple = value.as_array()?;
    if tuple.len() < 9 {
        return None;
    }
    let base_text = tuple[0].as_str()?;
    let mut base_chars = base_text.chars();
    let base = base_chars.next()?;
    let zero_width = if tuple[1].is_null() {
        None
    } else {
        Some(tuple[1].as_str()?.to_string())
    };
    let underline_color = if tuple[7].is_null() {
        None
    } else {
        Some(decode_compact_color(&tuple[7])?)
    };
    let hyperlink = if tuple[8].is_null() {
        None
    } else {
        let hyperlink = tuple[8].as_array()?;
        if hyperlink.len() < 2 {
            return None;
        }
        Some(WireSourceHyperlink {
            id: hyperlink[0].as_str()?.to_string(),
            uri: hyperlink[1].as_str()?.to_string(),
        })
    };
    Some(WireSourceCell {
        base,
        zero_width,
        column_kind: expand_column_kind(compact_u8(&tuple[2])?)?,
        fg: decode_compact_color(&tuple[3])?,
        bg: decode_compact_color(&tuple[4])?,
        attributes: compact_u8(&tuple[5])?,
        underline_style: expand_underline_style(compact_u8(&tuple[6])?)?,
        underline_color,
        hyperlink,
    })
}

pub fn decode_compact_source_surface_v2(
    bytes: &[u8],
) -> Result<WireSourceSurface, SourceSurfaceError> {
    let value: serde_json::Value =
        serde_json::from_slice(bytes).map_err(|_| SourceSurfaceError("source_compact_json"))?;
    let object = value
        .as_object()
        .ok_or(SourceSurfaceError("source_compact_json"))?;
    let line_start = object
        .get("s")
        .and_then(compact_u32)
        .ok_or(SourceSurfaceError("source_compact_range"))?;
    let line_end = object
        .get("e")
        .and_then(compact_u32)
        .ok_or(SourceSurfaceError("source_compact_range"))?;
    let row_values = object
        .get("r")
        .and_then(serde_json::Value::as_array)
        .ok_or(SourceSurfaceError("source_compact_rows"))?;
    let mut rows = Vec::with_capacity(row_values.len());
    for row_value in row_values {
        let row = row_value
            .as_array()
            .filter(|row| row.len() >= 2)
            .ok_or(SourceSurfaceError("source_compact_rows"))?;
        let wrapped = match row[0].as_u64() {
            Some(1) => true,
            _ => false,
        };
        let cell_values = row[1]
            .as_array()
            .ok_or(SourceSurfaceError("source_compact_rows"))?;
        let mut cells = Vec::with_capacity(cell_values.len());
        for cell in cell_values {
            cells
                .push(decode_compact_cell(cell).ok_or(SourceSurfaceError("source_compact_cells"))?);
        }
        rows.push(WireSourceLine {
            is_wrapped: wrapped,
            cells,
        });
    }

    let palette_values = object
        .get("p")
        .and_then(serde_json::Value::as_array)
        .ok_or(SourceSurfaceError("source_compact_palette"))?;
    let mut palette = Vec::with_capacity(palette_values.len());
    for palette_value in palette_values {
        let entry = palette_value
            .as_array()
            .filter(|entry| entry.len() >= 4)
            .ok_or(SourceSurfaceError("source_compact_palette"))?;
        palette.push(WirePaletteOverride {
            index: compact_u16(&entry[0]).ok_or(SourceSurfaceError("source_compact_palette"))?,
            color: WireSourceRgb {
                r: compact_u8(&entry[1]).ok_or(SourceSurfaceError("source_compact_palette"))?,
                g: compact_u8(&entry[2]).ok_or(SourceSurfaceError("source_compact_palette"))?,
                b: compact_u8(&entry[3]).ok_or(SourceSurfaceError("source_compact_palette"))?,
            },
        });
    }

    let cursor = object
        .get("c")
        .and_then(serde_json::Value::as_array)
        .filter(|cursor| cursor.len() >= 3)
        .ok_or(SourceSurfaceError("source_compact_cursor"))?;
    let cursor_blinking = match cursor[1].as_u64() {
        Some(1) => true,
        _ => false,
    };
    Ok(WireSourceSurface {
        format: SOURCE_SURFACE_FORMAT_V1.to_string(),
        line_start,
        line_end,
        rows,
        palette,
        cursor_shape: expand_cursor_shape(
            compact_u8(&cursor[0]).ok_or(SourceSurfaceError("source_compact_metadata"))?,
        )
        .ok_or(SourceSurfaceError("source_compact_metadata"))?,
        cursor_blinking,
        cursor_color: decode_compact_color(&cursor[2])
            .ok_or(SourceSurfaceError("source_compact_metadata"))?,
        terminal_mode: object
            .get("m")
            .and_then(compact_u32)
            .ok_or(SourceSurfaceError("source_compact_metadata"))?,
        viewport_origin: object
            .get("v")
            .and_then(compact_u32)
            .ok_or(SourceSurfaceError("source_compact_metadata"))?,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SourceSurfaceMetadata {
    pub total_lines: u32,
    pub total_cols: u16,
    pub viewport_rows: u16,
    pub ybase: u32,
    pub ydisp: u32,
    pub cursor_x: u16,
    pub cursor_y: u16,
    pub cursor_visible: bool,
    pub alt_buffer: bool,
    pub truncated: bool,
    pub missing_lines: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SourceSurfaceLine {
    pub index: u32,
    pub is_wrapped: bool,
    pub cells: Arc<[SourceCell]>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SourceSurfaceWindow {
    pub geometry: SourceGeometry,
    pub screen: SourceScreen,
    pub viewport: SourceViewport,
    pub lines: Arc<[SourceSurfaceLine]>,
    pub line_start: u32,
    pub line_end: u32,
    pub total_lines: u32,
    pub truncated: bool,
    pub missing_lines: u32,
    pub cursor: SourceCursor,
    pub modes: SourceModes,
    pub palette: SourcePalette,
}

#[derive(Debug, Default)]
pub struct WindowRows {
    rows: HashMap<usize, (Arc<SourceLine>, Arc<[SourceCell]>)>,
}

impl SourceSurfaceWindow {
    pub fn from_snapshot_window_kept(
        snapshot: &ApplicationSnapshot,
        line_start: usize,
        line_end: usize,
        viewport_origin: u32,
        metadata: SourceSurfaceMetadata,
        kept: &mut WindowRows,
    ) -> Result<Self, SourceSurfaceError> {
        let mut frame = WireSourceSurface::snapshot_frame(snapshot, line_start, line_end)?;
        let source = (line_start..line_end + 1).map(|index| snapshot.lines.read_row(index));
        let mut made: HashMap<usize, (Arc<SourceLine>, Arc<[SourceCell]>)> =
            HashMap::with_capacity(source.len());
        let mut lines = Vec::with_capacity(source.len());
        for (offset, line) in source.enumerate() {
            let key = Arc::as_ptr(&line) as usize;
            let cells = match made.get(&key).or_else(|| kept.rows.get(&key)) {
                Some((held, cells)) if Arc::ptr_eq(held, &line) => Arc::clone(cells),
                _ => read_back(&line.cells)?,
            };
            made.entry(key).or_insert_with(|| (line, Arc::clone(&cells)));
            lines.push(SourceSurfaceLine {
                index: (line_start + offset) as u32,
                is_wrapped: snapshot.lines.is_wrapped(line_start + offset),
                cells,
            });
        }
        frame.viewport_origin = viewport_origin;
        frame.validate_frame(metadata)?;
        frame.validate_palette()?;
        kept.rows = made;
        Ok(frame.window_of(metadata, lines.into()))
    }
}

fn read_back(cells: &[SourceCell]) -> Result<Arc<[SourceCell]>, SourceSurfaceError> {
    let wire: Vec<WireSourceCell> = cells.iter().map(WireSourceCell::from).collect();
    Ok(wire
        .iter()
        .map(SourceCell::try_from)
        .collect::<Result<Vec<_>, _>>()?
        .into())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SourceSurfaceError(&'static str);

impl SourceSurfaceError {
    pub const fn as_str(self) -> &'static str {
        self.0
    }
}

impl fmt::Display for SourceSurfaceError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.0)
    }
}

impl std::error::Error for SourceSurfaceError {}

impl WireSourceSurface {
    pub fn from_snapshot_window(
        snapshot: &ApplicationSnapshot,
        line_start: usize,
        line_end: usize,
    ) -> Result<Self, SourceSurfaceError> {
        let mut surface = Self::snapshot_frame(snapshot, line_start, line_end)?;
        surface.rows = (line_start..=line_end)
            .map(|index| WireSourceLine {
                is_wrapped: snapshot.lines.is_wrapped(index),
                cells: snapshot.lines.read_row(index).cells.iter().map(WireSourceCell::from).collect(),
            })
            .collect();

        for row in &surface.rows {
            for cell in &row.cells {
                cell.validate()?;
            }
        }
        Ok(surface)
    }

    fn snapshot_frame(
        snapshot: &ApplicationSnapshot,
        line_start: usize,
        line_end: usize,
    ) -> Result<Self, SourceSurfaceError> {
        if snapshot.lines.is_empty()
            || line_start > line_end
            || line_end >= snapshot.lines.len()
            || line_start > u32::MAX as usize
            || line_end > u32::MAX as usize
        {
            return Err(SourceSurfaceError("source_line_range"));
        }
        let palette = snapshot
            .palette
            .overrides
            .iter()
            .enumerate()
            .filter_map(|(index, color)| {
                color.map(|color| WirePaletteOverride {
                    index: index as u16,
                    color: color.into(),
                })
            })
            .collect();
        Ok(Self {
            format: SOURCE_SURFACE_FORMAT_V1.to_string(),
            line_start: line_start as u32,
            line_end: line_end as u32,
            rows: Vec::new(),
            palette,
            cursor_shape: snapshot.cursor.shape.into(),
            cursor_blinking: snapshot.cursor.blinking,
            cursor_color: snapshot.cursor.color.into(),
            terminal_mode: snapshot.modes.bits,
            viewport_origin: snapshot.viewport.origin,
        })
    }

    pub fn to_window(
        &self,
        metadata: SourceSurfaceMetadata,
    ) -> Result<SourceSurfaceWindow, SourceSurfaceError> {
        self.validate(metadata)?;

        let lines = self
            .rows
            .iter()
            .enumerate()
            .map(|(offset, line)| {
                let cells = line
                    .cells
                    .iter()
                    .map(SourceCell::try_from)
                    .collect::<Result<Vec<_>, _>>()?;
                Ok(SourceSurfaceLine {
                    index: self.line_start + offset as u32,
                    is_wrapped: line.is_wrapped,
                    cells: cells.into(),
                })
            })
            .collect::<Result<Vec<_>, SourceSurfaceError>>()?;
        Ok(self.window_of(metadata, lines.into()))
    }

    fn window_of(
        &self,
        metadata: SourceSurfaceMetadata,
        lines: Arc<[SourceSurfaceLine]>,
    ) -> SourceSurfaceWindow {
        let mut overrides = [None; SOURCE_PALETTE_SLOTS];
        for entry in &self.palette {
            overrides[usize::from(entry.index)] = Some(entry.color.into());
        }
        let screen = if metadata.alt_buffer {
            SourceScreen::Alternate
        } else {
            SourceScreen::Main
        };

        SourceSurfaceWindow {
            geometry: SourceGeometry {
                columns: metadata.total_cols,
                viewport_rows: metadata.viewport_rows,
            },
            screen,
            viewport: SourceViewport {
                history_size: metadata.ybase,
                display_offset: metadata.ybase - metadata.ydisp,
                origin: self.viewport_origin,
                viewport_rows: metadata.viewport_rows,
            },
            lines,
            line_start: self.line_start,
            line_end: self.line_end,
            total_lines: metadata.total_lines,
            truncated: metadata.truncated,
            missing_lines: metadata.missing_lines,
            cursor: SourceCursor {
                generation: CursorGeneration::ZERO,
                position: SourcePosition {
                    column: u32::from(metadata.cursor_x),
                    row: i32::from(metadata.cursor_y),
                },
                visible: metadata.cursor_visible,
                shape: self.cursor_shape.into(),
                blinking: self.cursor_blinking,
                color: self.cursor_color.into(),
                screen,
            },
            modes: SourceModes {
                bits: self.terminal_mode,
            },
            palette: SourcePalette {
                generation: PaletteGeneration::ZERO,
                overrides,
            },
        }
    }

    fn validate(&self, metadata: SourceSurfaceMetadata) -> Result<(), SourceSurfaceError> {
        self.validate_frame(metadata)?;
        self.validate_palette()
    }

    fn validate_frame(
        &self,
        metadata: SourceSurfaceMetadata,
    ) -> Result<(), SourceSurfaceError> {
        if metadata.ydisp > metadata.ybase {
            return Err(SourceSurfaceError("source_geometry"));
        }
        Ok(())
    }

    fn validate_palette(&self) -> Result<(), SourceSurfaceError> {
        for entry in &self.palette {
            if usize::from(entry.index) >= SOURCE_PALETTE_SLOTS {
                return Err(SourceSurfaceError("source_palette"));
            }
        }
        Ok(())
    }
}

impl WireSourceCell {
    fn validate(&self) -> Result<(), SourceSurfaceError> {
        if self
            .zero_width
            .as_ref()
            .is_some_and(|value| value.chars().count() > SOURCE_ZERO_WIDTH_MAX_SCALARS)
        {
            return Err(SourceSurfaceError("source_zero_width"));
        }
        if let Some(link) = &self.hyperlink {
            if link.id.len() > SOURCE_HYPERLINK_ID_MAX_BYTES
                || link.uri.len() > SOURCE_HYPERLINK_URI_MAX_BYTES
            {
                return Err(SourceSurfaceError("source_hyperlink"));
            }
        }
        Ok(())
    }
}

impl SourceSurfaceWindow {
    pub fn covers_active_screen(&self) -> bool {
        let active_start = self.viewport.history_size;
        let Some(active_end) =
            active_start.checked_add(u32::from(self.geometry.viewport_rows).saturating_sub(1))
        else {
            return false;
        };
        self.line_start <= active_start && self.line_end >= active_end
    }

    pub fn text_lines(&self) -> Vec<(u32, String)> {
        self.lines
            .iter()
            .map(|line| {
                let mut text = String::new();
                for cell in line.cells.iter() {
                    if matches!(
                        cell.column_kind,
                        SourceColumnKind::WideContinuation | SourceColumnKind::LeadingWideSpacer
                    ) {
                        continue;
                    }
                    text.push(cell.base);
                    if let Some(zero_width) = &cell.zero_width {
                        text.extend(zero_width.iter());
                    }
                }
                while text.ends_with(char::is_whitespace) {
                    text.pop();
                }
                (line.index, text)
            })
            .collect()
    }

    pub(crate) fn inverse_cursor(&self) -> Option<(u16, u16)> {
        let viewport_start = self.viewport.history_size;
        let cursor_row = self.cursor.position.row;
        if cursor_row >= 0 && (cursor_row as u16) < self.geometry.viewport_rows {
            let index = viewport_start.saturating_add(cursor_row as u32);
            if let Some(column) = self.inverse_column_at(index) {
                return Some((column, cursor_row as u16));
            }
        }
        for row in (0..self.geometry.viewport_rows).rev() {
            let index = viewport_start.saturating_add(u32::from(row));
            if let Some(column) = self.inverse_column_at(index) {
                return Some((column, row));
            }
        }
        None
    }

    fn inverse_column_at(&self, index: u32) -> Option<u16> {
        let line = self.lines.iter().find(|line| line.index == index)?;
        find_inverse_range(&line.cells).map(|(column, _)| column.min(u16::MAX as usize) as u16)
    }
}

pub(crate) fn find_inverse_range(cells: &[SourceCell]) -> Option<(usize, usize)> {
    let found = inverse_carets(cells);
    found.caret.or(found.run_end)
}

pub(crate) fn find_inverse_caret(cells: &[SourceCell]) -> Option<(usize, usize)> {
    inverse_carets(cells).caret
}

struct InverseCarets {
    caret: Option<(usize, usize)>,
    run_end: Option<(usize, usize)>,
}

fn inverse_carets(cells: &[SourceCell]) -> InverseCarets {
    let mut strict = None;
    let mut fallback = None;
    let mut column = 0;
    while column < cells.len() {
        let cell = &cells[column];
        if !cell.attributes.inverse {
            column += 1;
            continue;
        }
        let start = column;
        let mut end = column;
        while end + 1 < cells.len() && cells[end + 1].attributes.inverse {
            end += 1;
        }
        let length = end - start + 1;
        if length == 1 {
            strict = Some((start, 1));
        } else if length == 2
            && cell.column_kind == SourceColumnKind::WideLead
            && cells[start + 1].column_kind == SourceColumnKind::WideContinuation
        {
            strict = Some((start, 2));
        } else {
            fallback = Some((end, 1));
        }
        column = end + 1;
    }
    InverseCarets { caret: strict, run_end: fallback }
}

impl From<&SourceCell> for WireSourceCell {
    fn from(cell: &SourceCell) -> Self {
        let mut attributes = 0;
        if cell.attributes.bold {
            attributes |= ATTRIBUTE_BOLD;
        }
        if cell.attributes.dim {
            attributes |= ATTRIBUTE_DIM;
        }
        if cell.attributes.italic {
            attributes |= ATTRIBUTE_ITALIC;
        }
        if cell.attributes.inverse {
            attributes |= ATTRIBUTE_INVERSE;
        }
        if cell.attributes.hidden {
            attributes |= ATTRIBUTE_HIDDEN;
        }
        if cell.attributes.strike {
            attributes |= ATTRIBUTE_STRIKE;
        }
        Self {
            base: cell.base,
            zero_width: cell
                .zero_width
                .as_ref()
                .map(|value| value.iter().collect::<String>()),
            column_kind: cell.column_kind.into(),
            fg: cell.fg.into(),
            bg: cell.bg.into(),
            attributes,
            underline_style: cell.underline_style.into(),
            underline_color: cell.underline_color.map(Into::into),
            hyperlink: cell.hyperlink.as_ref().map(|link| WireSourceHyperlink {
                id: link.id.to_string(),
                uri: link.uri.to_string(),
            }),
        }
    }
}

impl TryFrom<&WireSourceCell> for SourceCell {
    type Error = SourceSurfaceError;

    fn try_from(cell: &WireSourceCell) -> Result<Self, Self::Error> {
        cell.validate()?;
        Ok(Self {
            base: cell.base,
            zero_width: cell
                .zero_width
                .as_ref()
                .filter(|value| !value.is_empty())
                .map(|value| value.chars().collect::<Vec<_>>().into()),
            column_kind: cell.column_kind.into(),
            fg: cell.fg.into(),
            bg: cell.bg.into(),
            attributes: SourceAttributes {
                bold: cell.attributes & ATTRIBUTE_BOLD != 0,
                dim: cell.attributes & ATTRIBUTE_DIM != 0,
                italic: cell.attributes & ATTRIBUTE_ITALIC != 0,
                inverse: cell.attributes & ATTRIBUTE_INVERSE != 0,
                hidden: cell.attributes & ATTRIBUTE_HIDDEN != 0,
                strike: cell.attributes & ATTRIBUTE_STRIKE != 0,
            },
            underline_style: cell.underline_style.into(),
            underline_color: cell.underline_color.map(Into::into),
            hyperlink: cell.hyperlink.as_ref().map(|link| {
                Arc::new(SourceHyperlink {
                    id: Arc::from(link.id.as_str()),
                    uri: Arc::from(link.uri.as_str()),
                })
            }),
        })
    }
}

impl From<SourceRgb> for WireSourceRgb {
    fn from(color: SourceRgb) -> Self {
        Self {
            r: color.r,
            g: color.g,
            b: color.b,
        }
    }
}

impl From<WireSourceRgb> for SourceRgb {
    fn from(color: WireSourceRgb) -> Self {
        Self {
            r: color.r,
            g: color.g,
            b: color.b,
        }
    }
}

macro_rules! enum_mapping {
    ($source:ty, $wire:ty, { $($variant:ident),+ $(,)? }) => {
        impl From<$source> for $wire {
            fn from(value: $source) -> Self {
                match value {
                    $(<$source>::$variant => <$wire>::$variant,)+
                }
            }
        }

        impl From<$wire> for $source {
            fn from(value: $wire) -> Self {
                match value {
                    $(<$wire>::$variant => <$source>::$variant,)+
                }
            }
        }
    };
}

enum_mapping!(SourceNamedColor, WireSourceNamedColor, {
    Black, Red, Green, Yellow, Blue, Magenta, Cyan, White,
    BrightBlack, BrightRed, BrightGreen, BrightYellow, BrightBlue,
    BrightMagenta, BrightCyan, BrightWhite, Foreground, Background, Cursor,
    DimBlack, DimRed, DimGreen, DimYellow, DimBlue, DimMagenta, DimCyan,
    DimWhite, BrightForeground, DimForeground
});
enum_mapping!(SourceColumnKind, WireSourceColumnKind, {
    Narrow, WideLead, WideContinuation, LeadingWideSpacer
});
enum_mapping!(SourceUnderlineStyle, WireSourceUnderlineStyle, {
    None, Single, Double, Curly, Dotted, Dashed
});
enum_mapping!(SourceCursorShape, WireSourceCursorShape, {
    Block, Underline, Beam, HollowBlock, Hidden
});

impl From<SourceColor> for WireSourceColor {
    fn from(color: SourceColor) -> Self {
        match color {
            SourceColor::Named(named) => Self::Named(named.into()),
            SourceColor::Indexed(index) => Self::Indexed(index),
            SourceColor::Rgb(rgb) => Self::Rgb(rgb.into()),
        }
    }
}

impl From<WireSourceColor> for SourceColor {
    fn from(color: WireSourceColor) -> Self {
        match color {
            WireSourceColor::Named(named) => Self::Named(named.into()),
            WireSourceColor::Indexed(index) => Self::Indexed(index),
            WireSourceColor::Rgb(rgb) => Self::Rgb(rgb.into()),
        }
    }
}
