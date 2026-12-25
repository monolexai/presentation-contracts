import { invoke } from "@tauri-apps/api/core";
import { contextDocsDB } from "./context-docs-db";
import { promptEventBus } from "../prompt/prompt-event-bus";
import { openDockPopup, type DockPopupDismissReason, type DockPopupHandle } from "../prompt/dock-popup";

interface ContextItem {
  id: string | number;
  dbId?: number;
  content: string;
  category?: string;
  title?: string;
  source_file?: string;
  usage_count?: number;
  created_at?: string;
  last_used?: string;
  isReference?: boolean;
  displayNumber?: number;
}

interface ContextDoc {
  id: number;
  file_path: string;
  display_name?: string;
  doc_type?: string;
  usage_count?: number;
  added_at?: string;
  last_used?: string;
}

interface SearchResult {
  success: boolean;
  docs?: ContextDoc[];
  error?: string;
}

interface ContextConfig {
  maxItems: number;
  animationDuration: number;
  searchDelay: number;
}

class ContextQuickAccess {
  public isActive = false;
  private popup: DockPopupHandle | null = null;
  private selectedIndex = 0;
  private contextList: ContextItem[] = [];
  private filteredList: ContextItem[] = [];
  private searchQuery = "";
  private menuElement: HTMLElement | null = null;
  private viewMode: "prompts" | "files" = "prompts";

  private config: ContextConfig = {
    maxItems: 9,
    animationDuration: 200,
    searchDelay: 300,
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

    promptEventBus.onKey("context-quick-access", this.handlePromptKeydown, 55);
  }

  private handlePromptKeydown(e: KeyboardEvent): void {
    if ((e.metaKey || e.ctrlKey) && ["a", "c", "x", "v", "z", ".", ","].includes(e.key.toLowerCase())) {
      return;
    }

    const promptBox = e.target as HTMLTextAreaElement;

    if (
      e.key === "ArrowRight" &&
      e.shiftKey &&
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

      case "Escape":
        e.preventDefault();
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
        const items = this.searchQuery ? this.filteredList : this.contextList;
        if (index < items.length) {
          this.selectedIndex = index;
          this.insertSelected();
        }
        break;

      case " ":
        e.preventDefault();
        this.toggleViewMode();
        break;
    }
  }

  async show(): Promise<void> {
    this.isActive = true;
    await this.loadQuickContexts();

    this.createMenu();
  }

  hide(focusComposer = true): void {
    const popup = this.popup;
    this.popup = null;
    popup?.close();
    this.menuElement = null;

    this.isActive = false;
    this.selectedIndex = 0;
    this.searchQuery = "";
    this.filteredList = [];

    if (focusComposer) promptEventBus.getElement()?.focus();
  }

  private dismissed(reason: DockPopupDismissReason): void {
    this.hide(reason === "escape");
  }

  private async loadQuickContexts(): Promise<void> {
    try {
      if (this.viewMode === "files") {
        const docs = (await this.loadContextDocs()).slice(0, this.config.maxItems);
        this.contextList = docs.map((doc, index) => ({
          ...this.convertDocToContext(doc),
          displayNumber: index + 1,
        }));
      } else {
        const contexts = await invoke<ContextItem[]>("context_search", { query: "" });

        this.contextList = contexts.slice(0, this.config.maxItems).map((item, index) => ({
          ...item,
          displayNumber: index + 1,
        }));
      }
    } catch {
      this.contextList = [];
    }
  }

  private createMenu(): void {
    this.popup?.close();
    this.popup = null;
    this.menuElement = null;

    const promptBox = promptEventBus.getElement();
    if (!promptBox) return;

    this.menuElement = document.createElement("div");
    this.menuElement.className = "cqa-menu ui-menu";

    this.menuElement.innerHTML = `
      <div class="cqa-header ui-bar ui-bar--view-head">
        <span class="cqa-title ui-caption ui-caption--inline">Quick Context Access</span>
        <button class="cqa-close ui-icon-button ui-icon-button--small" aria-label="Close quick context access" title="Close (Esc)">×</button>
      </div>
      <div class="cqa-content scrollbar-overlay">
        ${this.renderContextItems()}
      </div>
      <div class="cqa-search">
        <input type="text" class="cqa-search-input ui-field ui-field--search" aria-label="Search contexts" placeholder="Type to search..." autocomplete="off" />
      </div>
      <div class="cqa-footer ui-bar ui-bar--footer">
        <span class="cqa-toggle">
          <button class="cqa-toggle-btn ui-button ui-button--small ${this.viewMode}" title="Toggle view mode (Space)">
            ${this.viewMode === "prompts" ? "Prompts" : "Files"}
          </button>
        </span>
        <span class="cqa-hint">↑↓ Navigate • Enter Select • 1-9 Quick • Space Toggle • Esc Cancel</span>
      </div>
    `;

    this.popup = openDockPopup({
      anchor: promptBox,
      content: this.menuElement,
      label: "Quick contexts",
      className: "dock-popup--picker",
      onDismiss: (reason) => this.dismissed(reason),
    });

    const closeBtn = this.menuElement.querySelector(".cqa-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => this.hide());
    }

    const toggleBtn = this.menuElement.querySelector(".cqa-toggle-btn");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => this.toggleViewMode());
    }

    const searchInput = this.menuElement.querySelector(".cqa-search-input") as HTMLInputElement | null;
    if (searchInput) {
      searchInput.addEventListener("input", (e) => this.handleSearch((e.target as HTMLInputElement).value));
      searchInput.addEventListener("keydown", (e) => {
        if (e.key === " " && (e.target as HTMLInputElement).value === "") {
          e.preventDefault();
          this.toggleViewMode();
          return;
        }

        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === "Escape" || (e.key >= "1" && e.key <= "9")) {
          e.preventDefault();
          this.handleMenuKeydown(e);
        }
      });
      setTimeout(() => searchInput.focus(), 50);
    }

    this.filteredList = [...this.contextList];

    this.updateSelection();

    this.attachItemClickHandlers();
  }

  private async handleSearch(query: string): Promise<void> {
    this.searchQuery = query.toLowerCase();

    if (!this.searchQuery) {
      this.filteredList = [...this.contextList];
    } else {
      if (this.viewMode === "files") {
        try {
          const docs = (await this.loadContextDocs())
            .filter((doc) => `${doc.display_name || ""} ${doc.file_path}`.toLowerCase().includes(this.searchQuery))
            .slice(0, this.config.maxItems);
          this.filteredList = docs.map((doc, index) => ({
            ...this.convertDocToContext(doc),
            displayNumber: index + 1,
          }));
        } catch {
          this.filteredList = [];
        }
      } else {
        this.filteredList = this.contextList.filter((item) => {
          const searchableText = `${item.content} ${item.category} ${item.title || ""} ${item.source_file || ""}`.toLowerCase();
          return searchableText.includes(this.searchQuery);
        });
      }
    }

    this.selectedIndex = 0;

    const contentEl = this.menuElement?.querySelector(".cqa-content");
    if (contentEl) {
      contentEl.innerHTML = this.renderContextItems();
      this.updateSelection();
    }
  }

  private renderContextItems(): string {
    const itemsToRender = this.searchQuery ? this.filteredList : this.contextList;

    if (itemsToRender.length === 0) {
      return this.searchQuery ? '<div class="cqa-empty">No matching contexts found</div>' : '<div class="cqa-empty">No saved contexts yet</div>';
    }

    let html = "";

    if (!this.searchQuery) {
      html += `<div class="cqa-section-header ui-caption">${this.viewMode === "prompts" ? "Saved Prompts" : "Reference Files"}</div>`;
    }

    itemsToRender.forEach((item, index) => {
      if (item.isReference) {
        html += `
          <div class="cqa-item cqa-reference-item ui-menu__row" data-index="${index}">
            <span class="cqa-number ui-menu__key">[${item.displayNumber}]</span>
            <span class="cqa-content-preview ui-menu__words">
              <span class="cqa-ref-title">${this.escapeHtml(item.title || "")}</span>
              <span class="cqa-ref-content">${this.truncateText(item.content, 80)}</span>
            </span>
            <span class="cqa-category ui-menu__detail">📄 ${this.escapeHtml(item.source_file || "reference")}</span>
          </div>
        `;
      } else {
        html += `
          <div class="cqa-item ui-menu__row" data-index="${index}">
            <span class="cqa-number ui-menu__key">[${item.displayNumber}]</span>
            <span class="cqa-content-preview ui-menu__words">${this.truncateText(item.content, 100)}</span>
            <span class="cqa-category ui-menu__detail">${this.escapeHtml(item.category || "general")}</span>
          </div>
        `;
      }
    });

    return html;
  }

  private truncateText(text: string, maxLength: number): string {
    if (text.length <= maxLength) return this.escapeHtml(text);
    return this.escapeHtml(text.substring(0, maxLength)) + "...";
  }

  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  private navigateUp(): void {
    const items = this.searchQuery ? this.filteredList : this.contextList;
    if (items.length === 0) return;

    this.selectedIndex = (this.selectedIndex - 1 + items.length) % items.length;
    this.updateSelection();
  }

  private navigateDown(): void {
    const items = this.searchQuery ? this.filteredList : this.contextList;
    if (items.length === 0) return;

    this.selectedIndex = (this.selectedIndex + 1) % items.length;
    this.updateSelection();
  }

  private async toggleViewMode(): Promise<void> {
    this.viewMode = this.viewMode === "prompts" ? "files" : "prompts";

    await this.loadQuickContexts();

    if (this.menuElement) {
      const content = this.menuElement.querySelector(".cqa-content");
      if (content) {
        content.innerHTML = this.renderContextItems();
        this.updateSelection();
      }

      const toggleBtn = this.menuElement.querySelector(".cqa-toggle-btn");
      if (toggleBtn) {
        toggleBtn.textContent = this.viewMode === "prompts" ? "Prompts" : "Files";
        toggleBtn.className = `cqa-toggle-btn ui-button ui-button--small ${this.viewMode}`;
      }
    }

    this.selectedIndex = 0;
    this.updateSelection();
  }

  private updateSelection(): void {
    if (!this.menuElement) return;

    this.menuElement.querySelectorAll(".cqa-item").forEach((item) => {
      item.classList.remove("cqa-selected");
    });

    const selectedItem = this.menuElement.querySelector(`.cqa-item[data-index="${this.selectedIndex}"]`);
    if (selectedItem) {
      selectedItem.classList.add("cqa-selected");

      const container = this.menuElement.querySelector(".cqa-content");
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
    const items = this.searchQuery ? this.filteredList : this.contextList;
    if (this.selectedIndex >= 0 && this.selectedIndex < items.length) {
      const context = items[this.selectedIndex];
      this.insertContext(context);
      this.hide();
    }
  }

  private attachItemClickHandlers(): void {
    if (!this.menuElement) return;

    const items = this.menuElement.querySelectorAll(".cqa-item");
    items.forEach((item) => {
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        const index = parseInt((item as HTMLElement).dataset.index || "");
        if (!isNaN(index)) {
          this.selectedIndex = index;
          this.insertSelected();
        }
      });
    });
  }

  private async loadContextDocs(): Promise<ContextDoc[]> {
    const projectId = window.getCurrentProject?.()?.id;
    const result = projectId
      ? await invoke<SearchResult>("context_docs_get_by_project", { projectId })
      : await invoke<SearchResult>("context_docs_list", { request: { docType: "user" } });
    if (!result.success) return [];
    return [...(result.docs || [])].sort(
      (a, b) => (b.usage_count || 0) - (a.usage_count || 0) || (b.last_used || "").localeCompare(a.last_used || ""),
    );
  }

  private convertDocToContext(doc: ContextDoc): ContextItem {
    const fileName = doc.display_name || doc.file_path.split(/[\\\/]/).pop() || "";

    return {
      id: `doc_${doc.id}`,
      dbId: doc.id,
      content: `"${doc.file_path}" Read line by line, as it is part of prompt.`,
      category: "reference",
      title: `📄 ${fileName}`,
      source_file: fileName,
      usage_count: doc.usage_count || 0,
      created_at: doc.added_at || new Date().toISOString(),
      last_used: doc.last_used,
      isReference: true,
    };
  }

  private insertContext(context: ContextItem): void {
    const promptBox = document.getElementById("promptBox") as HTMLTextAreaElement | null;
    if (!promptBox) return;

    const currentValue = promptBox.value;
    const cursorPos = promptBox.selectionStart;

    let insertText = context.content;
    if (currentValue && !currentValue.endsWith("\n")) {
      insertText = "\n\n" + insertText;
    }

    const newValue = currentValue.substring(0, cursorPos) + insertText + currentValue.substring(cursorPos);
    promptBox.value = newValue;

    const newCursorPos = cursorPos + insertText.length;
    promptBox.setSelectionRange(newCursorPos, newCursorPos);
    promptEventBus.dispatchSyntheticInput();

    if (context.isReference && context.dbId && contextDocsDB) {
      contextDocsDB.updateDocUsage(context.dbId).catch(() => {
      });
    } else {
      invoke("context_increment_usage", { id: Number(context.id) }).catch(() => {
      });
    }

    promptBox.focus();
  }

  private injectStyles(): void {
  }
}

window.ContextQuickAccess = ContextQuickAccess;

export { ContextQuickAccess };
export default ContextQuickAccess;
