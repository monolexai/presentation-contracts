import { openEditorSession, type DocumentHost, type EditorSession } from './document-session';

interface MdTabManager {
    getActiveTabInfo(): { id: string } | null;
}

interface EditorInstance {
    session?: EditorSession | null;
    init?(filePath: string, container: HTMLElement, content: string): Promise<void>;
    searchAndNavigate?(text: string): void;
}

interface JSONEditorInstance extends EditorInstance {
    openCodeEditorCallback?: (() => void) | null;
}

interface GitignoreEditorInstance extends EditorInstance {
    openCodeEditorCallback?: (() => void) | null;
}

interface NativeMdViewerClass {
    HTML_EXTENSIONS: string[];
    GITIGNORE_FILES: string[];
    CODE_EXTENSIONS: string[];
}

export interface EditorContext {
    container: HTMLElement | null;
    get currentFile(): string;
    set currentFile(val: string);
    get currentContent(): string;
    set currentContent(val: string);
    get pendingEditSearch(): string | null;
    set pendingEditSearch(val: string | null);
    tabManager: MdTabManager | null;
    updateContainer: () => void;
    getFileExtension: (path: string) => string;
    isCodeFile: (ext: string) => boolean;
    render: (content: string, ext: string, path: string) => void;
    findNearestTOCHeading: () => string | null;
    openCodeEditor: () => Promise<void>;
    openMDEditor: (force?: boolean) => Promise<void>;
    openGitignoreEditor: () => Promise<void>;
    documentHost: DocumentHost;
    win: Window;
    NativeMdViewer: NativeMdViewerClass;
}

function beginSession(ctx: EditorContext): EditorSession | null {
    const tabId = ctx.tabManager?.getActiveTabInfo()?.id ?? null;
    return tabId === null ? null : openEditorSession(tabId, ctx.currentFile, ctx.currentContent, ctx.documentHost);
}

export function findNearestTOCHeading(container: HTMLElement | null): string | null {
    const mdViewerContainer = document.getElementById('variable-md-content');
    if (!mdViewerContainer) return null;
    if (!container) return null;

    const scrollTop = mdViewerContainer.scrollTop;
    const containerRect = mdViewerContainer.getBoundingClientRect();

    const headings = Array.from(container.querySelectorAll('h1, h2, h3, h4, h5, h6'));

    let nearestHeading: string | null = null;
    let smallestDistance = Infinity;

    for (const heading of headings) {
        const rect = heading.getBoundingClientRect();
        const headingTop = rect.top - containerRect.top + scrollTop;

        if (headingTop <= scrollTop + 50) {
            const distance = scrollTop - headingTop;
            if (distance < smallestDistance) {
                smallestDistance = distance;
                nearestHeading = (heading.textContent || '').trim();
            }
        }
    }

    return nearestHeading;
}

export async function openEditor(ctx: EditorContext): Promise<void> {
    if (!ctx.currentFile || !ctx.currentContent) return;

    if (!ctx.pendingEditSearch) {
        ctx.pendingEditSearch = ctx.findNearestTOCHeading();
    }

    const fileExt = ctx.getFileExtension(ctx.currentFile);
    const isCodeFile = ctx.isCodeFile(fileExt);
    const isHtmlFile = ctx.NativeMdViewer.HTML_EXTENSIONS.includes(fileExt.toLowerCase());

    const fileName = ctx.currentFile.split('/').pop() || '';
    const isGitignoreFile = ctx.NativeMdViewer.GITIGNORE_FILES.includes(fileName);

    if (isGitignoreFile) {
        await ctx.openGitignoreEditor();
    } else if (isCodeFile || isHtmlFile) {
        await ctx.openCodeEditor();
    } else {
        await ctx.openMDEditor();
    }
}

export async function openCodeEditor(ctx: EditorContext): Promise<void> {
    ctx.updateContainer();

    if (!ctx.win.CodeEditor) {
        return;
    }

    const editor = new ctx.win.CodeEditor();
    editor.session = beginSession(ctx);
    if (editor.init && ctx.container) {
        await editor.init(ctx.currentFile, ctx.container, ctx.currentContent);
    }

    if (ctx.pendingEditSearch) {
        const searchText = ctx.pendingEditSearch;
        setTimeout(() => {
            if (editor.searchAndNavigate) {
                editor.searchAndNavigate(searchText);
            }
            ctx.pendingEditSearch = null;
        }, 100);
    }
}

export async function openMDEditor(ctx: EditorContext, forceMDEditor: boolean = false): Promise<void> {
    ctx.updateContainer();

    const fileExt = ctx.getFileExtension(ctx.currentFile);
    const isJSON = fileExt === 'json' && !forceMDEditor;

    if (isJSON) {
        if (!ctx.win.JSONEditor) {
            return;
        }
    } else {
        if (!ctx.win.MDEditor) {
            return;
        }
    }

    if (isJSON && ctx.win.JSONEditor) {
        const editor = new ctx.win.JSONEditor();
        editor.session = beginSession(ctx);

        editor.openCodeEditorCallback = function() {
            ctx.openCodeEditor();
        };

        if (editor.init && ctx.container) {
            await editor.init(ctx.currentFile, ctx.container, ctx.currentContent);
        }
    } else if (ctx.win.MDEditor) {
        const editor = new ctx.win.MDEditor();
        editor.session = beginSession(ctx);
        if (editor.init && ctx.container) {
            await editor.init(ctx.currentFile, ctx.container, ctx.currentContent);
        }

        if (ctx.pendingEditSearch && editor.searchAndNavigate) {
            const searchText = ctx.pendingEditSearch;
            setTimeout(() => {
                editor.searchAndNavigate!(searchText);
                ctx.pendingEditSearch = null;
            }, 100);
        }
    }
}

export async function openGitignoreEditor(ctx: EditorContext): Promise<void> {
    ctx.updateContainer();

    if (!ctx.win.GitignoreEditor) {
        return;
    }

    const editor = new ctx.win.GitignoreEditor();
    editor.session = beginSession(ctx);

    editor.openCodeEditorCallback = function() {
        ctx.openCodeEditor();
    };

    if (editor.init && ctx.container) {
        await editor.init(ctx.currentFile, ctx.container, ctx.currentContent);
    }
}
