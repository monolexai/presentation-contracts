use std::collections::BTreeSet;

use lib_atomic_renderer::{content, CommitId, PresentationGeneration, XtermCell};

use crate::RenderState;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub enum CapabilitySupport {
    #[default]
    Unknown,
    Unsupported,
    Supported,
}

impl CapabilitySupport {
    pub const fn is_supported(self) -> bool {
        matches!(self, Self::Supported)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AnsiCapabilities {
    pub generation: u64,
    pub synchronized_output: CapabilitySupport,
    pub extended_underlines: CapabilitySupport,
    pub underline_color: CapabilitySupport,
    pub hyperlinks: CapabilitySupport,
    pub cursor_style: CapabilitySupport,
}

impl AnsiCapabilities {
    pub const fn compatibility(generation: u64, synchronized_output: CapabilitySupport) -> Self {
        Self {
            generation,
            synchronized_output,
            extended_underlines: CapabilitySupport::Supported,
            underline_color: CapabilitySupport::Supported,
            hyperlinks: CapabilitySupport::Unsupported,
            cursor_style: CapabilitySupport::Supported,
        }
    }
}

impl Default for AnsiCapabilities {
    fn default() -> Self {
        Self::compatibility(0, CapabilitySupport::Unknown)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct AnsiHyperlink {
    pub uri: String,
}

impl AnsiHyperlink {
    pub fn new(uri: impl Into<String>) -> Option<Self> {
        let uri = uri.into();
        if uri.is_empty()
            || uri
                .chars()
                .any(|c| c.is_control() || ('\u{7f}'..='\u{9f}').contains(&c))
        {
            return None;
        }
        Some(Self { uri })
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct AnsiCell {
    pub cell: XtermCell,
    pub hyperlink: Option<AnsiHyperlink>,
}

impl AnsiCell {
    pub fn column_width(&self) -> u16 {
        ((self.cell.content >> content::WIDTH_SHIFT) & 0x3) as u16
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct AnsiRow {
    pub cells: Vec<AnsiCell>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub enum AnsiCursorOwnership {
    #[default]
    Application,
    VirtualAnchor,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub struct AnsiCursorIntent {
    pub x: u16,
    pub y: u16,
    pub visible: bool,
    pub style: Option<u8>,
    pub ownership: AnsiCursorOwnership,
}

impl AnsiCursorIntent {
    pub fn new(x: u16, y: u16, visible: bool, style: Option<u8>) -> Self {
        Self {
            x,
            y,
            visible,
            style: style.filter(|code| *code <= 6),
            ownership: AnsiCursorOwnership::Application,
        }
    }

    pub fn resolve(
        application_x: u16,
        application_y: u16,
        application_visible: bool,
        style: Option<u8>,
        virtual_anchor: Option<(u16, u16)>,
    ) -> Self {
        match virtual_anchor {
            Some((x, y)) => Self {
                ownership: AnsiCursorOwnership::VirtualAnchor,
                ..Self::new(x, y, false, style)
            },
            None => Self::new(application_x, application_y, application_visible, style),
        }
    }

    pub(crate) fn physical_eq(self, other: Self) -> bool {
        self.x == other.x
            && self.y == other.y
            && self.visible == other.visible
            && self.style == other.style
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct AnsiDesiredSurface {
    pub source_commit: Option<CommitId>,
    pub policy_generation: PresentationGeneration,
    pub origin_x: u16,
    pub origin_y: u16,
    pub width: u16,
    pub height: u16,
    pub rows: Vec<AnsiRow>,
    pub cursor: AnsiCursorIntent,
}

impl AnsiDesiredSurface {
    pub fn new(width: u16, height: u16, mut rows: Vec<AnsiRow>, cursor: AnsiCursorIntent) -> Self {
        rows.resize_with(height as usize, AnsiRow::default);
        rows.truncate(height as usize);
        for row in &mut rows {
            canonicalize_row(row, width);
        }
        let cursor_ownership = cursor.ownership;
        let mut cursor = AnsiCursorIntent::new(
            cursor.x.min(width.saturating_sub(1)),
            cursor.y.min(height.saturating_sub(1)),
            cursor.visible,
            cursor.style,
        );
        cursor.ownership = cursor_ownership;
        Self {
            source_commit: None,
            policy_generation: PresentationGeneration::ZERO,
            origin_x: 0,
            origin_y: 0,
            width,
            height,
            rows,
            cursor,
        }
    }

    pub fn with_source_commit(mut self, source_commit: CommitId) -> Self {
        self.source_commit = Some(source_commit);
        self
    }

    pub fn with_policy_generation(mut self, generation: PresentationGeneration) -> Self {
        self.policy_generation = generation;
        self
    }

    pub fn with_origin(mut self, x: u16, y: u16) -> Self {
        self.origin_x = x;
        self.origin_y = y;
        self
    }

    pub fn from_render_state(
        state: &RenderState,
        width: u16,
        height: u16,
        cursor: AnsiCursorIntent,
    ) -> Self {
        let mut rows = Vec::with_capacity(height as usize);
        for screen_row in 0..height {
            let buffer_index = state.ydisp + u32::from(screen_row);
            let cells = state
                .line_cache
                .get(&buffer_index)
                .map(|cells| {
                    cells
                        .iter()
                        .cloned()
                        .map(|cell| AnsiCell {
                            cell,
                            hyperlink: None,
                        })
                        .collect()
                })
                .unwrap_or_default();
            rows.push(AnsiRow { cells });
        }
        Self::new(width, height, rows, cursor)
    }

    pub(crate) fn normalized_for(&self, capabilities: &AnsiCapabilities) -> Self {
        let mut normalized = self.clone();
        for row in &mut normalized.rows {
            for cell in &mut row.cells {
                if !capabilities.extended_underlines.is_supported() && cell.cell.underline_style > 1
                {
                    cell.cell.underline_style = 1;
                }
                if !capabilities.underline_color.is_supported() {
                    cell.cell.underline_color = None;
                }
                if !capabilities.hyperlinks.is_supported() {
                    cell.hyperlink = None;
                }
            }
        }
        if !capabilities.cursor_style.is_supported() {
            normalized.cursor.style = None;
        }
        normalized
    }
}

fn canonicalize_row(row: &mut AnsiRow, width: u16) {
    let mut visible = Vec::with_capacity(width as usize);
    let mut columns = 0u16;
    for cell in row.cells.drain(..) {
        let cell_width = cell.column_width();
        if cell_width == 0 {
            continue;
        }
        if columns + cell_width > width {
            break;
        }
        columns += cell_width;
        visible.push(cell);
        if columns == width {
            break;
        }
    }
    while columns < width {
        visible.push(AnsiCell {
            cell: XtermCell {
                content: (' ' as u32) | (1 << content::WIDTH_SHIFT),
                ..XtermCell::default()
            },
            hyperlink: None,
        });
        columns += 1;
    }
    row.cells = visible;
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MirrorInvalidation {
    Initial,
    CapabilitiesChanged { believed: u64, current: u64 },
    WriteFailed { bytes_written: usize },
    WriteZero { bytes_written: usize },
    FlushFailed,
    UntrackedOpaqueOutput,
    Explicit(&'static str),
}

#[derive(Debug, Clone)]
pub struct AnsiPhysicalMirror {
    pub(crate) surface: Option<AnsiDesiredSurface>,
    pub(crate) cursor_known: bool,
    pub(crate) unknown_rows: BTreeSet<u16>,
    pub(crate) capability_generation: u64,
    pub(crate) overlay_generation: u64,
    pub(crate) invalidation: Option<MirrorInvalidation>,
}

impl Default for AnsiPhysicalMirror {
    fn default() -> Self {
        Self {
            surface: None,
            cursor_known: false,
            unknown_rows: BTreeSet::new(),
            capability_generation: 0,
            overlay_generation: 0,
            invalidation: Some(MirrorInvalidation::Initial),
        }
    }
}

impl AnsiPhysicalMirror {
    pub fn surface(&self) -> Option<&AnsiDesiredSurface> {
        self.surface.as_ref()
    }

    pub fn unknown_rows(&self) -> &BTreeSet<u16> {
        &self.unknown_rows
    }

    pub fn capability_generation(&self) -> u64 {
        self.capability_generation
    }

    pub const fn cursor_known(&self) -> bool {
        self.cursor_known
    }

    pub fn policy_generation(&self) -> Option<PresentationGeneration> {
        self.surface
            .as_ref()
            .map(|surface| surface.policy_generation)
    }

    pub const fn overlay_generation(&self) -> u64 {
        self.overlay_generation
    }

    pub fn invalidation(&self) -> Option<&MirrorInvalidation> {
        self.invalidation.as_ref()
    }

    pub fn is_valid(&self) -> bool {
        self.surface.is_some() && self.cursor_known && self.invalidation.is_none()
    }

    pub fn invalidate(&mut self, reason: MirrorInvalidation) {
        self.surface = None;
        self.cursor_known = false;
        self.unknown_rows.clear();
        self.overlay_generation = 0;
        self.invalidation = Some(reason);
    }

    pub fn damage_cursor(&mut self) {
        if self.surface.is_some() && self.invalidation.is_none() {
            self.cursor_known = false;
        }
    }

    pub(crate) fn apply(
        &mut self,
        surface: AnsiDesiredSurface,
        capability_generation: u64,
        overlay_generation: u64,
        unknown_rows: BTreeSet<u16>,
    ) {
        self.surface = Some(surface);
        self.cursor_known = true;
        self.unknown_rows = unknown_rows;
        self.capability_generation = capability_generation;
        self.overlay_generation = overlay_generation;
        self.invalidation = None;
    }
}

