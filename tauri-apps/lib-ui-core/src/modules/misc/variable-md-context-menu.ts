import { openPointMenu } from '../core/point-menu';

export interface ContextMenuContext {
  get currentFile(): string;
  get container(): HTMLElement | null;
  get pendingEditSearch(): string | null;
  set pendingEditSearch(text: string | null);

  openEditor: () => void;
  fallbackSendToPrompt: (text: string) => void;
  getFileExtension: (path: string) => string;
}

export function getTextNodeAt(element: Node): Node | null {
  if (element.nodeType === Node.TEXT_NODE) {
    return element;
  }
  for (const child of element.childNodes) {
    if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
      return child;
    }
  }
  return null;
}

export function expandToSentence(
  textNode: Node,
  event: MouseEvent
): { startNode: Node; startOffset: number; endNode: Node; endOffset: number } | null {
  const text = textNode.textContent || '';
  const sentenceEnds = /[.!?。！？]/g;

  const range = document.caretRangeFromPoint(event.clientX, event.clientY);
  if (!range) return null;

  const offset = range.startOffset;

  let startOffset = 0;
  let match;
  sentenceEnds.lastIndex = 0;
  while ((match = sentenceEnds.exec(text)) !== null) {
    if (match.index < offset) {
      startOffset = match.index + 1;
    } else {
      break;
    }
  }

  sentenceEnds.lastIndex = offset;
  match = sentenceEnds.exec(text);
  const endOffset = match ? match.index + 1 : text.length;

  while (startOffset < text.length && /\s/.test(text[startOffset])) {
    startOffset++;
  }

  return {
    startNode: textNode,
    startOffset: startOffset,
    endNode: textNode,
    endOffset: endOffset
  };
}

export function getParagraphElement(
  element: HTMLElement | null,
  container: HTMLElement | null
): HTMLElement | null {
  while (element && element !== container) {
    if (element.classList && (
      element.classList.contains('vmd-document') ||
      element.classList.contains('vmd-box') ||
      element.classList.contains('vmd-list-block') ||
      element.tagName === 'PRE'
    )) {
      return element;
    }
    element = element.parentElement;
  }
  return null;
}

export function getIndentLevel(line: string): number {
  if (!line) return 0;
  const expanded = line.replace(/\t/g, '    ');
  const match = expanded.match(/^(\s*)/);
  return match ? match[1].length : 0;
}

export function extractCodeSection(lines: string[], clickedIndex: number): string | null {
  const clickedLine = lines[clickedIndex];
  if (!clickedLine || !clickedLine.trim()) return null;

  const clickedIndent = getIndentLevel(clickedLine);
  let startIndex = clickedIndex;
  let endIndex = clickedIndex;

  if (clickedIndent > 0) {
    for (let i = clickedIndex - 1; i >= 0; i--) {
      const line = lines[i];
      if (!line.trim()) continue;
      const indent = getIndentLevel(line);
      if (indent < clickedIndent) {
        startIndex = i;
        break;
      }
    }
  }

  const baseIndent = getIndentLevel(lines[startIndex]);
  for (let i = startIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      let nextNonEmpty = i + 1;
      while (nextNonEmpty < lines.length && !lines[nextNonEmpty].trim()) {
        nextNonEmpty++;
      }
      if (nextNonEmpty < lines.length) {
        const nextIndent = getIndentLevel(lines[nextNonEmpty]);
        if (nextIndent > baseIndent) {
          endIndex = i;
          continue;
        }
      }
      break;
    }
    const indent = getIndentLevel(line);
    if (indent <= baseIndent) break;
    endIndex = i;
  }

  return lines.slice(startIndex, endIndex + 1).join('\n').trimEnd();
}

export function sendWithPath(ctx: ContextMenuContext, text: string): void {
  const filePath = ctx.currentFile || 'Unknown File';
  const formattedContent = `${text}\n\n---\nIn "${filePath}"`;

  if (window.PromptUtils && typeof window.PromptUtils.insertTextAtCursor === 'function') {
    window.PromptUtils.insertTextAtCursor(formattedContent, {
      separator: '\n\n',
      visualFeedback: true
    });
  } else {
    ctx.fallbackSendToPrompt(formattedContent);
  }

  const sel = window.getSelection();
  if (sel) sel.removeAllRanges();
}

export function sendToPrompt(ctx: ContextMenuContext, text: string): void {
  if (window.PromptUtils && typeof window.PromptUtils.insertTextAtCursor === 'function') {
    window.PromptUtils.insertTextAtCursor(text, {
      separator: '\n\n',
      visualFeedback: true
    });
  } else {
    ctx.fallbackSendToPrompt(text);
  }

  const sel = window.getSelection();
  if (sel) sel.removeAllRanges();
}

export function copyText(text: string): void {
  navigator.clipboard.writeText(text);
  const sel = window.getSelection();
  if (sel) sel.removeAllRanges();
}

export function _showContextMenu(
  ctx: ContextMenuContext,
  x: number,
  y: number,
  text: string,
  clickTarget: HTMLElement | null,
  openEditMode: (target: HTMLElement | null) => void
): void {
  openPointMenu({ x, y }, [
    ...(text
      ? [
          { label: 'Send with Path', icon: 'mail', run: () => sendWithPath(ctx, text) },
          { label: 'Send to Prompt', icon: 'send', run: () => sendToPrompt(ctx, text) },
          { label: 'Copy', icon: 'copy', run: () => copyText(text) },
          'separator' as const,
        ]
      : []),
    { label: 'Edit', icon: 'edit', run: () => openEditMode(clickTarget) },
  ], { label: 'Document' });
}

export function _showCodeBlockContextMenu(
  ctx: ContextMenuContext,
  x: number,
  y: number,
  codeText: string
): void {
  const filePath = ctx.currentFile || 'Unknown File';
  openPointMenu({ x, y }, [
    {
      label: 'Send Code with Path',
      icon: 'mail',
      run: () => {
        const contentWithPath = `${codeText}\n\n---\nIn "${filePath}"`;
        sendToPrompt(ctx, contentWithPath);
      }
    },
    { label: 'Send Code to Prompt', icon: 'send', run: () => sendToPrompt(ctx, codeText) },
    'separator',
    { label: 'Copy Code Block', icon: 'copy', run: () => copyText(codeText) },
  ], { label: 'Code block' });
}

export function _showHeaderContextMenu(
  ctx: ContextMenuContext,
  x: number,
  y: number,
  sectionText: string,
  headerLevel: number
): void {
  const filePath = ctx.currentFile || 'Unknown File';
  const formattedContent = '#'.repeat(headerLevel) + ' ' + sectionText;
  openPointMenu({ x, y }, [
    {
      label: 'Send Section with Path',
      icon: 'mail',
      run: () => {
        const contentWithPath = `${formattedContent}\n\n---\nIn "${filePath}"`;
        sendToPrompt(ctx, contentWithPath);
      }
    },
    { label: 'Send Section to Prompt', icon: 'send', run: () => sendToPrompt(ctx, formattedContent) },
    'separator',
    { label: 'Copy Section as Markdown', icon: 'copy', run: () => copyText(formattedContent) },
  ], { label: 'Section' });
}

export function _showCodeSectionContextMenu(
  ctx: ContextMenuContext,
  x: number,
  y: number,
  sectionText: string
): void {
  const filePath = ctx.currentFile || 'Code File';
  const ext = ctx.getFileExtension(filePath);
  const language = window.syntaxHighlighter?.guessLanguage?.(filePath) || ext || '';
  const codeBlock = language
    ? `\`\`\`${language}\n${sectionText}\n\`\`\``
    : `\`\`\`\n${sectionText}\n\`\`\``;

  openPointMenu({ x, y }, [
    {
      label: 'Send with Path',
      icon: 'mail',
      run: () => {
        const content = `${codeBlock}\n\n---\nIn "${filePath}"`;
        sendToPrompt(ctx, content);
      }
    },
    { label: 'Send to Prompt', icon: 'send', run: () => sendToPrompt(ctx, codeBlock) },
    'separator',
    {
      label: 'Copy',
      icon: 'copy',
      run: () => {
        navigator.clipboard.writeText(sectionText);
        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
      }
    },
  ], { label: 'Code section' });
}

export function _handleCodeRightClick(
  ctx: ContextMenuContext,
  event: MouseEvent,
  codeElement: HTMLElement
): void {
  const lines = (codeElement.textContent || '').split('\n');
  const rect = codeElement.getBoundingClientRect();
  const computedStyle = window.getComputedStyle(codeElement);
  const lineHeight = parseFloat(computedStyle.lineHeight);
  const paddingTop = parseFloat(computedStyle.paddingTop) || 0;
  const relativeY = event.clientY - rect.top - paddingTop;
  const clickedLineIndex = Math.floor(relativeY / lineHeight);

  if (clickedLineIndex < 0 || clickedLineIndex >= lines.length) return;

  const section = extractCodeSection(lines, clickedLineIndex);
  if (section && section.trim()) {
    _showCodeSectionContextMenu(ctx, event.clientX + 5, event.clientY + 5, section);
  }
}
