use std::sync::Arc;

use super::application_snapshot::ApplicationSnapshot;

pub const EFFECT_PENDING_MAX_BYTES: usize = 1_048_576;

macro_rules! generation_id {
    ($name:ident) => {
        #[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
        #[repr(transparent)]
        pub struct $name(pub u64);

        impl $name {
            pub const ZERO: Self = Self(0);

            pub const fn get(self) -> u64 {
                self.0
            }
        }
    };
}

generation_id!(CommitId);
generation_id!(SourceGeneration);
generation_id!(GeometryGeneration);
generation_id!(ScreenGeneration);
generation_id!(CursorGeneration);
generation_id!(PaletteGeneration);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BoundaryEvidence {
    pub release: ReleaseBoundary,
    pub observations: Arc<[BoundaryObservation]>,
}

impl BoundaryEvidence {
    pub fn quiescent() -> Self {
        Self {
            release: ReleaseBoundary::Quiescent(QuiescentBoundary::HostPullCadence),
            observations: Arc::new([]),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ReleaseBoundary {
    Explicit(ExplicitBoundary),
    Heuristic(HeuristicBoundary),
    Quiescent(QuiescentBoundary),
    Forced(ForcedBoundary),
    Barrier(BarrierBoundary),
    Recovery(RecoveryBoundary),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ExplicitBoundary {
    Csi2026End,
    LegacyDcsEnd,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum HeuristicBoundary {
    HideEraseRedrawShow,
    EraseQuiescence,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum QuiescentBoundary {
    HostPullCadence,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ForcedBoundary {
    Csi2026Timeout,
    Csi2026BufferLimit,
    LegacyDcsTimeout,
    IncompleteSequenceTimeout,
    HeuristicBudget,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum BarrierBoundary {
    Resize,
    ScreenSwitch,
    HardReset,
    Shutdown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum RecoveryBoundary {
    ParserPanic,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum BoundaryObservation {
    Csi2026Begin,
    Csi2026Extend,
    Csi2026End,
    Csi2026InactiveEnd,
    Csi2026Timeout,
    Csi2026BufferLimit,
    LegacyDcsBegin,
    LegacyDcsEnd,
    LegacyDcsInactiveEnd,
    LegacyDcsTimeout,
    CursorHidden,
    CursorShown,
    Erase,
    IncompleteSequenceTimeout,
    Resize,
    ScreenSwitch,
    HardReset,
    Shutdown,
    ParserPanic,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApplicationDamage {
    pub cells: SourceCellDamage,
    pub geometry_changed: bool,
    pub screen_changed: bool,
    pub viewport_changed: bool,
    pub history: SourceHistoryDamage,
    pub cursor_changed: bool,
    pub modes_changed: bool,
    pub palette: PaletteDamage,
    pub graphics_changed: bool,
}

impl ApplicationDamage {
    pub fn none() -> Self {
        Self {
            cells: SourceCellDamage::None,
            geometry_changed: false,
            screen_changed: false,
            viewport_changed: false,
            history: SourceHistoryDamage::None,
            cursor_changed: false,
            modes_changed: false,
            palette: PaletteDamage::None,
            graphics_changed: false,
        }
    }

    pub fn full() -> Self {
        Self {
            cells: SourceCellDamage::Full,
            geometry_changed: true,
            screen_changed: true,
            viewport_changed: true,
            history: SourceHistoryDamage::Replaced,
            cursor_changed: true,
            modes_changed: true,
            palette: PaletteDamage::Full,
            graphics_changed: true,
        }
    }

    pub fn is_empty(&self) -> bool {
        matches!(self.cells, SourceCellDamage::None)
            && !self.geometry_changed
            && !self.screen_changed
            && !self.viewport_changed
            && matches!(self.history, SourceHistoryDamage::None)
            && !self.cursor_changed
            && !self.modes_changed
            && matches!(self.palette, PaletteDamage::None)
            && !self.graphics_changed
    }
}

impl Default for ApplicationDamage {
    fn default() -> Self {
        Self::none()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SourceCellDamage {
    None,
    Rows(Arc<[u32]>),
    Full,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PaletteDamage {
    None,
    Slots(Arc<[u16]>),
    Full,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SourceHistoryDamage {
    None,
    Appended { first: u32, count: u32 },
    Shifted { dropped: u32, appended: u32 },
    Cleared,
    Reflowed,
    Replaced,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ObservationSupport {
    Supported,
    Unavailable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SourceGraphicsPlane {
    Unavailable,
    SupportedEmpty,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
pub enum EffectDelivery {
    ImmediateAnswerback,
    CommitVisual,
    OrderedHost,
    SecurityMediated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
pub enum SourceClipboard {
    Clipboard,
    Selection,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub enum ApplicationEffect {
    PtyWrite {
        data: Arc<str>,
    },
    TitleChanged {
        title: Option<Arc<str>>,
    },
    Bell,
    ClipboardStore {
        clipboard: SourceClipboard,
        data: Arc<str>,
    },
    CursorStyleChanged,
    PromptStart,
    Notification {
        title: Option<Arc<str>>,
        body: Arc<str>,
    },
    ProgramStatus {
        report: Arc<str>,
    },
    ProgramResume {
        report: Arc<str>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct EffectRecord {
    pub sequence: u64,
    pub delivery: EffectDelivery,
    pub effect: ApplicationEffect,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectAdmissionSummary {
    pub accepted_entries: u64,
    pub coalesced_titles: u64,
    pub coalesced_cursor_styles: u64,
    pub lagged_bells: u64,
    pub rejected_saturated_clipboards: u64,
    pub rejected_saturated_other: u64,
    pub expired_clipboards: u64,
    pub peak_pending_items: u64,
    pub peak_pending_bytes: u64,
}

impl EffectAdmissionSummary {
    pub const fn is_empty(self) -> bool {
        self.accepted_entries == 0
            && self.coalesced_titles == 0
            && self.coalesced_cursor_styles == 0
            && self.lagged_bells == 0
            && self.rejected_saturated_clipboards == 0
            && self.rejected_saturated_other == 0
            && self.expired_clipboards == 0
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EffectJournal {
    pub entries: Arc<[EffectRecord]>,
    pub admission: EffectAdmissionSummary,
}

impl EffectJournal {
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty() && self.admission.is_empty()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommitEnvelope {
    pub commit_id: CommitId,
    pub source_generation: SourceGeneration,
    pub geometry_generation: GeometryGeneration,
    pub screen_generation: ScreenGeneration,
    pub cursor_generation: CursorGeneration,
    pub palette_generation: PaletteGeneration,
    pub boundary: BoundaryEvidence,
    pub snapshot: Arc<ApplicationSnapshot>,
    pub damage: ApplicationDamage,
    pub effects: EffectJournal,
}
