const KILL_LINE: u8 = 0x15;

#[derive(Debug, Default, Clone)]
pub struct GhostLine {
    line: String,
    resolved: Option<String>,
    rev: u64,
}

impl GhostLine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn line(&self) -> &str {
        &self.line
    }

    pub fn rev(&self) -> u64 {
        self.rev
    }

    pub fn is_empty(&self) -> bool {
        self.line.is_empty()
    }

    pub fn has_ghost(&self) -> bool {
        self.resolved.is_some()
    }

    pub fn ghost_display(&self) -> Option<&str> {
        let r = self.resolved.as_ref()?;
        Some(r.strip_prefix(self.line.as_str()).unwrap_or(r.as_str()))
    }

    pub fn set_resolved(&mut self, resolved: String, at_rev: u64) -> bool {
        if at_rev != self.rev || resolved.is_empty() || resolved == self.line {
            return false;
        }
        self.resolved = Some(resolved);
        true
    }

    pub fn clear_ghost(&mut self) -> bool {
        self.resolved.take().is_some()
    }

    pub fn type_char(&mut self, c: char) {
        self.line.push(c);
        self.resolved = None;
        self.rev += 1;
    }

    pub fn backspace(&mut self) {
        self.line.pop();
        self.resolved = None;
        self.rev += 1;
    }

    pub fn submit(&mut self) {
        self.line.clear();
        self.resolved = None;
        self.rev += 1;
    }

    pub fn reset(&mut self) {
        self.line.clear();
        self.resolved = None;
    }

    pub fn accept(&mut self) -> Option<Vec<u8>> {
        let resolved = self.resolved.take()?;
        let bytes = if let Some(suffix) = resolved.strip_prefix(self.line.as_str()) {
            suffix.as_bytes().to_vec()
        } else {
            let mut b = Vec::with_capacity(resolved.len() + 1);
            b.push(KILL_LINE);
            b.extend_from_slice(resolved.as_bytes());
            b
        };
        self.line = resolved;
        self.rev += 1;
        Some(bytes)
    }
}

