export type EditorWord =
  | { readonly kind: "changed-on-disk" }
  | { readonly kind: "not-saved"; readonly reason: string }
  | { readonly kind: "not-renamed"; readonly reason: string }
  | { readonly kind: "not-valid"; readonly reason: string };

export interface EditorControls {
  save(): Promise<void>;
  close(): void;
  text(): string;
  reload?(): void;
  saveAs?(): Promise<void>;
  rename?(name: string): Promise<void>;
  formatRow?: { shown(): boolean; toggle(): void };
  formatDocument?(): void;
  codeEditor?(): void;
  heading?(): string | null;
}

export interface EditState {
  readonly path: string;
  readonly dirty: boolean;
  readonly word: EditorWord | null;
  readonly controls: EditorControls;
  readonly session: EditorSession;
}

export type DocumentQuestion = "leave" | "close" | "reload";
export type DocumentAnswer = "save" | "discard" | "keep";

export interface EditorSession {
  readonly tabId: string;
  attach(controls: EditorControls): void;
  changed(dirty: boolean): void;
  say(word: EditorWord | null): void;
  saved(path: string, text: string): void;
  renamed(path: string): void;
  leave(): Promise<void>;
  reload(): Promise<void>;
  discardable(): Promise<boolean>;
  release(): void;
  closed(): void;
}

export interface DocumentHost {
  setMode(tabId: string, mode: "viewer" | "editor"): void;
  setPath(tabId: string, path: string): void;
  show(tabId: string, path: string, text: string, at?: { heading: string | null }): void;
  closeTab(tabId: string): void;
  editing(tabId: string, state: EditState | null): void;
  ask(question: DocumentQuestion, name: string): Promise<DocumentAnswer>;
}

interface TabEventDetail {
  tabId?: string;
  proceed?: () => void;
}

function nameOf(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? "the new document";
}

export function openEditorSession(tabId: string, path: string, text: string, host: DocumentHost): EditorSession {
  let current = { path, text };
  let ended = false;
  let dirty = false;
  let word: EditorWord | null = null;
  let controls: EditorControls | null = null;
  let resumeAt: string | null = null;
  let self: EditorSession | null = null;

  const publish = (): void => {
    if (ended || controls === null || self === null) return;
    host.editing(tabId, { path: current.path, dirty, word, controls, session: self });
  };

  const discardable = async (): Promise<boolean> => {
    if (ended || !dirty) return true;
    return (await host.ask("leave", nameOf(current.path))) === "discard";
  };

  const onCloseRequest = (event: Event): void => {
    const detail = (event as CustomEvent<TabEventDetail>).detail;
    if (ended || detail?.tabId !== tabId || !dirty) return;
    event.preventDefault();
    void (async (): Promise<void> => {
      const answer = await host.ask("close", nameOf(current.path));
      if (answer === "keep") return;
      if (answer === "save") {
        await controls?.save();
        if (dirty) return;
      }
      detail.proceed?.();
    })();
  };

  const onClosing = (event: Event): void => {
    const detail = (event as CustomEvent<TabEventDetail>).detail;
    if (ended || detail?.tabId !== tabId) return;
    end();
    controls?.close();
  };

  const onDiskChanged = (event: Event): void => {
    const changed = (event as CustomEvent<{ path?: string }>).detail?.path;
    if (ended || current.path === "" || changed !== current.path) return;
    word = { kind: "changed-on-disk" };
    publish();
  };

  const end = (): void => {
    ended = true;
    window.removeEventListener("md-tab-close-request", onCloseRequest);
    window.removeEventListener("md-tab-closing", onClosing);
    window.removeEventListener("md-editor-disk-changed", onDiskChanged);
  };

  window.addEventListener("md-tab-close-request", onCloseRequest);
  window.addEventListener("md-tab-closing", onClosing);
  window.addEventListener("md-editor-disk-changed", onDiskChanged);
  host.setMode(tabId, "editor");

  self = {
    tabId,
    attach(next: EditorControls): void {
      if (ended) return;
      controls = next;
      publish();
    },
    changed(next: boolean): void {
      if (ended || next === dirty) return;
      dirty = next;
      publish();
    },
    say(next: EditorWord | null): void {
      if (ended) return;
      word = next;
      publish();
    },
    saved(savedPath: string, savedText: string): void {
      if (ended) return;
      if (savedPath !== current.path) host.setPath(tabId, savedPath);
      current = { path: savedPath, text: savedText };
      dirty = false;
      word = null;
      publish();
    },
    renamed(newPath: string): void {
      if (ended) return;
      if (word?.kind === "not-renamed") word = null;
      if (newPath !== current.path) {
        host.setPath(tabId, newPath);
        current = { path: newPath, text: current.text };
      }
      publish();
    },
    async leave(): Promise<void> {
      if (ended || controls === null) return;
      if (!(await discardable()) || ended) return;
      resumeAt = controls.heading?.() ?? null;
      controls.close();
    },
    async reload(): Promise<void> {
      if (ended || controls?.reload === undefined) return;
      if (dirty && (await host.ask("reload", nameOf(current.path))) !== "discard") return;
      if (ended) return;
      controls.reload?.();
    },
    discardable,
    release(): void {
      if (ended) return;
      end();
      host.editing(tabId, null);
    },
    closed(): void {
      if (ended) return;
      end();
      host.editing(tabId, null);
      if (current.path === "") {
        host.closeTab(tabId);
        return;
      }
      host.setMode(tabId, "viewer");
      host.show(tabId, current.path, current.text, { heading: resumeAt });
    },
  };
  return self;
}
