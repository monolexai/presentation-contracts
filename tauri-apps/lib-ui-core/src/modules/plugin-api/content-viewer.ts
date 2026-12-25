export interface ContentViewerParams {
  initialUrl?: string;
  repoPath?: string;
  cwd?: string;
  provider?: string;
  sessionFocus?: string;
  sessionSelector?: string;
  traceId?: string;
  commitHash?: string;
  searchQuery?: string;
  defaultParam?: string | number;
  variant?: string;
}

export interface ContentViewerContext {
  onUrlChange?: (url: string) => void;
  tabId?: string;
  params?: ContentViewerParams;
}

export interface ContentViewer {
  init(container: HTMLElement): void | Promise<void>;
  start?(): void | Promise<void>;
  show?(): void | Promise<void>;
  hide?(): void | Promise<void>;
  destroy?(): void | Promise<void>;
}

export type ContentViewerFactory = (ctx: ContentViewerContext) => ContentViewer;

const registry = new Map<string, ContentViewerFactory>();

export function registerContentViewer(type: string, factory: ContentViewerFactory): void {
  registry.set(type, factory);
}

export function getContentViewerFactory(type: string): ContentViewerFactory | undefined {
  return registry.get(type);
}

export function unregisterContentViewer(type: string): boolean {
  return registry.delete(type);
}
