import { invoke } from "@tauri-apps/api/core";
import { LogicalPosition, LogicalSize } from "@tauri-apps/api/dpi";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { Webview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowLeft, ArrowRight, createElement, ExternalLink, RotateCw, type IconNode } from "lucide";
import { getContentViewerFactory } from "../plugin-api/content-viewer";
import { newFeedbackId, normalizePreviewUrl } from "../../../../../packages/app-frame-kit/src/feedback";
import { isRecord } from "../../../../../packages/app-frame-kit/src/protocol";

let webviewSeq = 0;

const BLOCKED_DOMAINS = [
  "accounts.google.com",
  "mail.google.com",
  "drive.google.com",
  "docs.google.com",
  "calendar.google.com",
  "meet.google.com",
  "myaccount.google.com",
];

interface MDTabInfo {
  id: string;
  viewerType?: string;
}

interface MDTabManagerLike {
  activeTabId?: string | null;
  createTab: (
    filePath?: string,
    skipActivate?: boolean,
    mode?: "viewer" | "editor",
    viewerType?: string,
    into?: number | null
  ) => string | null;
  setKeyOf?: (tabId: string) => number | null | undefined;
  isInActiveSet?: (tabId: string) => boolean;
  getTabContainer?: (tabId: string) => HTMLElement | null;
  setTabViewerType: (tabId: string | null, viewerType: string) => boolean;
  setTabTitle: (tabId: string | null, title: string) => boolean;
  getTabByViewerType: (viewerType: string) => MDTabInfo | null;
  activateTab: (tabId: string) => boolean;
  getActiveContainer: () => HTMLElement | null;
  getActiveTabInfo?: () => MDTabInfo | null;
  updateTabPath?: (tabId: string | null, filePath: string) => boolean;
}

type WebViewerWindow = Window & {
  nativeMdViewer?: { tabManager?: unknown };
  layoutManager?: { setVariableMdHidden?: (hidden: boolean) => void };
  webViewerTab?: WebViewerTabManager;
  WebViewer?: typeof WebViewer;
};

type Bounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export class WebViewer {
  private container: HTMLElement | null = null;
  private viewportEl: HTMLElement | null = null;
  private urlInput: HTMLInputElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private currentUrl = "";
  private webview: Webview | null = null;
  private creating: Promise<boolean> = Promise.resolve(false);
  private webviewCreationDeferred = false;
  private lastBoundsKey: string | null = null;
  private boundsSyncErrorLogged = false;
  private readonly windowLabel: string;
  private readonly webviewLabelBase: string;
  private history: string[] = [];
  private historyIndex = -1;
  private unlistenSelection: UnlistenFn | null = null;
  private unlistenCookieBridge: UnlistenFn | null = null;
  private unlistenBlockedNav: UnlistenFn | null = null;

  private readonly onWindowResize = () => {
    void this.syncEmbeddedWebviewBounds();
  };

  constructor(
    private onUrlChange: (url: string) => void = () => {},
    private onNavigationStateChange: () => void = () => {}
  ) {
    const windowLabel = getCurrentWindow().label;
    this.windowLabel = windowLabel;
    const safeWindowLabel = windowLabel.replace(/[^a-zA-Z0-9\-/:_]/g, "_");
    this.webviewLabelBase = `web-tab-${safeWindowLabel}`;
  }

  init(container: HTMLElement): void {
    if (this.container === container) {
      return;
    }

    this.teardownObservers();
    this.container = container;
    this.render();
    this.bindEvents();
    this.setupObservers();
    this.setupSelectionListener();
    this.setupCookieBridgeListener();
    this.setupBlockedNavListener();
  }

  getCurrentUrl(): string {
    return this.currentUrl;
  }

  focusAddress(): void {
    this.urlInput?.focus();
  }

  deferWebviewCreation(): void {
    this.webviewCreationDeferred = true;
  }

  async ensureWindowOpen(): Promise<boolean> {
    if (!this.webview && this.currentUrl === "") {
      return false;
    }

    if (this.history.length === 0) {
      this.pushHistory(this.currentUrl);
    }

    if (!this.webview && this.webviewCreationDeferred) {
      return false;
    }

    if (!this.webview) {
      const created = await this.createAndShowWebview(this.currentUrl);
      if (!created) {
        return false;
      }
    } else {
      await this.syncEmbeddedWebviewBounds();
      try {
        await invoke("webview_show", { label: this.webview.label });
        await this.webview.setFocus().catch(() => {});
      } catch (error) {
        const message = this.getErrorMessage(error).toLowerCase();
        if (message.includes("webview not found")) {
          const recreated = await this.createAndShowWebview(this.currentUrl);
          if (!recreated) {
            return false;
          }
        } else {

          return false;
        }
      }
    }

    this.onNavigationStateChange();
    return true;
  }

  async hide(): Promise<void> {
    if (!this.webview) return;
    try {
      await invoke("webview_hide", { label: this.webview.label });
    } catch {
    }
  }

  async closeWebview(): Promise<void> {
    await this.creating;
    if (!this.webview) return;
    const label = this.webview.label;
    this.webview = null;
    try {
      await invoke("webview_close", { label });
    } catch {
    }
  }

  async show(): Promise<void> {
    await this.ensureWindowOpen();
  }

  async destroy(): Promise<void> {
    await this.closeWebview();
  }

  getWebviewLabel(): string | null {
    return this.webview?.label ?? null;
  }

  async navigateAsPopup(url: string, sourceLabel: string): Promise<boolean> {
    const bounds = this.getContainerBounds();
    if (!bounds) return false;

    const previous = this.webview;
    const nextLabel = await this.allocateWebviewLabel();

    try {
      await invoke("webview_create_popup_browser", {
        windowLabel: this.windowLabel,
        label: nextLabel,
        url,
        sourceLabel,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      });

      const webview = await this.waitForWebviewByLabel(nextLabel);
      this.webview = webview;
      this.lastBoundsKey = null;
      this.currentUrl = url;
      await this.syncEmbeddedWebviewBounds();
      await invoke("webview_show", { label: nextLabel });
      await webview.setFocus().catch(() => {});

      if (previous) {
        try {
          await previous.close();
        } catch {
        }
      }

      return true;
    } catch (error) {
      console.error("[web-viewer] failed to create popup webview:", error);
      return false;
    }
  }

  async navigate(rawInput: string, addToHistory: boolean = true): Promise<string | null> {
    const normalizedUrl = this.normalizeUrl(rawInput);
    if (!normalizedUrl) {
      return null;
    }

    if (this.isBlockedUrl(normalizedUrl)) {
      this.showBlockedMessage(normalizedUrl);
      return null;
    }

    this.currentUrl = normalizedUrl;
    this.webviewCreationDeferred = false;
    if (this.urlInput) {
      this.urlInput.value = normalizedUrl;
    }

    if (addToHistory) {
      this.pushHistory(normalizedUrl);
    }

    const created = await this.createAndShowWebview(normalizedUrl);
    if (!created) {
      return null;
    }

    this.onUrlChange(normalizedUrl);
    this.onNavigationStateChange();
    return normalizedUrl;
  }

  async goBack(): Promise<void> {
    if (this.historyIndex <= 0) {
      return;
    }

    this.historyIndex -= 1;
    const url = this.history[this.historyIndex];
    await this.navigate(url, false);
  }

  async goForward(): Promise<void> {
    if (this.historyIndex < 0 || this.historyIndex >= this.history.length - 1) {
      return;
    }

    this.historyIndex += 1;
    const url = this.history[this.historyIndex];
    await this.navigate(url, false);
  }

  async reload(): Promise<void> {
    if (this.currentUrl === "") return;
    await this.navigate(this.currentUrl, false);
  }

  private render(): void {
    if (!this.container) return;

    this.container.innerHTML = `
      <div class="web-viewer-root">
        <div class="web-viewer-toolbar ui-bar">
          <button type="button" class="web-viewer-btn ui-icon-button" data-action="back" title="Back" aria-label="Back"></button>
          <button type="button" class="web-viewer-btn ui-icon-button" data-action="forward" title="Forward" aria-label="Forward"></button>
          <button type="button" class="web-viewer-btn ui-icon-button" data-action="reload" title="Reload" aria-label="Reload"></button>
          <input type="text" class="web-viewer-url ui-field ui-field--search" placeholder="Search or enter address" aria-label="Address" />
          <button type="button" class="web-viewer-btn web-viewer-btn--text ui-button ui-button--quiet" data-action="agent" title="Open this URL in Chrome to work with your agent; page inputs are not transferred">Work with agent</button>
          <button type="button" class="web-viewer-btn ui-icon-button" data-action="external" title="Open in the Default Browser" aria-label="Open in the Default Browser"></button>
          <details class="web-viewer-options"><summary class="ui-button ui-button--quiet">Options</summary>
            <button type="button" class="web-viewer-btn web-viewer-btn--text ui-button ui-button--quiet" data-action="syncCookies" title="Open Chrome to sign in and use the existing extension bridge">Chrome login…</button>
            <button type="button" class="web-viewer-btn web-viewer-btn--text ui-button ui-button--quiet" data-action="open" title="Open the embedded WebView again, if it closed">Reopen preview</button>
          </details>
        </div>
        <div class="web-viewer-note">
          Open a website or local server. Select page text to leave feedback, or work with your agent in Chrome.
        </div>
      </div>
    `;

    const toolbarIcons: Record<string, IconNode> = {
      back: ArrowLeft,
      forward: ArrowRight,
      reload: RotateCw,
      external: ExternalLink,
    };
    for (const [action, node] of Object.entries(toolbarIcons)) {
      const button = this.container.querySelector<HTMLButtonElement>(`.web-viewer-btn[data-action="${action}"]`);
      const icon = createElement(node);
      icon.setAttribute("width", "16");
      icon.setAttribute("height", "16");
      icon.setAttribute("stroke-width", "1.75");
      icon.setAttribute("aria-hidden", "true");
      button?.replaceChildren(icon);
    }

    this.urlInput = this.container.querySelector(".web-viewer-url");
    this.viewportEl = this.container.querySelector(".web-viewer-note");
    if (this.urlInput) {
      this.urlInput.value = this.getCurrentUrl();
    }
  }

  private bindEvents(): void {
    if (!this.container || !this.urlInput) return;

    const openButton = this.container.querySelector(
      '[data-action="open"]'
    ) as HTMLButtonElement | null;
    const backButton = this.container.querySelector(
      '[data-action="back"]'
    ) as HTMLButtonElement | null;
    const forwardButton = this.container.querySelector(
      '[data-action="forward"]'
    ) as HTMLButtonElement | null;
    const reloadButton = this.container.querySelector(
      '[data-action="reload"]'
    ) as HTMLButtonElement | null;
    const externalButton = this.container.querySelector(
      '[data-action="external"]'
    ) as HTMLButtonElement | null;
    const agentButton = this.container.querySelector(
      '[data-action="agent"]'
    ) as HTMLButtonElement | null;

    openButton?.addEventListener("click", () => {
      void this.ensureWindowOpen();
    });

    this.urlInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.navigate(this.urlInput?.value || "", true);
      }
    });

    backButton?.addEventListener("click", () => {
      void this.goBack();
    });
    forwardButton?.addEventListener("click", () => {
      void this.goForward();
    });
    reloadButton?.addEventListener("click", () => {
      void this.reload();
    });
    externalButton?.addEventListener("click", async () => {
      if (!this.currentUrl) return;
      await this.openExternalBrowser(this.currentUrl);
    });
    agentButton?.addEventListener("click", () => {
      if (!this.currentUrl) return;
      window.dispatchEvent(new CustomEvent("monolex-ui-package-open", {
        detail: { package: "monosurf", contribution: "browser", input: { url: this.currentUrl } },
      }));
    });

    const syncCookiesButton = this.container.querySelector(
      '[data-action="syncCookies"]'
    ) as HTMLButtonElement | null;
    syncCookiesButton?.addEventListener("click", () => {
      void this.syncCookiesFromBridge();
    });

  }

  private setupObservers(): void {
    if (!this.container) return;

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.webview && this.currentUrl !== "" && !this.webviewCreationDeferred) {
        void this.ensureWindowOpen();
        return;
      }
      void this.syncEmbeddedWebviewBounds();
    });
    this.resizeObserver.observe(this.container);
    if (this.viewportEl) {
      this.resizeObserver.observe(this.viewportEl);
    }
    window.addEventListener("resize", this.onWindowResize);
  }

  private setupSelectionListener(): void {
    if (this.unlistenSelection) return;
    listen<unknown>("webview-selection", async (event) => {
      const data = event.payload;
      const view = this.webview;
      if (!view || !isRecord(data) || data.label !== view.label || typeof data.text !== "string" || typeof data.url !== "string") return;
      const text = data.text.slice(0,16_000);
      if (!text) return;
      if (data.intent === "feedback" && window.visualFeedback) {
        const label = view.label;
        try { await invoke("webview_hide", { label }); }
        catch { return; }
        window.visualFeedback.open({ kind: "web", source: data.url, revision: `capture:${newFeedbackId()}`,
          capturedAt: new Date().toISOString(), title: "Selected page text", text, html: "", rect: null, image: null, coverage: "text" }, () => {
            if (this.webview?.label === label) void invoke("webview_show", { label });
          });
        return;
      }
      const win = window as WebViewerWindow & {
        PromptUtils?: { insertTextAtCursor(text: string, options?: Record<string, unknown>): void };
      };
      if (win.PromptUtils?.insertTextAtCursor) {
        console.log("[web-viewer] calling PromptUtils.insertTextAtCursor");
        win.PromptUtils.insertTextAtCursor(text);
      } else {
        console.warn("[web-viewer] PromptUtils not found, inserting directly");
        const promptBox = document.getElementById("promptBox") as HTMLTextAreaElement | null;
        if (promptBox) {
          promptBox.value = promptBox.value ? promptBox.value + "\n" + text : text;
          promptBox.focus();
          promptBox.setSelectionRange(promptBox.value.length, promptBox.value.length);
        }
      }
    }).then((unlisten) => {
      this.unlistenSelection = unlisten;
    }).catch(() => {});
  }

  private setupCookieBridgeListener(): void {
    if (this.unlistenCookieBridge) return;
    listen<{ url: string; cookies: Array<Record<string, unknown>>; count: number }>(
      "cookie-bridge-inject",
      (event) => {
        const { url, cookies, count } = event.payload;
        console.log(`[web-viewer] cookie-bridge-inject: ${count} cookies for ${url}`);
        if (!this.webview || !cookies || count === 0) return;
        const label = this.webview.label;
        invoke("webview_inject_cookies", { label, cookies })
          .then((injected) => {
            console.log(`[web-viewer] injected ${injected} cookies into ${label}`);
            void this.reload();
          })
          .catch((err) => {
            console.error("[web-viewer] cookie injection failed:", err);
          });
      }
    )
      .then((unlisten) => {
        this.unlistenCookieBridge = unlisten;
      })
      .catch(() => {});
  }

  private teardownCookieBridgeListener(): void {
    if (this.unlistenCookieBridge) {
      this.unlistenCookieBridge();
      this.unlistenCookieBridge = null;
    }
  }

  private setupBlockedNavListener(): void {
    if (this.unlistenBlockedNav) return;
    listen<string>("blocked-navigation", (event) => {
      const url = event.payload;
      console.warn(`[web-viewer] blocked navigation, opening externally: ${url}`);
      void this.openExternalBrowser(url);
    })
      .then((unlisten) => {
        this.unlistenBlockedNav = unlisten;
      })
      .catch(() => {});
  }

  private teardownBlockedNavListener(): void {
    if (this.unlistenBlockedNav) {
      this.unlistenBlockedNav();
      this.unlistenBlockedNav = null;
    }
  }

  private async syncCookiesFromBridge(): Promise<void> {
    if (!this.webview) {
      console.warn("[web-viewer] no webview to sync cookies to");
      return;
    }
    if (this.currentUrl !== "") await this.openExternalBrowser(this.currentUrl);
  }

  private teardownSelectionListener(): void {
    if (this.unlistenSelection) {
      this.unlistenSelection();
      this.unlistenSelection = null;
    }
  }

  private teardownObservers(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener("resize", this.onWindowResize);
    this.teardownSelectionListener();
    this.teardownCookieBridgeListener();
    this.teardownBlockedNavListener();
  }

  private createAndShowWebview(url: string): Promise<boolean> {
    const created = this.creating.then(() => this.createAndShowWebviewNow(url));
    this.creating = created.catch(() => false);
    return created;
  }

  private async createAndShowWebviewNow(url: string): Promise<boolean> {
    const bounds = this.getContainerBounds();
    if (!bounds) {
      return false;
    }

    const previous = this.webview;
    const nextLabel = await this.allocateWebviewLabel();

    try {
      await invoke("webview_create_embedded_browser", {
        windowLabel: this.windowLabel,
        label: nextLabel,
        url,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      });

      const webview = await this.waitForWebviewByLabel(nextLabel);
      this.webview = webview;
      this.lastBoundsKey = null;
      await this.syncEmbeddedWebviewBounds();
      await invoke("webview_show", { label: nextLabel });
      await webview.setFocus().catch(() => {});

      if (previous) {
        try {
          await previous.close();
        } catch (error) {
          console.warn("[web-viewer] failed to close previous webview:", error);
        }
      }

      return true;
    } catch (error) {
      const reason = this.getErrorMessage(error);
      console.error("[web-viewer] failed to create embedded webview:", error, reason);
      return false;
    }
  }

  private async waitForWebviewByLabel(label: string): Promise<Webview> {
    const timeoutMs = 5000;
    const pollMs = 50;
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      const found = await Webview.getByLabel(label);
      if (found) {
        return found;
      }
      await this.sleep(pollMs);
    }

    throw new Error("webview not found (creation timeout)");
  }

  private async allocateWebviewLabel(): Promise<string> {
    for (let i = 0; i < 32; i += 1) {
      const candidate = `${this.webviewLabelBase}-${++webviewSeq}`;
      const existing = await Webview.getByLabel(candidate);
      if (!existing) {
        return candidate;
      }
      try {
        await existing.close();
      } catch {
      }
    }

    return `${this.webviewLabelBase}-${Date.now()}`;
  }

  private async syncEmbeddedWebviewBounds(): Promise<void> {
    if (!this.webview) return;
    const bounds = this.getContainerBounds();
    if (!bounds) return;

    const key = `${bounds.x}:${bounds.y}:${bounds.width}:${bounds.height}`;
    if (key === this.lastBoundsKey) {
      return;
    }

    try {
      await this.webview.setPosition(new LogicalPosition(bounds.x, bounds.y));
      await this.webview.setSize(new LogicalSize(bounds.width, bounds.height));
      this.lastBoundsKey = key;
    } catch (error) {
      if (!this.boundsSyncErrorLogged) {
        this.boundsSyncErrorLogged = true;
        console.error("[web-viewer] bounds sync failed:", this.getErrorMessage(error));
      }
    }
  }

  private getContainerBounds(): Bounds | null {
    const target = this.viewportEl || this.container;
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;

    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const x = Math.max(0, Math.round(rect.left));
    const y = Math.max(0, Math.round(rect.top));

    if (!Number.isFinite(width) || !Number.isFinite(height)) {
      return null;
    }

    return { x, y, width, height };
  }

  private isBlockedUrl(url: string): boolean {
    try {
      const hostname = new URL(url).hostname;
      return BLOCKED_DOMAINS.some((d) => hostname === d || hostname.endsWith("." + d));
    } catch {
      return false;
    }
  }

  private showBlockedMessage(url: string): void {
    let hostname = "";
    try {
      hostname = new URL(url).hostname;
    } catch {
      hostname = url;
    }
    if (this.viewportEl) {
      this.viewportEl.innerHTML = `
        <div class="web-viewer-blocked" role="status">
          <div class="web-viewer-blocked__host"></div>
          <div>This site blocks sign-in from embedded browsers.</div>
          <div class="web-viewer-blocked__hint">Use the Cookie Bridge instead:</div>
          <ol class="web-viewer-blocked__steps">
            <li>Log in on Chrome or Firefox</li>
            <li>Click Monolex extension → Sync</li>
            <li>Return here and open the site</li>
          </ol>
        </div>
      `;
      const host = this.viewportEl.querySelector('.web-viewer-blocked__host');
      if (host) host.textContent = hostname;
    }
  }

  private pushHistory(url: string): void {
    if (this.historyIndex >= 0 && this.history[this.historyIndex] === url) {
      return;
    }

    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }

    this.history.push(url);
    this.historyIndex = this.history.length - 1;
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    if (typeof error === "string") {
      return error;
    }
    try {
      return JSON.stringify(error);
    } catch {
      return "Unknown error";
    }
  }

  private async openExternalBrowser(url: string): Promise<boolean> {
    try {
      await openUrl(url);
      return true;
    } catch {
      return false;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  private normalizeUrl(rawInput: string): string | null {
    const value = rawInput.trim();
    if (!value) return null;

    if (value.includes(" ") && !/^[a-z][a-z0-9+.-]*:/i.test(value)) {
      return `https://duckduckgo.com/?q=${encodeURIComponent(value)}`;
    }
    return normalizePreviewUrl(value);
  }
}

export class WebViewerTabManager {
  private viewers = new Map<string, WebViewer>();
  private bindingsRegistered = false;

  async openWebTab(initialUrl?: string, options: { readonly restoring?: boolean } = {}): Promise<string | null> {
    this.ensureBindings();

    const tabManager = this.getTabManager();
    if (!tabManager) return null;

    const win = window as WebViewerWindow;
    if (options.restoring !== true) win.layoutManager?.setVariableMdHidden?.(false);

    let tab = tabManager.getTabByViewerType("web");
    let tabId = tab?.id || null;

    if (tabId) {
      tabManager.activateTab(tabId);
    } else {
      tabId = tabManager.createTab("web://browser", false, "viewer", "web");
      if (!tabId) return null;
      tabManager.setTabViewerType(tabId, "web");
      tabManager.updateTabPath?.(tabId, "web://browser");
    }

    const container = tabManager.getActiveContainer();
    if (!container) return tabId;

    let viewer = this.viewers.get(tabId);
    if (!viewer) {
      const onUrlChange = (url: string) => {
        tabManager.setTabTitle(tabId, this.getTabTitle(url));
      };
      const factory = getContentViewerFactory("web");
      const created = factory ? factory({ onUrlChange }) : new WebViewer(onUrlChange);
      viewer = created instanceof WebViewer ? created : new WebViewer(onUrlChange);
      this.viewers.set(tabId, viewer);
    }

    viewer.init(container);

    if (initialUrl) {
      await viewer.navigate(initialUrl, true);
    } else {
      await viewer.ensureWindowOpen();
      if (viewer.getCurrentUrl() === "") viewer.focusAddress();
    }

    const current = viewer.getCurrentUrl();
    tabManager.setTabTitle(tabId, this.getTabTitle(current));
    tabManager.setTabViewerType(tabId, "web");
    return tabId;
  }

  isWebTabActive(): boolean {
    const tabManager = this.getTabManager();
    if (!tabManager) return false;

    const activeTab = tabManager.getActiveTabInfo?.();
    if (activeTab) {
      return activeTab.viewerType === "web";
    }

    const webTab = tabManager.getTabByViewerType("web");
    if (!webTab) return false;
    return tabManager.activeTabId === webTab.id;
  }

  goBack(): void {
    const viewer = this.getCurrentWebViewer();
    if (viewer) {
      void viewer.goBack();
    }
  }

  goForward(): void {
    const viewer = this.getCurrentWebViewer();
    if (viewer) {
      void viewer.goForward();
    }
  }

  reload(): void {
    const viewer = this.getCurrentWebViewer();
    if (viewer) {
      void viewer.reload();
    }
  }

  async navigateActiveTab(url: string): Promise<boolean> {
    const tabId = await this.openWebTab(url);
    return tabId !== null;
  }

  private popupSourceMap = new Map<string, string>();

  async openPopupTab(url: string, sourceLabel: string): Promise<string | null> {
    this.ensureBindings();

    const tabManager = this.getTabManager();
    if (!tabManager) return null;

    const win = window as WebViewerWindow;

    let opener: number | null | undefined;
    for (const [openerTabId, viewer] of this.viewers) {
      if (viewer.getWebviewLabel() === sourceLabel) opener = tabManager.setKeyOf?.(openerTabId);
    }
    const tabId = tabManager.createTab(url, false, "viewer", "web", opener);
    if (!tabId) return null;
    tabManager.setTabTitle(tabId, "Sign In");
    tabManager.setTabViewerType(tabId, "web");
    const inFront = tabManager.isInActiveSet?.(tabId) !== false;
    if (inFront) win.layoutManager?.setVariableMdHidden?.(false);

    const container = tabManager.getTabContainer?.(tabId) ?? tabManager.getActiveContainer();
    if (!container) return tabId;

    const viewer = new WebViewer((newUrl: string) => {
      tabManager.setTabTitle(tabId, this.getTabTitle(newUrl));
    });
    this.viewers.set(tabId, viewer);
    this.popupSourceMap.set(tabId, sourceLabel);

    viewer.init(container);
    await viewer.navigateAsPopup(url, sourceLabel);
    if (!inFront) await viewer.hide();

    return tabId;
  }

  closePopupByLabel(popupLabel: string): void {
    for (const [tabId, viewer] of this.viewers.entries()) {
      if (viewer.getWebviewLabel() === popupLabel) {
        const tabManager = this.getTabManager();
        void viewer.hide();
        this.viewers.delete(tabId);
        this.popupSourceMap.delete(tabId);
        break;
      }
    }
  }

  private ensureBindings(): void {
    if (this.bindingsRegistered) {
      return;
    }
    this.bindingsRegistered = true;

    window.addEventListener("md-tab-activated", () => {
      void this.syncVisibilityWithActiveTab();
    });
    window.addEventListener("resize", () => {
      void this.syncVisibilityWithActiveTab();
    });

    window.addEventListener("md-tab-closing", (event) => {
      const detail = (event as CustomEvent).detail as
        | { tabId?: string; viewerType?: string }
        | undefined;
      if (!detail?.tabId) return;
      if (detail.viewerType === "web") {
        const viewer = this.viewers.get(detail.tabId);
        if (!viewer) return;
        void viewer.closeWebview();
        this.viewers.delete(detail.tabId);
      }
    });

    void listen<{ url: string; sourceLabel: string }>("open-popup-tab", (event) => {
      console.log("[web-viewer] open-popup-tab:", event.payload);
      void this.openPopupTab(event.payload.url, event.payload.sourceLabel);
    }, { target: getCurrentWindow().label });

    void listen<{ popupLabel: string }>("close-popup-tab", (event) => {
      console.log("[web-viewer] close-popup-tab:", event.payload);
      this.closePopupByLabel(event.payload.popupLabel);
    });
  }

  private async syncVisibilityWithActiveTab(): Promise<void> {
    const front = this.getTabManager()?.activeTabId ?? null;
    for (const [tabId, viewer] of this.viewers) {
      if (tabId !== front) await viewer.hide();
    }
    if (front !== null) await this.viewers.get(front)?.ensureWindowOpen();
  }

  private getCurrentWebViewer(): WebViewer | null {
    const front = this.getTabManager()?.activeTabId ?? null;
    return front === null ? null : this.viewers.get(front) ?? null;
  }

  urlOf(tabId: string): string | null {
    return this.viewers.get(tabId)?.getCurrentUrl() || null;
  }

  private getTabManager(): MDTabManagerLike | null {
    const win = window as WebViewerWindow;
    const tabManager = win.nativeMdViewer?.tabManager as MDTabManagerLike | undefined;
    return tabManager || null;
  }

  private getTabTitle(url: string): string {
    try {
      const parsed = new URL(url);
      return parsed.hostname || "Web";
    } catch {
      return "Web";
    }
  }
}

export const webViewerTab = new WebViewerTabManager();

const win = window as WebViewerWindow;
win.webViewerTab = webViewerTab;
win.WebViewer = WebViewer;

export default webViewerTab;
