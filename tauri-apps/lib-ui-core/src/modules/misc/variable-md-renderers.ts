interface ViewerInstance {
    sendToPrompt?: ((text: string) => void) | null;
    copyText?: ((text: string) => void) | null;
    editCallback?: (() => void) | ((filePath: string, content: string) => void) | null;
    init?(container: HTMLElement, content: string, filePath: string): void | Promise<void>;
}

export interface RendererContext {
    container: HTMLElement | null;
    get currentFile(): string;
    set currentFile(val: string);
    get currentContent(): string;
    set currentContent(val: string);
    holdHtmlViewer(container: HTMLElement, viewer: ViewerInstance & { destroy(): void }): void;
    htmlFileReloaded(filePath: string, content: string): void;
    get currentJsonViewer(): ViewerInstance | null;
    set currentJsonViewer(val: ViewerInstance | null);
    updateContainer: () => void;
    sendToPrompt: (text: string) => void;
    copyText: (text: string) => void;
    openEditor: () => Promise<void>;
    win: Window;
}

export async function renderHTMLFile(
    ctx: RendererContext,
    htmlContent: string,
    filePath: string,
    targetContainer: HTMLElement | null = null,
    skipFileSet: boolean = false
): Promise<void> {
    if (!ctx.win.HTMLViewer) {
        const container = targetContainer || ctx.container;
        if (container) {
            container.innerHTML = '<p class="data-viewer-unavailable" role="alert">HTMLViewer module not loaded</p>';
        }
        return;
    }

    const container = targetContainer || ctx.container;
    if (!targetContainer) {
        ctx.updateContainer();
    }
    if (!container) return;

    const htmlViewer = new ctx.win.HTMLViewer();

    ctx.holdHtmlViewer(container, htmlViewer);
    htmlViewer.onReloaded = (content) => ctx.htmlFileReloaded(filePath, content);

    htmlViewer.sendToPrompt = ctx.sendToPrompt;
    htmlViewer.copyText = ctx.copyText;

    if (htmlViewer.init) {
        await htmlViewer.init(container, htmlContent, filePath);
    }

    if (!skipFileSet) {
        ctx.currentFile = filePath;
        ctx.currentContent = htmlContent;
    }

    setTimeout(function() {
        if (!container) return;
        const iframeElement = container.querySelector('iframe');
        if (iframeElement) {
            try {
                const bodyElement = iframeElement.contentDocument?.body;
                const event = new CustomEvent('htmlViewerOpened', {
                    detail: {
                        element: bodyElement || null,
                        content: htmlContent,
                        filePath: filePath,
                        iframe: iframeElement
                    }
                });
                document.dispatchEvent(event);
            } catch (e) {
                const event = new CustomEvent('htmlViewerOpened', {
                    detail: {
                        element: null,
                        content: htmlContent,
                        filePath: filePath,
                        iframe: iframeElement
                    }
                });
                document.dispatchEvent(event);
            }
        }
    }, 100);
}

export function renderJSONFile(
    ctx: RendererContext,
    jsonContent: string,
    filePath: string,
    targetContainer: HTMLElement | null = null,
    skipFileSet: boolean = false
): void {
    if (!ctx.win.JSONViewer) {
        const container = targetContainer || ctx.container;
        if (container) {
            container.innerHTML = '<p class="data-viewer-unavailable" role="alert">JSONViewer module not loaded</p>';
        }
        return;
    }

    const container = targetContainer || ctx.container;
    if (!targetContainer) {
        ctx.updateContainer();
    }
    if (!container) return;

    const jsonViewer = new ctx.win.JSONViewer();

    ctx.currentJsonViewer = jsonViewer;

    jsonViewer.sendToPrompt = ctx.sendToPrompt;
    jsonViewer.copyText = ctx.copyText;

    jsonViewer.editCallback = function() {
        ctx.openEditor();
    };

    if (jsonViewer.init) {
        jsonViewer.init(container, jsonContent, filePath);
    }

    if (!skipFileSet) {
        ctx.currentFile = filePath;
        ctx.currentContent = jsonContent;
    }

    setTimeout(function() {
        if (!container) return;
        const jsonViewerElement = container.querySelector('.json-tree-node');
        const event = new CustomEvent('jsonViewerOpened', {
            detail: {
                element: jsonViewerElement,
                content: jsonContent,
                filePath: filePath
            }
        });
        document.dispatchEvent(event);
    }, 100);
}

export function renderGitignoreFile(
    ctx: RendererContext,
    content: string,
    filePath: string,
    targetContainer: HTMLElement | null = null
): void {
    if (!ctx.win.GitignoreViewer) {
        const container = targetContainer || ctx.container;
        if (container) {
            container.innerHTML = '<p class="data-viewer-unavailable" role="alert">GitignoreViewer module not loaded</p>';
        }
        return;
    }

    const container = targetContainer || ctx.container;
    if (!targetContainer) {
        ctx.updateContainer();
    }
    if (!container) return;

    const gitignoreViewer = new ctx.win.GitignoreViewer();

    gitignoreViewer.copyText = ctx.copyText;

    gitignoreViewer.editCallback = function() {
        ctx.openEditor();
    };

    if (gitignoreViewer.init) {
        gitignoreViewer.init(container, content, filePath);
    }

    setTimeout(function() {
        const event = new CustomEvent('gitignoreViewerOpened', {
            detail: {
                content: content,
                filePath: filePath
            }
        });
        document.dispatchEvent(event);
    }, 100);
}
