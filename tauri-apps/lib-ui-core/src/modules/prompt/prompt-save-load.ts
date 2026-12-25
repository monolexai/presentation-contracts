import { invoke } from "@tauri-apps/api/core";
import { showToast } from "../core/utils-core";

interface SavedPrompt {
  text: string;
  timestamp: number;
}

export function isSaveChord(event: KeyboardEvent): boolean {
  if (event.isComposing || event.altKey || event.shiftKey) return false;
  if ((event.key || "").toLowerCase() !== "s") return false;
  const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
  return isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

export class PromptSaveLoad {
  private savedPromptIndex = -1;
  private savedPromptsList: SavedPrompt[] = [];

  init(field?: HTMLElement | null): void {
    const target = field as (HTMLElement & { _promptSaveLoadInit?: boolean }) | null | undefined;
    if (!target || target._promptSaveLoadInit) return;
    target._promptSaveLoadInit = true;
    target.addEventListener("keydown", (e) => {
      if (!isSaveChord(e)) return;
      e.preventDefault();
      e.stopPropagation();
      void this.handleSaveClick(e);
    });
    const button = target.ownerDocument.getElementById("prompt-save");
    if (button !== null) {
      const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
      button.title = `Save as a prompt (${isMac ? "⌘S" : "Ctrl+S"})`;
      button.addEventListener("click", (e) => {
        void this.handleSaveClick(e);
      });
    }
  }

  async handleSaveClick(_e: Event): Promise<void> {
    const promptBox = document.getElementById("promptBox") as HTMLTextAreaElement | null;
    const text = promptBox?.value;
    if (!text || !text.trim()) {
      showToast("No text to save", "warning");
      return;
    }

    try {
      await invoke("context_save", {
        text: text,
        category: "saved",
      });

      window.dispatchEvent(new CustomEvent("contextSaved"));

      showToast("Prompt saved", "success");
    } catch (err) {
      const error = err as Error;
      showToast(`Save failed: ${error.message}`, "error");
    }
  }


}

export const promptSaveLoad = new PromptSaveLoad();

window.PromptSaveLoad = PromptSaveLoad;
window.promptSaveLoad = promptSaveLoad;

export default promptSaveLoad;
