use std::collections::BTreeSet;
use std::io::{self, Write};

use super::model::{AnsiCapabilities, AnsiDesiredSurface, AnsiPhysicalMirror};
use super::sink::{AnsiSurfaceTransaction, AnsiTransactionKind};
use super::style::emit_ansi_row;

const BEGIN_SYNC: &[u8] = b"\x1b[?2026h";
const END_SYNC: &[u8] = b"\x1b[?2026l";
const HIDE_CURSOR: &[u8] = b"\x1b[?25l";
const SHOW_CURSOR: &[u8] = b"\x1b[?25h";
const CLOSE_LINK: &[u8] = b"\x1b]8;;\x1b\\";
const RESET_STYLE: &[u8] = b"\x1b[0m";

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct AnsiOverlayPlane {
    pub generation: u64,
    pub bytes: Vec<u8>,
    pub repair_rows: BTreeSet<u16>,
    pub covered_rows: BTreeSet<u16>,
    pub tracked: bool,
}

impl AnsiOverlayPlane {
    pub fn tracked(
        bytes: Vec<u8>,
        repair_rows: impl IntoIterator<Item = u16>,
        covered_rows: impl IntoIterator<Item = u16>,
    ) -> Self {
        Self {
            generation: 0,
            bytes,
            repair_rows: repair_rows.into_iter().collect(),
            covered_rows: covered_rows.into_iter().collect(),
            tracked: true,
        }
    }

    pub fn tracked_generation(
        generation: u64,
        bytes: Vec<u8>,
        repair_rows: impl IntoIterator<Item = u16>,
        covered_rows: impl IntoIterator<Item = u16>,
    ) -> Self {
        Self {
            generation,
            bytes,
            repair_rows: repair_rows.into_iter().collect(),
            covered_rows: covered_rows.into_iter().collect(),
            tracked: true,
        }
    }

    pub fn from_coverage(
        generation: u64,
        bytes: Vec<u8>,
        covered_rows: impl IntoIterator<Item = u16>,
    ) -> Self {
        let covered_rows: BTreeSet<u16> = covered_rows.into_iter().collect();
        Self {
            generation,
            bytes,
            repair_rows: covered_rows.clone(),
            covered_rows,
            tracked: true,
        }
    }

    pub fn repair_only(repair_rows: impl IntoIterator<Item = u16>) -> Self {
        Self::tracked(Vec::new(), repair_rows, std::iter::empty())
    }

    pub fn untracked(bytes: Vec<u8>) -> Self {
        Self {
            generation: 0,
            bytes,
            tracked: false,
            ..Self::default()
        }
    }

    pub fn untracked_generation(generation: u64, bytes: Vec<u8>) -> Self {
        Self {
            generation,
            bytes,
            tracked: false,
            ..Self::default()
        }
    }
}

pub type OpaquePostlude = AnsiOverlayPlane;

pub struct AnsiPlanner;

impl AnsiPlanner {
    pub fn plan(
        desired: &AnsiDesiredSurface,
        capabilities: &AnsiCapabilities,
        mirror: &AnsiPhysicalMirror,
        overlay: AnsiOverlayPlane,
    ) -> io::Result<AnsiSurfaceTransaction> {
        let desired = desired.normalized_for(capabilities);
        let mirror_surface = if mirror.invalidation.is_none()
            && mirror.capability_generation == capabilities.generation
        {
            mirror.surface.as_ref()
        } else {
            None
        };

        let full = mirror_surface.is_none_or(|current| {
            current.origin_x != desired.origin_x
                || current.origin_y != desired.origin_y
                || current.width != desired.width
                || current.height != desired.height
        });
        let mut changed_rows = BTreeSet::new();
        if full {
            changed_rows.extend(0..desired.height);
        } else if let Some(current) = mirror_surface {
            for row in 0..desired.height {
                if mirror.unknown_rows.contains(&row)
                    || current.rows.get(row as usize) != desired.rows.get(row as usize)
                {
                    changed_rows.insert(row);
                }
            }
        }
        changed_rows.extend(
            overlay
                .repair_rows
                .iter()
                .copied()
                .filter(|row| *row < desired.height),
        );
        changed_rows.extend(
            overlay
                .covered_rows
                .iter()
                .copied()
                .filter(|row| *row < desired.height),
        );

        let cursor_changed = !mirror.cursor_known
            || mirror_surface
                .map(|current| !current.cursor.physical_eq(desired.cursor))
                .unwrap_or(true);
        let address_work = !changed_rows.is_empty() || !overlay.bytes.is_empty();
        let is_noop = !address_work && !cursor_changed;

        let kind = if is_noop {
            AnsiTransactionKind::Noop
        } else if full {
            AnsiTransactionKind::Full
        } else if changed_rows.is_empty() && overlay.bytes.is_empty() {
            AnsiTransactionKind::CursorOnly
        } else {
            AnsiTransactionKind::Incremental
        };

        let mut bytes = Vec::new();
        if !is_noop {
            let synchronized = address_work && capabilities.synchronized_output.is_supported();
            let cursor_was_visible = mirror_surface
                .map(|surface| surface.cursor.visible)
                .unwrap_or(true);
            if synchronized {
                bytes.extend_from_slice(BEGIN_SYNC);
            } else if address_work && cursor_was_visible {
                bytes.extend_from_slice(HIDE_CURSOR);
            }

            if address_work {
                bytes.extend_from_slice(CLOSE_LINK);
                bytes.extend_from_slice(RESET_STYLE);
            }

            for row in &changed_rows {
                write!(
                    &mut bytes,
                    "\x1b[{};{}H",
                    u32::from(desired.origin_y) + u32::from(*row) + 1,
                    u32::from(desired.origin_x) + 1
                )?;
                if let Some(desired_row) = desired.rows.get(*row as usize) {
                    emit_ansi_row(&mut bytes, &desired_row.cells, desired.width)?;
                } else {
                    emit_ansi_row(&mut bytes, &[], desired.width)?;
                }
            }

            bytes.extend_from_slice(&overlay.bytes);

            if address_work {
                bytes.extend_from_slice(CLOSE_LINK);
                bytes.extend_from_slice(RESET_STYLE);
            }

            let previous_cursor = mirror_surface.map(|surface| surface.cursor);
            let style_changed = !mirror.cursor_known
                || previous_cursor
                    .map(|cursor| cursor.style != desired.cursor.style)
                    .unwrap_or(desired.cursor.style.is_some());
            if style_changed {
                if let Some(style) = desired.cursor.style {
                    write!(&mut bytes, "\x1b[{style} q")?;
                }
            }

            if address_work {
                write!(
                    &mut bytes,
                    "\x1b[{};{}H",
                    u32::from(desired.origin_y) + u32::from(desired.cursor.y) + 1,
                    u32::from(desired.origin_x) + u32::from(desired.cursor.x) + 1
                )?;
                if desired.cursor.visible {
                    bytes.extend_from_slice(SHOW_CURSOR);
                } else {
                    bytes.extend_from_slice(HIDE_CURSOR);
                }
            } else if cursor_changed {
                let position_changed = !mirror.cursor_known
                    || previous_cursor
                        .map(|cursor| (cursor.x, cursor.y) != (desired.cursor.x, desired.cursor.y))
                        .unwrap_or(true);
                let visibility_changed = !mirror.cursor_known
                    || previous_cursor
                        .map(|cursor| cursor.visible != desired.cursor.visible)
                        .unwrap_or(true);
                if position_changed {
                    write!(
                        &mut bytes,
                        "\x1b[{};{}H",
                        u32::from(desired.origin_y) + u32::from(desired.cursor.y) + 1,
                        u32::from(desired.origin_x) + u32::from(desired.cursor.x) + 1
                    )?;
                }
                if visibility_changed {
                    bytes.extend_from_slice(if desired.cursor.visible {
                        SHOW_CURSOR
                    } else {
                        HIDE_CURSOR
                    });
                }
            }

            if synchronized {
                bytes.extend_from_slice(END_SYNC);
            }
        }

        let next_unknown_rows = overlay
            .covered_rows
            .into_iter()
            .filter(|row| *row < desired.height)
            .collect();
        let invalidate_after_success = !overlay.tracked && !overlay.bytes.is_empty();

        Ok(AnsiSurfaceTransaction {
            bytes,
            expected_capability_generation: capabilities.generation,
            next_surface: desired,
            next_overlay_generation: overlay.generation,
            next_unknown_rows,
            invalidate_after_success,
            kind,
            changed_rows,
        })
    }
}

