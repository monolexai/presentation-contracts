const URI_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

const DRIVE_ROOT = /^[a-zA-Z]:[\\/]/;

export function hasUriScheme(path: string): boolean {
  return URI_SCHEME.test(path);
}

export function isSelfLocatingPath(path: string): boolean {
  return (
    path.startsWith("/") ||
    path === "~" ||
    path.startsWith("~/") ||
    DRIVE_ROOT.test(path) ||
    hasUriScheme(path)
  );
}
