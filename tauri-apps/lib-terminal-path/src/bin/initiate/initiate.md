monotty-path — resolve a filesystem path from terminal rows

  Soft wrap and Claude-style hard wrap leave the rest of a path on the
  neighbor row. This CLI reads those rows and prints the real path.

USAGE

  monotty-path [--row N] [--check]                 lines on stdin
  monotty-path --feed [--cols N] [--row N] [--check]

  --row N     selected row (default 0)
  --feed      parse stdin as PTY bytes through monotty's VTE
  --cols N    VTE width for --feed (default 80)
  --check     exit 1 if the resolved path is not on disk

EXAMPLES

  printf '%s\n' \
    '⏺ Read(/Users/me/project/me' \
    '  mory/file.md)' \
  | monotty-path --row 0 --check
