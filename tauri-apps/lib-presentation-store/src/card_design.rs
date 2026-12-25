use crate::{DocumentLock, Error, ErrorKind, JsonStore, Observation};
use lib_presentation::{cards::{CardSelectionDocument, PackageRef, Selection, ValidatedPack, MAX_DEFINITION_BYTES}, revision, strict_json, Code, Diagnostic};
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, BTreeSet}, fs::{self, File, OpenOptions}, io::{Read, Write}, path::{Path, PathBuf}, sync::Arc};

pub const MAX_CACHE_BYTES: usize = 8 * 1024 * 1024;
pub const MAX_IMPORTS: usize = 16;
const MAX_RECEIPT_BYTES: usize = 16 * 1024;
const MAX_CACHE_ENTRIES: usize = 256;
const RECEIPT_SCHEMA: &str = "monolex.card-import.v1";
const RETENTION_SCHEMA: &str = "monolex.card-retention.v1";

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ImportProvenance {
    pub archive_digest: Option<String>,
    pub activation: Option<String>,
    pub manager_scope: Option<String>,
}
impl ImportProvenance {
    fn validate(&self) -> Result<(), Diagnostic> {
        for value in [&self.archive_digest, &self.activation, &self.manager_scope].into_iter().flatten() {
            if value.len() > 512 || value.chars().any(char::is_control) {
                return Err(Diagnostic::new(Code::SizeLimit, "/provenance", "provenance values must be bounded text"));
            }
        }
        if let Some(digest) = &self.archive_digest { digest_name(digest)?; }
        Ok(())
    }
}

#[derive(Clone, Debug)]
pub struct AppliedDefinition {
    reference: PackageRef,
    bytes: Arc<[u8]>,
    pack: Arc<ValidatedPack>,
    provenance: ImportProvenance,
}
impl AppliedDefinition {
    pub fn reference(&self) -> &PackageRef { &self.reference }
    pub fn bytes(&self) -> &[u8] { &self.bytes }
    pub fn pack(&self) -> &ValidatedPack { &self.pack }
    pub fn provenance(&self) -> &ImportProvenance { &self.provenance }
}

#[derive(Clone, Debug)]
pub struct Preview {
    selection: Selection,
    definition: Option<Arc<AppliedDefinition>>,
}
impl Preview {
    pub fn builtin() -> Self { Self { selection: Selection::BuiltinClassic, definition: None } }
    pub fn verified(reference: PackageRef, bytes: &[u8], provenance: ImportProvenance) -> Result<Self, Diagnostic> {
        let definition = validate_definition(reference, bytes, provenance)?;
        Ok(Self { selection: Selection::Imported { reference: definition.reference.clone() }, definition: Some(Arc::new(definition)) })
    }
    pub fn selection(&self) -> &Selection { &self.selection }
    pub fn definition(&self) -> Option<&Arc<AppliedDefinition>> { self.definition.as_ref() }
}

#[derive(Clone, Debug)]
pub struct SelectionCapture {
    pub requested: Option<Selection>,
    pub diagnostic: Option<Error>,
}

#[derive(Clone, Debug)]
pub enum EffectiveDesign { BuiltinClassic, Imported(Arc<AppliedDefinition>) }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SupplyAvailability { Builtin, Installed, Removed, Unknown }
#[derive(Clone, Debug)]
pub struct LoadedDesign {
    pub capture: SelectionCapture,
    pub effective: EffectiveDesign,
    pub supply: SupplyAvailability,
    pub diagnostic: Option<Error>,
}
impl LoadedDesign {
    pub fn status(&self) -> &'static str {
        if self.diagnostic.is_some() && matches!(self.effective, EffectiveDesign::BuiltinClassic) {
            return "built-in fallback; requested design unavailable";
        }
        match (&self.effective, self.supply) {
            (EffectiveDesign::BuiltinClassic, SupplyAvailability::Builtin) => "built in",
            (EffectiveDesign::BuiltinClassic, _) => "built-in fallback; requested design unavailable",
            (EffectiveDesign::Imported(_), SupplyAvailability::Installed) => "applied; package installed",
            (EffectiveDesign::Imported(_), SupplyAvailability::Removed) => "applied from saved definition; package removed",
            (EffectiveDesign::Imported(_), _) => "applied from saved definition; package availability unknown",
        }
    }
}

#[derive(Clone, Debug)]
pub struct CardDesignStore {
    profile: PathBuf,
    store: JsonStore,
    cache: PathBuf,
    #[cfg(unix)]
    profile_identity: u32,
}

#[derive(Clone, Debug)]
pub struct SaveResult {
    pub capture: SelectionCapture,
    pub cache_warning: Option<Error>,
}

impl CardDesignStore {
    pub fn new(profile: impl AsRef<Path>) -> Result<Self, Error> {
        let source = profile.as_ref();
        let metadata = fs::symlink_metadata(source).map_err(|error| issue(source, ErrorKind::Io, error.to_string()))?;
        if !metadata.is_dir() { return Err(issue(source, ErrorKind::UnsupportedPath, "viewer profile must be a physical directory")); }
        let profile = fs::canonicalize(source).map_err(|error| issue(source, ErrorKind::Io, error.to_string()))?;
        #[cfg(unix)]
        let profile_identity = {
            use std::os::unix::fs::MetadataExt;
            metadata.uid()
        };
        Ok(Self { store: JsonStore::new(profile.join("card-design.json")), cache: profile.join("card-design-cache"), profile,
            #[cfg(unix)] profile_identity })
    }
    pub fn selection_path(&self) -> &Path { self.store.path() }
    pub fn cache_path(&self) -> &Path { &self.cache }

    pub fn capture(&self) -> SelectionCapture {
        let read = self.check_profile().and_then(|_| self.store.read()).and_then(|observation| {
            let document = selection_document(&observation).map_err(|diagnostic| self.store.invalid(diagnostic))?;
            Ok(document.selection)
        });
        match read {
            Ok(requested) => SelectionCapture { requested: Some(requested), diagnostic: None },
            Err(error) => SelectionCapture { requested: None, diagnostic: Some(error) },
        }
    }

    pub fn preview_verified_import(&self, reference: PackageRef, bytes: &[u8], provenance: ImportProvenance) -> Result<Preview, Error> {
        Preview::verified(reference, bytes, provenance).map_err(|diagnostic| self.store.invalid(diagnostic))
    }

    pub fn preview_cached(&self, reference: &PackageRef) -> Result<Preview, Error> {
        let _guard = self.inventory_guard()?;
        let definition = Arc::new(self.read_definition(reference)?);
        Ok(Preview { selection: Selection::Imported { reference: reference.clone() }, definition: Some(definition) })
    }

    pub fn cached(&self) -> Result<Vec<Preview>, Error> {
        self.require_cache_capability()?;
        self.check_profile()?;
        match fs::symlink_metadata(&self.cache) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(error) => return Err(issue(&self.cache, ErrorKind::Io, error.to_string())),
            Ok(_) => {},
        }
        let _guard = self.inventory_guard()?;
        let mut previews = Vec::new();
        for path in self.entries("receipts")? {
            if previews.len() >= MAX_IMPORTS { return Err(issue(&self.cache, ErrorKind::SizeLimit, "saved-definition inventory exceeds import budget")); }
            let receipt: Receipt = self.read_json(&path)?;
            if self.receipt_path(&receipt.body.reference)? != path { return Err(issue(&path, ErrorKind::InvalidDocument, "receipt filename is not bound to its reference")); }
            let definition = Arc::new(self.read_definition(&receipt.body.reference)?);
            previews.push(Preview { selection: Selection::Imported { reference: receipt.body.reference }, definition: Some(definition) });
        }
        previews.sort_by_key(|preview| imported(preview.selection()).map(PackageRef::exact_ref_key));
        Ok(previews)
    }

    pub fn load(&self, installed: impl FnOnce(&PackageRef) -> Option<bool>) -> LoadedDesign {
        let capture = self.capture();
        let mut loaded = LoadedDesign { diagnostic: capture.diagnostic.clone(), capture, effective: EffectiveDesign::BuiltinClassic, supply: SupplyAvailability::Builtin };
        let Some(Selection::Imported { reference }) = loaded.capture.requested.as_ref() else { return loaded; };
        loaded.supply = match installed(reference) { Some(true) => SupplyAvailability::Installed, Some(false) => SupplyAvailability::Removed, None => SupplyAvailability::Unknown };
        match self.read_definition(reference) {
            Ok(definition) => loaded.effective = EffectiveDesign::Imported(Arc::new(definition)),
            Err(error) => loaded.diagnostic = Some(error),
        }
        loaded
    }

    pub fn save(&self, preview: &Preview) -> Result<SaveResult, Error> {
        self.save_with(preview, || Ok(()))
    }

    fn save_with(&self, preview: &Preview, before_commit: impl FnOnce() -> Result<(), Error>) -> Result<SaveResult, Error> {
        self.save_with_hooks(preview, before_commit, || {})
    }

    fn save_with_hooks(&self, preview: &Preview, before_commit: impl FnOnce() -> Result<(), Error>, after_commit: impl FnOnce()) -> Result<SaveResult, Error> {
        self.check_profile()?;
        if cfg!(not(unix)) {
            if preview.definition.is_some() { self.require_cache_capability()?; }
            let current = self.store.read()?;
            before_commit()?;
            self.commit_preview(&current, preview)?;
            after_commit();
            return Ok(SaveResult { capture: SelectionCapture { requested: Some(preview.selection.clone()), diagnostic: None }, cache_warning: None });
        }
        if imported(&preview.selection).is_none() {
            let current = self.store.read()?;
            before_commit()?;
            self.check_profile()?;
            self.commit_preview(&current, preview)?;
            after_commit();
            let cache_warning = self.read_retention().err().map(import_refusal);
            return Ok(SaveResult { capture: SelectionCapture { requested: Some(preview.selection.clone()), diagnostic: None }, cache_warning });
        }
        let _guard = self.cache_guard().map_err(import_refusal)?;
        let current = self.store.read()?;
        let current_document = selection_document(&current).map_err(|diagnostic| self.store.invalid(diagnostic))?;
        let retention = self.read_retention().map_err(import_refusal)?;
        let current_ref = imported(&current_document.selection).cloned();
        let previous = previous_reference(&retention, current_ref.as_ref());
        self.write_json(&self.cache.join("retention.json"), &Retention { schema: RETENTION_SCHEMA.into(), selected: current_ref.clone(), previous: previous.clone() })?;
        let protected: BTreeSet<PackageRef> = current_ref.iter().chain(previous.iter()).chain(imported(&preview.selection)).cloned().collect();
        if let Some(definition) = &preview.definition {
            validate_definition(definition.reference.clone(), &definition.bytes, definition.provenance.clone()).map_err(|diagnostic| self.store.invalid(diagnostic))?;
            self.import_definition(definition, &protected)?;
        }
        before_commit()?;
        self.check_profile()?;
        self.commit_preview(&current, preview)?;
        after_commit();
        let new_ref = imported(&preview.selection).cloned();
        let previous = if new_ref == current_ref { previous } else { current_ref };
        let retention = Retention { schema: RETENTION_SCHEMA.into(), selected: new_ref, previous };
        let cache_warning = self.write_json(&self.cache.join("retention.json"), &retention).err();
        Ok(SaveResult { capture: SelectionCapture { requested: Some(preview.selection.clone()), diagnostic: None }, cache_warning })
    }

    fn commit_preview(&self, expected: &Observation, preview: &Preview) -> Result<Observation, Error> {
        let proposed = serde_json::to_value(CardSelectionDocument { selection: preview.selection.clone(), ..CardSelectionDocument::default() })
            .map_err(|error| self.store.error(ErrorKind::InvalidDocument, error.to_string()))?;
        self.store.commit_atomic(expected, &proposed, &["/selection"])
    }

    pub fn collect(&self) -> Result<(), Error> {
        self.check_profile()?;
        let _guard = self.cache_guard()?;
        let current = self.store.read()?;
        let document = selection_document(&current).map_err(|diagnostic| self.store.invalid(diagnostic))?;
        let retention = self.read_retention()?;
        let selected = imported(&document.selection);
        let previous = previous_reference(&retention, selected);
        let protected = selected.into_iter().chain(previous.as_ref()).cloned().collect();
        self.make_room(&protected, None)
    }

    fn check_profile(&self) -> Result<(), Error> {
        let metadata = fs::symlink_metadata(&self.profile).map_err(|error| issue(&self.profile, ErrorKind::Io, error.to_string()))?;
        if !metadata.is_dir() { return Err(issue(&self.profile, ErrorKind::UnsupportedPath, "viewer profile target was replaced")); }
        Ok(())
    }

    fn check_directory(&self, path: &Path, create: bool) -> Result<(), Error> {
        match fs::symlink_metadata(path) {
            Err(error) if create && error.kind() == std::io::ErrorKind::NotFound => {
                let mut builder = fs::DirBuilder::new();
                #[cfg(unix)] { use std::os::unix::fs::DirBuilderExt; builder.mode(0o700); }
                match builder.create(path) { Ok(()) => {}, Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}, Err(error) => return Err(issue(path, ErrorKind::Io, error.to_string())) }
                self.check_directory(path, false)
            }
            Err(error) => Err(issue(path, ErrorKind::Io, error.to_string())),
            Ok(metadata) => {
                if !metadata.is_dir() { return Err(issue(path, ErrorKind::UnsupportedPath, "cache directory must be physical; symbolic links are refused")); }
                #[cfg(unix)] {
                    use std::os::unix::fs::{MetadataExt, PermissionsExt};
                    if metadata.uid() != self.profile_identity || metadata.permissions().mode() & 0o077 != 0 {
                        return Err(issue(path, ErrorKind::UnsupportedPath, "cache directory must be profile-owned and private"));
                    }
                }
                Ok(())
            }
        }
    }

    fn inventory_guard(&self) -> Result<DocumentLock, Error> {
        self.require_cache_capability()?;
        self.check_profile()?;
        self.check_directory(&self.cache, false)?;
        let path = self.cache.join("mutation.lock");
        let mut options = OpenOptions::new(); options.read(true); private_options(&mut options);
        let file = options.open(&path).map_err(|error| issue(&path, ErrorKind::Io, error.to_string()))?;
        self.check_private_file(&path, &file)?;
        if file.metadata().map_err(|error| issue(&path, ErrorKind::Io, error.to_string()))?.len() != 0 {
            return Err(issue(&path, ErrorKind::SizeLimit, "cache mutation lock must be empty; unexpected contents retained"));
        }
        fs2::FileExt::lock_shared(&file).map_err(|error| issue(&path, ErrorKind::Io, format!("cache inventory guard unavailable: {error}")))?;
        let guard = DocumentLock(file);
        self.check_directory(&self.cache.join("blobs"), false)?;
        self.check_directory(&self.cache.join("receipts"), false)?;
        self.check_directory(&self.cache.join("staging"), false)?;
        self.check_cache_root()?;
        Ok(guard)
    }

    fn cache_guard(&self) -> Result<DocumentLock, Error> {
        self.require_cache_capability()?;
        self.check_directory(&self.cache, true)?;
        let path = self.cache.join("mutation.lock");
        let mut options = OpenOptions::new(); options.read(true).write(true).create(true).truncate(false);
        private_options(&mut options);
        let file = options.open(&path).map_err(|error| issue(&path, ErrorKind::Io, error.to_string()))?;
        self.check_private_file(&path, &file)?;
        if file.metadata().map_err(|error| issue(&path, ErrorKind::Io, error.to_string()))?.len() != 0 {
            return Err(issue(&path, ErrorKind::SizeLimit, "cache mutation lock must be empty; unexpected contents retained"));
        }
        fs2::FileExt::lock_exclusive(&file).map_err(|error| issue(&path, ErrorKind::Io, format!("cache mutation guard unavailable: {error}")))?;
        let guard = DocumentLock(file);
        self.check_directory(&self.cache.join("blobs"), true)?;
        self.check_directory(&self.cache.join("receipts"), true)?;
        self.check_directory(&self.cache.join("staging"), true)?;
        self.check_cache_root()?;
        self.cleanup_stages()?;
        sync_directory(&self.cache).map_err(|error| issue(&self.cache, ErrorKind::Io, error.to_string()))?;
        sync_directory(&self.profile).map_err(|error| issue(&self.profile, ErrorKind::Io, error.to_string()))?;
        Ok(guard)
    }

    fn check_private_file(&self, path: &Path, file: &File) -> Result<(), Error> {
        let metadata = file.metadata().map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        if !metadata.is_file() { return Err(issue(path, ErrorKind::UnsupportedPath, "cache entry must be a regular file")); }
        #[cfg(unix)] {
            use std::os::unix::fs::{MetadataExt, PermissionsExt};
            if metadata.uid() != self.profile_identity || metadata.permissions().mode() & 0o077 != 0 || metadata.nlink() != 1 {
                return Err(issue(path, ErrorKind::UnsupportedPath, "cache entry must be private, profile-owned, and unlinked elsewhere"));
            }
        }
        Ok(())
    }

    fn read_bytes(&self, path: &Path, limit: usize) -> Result<Vec<u8>, Error> {
        self.require_cache_capability()?;
        self.check_profile()?;
        self.check_directory(&self.cache, false)?;
        if let Some(parent) = path.parent().filter(|parent| *parent != self.cache) { self.check_directory(parent, false)?; }
        let metadata = fs::symlink_metadata(path).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        if !metadata.is_file() { return Err(issue(path, ErrorKind::UnsupportedPath, "cache symbolic links and special files are refused")); }
        let mut options = OpenOptions::new(); options.read(true); private_options(&mut options);
        let file = options.open(path).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        self.check_private_file(path, &file)?;
        let mut bytes = Vec::new(); file.take(limit as u64 + 1).read_to_end(&mut bytes).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        if bytes.len() > limit { return Err(issue(path, ErrorKind::SizeLimit, "cache entry exceeds its byte budget")); }
        Ok(bytes)
    }

    fn read_json<T: serde::de::DeserializeOwned>(&self, path: &Path) -> Result<T, Error> {
        let bytes = self.read_bytes(path, MAX_RECEIPT_BYTES)?;
        let value = strict_json::decode(&bytes, MAX_RECEIPT_BYTES).map_err(|diagnostic| issue_diagnostic(path, diagnostic))?;
        fn contains_array(value: &serde_json::Value) -> bool {
            match value { serde_json::Value::Array(_) => true, serde_json::Value::Object(object) => object.values().any(contains_array), _ => false }
        }
        if !value.is_object() || contains_array(&value) { return Err(issue(path, ErrorKind::InvalidDocument, "cache metadata records must be objects; positional arrays are refused")); }
        serde_json::from_value(value).map_err(|error| issue(path, ErrorKind::InvalidDocument, error.to_string()))
    }

    fn read_retention(&self) -> Result<Retention, Error> {
        let path = self.cache.join("retention.json");
        if !path.try_exists().map_err(|error| issue(&path, ErrorKind::Io, error.to_string()))? { return Ok(Retention::default()); }
        let retention: Retention = self.read_json(&path)?;
        if retention.schema != RETENTION_SCHEMA { return Err(issue(&path, ErrorKind::InvalidDocument, "unsupported cache retention schema; original retained")); }
        for reference in retention.selected.iter().chain(retention.previous.iter()) { reference.validate().map_err(|diagnostic| issue_diagnostic(&path, diagnostic))?; }
        Ok(retention)
    }

    fn receipt_path(&self, reference: &PackageRef) -> Result<PathBuf, Error> {
        let key = reference.exact_ref_key();
        Ok(self.cache.join("receipts").join(format!("{}.json", digest_name(&key).map_err(|diagnostic| self.store.invalid(diagnostic))?)))
    }
    fn blob_path(&self, digest: &str) -> Result<PathBuf, Error> {
        Ok(self.cache.join("blobs").join(format!("{}.json", digest_name(digest).map_err(|diagnostic| self.store.invalid(diagnostic))?)))
    }

    fn read_receipt(&self, reference: &PackageRef) -> Result<Receipt, Error> {
        reference.validate().map_err(|diagnostic| self.store.invalid(diagnostic))?;
        let path = self.receipt_path(reference)?;
        let receipt: Receipt = self.read_json(&path)?;
        receipt.validate(reference).map_err(|diagnostic| issue_diagnostic(&path, diagnostic))?;
        Ok(receipt)
    }

    fn read_definition(&self, reference: &PackageRef) -> Result<AppliedDefinition, Error> {
        let receipt = self.read_receipt(reference)?;
        let path = self.blob_path(&reference.definition_digest)?;
        let bytes = self.read_bytes(&path, MAX_DEFINITION_BYTES)?;
        if bytes.len() != receipt.body.definition_length { return Err(issue(&path, ErrorKind::InvalidDocument, "applied definition length differs from its exact import receipt")); }
        validate_definition(reference.clone(), &bytes, receipt.body.provenance).map_err(|diagnostic| issue_diagnostic(&path, diagnostic))
    }

    fn import_definition(&self, definition: &AppliedDefinition, protected: &BTreeSet<PackageRef>) -> Result<(), Error> {
        let body = ReceiptBody { schema: RECEIPT_SCHEMA.into(), reference: definition.reference.clone(), definition_length: definition.bytes.len(), provenance: definition.provenance.clone() };
        let digest = revision(&serde_json::to_vec(&body).map_err(|error| self.store.error(ErrorKind::InvalidDocument, error.to_string()))?);
        let receipt = Receipt { body, digest };
        let receipt_bytes = serde_json::to_vec(&receipt).map_err(|error| self.store.error(ErrorKind::InvalidDocument, error.to_string()))?;
        let receipt_path = self.receipt_path(&definition.reference)?;
        let blob_path = self.blob_path(&definition.reference.definition_digest)?;
        if receipt_path.try_exists().map_err(|error| issue(&receipt_path, ErrorKind::Io, error.to_string()))? {
            self.read_definition(&definition.reference)?;
            return Ok(());
        }
        let addition = PendingImport { receipt: &receipt_path, blob: &blob_path, receipt_bytes: receipt_bytes.len(), blob_bytes: definition.bytes.len() };
        self.make_room(protected, Some(&addition))?;
        if blob_path.try_exists().map_err(|error| issue(&blob_path, ErrorKind::Io, error.to_string()))? {
            let bytes = self.read_bytes(&blob_path, MAX_DEFINITION_BYTES)?;
            if revision(&bytes) != definition.reference.definition_digest { return Err(issue(&blob_path, ErrorKind::InvalidDocument, "existing definition blob is corrupt; original retained")); }
        } else { self.publish(&blob_path, &definition.bytes)?; }
        self.publish(&receipt_path, &receipt_bytes)?;
        self.read_definition(&definition.reference)?;
        Ok(())
    }

    fn publish(&self, path: &Path, bytes: &[u8]) -> Result<(), Error> {
        let parent = path.parent().ok_or_else(|| issue(path, ErrorKind::UnsupportedPath, "cache target has no parent"))?;
        self.check_directory(parent, false)?;
        if let Ok(metadata) = fs::symlink_metadata(path) {
            if !metadata.is_file() { return Err(issue(path, ErrorKind::UnsupportedPath, "cache target must be a regular file")); }
        }
        let staging = self.cache.join("staging"); self.check_directory(&staging, false)?;
        let mut stage = tempfile::Builder::new().prefix("card-stage-").tempfile_in(&staging).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        #[cfg(unix)] { use std::os::unix::fs::PermissionsExt; stage.as_file().set_permissions(fs::Permissions::from_mode(0o600)).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?; }
        stage.write_all(bytes).and_then(|_| stage.as_file().sync_all()).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        let staged = self.read_bytes(stage.path(), bytes.len())?;
        if staged.len() != bytes.len() || revision(&staged) != revision(bytes) { return Err(issue(path, ErrorKind::InvalidDocument, "staged cache bytes failed verification")); }
        crate::replace::replace(stage, path).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        sync_directory(parent).and_then(|_| sync_directory(&staging)).map_err(|error| issue(path, ErrorKind::Io, format!("cache publication durability is unconfirmed: {error}")))
    }
    fn write_json(&self, path: &Path, value: &impl Serialize) -> Result<(), Error> {
        let bytes = serde_json::to_vec(value).map_err(|error| issue(path, ErrorKind::InvalidDocument, error.to_string()))?;
        if bytes.len() > MAX_RECEIPT_BYTES { return Err(issue(path, ErrorKind::SizeLimit, "cache metadata exceeds budget")); }
        self.publish(path, &bytes)
    }

    fn make_room(&self, protected: &BTreeSet<PackageRef>, pending: Option<&PendingImport<'_>>) -> Result<(), Error> {
        let receipts = self.entries("receipts")?;
        let mut imports = BTreeMap::<String, (PathBuf, Receipt, std::time::SystemTime)>::new();
        for path in receipts {
            let receipt: Receipt = self.read_json(&path)?;
            receipt.validate(&receipt.body.reference).map_err(|diagnostic| issue_diagnostic(&path, diagnostic))?;
            if self.receipt_path(&receipt.body.reference)? != path { return Err(issue(&path, ErrorKind::InvalidDocument, "receipt name is not bound to its exact reference")); }
            let modified = fs::symlink_metadata(&path).and_then(|metadata| metadata.modified()).unwrap_or(std::time::UNIX_EPOCH);
            imports.insert(receipt.body.reference.exact_ref_key(), (path, receipt, modified));
        }
        let protected_keys: BTreeSet<_> = protected.iter().map(PackageRef::exact_ref_key).collect();
        let protected_blobs: BTreeSet<_> = protected.iter().map(|reference| self.blob_path(&reference.definition_digest)).collect::<Result<_, _>>()?;
        let mut eviction: Vec<_> = imports.iter().filter(|(key, _)| !protected_keys.contains(*key)).map(|(key, (_, _, modified))| (*modified, key.clone())).collect();
        eviction.sort();
        loop {
            let blobs = self.entries("blobs")?;
            let live: BTreeSet<_> = imports.values().map(|(_, receipt, _)| self.blob_path(&receipt.body.reference.definition_digest)).collect::<Result<_, _>>()?;
            for path in &blobs {
                if !live.contains(path) && !protected_blobs.contains(path) && !pending.is_some_and(|pending| pending.blob == path) {
                    self.remove_entry(path)?;
                }
            }
            let mut total = MAX_RECEIPT_BYTES as u64;
            for path in self.entries("blobs")?.into_iter().chain(imports.values().map(|(path, _, _)| path.clone())) {
                total = total.checked_add(fs::symlink_metadata(&path).map_err(|error| issue(&path, ErrorKind::Io, error.to_string()))?.len()).ok_or_else(|| issue(&self.cache, ErrorKind::SizeLimit, "cache byte accounting overflow"))?;
            }
            let mut count = imports.len();
            if let Some(pending) = pending {
                if !pending.receipt.exists() { total += pending.receipt_bytes as u64; count += 1; }
                if !pending.blob.exists() { total += pending.blob_bytes as u64; }
            }
            if total <= MAX_CACHE_BYTES as u64 && count <= MAX_IMPORTS { return Ok(()); }
            let Some((_, key)) = eviction.first().cloned() else { return Err(issue(&self.cache, ErrorKind::SizeLimit, "cache is full; selected and previous definitions are protected")); };
            eviction.remove(0);
            let (path, _, _) = imports.remove(&key).expect("eviction contains an existing import");
            self.remove_entry(&path)?;
        }
    }

    fn entries(&self, name: &str) -> Result<Vec<PathBuf>, Error> {
        let directory = self.cache.join(name); self.check_directory(&directory, false)?;
        let mut result = Vec::new();
        for entry in fs::read_dir(&directory).map_err(|error| issue(&directory, ErrorKind::Io, error.to_string()))? {
            let entry = entry.map_err(|error| issue(&directory, ErrorKind::Io, error.to_string()))?;
            if result.len() >= MAX_CACHE_ENTRIES { return Err(issue(&directory, ErrorKind::SizeLimit, "cache inventory exceeds bounded entry budget")); }
            let path = entry.path();
            let valid_name = entry.file_name().to_str().and_then(|name| name.strip_suffix(".json")).is_some_and(|stem| stem.len() == 64 && stem.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)));
            if !valid_name || !entry.file_type().map_err(|error| issue(&path, ErrorKind::Io, error.to_string()))?.is_file() {
                return Err(issue(&path, ErrorKind::UnsupportedPath, "unexpected cache entry; refusing cleanup"));
            }
            result.push(path);
        }
        Ok(result)
    }
    fn cleanup_stages(&self) -> Result<(), Error> {
        let directory = self.cache.join("staging");
        for (index, entry) in fs::read_dir(&directory).map_err(|error| issue(&directory, ErrorKind::Io, error.to_string()))?.enumerate() {
            if index >= MAX_CACHE_ENTRIES { return Err(issue(&directory, ErrorKind::SizeLimit, "cache stage inventory exceeds budget")); }
            let entry = entry.map_err(|error| issue(&directory, ErrorKind::Io, error.to_string()))?;
            let path = entry.path();
            if !entry.file_name().to_str().is_some_and(|name| name.starts_with("card-stage-")) || !entry.file_type().map_err(|error| issue(&path, ErrorKind::Io, error.to_string()))?.is_file() {
                return Err(issue(&path, ErrorKind::UnsupportedPath, "unexpected cache stage; refusing cleanup"));
            }
            self.remove_entry(&path)?;
        }
        Ok(())
    }
    fn check_cache_root(&self) -> Result<(), Error> {
        for (index, entry) in fs::read_dir(&self.cache).map_err(|error| issue(&self.cache, ErrorKind::Io, error.to_string()))?.enumerate() {
            if index >= 6 { return Err(issue(&self.cache, ErrorKind::SizeLimit, "unexpected cache root inventory")); }
            let entry = entry.map_err(|error| issue(&self.cache, ErrorKind::Io, error.to_string()))?;
            let name = entry.file_name(); let name = name.to_str().unwrap_or("");
            if !matches!(name, "mutation.lock" | "retention.json" | "blobs" | "receipts" | "staging") {
                return Err(issue(&entry.path(), ErrorKind::UnsupportedPath, "unexpected profile cache entry; original retained"));
            }
            if name == "retention.json" { self.read_bytes(&entry.path(), MAX_RECEIPT_BYTES)?; }
        }
        Ok(())
    }
    fn require_cache_capability(&self) -> Result<(), Error> {
        if cfg!(not(unix)) { return Err(issue(&self.cache, ErrorKind::UnsupportedPath, "private applied-definition cache is unavailable on this platform; native ownership and profile identity support is required")); }
        Ok(())
    }
    fn remove_entry(&self, path: &Path) -> Result<(), Error> {
        let mut options = OpenOptions::new(); options.read(true); private_options(&mut options);
        let file = options.open(path).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        self.check_private_file(path, &file)?;
        fs::remove_file(path).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))?;
        sync_directory(path.parent().expect("cache entry parent")).map_err(|error| issue(path, ErrorKind::Io, error.to_string()))
    }
}

struct PendingImport<'a> { receipt: &'a Path, blob: &'a Path, receipt_bytes: usize, blob_bytes: usize }
#[derive(Clone, Debug, Serialize, Deserialize)]
struct ReceiptBody { schema: String, reference: PackageRef, definition_length: usize, provenance: ImportProvenance }
#[derive(Clone, Debug, Serialize, Deserialize)]
struct Receipt { body: ReceiptBody, digest: String }
impl Receipt {
    fn validate(&self, reference: &PackageRef) -> Result<(), Diagnostic> {
        self.body.reference.validate()?; self.body.provenance.validate()?;
        let bytes = serde_json::to_vec(&self.body).map_err(|error| Diagnostic::new(Code::InvalidValue, "", error.to_string()))?;
        if self.body.schema != RECEIPT_SCHEMA || &self.body.reference != reference || self.body.definition_length == 0 || self.body.definition_length > MAX_DEFINITION_BYTES || revision(&bytes) != self.digest {
            return Err(Diagnostic::new(Code::InvalidValue, "", "import receipt hash, schema, budget or exact-reference binding is invalid"));
        }
        Ok(())
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
struct Retention { schema: String, selected: Option<PackageRef>, previous: Option<PackageRef> }
impl Default for Retention {
    fn default() -> Self { Self { schema: RETENTION_SCHEMA.into(), selected: None, previous: None } }
}
fn previous_reference(retention: &Retention, current: Option<&PackageRef>) -> Option<PackageRef> {
    if retention.selected.as_ref() != current { retention.selected.clone() } else { retention.previous.clone() }
}
fn imported(selection: &Selection) -> Option<&PackageRef> {
    match selection { Selection::Imported { reference } => Some(reference), Selection::BuiltinClassic => None }
}
fn validate_definition(reference: PackageRef, bytes: &[u8], provenance: ImportProvenance) -> Result<AppliedDefinition, Diagnostic> {
    reference.validate()?; provenance.validate()?;
    if bytes.len() > MAX_DEFINITION_BYTES || revision(bytes) != reference.definition_digest {
        return Err(Diagnostic::new(Code::InvalidValue, "/definitionDigest", "definition byte digest or budget differs from the verified package reference"));
    }
    let pack = ValidatedPack::decode(bytes)?;
    if pack.version() != reference.version || pack.renderer_abi() != reference.renderer_abi {
        return Err(Diagnostic::new(Code::InvalidValue, "/version", "definition version and renderer ABI must match the exact verified package reference"));
    }
    Ok(AppliedDefinition { reference, bytes: Arc::from(bytes), pack: Arc::new(pack), provenance })
}
fn selection_document(observation: &Observation) -> Result<CardSelectionDocument, Diagnostic> {
    let Some(value) = &observation.document else { return Ok(CardSelectionDocument::default()); };
    CardSelectionDocument::decode(&serde_json::to_vec(value).map_err(|error| Diagnostic::new(Code::InvalidValue, "", error.to_string()))?)
}
fn digest_name(digest: &str) -> Result<&str, Diagnostic> {
    let name = digest.strip_prefix("sha256:").unwrap_or("");
    if name.len() != 64 || !name.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)) {
        return Err(Diagnostic::new(Code::InvalidValue, "", "expected a canonical lowercase SHA-256 digest"));
    }
    Ok(name)
}
fn import_refusal(mut error: Error) -> Error {
    let path = error.path.display().to_string();
    let advice = match (&error.kind, error.message.as_str()) {
        (ErrorKind::InvalidDocument, message) if message.starts_with("unsupported cache retention schema") =>
            format!("{path} was written by a newer version of this app; imports wait for that version"),
        (ErrorKind::UnsupportedPath, message) if message.starts_with("cache entry must be private") =>
            format!("make it private to this user: chmod 600 {path}"),
        (ErrorKind::UnsupportedPath, message) if message.starts_with("cache directory must be profile-owned") =>
            format!("make it private to this user: chmod 700 {path}"),
        (ErrorKind::SizeLimit, message) if message.starts_with("cache mutation lock must be empty") =>
            format!("no save holds {path}, so it can be removed"),
        (ErrorKind::UnsupportedPath, message) if message.starts_with("unexpected profile cache entry")
            && fs::symlink_metadata(&error.path).is_ok_and(|metadata| metadata.is_file()) =>
            format!("the stray file {path} can be removed"),
        _ => format!("{path} needs a repair before imports can use the cache"),
    };
    error.message = format!("{}; {advice}; the built-in design stays available", error.message);
    error
}
fn issue(path: &Path, kind: ErrorKind, message: impl Into<String>) -> Error {
    Error { kind, path: path.to_owned(), message: message.into(), diagnostic: None, committed_revision: None }
}
fn issue_diagnostic(path: &Path, diagnostic: Diagnostic) -> Error {
    let mut error = issue(path, ErrorKind::InvalidDocument, diagnostic.to_string()); error.diagnostic = Some(diagnostic); error
}
fn private_options(options: &mut OpenOptions) {
    #[cfg(unix)] { use std::os::unix::fs::OpenOptionsExt; options.mode(0o600).custom_flags(libc::O_NOFOLLOW | libc::O_CLOEXEC); }
    #[cfg(windows)] { use std::os::windows::fs::OpenOptionsExt; options.custom_flags(0x00200000); }
}
fn sync_directory(path: &Path) -> std::io::Result<()> {
    #[cfg(unix)] { File::open(path)?.sync_all() }
    #[cfg(not(unix))] { let _ = path; Ok(()) }
}

