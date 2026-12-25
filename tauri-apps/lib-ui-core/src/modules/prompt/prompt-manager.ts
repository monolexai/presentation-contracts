import { historyStep, readHistoryKeys } from "./history-keys";
import { promptEventBus } from "./prompt-event-bus";
import { promptHistory } from "./prompt-history";

export const PromptManager = {
  promptBox: null as HTMLTextAreaElement | null,

  init(): void {
    this.promptBox = promptEventBus.getElement();
    if (!this.promptBox) {
      return;
    }

    this.bindEvents();
  },

  bindEvents(): void {
    if (!this.promptBox) return;

    promptEventBus.onKey("prompt-manager-history", (e: KeyboardEvent): boolean | void => {
      if ((e.metaKey || e.ctrlKey) && ["a", "c", "x", "v", "z", ".", ","].includes(e.key.toLowerCase())) {
        return;
      }

      const step = historyStep(e, readHistoryKeys());
      if (step !== 0) {
        e.preventDefault();
        const box = this.promptBox!;
        const recalled = step < 0
          ? promptHistory.navigateUp(box.value)
          : promptHistory.navigateDown(box.value);
        if (recalled !== null) {
          box.value = recalled;
          box.setSelectionRange(recalled.length, recalled.length);
          promptEventBus.dispatchSyntheticInput();
        }
        return true;
      }
    }, 30);
  },

};

window.PromptManager = PromptManager;

export default PromptManager;
