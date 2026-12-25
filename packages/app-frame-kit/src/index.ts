import { connect, HostClient, type ConnectOptions } from "./client";
import { EngineClient } from "./engine";
import { forwardHostChords } from "./keys";
import { forwardDialogEscape, onBeforeReload, onFocus, releaseFocusAtEdges, returnFocus } from "./lifecycle";
import { PrefsStorage } from "./prefs";
import { arrayItems, isRecord, type HostVerb, type JsonValue } from "./protocol";
import { ThemeApplier, parseFonts, parseTheme } from "./theme";
import { readFeedbackRecipient, type FeedbackNote, type FeedbackRecipient } from "./feedback";
export * from "./feedback";
export { createFeedbackEditor, type FeedbackEditorHost } from "./feedback-editor";

export { HostClient, connect } from "./client";
export { EngineClient, readReply } from "./engine";
export { chordOf, forwardHostChords } from "./keys";
export { forwardDialogEscape, onBeforeReload, onFocus, releaseFocusAtEdges, returnFocus } from "./lifecycle";
export { PrefsStorage, prefKey } from "./prefs";
export { mountAtoms, type AtomRule, type AtomMount } from "./atoms";
export * from "./protocol";
export { ThemeApplier, parseFonts, parseTheme } from "./theme";
export {
  OVERLAY_SCROLL_CLASS,
  OVERLAY_THUMB_CLASS,
  OVERLAY_TRACK_CLASS,
  mountOverlayScrollbars,
  mountScrollbar,
  mountDomScrollbars,
  type Scrollbar,
  type ScrollbarState,
  type ScrollbarOptions,
  type DomScrollbars,
  type DomScrollbarOptions,
  type OverlayScrollbars,
} from "./scrollbar";

export interface FrameContext {
  readonly runtime: { readonly appPid: number } | null;
  readonly project: {
    readonly path: string;
    readonly id: number | null;
    readonly workKey: string | null;
    readonly folders?: readonly string[];
  } | null;
  readonly document: { readonly tabId: string | null; readonly path: string | null; readonly viewerType: string | null } | null;
  readonly window: { readonly label: string; readonly mode: string } | null;
  readonly slot: string | null;
  readonly subtab: string | null;
  readonly input: unknown;
  readonly dialog: { readonly contribution: string } | null;
  readonly promptRecipient: FeedbackRecipient | null;
  readonly chords: readonly string[];
  readonly raw: Readonly<Record<string, unknown>>;
}

function readContext(raw: Record<string, unknown>): FrameContext {
  const project = raw.project;
  const doc = raw.document;
  const win = raw.window;
  const text = (record: Record<string, unknown>, key: string): string | null => {
    const value = record[key];
    return typeof value === "string" ? value : null;
  };
  const folders = isRecord(project) && Array.isArray(project.folders)
    ? arrayItems(project.folders).filter((folder): folder is string => typeof folder === "string")
    : undefined;
  return {
    runtime: isRecord(raw.runtime) && typeof raw.runtime.appPid === "number" && Number.isSafeInteger(raw.runtime.appPid) && raw.runtime.appPid > 0 ? { appPid: raw.runtime.appPid } : null,
    project: isRecord(project) && typeof project.path === "string"
      ? {
          path: project.path,
          id: typeof project.id === "number" ? project.id : null,
          workKey: text(project, "workKey"),
          ...(folders === undefined ? {} : { folders }),
        }
      : null,
    document: isRecord(doc) ? { tabId: text(doc, "tabId"), path: text(doc, "path"), viewerType: text(doc, "viewerType") } : null,
    window: isRecord(win) ? { label: text(win, "label") ?? "", mode: text(win, "mode") ?? "" } : null,
    slot: typeof raw.slot === "string" ? raw.slot : null,
    subtab: typeof raw.subtab === "string" ? raw.subtab : null,
    input: raw.input ?? null,
    dialog: isRecord(raw.dialog) && typeof raw.dialog.contribution === "string" ? { contribution: raw.dialog.contribution } : null,
    promptRecipient: readFeedbackRecipient(raw.promptRecipient),
    chords: arrayItems(raw.chords).filter((chord): chord is string => typeof chord === "string"),
    raw,
  };
}

export type TabReuse = "family" | "path" | "new";

export interface CreateFrameKitOptions extends ConnectOptions {
  readonly prefsKeys?: readonly string[];
  readonly applyTheme?: boolean;
  readonly beforeReload?: () => void | Promise<void>;
}

export interface FrameKit {
  readonly client: HostClient;
  readonly engine: EngineClient;
  readonly prefs: PrefsStorage | null;
  readonly context: FrameContext;
  can(verb: HostVerb): boolean;
  onContext(listener: (context: FrameContext) => void): () => void;
  readonly tabs: {
    open(request: { readonly contribution: string; readonly input?: JsonValue; readonly title?: string; readonly reuse?: TabReuse }): Promise<unknown>;
    setDirty(dirty: boolean, label?: string): Promise<unknown>;
  };
  readonly files: { open(path: string, line?: number): Promise<unknown> };
  readonly terminal: { open(request: { readonly title: string; readonly command: readonly string[] }): Promise<unknown> };
  readonly slot: { select(subtab: string): Promise<unknown> };
  readonly ui: {
    openDialog(request: { readonly contribution: string; readonly input?: JsonValue }): Promise<unknown>;
    closeDialog(result?: JsonValue): void;
    setDialogDirty(dirty: boolean, label?: string): Promise<unknown>;
    toast(message: string, kind?: "info" | "success" | "warning" | "error"): Promise<unknown>;
    confirm(request: { readonly title: string; readonly message?: string; readonly confirm?: string; readonly tone?: "danger" | "primary" }): Promise<boolean>;
    prompt(request: { readonly title: string; readonly message?: string; readonly label?: string; readonly value?: string; readonly confirm?: string; readonly allowEmpty?: boolean }): Promise<string | null>;
    pickFile(title?: string): Promise<string | null>;
    pickFolder(title?: string): Promise<string | null>;
  };
  readonly os: {
    reveal(path: string): Promise<unknown>;
    openPath(path: string): Promise<unknown>;
    openUrl(url: string): Promise<unknown>;
  };
  readonly clipboard: { writeText(text: string): Promise<unknown> };
  readonly prompt: { insert(text: string): Promise<unknown>; attach(note: FeedbackNote): Promise<unknown> };
  readonly session: { resume(provider: string, nativeId: string): Promise<unknown> };
  readonly entitlement: { query(): Promise<{ readonly active: boolean; readonly reason: string | null; readonly upgradeUrl: string | null }> };
  readonly peer: {
    call(packageName: string, method: string, params?: { [key: string]: JsonValue }): Promise<unknown>;
    open(packageName: string, contribution: string, input?: JsonValue): Promise<unknown>;
  };
  returnFocus(): void;
  close(): void;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export async function createFrameKit(options: CreateFrameKitOptions = {}): Promise<FrameKit> {
  const client = await connect(options);
  const engine = new EngineClient(client);
  const theme = options.applyTheme === false ? null : new ThemeApplier();
  const listeners = new Set<(context: FrameContext) => void>();
  const stops: Array<() => void> = [];

  let raw: Record<string, unknown> = {};
  if (client.granted("context.get")) {
    const answer = await client.request("context.get", {});
    if (isRecord(answer)) raw = answer;
  }
  let context = readContext(raw);

  const applyParts = (parts: Record<string, unknown>): void => {
    if (theme === null) return;
    const nextTheme = parseTheme(parts.theme);
    if (nextTheme !== null) theme.applyTheme(nextTheme);
    const nextFonts = parseFonts(parts.fonts);
    if (nextFonts !== null) theme.applyFonts(nextFonts);
  };
  applyParts(raw);

  if (client.granted("context.changed")) {
    stops.push(client.on("context.changed", (payload) => {
      if (!isRecord(payload)) return;
      raw = { ...raw, ...payload };
      context = readContext(raw);
      applyParts(payload);
      for (const listener of listeners) listener(context);
    }));
    await client.request("context.changed", {});
  }

  const prefs = options.prefsKeys !== undefined && client.granted("prefs.get")
    ? await PrefsStorage.load(client, options.prefsKeys)
    : null;

  const save = options.beforeReload;
  stops.push(onBeforeReload(client, async () => {
    if (save !== undefined) await save();
    await prefs?.flush();
  }));
  stops.push(onFocus(client));
  stops.push(releaseFocusAtEdges(client));
  stops.push(forwardHostChords(client, () => context.dialog === null ? context.chords : []));
  stops.push(forwardDialogEscape(client, () => context.dialog !== null));

  return {
    client,
    engine,
    prefs,
    get context(): FrameContext {
      return context;
    },
    can: (verb) => client.granted(verb),
    onContext: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    tabs: {
      open: (request) => client.request("tabs.open", { ...request }),
      setDirty: (dirty, label) => client.request("tabs.setDirty", label === undefined ? { dirty } : { dirty, label }),
    },
    files: { open: (path, line) => client.request("files.open", line === undefined ? { path } : { path, line }) },
    terminal: { open: (request) => client.request("terminal.open", { title: request.title, command: [...request.command] }) },
    slot: { select: (subtab) => client.request("slot.select", { subtab }) },
    ui: {
      openDialog: (request) => client.request("ui.openDialog", { ...request }),
      closeDialog: (result) => { void client.request("ui.closeDialog", result === undefined ? {} : { result }).catch(() => undefined); },
      setDialogDirty: (dirty, label) => client.request("ui.setDialogDirty", label === undefined ? { dirty } : { dirty, label }),
      toast: (message, kind) => client.request("ui.toast", kind === undefined ? { message } : { message, kind }),
      confirm: async (request) => (await client.request("ui.confirm", { ...request })) === true,
      prompt: async (request) => stringOrNull(await client.request("ui.prompt", { ...request })),
      pickFile: async (title) => stringOrNull(await client.request("ui.pickFile", title === undefined ? {} : { title })),
      pickFolder: async (title) => stringOrNull(await client.request("ui.pickFolder", title === undefined ? {} : { title })),
    },
    os: {
      reveal: (path) => client.request("os.reveal", { path }),
      openPath: (path) => client.request("os.openPath", { path }),
      openUrl: (url) => client.request("os.openUrl", { url }),
    },
    clipboard: { writeText: (text) => client.request("clipboard.writeText", { text }) },
    prompt: {
      insert: (text) => client.request("prompt.insert", { text }),
      attach: (note) => client.request("prompt.insert", { feedback: note }),
    },
    session: { resume: (provider, nativeId) => client.request("session.resume", { provider, nativeId }) },
    entitlement: {
      query: async () => {
        const answer = await client.request("entitlement.query", {});
        if (!isRecord(answer)) return { active: false, reason: null, upgradeUrl: null };
        return { active: answer.active === true, reason: stringOrNull(answer.reason), upgradeUrl: stringOrNull(answer.upgradeUrl) };
      },
    },
    peer: {
      call: (packageName, method, params = {}) => client.request("peer.call", { package: packageName, method, params }),
      open: (packageName, contribution, input = null) => client.request("peer.open", { package: packageName, contribution, input }),
    },
    returnFocus: () => returnFocus(client),
    close: () => {
      for (const stop of stops.splice(0)) stop();
      listeners.clear();
      client.close();
    },
  };
}
