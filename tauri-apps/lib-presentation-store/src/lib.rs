use lib_presentation::{strict_json, Diagnostic, MAX_DOCUMENT_BYTES};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{fs::{self, File, OpenOptions}, io::{Read, Write}, path::{Path, PathBuf}};
mod replace;
pub mod card_design;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Observation {
    pub revision: String,
    pub document: Option<Value>,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ErrorKind { Io, InvalidDocument, UnsupportedPath, Busy, Conflict, SizeLimit, DurabilityUnconfirmed }
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Error {
    pub kind: ErrorKind,
    pub path: PathBuf,
    pub message: String,
    pub diagnostic: Option<Diagnostic>,
    pub committed_revision: Option<String>,
}
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.path.display(), self.message)
    }
}
impl std::error::Error for Error {}

#[derive(Clone, Debug)]
pub struct JsonStore { path: PathBuf, limit: usize }

struct DocumentLock(File);
impl Drop for DocumentLock {
    fn drop(&mut self) {
        let _ = fs2::FileExt::unlock(&self.0);
    }
}

impl JsonStore {
    pub fn new(path: impl Into<PathBuf>) -> Self { Self { path: path.into(), limit: MAX_DOCUMENT_BYTES } }
    pub fn path(&self) -> &Path { &self.path }
    pub fn read(&self) -> Result<Observation, Error> {
        let metadata = match fs::symlink_metadata(&self.path) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Observation {
                revision: lib_presentation::revision(&[0]), document: None,
            }),
            Err(error) => return Err(self.error(ErrorKind::Io, error.to_string())),
        };
        if !metadata.is_file() {
            return Err(self.error(ErrorKind::UnsupportedPath, "configuration must be a regular file; use the real target path for a symbolic link"));
        }
        if metadata.len() > self.limit as u64 { return Err(self.error(ErrorKind::SizeLimit, "configuration exceeds the document byte limit")); }
        let mut bytes = Vec::new();
        File::open(&self.path).and_then(|file| file.take(self.limit as u64 + 1).read_to_end(&mut bytes))
            .map_err(|error| self.error(ErrorKind::Io, error.to_string()))?;
        let value = strict_json::decode(&bytes, self.limit).map_err(|diagnostic| self.invalid(diagnostic))?;
        if !value.is_object() { return Err(self.error(ErrorKind::InvalidDocument, "configuration root must be an object; original retained")); }
        let mut identity = vec![1]; identity.extend_from_slice(&bytes);
        Ok(Observation { revision: lib_presentation::revision(&identity), document: Some(value) })
    }

    pub fn commit(&self, expected: &Observation, proposed: &Value) -> Result<Observation, Error> {
        self.commit_with(expected, proposed, |_, _| Ok(()))
    }

    pub fn commit_atomic(&self, expected: &Observation, proposed: &Value,
        atomic_paths: &[&str]) -> Result<Observation, Error> {
        let paths = atomic_paths.iter().map(|path| {
            if path.is_empty() { return Ok(Vec::new()); }
            if !path.starts_with('/') { return Err(self.error(ErrorKind::InvalidDocument, "atomic path must be a JSON pointer")); }
            path[1..].split('/').map(|part| {
                let mut result = String::new(); let mut chars = part.chars();
                while let Some(ch) = chars.next() {
                    if ch != '~' { result.push(ch); continue; }
                    match chars.next() {
                        Some('0') => result.push('~'), Some('1') => result.push('/'),
                        _ => return Err(self.error(ErrorKind::InvalidDocument, "invalid JSON pointer escape")),
                    }
                }
                Ok(result)
            }).collect::<Result<Vec<_>, Error>>()
        }).collect::<Result<Vec<_>, Error>>()?;
        self.commit_atomic_with(expected, proposed, &paths, |_, _| Ok(()))
    }

    fn commit_with(&self, expected: &Observation, proposed: &Value,
        before_replace: impl FnOnce(&Path, &File) -> Result<(), std::io::Error>) -> Result<Observation, Error> {
        self.commit_atomic_with(expected, proposed, &[], before_replace)
    }

    fn commit_atomic_with(&self, expected: &Observation, proposed: &Value, atomic_paths: &[Vec<String>],
        before_replace: impl FnOnce(&Path, &File) -> Result<(), std::io::Error>) -> Result<Observation, Error> {
        if !proposed.is_object() { return Err(self.error(ErrorKind::InvalidDocument, "proposed configuration root must be an object")); }
        let parent = self.path.parent().filter(|path| !path.as_os_str().is_empty()).unwrap_or_else(|| Path::new("."));
        fs::create_dir_all(parent).map_err(|error| self.error(ErrorKind::Io, error.to_string()))?;
        let mut lock_name = self.path.file_name().ok_or_else(|| self.error(ErrorKind::UnsupportedPath, "configuration needs a file name"))?.to_os_string();
        lock_name.push(".lock");
        let lock_path = parent.join(lock_name);
        if let Ok(metadata) = fs::symlink_metadata(&lock_path) {
            if !metadata.is_file() { return Err(self.error(ErrorKind::UnsupportedPath, "configuration lock is not a regular file")); }
        }
        let lock = OpenOptions::new().read(true).write(true).create(true).truncate(false).open(&lock_path)
            .map_err(|error| self.error(ErrorKind::Io, error.to_string()))?;
        fs2::FileExt::lock_exclusive(&lock).map_err(|error| self.error(ErrorKind::Io, format!("configuration lock unavailable: {error}")))?;
        let lock = DocumentLock(lock);
        let current = self.read()?;
        let empty = Value::Object(Map::new());
        let mut changes = Vec::new();
        differences_atomic(expected.document.as_ref().unwrap_or(&empty), proposed, &mut Vec::new(), &mut changes, atomic_paths);
        let mut document = current.document.clone().unwrap_or_else(|| empty.clone());
        for change in &changes {
            let present = at(&document, &change.path);
            if present == change.after.as_ref() { continue; }
            put(&mut document, &change.path, change.after.clone());
        }
        if current.document.as_ref() == Some(&document) { return Ok(current); }
        let mut bytes = serde_json::to_vec_pretty(&document).map_err(|error| self.error(ErrorKind::InvalidDocument, error.to_string()))?;
        bytes.push(b'\n');
        if bytes.len() > self.limit { return Err(self.error(ErrorKind::SizeLimit, "updated configuration exceeds the document byte limit")); }
        let mut stage = tempfile::NamedTempFile::new_in(parent).map_err(|error| self.error(ErrorKind::Io, error.to_string()))?;
        if let Ok(metadata) = fs::metadata(&self.path) {
            stage.as_file().set_permissions(metadata.permissions()).map_err(|error| self.error(ErrorKind::Io, error.to_string()))?;
        }
        stage.write_all(&bytes).and_then(|_| stage.as_file().sync_all())
            .map_err(|error| self.error(ErrorKind::Io, error.to_string()))?;
        before_replace(stage.path(), &lock.0).map_err(|error| self.error(ErrorKind::Io, error.to_string()))?;
        replace::replace(stage, &self.path).map_err(|error| self.error(ErrorKind::Io, error.to_string()))?;
        let mut identity = vec![1]; identity.extend_from_slice(&bytes);
        let after = Observation { revision: lib_presentation::revision(&identity), document: Some(document) };
        #[cfg(unix)]
        if let Err(error) = File::open(parent).and_then(|directory| directory.sync_all()) {
            let mut issue = self.error(ErrorKind::DurabilityUnconfirmed, format!("configuration was replaced but directory durability is unconfirmed: {error}"));
            issue.committed_revision = Some(after.revision);
            return Err(issue);
        }
        Ok(after)
    }

    fn error(&self, kind: ErrorKind, message: impl Into<String>) -> Error {
        Error { kind, path: self.path.clone(), message: message.into(), diagnostic: None, committed_revision: None }
    }
    fn invalid(&self, diagnostic: Diagnostic) -> Error {
        let mut error = self.error(ErrorKind::InvalidDocument, diagnostic.to_string());
        error.diagnostic = Some(diagnostic); error
    }
}

#[derive(Debug)]
struct Change { path: Vec<String>, after: Option<Value> }
fn differences_atomic(before: &Value, after: &Value, path: &mut Vec<String>, changes: &mut Vec<Change>, atomic_paths: &[Vec<String>]) {
    if before == after { return; }
    if atomic_paths.iter().any(|atomic| atomic == path) {
        changes.push(Change { path: path.clone(), after: Some(after.clone()) });
        return;
    }
    let (Some(before), Some(after)) = (before.as_object(), after.as_object()) else { return };
    let keys: std::collections::BTreeSet<_> = before.keys().chain(after.keys()).collect();
    for key in keys {
        let a = before.get(key); let b = after.get(key);
        if a == b { continue; }
        path.push(key.clone());
        if atomic_paths.iter().any(|atomic| atomic == path) {
            changes.push(Change { path: path.clone(), after: b.cloned() });
            path.pop(); continue;
        }
        match (a, b) {
            (Some(a @ Value::Object(_)), Some(b @ Value::Object(_))) => differences_atomic(a, b, path, changes, atomic_paths),
            (None, Some(b @ Value::Object(map))) if !map.is_empty() => differences_atomic(&Value::Object(Map::new()), b, path, changes, atomic_paths),
            _ => changes.push(Change { path: path.clone(), after: b.cloned() }),
        }
        path.pop();
    }
}
fn at<'a>(value: &'a Value, path: &[String]) -> Option<&'a Value> {
    let mut current = value;
    for key in path { current = current.as_object()?.get(key)?; }
    Some(current)
}
fn put(value: &mut Value, path: &[String], after: Option<Value>) {
    if path.is_empty() { if let Some(after) = after { *value = after; } return; }
    let mut current = value;
    for (index, key) in path.iter().enumerate() {
        if !current.is_object() {
            if after.is_none() { return; }
            *current = Value::Object(Map::new());
        }
        let Some(object) = current.as_object_mut() else { return };
        if index + 1 == path.len() {
            match after { Some(value) => { object.insert(key.clone(), value); } None => { object.remove(key); } }
            return;
        }
        current = object.entry(key).or_insert_with(|| Value::Object(Map::new()));
    }
}

