import { registerEditor, unregisterEditor } from "./editor-registry";

export interface EditorIFrameCallbacks {
  onReady?: () => void;
  onContentChanged?: (value: string) => void;
  onCursorMoved?: (line: number, column: number) => void;
  onSave?: (value: string) => void;
  onCancel?: () => void;
  onError?: (error: string) => void;
}

interface FromEditorMessage {
  __cspEditor: true;
  type: string;
  value?: string;
  line?: number;
  column?: number;
  reqId?: number;
  data?: unknown;
  error?: string;
}

function isFromEditor(d: unknown): d is FromEditorMessage {
  if (typeof d !== "object" || d === null) return false;
  const o = d as Record<string, unknown>;
  return o.__cspEditor === true && typeof o.type === "string";
}

export class EditorIFrame {
  private readonly iframe: HTMLIFrameElement;
  private readonly cb: EditorIFrameCallbacks;
  private ready = false;
  private readonly outbox: Array<Record<string, unknown>> = [];
  private reqSeq = 0;
  private readonly pending = new Map<number, (data: unknown) => void>();
  private readonly listener: (e: MessageEvent) => void;

  constructor(container: HTMLElement, callbacks: EditorIFrameCallbacks = {}) {
    this.cb = callbacks;
    this.iframe = document.createElement("iframe");
    this.iframe.src = "/editor.html";
    this.iframe.style.cssText = "width:100%;height:100%;border:0;display:block;background:transparent";
    this.listener = (e: MessageEvent): void => {
      if (e.source !== this.iframe.contentWindow) return;
      if (isFromEditor(e.data)) this.onMessage(e.data);
    };
    window.addEventListener("message", this.listener);
    container.appendChild(this.iframe);
    registerEditor(this);
  }

  private onMessage(m: FromEditorMessage): void {
    switch (m.type) {
      case "ready": this.ready = true; this.flushOutbox(); this.cb.onReady?.(); break;
      case "contentChanged": this.cb.onContentChanged?.(m.value ?? ""); break;
      case "cursorMoved": this.cb.onCursorMoved?.(m.line ?? 1, m.column ?? 1); break;
      case "save": this.cb.onSave?.(m.value ?? ""); break;
      case "cancel": this.cb.onCancel?.(); break;
      case "error": this.cb.onError?.(m.error ?? "unknown"); break;
      case "response":
        if (typeof m.reqId === "number") {
          const resolve = this.pending.get(m.reqId);
          if (resolve) { this.pending.delete(m.reqId); resolve(m.data); }
        }
        break;
    }
  }

  private post(msg: Record<string, unknown>): void {
    if (!this.ready) { this.outbox.push(msg); return; }
    const w = this.iframe.contentWindow;
    if (!w) return;
    msg.__toEditor = true;
    w.postMessage(msg, "*");
  }

  private flushOutbox(): void {
    const w = this.iframe.contentWindow;
    if (!w) return;
    const queued = this.outbox.splice(0);
    for (const msg of queued) {
      msg.__toEditor = true;
      w.postMessage(msg, "*");
    }
  }

  setContent(value: string, language?: string): void { this.post({ type: "setContent", value, language }); }
  setLanguage(language: string): void { this.post({ type: "setLanguage", language }); }
  setTheme(name?: string, themeData?: unknown): void { this.post({ type: "setTheme", name, themeData }); }
  updateOptions(options: Record<string, unknown>): void { this.post({ type: "updateOptions", options }); }
  layout(): void { this.post({ type: "layout" }); }
  focus(): void { this.post({ type: "focus" }); }
  format(): void { this.post({ type: "format" }); }
  revealLine(line: number): void { this.post({ type: "revealLine", line }); }
  setPosition(line: number, column = 1): void { this.post({ type: "setPosition", line, column }); }
  setReadOnly(value: boolean): void { this.post({ type: "readOnly", value }); }

  getContent(): Promise<string> {
    return this.request("getContent").then((d) => (typeof d === "string" ? d : ""));
  }

  search(query: string): Promise<number> {
    return this.request("search", { query }).then((d) => {
      const count = (d !== null && typeof d === "object") ? (d as Record<string, unknown>).count : undefined;
      return typeof count === "number" ? count : 0;
    });
  }

  private request(type: string, extra: Record<string, unknown> = {}): Promise<unknown> {
    const reqId = ++this.reqSeq;
    return new Promise((resolve) => {
      this.pending.set(reqId, resolve);
      this.post({ type, reqId, ...extra });
      window.setTimeout(() => { if (this.pending.delete(reqId)) resolve(undefined); }, 5000);
    });
  }

  isReady(): boolean { return this.ready; }

  dispose(): void {
    this.post({ type: "dispose" });
    window.removeEventListener("message", this.listener);
    this.iframe.remove();
    unregisterEditor(this);
  }
}
