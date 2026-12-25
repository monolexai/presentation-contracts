use std::sync::Arc;

use super::application_snapshot::{ApplicationSnapshot, SourceColumnKind, SourceLine};
use super::commit_envelope::{
    ApplicationDamage, CommitEnvelope, CommitId, CursorGeneration, GeometryGeneration,
    PaletteGeneration, ScreenGeneration, SourceGeneration, SourceHistoryDamage,
};
use super::ExtractScope;

#[derive(Debug, Clone)]
pub struct CanonicalProjectionSource {
    pub commit_id: CommitId,
    pub source_generation: SourceGeneration,
    pub geometry_generation: GeometryGeneration,
    pub screen_generation: ScreenGeneration,
    pub cursor_generation: CursorGeneration,
    pub palette_generation: PaletteGeneration,
    pub snapshot: Arc<ApplicationSnapshot>,
    pub damage: ApplicationDamage,
}

impl CanonicalProjectionSource {
    pub fn from_commit(commit: &CommitEnvelope) -> Self {
        Self {
            commit_id: commit.commit_id,
            source_generation: commit.source_generation,
            geometry_generation: commit.geometry_generation,
            screen_generation: commit.screen_generation,
            cursor_generation: commit.cursor_generation,
            palette_generation: commit.palette_generation,
            snapshot: Arc::clone(&commit.snapshot),
            damage: commit.damage.clone(),
        }
    }

    pub(crate) fn bootstrap(snapshot: Arc<ApplicationSnapshot>) -> Self {
        Self {
            commit_id: CommitId::ZERO,
            source_generation: SourceGeneration::ZERO,
            geometry_generation: GeometryGeneration::ZERO,
            screen_generation: ScreenGeneration::ZERO,
            cursor_generation: CursorGeneration::ZERO,
            palette_generation: PaletteGeneration::ZERO,
            snapshot,
            damage: ApplicationDamage::full(),
        }
    }

    pub fn network_scroll_delta(&self) -> i16 {
        let appended = match self.damage.history {
            SourceHistoryDamage::Appended { count, .. } => count,
            SourceHistoryDamage::Shifted { appended, .. } => appended,
            SourceHistoryDamage::None
            | SourceHistoryDamage::Cleared
            | SourceHistoryDamage::Reflowed
            | SourceHistoryDamage::Replaced => 0,
        };
        appended.min(i16::MAX as u32) as i16
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CanonicalExtract {
    pub commit_id: u64,
    pub source_generation: u64,
    pub content: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SurfaceOrigin {
    CanonicalApplication,
    CanonicalBootstrap,
    RemoteCanonical,
    RemoteLegacyUnbound,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceExtractReceipt {
    pub origin: SurfaceOrigin,
    pub source_id: Option<String>,
    pub source_commit_id: Option<String>,
    pub source_generation: Option<String>,
    pub network_generation: Option<String>,
    pub channel_hash: Option<String>,
    pub delivery_id: Option<String>,
    pub line_start: u32,
    pub line_end: u32,
    pub total_lines: u32,
    pub truncated: bool,
    pub missing_lines: u32,
    pub content: Option<String>,
}

impl SourceLine {
    pub(super) fn append_text(&self, text: &mut String, bases: impl Iterator<Item = char>) {
        text.reserve(self.cells.len());
        for (cell, base) in self.cells.iter().zip(bases) {
            if matches!(cell.column_kind, SourceColumnKind::WideContinuation | SourceColumnKind::LeadingWideSpacer) {
                continue;
            }
            if base != '\0' {
                text.push(base);
            }
            if let Some(zero_width) = &cell.zero_width {
                text.extend(zero_width.iter().copied());
            }
        }
    }
}

pub fn source_line_text(line: &SourceLine) -> String {
    let mut text = String::new();
    line.append_text(&mut text, line.cells.iter().map(|cell| cell.base));
    text.truncate(text.trim_end().len());
    text
}

fn snapshot_line_text(snapshot: &ApplicationSnapshot, index: usize) -> String {
    let mut text = String::new();
    snapshot.lines.append_row_text(index, &mut text);
    text.truncate(text.trim_end().len());
    text
}

pub fn source_text_lines(snapshot: &ApplicationSnapshot) -> Vec<(u32, String)> {
    (0..snapshot.lines.len())
        .map(|index| (index.min(u32::MAX as usize) as u32, snapshot_line_text(snapshot, index)))
        .collect()
}

pub fn extract_source_text(
    source: &CanonicalProjectionSource,
    scope: &ExtractScope,
) -> CanonicalExtract {
    let snapshot = source.snapshot.as_ref();
    let history = snapshot.viewport.history_size.min(i32::MAX as u32) as i32;
    let viewport_rows = i32::from(snapshot.geometry.viewport_rows);
    let bottom = viewport_rows.saturating_sub(1);
    let bounds = resolve_scope(snapshot, scope, history, bottom);
    let content = bounds.and_then(|(start, end)| {
        let mut lines = Vec::with_capacity((end - start + 1).max(0) as usize);
        let mut last_non_empty = 0usize;
        for coordinate in start..=end {
            let line = coordinate_to_buffer_index(coordinate, history)
                .filter(|index| *index < snapshot.lines.len())
                .map(|index| snapshot_line_text(snapshot, index))
                .unwrap_or_default();
            if !line.trim().is_empty() {
                last_non_empty = lines.len();
            }
            lines.push(line);
        }
        if lines.is_empty() {
            return None;
        }
        lines.truncate(last_non_empty + 1);
        Some(lines.join("\n"))
    });

    CanonicalExtract {
        commit_id: source.commit_id.get(),
        source_generation: source.source_generation.get(),
        content,
    }
}

pub fn extract_source_receipt(
    source: &CanonicalProjectionSource,
    scope: &ExtractScope,
) -> SurfaceExtractReceipt {
    let extract = extract_source_text(source, scope);
    let total_lines = source.snapshot.lines.len().min(u32::MAX as usize) as u32;
    let committed = source.commit_id != CommitId::ZERO;
    SurfaceExtractReceipt {
        origin: if committed {
            SurfaceOrigin::CanonicalApplication
        } else {
            SurfaceOrigin::CanonicalBootstrap
        },
        source_id: None,
        source_commit_id: committed.then(|| extract.commit_id.to_string()),
        source_generation: committed.then(|| extract.source_generation.to_string()),
        network_generation: None,
        channel_hash: None,
        delivery_id: None,
        line_start: 0,
        line_end: total_lines.saturating_sub(1),
        total_lines,
        truncated: false,
        missing_lines: 0,
        content: extract.content,
    }
}

fn resolve_scope(
    snapshot: &ApplicationSnapshot,
    scope: &ExtractScope,
    history: i32,
    bottom: i32,
) -> Option<(i32, i32)> {
    match scope {
        ExtractScope::Section { query } => {
            let needle = query.to_lowercase();
            let coordinate = (-history..=bottom).rev().find(|coordinate| {
                coordinate_to_buffer_index(*coordinate, history)
                    .filter(|index| *index < snapshot.lines.len())
                    .map(|index| snapshot_line_text(snapshot, index).to_lowercase().contains(&needle))
                    .unwrap_or(false)
            })?;
            Some((coordinate, bottom))
        }
        ExtractScope::SectionAtRow { row } => {
            let anchor = (*row).max(-history).min(bottom);
            if line_is_blank(snapshot, anchor, history) {
                return Some((anchor, anchor));
            }
            let mut start = anchor;
            while start > -history && !line_is_blank(snapshot, start - 1, history) {
                start -= 1;
            }
            let mut end = anchor;
            while end < bottom && !line_is_blank(snapshot, end + 1, history) {
                end += 1;
            }
            Some((start, end))
        }
        ExtractScope::Range {
            start_line,
            end_line,
        } => {
            let start = (*start_line).max(-history);
            let end = (*end_line).min(bottom);
            (start <= end).then_some((start, end))
        }
        ExtractScope::Full => Some((-history, bottom)),
    }
}

fn coordinate_to_buffer_index(coordinate: i32, history: i32) -> Option<usize> {
    let index = history.checked_add(coordinate)?;
    usize::try_from(index).ok()
}

fn line_is_blank(snapshot: &ApplicationSnapshot, coordinate: i32, history: i32) -> bool {
    coordinate_to_buffer_index(coordinate, history)
        .filter(|index| *index < snapshot.lines.len())
        .map(|index| snapshot_line_text(snapshot, index).trim().is_empty())
        .unwrap_or(true)
}
