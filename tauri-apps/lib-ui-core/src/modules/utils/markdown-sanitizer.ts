export class MarkdownSanitizer {
  private allowedImageSources: readonly string[];

  constructor() {
    this.allowedImageSources = [
      "data:",
      "file:",
      "./",
      "../",
    ];
  }

  sanitize(markdown: string | unknown): string {
    if (!markdown) return "";

    if (typeof markdown !== "string") {
      return "";
    }

    let result = this.removeExternalImages(markdown);

    result = this.removeUnsafeHTML(result);

    return result;
  }

  removeExternalImages(markdown: string): string {
    if (typeof markdown !== "string") {
      return "";
    }

    const imgPattern = /!\[([^\]]*)\]\(([^)]+)\)/g;

    return markdown.replace(imgPattern, (match, alt: string, url: string) => {
      if (this.isExternalURL(url)) {
        return `[Image blocked: ${alt || "External image"}]`;
      }
      return match;
    });
  }

  isExternalURL(url: string): boolean {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      return true;
    }

    for (const allowed of this.allowedImageSources) {
      if (url.startsWith(allowed)) {
        return false;
      }
    }

    return false;
  }

  removeUnsafeHTML(markdown: string): string {
    let result = markdown.replace(
      /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
      ""
    );

    result = result.replace(
      /<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi,
      ""
    );

    result = result.replace(
      /<(object|embed)\b[^<]*(?:(?!<\/(object|embed)>)<[^<]*)*<\/(object|embed)>/gi,
      ""
    );

    return result;
  }
}

export const markdownSanitizer = new MarkdownSanitizer();

if (typeof window !== "undefined") {
  window.markdownSanitizer = markdownSanitizer;
  window.MarkdownSanitizer = MarkdownSanitizer;
}

export default markdownSanitizer;
