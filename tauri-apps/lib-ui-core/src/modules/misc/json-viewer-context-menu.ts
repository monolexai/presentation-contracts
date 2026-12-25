import { openPointMenu, type PointMenuEntry } from "../core/point-menu";

interface JSONViewer {
  currentFile?: string;
  parsedJSON?: unknown;
  sendToPrompt: (content: string) => void;
  copyText: (text: string) => void;
}

export class JSONViewerContextMenu {
  private viewer: JSONViewer;

  constructor(viewer: JSONViewer) {
    this.viewer = viewer;
  }

  show(x: number, y: number, blockData?: unknown, blockPath?: (string | number)[]): void {
    const isBlock = blockData && typeof blockData === "object";
    const formattedJSON = isBlock ? JSON.stringify(blockData, null, 2) : JSON.stringify(this.viewer.parsedJSON, null, 2);

    let pathDesc = "";
    if (blockPath && blockPath.length > 0) {
      pathDesc = blockPath.map((p) => (typeof p === "number" ? `[${p}]` : `.${p}`)).join("");
    }

    const entries: PointMenuEntry[] = isBlock
      ? [
          {
            label: "Send Block to Prompt",
            icon: "send",
            run: () => {
              const codeBlock = `\`\`\`json\n${formattedJSON}\n\`\`\``;
              const content = `${codeBlock}\n\n---\nFrom: ${this.viewer.currentFile}${pathDesc}\n---\n`;
              this.viewer.sendToPrompt(content);
            },
          },
          {
            label: "Copy Block",
            icon: "copy",
            run: () => {
              this.viewer.copyText(formattedJSON);
            },
          },
        ]
      : [
          {
            label: "Send with Path",
            icon: "mail",
            run: () => {
              const contentWithPath = `\`\`\`json\n${formattedJSON}\n\`\`\`\n\n---\nIn "${this.viewer.currentFile}"`;
              this.viewer.sendToPrompt(contentWithPath);
            },
          },
          {
            label: "Send to Prompt",
            icon: "send",
            run: () => {
              const formatted = `\`\`\`json\n${formattedJSON}\n\`\`\``;
              this.viewer.sendToPrompt(formatted);
            },
          },
          "separator",
          {
            label: "Copy",
            icon: "copy",
            run: () => {
              this.viewer.copyText(formattedJSON);
            },
          },
        ];

    openPointMenu({ x, y }, entries, { label: "JSON" });
  }
}

window.JSONViewerContextMenu = JSONViewerContextMenu;

export default JSONViewerContextMenu;
