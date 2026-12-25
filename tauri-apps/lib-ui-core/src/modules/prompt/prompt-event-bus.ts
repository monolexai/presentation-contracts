type InputHandler = (value: string, e: InputEvent) => void;
type KeyHandler = (e: KeyboardEvent) => boolean | void;
type PasteHandler = (e: ClipboardEvent) => boolean | void;
type DropHandler = (e: DragEvent) => boolean | void;
type DragHandler = (e: DragEvent) => void;
type FocusBlurHandler = (e: FocusEvent) => void;
type WheelHandler = (e: WheelEvent) => void;
type MouseHandler = (e: MouseEvent) => void;
type ContextMenuHandler = (e: MouseEvent) => boolean | void;
type CutHandler = (e: ClipboardEvent) => void;

interface PrioritizedSub<H> {
  id: string;
  handler: H;
  priority: number;
}

const INPUT_DEBOUNCE_MS = 30;

export class PromptEventBus {
  private static instance: PromptEventBus | null = null;

  private el: HTMLTextAreaElement | null = null;
  private listeners: AbortController | null = null;

  private inputSubs = new Map<string, InputHandler>();
  private keySubs: PrioritizedSub<KeyHandler>[] = [];
  private pasteSubs: PrioritizedSub<PasteHandler>[] = [];
  private dropSubs: PrioritizedSub<DropHandler>[] = [];
  private dragOverSubs = new Map<string, DragHandler>();
  private dragLeaveSubs = new Map<string, DragHandler>();
  private focusSubs = new Map<string, FocusBlurHandler>();
  private blurSubs = new Map<string, FocusBlurHandler>();
  private wheelSubs = new Map<string, WheelHandler>();
  private mouseDownSubs = new Map<string, MouseHandler>();
  private contextMenuSubs: PrioritizedSub<ContextMenuHandler>[] = [];
  private cutSubs = new Map<string, CutHandler>();

  private imeFinalizing = false;
  private inputTimer: number | null = null;
  private synthDispatching = false;

  static get(): PromptEventBus {
    if (!PromptEventBus.instance) {
      PromptEventBus.instance = new PromptEventBus();
    }
    return PromptEventBus.instance;
  }

  init(): boolean {
    const el = document.getElementById("promptBox") as HTMLTextAreaElement | null;
    if (!el) return false;

    if (this.el === el) return true;
    this.listeners?.abort();
    if (this.inputTimer !== null) clearTimeout(this.inputTimer);
    this.inputTimer = null;
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    this.el = el;

    el.addEventListener("input", (e) => {
      if ((e as InputEvent).isComposing) return;
      if (this.synthDispatching) return;
      this.scheduleInputFanOut(e as InputEvent);
    }, { signal });
    el.addEventListener("compositionend", () => {
      if (this.synthDispatching) return;
      this.scheduleInputFanOut(new InputEvent("input", { inputType: "insertFromComposition" }));
    }, { signal });

    el.addEventListener("keydown", (e) => this.routeKey(e), { signal });
    el.addEventListener("paste", (e) => this.routePaste(e), { capture: true, signal });
    el.addEventListener("drop", (e) => this.routeDrop(e), { signal });
    el.addEventListener("dragover", (e) => this.fireDragOver(e), { signal });
    el.addEventListener("dragleave", (e) => this.fireDragLeave(e), { signal });
    el.addEventListener("focus", (e) => this.fireFocus(e), { signal });
    el.addEventListener("blur", (e) => this.fireBlur(e), { signal });
    el.addEventListener("wheel", (e) => this.fireWheel(e), { passive: false, signal });
    el.addEventListener("mousedown", (e) => this.fireMouseDown(e), { signal });
    el.addEventListener("contextmenu", (e) => this.routeContextMenu(e), { signal });
    el.addEventListener("cut", (e) => this.fireCut(e), { signal });

    return true;
  }

  getElement(): HTMLTextAreaElement | null {
    return this.el;
  }

  __resetForTesting(): void {
    this.inputSubs.clear();
    this.keySubs = [];
    this.pasteSubs = [];
    this.dropSubs = [];
    this.dragOverSubs.clear();
    this.dragLeaveSubs.clear();
    this.focusSubs.clear();
    this.blurSubs.clear();
    this.wheelSubs.clear();
    this.mouseDownSubs.clear();
    this.contextMenuSubs = [];
    this.cutSubs.clear();
    this.imeFinalizing = false;
    this.synthDispatching = false;
    if (this.inputTimer !== null) {
      clearTimeout(this.inputTimer);
      this.inputTimer = null;
    }
  }

  isImeFinalizing(): boolean {
    return this.imeFinalizing;
  }

  runDuringImeFinalize<T>(fn: () => T): T {
    const previous = this.imeFinalizing;
    this.imeFinalizing = true;
    try {
      return fn();
    } finally {
      this.imeFinalizing = previous;
    }
  }

  onInput(id: string, handler: InputHandler): () => void {
    this.inputSubs.set(id, handler);
    return () => this.inputSubs.delete(id);
  }

  private scheduleInputFanOut(e: InputEvent): void {
    if (this.inputTimer !== null) clearTimeout(this.inputTimer);
    this.inputTimer = window.setTimeout(() => {
      this.inputTimer = null;
      if (!this.el) return;
      this.fireInput(this.el.value, e);
    }, INPUT_DEBOUNCE_MS);
  }

  private fireInput(value: string, e: InputEvent): void {
    for (const handler of this.inputSubs.values()) {
      try { handler(value, e); }
      catch (err) { console.error("[PromptEventBus] input handler error:", err); }
    }
  }

  dispatchSyntheticInput(): void {
    if (!this.el) return;
    this.synthDispatching = true;
    try {
      this.fireInput(this.el.value, new InputEvent("input"));
    } finally {
      this.synthDispatching = false;
    }
  }

  onKey(id: string, handler: KeyHandler, priority = 0): () => void {
    this.keySubs = this.keySubs.filter(s => s.id !== id);
    this.keySubs.push({ id, handler, priority });
    this.keySubs.sort((a, b) => b.priority - a.priority);
    return () => { this.keySubs = this.keySubs.filter(s => s.id !== id); };
  }

  private routeKey(e: KeyboardEvent): void {
    if (e.isComposing) return;
    for (const sub of this.keySubs) {
      try {
        if (sub.handler(e) === true) return;
        if (e.defaultPrevented) return;
      } catch (err) {
        console.error(`[PromptEventBus] key handler '${sub.id}' error:`, err);
      }
    }
  }

  onPaste(id: string, handler: PasteHandler, priority = 0): () => void {
    this.pasteSubs = this.pasteSubs.filter(s => s.id !== id);
    this.pasteSubs.push({ id, handler, priority });
    this.pasteSubs.sort((a, b) => b.priority - a.priority);
    return () => { this.pasteSubs = this.pasteSubs.filter(s => s.id !== id); };
  }

  private routePaste(e: ClipboardEvent): void {
    for (const sub of this.pasteSubs) {
      try {
        if (sub.handler(e) === true) return;
        if (e.defaultPrevented) return;
      } catch (err) {
        console.error(`[PromptEventBus] paste handler '${sub.id}' error:`, err);
      }
    }
  }

  onDrop(id: string, handler: DropHandler, priority = 0): () => void {
    this.dropSubs = this.dropSubs.filter(s => s.id !== id);
    this.dropSubs.push({ id, handler, priority });
    this.dropSubs.sort((a, b) => b.priority - a.priority);
    return () => { this.dropSubs = this.dropSubs.filter(s => s.id !== id); };
  }

  private routeDrop(e: DragEvent): void {
    for (const sub of this.dropSubs) {
      try {
        if (sub.handler(e) === true) return;
        if (e.defaultPrevented) return;
      } catch (err) {
        console.error(`[PromptEventBus] drop handler '${sub.id}' error:`, err);
      }
    }
  }

  onDragOver(id: string, handler: DragHandler): () => void {
    this.dragOverSubs.set(id, handler);
    return () => this.dragOverSubs.delete(id);
  }

  onDragLeave(id: string, handler: DragHandler): () => void {
    this.dragLeaveSubs.set(id, handler);
    return () => this.dragLeaveSubs.delete(id);
  }

  private fireDragOver(e: DragEvent): void {
    for (const handler of this.dragOverSubs.values()) {
      try { handler(e); }
      catch (err) { console.error("[PromptEventBus] dragover handler error:", err); }
    }
  }

  private fireDragLeave(e: DragEvent): void {
    for (const handler of this.dragLeaveSubs.values()) {
      try { handler(e); }
      catch (err) { console.error("[PromptEventBus] dragleave handler error:", err); }
    }
  }

  onFocus(id: string, handler: FocusBlurHandler): () => void {
    this.focusSubs.set(id, handler);
    return () => this.focusSubs.delete(id);
  }

  onBlur(id: string, handler: FocusBlurHandler): () => void {
    this.blurSubs.set(id, handler);
    return () => this.blurSubs.delete(id);
  }

  private fireFocus(e: FocusEvent): void {
    for (const handler of this.focusSubs.values()) {
      try { handler(e); }
      catch (err) { console.error("[PromptEventBus] focus handler error:", err); }
    }
  }

  private fireBlur(e: FocusEvent): void {
    for (const handler of this.blurSubs.values()) {
      try { handler(e); }
      catch (err) { console.error("[PromptEventBus] blur handler error:", err); }
    }
  }

  onWheel(id: string, handler: WheelHandler): () => void {
    this.wheelSubs.set(id, handler);
    return () => this.wheelSubs.delete(id);
  }

  private fireWheel(e: WheelEvent): void {
    for (const handler of this.wheelSubs.values()) {
      try { handler(e); }
      catch (err) { console.error("[PromptEventBus] wheel handler error:", err); }
    }
  }

  onMouseDown(id: string, handler: MouseHandler): () => void {
    this.mouseDownSubs.set(id, handler);
    return () => this.mouseDownSubs.delete(id);
  }

  private fireMouseDown(e: MouseEvent): void {
    for (const handler of this.mouseDownSubs.values()) {
      try { handler(e); }
      catch (err) { console.error("[PromptEventBus] mousedown handler error:", err); }
    }
  }

  onContextMenu(id: string, handler: ContextMenuHandler, priority = 0): () => void {
    this.contextMenuSubs = this.contextMenuSubs.filter(s => s.id !== id);
    this.contextMenuSubs.push({ id, handler, priority });
    this.contextMenuSubs.sort((a, b) => b.priority - a.priority);
    return () => { this.contextMenuSubs = this.contextMenuSubs.filter(s => s.id !== id); };
  }

  private routeContextMenu(e: MouseEvent): void {
    for (const sub of this.contextMenuSubs) {
      try {
        if (sub.handler(e) === true) return;
        if (e.defaultPrevented) return;
      } catch (err) {
        console.error(`[PromptEventBus] contextmenu handler '${sub.id}' error:`, err);
      }
    }
  }

  onCut(id: string, handler: CutHandler): () => void {
    this.cutSubs.set(id, handler);
    return () => this.cutSubs.delete(id);
  }

  private fireCut(e: ClipboardEvent): void {
    for (const handler of this.cutSubs.values()) {
      try { handler(e); }
      catch (err) { console.error("[PromptEventBus] cut handler error:", err); }
    }
  }
}

export const promptEventBus = PromptEventBus.get();
