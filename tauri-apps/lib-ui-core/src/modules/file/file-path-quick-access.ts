import { invoke } from "@tauri-apps/api/core";
import { promptEventBus } from "../prompt/prompt-event-bus";
import { openDockPopup, type DockPopupDismissReason, type DockPopupHandle } from "../prompt/dock-popup";

interface PathItem {
  id: number;
  path: string;
  filename?: string;
  extension?: string;
  directory?: string;
  usage_count: number;
  last_used: string;
  icon?: string;
  displayNumber?: number;
}

interface PathConfig {
  maxPaths: number;
  minUsageCount: number;
  maxAge: number;
  animationDuration: number;
  searchDelay: number;
}

class FilePathQuickAccess {
  public isActive = false;
  private selectedIndex = 0;
  private pathList: PathItem[] = [];
  private menuElement: HTMLElement | null = null;
  private popup: DockPopupHandle | null = null;
  private sortMode: "recent" | "frequent" = "recent";
  private allPaths: PathItem[] = [];

  private config: PathConfig = {
    maxPaths: 9,
    minUsageCount: 1,
    maxAge: 30,
    animationDuration: 200,
    searchDelay: 300,
  };

  private fileIcons: Record<string, string> = {
    js: "📜",
    jsx: "⚛️",
    ts: "📘",
    tsx: "⚛️",
    css: "🎨",
    scss: "🎨",
    html: "🌐",
    json: "📋",
    md: "📝",
    txt: "📄",
    yml: "⚙️",
    yaml: "⚙️",
    xml: "📰",
    py: "🐍",
    java: "☕",
    cpp: "🔧",
    c: "🔧",
    h: "📐",
    go: "🐹",
    rs: "🦀",
    php: "🐘",
    rb: "💎",
  };

  public pathPatterns = {
    quoted: /"([^"]+\.[a-zA-Z0-9]+)"/g,
    extensions: /\.(js|jsx|ts|tsx|css|scss|html|json|md|txt|yml|yaml|xml|py|java|cpp|c|h|go|rs|php|rb)$/i,
    hasSlash: /[\/\\]/,
    absolute: {
      unix: /^\/[^\/]/,
      windows: /^[A-Za-z]:\\/,
    },
    excludeURL: /^https?:\/\//,
  };

  constructor() {
    this.handlePromptKeydown = this.handlePromptKeydown.bind(this);
    this.handleMenuKeydown = this.handleMenuKeydown.bind(this);
  }

  init(): void {
    this.attachPromptBoxEvents();
    this.injectStyles();
  }

  private attachPromptBoxEvents(): void {
    const promptBox = promptEventBus.getElement();
    if (!promptBox) {
      return;
    }

    promptEventBus.onKey("file-path-quick-access", this.handlePromptKeydown, 55);
  }

  private handlePromptKeydown(e: KeyboardEvent): void {
    const promptBox = promptEventBus.getElement();
    if (!promptBox) return;

    if (window.contextQuickAccess && window.contextQuickAccess.isActive) {
      return;
    }

    if (
      e.key === "ArrowLeft" &&
      e.shiftKey &&
      !e.metaKey && !e.ctrlKey && !e.altKey &&
      promptBox.selectionStart === promptBox.value.length &&
      promptBox.selectionEnd === promptBox.value.length &&
      !this.isActive
    ) {
      e.preventDefault();
      this.show();
    }

    if (this.isActive) {
      this.handleMenuKeydown(e);
    }
  }

  private handleMenuKeydown(e: KeyboardEvent): void {
    switch (e.key) {
      case "ArrowUp":
        e.preventDefault();
        this.navigateUp();
        break;

      case "ArrowDown":
        e.preventDefault();
        this.navigateDown();
        break;

      case "Enter":
        e.preventDefault();
        this.insertSelected();
        break;

      case "Tab":
        e.preventDefault();
        this.insertSelected();
        break;

      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        this.hide();
        break;

      case "1":
      case "2":
      case "3":
      case "4":
      case "5":
      case "6":
      case "7":
      case "8":
      case "9":
        e.preventDefault();
        const index = parseInt(e.key) - 1;
        if (index < this.pathList.length) {
          this.selectedIndex = index;
          this.insertSelected();
        }
        break;

      case " ":
        e.preventDefault();
        this.toggleSortMode();
        break;
    }
  }

  async show(): Promise<void> {
    this.isActive = true;
    await this.loadQuickPaths();
    this.createMenu();
  }

  hide(focusComposer = true): void {
    const popup = this.popup;
    this.popup = null;
    popup?.close();
    this.menuElement = null;

    this.isActive = false;
    this.selectedIndex = 0;

    if (focusComposer) promptEventBus.getElement()?.focus();
  }

  private dismissed(reason: DockPopupDismissReason): void {
    this.hide(reason === "escape");
  }

  private async loadQuickPaths(): Promise<void> {
    try {
      const paths = (await invoke("paths_list", {
        request: { sort_mode: this.sortMode, limit: this.config.maxPaths },
      })) as PathItem[];

      if (!paths || paths.length === 0) {
        this.pathList = [];
        return;
      }

      this.pathList = paths.map((item, index) => ({
        ...item,
        icon: this.getFileIcon(item.extension),
        displayNumber: index + 1,
      }));
    } catch {
      this.pathList = [];
    }
  }

  private getFileIcon(extension?: string): string {
    if (!extension) return "📄";
    const ext = extension.toLowerCase().replace(".", "");
    return this.fileIcons[ext] || "📄";
  }

  private createMenu(): void {
    this.popup?.close();
    this.popup = null;
    this.menuElement = null;

    const promptBox = promptEventBus.getElement();
    if (!promptBox) return;

    this.menuElement = document.createElement("div");
    this.menuElement.className = "fpqa-menu ui-menu";
    this.menuElement.tabIndex = -1;

    this.menuElement.innerHTML = `
      <div class="fpqa-header ui-bar ui-bar--view-head">
        <span class="fpqa-title ui-caption ui-caption--inline">Recent File Paths</span>
        <button class="fpqa-close ui-icon-button ui-icon-button--small" aria-label="Close recent file paths" title="Close (Esc)">×</button>
      </div>
      <div class="fpqa-content scrollbar-overlay">
        ${this.renderPathItems()}
      </div>
      <div class="fpqa-footer ui-bar ui-bar--footer">
        <span class="fpqa-toggle">
          <button class="fpqa-toggle-btn ui-button ui-button--small ${this.sortMode}" title="Toggle sort mode (Space)">
            ${this.sortMode === "recent" ? "Recent" : "Frequent"}
          </button>
        </span>
        <span class="fpqa-hint">↑↓ Navigate • Enter Insert • 1-9 Quick • Space Toggle • Esc Cancel</span>
      </div>
    `;

    this.popup = openDockPopup({
      anchor: promptBox,
      content: this.menuElement,
      label: "Recent file paths",
      className: "dock-popup--picker",
      onDismiss: (reason) => this.dismissed(reason),
    });

    const closeBtn = this.menuElement.querySelector(".fpqa-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => this.hide());
    }

    const toggleBtn = this.menuElement.querySelector(".fpqa-toggle-btn");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => this.toggleSortMode());
    }

    this.menuElement.addEventListener("keydown", (e) => this.handleMenuKeydown(e));
    this.updateSelection();

    this.menuElement.focus();
  }

  private renderPathItems(): string {
    if (this.pathList.length === 0) {
      return '<div class="fpqa-empty">No file paths tracked yet<br>Paths will appear here after sending prompts</div>';
    }

    return this.pathList
      .map((item, index) => {
        const truncatedPath = this.truncatePath(item.path);
        return `
        <div class="fpqa-item ui-menu__row" data-index="${index}">
          <span class="fpqa-number ui-menu__key">[${item.displayNumber}]</span>
          <span class="fpqa-icon ui-menu__icon">${item.icon}</span>
          <span class="fpqa-path ui-menu__words" title="${this.escapeHtml(item.path)}">${this.escapeHtml(truncatedPath)}</span>
          <span class="fpqa-usage ui-menu__detail">${item.usage_count}×</span>
        </div>
      `;
      })
      .join("");
  }

  private truncatePath(path: string, maxLength = 50): string {
    if (path.length <= maxLength) return path;

    const parts = path.split(/[\/\\]/);
    if (parts.length > 3) {
      const start = parts.slice(0, 2).join("/");
      const end = parts.slice(-2).join("/");
      return `${start}/.../${end}`;
    }

    return path.substring(0, maxLength - 3) + "...";
  }

  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  private navigateUp(): void {
    if (this.pathList.length === 0) return;

    this.selectedIndex = (this.selectedIndex - 1 + this.pathList.length) % this.pathList.length;
    this.updateSelection();
  }

  private navigateDown(): void {
    if (this.pathList.length === 0) return;

    this.selectedIndex = (this.selectedIndex + 1) % this.pathList.length;
    this.updateSelection();
  }

  private updateSelection(): void {
    if (!this.menuElement) return;

    this.menuElement.querySelectorAll(".fpqa-item").forEach((item) => {
      item.classList.remove("fpqa-selected");
    });

    const selectedItem = this.menuElement.querySelector(`.fpqa-item[data-index="${this.selectedIndex}"]`);
    if (selectedItem) {
      selectedItem.classList.add("fpqa-selected");

      const container = this.menuElement.querySelector(".fpqa-content");
      if (container) {
        const containerRect = container.getBoundingClientRect();
        const itemRect = selectedItem.getBoundingClientRect();

        if (itemRect.top < containerRect.top) {
          selectedItem.scrollIntoView({ block: "start", behavior: "smooth" });
        } else if (itemRect.bottom > containerRect.bottom) {
          selectedItem.scrollIntoView({ block: "end", behavior: "smooth" });
        }
      }
    }
  }

  private insertSelected(): void {
    if (this.selectedIndex >= 0 && this.selectedIndex < this.pathList.length) {
      const pathItem = this.pathList[this.selectedIndex];
      this.insertPath(pathItem);
      this.hide();
    }
  }

  private insertPath(pathItem: PathItem): void {
    const promptBox = document.getElementById("promptBox") as HTMLTextAreaElement | null;
    if (!promptBox) return;

    const currentValue = promptBox.value;
    const cursorPos = promptBox.selectionStart;

    let insertText = `"${pathItem.path}"`;
    const prevChar = currentValue[cursorPos - 1];
    const nextChar = currentValue[cursorPos];

    if (prevChar && prevChar !== " " && prevChar !== "\n") {
      insertText = " " + insertText;
    }
    if (nextChar && nextChar !== " " && nextChar !== "\n") {
      insertText = insertText + " ";
    }

    const newValue = currentValue.slice(0, cursorPos) + insertText + currentValue.slice(cursorPos);
    promptBox.value = newValue;
    promptBox.selectionStart = promptBox.selectionEnd = cursorPos + insertText.length;
    promptEventBus.dispatchSyntheticInput();

    this.incrementUsage(pathItem);

    promptBox.focus();
  }

  private async incrementUsage(pathItem: PathItem): Promise<void> {
    try {
      await invoke("paths_save", {
        paths: [
          {
            path: pathItem.path,
            filename: pathItem.filename || pathItem.path.split(/[\\/]/).pop() || pathItem.path,
            extension: pathItem.extension ?? null,
            directory: pathItem.directory ?? null,
          },
        ],
      });
    } catch {
    }
  }

  private async toggleSortMode(): Promise<void> {
    this.sortMode = this.sortMode === "recent" ? "frequent" : "recent";

    await this.loadQuickPaths();

    if (this.menuElement) {
      const content = this.menuElement.querySelector(".fpqa-content");
      if (content) {
        content.innerHTML = this.renderPathItems();
        this.updateSelection();
      }

      const toggleBtn = this.menuElement.querySelector(".fpqa-toggle-btn");
      if (toggleBtn) {
        toggleBtn.textContent = this.sortMode === "recent" ? "Recent" : "Frequent";
        toggleBtn.className = `fpqa-toggle-btn ui-button ui-button--small ${this.sortMode}`;
      }
    }

    this.selectedIndex = 0;
    this.updateSelection();
  }

  private injectStyles(): void {
  }
}

async function extractAndSavePaths(text: string): Promise<PathItem[]> {
  try {
    const pathExtractor = new FilePathQuickAccess();
    const paths: Partial<PathItem>[] = [];

    let match;
    while ((match = pathExtractor.pathPatterns.quoted.exec(text)) !== null) {
      const path = match[1];

      if (pathExtractor.pathPatterns.excludeURL.test(path)) continue;
      if (!pathExtractor.pathPatterns.extensions.test(path)) continue;
      if (!pathExtractor.pathPatterns.hasSlash.test(path)) continue;

      const normalizedPath = path.replace(/\\/g, "/");

      const parts = normalizedPath.split("/");
      const filename = parts[parts.length - 1];
      const extension = filename.split(".").pop();
      const directory = parts.slice(0, -1).join("/");

      paths.push({
        path: normalizedPath,
        filename: filename,
        extension: extension,
        directory: directory,
      });
    }

    const uniquePaths = Array.from(new Set(paths.map((p) => p.path))).map((path) => paths.find((p) => p.path === path)!);

    if (uniquePaths.length > 0) {
      await invoke("paths_save", { paths: uniquePaths });
    }

    return uniquePaths as PathItem[];
  } catch {
    return [];
  }
}

window.FilePathQuickAccess = FilePathQuickAccess;
window.extractAndSavePaths = extractAndSavePaths;

export { FilePathQuickAccess, extractAndSavePaths };
export default FilePathQuickAccess;
