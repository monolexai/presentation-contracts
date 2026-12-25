import type { EditorIFrame } from "./editor-iframe";

const live = new Set<EditorIFrame>();

export function registerEditor(editor: EditorIFrame): void {
  live.add(editor);
}

export function unregisterEditor(editor: EditorIFrame): void {
  live.delete(editor);
}

export function eachEditor(fn: (editor: EditorIFrame) => void): void {
  live.forEach(fn);
}

export function hasEditors(): boolean {
  return live.size > 0;
}
