export type HistoryKeys = "option-arrows" | "ctrl-arrows" | "ctrl-pn";
export type KeyPlatform = "mac" | "windows" | "other";

export const HISTORY_KEYS_STORAGE_KEY = "monolex:composer-keys:v1";
export const HISTORY_KEYS_CHANGED_EVENT = "monolex:composer-keys-changed";

export const DEFAULT_HISTORY_KEYS: HistoryKeys = "option-arrows";

export function keyPlatform(platform: string = navigator.platform): KeyPlatform {
  if (/Mac|iPhone|iPad|iPod/i.test(platform)) return "mac";
  if (/win/i.test(platform)) return "windows";
  return "other";
}

export interface HistoryKeysChoice {
  readonly value: HistoryKeys;
  readonly label: string;
  readonly short: string;
  readonly note: string | null;
}

export function historyKeysChoices(platform: KeyPlatform): readonly HistoryKeysChoice[] {
  if (platform === "mac") {
    return [
      { value: "option-arrows", label: "⌥↑ / ⌥↓", short: "⌥↑", note: null },
      {
        value: "ctrl-arrows",
        label: "⌃↑ / ⌃↓",
        short: "⌃↑",
        note: "macOS uses these for Mission Control and App windows. Turn those off in System Settings › Keyboard › Keyboard Shortcuts › Mission Control first.",
      },
      {
        value: "ctrl-pn",
        label: "⌃P / ⌃N",
        short: "⌃P",
        note: "In the composer they no longer move the caret up and down a line.",
      },
    ];
  }
  if (platform === "windows") {
    return [{ value: "option-arrows", label: "Alt+↑ / Alt+↓", short: "Alt+↑", note: null }];
  }
  return [
    { value: "option-arrows", label: "Alt+↑ / Alt+↓", short: "Alt+↑", note: null },
    { value: "ctrl-arrows", label: "Ctrl+↑ / Ctrl+↓", short: "Ctrl+↑", note: null },
  ];
}

export function historyKeysChoice(value: HistoryKeys, platform: KeyPlatform): HistoryKeysChoice {
  const choices = historyKeysChoices(platform);
  return choices.find((choice) => choice.value === value) ?? choices[0];
}

export function readHistoryKeys(platform: KeyPlatform = keyPlatform()): HistoryKeys {
  let saved: unknown = null;
  try {
    saved = JSON.parse(localStorage.getItem(HISTORY_KEYS_STORAGE_KEY) ?? "null");
  } catch {
    saved = null;
  }
  const value = typeof saved === "object" && saved !== null ? (saved as { history?: unknown }).history : undefined;
  return historyKeysChoices(platform).some((choice) => choice.value === value)
    ? (value as HistoryKeys)
    : DEFAULT_HISTORY_KEYS;
}

export function writeHistoryKeys(value: HistoryKeys, platform: KeyPlatform = keyPlatform()): void {
  if (!historyKeysChoices(platform).some((choice) => choice.value === value)) return;
  try {
    localStorage.setItem(HISTORY_KEYS_STORAGE_KEY, JSON.stringify({ history: value }));
  } catch {
  }
  window.dispatchEvent(new CustomEvent(HISTORY_KEYS_CHANGED_EVENT, { detail: { history: value } }));
}

type HistoryKeyEvent = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "isComposing">;

export function historyStep(event: HistoryKeyEvent, choice: HistoryKeys): -1 | 0 | 1 {
  if (event.isComposing || event.shiftKey || event.metaKey) return 0;
  if (choice === "ctrl-pn") {
    if (!event.ctrlKey || event.altKey) return 0;
    const key = (event.key || "").toLowerCase();
    return key === "p" ? -1 : key === "n" ? 1 : 0;
  }
  const modifierHeld = choice === "option-arrows"
    ? event.altKey && !event.ctrlKey
    : event.ctrlKey && !event.altKey;
  if (!modifierHeld) return 0;
  return event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
}
