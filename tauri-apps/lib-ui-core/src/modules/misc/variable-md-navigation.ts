export type HistoryEntry = string | { path: string; tabId: string | null };

interface LoadFileOptions {
    skipHistory?: boolean;
}

interface MdTabManager {
    activeTabId: string | null;
    activateTab(tabId: string): void;
    getTabByPath(filePath: string): { filePath?: string; mode?: 'viewer' | 'editor'; container?: HTMLElement } | null;
}

export interface NavigationContext {
    get historyIndex(): number;
    set historyIndex(val: number);
    get fileHistory(): HistoryEntry[];
    set fileHistory(val: HistoryEntry[]);
    get maxHistorySize(): number;
    get currentFile(): string;
    get isNavigating(): boolean;
    set isNavigating(val: boolean);
    get refreshDebounceTimer(): number | null;
    set refreshDebounceTimer(val: number | null);

    tabManager: MdTabManager | null;
    loadFile: (path: string, options: LoadFileOptions | boolean) => Promise<boolean>;
    updateContainer: () => void;

    updateNavigationState: () => void;
    addToHistory: (path: string) => void;

    win: Window;
}

export function addToHistory(ctx: NavigationContext, filePath: string): void {
    const tabId = ctx.tabManager ? ctx.tabManager.activeTabId : null;

    const historyEntry: HistoryEntry = tabId ? { path: filePath, tabId: tabId } : filePath;

    if (ctx.historyIndex < ctx.fileHistory.length - 1) {
        ctx.fileHistory = ctx.fileHistory.slice(0, ctx.historyIndex + 1);
    }

    const lastEntry = ctx.fileHistory[ctx.fileHistory.length - 1];
    const lastPath = typeof lastEntry === 'object' ? lastEntry.path : lastEntry;

    if (ctx.fileHistory.length === 0 || lastPath !== filePath) {
        ctx.fileHistory.push(historyEntry);

        if (ctx.fileHistory.length > ctx.maxHistorySize) {
            ctx.fileHistory.shift();
        } else {
            ctx.historyIndex++;
        }
    }

    ctx.updateNavigationState();

    if (ctx.win.urlHistory && ctx.win.urlHistoryIndex !== undefined) {
        const currentFilePath = ctx.win.urlHistory[ctx.win.urlHistoryIndex];
        if (currentFilePath !== filePath) {
            ctx.win.urlHistory = ctx.win.urlHistory.slice(0, ctx.win.urlHistoryIndex + 1);
            ctx.win.urlHistory.push(filePath);
            ctx.win.urlHistoryIndex = ctx.win.urlHistory.length - 1;
        }
    }
}

export async function goBack(ctx: NavigationContext): Promise<boolean> {
    if (ctx.historyIndex <= 0) {
        return false;
    }

    ctx.isNavigating = true;
    ctx.historyIndex--;
    const historyEntry = ctx.fileHistory[ctx.historyIndex];

    const targetPath = typeof historyEntry === 'object' ? historyEntry.path : historyEntry;
    const targetTabId = typeof historyEntry === 'object' ? historyEntry.tabId : null;

    if (targetTabId && ctx.tabManager && targetTabId !== ctx.tabManager.activeTabId) {
        ctx.tabManager.activateTab(targetTabId);
        ctx.updateContainer();
    }

    await ctx.loadFile(targetPath, true);

    ctx.isNavigating = false;
    ctx.updateNavigationState();
    return true;
}

export async function goForward(ctx: NavigationContext): Promise<boolean> {
    if (ctx.historyIndex >= ctx.fileHistory.length - 1) {
        return false;
    }

    ctx.isNavigating = true;
    ctx.historyIndex++;
    const historyEntry = ctx.fileHistory[ctx.historyIndex];

    const targetPath = typeof historyEntry === 'object' ? historyEntry.path : historyEntry;
    const targetTabId = typeof historyEntry === 'object' ? historyEntry.tabId : null;

    if (targetTabId && ctx.tabManager && targetTabId !== ctx.tabManager.activeTabId) {
        ctx.tabManager.activateTab(targetTabId);
        ctx.updateContainer();
    }

    await ctx.loadFile(targetPath, true);

    ctx.isNavigating = false;
    ctx.updateNavigationState();
    return true;
}

export function updateNavigationState(ctx: NavigationContext): void {
    const canGoBack = ctx.historyIndex > 0;
    const canGoForward = ctx.historyIndex < ctx.fileHistory.length - 1;

    window.dispatchEvent(new CustomEvent('mdviewer-navigation-update', {
        detail: {
            canGoBack,
            canGoForward,
            currentIndex: ctx.historyIndex,
            historyLength: ctx.fileHistory.length,
            history: ctx.fileHistory
        }
    }));

}

export async function refresh(ctx: NavigationContext): Promise<boolean> {
    if (ctx.currentFile && isEditingFile(ctx, ctx.currentFile)) {
        return false;
    }
    if (ctx.currentFile) {
        if (ctx.fileHistory.length === 0 ||
            ctx.fileHistory[ctx.historyIndex] !== ctx.currentFile) {
            ctx.addToHistory(ctx.currentFile);
        }

        await ctx.loadFile(ctx.currentFile, { skipHistory: true });
        return true;
    }
    return false;
}

function isFileStillOpen(ctx: NavigationContext, filePath: string): boolean {
    if (!ctx.tabManager) return true;
    return !!ctx.tabManager.getTabByPath(filePath);
}

function isEditingFile(ctx: NavigationContext, filePath: string): boolean {
    if (ctx.tabManager) {
        return ctx.tabManager.getTabByPath(filePath)?.mode === 'editor';
    }
    const content = document.getElementById('variable-md-content');
    const editors = '.variable-md-editor-container, .monaco-editor-container, .json-editor, .gitignore-editor';
    return !!content && (content.matches(editors) || content.querySelector(editors) !== null);
}

function announceDiskChange(filePath: string): void {
    window.dispatchEvent(new CustomEvent('md-editor-disk-changed', {
        detail: { path: filePath }
    }));
}

export function setupAutoRefresh(ctx: NavigationContext): void {
    ctx.refreshDebounceTimer = null;

    window.addEventListener('niia-watcher-file-change', (e: Event) => {
        const customEvent = e as CustomEvent<{ path?: string }>;
        if (!ctx.currentFile || !customEvent.detail || !customEvent.detail.path) return;

        if (customEvent.detail.path === ctx.currentFile) {
            if (!isFileStillOpen(ctx, ctx.currentFile)) {
                return;
            }

            if (isEditingFile(ctx, ctx.currentFile)) {
                announceDiskChange(ctx.currentFile);
                return;
            }

            if (ctx.refreshDebounceTimer !== null) {
                clearTimeout(ctx.refreshDebounceTimer);
            }
            ctx.refreshDebounceTimer = window.setTimeout(async () => {
                try {
                    if (!isFileStillOpen(ctx, ctx.currentFile)) {
                        return;
                    }
                    if (isEditingFile(ctx, ctx.currentFile)) {
                        announceDiskChange(ctx.currentFile);
                        return;
                    }

                    const mdViewerContainer = ctx.tabManager?.getTabByPath(ctx.currentFile)?.container
                        ?? document.getElementById('variable-md-content');
                    const scrollTop = mdViewerContainer ? mdViewerContainer.scrollTop : 0;

                    await ctx.loadFile(ctx.currentFile, { skipHistory: true });

                    if (mdViewerContainer && scrollTop > 0) {
                        setTimeout(() => {
                            mdViewerContainer.scrollTop = scrollTop;
                        }, 100);
                    }

                    if (ctx.win.showToast) {
                        const fileName = ctx.currentFile.split('/').pop();
                        ctx.win.showToast(`Reloaded ${fileName}`, 'info');
                    }
                } catch (error) {
                }
            }, 500);
        }
    });
}

export function setupKeyboardShortcuts(
    goBackFn: () => Promise<boolean>,
    goForwardFn: () => Promise<boolean>
): void {
    document.addEventListener('keydown', async (e) => {
        const active = document.activeElement;
        const isInput = active instanceof HTMLInputElement || 
                        active instanceof HTMLTextAreaElement || 
                        active?.getAttribute('contenteditable') === 'true';
        
        if (isInput) return;

        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === '[') {
            e.preventDefault();
            await goBackFn();
        }
        else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === ']') {
            e.preventDefault();
            await goForwardFn();
        }
    });
}
