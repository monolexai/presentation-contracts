use std::path::Path;

#[cfg(not(windows))]
pub(crate) fn replace(stage: tempfile::NamedTempFile, destination: &Path) -> std::io::Result<()> {
    stage.persist(destination).map(|_| ()).map_err(|error| error.error)
}

#[cfg(windows)]
pub(crate) fn replace(stage: tempfile::NamedTempFile, destination: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };
    let stage = stage.into_temp_path();
    let source: Vec<u16> = stage.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    let target: Vec<u16> = destination.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    let result = unsafe {
        MoveFileExW(source.as_ptr(), target.as_ptr(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)
    };
    if result == 0 { Err(std::io::Error::last_os_error()) } else { Ok(()) }
}
