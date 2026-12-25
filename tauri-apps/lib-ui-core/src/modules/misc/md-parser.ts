import { mermaidBlockHtml, parseMdxToHtmlSync } from '../mdx/mdx-parser';

interface TableResult {
  html: string;
  endIndex: number;
}

export class MDParser {
  private inCodeBlock = false;
  private inBoxBlock = false;
  private boxBlockType: string | null = null;
  private codeBlockHasLanguage = false;
  private codeBlockLanguage = "";
  private codeBlockContent: string[] = [];
  private syntaxHighlighter: any = null;

  constructor() {
    if (window.syntaxHighlighter) {
      this.syntaxHighlighter = window.syntaxHighlighter;
    }
  }

  private escape(str: string): string {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  private parseMdHeader(line: string): { level: number; text: string } | null {
    const normalizedLine = line.replace(/\r$/, "");
    const headerMatch = normalizedLine.match(/^\uFEFF?[ \t]{0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+[ \t]*)?$/);
    if (!headerMatch) return null;

    return {
      level: headerMatch[1].length,
      text: headerMatch[2],
    };
  }

  private isMdHeader(line: string): boolean {
    return this.parseMdHeader(line) !== null;
  }

  private processMdElement(line: string): string {
    const heading = this.parseMdHeader(line);
    if (heading) {
      const text = this.escape(heading.text);
      return `<h${heading.level} class="vmd-h${heading.level}">${text}</h${heading.level}>`;
    }

    line = line.replace(/\$([^$]+)\$/g, (match) => {
      return `<span class="vmd-math">${this.escape(match)}</span>`;
    });

    if (line.trim() === "```" || line.trim().startsWith("```")) {
      const lang = line.trim().slice(3);
      if (lang) {
        return `<span class="vmd-code-fence"><span class="vmd-code-fence-backticks">\`\`\`</span><span class="vmd-code-fence-lang">${this.escape(lang)}</span></span>`;
      } else {
        return `<span class="vmd-code-fence"><span class="vmd-code-fence-backticks">\`\`\`</span></span>`;
      }
    }

    line = line.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, text, url) => {
      if (!this.looksLikeBox(url)) {
        return `<a href="${url}" class="vmd-link">${this.escape(text)}</a>`;
      }
      return this.escape(match);
    });

    line = line.replace(/\*\*([^*]+)\*\*/g, (match, text) => {
      if (!this.looksLikeBox(match)) {
        return `<strong class="vmd-bold">${this.escape(text)}</strong>`;
      }
      return this.escape(match);
    });

    line = line.replace(/`([^`]+)`/g, (match, text) => {
      return `<code class="vmd-inline-code">${this.escape(text)}</code>`;
    });

    return line;
  }

  private looksLikeBox(str: string): boolean {
    const boxPatterns = [/[┌┐└┘├┤┬┴┼╔╗╚╝╠╣╦╩╬║]/, /[▓▒░█▄▀▌▐]/, /[◈◆◇○●□■▲▼►◄]/, /^[\s\-=_]+$/];

    return boxPatterns.some((pattern) => pattern.test(str));
  }

  private isBoxLine(line: string): boolean {
    const boxPattern = /[┌┐└┘├┤┬┴┼╔╗╚╝╠╣╦╩╬║]/;
    if (boxPattern.test(line)) return true;

    const chartPattern = /\d+%?\s*[┤├]\s*[▓▒░█]+/;
    if (chartPattern.test(line)) return true;

    const boxTablePattern = /^\s*[│].+[│]\s*$/;
    if (boxTablePattern.test(line)) return true;

    const specialSymbolPattern = /[◈◆◇○●□■▲▼►◄]/;
    if (specialSymbolPattern.test(line)) return true;

    if (line.trim().startsWith("```")) return true;

    return false;
  }

  private isPureHorizontalRule(line: string): boolean {
    const hrPattern = /^[\s─━═▬╌╍▔▀▄█▌▐░▒▓\-]+$/;
    const trimmed = line.trim();

    if (hrPattern.test(line) && trimmed.length >= 10) {
      const hasBoxElements = /[┌┐└┘├┤┬┴┼╔╗╚╝╠╣╦╩╬║]/.test(line);
      return !hasBoxElements;
    }
    return false;
  }

  private isBoxBlock(lines: string[], startIdx: number): boolean {
    if (this.isPureHorizontalRule(lines[startIdx])) {
      const prevLine = startIdx > 0 ? lines[startIdx - 1] : "";
      const nextLine = startIdx + 1 < lines.length ? lines[startIdx + 1] : "";

      if ((!this.isBoxLine(prevLine) || prevLine.trim() === "") && (!this.isBoxLine(nextLine) || nextLine.trim() === "")) {
        return false;
      }
    }

    if (!this.isBoxLine(lines[startIdx])) return false;

    let boxCount = 0;
    for (let j = startIdx; j < Math.min(startIdx + 3, lines.length); j++) {
      if (this.isBoxLine(lines[j])) boxCount++;
    }

    return boxCount >= 2;
  }

  private continuesParagraph(lines: string[], idx: number): boolean {
    const line = lines[idx];
    const trimmed = line.trim();
    if (trimmed === "" || /^( {4}|\t)/.test(line)) return false;
    if (/^([-*+]\s|>|\||<|:::?box:|```)/.test(trimmed)) return false;
    if (this.isMdHeader(line) || this.isListItem(line) || this.isPureHorizontalRule(line)) return false;
    if (this.isBoxLine(line) || this.isBoxBlock(lines, idx)) return false;
    if (this.isTableLine(line) && idx + 1 < lines.length && this.isTableSeparator(lines[idx + 1])) return false;
    return this.detectMintlifyOpen(line) === null;
  }

  private isListItem(line: string): boolean {
    return /^\d+\.\s+/.test(line.trim());
  }

  private isTableLine(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed.includes("|")) return false;

    const innerContent = trimmed.replace(/^\||\|$/g, "");
    const pipeCount = (innerContent.match(/\|/g) || []).length;

    return pipeCount > 0;
  }

  private isTableSeparator(line: string): boolean {
    const trimmed = line.trim();
    if (!this.isTableLine(trimmed)) return false;

    const content = trimmed.replace(/^\||\|$/g, "").replace(/\|/g, "");
    return /^[\s\-:]+$/.test(content) && content.includes("-");
  }

  private parseTable(lines: string[], startIdx: number): TableResult | null {
    const tableLines: string[] = [];
    let i = startIdx;

    while (i < lines.length && this.isTableLine(lines[i])) {
      tableLines.push(lines[i].trim());
      i++;
    }

    if (tableLines.length < 2) return null;

    if (!this.isTableSeparator(tableLines[1])) return null;

    const headers = this.parseTableRow(tableLines[0]);
    const alignments = this.parseTableAlignments(tableLines[1]);

    const rows: string[][] = [];
    for (let j = 2; j < tableLines.length; j++) {
      if (this.isTableLine(tableLines[j])) {
        rows.push(this.parseTableRow(tableLines[j]));
      }
    }

    let html = '<table class="vmd-table">';

    html += "<thead><tr>";
    headers.forEach((header, idx) => {
      const align = alignments[idx] || "";
      html += `<th${align ? ` align="${align}"` : ""}>${this.processMdElement(header)}</th>`;
    });
    html += "</tr></thead>";

    if (rows.length > 0) {
      html += "<tbody>";
      rows.forEach((row) => {
        html += "<tr>";
        row.forEach((cell, idx) => {
          const align = alignments[idx] || "";
          html += `<td${align ? ` align="${align}"` : ""}>${this.processMdElement(cell)}</td>`;
        });
        html += "</tr>";
      });
      html += "</tbody>";
    }

    html += "</table>";

    return {
      html: html,
      endIndex: startIdx + tableLines.length,
    };
  }

  private parseTableRow(line: string): string[] {
    const trimmed = line.trim().replace(/^\||\|$/g, "");
    return trimmed.split("|").map((cell) => cell.trim());
  }

  private parseTableAlignments(line: string): string[] {
    const cells = this.parseTableRow(line);
    return cells.map((cell) => {
      const trimmed = cell.trim();
      if (trimmed.startsWith(":") && trimmed.endsWith(":")) return "center";
      if (trimmed.endsWith(":")) return "right";
      if (trimmed.startsWith(":")) return "left";
      return "";
    });
  }

  private static readonly MINTLIFY_COMPONENTS = [
    'Warning', 'Info', 'Tip', 'Note', 'Check', 'Danger',
    'Accordion', 'AccordionGroup',
    'Tabs', 'Tab',
    'Card', 'CardGroup',
    'CodeGroup',
    'Frame', 'Steps', 'Step',
    'ParamField', 'ResponseField',
    'Panel', 'Banner', 'Badge', 'Update', 'Tooltip',
    'Expandable', 'View', 'Tiles', 'Tile', 'Mermaid', 'Color'
  ];

  private detectMintlifyOpen(line: string): string | null {
    const trimmed = line.trim();
    for (const comp of MDParser.MINTLIFY_COMPONENTS) {
      const prefix = `<${comp}`;
      if (!trimmed.startsWith(prefix)) continue;
      const next = trimmed.charAt(prefix.length);
      if (next === '' || next === '>' || next === '/' || next === ' ' || next === '\t') return comp;
    }
    return null;
  }

  private collectAndRenderMintlify(lines: string[], startIdx: number, component: string): { html: string; endIdx: number } {
    const closeTag = `</${component}>`;
    const blockLines: string[] = [lines[startIdx]];
    let i = startIdx + 1;

    if (lines[startIdx].includes('/>') || lines[startIdx].includes(closeTag)) {
      const html = (component === 'Mermaid' ? this.mermaidBlock(blockLines) : null)
        ?? parseMdxToHtmlSync(lines[startIdx]).trim();
      return { html, endIdx: startIdx + 1 };
    }

    while (i < lines.length) {
      blockLines.push(lines[i]);
      if (lines[i].includes(closeTag)) {
        i++;
        break;
      }
      i++;
    }

    const mdxContent = blockLines.join('\n');
    const html = (component === 'Mermaid' ? this.mermaidBlock(blockLines) : null)
      ?? parseMdxToHtmlSync(mdxContent).trim();
    return { html, endIdx: i };
  }

  private mermaidBlock(blockLines: string[]): string | null {
    const block = /^\s*<Mermaid>([^]*)<\/Mermaid>\s*$/.exec(blockLines.join('\n'));
    return block ? mermaidBlockHtml(block[1]) : null;
  }

  process(text: string): string {
    const lines = text.split("\n");
    const result: string[] = [];
    let i = 0;
    this.inCodeBlock = false;
    this.inBoxBlock = false;
    this.boxBlockType = null;

    while (i < lines.length) {
      const mintlifyComp = this.detectMintlifyOpen(lines[i]);
      if (mintlifyComp && !this.inCodeBlock && !this.inBoxBlock) {
        const { html, endIdx } = this.collectAndRenderMintlify(lines, i, mintlifyComp);
        result.push(html);
        i = endIdx;
        continue;
      }

      if (lines[i].trim() === ":::box:") {
        this.inBoxBlock = true;
        this.boxBlockType = ":::box:";
        i++;
        continue;
      }

      if (lines[i].trim() === "::box:") {
        this.inBoxBlock = true;
        this.boxBlockType = "::box:";
        i++;
        continue;
      }

      if (this.inBoxBlock) {
        if (
          (this.boxBlockType === ":::box:" && lines[i].trim() === ":box:::") ||
          (this.boxBlockType === "::box:" && lines[i].trim() === ":box::")
        ) {
          this.inBoxBlock = false;
          this.boxBlockType = null;
          i++;
          continue;
        }
      }

      if (lines[i].trim().startsWith("```")) {
        if (!this.inCodeBlock) {
          this.inCodeBlock = true;
          this.codeBlockContent = [];

          const language = lines[i].trim().slice(3).toLowerCase();
          this.codeBlockLanguage = language;
          this.codeBlockHasLanguage = language.length > 0;

          if (!this.codeBlockHasLanguage || language === "ascii") {
            let hasContent = false;
            let j = i + 1;
            while (j < lines.length && !lines[j].trim().startsWith("```")) {
              if (lines[j].trim()) {
                hasContent = true;
                break;
              }
              j++;
            }

            if (!hasContent) {
              i++;
              while (i < lines.length && !lines[i].trim().startsWith("```")) {
                i++;
              }
              i++;
              this.inCodeBlock = false;
              continue;
            }
          }

          const codeLines: string[] = [];
          let j = i + 1;
          while (j < lines.length && !lines[j].trim().startsWith("```")) {
            codeLines.push(lines[j]);
            j++;
          }

          if (result.length > 0) result.push("\n");

          if (this.syntaxHighlighter && this.codeBlockHasLanguage && language !== "ascii") {
            const codeContent = codeLines.join("\n");
            const highlighted = this.syntaxHighlighter.highlight(codeContent, language);

            result.push('<span class="vmd-code-block">');

            const openFenceLang = lines[i].trim().slice(3);
            if (openFenceLang) {
              result.push(
                `<span class="vmd-code-fence"><span class="vmd-code-fence-backticks">\`\`\`</span><span class="vmd-code-fence-lang">${this.escape(openFenceLang)}</span></span>`
              );
            } else {
              result.push(`<span class="vmd-code-fence"><span class="vmd-code-fence-backticks">\`\`\`</span></span>`);
            }

            result.push('<div class="vmd-code-content">');
            result.push(`<pre><code class="hljs language-${language || "plaintext"}">${highlighted}</code></pre>`);
            result.push("</div>");

            result.push(`<span class="vmd-code-fence"><span class="vmd-code-fence-backticks">\`\`\`</span></span>`);
            result.push("</span>");

            i = j;
            this.inCodeBlock = false;
            this.codeBlockHasLanguage = false;
            this.codeBlockLanguage = "";
          } else {
            if (this.codeBlockHasLanguage && language !== "ascii") {
              result.push('<span class="vmd-code-block">');
            } else {
              result.push('<span class="vmd-box">');
            }

            const openFenceLang = lines[i].trim().slice(3);
            if (openFenceLang) {
              result.push(
                `<span class="vmd-code-fence"><span class="vmd-code-fence-backticks">\`\`\`</span><span class="vmd-code-fence-lang">${this.escape(openFenceLang)}</span></span>`
              );
            } else {
              result.push(`<span class="vmd-code-fence"><span class="vmd-code-fence-backticks">\`\`\`</span></span>`);
            }
          }
        } else {
          this.inCodeBlock = false;
          result.push("\n");
          result.push(`<span class="vmd-code-fence"><span class="vmd-code-fence-backticks">\`\`\`</span></span>`);
          result.push("</span>");
          this.codeBlockHasLanguage = false;
          this.codeBlockLanguage = "";
        }
        i++;
        continue;
      }

      if (this.inCodeBlock) {
        if (result.length > 0) result.push("\n");
        result.push(this.escape(lines[i]));
        i++;
        continue;
      }

      if (this.inBoxBlock) {
        if (result.length > 0) result.push("\n");

        const blockLines: string[] = [];
        const endPattern = this.boxBlockType === ":::box:" ? ":box:::" : ":box::";

        while (i < lines.length && lines[i].trim() !== endPattern) {
          blockLines.push(lines[i]);
          i++;
        }

        if (blockLines.length > 0) {
          result.push('<span class="vmd-box">');
          for (let j = 0; j < blockLines.length; j++) {
            if (j > 0) result.push("\n");
            result.push(this.escape(blockLines[j]));
          }
          result.push("</span>");
        }
        continue;
      }

      if (lines[i].trim() === "") {
        if (result.length > 0) result.push("\n");
        result.push("");
        i++;
      } else if (this.isBoxBlock(lines, i)) {
        if (result.length > 0) result.push("\n");

        let emptyCount = 0;
        const blockLines: string[] = [];

        while (i < lines.length) {
          if (lines[i].trim() === "") {
            emptyCount++;
            blockLines.push("");
            if (emptyCount >= 2) {
              while (blockLines.length > 0 && blockLines[blockLines.length - 1] === "") {
                blockLines.pop();
              }
              break;
            }
          } else {
            emptyCount = 0;

            if (!this.isBoxLine(lines[i])) {
              const prevLine = i > 0 ? lines[i - 1] : "";
              const nextLine = i + 1 < lines.length ? lines[i + 1] : "";

              if (!this.isBoxLine(prevLine) && !this.isBoxLine(nextLine)) {
                break;
              }
            }

            blockLines.push(lines[i]);
          }
          i++;
        }

        result.push('<span class="vmd-box">');
        for (let j = 0; j < blockLines.length; j++) {
          if (j > 0) result.push("\n");
          result.push(this.escape(blockLines[j]));
        }
        result.push("</span>");
      } else if (this.isPureHorizontalRule(lines[i])) {
        if (result.length > 0) result.push("\n");
        result.push('<div class="vmd-hr"></div>');
        i++;
      } else if (this.isTableLine(lines[i]) && i + 1 < lines.length && this.isTableSeparator(lines[i + 1])) {
        if (result.length > 0) result.push("\n");

        const tableResult = this.parseTable(lines, i);
        if (tableResult) {
          result.push('<div class="vmd-table-wrapper">');
          result.push('<div class="vmd-table-content">');
          result.push(tableResult.html);
          result.push("</div>");
          result.push("</div>");
          i = tableResult.endIndex;
        } else {
          result.push(this.processMdElement(lines[i]));
          i++;
        }
      } else if (this.isListItem(lines[i])) {
        if (result.length > 0) result.push("\n");

        let emptyCount = 0;
        const blockLines: string[] = [];

        while (i < lines.length) {
          if (lines[i].trim() === "") {
            emptyCount++;
            blockLines.push("");
            if (emptyCount >= 2) {
              while (blockLines.length > 0 && blockLines[blockLines.length - 1] === "") {
                blockLines.pop();
              }
              break;
            }
          } else {
            emptyCount = 0;
            if (!this.isListItem(lines[i])) {
              break;
            }
            blockLines.push(lines[i]);
          }
          i++;
        }

        result.push('<span class="vmd-list-block">');
        for (let j = 0; j < blockLines.length; j++) {
          if (j > 0) result.push("\n");
          result.push(this.processMdElement(blockLines[j]));
        }
        result.push("</span>");
      } else {
        if (this.isMdHeader(lines[i])) {
          if (result.length > 0) result.push("\n");
          result.push(this.processMdElement(lines[i]));
        } else {
          const segments: string[] = [];
          let segment = lines[i].replace(/\r$/, "");
          while (i + 1 < lines.length && this.continuesParagraph(lines, i + 1)) {
            const hard = /( {2,}|\\)$/.test(segment);
            if (hard) {
              segments.push(segment.replace(/( {2,}|\\)$/, ""));
              segment = lines[i + 1].replace(/\r$/, "").trimStart();
            } else {
              segment = `${segment.trimEnd()} ${lines[i + 1].replace(/\r$/, "").trim()}`;
            }
            i++;
          }
          segments.push(segment);
          result.push(`<p class="vmd-p">${segments.map((s) => this.processMdElement(s)).join("<br>")}</p>`);
        }
        i++;
      }
    }

    const body = result.join("").replace(/(<\/(?:p|h[1-6]|div)>)\n+(?=<(?:p|h[1-6]|div)[\s>])/g, "$1");
    let finalHtml = `<div class="vmd-document">${body}</div>`;

    return finalHtml;
  }
}

window.MDParser = MDParser;

export default MDParser;
