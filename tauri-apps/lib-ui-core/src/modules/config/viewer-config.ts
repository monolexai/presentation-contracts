export type ViewerFamily = "git" | "session" | "web" | "stream" | "code" | "package";

export interface ViewerTypeSpec {
  family: ViewerFamily;
  head: "document" | "none";
  icon?: string;
  dedupe?: "family" | "path";
  row?: "own";
}

const git = (icon?: string): ViewerTypeSpec => ({ family: "git", head: "none", icon });
const session = (icon?: string): ViewerTypeSpec => ({ family: "session", head: "none", icon });
const web = (icon?: string): ViewerTypeSpec => ({ family: "web", head: "none", icon });
const stream = (icon?: string): ViewerTypeSpec => ({ family: "stream", head: "none", icon, dedupe: "path" });
const code = (icon?: string): ViewerTypeSpec => ({ family: "code", head: "none", icon });

export const VIEWER_TYPES: Readonly<Record<string, ViewerTypeSpec>> = {
  "git-dashboard": git("LayoutDashboard"),
  "git-diff": git("FileDiff"),
  "git-blame": git("GitBranch"),
  "git-commit": git(),
  "git-commit-search": git("Search"),
  "git-commit-diagram": git("Activity"),
  "git-branch": git("GitBranch"),
  "git-branch-diagram": git("GitBranch"),
  "git-stash": git("Archive"),
  "git-stash-manager": git("Archive"),
  "git-author-timeline": git(),
  "git-project-summary": git(),
  "git-heatmap": git("Flame"),
  "git-hunk": git("Puzzle"),
  "git-reflog": git("RotateCcw"),
  "git-remote-status": git("Globe"),
  "git-operation-timeline": git("History"),
  "git-commit-flow": git("Activity"),
  "git-merge-conflict": git("GitMerge"),
  github: git(),
  "github-editor": git(),
  diff: git(),
  "session-chat": { ...session("MessagesSquare"), row: "own" },
  "session-roster": session("ListTree"),
  "terminal-history": session("History"),
  web: web(),
  "code-estate-doc": code("Database"),
  "stream-viewer": stream(),
  "agent-viewer": stream(),
  "dashboard-viewer": stream(),
  "ui-package": { family: "package", head: "none", dedupe: "path" },
};

export function viewerFamily(viewerType: string | undefined | null): ViewerFamily | null {
  if (!viewerType) return null;
  const spec = VIEWER_TYPES[viewerType];
  if (!spec || spec.dedupe === "path") return null;
  return spec.family;
}

export function viewerHasHead(viewerType: string | undefined | null): boolean {
  if (!viewerType) return true;
  const spec = VIEWER_TYPES[viewerType];
  return spec ? spec.head === "document" : true;
}

export function viewerHasOwnRow(viewerType: string | undefined | null): boolean {
  if (!viewerType) return false;
  return VIEWER_TYPES[viewerType]?.row === "own";
}

