import { invoke } from "@tauri-apps/api/core";
import { askToConfirm } from "../core/ask-dialog";
import { dialogField, openDialog } from "../core/house-dialog";
import type { EditorSession } from "./document-session";

interface EditorSettings {
  fontSize: string | null;
  fontWeight: string | null;
  lineHeight: string | null;
  letterSpacing: string | null;
}

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type JsonPath = (string | number)[];

export interface JsonEntry {
  readonly key?: string;
  readonly value: JsonValue;
}

export function askJsonEntry(options: { title: string; keyTaken?: (key: string) => boolean }): Promise<JsonEntry | null> {
  return new Promise((resolve) => {
    const form = document.createElement("div");
    form.className = "dialog__form";

    let keyInput: HTMLInputElement | null = null;
    if (options.keyTaken) {
      keyInput = document.createElement("input");
      keyInput.type = "text";
      keyInput.spellcheck = false;
      form.appendChild(dialogField(document, "Key", keyInput));
    }
    const typeSelect = document.createElement("select");
    for (const [value, label] of [
      ["string", "String"],
      ["number", "Number"],
      ["boolean", "Boolean"],
      ["null", "Null"],
      ["object", "Object"],
      ["array", "Array"],
    ]) {
      typeSelect.appendChild(new Option(label, value));
    }
    form.appendChild(dialogField(document, "Type", typeSelect));
    const valueInput = document.createElement("input");
    valueInput.type = "text";
    valueInput.spellcheck = false;
    const valueGroup = dialogField(document, "Value", valueInput);
    const boolSelect = document.createElement("select");
    boolSelect.append(new Option("true", "true"), new Option("false", "false"));
    const boolGroup = dialogField(document, "Value", boolSelect);
    const error = document.createElement("div");
    error.className = "dialog__error";
    error.setAttribute("role", "alert");
    form.append(valueGroup, boolGroup, error);

    const sync = (): void => {
      const kind = typeSelect.value;
      valueGroup.hidden = kind !== "string" && kind !== "number";
      boolGroup.hidden = kind !== "boolean";
      if (kind === "number" && valueInput.value === "") valueInput.value = "0";
      valueInput.removeAttribute("aria-invalid");
    };
    const say = (words: string, field: HTMLInputElement): void => {
      error.textContent = words;
      error.dataset.shown = "true";
      field.setAttribute("aria-invalid", "true");
      field.focus();
    };

    let settled = false;
    const done = (entry: JsonEntry | null): void => {
      if (settled) return;
      settled = true;
      dialog.close();
      resolve(entry);
    };
    const add = (): void => {
      let key: string | undefined;
      if (keyInput) {
        key = keyInput.value;
        if (!key) {
          say("A key is needed.", keyInput);
          return;
        }
        if (options.keyTaken?.(key)) {
          say(`Key "${key}" already exists`, keyInput);
          return;
        }
      }
      let value: JsonValue;
      switch (typeSelect.value) {
        case "string":
          value = valueInput.value;
          break;
        case "number":
          value = Number(valueInput.value);
          if (isNaN(value)) {
            say("Invalid number", valueInput);
            return;
          }
          break;
        case "boolean":
          value = boolSelect.value === "true";
          break;
        case "null":
          value = null;
          break;
        case "object":
          value = {};
          break;
        default:
          value = [];
      }
      done({ key, value });
    };

    const dialog = openDialog({
      title: options.title,
      content: form,
      actions: [
        { label: "Cancel", run: () => done(null) },
        { label: "Add", tone: "primary", run: add },
      ],
      onDismiss: () => done(null),
    });
    typeSelect.addEventListener("change", sync);
    for (const field of [keyInput, valueInput]) {
      field?.addEventListener("input", () => {
        field.removeAttribute("aria-invalid");
        delete error.dataset.shown;
      });
    }
    form.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        add();
      }
    });
    sync();
  });
}

class JSONEditor {
  public session: EditorSession | null = null;
  private currentFile: string | null = null;
  private originalContent: string = "";
  private container: HTMLElement | null = null;
  private parsedJSON: JsonValue | null = null;
  private isModified: boolean = false;
  public openCodeEditorCallback: (() => void) | null = null;
  private settings: EditorSettings | null = null;
  private root: HTMLElement | null = null;

  private markModified(): void {
    if (this.isModified) return;
    this.isModified = true;
    this.session?.changed(true);
  }

  private attach(text: () => string): void {
    this.session?.attach({
      save: () => this.save(),
      close: () => this.close(),
      text,
      codeEditor: () => void this.openCodeEditor(),
    });
  }

  async init(filePath: string, container: HTMLElement, content: string): Promise<void> {
    this.currentFile = filePath;
    this.originalContent = content;
    this.container = container;

    this.settings = {
      fontSize: localStorage.getItem("codeEditorFontSize"),
      fontWeight: localStorage.getItem("codeEditorFontWeight"),
      lineHeight: localStorage.getItem("codeEditorLineHeight"),
      letterSpacing: localStorage.getItem("codeEditorLetterSpacing"),
    };

    try {
      this.parsedJSON = JSON.parse(content);
    } catch (error) {
      const fileName = filePath.split("/").pop() || "";
      this.renderInvalidJsonError(fileName, content, error instanceof Error ? error : new Error(String(error)));
      return;
    }

    container.innerHTML = "";

    const editorHTML = `
      <div class="code-file-viewer json-file-viewer json-editor">
        <div class="file-content json-content">
          <div class="json-editor-tree" id="json-editor-tree">
            <!-- JSON tree will be inserted here -->
          </div>
        </div>
      </div>
    `;

    container.innerHTML = editorHTML;
    this.applyEditorSettings();

    const treeContainer = container.querySelector("#json-editor-tree");

    if (treeContainer && this.parsedJSON !== null) {
      const tree = this.createEditableTree(this.parsedJSON, 0);
      treeContainer.appendChild(tree);
    }

    this.bindEvents();
    this.attach(() => (this.parsedJSON === null ? this.originalContent : JSON.stringify(this.parsedJSON, null, 2)));

    const firstEditable = treeContainer?.querySelector('[contenteditable="true"]') as HTMLElement | null;
    if (firstEditable) {
      firstEditable.focus();
    }
  }

  private renderInvalidJsonError(_fileName: string, content: string, error: Error): void {
    if (!this.container) return;

    const errorHTML = `
      <div class="code-file-viewer json-file-viewer json-editor">
        <div class="file-content json-content">
          <div class="json-parse-error">
            <div class="error-banner ui-notice" role="alert">
              <span class="error-icon icon-warning" aria-hidden="true"></span>
              <div class="error-details">
                <div class="error-title ui-notice__title">Cannot parse JSON</div>
                <div class="error-message">${this.escapeHtml(error.message)}</div>
                <div class="error-hint">Use Code Editor to fix syntax errors</div>
              </div>
            </div>
            <div class="error-content-wrapper">
              <div class="error-content-label">File contents (read-only):</div>
              <pre class="error-content-preview">${this.escapeHtml(content)}</pre>
            </div>
          </div>
        </div>
      </div>
    `;

    this.container.innerHTML = errorHTML;
    this.applyEditorSettings();

    this.attach(() => content);
    this.session?.say({ kind: "not-valid", reason: error.message });

  }

  private applyEditorSettings(): void {
    const root = this.container?.querySelector<HTMLElement>(".json-editor");
    if (!root || !this.settings) return;
    const settings = this.settings;
    for (const [name, value, unit] of [
      ["--json-editor-font-size", settings.fontSize, "px"],
      ["--json-editor-font-weight", settings.fontWeight, ""],
      ["--json-editor-line-height", settings.lineHeight, ""],
      ["--json-editor-letter-spacing", settings.letterSpacing, "px"],
    ] as const) {
      if (value !== null && value !== "") root.style.setProperty(name, value + unit);
    }
  }

  private createEditableTree(obj: JsonValue, level = 0, path: JsonPath = []): HTMLElement {
    const container = document.createElement("div");
    container.className = "json-tree-node";

    if (Array.isArray(obj)) {
      const lineDiv = this.createTreeLine(level, "[", `${obj.length} items`, "]", path, false, path.length > 0);
      container.appendChild(lineDiv);

      const childrenContainer = document.createElement("div");
      childrenContainer.className = "json-children";

      obj.forEach((item, index) => {
        const itemPath = [...path, index];
        const itemLine = this.createTreeLine(level + 1, `[${index}]`, "", "", itemPath, false, true);

        if (typeof item !== "object" || item === null) {
          const valueEditor = this.createValueEditor(item, itemPath);
          itemLine.appendChild(valueEditor);
          childrenContainer.appendChild(itemLine);
        } else {
          childrenContainer.appendChild(itemLine);
          const subtree = this.createEditableTree(item, level + 2, itemPath);
          childrenContainer.appendChild(subtree);
        }
      });

      const addItemBtn = this.createAddButton("Add Item", () => this.addArrayItem(path));
      childrenContainer.appendChild(addItemBtn);

      container.appendChild(childrenContainer);
    } else if (typeof obj === "object" && obj !== null) {
      const keys = Object.keys(obj);
      const lineDiv = this.createTreeLine(level, "{", `${keys.length} keys`, "}", path, false, path.length > 0);
      container.appendChild(lineDiv);

      const childrenContainer = document.createElement("div");
      childrenContainer.className = "json-children";

      keys.forEach((key) => {
        const value = (obj as Record<string, JsonValue>)[key];
        const keyPath = [...path, key];
        const keyLine = this.createTreeLine(level + 1, `"${key}"`, "", ":", keyPath, true, true);

        if (typeof value !== "object" || value === null) {
          const valueEditor = this.createValueEditor(value, keyPath);
          keyLine.appendChild(valueEditor);
          childrenContainer.appendChild(keyLine);
        } else {
          childrenContainer.appendChild(keyLine);
          const subtree = this.createEditableTree(value, level + 2, keyPath);
          childrenContainer.appendChild(subtree);
        }
      });

      const addPropBtn = this.createAddButton("Add Property", () => this.addObjectKey(path));
      childrenContainer.appendChild(addPropBtn);

      container.appendChild(childrenContainer);
    }

    return container;
  }

  private createAddButton(label: string, onClick: () => void): HTMLElement {
    const btnWrapper = document.createElement("div");
    btnWrapper.className = "json-add-btn-wrapper";

    const btn = document.createElement("button");
    btn.className = "json-add-btn ui-button ui-button--quiet";
    const icon = document.createElement("span");
    icon.className = "icon-plus";
    icon.setAttribute("aria-hidden", "true");
    btn.append(icon, document.createTextNode(label));
    btn.addEventListener("click", onClick);

    btnWrapper.appendChild(btn);
    return btnWrapper;
  }

  private createTreeLine(
    level: number,
    label: string,
    info: string,
    suffix: string,
    path: JsonPath,
    isKeyEditable = false,
    showDeleteButton = false
  ): HTMLElement {
    const line = document.createElement("div");
    line.className = "json-tree-line ui-action-scope";

    const prefix = "│ ".repeat(level);

    const asciiSpan = document.createElement("span");
    asciiSpan.className = "json-ascii";
    asciiSpan.textContent = prefix;
    asciiSpan.style.width = prefix ? `${prefix.length}ch` : "0";

    const labelSpan = document.createElement("span");
    labelSpan.textContent = label;
    labelSpan.className = isKeyEditable ? "json-label json-label--key" : "json-label";
    labelSpan.style.paddingLeft = prefix ? "0.5ch" : "0";

    if (isKeyEditable && label.startsWith('"') && label.endsWith('"')) {
      labelSpan.contentEditable = "true";
      labelSpan.dataset.path = JSON.stringify(path);
      labelSpan.dataset.type = "key";

      const self = this;
      labelSpan.addEventListener("blur", function () {
        self.handleKeyEdit(this);
      });
      labelSpan.addEventListener("focus", function () {
        this.removeAttribute("aria-invalid");
        this.removeAttribute("title");
      });
      labelSpan.addEventListener("keydown", function (e: KeyboardEvent) {
        if (e.key === "Enter") {
          e.preventDefault();
          (this as HTMLElement).blur();
        }
      });
    }

    const infoSpan = document.createElement("span");
    if (info) {
      infoSpan.textContent = ` // ${info}`;
      infoSpan.className = "json-info";
    }

    const suffixSpan = document.createElement("span");
    if (suffix) {
      suffixSpan.textContent = " " + suffix;
      suffixSpan.className = "json-suffix";
    }

    line.appendChild(asciiSpan);
    line.appendChild(labelSpan);
    line.appendChild(infoSpan);
    line.appendChild(suffixSpan);

    if (showDeleteButton && path.length > 0) {
      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "json-delete-btn ui-icon-button ui-icon-button--small ui-icon-button--danger ui-action-reveal";
      deleteBtn.setAttribute("aria-label", "Delete");
      const icon = document.createElement("span");
      icon.className = "icon-trash-2";
      icon.setAttribute("aria-hidden", "true");
      deleteBtn.appendChild(icon);
      deleteBtn.title = "Delete";
      deleteBtn.dataset.path = JSON.stringify(path);

      const self = this;
      deleteBtn.addEventListener("click", function (e: Event) {
        e.stopPropagation();
        const btnPath = JSON.parse(this.dataset.path || "[]");
        self.deleteItem(btnPath);
      });

      line.appendChild(deleteBtn);
    }

    return line;
  }

  private createValueEditor(value: JsonValue, path: JsonPath): HTMLElement {
    const editor = document.createElement("span");
    editor.className = "json-value-editor";
    editor.contentEditable = "true";
    editor.dataset.path = JSON.stringify(path);
    editor.dataset.type = "value";
    editor.dataset.originalValue = JSON.stringify(value);

    if (value === null) {
      editor.textContent = "null";
      editor.dataset.syntax = "keyword";
    } else if (typeof value === "string") {
      editor.textContent = `"${value}"`;
      editor.dataset.syntax = "string";
    } else if (typeof value === "number") {
      editor.textContent = String(value);
      editor.dataset.syntax = "number";
    } else if (typeof value === "boolean") {
      editor.textContent = String(value);
      editor.dataset.syntax = "keyword";
    }

    const self = this;
    editor.addEventListener("blur", function () {
      self.handleValueEdit(editor);
    });

    editor.addEventListener("keydown", function (e: KeyboardEvent) {
      if (e.key === "Enter") {
        e.preventDefault();
        editor.blur();
      }
    });

    return editor;
  }

  private handleValueEdit(editor: HTMLElement): void {
    const path: JsonPath = JSON.parse(editor.dataset.path || "[]");
    const newText = (editor.textContent || "").trim();
    const originalValue = JSON.parse(editor.dataset.originalValue || "null");

    let newValue: JsonValue;
    try {
      if (newText === "null") {
        newValue = null;
      } else if (newText === "true") {
        newValue = true;
      } else if (newText === "false") {
        newValue = false;
      } else if (newText.startsWith('"') && newText.endsWith('"')) {
        newValue = newText.slice(1, -1);
      } else if (!isNaN(Number(newText))) {
        newValue = Number(newText);
      } else {
        newValue = newText;
      }

      this.setValueAtPath(this.parsedJSON!, path, newValue);
      this.markModified();

      editor.dataset.originalValue = JSON.stringify(newValue);
    } catch {
      editor.textContent = this.formatValueText(originalValue);
    }
  }

  private handleKeyEdit(editor: HTMLElement): void {
    const path: JsonPath = JSON.parse(editor.dataset.path || "[]");
    const newKey = (editor.textContent || "").trim().replace(/^"|"$/g, "");
    const oldKey = path[path.length - 1] as string;

    if (newKey !== oldKey && newKey !== "") {
      const parentPath = path.slice(0, -1);
      const parent = this.getValueAtPath(this.parsedJSON!, parentPath);

      if (parent && typeof parent === "object" && !Array.isArray(parent)) {
        if (Object.prototype.hasOwnProperty.call(parent, newKey)) {
          editor.textContent = `"${oldKey}"`;
          editor.setAttribute("aria-invalid", "true");
          editor.title = `Key "${newKey}" already exists`;
          return;
        }

        const value = (parent as Record<string, JsonValue>)[oldKey];
        delete (parent as Record<string, JsonValue>)[oldKey];
        (parent as Record<string, JsonValue>)[newKey] = value;
        this.markModified();

        path[path.length - 1] = newKey;
        editor.dataset.path = JSON.stringify(path);
      }
    }

    if (!editor.textContent?.startsWith('"')) {
      editor.textContent = `"${(editor.textContent || "").replace(/"/g, "")}"`;
    }
  }

  private async deleteItem(path: JsonPath): Promise<void> {
    if (path.length === 0) {
      return;
    }

    const keyName = path[path.length - 1];
    if (!(await askToConfirm({ title: `Delete the key “${keyName}”?`, message: "Its value goes with it.", confirm: "Delete Key" }))) {
      return;
    }

    const parentPath = path.slice(0, -1);
    const parent = this.getValueAtPath(this.parsedJSON!, parentPath);

    if (Array.isArray(parent)) {
      parent.splice(keyName as number, 1);
    } else if (parent && typeof parent === "object") {
      delete (parent as Record<string, JsonValue>)[keyName as string];
    }

    this.markModified();
    this.refreshTree();
  }

  private async addObjectKey(path: JsonPath): Promise<void> {
    const parent = this.getValueAtPath(this.parsedJSON!, path);

    if (!parent || typeof parent !== "object" || Array.isArray(parent)) {
      return;
    }

    const entry = await askJsonEntry({
      title: "Add Property",
      keyTaken: (key) => Object.prototype.hasOwnProperty.call(parent, key),
    });
    if (!entry || entry.key === undefined) return;

    (parent as Record<string, JsonValue>)[entry.key] = entry.value;
    this.markModified();
    this.refreshTree();
  }

  private async addArrayItem(path: JsonPath): Promise<void> {
    const parent = this.getValueAtPath(this.parsedJSON!, path);

    if (!Array.isArray(parent)) {
      return;
    }

    const entry = await askJsonEntry({ title: "Add Item" });
    if (!entry) return;

    parent.push(entry.value);
    this.markModified();
    this.refreshTree();
  }

  private refreshTree(): void {
    const treeContainer = this.container?.querySelector("#json-editor-tree");
    if (!treeContainer || this.parsedJSON === null) return;

    treeContainer.innerHTML = "";
    const tree = this.createEditableTree(this.parsedJSON, 0);
    treeContainer.appendChild(tree);
  }

  private getValueAtPath(obj: JsonValue, path: JsonPath): JsonValue {
    let current: JsonValue = obj;
    for (const key of path) {
      if (current && typeof current === "object") {
        current = Array.isArray(current) ? current[key as number] : (current as Record<string, JsonValue>)[key as string];
      } else {
        return null;
      }
    }
    return current;
  }

  private setValueAtPath(obj: JsonValue, path: JsonPath, value: JsonValue): void {
    let current: JsonValue = obj;
    for (let i = 0; i < path.length - 1; i++) {
      const key = path[i];
      if (current && typeof current === "object") {
        current = Array.isArray(current) ? current[key as number] : (current as Record<string, JsonValue>)[key as string];
      }
    }
    if (current && typeof current === "object") {
      const lastKey = path[path.length - 1];
      if (Array.isArray(current)) {
        current[lastKey as number] = value;
      } else {
        (current as Record<string, JsonValue>)[lastKey as string] = value;
      }
    }
  }

  private formatValueText(value: JsonValue): string {
    if (value === null) {
      return "null";
    } else if (typeof value === "string") {
      return `"${value}"`;
    } else {
      return String(value);
    }
  }

  private bindEvents(): void {
    const self = this;

    this.root = this.container?.querySelector<HTMLElement>(".json-editor") ?? null;
    this.root?.addEventListener("keydown", function (e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        void self.save();
      } else if (e.key === "Escape") {
        e.preventDefault();
        self.cancel();
      }
    });
  }

  async save(): Promise<void> {
    const path = this.currentFile;
    if (!path) return;
    try {
      const jsonString = JSON.stringify(this.parsedJSON, null, 2);
      JSON.parse(jsonString);

      await invoke("write_file", {
        path,
        content: jsonString,
      });

      this.originalContent = jsonString;
      this.isModified = false;
      this.session?.saved(path, jsonString);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.session?.say({ kind: "not-saved", reason: msg });
    }
  }

  cancel(): void {
    if (this.session) {
      void this.session.leave();
      return;
    }
    this.close();
  }

  close(): void {
    if (this.container) {
      this.container.innerHTML = "";
    }
    this.session?.closed();
  }

  async openCodeEditor(): Promise<void> {
    if (!this.openCodeEditorCallback) return;
    if (this.session && !(await this.session.discardable())) return;
    this.session?.release();
    this.openCodeEditorCallback();
  }

  private escapeHtml(str: string): string {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }
}

window.JSONEditor = JSONEditor;

export { JSONEditor };
export default JSONEditor;
