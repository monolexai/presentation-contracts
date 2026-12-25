import { openPointMenu } from "../core/point-menu";
import type { FeedbackRect } from "../../../../../packages/app-frame-kit/src/feedback";

export interface HTMLSelectionTarget {
  readonly tagName: string;
  readonly className: string;
  readonly textContent?: string | null;
  readonly revision?: string;
  readonly rect?: FeedbackRect | null;
}

interface HTMLViewer {
  currentFile?: string;
  sendToPrompt: ((content: string) => void) | null;
  copyText: ((text: string) => void) | null;
  reviewSelection?: (html: string, target: HTMLSelectionTarget) => void;
}

export class HTMLViewerContextMenu {
  private viewer: HTMLViewer;

  constructor(viewer: HTMLViewer) {
    this.viewer = viewer;
  }

  show(x: number, y: number, sourceHTML: string, targetElement: HTMLSelectionTarget): void {
    const tagInfo = targetElement.tagName.toLowerCase();
    const classList = targetElement.className ? `.${targetElement.className.split(" ").join(".")}` : "";

    openPointMenu({ x, y }, [
      ...(this.viewer.reviewSelection ? [{ label: "Leave feedback…", icon: "send",
        run: () => this.viewer.reviewSelection?.(sourceHTML, targetElement) }] : []),
      {
        label: `Send <${tagInfo}${classList}> with Path`,
        icon: "mail",
        run: () => {
          const contentWithPath = `\`\`\`html\n${sourceHTML}\n\`\`\`\n\n---\nIn "${this.viewer.currentFile}"`;
          if (this.viewer.sendToPrompt) this.viewer.sendToPrompt(contentWithPath);
        },
      },
      {
        label: "Send HTML to Prompt",
        icon: "send",
        run: () => {
          const formatted = `\`\`\`html\n${sourceHTML}\n\`\`\``;
          if (this.viewer.sendToPrompt) this.viewer.sendToPrompt(formatted);
        },
      },
      {
        label: "Copy HTML Source",
        icon: "copy",
        run: () => {
          if (this.viewer.copyText) this.viewer.copyText(sourceHTML);
        },
      },
    ], { label: "HTML" });
  }
}

window.HTMLViewerContextMenu = HTMLViewerContextMenu;

export default HTMLViewerContextMenu;
