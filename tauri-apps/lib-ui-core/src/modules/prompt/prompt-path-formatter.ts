export class PromptPathFormatter {
  private platform: string;

  constructor() {
    this.platform = navigator.platform || "";
  }

  init(_promptBox: HTMLTextAreaElement): void {
  }

  convertWSLPath(path: string): string {
    if (path.startsWith("/mnt/")) {
      const driveLetter = path.charAt(5).toUpperCase();
      const remainingPath = path.substring(6).replace(/\//g, "\\");
      return `${driveLetter}:${remainingPath}`;
    }
    return path;
  }
}

export const promptPathFormatter = new PromptPathFormatter();

if (typeof window !== "undefined") {
  window.promptPathFormatter = promptPathFormatter;
}

export default promptPathFormatter;
