import { promptEventBus } from "./prompt-event-bus";

interface SnapshotState {
  content: string;
  cursorStart: number;
  cursorEnd: number;
}

export const PromptUndoManager = {
  promptBox: null as HTMLTextAreaElement | null,
  undoStack: [] as SnapshotState[],
  redoStack: [] as SnapshotState[],
  lastSnapshot: "",
  lastCursorPos: 0,
  typingTimer: null as ReturnType<typeof setTimeout> | null,
  subscriptions: [] as Array<() => void>,
  isUndoRedoAction: false,
  maxStackSize: 100,

  init(): void {
    const promptBox = promptEventBus.getElement();
    if (!promptBox || this.promptBox === promptBox) return;
    for (const stop of this.subscriptions) stop();
    if (this.typingTimer !== null) clearTimeout(this.typingTimer);
    this.typingTimer = null;
    this.promptBox = promptBox;
    this.isUndoRedoAction = false;

    this.bindEvents();
    this.clearHistory();
  },

  bindEvents(): void {
    if (!this.promptBox) return;

    const snapshotAfterEdit = () => {
      this.saveSnapshot();
      this.scheduleSnapshot(0);
    };

    const keys = promptEventBus.onKey("prompt-undo-keys", (e: KeyboardEvent): boolean | void => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === "z" && !e.shiftKey) {
        e.preventDefault();
        this.undo();
        return true;
      }

      if ((e.metaKey || e.ctrlKey) && (key === "y" || (key === "z" && e.shiftKey))) {
        e.preventDefault();
        this.redo();
        return true;
      }

      const shouldSnapshot = e.key === "Enter" || (e.key === "Backspace" && (e.metaKey || e.ctrlKey));

      if (shouldSnapshot && !this.isUndoRedoAction) {
        this.saveSnapshot();
      }
    }, 40);

    const input = promptEventBus.onInput("prompt-undo-snapshot", () => {
      if (this.isUndoRedoAction) {
        this.isUndoRedoAction = false;
        return;
      }

      this.scheduleSnapshot(500);
    });

    this.subscriptions = [
      keys,
      input,
      promptEventBus.onPaste("prompt-undo-paste", snapshotAfterEdit, 10),
      promptEventBus.onCut("prompt-undo-cut", snapshotAfterEdit),
    ];
  },

  scheduleSnapshot(delay: number): void {
    if (this.typingTimer !== null) clearTimeout(this.typingTimer);
    this.typingTimer = setTimeout(() => {
      this.typingTimer = null;
      this.saveSnapshot();
    }, delay);
  },

  saveSnapshot(): void {
    if (!this.promptBox) return;

    const content = this.promptBox.value;
    const cursorPos = this.promptBox.selectionStart;

    const previous = this.undoStack[this.undoStack.length - 1];
    if (previous?.content === content) {
      previous.cursorStart = cursorPos;
      previous.cursorEnd = this.promptBox.selectionEnd;
      return;
    }

    this.undoStack.push({
      content: content,
      cursorStart: cursorPos,
      cursorEnd: this.promptBox.selectionEnd,
    });

    if (this.undoStack.length > this.maxStackSize) {
      this.undoStack.shift();
    }

    this.redoStack = [];

    this.lastSnapshot = content;
    this.lastCursorPos = cursorPos;
  },

  undo(): void {
    if (!this.promptBox) return;

    this.saveSnapshot();
    if (this.undoStack.length <= 1) return;

    const currentState = this.undoStack.pop()!;
    this.redoStack.push(currentState);

    const prevState = this.undoStack[this.undoStack.length - 1];
    this.applyState(prevState);
  },

  redo(): void {
    this.saveSnapshot();
    if (this.redoStack.length === 0) return;

    const redoState = this.redoStack.pop()!;
    this.undoStack.push(redoState);
    this.applyState(redoState);
  },

  applyState(state: SnapshotState): void {
    if (!this.promptBox) return;

    this.isUndoRedoAction = true;

    this.promptBox.value = state.content;
    this.promptBox.setSelectionRange(state.cursorStart, state.cursorEnd);

    promptEventBus.dispatchSyntheticInput();

    this.promptBox.focus();
  },

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.saveSnapshot();
  },

  getStateInfo(): { undoStackSize: number; redoStackSize: number; canUndo: boolean; canRedo: boolean } {
    return {
      undoStackSize: this.undoStack.length,
      redoStackSize: this.redoStack.length,
      canUndo: this.undoStack.length > 1 || (this.undoStack.length === 1 && this.promptBox?.value !== this.undoStack[0].content),
      canRedo: this.redoStack.length > 0,
    };
  },
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => PromptUndoManager.init());
} else {
  PromptUndoManager.init();
}

window.promptUndoManager = PromptUndoManager;

export default PromptUndoManager;
