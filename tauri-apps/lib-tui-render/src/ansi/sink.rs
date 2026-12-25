use std::collections::BTreeSet;
use std::io::{self, Write};

use lib_atomic_renderer::{CommitId, PresentationGeneration};

use super::model::{AnsiDesiredSurface, AnsiPhysicalMirror, MirrorInvalidation};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnsiTransactionKind {
    Noop,
    CursorOnly,
    Incremental,
    Full,
}

#[derive(Debug, Clone)]
pub struct AnsiSurfaceTransaction {
    pub(crate) bytes: Vec<u8>,
    pub(crate) expected_capability_generation: u64,
    pub(crate) next_surface: AnsiDesiredSurface,
    pub(crate) next_overlay_generation: u64,
    pub(crate) next_unknown_rows: BTreeSet<u16>,
    pub(crate) invalidate_after_success: bool,
    pub(crate) kind: AnsiTransactionKind,
    pub(crate) changed_rows: BTreeSet<u16>,
}

impl AnsiSurfaceTransaction {
    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }

    pub fn kind(&self) -> AnsiTransactionKind {
        self.kind
    }

    pub fn changed_rows(&self) -> &BTreeSet<u16> {
        &self.changed_rows
    }

    pub fn source_commit(&self) -> Option<CommitId> {
        self.next_surface.source_commit
    }

    pub fn expected_capability_generation(&self) -> u64 {
        self.expected_capability_generation
    }

    pub fn policy_generation(&self) -> PresentationGeneration {
        self.next_surface.policy_generation
    }

    pub const fn overlay_generation(&self) -> u64 {
        self.next_overlay_generation
    }

    pub fn execute<W: Write>(
        &self,
        writer: &mut W,
        mirror: &mut AnsiPhysicalMirror,
    ) -> AnsiReceipt {
        if self.bytes.is_empty() {
            self.apply_success(mirror);
            return AnsiReceipt::Noop {
                source_commit: self.next_surface.source_commit,
                policy_generation: self.next_surface.policy_generation,
                overlay_generation: self.next_overlay_generation,
            };
        }

        let mut written = 0usize;
        while written < self.bytes.len() {
            match writer.write(&self.bytes[written..]) {
                Ok(0) => {
                    mirror.invalidate(MirrorInvalidation::WriteZero {
                        bytes_written: written,
                    });
                    return AnsiReceipt::WriteZero {
                        bytes_written: written,
                    };
                }
                Ok(count) => written += count,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Err(error) => {
                    mirror.invalidate(MirrorInvalidation::WriteFailed {
                        bytes_written: written,
                    });
                    return AnsiReceipt::WriteFailed {
                        bytes_written: written,
                        kind: error.kind(),
                    };
                }
            }
        }

        if let Err(error) = writer.flush() {
            mirror.invalidate(MirrorInvalidation::FlushFailed);
            return AnsiReceipt::FlushFailed {
                bytes_written: written,
                kind: error.kind(),
            };
        }

        self.apply_success(mirror);
        AnsiReceipt::WrittenAndFlushed {
            bytes_written: written,
            source_commit: self.next_surface.source_commit,
            policy_generation: self.next_surface.policy_generation,
            overlay_generation: self.next_overlay_generation,
        }
    }

    fn apply_success(&self, mirror: &mut AnsiPhysicalMirror) {
        if self.invalidate_after_success {
            mirror.invalidate(MirrorInvalidation::UntrackedOpaqueOutput);
        } else {
            mirror.apply(
                self.next_surface.clone(),
                self.expected_capability_generation,
                self.next_overlay_generation,
                self.next_unknown_rows.clone(),
            );
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AnsiReceipt {
    Noop {
        source_commit: Option<CommitId>,
        policy_generation: PresentationGeneration,
        overlay_generation: u64,
    },
    WrittenAndFlushed {
        bytes_written: usize,
        source_commit: Option<CommitId>,
        policy_generation: PresentationGeneration,
        overlay_generation: u64,
    },
    WriteFailed {
        bytes_written: usize,
        kind: io::ErrorKind,
    },
    WriteZero {
        bytes_written: usize,
    },
    FlushFailed {
        bytes_written: usize,
        kind: io::ErrorKind,
    },
}

impl AnsiReceipt {
    pub const fn accepted(&self) -> bool {
        matches!(self, Self::Noop { .. } | Self::WrittenAndFlushed { .. })
    }

    pub const fn bytes_written(&self) -> usize {
        match self {
            Self::WrittenAndFlushed { bytes_written, .. }
            | Self::WriteFailed { bytes_written, .. }
            | Self::WriteZero { bytes_written }
            | Self::FlushFailed { bytes_written, .. } => *bytes_written,
            Self::Noop { .. } => 0,
        }
    }
}

