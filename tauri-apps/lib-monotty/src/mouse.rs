use crate::geometry::Rect;
use lib_terminal_io::event::MouseEvent;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct RegionId(pub String);

impl RegionId {
    pub fn new(id: impl Into<String>) -> Self {
        Self(id.into())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Hit {
    pub id: RegionId,
    pub rel_col: u16,
    pub rel_row: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Region {
    id: RegionId,
    rect: Rect,
}

#[derive(Debug, Default, Clone)]
pub struct MouseRouter {
    regions: Vec<Region>,
}

impl MouseRouter {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn clear(&mut self) {
        self.regions.clear();
    }

    pub fn record(&mut self, id: impl Into<String>, rect: Rect) {
        let id = RegionId::new(id);
        if let Some(existing) = self.regions.iter_mut().find(|region| region.id == id) {
            existing.rect = rect;
        } else {
            self.regions.push(Region { id, rect });
        }
    }

    pub fn remove(&mut self, id: &str) {
        self.regions.retain(|region| region.id.0 != id);
    }

    pub fn get(&self, id: &str) -> Option<Rect> {
        self.regions
            .iter()
            .find(|region| region.id.0 == id)
            .map(|region| region.rect)
    }

    pub fn route(&self, col: u16, row: u16) -> Option<Hit> {
        self.regions.iter().find_map(|region| {
            region.rect.contains(col, row).then(|| Hit {
                id: region.id.clone(),
                rel_col: col - region.rect.x,
                rel_row: row - region.rect.y,
            })
        })
    }

    pub fn route_event(&self, event: &MouseEvent) -> Option<Hit> {
        self.route(event.column, event.row)
    }
}

