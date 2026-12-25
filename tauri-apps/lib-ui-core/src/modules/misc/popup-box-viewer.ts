import { invoke } from "@tauri-apps/api/core";
import { openViewer, type DialogHandle } from "../core/house-dialog";

interface PopupOptions {
  fontFamily?: string;
  lineHeight?: string;
  fontWeight?: string;
  highlight?: boolean;
  title?: string;
}

let current: DialogHandle | null = null;

export const PopupBoxViewer = {
  async showAnsi(content: string, options: PopupOptions = {}): Promise<void> {
    this.hide();

    const popup = document.createElement("pre");
    popup.className = "popup-box-viewer md-enlarged";

    const trimmedContent = content
      .split('\n')
      .map(line => line.trimEnd())
      .join('\n');

    try {
      const html = await invoke<string>("ansi_to_html_cmd", { text: trimmedContent });
      popup.innerHTML = html;
    } catch (error) {
      popup.textContent = trimmedContent;
    }

    const lineHeight = options.lineHeight || localStorage.getItem("mdViewerAsciiLineHeight") || "1.4";
    const fontWeight = options.fontWeight || localStorage.getItem("mdViewerFontWeight") || "300";
    const fontFamily = options.fontFamily || this.buildFontFamily();

    popup.style.setProperty("--md-enlarged-font", fontFamily);
    popup.style.setProperty("--md-enlarged-line-height", lineHeight);
    popup.style.setProperty("--md-enlarged-weight", fontWeight);
    popup.style.setProperty("--md-enlarged-size", "12px");

    current = openViewer({
      title: options.title || "Details",
      content: popup,
      onDismiss: () => PopupBoxViewer.hide(),
    });
  },

  hide(): void {
    const shown = current;
    current = null;
    shown?.close();
  },

  isVisible(): boolean {
    return current !== null;
  },

  buildFontFamily(): string {
    const asciiFont = localStorage.getItem("mdViewerAsciiFontFamily") || "";
    const baseFonts = asciiFont || "CodexMono, CodexMono EA";
    return baseFonts + ", Menlo, Monaco, Consolas, monospace";
  },
};

window.PopupBoxViewer = PopupBoxViewer;

export default PopupBoxViewer;
