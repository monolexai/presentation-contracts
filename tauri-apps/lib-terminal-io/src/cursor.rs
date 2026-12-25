pub use crate::output::{Hide, Show, SavePosition, RestorePosition, MoveTo};

#[cfg(unix)]
pub fn position() -> std::io::Result<(u16, u16)> {
    match crate::event::query(crate::Query::Cursor)? {
        crate::event::Packet::Position(x, y) => Ok((x, y)),
        _ => Err(std::io::ErrorKind::InvalidData.into()),
    }
}

#[cfg(windows)]
pub use crate::windows::position;
