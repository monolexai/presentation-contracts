interface TabManager {
    openFileInTab(path: string, focus?: boolean): void;
}

export interface DiffContext {
    get container(): HTMLElement | null;
    get tabManager(): TabManager | null;
    escapeHtml(str: string): string;
    win: Window;
}

export function loadDiffContent(
    ctx: DiffContext,
    diffContent: string,
    originalFilePath: string
): void {
    if (!ctx.container) return;

    if (ctx.tabManager) {
        const displayPath = `diff://${originalFilePath}`;
        ctx.tabManager.openFileInTab(displayPath, false);
    }

    const filename = originalFilePath.split('/').pop() || 'diff';

    let highlighted = diffContent;
    if (ctx.win.syntaxHighlighter) {
        highlighted = ctx.win.syntaxHighlighter.highlight(diffContent, 'diff');
    }

    const html = `
        <div class="code-file-viewer diff-viewer">
            <div class="diff-header">
                <span class="diff-filename">${ctx.escapeHtml(filename)}</span>
            </div>
            <div class="file-content">
                <pre class="hljs"><code>${highlighted}</code></pre>
            </div>
        </div>
    `;

    ctx.container.innerHTML = '';
    ctx.container.scrollTop = 0;

    const contentWrapper = document.createElement('div');
    contentWrapper.className = 'vmd-content code-mode';
    contentWrapper.innerHTML = html;
    ctx.container.appendChild(contentWrapper);

    setTimeout(() => {
        const event = new CustomEvent('codeViewerOpened', {
            detail: {
                element: ctx.container?.querySelector('pre code'),
                language: 'diff',
                content: diffContent,
                filePath: originalFilePath
            }
        });
        document.dispatchEvent(event);
    }, 100);
}
