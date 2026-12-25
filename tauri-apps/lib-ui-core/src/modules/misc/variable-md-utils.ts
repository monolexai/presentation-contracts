export function escapeHtml(str: string): string {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

export function escapeAttr(str: string): string {
    return escapeHtml(str)
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function buildFontFamily(fallbackFont: string, isAscii: boolean = false): string {
    if (!fallbackFont && !isAscii) {
        const emoji = localStorage.getItem('mdViewerEmojiFont') || 'system';
        const system = ['-apple-system', 'BlinkMacSystemFont', "'SF Pro Text'", 'system-ui', "'Helvetica Neue'", 'sans-serif'];
        return (emoji !== 'system' ? [`'${emoji}'`, ...system] : system).join(', ');
    }
    if (!fallbackFont) {
        fallbackFont = 'CodexMono, CodexMono EA';
    }

    const fonts: string[] = [];

    if (fallbackFont.includes(',')) {
        const fontList = fallbackFont.split(',').map(f => f.trim());
        fonts.push(...fontList);
    } else {
        fonts.push(fallbackFont);
    }

    const emojiFont = isAscii
        ? (localStorage.getItem('mdViewerAsciiEmojiFont') || 'CodexMono Emoji')
        : (localStorage.getItem('mdViewerEmojiFont') || 'system');

    if (emojiFont !== 'system') {
        fonts.push(`'${emojiFont}'`);
    }

    fonts.push('SF Mono', 'Monaco', 'Menlo');

    fonts.push('Consolas', "'Courier New'", 'monospace');

    return fonts.join(', ');
}

export function resolveRelativePath(relativePath: string, currentFile: string | null): string {
    if (!currentFile) {
        return relativePath;
    }

    if (relativePath.startsWith('/') || relativePath.includes(':')) {
        return relativePath;
    }

    const currentDir = currentFile.substring(0, currentFile.lastIndexOf('/'));

    const parts = relativePath.split('/');
    const dirParts = currentDir.split('/');

    for (const part of parts) {
        if (part === '..') {
            dirParts.pop();
        } else if (part !== '.') {
            dirParts.push(part);
        }
    }

    return dirParts.join('/');
}
