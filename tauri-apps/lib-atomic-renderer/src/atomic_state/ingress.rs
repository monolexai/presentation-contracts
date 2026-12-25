use std::sync::Arc;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ingress {
    Data(Arc<[u8]>),
    ReadReplay(Arc<[u8]>),
    StateSeed(Arc<super::StateSeed>),
    Resize { cols: u16, rows: u16 },
    Release(HeldInput),
    Scrollback(usize),
    ClearHistory,
    KittyKeyboard(bool),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HeldInput {
    Sync,
    Carry,
    Flow,
}

impl HeldInput {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Sync => "sync",
            Self::Carry => "carry",
            Self::Flow => "flow",
        }
    }

    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "sync" => Some(Self::Sync),
            "carry" => Some(Self::Carry),
            "flow" => Some(Self::Flow),
            _ => None,
        }
    }
}

pub type IngressTap = Box<dyn FnMut(Ingress) + Send>;
