use std::io::{self, Write};

use lib_atomic_renderer::{CommitId, GridPresentationIdentity};

use crate::RenderState;

use super::{
    AnsiCapabilities, AnsiCursorIntent, AnsiDesiredSurface, AnsiOverlayPlane, AnsiPhysicalMirror,
    AnsiPlanner, AnsiReceipt, CapabilitySupport, MirrorInvalidation,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnsiViewportDamage {
    None,
    Cursor,
    Full(&'static str),
}

pub struct AnsiViewportRenderer {
    capabilities: AnsiCapabilities,
    mirror: AnsiPhysicalMirror,
}

impl Default for AnsiViewportRenderer {
    fn default() -> Self {
        Self::new(AnsiCapabilities::compatibility(
            1,
            CapabilitySupport::Unknown,
        ))
    }
}

impl AnsiViewportRenderer {
    pub fn new(capabilities: AnsiCapabilities) -> Self {
        Self {
            capabilities,
            mirror: AnsiPhysicalMirror::default(),
        }
    }

    pub const fn capabilities(&self) -> &AnsiCapabilities {
        &self.capabilities
    }

    pub const fn mirror(&self) -> &AnsiPhysicalMirror {
        &self.mirror
    }

    pub fn invalidate(&mut self, reason: MirrorInvalidation) {
        self.mirror.invalidate(reason);
    }

    #[allow(clippy::too_many_arguments)]
    pub fn render<W: Write>(
        &mut self,
        writer: &mut W,
        state: &mut RenderState,
        identity: Option<GridPresentationIdentity>,
        origin_x: u16,
        origin_y: u16,
        width: u16,
        height: u16,
        cursor: AnsiCursorIntent,
        overlay: AnsiOverlayPlane,
        damage: AnsiViewportDamage,
    ) -> io::Result<AnsiReceipt> {
        match damage {
            AnsiViewportDamage::None => {}
            AnsiViewportDamage::Cursor => self.mirror.damage_cursor(),
            AnsiViewportDamage::Full(reason) => {
                self.mirror.invalidate(MirrorInvalidation::Explicit(reason));
            }
        }

        let mut desired = AnsiDesiredSurface::from_render_state(state, width, height, cursor)
            .with_origin(origin_x, origin_y);
        if let Some(identity) = identity {
            if identity.source_commit_id != CommitId::ZERO {
                desired = desired.with_source_commit(identity.source_commit_id);
            }
            desired = desired.with_policy_generation(identity.policy_generation);
        }

        let transaction = AnsiPlanner::plan(&desired, &self.capabilities, &self.mirror, overlay)?;
        let receipt = transaction.execute(writer, &mut self.mirror);
        if receipt.accepted() {
            state.retire_delivery();
        }
        Ok(receipt)
    }
}

