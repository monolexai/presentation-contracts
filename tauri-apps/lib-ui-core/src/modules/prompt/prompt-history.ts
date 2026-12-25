const STORAGE_KEY = "promptHistory.v2";
const LEGACY_KEY = "promptHistory";

function parseList(raw: string): string[] {
  const value: unknown = JSON.parse(raw);
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export class PromptHistory {
  private history: string[] = [];
  private currentIndex = -1;
  private tempInput = "";
  private maxSize: number;

  constructor(maxSize = 100) {
    this.maxSize = maxSize;
    this.loadHistory();
  }

  private loadHistory(): void {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved !== null) {
        this.history = parseList(saved);
      } else {
        const legacy = localStorage.getItem(LEGACY_KEY);
        this.history = legacy === null ? [] : parseList(legacy).reverse();
        this.saveHistory();
        localStorage.removeItem(LEGACY_KEY);
      }
      if (this.history.length > this.maxSize) {
        this.history = this.history.slice(-this.maxSize);
      }
    } catch {
      this.history = [];
    }
  }

  private saveHistory(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.history));
    } catch {
    }
  }

  add(command: string): void {
    if (!command || !command.trim()) return;

    const existingIndex = this.history.indexOf(command);
    if (existingIndex !== -1) {
      this.history.splice(existingIndex, 1);
    }

    this.history.push(command);

    if (this.history.length > this.maxSize) {
      this.history.shift();
    }

    this.currentIndex = -1;
    this.tempInput = "";

    this.saveHistory();
    window.dispatchEvent(new Event("promptHistoryUpdated"));
  }

  navigateUp(currentInput: string): string | null {
    if (this.currentIndex === -1) {
      this.tempInput = currentInput;
    }

    if (this.history.length === 0 || this.currentIndex >= this.history.length - 1) {
      return null;
    }

    this.currentIndex++;
    return this.history[this.history.length - 1 - this.currentIndex];
  }

  navigateDown(_currentInput: string): string | null {
    if (this.currentIndex <= -1) {
      return null;
    }

    this.currentIndex--;

    if (this.currentIndex === -1) {
      return this.tempInput;
    }

    return this.history[this.history.length - 1 - this.currentIndex];
  }

  clear(): void {
    this.history = [];
    this.currentIndex = -1;
    this.tempInput = "";
    this.saveHistory();
  }

  getRecent(count = 10): string[] {
    return this.history.slice(-count).reverse();
  }

  getAll(): string[] {
    return [...this.history].reverse();
  }

  getCurrentIndex(): number {
    return this.currentIndex;
  }

  resetIndex(): void {
    this.currentIndex = -1;
  }
}

export const promptHistory = new PromptHistory();

window.promptHistory = promptHistory;

export default promptHistory;
