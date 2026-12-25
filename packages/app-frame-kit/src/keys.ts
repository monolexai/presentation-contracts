import type { HostClient } from "./client";

export interface ChordEvent {
  readonly code: string;
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

export function chordOf(event: ChordEvent): string | null {
  let key: string | null = null;
  const code = event.code;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3).toLowerCase();
  else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
  else if (code === "BracketLeft") key = "[";
  else if (code === "BracketRight") key = "]";
  else if (code === "Backslash") key = "\\";
  else if (code === "Tab" || event.key === "Tab") key = "Tab";
  if (key === null) return null;
  const parts: string[] = [];
  if (event.metaKey) parts.push("Meta");
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (parts.length === 0) return null;
  parts.push(key);
  return parts.join("+");
}

export function forwardHostChords(client: HostClient, chords: () => readonly string[], target: Window = window): () => void {
  if (!client.granted("keys.forward")) return () => undefined;
  const onKey = (event: KeyboardEvent): void => {
    if (event.isComposing) return;
    const chord = chordOf(event);
    if (chord === null || !chords().includes(chord)) return;
    event.preventDefault();
    event.stopPropagation();
    void client.request("keys.forward", { chord }).catch(() => undefined);
  };
  target.addEventListener("keydown", onKey, true);
  return () => target.removeEventListener("keydown", onKey, true);
}
