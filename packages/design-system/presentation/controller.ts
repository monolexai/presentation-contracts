import { emptyDocument } from './document.ts';
import { SnapshotSlot } from './snapshot.ts';
import { checkedDocument, jsonValue, rebase, StoreFailure, type Capture, type PreferenceStore } from './store.ts';
import type { PresentationDocument, Result, Snapshot } from './model.ts';

export type SaveState = 'loading' | 'saved' | 'unsaved' | 'session-only' | 'error';
export interface PreferenceState { state: SaveState; message: string; source: string | null; revision: string | null; preview: boolean }
export interface PreferenceHooks {
  store: PreferenceStore;
  fallback: Snapshot;
  build(document: PresentationDocument, capture: Capture | null): Promise<Result<Snapshot>>;
  project(snapshot: Snapshot, preview: boolean): void;
  change?(state: PreferenceState): void;
  legacy?(): PresentationDocument | null;
}

export class PreferenceController {
  private capture: Capture | null = null;
  private editCapture: Capture | null = null;
  private draft: PresentationDocument | null = null;
  private draftReady = false;
  private visible: PresentationDocument = emptyDocument();
  private visibleCapture: Capture | null = null;
  private unapplied: { capture: Capture; message: string } | null = null;
  private readEpoch = 0;
  private captureEpoch = 0;
  private viewEpoch = 0;
  private closed = false;
  private saving = false;
  private unsubscribe: (() => void) | undefined;
  private status: PreferenceState = { state: 'loading', message: 'Loading', source: null, revision: null, preview: false };
  readonly slot: SnapshotSlot;
  private readonly hooks: PreferenceHooks;
  constructor(hooks: PreferenceHooks) {
    this.hooks = hooks;
    this.slot = new SnapshotSlot(hooks.fallback);
    this.unsubscribe = hooks.store.subscribe?.(() => { void this.reload(); });
  }
  state(): PreferenceState { return { ...this.status }; }
  document(): PresentationDocument { return structuredClone(this.draft ?? (this.capture?.observation.document ? checkedDocument(this.capture.observation.document) : emptyDocument())); }
  projectionDocument(): PresentationDocument { return structuredClone(this.visible); }
  projectionCapture(): Capture | null { return this.visibleCapture ? structuredClone(this.visibleCapture) : null; }
  private report(state: SaveState, message: string): void {
    const capture = this.unapplied?.capture ?? this.capture;
    if (this.unapplied) {
      if (state === 'saved') { state = 'error'; message = this.unapplied.message; }
      else if (message !== this.unapplied.message) message = `${this.unapplied.message}; ${message}`;
    }
    this.status = { state, message, source: capture?.source ?? null, revision: capture?.observation.revision ?? null, preview: this.draft !== null };
    this.hooks.change?.(this.state());
  }
  private error(error: unknown): void {
    this.report(error instanceof StoreFailure && error.kind === 'unavailable' ? 'session-only' : 'error', error instanceof Error ? error.message : String(error));
  }
  private applicationFailed(capture: Capture, message: string): true {
    this.unapplied = { capture: structuredClone(capture), message: `Saved; could not apply presentation: ${message}; last valid presentation retained. Reload to apply` };
    this.viewEpoch += 1; this.draftReady = false;
    this.report('error', this.unapplied.message);
    return true;
  }
  private async render(document: PresentationDocument): Promise<boolean> {
    const epoch = ++this.viewEpoch;
    const capture = this.capture ? structuredClone(this.capture) : null;
    const result = await this.hooks.build(document, capture);
    if (this.closed || epoch !== this.viewEpoch) return false;
    if (!result.ok) { this.report('error', `${result.error.path}: ${result.error.message}`); return false; }
    this.slot.preview(result.value); this.visible = structuredClone(document); this.visibleCapture = capture;
    this.hooks.project(this.slot.current(), this.draft !== null);
    return true;
  }
  async reload(): Promise<void> {
    const epoch = ++this.readEpoch;
    try {
      let capture = await this.hooks.store.read();
      if (this.closed || epoch !== this.readEpoch) return;
      if (capture.observation.document === null) {
        const legacy = this.hooks.legacy?.();
        if (legacy) capture = await this.hooks.store.commit(capture.observation, legacy);
      }
      if (this.closed || epoch !== this.readEpoch) return;
      const document = capture.observation.document === null ? emptyDocument() : checkedDocument(capture.observation.document);
      const built = await this.hooks.build(document, structuredClone(capture));
      if (this.closed || epoch !== this.readEpoch) return;
      if (!built.ok) { this.report('error', `${built.error.path}: ${built.error.message}`); return; }
      this.captureEpoch += 1;
      this.unapplied = null;
      this.capture = structuredClone(capture);
      this.slot.publish(this.slot.begin(), built);
      if (this.draft) {
        this.viewEpoch += 1;
        this.draftReady = false;
        try {
          const combined = rebase(this.editCapture?.observation ?? { revision: 'session-only', document: null }, this.draft, capture.observation);
          this.editCapture ??= structuredClone(capture);
          this.draft = combined;
          if (!await this.render(combined)) return;
          this.draftReady = true;
        } catch (error) { this.error(error); return; }
        this.report('unsaved', 'Unsaved preview');
      } else {
        this.viewEpoch += 1;
        this.visible = structuredClone(document);
        this.visibleCapture = structuredClone(capture);
        this.slot.cancelPreview(); this.hooks.project(this.slot.current(), false);
        this.report('saved', 'Saved');
      }
    } catch (error) { if (!this.closed && epoch === this.readEpoch) this.error(error); }
  }
  async preview(document: PresentationDocument): Promise<void> {
    try {
      const checked = checkedDocument(document);
      if (this.draft === null) this.editCapture = this.capture ? structuredClone(this.capture) : null;
      this.draft = checked;
      this.draftReady = false;
      if (await this.render(checked)) {
        this.draftReady = true;
        this.report(this.capture ? 'unsaved' : 'session-only', this.capture ? 'Unsaved preview' : 'Session only; storage unavailable');
      }
    } catch (error) { this.error(error); }
  }
  async save(): Promise<boolean> {
    if (!this.draft || this.saving) return false;
    if (!this.draftReady) { this.report('error', 'Preview is not ready; resolve the presentation error before saving'); return false; }
    if (!this.editCapture) { this.report('session-only', 'Session only; Reload storage before saving'); return false; }
    this.saving = true;
    const proposed = structuredClone(this.draft);
    try {
      const capture = await this.hooks.store.commit(this.editCapture.observation, proposed);
      if (this.closed) return false;
      this.readEpoch += 1;
      const epoch = ++this.captureEpoch;
      const document = capture.observation.document === null ? emptyDocument() : checkedDocument(capture.observation.document);
      let built: Result<Snapshot>;
      try { built = await this.hooks.build(document, structuredClone(capture)); }
      catch (error) {
        if (this.closed || epoch !== this.captureEpoch) return false;
        return this.applicationFailed(capture, error instanceof Error ? error.message : String(error));
      }
      if (this.closed || epoch !== this.captureEpoch) return false;
      if (!built.ok) return this.applicationFailed(capture, `${built.error.path}: ${built.error.message}`);
      this.unapplied = null;
      this.capture = structuredClone(capture);
      this.slot.publish(this.slot.begin(), built);
      this.viewEpoch += 1;
      if (this.draft === null || JSON.stringify(this.draft) === JSON.stringify(proposed)) {
        this.draft = null; this.editCapture = null; this.draftReady = false;
      } else {
        this.draft = rebase({ revision: 'submitted', document: jsonValue(proposed) }, this.draft, capture.observation);
        this.editCapture = structuredClone(capture);
      }
      if (this.draft) {
        this.draftReady = false;
        if (!await this.render(this.draft)) return true;
        this.draftReady = true;
      } else {
        this.visible = structuredClone(document); this.visibleCapture = structuredClone(capture);
        this.slot.cancelPreview(); this.hooks.project(this.slot.current(), false);
      }
      this.report(this.draft ? 'unsaved' : 'saved', this.draft ? 'Unsaved preview' : 'Saved');
      return true;
    } catch (error) { if (!this.closed) this.error(error); return false; }
    finally { this.saving = false; }
  }
  cancel(): void {
    if (this.draft === null) return;
    this.viewEpoch += 1; this.draft = null; this.editCapture = null; this.draftReady = false;
    this.visible = this.capture?.observation.document ? checkedDocument(this.capture.observation.document) : emptyDocument();
    this.visibleCapture = this.capture ? structuredClone(this.capture) : null;
    this.slot.cancelPreview(); this.hooks.project(this.slot.current(), false);
    this.report(this.capture ? 'saved' : 'session-only', this.capture ? 'Saved' : 'Session only; storage unavailable');
  }
  inspect(): string { return JSON.stringify({ ...this.state(), effective: this.slot.current(), document: jsonValue(this.document()) }, null, 2); }
  destroy(): void { this.closed = true; this.readEpoch += 1; this.viewEpoch += 1; this.unsubscribe?.(); this.hooks.store.close?.(); }
}
