import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { askDialog } from "../core/ask-dialog";
import type { HTMLSelectionTarget } from "./html-viewer-context-menu";
import { isRecord } from "../../../../../packages/app-frame-kit/src/protocol";
import { newFeedbackId } from "../../../../../packages/app-frame-kit/src/feedback";
import "./html-viewer.css";

interface ProjectFolder {
  path?: string;
  folder_path?: string;
  folder_type?: string;
}

interface HTMLViewerContextMenuHandler {
  show(x: number, y: number, html: string, target: HTMLSelectionTarget): void;
}

export class HTMLViewer {
  private container: HTMLElement | null = null;
  private originalHTML = "";
  private iframe: HTMLIFrameElement | null = null;
  private previewUrl: string | null = null;
  currentFile = "";
  private contextMenuHandler: HTMLViewerContextMenuHandler | null = null;
  private securityLevel = 1;
  private messageListener: ((e: MessageEvent) => void) | null = null;
  private cspViolationCount = 0;
  private revision = newFeedbackId();
  private selecting = false;
  private destroyed = false;
  private lastExternalAnswer = 0;
  private readonly selectionKeyListener = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this.selecting || !this.frameShown()) return;
    event.preventDefault();
    event.stopPropagation();
    this.setSelecting(false);
  };

  private static readonly CDN_ALLOWLIST = [
    "https://unpkg.com",
    "https://cdn.jsdelivr.net",
    "https://cdnjs.cloudflare.com",
    "https://esm.sh",
    "https://cdn.tailwindcss.com",
  ].join(" ");

  private static readonly EXTERNAL_ASK_GAP_MS = 1000;
  private static readonly EXTERNAL_OPEN_HELD_MS = 500;
  private static readonly EXTERNAL_ADDRESS_SHOWN = 1024;

  sendToPrompt: ((text: string) => void) | null = null;
  copyText: ((text: string) => void) | null = null;
  onReloaded: ((content: string) => void) | null = null;

  async init(container: HTMLElement, htmlContent: string, filePath: string): Promise<void> {
    this.container = container;
    this.originalHTML = htmlContent;
    this.currentFile = filePath;
    window.addEventListener("keydown", this.selectionKeyListener, true);

    await this.loadSecurityLevel();
    await this.renderHTML();
    if (this.destroyed) return;

    if (window.HTMLViewerContextMenu) {
      this.contextMenuHandler = new window.HTMLViewerContextMenu(this);
      this.attachContextMenu();
    }
  }

  reviewSelection = (html: string, target: HTMLSelectionTarget): void => {
    window.visualFeedback?.open({ kind: "html", source: this.currentFile,
      revision: target.revision ?? this.revision, capturedAt: new Date().toISOString(),
      title: `<${target.tagName.toLowerCase()}>`, text: (target.textContent ?? "").slice(0,16_000),
      html: html.slice(0,16_000), rect: target.rect ?? null, image: null, coverage: "element" });
  };

  private setSelecting(value: boolean): void {
    this.selecting = value;
    this.container?.querySelector(".html-feedback-select")?.setAttribute("aria-pressed", String(value));
    this.iframe?.contentWindow?.postMessage({ type: "monolex-feedback-mode", enabled: value }, "*");
  }

  private async reloadFile(): Promise<void> {
    const path = this.currentFile;
    const button = this.container?.querySelector<HTMLButtonElement>(".html-reload-btn");
    if (button) button.disabled = true;
    try {
      const content = await invoke<string>("read_file", { path });
      if (this.destroyed || this.currentFile !== path) return;
      this.originalHTML = content;
      this.onReloaded?.(content);
      this.revision = newFeedbackId();
      this.selecting = false;
      await this.renderHTML();
    } catch (error) { window.showToast?.(`Could not reload this file: ${String(error)}`, "error"); }
    finally { if (button) button.disabled = false; }
  }

  private async loadSecurityLevel(): Promise<void> {
    const saved = parseInt(localStorage.getItem("htmlViewerSecurityLevel") || "1", 10);
    this.securityLevel = Number.isInteger(saved) && saved >= 0 && saved <= 4 ? saved : 1;
  }

  private async filterHTML(htmlContent: string): Promise<string> {
    if (this.securityLevel === 0) {
      return htmlContent.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");
    }

    if (this.securityLevel === 1) {
      return await this.filterSafeLevel(htmlContent);
    }

    if (this.securityLevel === 2) {
      return await this.filterModerateLevel(htmlContent);
    }

    if (this.securityLevel === 3) {
      return await this.filterAllProjectsLevel(htmlContent);
    }

    return htmlContent;
  }

  private async filterSafeLevel(htmlContent: string): Promise<string> {
    if (!window.getCurrentProjectId) return htmlContent;
    const projectId = await window.getCurrentProjectId();
    if (!projectId) return htmlContent;

    const folders = (await invoke("onit_db_get_project_folders", { projectId })) as ProjectFolder[];

    const mainFolder = folders.find((f) => f.folder_type === "project");
    if (!mainFolder) return htmlContent;

    const htmlDir = this.currentFile.substring(0, this.currentFile.lastIndexOf("/"));
    const normalizedHtmlDir = this.normalizePath(htmlDir);
    const normalizedMainFolder = this.normalizePath(mainFolder.path || mainFolder.folder_path || "");

    if (!normalizedHtmlDir.startsWith(normalizedMainFolder)) {
      return htmlContent;
    }

    const allowedBasePath = normalizedHtmlDir;
    const self = this;

    return htmlContent.replace(/<script[^>]+src\s*=\s*(?:["']([^"']+)["']|([^\s>"'\\][^\s>]*))[^>]*>[\s\S]*?<\/script>/gi, function (fullScriptTag, quotedPath, unquotedPath) {
      const relativePath = quotedPath !== undefined ? quotedPath : unquotedPath;
      if (relativePath.startsWith("data:") || relativePath.startsWith("http")) {
        return fullScriptTag;
      }

      const absolutePath = self.resolveAbsolutePath(relativePath, htmlDir);
      const isAllowed = absolutePath.startsWith(allowedBasePath + "/") || absolutePath === allowedBasePath;

      if (!isAllowed) {
        return "";
      }

      return fullScriptTag;
    });
  }

  private normalizePath(path: string): string {
    if (!path) return "";

    path = path.replace(/\\/g, "/");

    const isAbsolute = path.startsWith("/");
    const leadingSlash = isAbsolute ? "/" : "";

    if (!isAbsolute) {
      path = path.replace(/^\.\//, "");
    }

    const parts = path.split("/").filter((p) => p !== "");
    const resolved: string[] = [];

    for (const part of parts) {
      if (part === "." || part === "") {
        continue;
      } else if (part === "..") {
        if (resolved.length > 0 && resolved[resolved.length - 1] !== "..") {
          resolved.pop();
        } else if (!isAbsolute) {
          resolved.push("..");
        }
      } else {
        resolved.push(part);
      }
    }

    return leadingSlash + resolved.join("/");
  }

  private resolveAbsolutePath(relativePath: string, baseDir: string): string {
    if (!relativePath) return baseDir;

    if (relativePath.startsWith("/")) {
      return this.normalizePath(relativePath);
    }

    const normalizedBase = this.normalizePath(baseDir);
    const combined = normalizedBase + "/" + relativePath;
    return this.normalizePath(combined);
  }

  private async filterModerateLevel(htmlContent: string): Promise<string> {
    if (!window.getCurrentProjectId) return htmlContent;
    const projectId = await window.getCurrentProjectId();
    if (!projectId) return htmlContent;

    const folders = (await invoke("onit_db_get_project_folders", { projectId })) as ProjectFolder[];

    const htmlDir = this.currentFile.substring(0, this.currentFile.lastIndexOf("/"));
    const normalizedHtmlDir = this.normalizePath(htmlDir);

    const isInRegisteredFolder = folders.some((f) => normalizedHtmlDir.startsWith(this.normalizePath(f.path || f.folder_path || "")));

    if (!isInRegisteredFolder) {
      return htmlContent;
    }

    const allowedBasePath = normalizedHtmlDir;
    const self = this;

    return htmlContent.replace(/<script[^>]+src\s*=\s*(?:["']([^"']+)["']|([^\s>"'\\][^\s>]*))[^>]*>[\s\S]*?<\/script>/gi, function (fullScriptTag, quotedPath, unquotedPath) {
      const relativePath = quotedPath !== undefined ? quotedPath : unquotedPath;
      if (relativePath.startsWith("data:") || relativePath.startsWith("http")) {
        return fullScriptTag;
      }

      const absolutePath = self.resolveAbsolutePath(relativePath, htmlDir);
      const isAllowed = absolutePath.startsWith(allowedBasePath + "/") || absolutePath === allowedBasePath;

      if (!isAllowed) {
        return "";
      }

      return fullScriptTag;
    });
  }

  private async filterAllProjectsLevel(htmlContent: string): Promise<string> {
    if (!window.getCurrentProjectId) return htmlContent;
    const projectId = await window.getCurrentProjectId();
    if (!projectId) return htmlContent;

    const folders = (await invoke("onit_db_get_project_folders", { projectId })) as ProjectFolder[];

    const allowedPaths = folders.map((f) => this.normalizePath(f.path || f.folder_path || ""));
    const htmlDir = this.currentFile.substring(0, this.currentFile.lastIndexOf("/"));
    const self = this;

    return htmlContent.replace(/<script[^>]+src\s*=\s*(?:["']([^"']+)["']|([^\s>"'\\][^\s>]*))[^>]*>[\s\S]*?<\/script>/gi, function (fullScriptTag, quotedPath, unquotedPath) {
      const relativePath = quotedPath !== undefined ? quotedPath : unquotedPath;
      if (relativePath.startsWith("data:") || relativePath.startsWith("http")) {
        return fullScriptTag;
      }

      const absolutePath = self.resolveAbsolutePath(relativePath, htmlDir);
      const isAllowed = allowedPaths.some(function (allowedPath) {
        return absolutePath.startsWith(allowedPath + "/") || absolutePath === allowedPath;
      });

      if (!isAllowed) {
        return "";
      }

      return fullScriptTag;
    });
  }

  private generateCSP(): string {
    let scriptSrc = "'none'";
    let styleSrc = "'self' 'unsafe-inline'";
    let imgSrc = "data: file: 'self'";
    let fontSrc = "data: file: 'self'";
    let connectSrc = "'none'";
    let mediaSrc = "file: 'self'";

    if (this.securityLevel >= 1) {
      scriptSrc = "'self' 'unsafe-inline' blob:";
      styleSrc = "'self' 'unsafe-inline' blob:";
      imgSrc = "data: file: blob: 'self'";
      fontSrc = "data: file: blob: 'self'";
      connectSrc = "blob:";
      mediaSrc = "file: blob: 'self'";
    }

    if (this.securityLevel >= 4) {
      scriptSrc += " 'unsafe-eval' " + HTMLViewer.CDN_ALLOWLIST;
      styleSrc += " " + HTMLViewer.CDN_ALLOWLIST;
      fontSrc += " " + HTMLViewer.CDN_ALLOWLIST;
      connectSrc += " " + HTMLViewer.CDN_ALLOWLIST;
    }

    const cspPolicy = [
      "default-src 'none'",
      `script-src ${scriptSrc}`,
      `style-src ${styleSrc}`,
      `img-src ${imgSrc}`,
      `font-src ${fontSrc}`,
      `connect-src ${connectSrc}`,
      `media-src ${mediaSrc}`,
      "object-src 'none'",
      "frame-src 'none'",
      "child-src 'none'",
      "form-action 'none'",
      "base-uri 'none'",
    ].join("; ");

    return cspPolicy;
  }

  private injectCSP(htmlContent: string): string {
    const cspPolicy = this.generateCSP();
    const cspMetaTag = `<meta http-equiv="Content-Security-Policy" content="${cspPolicy}">`;
    const previewHead = `${cspMetaTag}\n<style data-monolex-canvas>:where(html) { color-scheme: light; background: Canvas; color: CanvasText; }</style>`;

    const contextMenuScript = `
<script>
var monolexSelecting = false;
document.addEventListener('pointerdown', function() { window.focus(); }, true);
window.addEventListener('message', function(e) {
    if(e.source === window.parent && e.data && e.data.type === 'monolex-feedback-mode') monolexSelecting = e.data.enabled === true;
});
function monolexCapture(e, direct) {
    var target = e.target;
    if (!(target instanceof Element)) return;
    var clone = target.cloneNode(true);
    clone.querySelectorAll('script,style,input,textarea,select,[contenteditable]').forEach(function(n){n.remove();});
    if (clone.matches('input,textarea,select,[contenteditable]')) clone.textContent = '[input omitted]';
    [clone].concat(Array.from(clone.querySelectorAll('*'))).forEach(function(n) {
      Array.from(n.attributes).forEach(function(a) { if (/^on|value|srcdoc|nonce|token|password/i.test(a.name)) n.removeAttribute(a.name); });
    });
    var r = target.getBoundingClientRect();
    window.parent.postMessage({type:'html-viewer-contextmenu',x:e.clientX,y:e.clientY,
      html:clone.outerHTML.slice(0,16000),tagName:target.tagName,className:typeof target.className==='string'?target.className.slice(0,512):'',
      text:clone.textContent.slice(0,16000),revision:'${this.revision}',direct:direct,
      rect:{x:r.x,y:r.y,width:r.width,height:r.height}},'*');
}
document.addEventListener('click', function(e) {
    if (!monolexSelecting) return;
    e.preventDefault(); e.stopImmediatePropagation(); monolexSelecting=false; monolexCapture(e,true);
},true);
['pointerdown','pointerup','mousedown','mouseup'].forEach(function(name){document.addEventListener(name,function(e){if(monolexSelecting){e.preventDefault();e.stopImmediatePropagation();}},true);});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&monolexSelecting){monolexSelecting=false;window.parent.postMessage({type:'html-feedback-cancel'},'*');}});
document.addEventListener('securitypolicyviolation', function(e) {
    window.parent.postMessage({
        type: 'html-viewer-csp-violation',
        violatedDirective: e.violatedDirective,
        blockedURI: e.blockedURI,
        sourceFile: e.sourceFile,
        lineNumber: e.lineNumber
    }, '*');
});

document.addEventListener('contextmenu', function(e) {
    e.preventDefault();
    monolexCapture(e,false);
});

document.addEventListener('click', function(e) {
    var target = e.target;
    while (target && target.tagName !== 'A') {
        target = target.parentElement;
    }
    if (target && target.href) {
        var href = target.href;
        if (href.startsWith('http://') || href.startsWith('https://')) {
            e.preventDefault();
            window.parent.postMessage({
                type: 'html-viewer-open-external',
                url: href
            }, '*');
        }
    }
});
</script>`;

    let result: string;
    if (htmlContent.match(/<head[^>]*>/i)) {
      result = htmlContent.replace(/(<head[^>]*>)/i, `$1\n${previewHead}`);
    } else if (htmlContent.match(/<html[^>]*>/i)) {
      result = htmlContent.replace(/(<html[^>]*>)/i, `$1\n<head>\n${previewHead}\n</head>`);
    } else {
      result = `<head>\n${previewHead}\n</head>\n${htmlContent}`;
    }

    if (result.match(/<\/body>/i)) {
      result = result.replace(/(<\/body>)/i, `${contextMenuScript}\n$1`);
    } else {
      result = result + contextMenuScript;
    }

    return result;
  }

  private escapeHtml(str: string): string {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  private async renderHTML(): Promise<void> {
    if (!this.container) return;

    try {
      const fileName = this.currentFile.split("/").pop();

      const headerHTML = `
        <div class="code-file-viewer html-file-viewer">
          <div class="file-header ui-bar ui-bar--view-head" title="${this.escapeHtml(fileName || "")}">
            <div class="file-actions">
              <label class="zoom-level-label ui-bar__label">
                Zoom:
                <select class="html-zoom-select ui-field ui-field--small ui-select" id="html-zoom-level">
                  <option value="0.2">20%</option>
                  <option value="0.3">30%</option>
                  <option value="0.4">40%</option>
                  <option value="0.5">50%</option>
                  <option value="0.6">60%</option>
                  <option value="0.7">70%</option>
                  <option value="0.8">80%</option>
                  <option value="0.9">90%</option>
                  <option value="1" selected>100%</option>
                  <option value="1.1">110%</option>
                  <option value="1.2">120%</option>
                </select>
              </label>
              <span class="html-viewer-csp-warning ui-state-word" data-tone="warning" id="html-viewer-csp-warning" hidden title="">CSP</span>
              <label class="security-level-label ui-bar__label">
                Security:
                <select class="html-security-select ui-field ui-field--small ui-select" id="html-security-level">
                  <option value="0">HTML Only</option>
                  <option value="1" selected>Safe</option>
                  <option value="2">Moderate</option>
                  <option value="3">All Projects</option>
                  <option value="4">Dangerous</option>
                </select>
              </label>
              <button class="html-reload-btn ui-button ui-button--quiet ui-button--small">Reload</button>
              <button type="button" class="html-feedback-select ui-button ui-button--quiet ui-button--small" aria-pressed="false">Select for feedback</button>
            </div>
          </div>
          <div class="file-content html-content" id="html-iframe-container">
          </div>
        </div>
      `;

      this.container.innerHTML = headerHTML;
      this.cspViolationCount = 0;
      this.selecting = false;

      const select = this.container.querySelector("#html-security-level") as HTMLSelectElement;
      select.value = String(this.securityLevel);

      const iframeContainer = this.container.querySelector("#html-iframe-container");

      const iframe = document.createElement("iframe");
      this.iframe = iframe;

      if (this.securityLevel === 0) {
        iframe.setAttribute("sandbox", "");
      } else {
        iframe.setAttribute("sandbox", "allow-scripts");
      }

      iframe.style.cssText = `
        width: 100%;
        height: 100%;
        border: none;
        background: Canvas;
        color-scheme: light;
      `;

      iframeContainer?.appendChild(iframe);

      const filteredHTML = await this.filterHTML(this.originalHTML);
      const protectedHTML = this.injectCSP(filteredHTML);

      const previewUrl = await invoke<string>("html_preview_open", { html: protectedHTML, policy: this.generateCSP() });
      if (this.destroyed || this.iframe !== iframe) {
        this.closePreview(previewUrl);
        return;
      }
      if (this.previewUrl) this.closePreview(this.previewUrl);
      this.previewUrl = previewUrl;
      iframe.src = previewUrl;

      this.attachHeaderHandlers();
    } catch (error) {
      if (this.destroyed) return;
      const msg = error instanceof Error ? error.message : String(error);
      if (this.container) {
        this.container.innerHTML = `
          <div class="code-file-viewer html-file-viewer">
            <div class="html-viewer-error ui-notice">
              <h3 class="ui-notice__title">Failed to render HTML</h3>
              <p>${this.escapeHtml(msg)}</p>
              <button class="ui-button" data-action="reload-page">Reload Page</button>
            </div>
          </div>
        `;
        this.container.querySelector('[data-action="reload-page"]')?.addEventListener("click", () => location.reload());
      }
    }
  }

  private closePreview(url: string): void {
    void invoke("html_preview_close", { url }).catch(() => undefined);
  }

  private attachHeaderHandlers(): void {
    if (!this.container) return;
    const self = this;

    const zoomSelect = this.container.querySelector("#html-zoom-level") as HTMLSelectElement | null;
    if (zoomSelect) {
      const savedZoom = localStorage.getItem("htmlViewerZoom") || "1";
      zoomSelect.value = savedZoom;
      this.applyZoom(parseFloat(savedZoom));

      zoomSelect.addEventListener("change", function () {
        const zoom = parseFloat(this.value);
        localStorage.setItem("htmlViewerZoom", this.value);
        self.applyZoom(zoom);
      });
    }

    const select = this.container.querySelector("#html-security-level") as HTMLSelectElement | null;
    if (select) {
      select.addEventListener("change", async function () {
        const newLevel = parseInt(this.value);
        self.securityLevel = newLevel;

        localStorage.setItem("htmlViewerSecurityLevel", String(newLevel));

        await self.renderHTML();
      });
    }

    const reloadBtn = this.container.querySelector(".html-reload-btn");
    if (reloadBtn) {
      reloadBtn.addEventListener("click", async function () {
        await self.reloadFile();
      });
    }
    const selection = this.container.querySelector<HTMLButtonElement>(".html-feedback-select");
    if (selection) {
      selection.disabled = this.securityLevel === 0 || !window.visualFeedback;
      selection.title = this.securityLevel === 0 ? "Element selection is unavailable in HTML Only mode." : "Select an element without activating it.";
      selection.addEventListener("click", () => this.setSelecting(!this.selecting));
    }
  }

  private applyZoom(zoom: number): void {
    if (this.iframe) {
      this.iframe.style.transform = `scale(${zoom})`;
      this.iframe.style.transformOrigin = "top left";
      this.iframe.style.width = `${100 / zoom}%`;
      this.iframe.style.height = `${100 / zoom}%`;
    }
  }

  private reportCspViolation(directive: string, blockedUri: string): void {
    this.cspViolationCount += 1;
    const badge = this.container?.querySelector("#html-viewer-csp-warning") as HTMLElement | null;
    if (!badge) return;
    badge.hidden = false;
    badge.title = `CSP blocked ${this.cspViolationCount} resource(s). Last: ${directive} -> ${blockedUri}`;
  }

  private personInFrame(): boolean {
    const activation = navigator.userActivation;
    return this.frameShown() && document.activeElement === this.iframe && (!activation || activation.isActive);
  }

  private frameShown(): boolean {
    const frame = this.iframe;
    if (!frame?.isConnected) return false;
    if (typeof frame.checkVisibility === "function") {
      return frame.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true });
    }
    return getComputedStyle(frame).visibility !== "hidden";
  }

  private async askToOpenExternal(url: string): Promise<void> {
    if (!this.personInFrame() || Date.now() - this.lastExternalAnswer < HTMLViewer.EXTERNAL_ASK_GAP_MS) {
      this.reportCspViolation("a link opened without a click", url);
      return;
    }
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return;
    }
    if (target.protocol !== "http:" && target.protocol !== "https:") return;
    if (target.username || target.password) {
      this.reportCspViolation("a link with a name before its host", url);
      return;
    }
    const address = target.toString();
    const answer = await askDialog<"open" | "cancel">({
      title: `Open ${target.host} in your browser?`,
      message: address.length > HTMLViewer.EXTERNAL_ADDRESS_SHOWN ? `${address.slice(0, HTMLViewer.EXTERNAL_ADDRESS_SHOWN)}…` : address,
      choices: [{ label: "Cancel", value: "cancel" }, { label: "Open", value: "open", tone: "primary" }],
      dismiss: "cancel",
      initial: "cancel",
      holdOthersMs: HTMLViewer.EXTERNAL_OPEN_HELD_MS,
    });
    this.lastExternalAnswer = Date.now();
    if (answer !== "open") return;
    try {
      await openUrl(address);
    } catch (error) {
      window.showToast?.(`Could not open this link: ${String(error)}`, "error");
    }
  }

  private attachContextMenu(): void {
    const self = this;

    this.messageListener = function (e: MessageEvent) {
      if (e.source !== self.iframe?.contentWindow) return;

      const data: unknown = e.data;
      if (!isRecord(data)) return;
      if (data.type === "html-feedback-cancel") self.setSelecting(false);

      if (data?.type === "html-viewer-contextmenu") {
        if (!self.personInFrame()) return;
        const iframeRect = self.iframe?.getBoundingClientRect();
        if (!iframeRect) return;

        if (typeof data.html !== "string" || data.html.length > 16_000
          || typeof data.tagName !== "string" || !/^[a-zA-Z][a-zA-Z0-9:-]{0,63}$/.test(data.tagName)
          || typeof data.x !== "number" || typeof data.y !== "number" || !Number.isFinite(data.x) || !Number.isFinite(data.y)
          || data.revision !== self.revision) return;
        const r = data.rect;
        const rect = isRecord(r) && typeof r.x === "number" && typeof r.y === "number" && typeof r.width === "number" && typeof r.height === "number"
          && [r.x,r.y,r.width,r.height].every(Number.isFinite) ? { x:r.x,y:r.y,width:r.width,height:r.height } : null;
        const target: HTMLSelectionTarget = { tagName: data.tagName,
          className: typeof data.className === "string" ? data.className.slice(0,512) : "",
          textContent: typeof data.text === "string" ? data.text.slice(0,16_000) : "", revision: self.revision, rect };
        if (data.direct === true) {
          if (!self.selecting) return;
          self.setSelecting(false);
          self.reviewSelection(data.html,target);
        } else {
          const frameWidth = self.iframe?.offsetWidth ?? 0;
          const scale = frameWidth > 0 ? iframeRect.width / frameWidth : 1;
          const x = iframeRect.left + Math.min(Math.max(data.x * scale, 0), iframeRect.width);
          const y = iframeRect.top + Math.min(Math.max(data.y * scale, 0), iframeRect.height);
          self.contextMenuHandler?.show(x, y, data.html, target);
        }
      }

      if (data?.type === "html-viewer-csp-violation" && typeof data.violatedDirective === "string") {
        self.reportCspViolation(data.violatedDirective, typeof data.blockedURI === "string" ? data.blockedURI : "");
      }

      if (data?.type === "html-viewer-open-external" && typeof data.url === "string") {
        void self.askToOpenExternal(data.url);
      }
    };

    window.addEventListener("message", this.messageListener);
  }

  destroy(): void {
    window.removeEventListener("keydown", this.selectionKeyListener, true);
    this.destroyed = true;
    if (this.previewUrl) {
      this.closePreview(this.previewUrl);
      this.previewUrl = null;
    }
    if (this.messageListener) {
      window.removeEventListener("message", this.messageListener);
      this.messageListener = null;
    }
  }
}

export default HTMLViewer;

window.HTMLViewer = HTMLViewer;
