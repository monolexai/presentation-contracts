use std::mem::size_of;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
#[cfg(not(target_arch = "wasm32"))]
use std::time::Instant;
#[cfg(target_arch = "wasm32")]
use web_time::Instant;

use tokio::sync::watch;

use super::{
    CanonicalProjectionSource, CommitId, CursorGeneration, GeometryGeneration, GridPresentation,
    PaletteGeneration, PresentationProjector, ScreenGeneration, SourceCellDamage, SourceGeneration,
    SourceHistoryDamage,
};

#[derive(Debug)]
pub struct ProjectionSourcePublication {
    pub sequence: u64,
    pub epoch: u64,
    pub source: Arc<CanonicalProjectionSource>,
    pub force_full: bool,
    pub published_at: Instant,
}

impl ProjectionSourcePublication {
    pub fn estimated_bytes(&self) -> usize {
        estimate_source_bytes(self.source.as_ref())
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct LatestSourceRetention {
    pub retained_publications: usize,
    pub retained_estimated_bytes: usize,
    pub oldest_age: Duration,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct LatestSourceMetrics {
    pub observed_publications: u64,
    pub contiguous_observations: u64,
    pub coalesced_observations: u64,
    pub rebased_observations: u64,
    pub skipped_publications: u64,
    pub skipped_commits: u64,
    pub skipped_source_generations: u64,
    pub full_rebases: u64,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SourceContinuityEvidence {
    pub bootstrap: bool,
    pub skipped_publications: u64,
    pub skipped_commits: u64,
    pub skipped_source_generations: u64,
    pub epoch_changed: bool,
    pub geometry_changed: bool,
    pub screen_changed: bool,
    pub cursor_changed: bool,
    pub palette_changed: bool,
    pub identity_regressed: bool,
    pub explicit_force_full: bool,
    pub current_damage_requires_full: bool,
}

impl SourceContinuityEvidence {
    pub const fn visual_source_gap(self) -> bool {
        self.skipped_source_generations > 0
    }

    pub const fn barrier_changed(self) -> bool {
        self.epoch_changed || self.geometry_changed || self.screen_changed || self.palette_changed
    }

    pub const fn requires_full(self) -> bool {
        self.bootstrap
            || self.explicit_force_full
            || self.current_damage_requires_full
            || self.identity_regressed
            || self.visual_source_gap()
            || self.barrier_changed()
    }
}

#[derive(Debug)]
pub struct AdmittedProjectionSource {
    pub publication: Arc<ProjectionSourcePublication>,
    pub continuity: SourceContinuityEvidence,
}

impl AdmittedProjectionSource {
    pub const fn requires_full(&self) -> bool {
        self.continuity.requires_full()
    }
}

#[derive(Debug)]
pub enum ProjectionSourcePoll {
    Bootstrap(AdmittedProjectionSource),
    Contiguous(AdmittedProjectionSource),
    Coalesced(AdmittedProjectionSource),
    Rebased(AdmittedProjectionSource),
    Unchanged,
    Closed,
}

impl ProjectionSourcePoll {
    pub fn admitted(&self) -> Option<&AdmittedProjectionSource> {
        match self {
            Self::Bootstrap(value)
            | Self::Contiguous(value)
            | Self::Coalesced(value)
            | Self::Rebased(value) => Some(value),
            Self::Unchanged | Self::Closed => None,
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct ConsumerCursor {
    publication_sequence: u64,
    epoch: u64,
    commit_id: CommitId,
    source_generation: SourceGeneration,
    geometry_generation: GeometryGeneration,
    screen_generation: ScreenGeneration,
    cursor_generation: CursorGeneration,
    palette_generation: PaletteGeneration,
}

impl ConsumerCursor {
    fn from_publication(publication: &ProjectionSourcePublication) -> Self {
        let source = publication.source.as_ref();
        Self {
            publication_sequence: publication.sequence,
            epoch: publication.epoch,
            commit_id: source.commit_id,
            source_generation: source.source_generation,
            geometry_generation: source.geometry_generation,
            screen_generation: source.screen_generation,
            cursor_generation: source.cursor_generation,
            palette_generation: source.palette_generation,
        }
    }
}

#[derive(Debug, Clone)]
pub struct LatestSourcePublisher {
    sender: watch::Sender<Option<Arc<ProjectionSourcePublication>>>,
    next_sequence: Arc<AtomicU64>,
}

impl LatestSourcePublisher {
    pub fn subscribe(&self) -> LatestSourceReceiver {
        LatestSourceReceiver::new(self.sender.subscribe())
    }

    pub fn subscriber(&self) -> LatestSourceSubscriber {
        LatestSourceSubscriber { receiver: self.sender.subscribe() }
    }

    pub fn receiver_count(&self) -> usize {
        self.sender.receiver_count()
    }

    pub fn published(&self) -> u64 {
        self.next_sequence.load(Ordering::Relaxed)
    }

    pub fn publish(
        &self,
        source: Arc<CanonicalProjectionSource>,
        epoch: u64,
        force_full: bool,
    ) -> Arc<ProjectionSourcePublication> {
        let sequence = self
            .next_sequence
            .fetch_add(1, Ordering::Relaxed)
            .saturating_add(1);
        let publication = Arc::new(ProjectionSourcePublication {
            sequence,
            epoch,
            source,
            force_full,
            published_at: Instant::now(),
        });
        self.sender.send_replace(Some(Arc::clone(&publication)));
        publication
    }

    pub fn retention(&self) -> LatestSourceRetention {
        let current = self.sender.borrow().clone();
        match current {
            Some(publication) => LatestSourceRetention {
                retained_publications: 1,
                retained_estimated_bytes: publication.estimated_bytes(),
                oldest_age: publication.published_at.elapsed(),
            },
            None => LatestSourceRetention::default(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct LatestSourceSubscriber {
    receiver: watch::Receiver<Option<Arc<ProjectionSourcePublication>>>,
}

impl LatestSourceSubscriber {
    pub fn subscribe(&self) -> LatestSourceReceiver {
        LatestSourceReceiver::new(self.receiver.clone())
    }
}

#[derive(Debug)]
pub struct LatestSourceReceiver {
    receiver: watch::Receiver<Option<Arc<ProjectionSourcePublication>>>,
    cursor: Option<ConsumerCursor>,
    metrics: LatestSourceMetrics,
}

impl LatestSourceReceiver {
    fn new(receiver: watch::Receiver<Option<Arc<ProjectionSourcePublication>>>) -> Self {
        Self {
            receiver,
            cursor: None,
            metrics: LatestSourceMetrics::default(),
        }
    }

    pub const fn metrics(&self) -> LatestSourceMetrics {
        self.metrics
    }

    pub fn poll_latest(&mut self) -> ProjectionSourcePoll {
        let closed = self.receiver.has_changed().is_err();
        let current = self.receiver.borrow_and_update().clone();
        let Some(publication) = current else {
            return if closed {
                ProjectionSourcePoll::Closed
            } else {
                ProjectionSourcePoll::Unchanged
            };
        };

        if self
            .cursor
            .is_some_and(|cursor| cursor.publication_sequence == publication.sequence)
        {
            return if closed {
                ProjectionSourcePoll::Closed
            } else {
                ProjectionSourcePoll::Unchanged
            };
        }

        let next_cursor = ConsumerCursor::from_publication(publication.as_ref());
        let previous = self.cursor.replace(next_cursor);
        self.metrics.observed_publications = self.metrics.observed_publications.saturating_add(1);

        let Some(previous) = previous else {
            self.metrics.full_rebases = self.metrics.full_rebases.saturating_add(1);
            return ProjectionSourcePoll::Bootstrap(AdmittedProjectionSource {
                continuity: SourceContinuityEvidence {
                    bootstrap: true,
                    explicit_force_full: publication.force_full,
                    ..SourceContinuityEvidence::default()
                },
                publication,
            });
        };

        let evidence = continuity_between(previous, publication.as_ref());
        self.metrics.skipped_publications = self
            .metrics
            .skipped_publications
            .saturating_add(evidence.skipped_publications);
        self.metrics.skipped_commits = self
            .metrics
            .skipped_commits
            .saturating_add(evidence.skipped_commits);
        self.metrics.skipped_source_generations = self
            .metrics
            .skipped_source_generations
            .saturating_add(evidence.skipped_source_generations);

        let admitted = AdmittedProjectionSource {
            publication,
            continuity: evidence,
        };
        if evidence.requires_full() {
            self.metrics.rebased_observations = self.metrics.rebased_observations.saturating_add(1);
            self.metrics.full_rebases = self.metrics.full_rebases.saturating_add(1);
            ProjectionSourcePoll::Rebased(admitted)
        } else if evidence.skipped_publications > 0 || evidence.skipped_commits > 0 {
            self.metrics.coalesced_observations =
                self.metrics.coalesced_observations.saturating_add(1);
            ProjectionSourcePoll::Coalesced(admitted)
        } else {
            self.metrics.contiguous_observations =
                self.metrics.contiguous_observations.saturating_add(1);
            ProjectionSourcePoll::Contiguous(admitted)
        }
    }

    pub async fn changed(&mut self) -> ProjectionSourcePoll {
        let immediate = self.poll_latest();
        if !matches!(immediate, ProjectionSourcePoll::Unchanged) {
            return immediate;
        }
        let _ = self.receiver.changed().await;
        self.poll_latest()
    }
}

pub fn latest_source_channel() -> (LatestSourcePublisher, LatestSourceReceiver) {
    let (sender, receiver) = watch::channel(None);
    let publisher = LatestSourcePublisher {
        sender,
        next_sequence: Arc::new(AtomicU64::new(0)),
    };
    (publisher, LatestSourceReceiver::new(receiver))
}

#[derive(Debug)]
pub struct AdmittedGridPresentation {
    pub admission: AdmittedProjectionSource,
    pub presentation: GridPresentation,
}

#[derive(Debug)]
pub enum LatestPresentationPoll {
    Presented(AdmittedGridPresentation),
    Unchanged,
    Closed,
}

#[derive(Debug)]
pub struct LatestPresentationConsumer {
    receiver: LatestSourceReceiver,
    projector: PresentationProjector,
    latest_publication: Option<Arc<ProjectionSourcePublication>>,
}

impl LatestPresentationConsumer {
    pub fn new(receiver: LatestSourceReceiver, projector: PresentationProjector) -> Self {
        Self {
            receiver,
            projector,
            latest_publication: None,
        }
    }

    pub fn terminal_native(receiver: LatestSourceReceiver) -> Self {
        Self::new(receiver, PresentationProjector::terminal_native())
    }

    pub const fn metrics(&self) -> LatestSourceMetrics {
        self.receiver.metrics()
    }

    pub fn projector(&self) -> &PresentationProjector {
        &self.projector
    }

    pub fn projector_mut(&mut self) -> &mut PresentationProjector {
        &mut self.projector
    }

    pub fn into_parts(self) -> (LatestSourceReceiver, PresentationProjector) {
        (self.receiver, self.projector)
    }

    pub fn poll_latest(&mut self) -> LatestPresentationPoll {
        let source = self.receiver.poll_latest();
        self.project(source)
    }

    pub async fn changed(&mut self) -> LatestPresentationPoll {
        let source = self.receiver.changed().await;
        self.project(source)
    }

    fn project(&mut self, source: ProjectionSourcePoll) -> LatestPresentationPoll {
        let (admission, force_full) = match source {
            ProjectionSourcePoll::Bootstrap(admission)
            | ProjectionSourcePoll::Rebased(admission) => (admission, true),
            ProjectionSourcePoll::Contiguous(admission)
            | ProjectionSourcePoll::Coalesced(admission) => {
                let force_full = admission.requires_full();
                (admission, force_full)
            }
            ProjectionSourcePoll::Unchanged => {
                if !self.projector.needs_projection() {
                    return LatestPresentationPoll::Unchanged;
                }
                let Some(publication) = self.latest_publication.clone() else {
                    return LatestPresentationPoll::Unchanged;
                };
                (
                    AdmittedProjectionSource {
                        publication,
                        continuity: SourceContinuityEvidence::default(),
                    },
                    false,
                )
            }
            ProjectionSourcePoll::Closed => {
                if !self.projector.needs_projection() {
                    return LatestPresentationPoll::Closed;
                }
                let Some(publication) = self.latest_publication.clone() else {
                    return LatestPresentationPoll::Closed;
                };
                (
                    AdmittedProjectionSource {
                        publication,
                        continuity: SourceContinuityEvidence::default(),
                    },
                    false,
                )
            }
        };
        self.latest_publication = Some(Arc::clone(&admission.publication));
        if force_full {
            self.projector.force_full();
        }
        let presentation = self.projector.project(
            admission.publication.source.as_ref(),
            admission.publication.epoch,
        );
        LatestPresentationPoll::Presented(AdmittedGridPresentation {
            admission,
            presentation,
        })
    }
}

fn continuity_between(
    previous: ConsumerCursor,
    current: &ProjectionSourcePublication,
) -> SourceContinuityEvidence {
    let source = current.source.as_ref();
    let identity_regressed = current.sequence <= previous.publication_sequence
        || source.commit_id < previous.commit_id
        || source.source_generation < previous.source_generation
        || source.geometry_generation < previous.geometry_generation
        || source.screen_generation < previous.screen_generation
        || source.cursor_generation < previous.cursor_generation
        || source.palette_generation < previous.palette_generation;

    SourceContinuityEvidence {
        bootstrap: false,
        skipped_publications: skipped_between(previous.publication_sequence, current.sequence),
        skipped_commits: skipped_between(previous.commit_id.get(), source.commit_id.get()),
        skipped_source_generations: skipped_between(
            previous.source_generation.get(),
            source.source_generation.get(),
        ),
        epoch_changed: current.epoch != previous.epoch,
        geometry_changed: source.geometry_generation != previous.geometry_generation,
        screen_changed: source.screen_generation != previous.screen_generation,
        cursor_changed: source.cursor_generation != previous.cursor_generation,
        palette_changed: source.palette_generation != previous.palette_generation,
        identity_regressed,
        explicit_force_full: current.force_full,
        current_damage_requires_full: source.source_generation != previous.source_generation
            && source_damage_requires_full(source),
    }
}

fn skipped_between(previous: u64, current: u64) -> u64 {
    current.saturating_sub(previous).saturating_sub(1)
}

fn estimate_source_bytes(source: &CanonicalProjectionSource) -> usize {
    let snapshot = source.snapshot.as_ref();
    let mut bytes = size_of::<ProjectionSourcePublication>()
        .saturating_add(size_of::<CanonicalProjectionSource>())
        .saturating_add(size_of_val(snapshot))
        .saturating_add(
            snapshot
                .lines
                .len()
                .saturating_mul(size_of::<Arc<super::SourceLine>>()),
        );

    for index in 0..snapshot.lines.len() {
        let line = snapshot.lines.template(index);
        bytes = bytes
            .saturating_add(size_of_val(line))
            .saturating_add(
                line.cells
                    .len()
                    .saturating_mul(size_of::<super::SourceCell>()),
            );
        for cell in line.cells.iter() {
            if let Some(zero_width) = &cell.zero_width {
                bytes = bytes.saturating_add(zero_width.len().saturating_mul(size_of::<char>()));
            }
            if let Some(hyperlink) = &cell.hyperlink {
                bytes = bytes
                    .saturating_add(size_of_val(hyperlink.as_ref()))
                    .saturating_add(hyperlink.id.len())
                    .saturating_add(hyperlink.uri.len());
            }
        }
    }

    match &source.damage.cells {
        SourceCellDamage::Rows(rows) => {
            bytes = bytes.saturating_add(rows.len().saturating_mul(size_of::<u32>()));
        }
        SourceCellDamage::None | SourceCellDamage::Full => {}
    }
    if let super::PaletteDamage::Slots(slots) = &source.damage.palette {
        bytes = bytes.saturating_add(slots.len().saturating_mul(size_of::<u16>()));
    }
    bytes
}

fn source_damage_requires_full(source: &CanonicalProjectionSource) -> bool {
    matches!(source.damage.cells, SourceCellDamage::Full)
        || matches!(
            source.damage.history,
            SourceHistoryDamage::Cleared
                | SourceHistoryDamage::Reflowed
                | SourceHistoryDamage::Replaced
        )
}
