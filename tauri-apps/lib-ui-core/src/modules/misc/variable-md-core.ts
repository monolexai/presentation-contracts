import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";

import {
  ContextMenuContext,
  getTextNodeAt as _getTextNodeAt,
  expandToSentence as _expandToSentence,
  getParagraphElement as _getParagraphElement,
  getIndentLevel as _getIndentLevel,
  extractCodeSection as _extractCodeSection,
  sendWithPath as _sendWithPath,
  sendToPrompt as _sendToPrompt,
  copyText as _copyText,
  _showContextMenu,
  _showCodeBlockContextMenu,
  _showHeaderContextMenu,
  _showCodeSectionContextMenu,
  _handleCodeRightClick,
} from './variable-md-context-menu';

import {
  StyleContext,
  updateDynamicStyles as _updateDynamicStyles,
  injectStyles as _injectStyles,
} from './variable-md-styles';

import { updateNarrowModeCSS } from './fonts-mdviewer';

import { renderMermaidDiagrams } from '../mdx/mdx-parser';
import DOMPurify from 'dompurify';

import {
  BoxContext,
  setupBoxExpansion as _setupBoxExpansion,
  doUpdate as _doUpdate,
  initDragging as _initDragging,
} from './variable-md-box';

import {
  applyStoredHeadingModes,
  refreshTreeOverlay,
  HEADING_MODE_EVENT,
} from './variable-md-tree';

import {
  NavigationContext,
  HistoryEntry,
  addToHistory as _addToHistory,
  goBack as _goBack,
  goForward as _goForward,
  updateNavigationState as _updateNavigationState,
  refresh as _refresh,
  setupAutoRefresh as _setupAutoRefresh,
  setupKeyboardShortcuts as _setupKeyboardShortcuts,
} from './variable-md-navigation';

import {
  EditorContext,
  findNearestTOCHeading as _findNearestTOCHeading,
  openEditor as _openEditor,
  openCodeEditor as _openCodeEditor,
  openMDEditor as _openMDEditor,
  openGitignoreEditor as _openGitignoreEditor,
} from './variable-md-editors';
import type { DocumentHost, EditState } from './document-session';
import { askDialog } from '../core/ask-dialog';

import {
  RendererContext,
  renderHTMLFile as _renderHTMLFile,
  renderJSONFile as _renderJSONFile,
  renderGitignoreFile as _renderGitignoreFile,
} from './variable-md-renderers';

import {
  adjustColorLightness as _adjustColorLightness,
  updateTextLightness as _updateTextLightness,
} from './variable-md-color';

import { DOCUMENT_OUTLINE_EVENT, drawDocumentHead, questionWords, type DocumentHeadActions, type DocumentKind } from './document-head';
import { DOCUMENT_ROW_EVENT, type DocumentRowSource, type RowTab } from './document-row';

import { wrapEmojisInElement as _wrapEmojisInElement } from './variable-md-emoji';

import {
  escapeHtml as _escapeHtml,
  buildFontFamily as _buildFontFamily,
  resolveRelativePath as _resolveRelativePath,
} from './variable-md-utils';

import {
  findEditPosition as _findEditPosition,
  findPreviousHeader as _findPreviousHeader,
  extractSearchText as _extractSearchText,
  fallbackSendToPrompt as _fallbackSendToPrompt,
} from './variable-md-edit';

import {
  DiffContext,
  loadDiffContent as _loadDiffContent,
} from './variable-md-diff';

import {
  SettingsContext,
  applyStoredFontSettings as _applyStoredFontSettings,
} from './variable-md-settings';

interface TauriFS {
    checkFile(path: string): Promise<boolean>;
    readFile(path: string, encoding?: string): Promise<string>;
    readMonolexProtocol(url: string): Promise<string>;
    readNiiaProtocol(url: string): Promise<string>;
}

interface TauriAPI {
    openExternal(url: string): Promise<void>;
}

interface VmdInstance {
    scale: number;
    update(): void;
    container?: HTMLElement;
}

interface VmdManager {
    instances: Record<string, VmdInstance>;
    scale: number;
    fitScale: number;
    mode: string;
    register(id: string, instance: VmdInstance): void;
    updateAll(): void;
    createUnifiedControls(): void;
}

interface MdProcessor {
    process(content: string): string;
}

interface ViewerInstance {
    destroy(): void;
}

interface LoadFileOptions {
    skipHistory?: boolean;
    skipUrlUpdate?: boolean;
}

interface PopupPreElement extends HTMLPreElement {
    wheelCleanup?: () => void;
}

interface MdTabInfo {
    id: string;
    mdViewer?: NativeMdViewer;
    container?: HTMLElement;
    content?: string;
    filePath?: string;
    extension?: string;
    mode?: 'viewer' | 'editor';
    viewerType?: string;
    history?: string[];
    historyIndex?: number;
}

interface MdTabManager {
    activeTabId: string | null;
    tabs: Map<string, MdTabInfo>;
    getActiveTabInfo(): MdTabInfo | null;
    getActiveContainer(): HTMLElement | null;
    initialize(viewer: NativeMdViewer): void;
    openFileInTab(filePath: string, focus?: boolean): string;
    updateTabPath(tabId: string, filePath: string): void;
    activateTab(tabId: string): void;
    closeTab(tabId: string): boolean;
    setTabMode(tabId: string | null, mode: 'viewer' | 'editor'): boolean;
    getTabMode(tabId?: string): 'viewer' | 'editor' | null;
    findViewerTabByExt(extension: string): MdTabInfo | null;
    setTabTitle(tabId: string | null, title: string): boolean;
    setTabViewerType(tabId: string | null, viewerType: string): boolean;
    getTabByViewerType(viewerType: string): MdTabInfo | null;
    getTabByPath(filePath: string): MdTabInfo | null;
    getTabHead?(tabId: string): HTMLElement | null;
    getTabContainer?(tabId: string): HTMLElement | null;
    setTabDirty?(tabId: string, dirty: boolean): void;
    stepHistory?(tabId: string, delta: -1 | 1): boolean;
    activeSetKey?: number | null;
    isInActiveSet?(tabId: string): boolean;
}

interface MonacoRequire {
    config(options: { paths?: Record<string, string> }): void;
    (deps: string[], callback: (...modules: unknown[]) => void): void;
}

interface MDParserClass {
    new(): MdProcessor;
}

interface MDViewerTabManagerClass {
    new(): MdTabManager;
}

interface EditorInstance {
    setContent(c: string): void;
    setFilePath(p: string): void;
    show(): void;
    init?(filePath: string, container: HTMLElement | null, content: string): Promise<void>;
    searchAndNavigate?(search: string): void;
    openCodeEditorCallback?: (filePath: string, content: string, search?: string) => void;
}

interface CodeEditorClass {
    new(): EditorInstance;
}
interface JSONEditorClass {
    new(): EditorInstance;
}
interface GitignoreEditorClass {
    new(): EditorInstance;
}
interface MDEditorClass {
    new(): EditorInstance;
}
interface HTMLViewerInstance extends ViewerInstance {
    render(c: string, p: string): void;
    init?(container: HTMLElement, content: string, filePath: string): Promise<void>;
    sendToPrompt?: (text: string) => void;
    copyText?: (text: string) => void;
}

interface JSONViewerInstance extends ViewerInstance {
    render(c: string, p: string): void;
    init?(container: HTMLElement, content: string, filePath: string): void;
    sendToPrompt?: (text: string) => void;
    copyText?: (text: string) => void;
    editCallback?: (filePath: string, content: string) => void;
}

interface HTMLViewerClass {
    new(): HTMLViewerInstance;
}
interface JSONViewerClass {
    new(): JSONViewerInstance;
}
interface GitignoreViewerInstance {
    init(container: HTMLElement, content: string, filePath: string): void;
    copyText?: (text: string) => void;
    editCallback?: () => void;
    destroy?(): void;
}
interface GitignoreViewerClass {
    new(): GitignoreViewerInstance;
}
interface UrlBarHub {
    setPath(path: string, options?: { isProtocol?: boolean; protocol?: string }): void;
}
interface SyntaxHighlighter {
    guessLanguage(filename: string): string | null;
    highlight(content: string, language: string): string;
}
interface MarkdownSanitizer {
    sanitize(content: string): string;
}

interface ContextMenuManager {
    init(viewer: NativeMdViewer): void;
    destroy(): void;
    show(x: number, y: number, options: unknown): void;
    hide(): void;
}

type WindowWithGlobals = typeof window & {
    vmdManager?: VmdManager;
    mdTabManager?: MdTabManager;
    showToast?: (message: string, type?: string) => void;
    hljs?: { highlightElement(el: HTMLElement): void; highlightAll(): void };
    marked?: { parse(content: string): string };
    NativeMdViewer?: typeof NativeMdViewer;
    nativeMdViewer?: NativeMdViewer;
    MDParser?: MDParserClass;
    MDViewerTabManager?: MDViewerTabManagerClass;
    require?: MonacoRequire;
    define?: unknown;
    monaco?: unknown;
    renderMarkdown?: (content: string, fileExt?: string, filePath?: string) => void;
    monolexBasePath?: string;
    niiaBasePath?: string;
    addToHistory?: (path: string) => void;
    updateUrlBar?: (path: string) => void;
    urlBarHub?: UrlBarHub;
    syntaxHighlighter?: SyntaxHighlighter;
    markdownSanitizer?: MarkdownSanitizer;
    CodeEditor?: CodeEditorClass;
    JSONEditor?: JSONEditorClass;
    MDEditor?: MDEditorClass;
    HTMLViewer?: HTMLViewerClass;
    JSONViewer?: JSONViewerClass;
    GitignoreViewer?: GitignoreViewerClass;
    GitignoreEditor?: GitignoreEditorClass;
    urlHistoryIndex?: number;
    urlHistory?: Array<{ path: string; tabId?: string }>;
    SVGIcons?: { createElement(name: string, options?: { size?: number; className?: string }): SVGElement };
    PromptUtils?: {
        insertTextAtCursor(text: string, options?: { separator?: string; visualFeedback?: boolean }): void;
    };
};

const win = window as WindowWithGlobals;

const tauriFS: TauriFS = {
    async checkFile(path: string): Promise<boolean> {
        return await invoke<boolean>('check_file', { path });
    },
    async readFile(path: string, encoding?: string): Promise<string> {
        if (encoding === 'base64') {
            return await invoke<string>('read_file_base64', { path });
        }
        return await invoke<string>('read_file', { path });
    },
    async readMonolexProtocol(url: string): Promise<string> {
        return await invoke<string>('read_monolex_protocol', { url });
    },
    async readNiiaProtocol(url: string): Promise<string> {
        return await invoke<string>('read_niia_protocol', { url });
    }
};

const tauriAPI: TauriAPI = {
    async openExternal(url: string): Promise<void> {
        await openUrl(url);
    }
};

if (!win.vmdManager) {
    win.vmdManager = {
        instances: {},
        scale: 1,
        fitScale: 1,
        mode: 'fit',

        register(id: string, instance: VmdInstance): void {
            this.instances[id] = instance;
        },

        updateAll(): void {
            Object.values(this.instances).forEach((instance: VmdInstance) => {
                instance.scale = this.scale;
                instance.update();
            });
        },



        createUnifiedControls(): void {
        }
    };
}

class NativeMdViewer {
    static CODE_EXTENSIONS = ['js', 'jsx', 'ts', 'tsx', 'py', 'rs', 'go', 'java', 'cpp', 'c', 'h', 'hpp',
                             'cs', 'php', 'rb', 'swift', 'kt', 'scala', 'r', 'sql', 'sh', 'bash',
                             'xml', 'css', 'scss', 'yaml', 'yml', 'toml', 'ini',
                             'plist', 'cfg', 'conf', 'log', 'env', 'properties', 'gradle', 'cmake',
                             'diff', 'patch'];

    static HTML_EXTENSIONS = ['html', 'htm'];

    static JSON_EXTENSIONS = ['json'];

    static MARKDOWN_EXTENSIONS = ['md', 'mdx', 'markdown', 'txt', 'aiin', 'niia', 'mn', 'mono', 'monolex'];

    static IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp'];

    static BINARY_EXTENSIONS = [
        'exe', 'dll', 'so', 'dylib', 'bin', 'app', 'dmg', 'pkg', 'deb', 'rpm',
        'zip', 'tar', 'gz', 'bz2', 'xz', '7z', 'rar', 'iso',
        'mp3', 'mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'wav', 'flac', 'aac', 'ogg',
        'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp',
        'ttf', 'otf', 'woff', 'woff2', 'eot',
        'db', 'sqlite', 'sqlite3',
        'o', 'a', 'class', 'pyc', 'pyo', 'wasm'
    ];

    static GITIGNORE_FILES = ['.gitignore', '.gitattributes', '.npmignore', '.dockerignore'];

    static EMOJI_REGEX = /\p{Extended_Pictographic}/gu;

    container: HTMLElement | null;
    currentContent: string;
    scale: number;
    resizeSignalHandler: (() => void) | null;
    resizeSignalsInitialized: boolean;
    windowResizeUnlisten: UnlistenFn | null;
    currentFile: string;
    interactiveMode: boolean;
    tabManager: MdTabManager | null;
    _defaultContainer: HTMLElement | null;
    supportedExtensions: string[];
    mdProcessor: MdProcessor | null;
    monacoLoadPromise: Promise<void> | null;
    fileHistory: Array<string | { path: string; tabId: string | null }>;
    historyIndex: number;
    maxHistorySize: number;
    isNavigating: boolean;
    monolexBasePath: string;
    niiaBasePath: string;
    currentJsonViewer: JSONViewerInstance | null;
    htmlViewers: Map<HTMLElement, ViewerInstance>;
    pendingEditSearch: string | null;
    urlHistoryIndex: number;
    updateTimer: ReturnType<typeof setTimeout> | null;
    refreshDebounceTimer: ReturnType<typeof setTimeout> | null;
    _selectTimer: ReturnType<typeof setTimeout> | null;
    initialized: boolean;
    vmdManagerId: string;
    embeddedContextMenuBound: WeakSet<HTMLElement>;
    private readonly troubles = new Map<string, string>();
    private readonly editStates = new Map<string, EditState>();

    constructor() {
        this.container = null;
        this.currentContent = '';
        this.scale = 1;
        this.resizeSignalHandler = null;
        this.resizeSignalsInitialized = false;
        this.windowResizeUnlisten = null;
        this.currentFile = '';
        this.interactiveMode = localStorage.getItem('mdViewerInteractiveMode') !== 'false';

        this.tabManager = null;
        this._defaultContainer = null;

        this.supportedExtensions = [
            '.md', '.mdx', '.txt', '.aiin', '.niia', '.mn', '.mono', '.monolex', '.yml', '.yaml',
            '.js', '.jsx', '.ts', '.tsx', '.py', '.rs', '.go', '.java', '.cpp', '.c', '.h', '.hpp',
            '.cs', '.php', '.rb', '.swift', '.kt', '.scala', '.r', '.sql', '.sh', '.bash',
            '.json', '.xml', '.html', '.css', '.scss', '.sass', '.less', '.toml', '.ini',
            '.plist', '.cfg', '.conf', '.log', '.env', '.properties', '.gradle', '.cmake',
            '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico', '.bmp'
        ];

        this.mdProcessor = win.MDParser ? new win.MDParser() : null;

        this.monacoLoadPromise = null;

        this.fileHistory = [];
        this.historyIndex = -1;
        this.maxHistorySize = 50;
        this.isNavigating = false;

        this.monolexBasePath = '';
        this.niiaBasePath = '';

        this.currentJsonViewer = null;
        this.htmlViewers = new Map();
        this.pendingEditSearch = null;

        this.urlHistoryIndex = 0;
        this.updateTimer = null;
        this.refreshDebounceTimer = null;
        this._selectTimer = null;
        this.initialized = false;
        this.vmdManagerId = 'native-md-viewer';
        this.embeddedContextMenuBound = new WeakSet<HTMLElement>();

        const self = this;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function() {
                self.init();
            });
        } else {
            this.init();
        }
    }

    async loadMonacoForTOC() {
        if (this.monacoLoadPromise) {
            return this.monacoLoadPromise;
        }

        this.monacoLoadPromise = new Promise<void>((resolve, reject) => {
            const originalRequire = win.require;
            const originalDefine = win.define;

            const script = document.createElement('script');
            script.src = '/lib/monaco-editor/vs/loader.js';
            script.onload = function() {
                if (win.require) {
                    win.require.config({
                        paths: { 'vs': '/lib/monaco-editor/vs' }
                    });

                    win.require(['vs/editor/editor.main'], function() {

                        if (originalRequire) win.require = originalRequire;
                        if (originalDefine) win.define = originalDefine;

                        resolve();
                    });
                } else {
                    reject(new Error('Monaco require not available'));
                }
            };
            script.onerror = function() {
                reject(new Error('Failed to load Monaco Editor'));
            };
            document.head.appendChild(script);
        });

        return this.monacoLoadPromise;
    }

    init() {
        if (this.initialized) {
            return;
        }

        this._defaultContainer = document.getElementById('variable-md-content');
        this.container = this._defaultContainer;

        if (!this.container) {
            if (win.showToast) {
                win.showToast('Markdown viewer container missing', 'error');
            }
            return;
        }

        applyStoredHeadingModes();
        document.addEventListener(HEADING_MODE_EVENT, () => {
            if (this.editingInFront()) return;
            this.update(true);
        });

        if (win.MDViewerTabManager) {
            this.tabManager = new win.MDViewerTabManager() as MdTabManager;
            if (this.tabManager && this.tabManager.initialize) {
                this.tabManager.initialize(this);
                this.updateContainer();
            } else {
            }
        } else {
        }

        window.addEventListener('md-tab-closing', (event) => {
            const container: unknown = event instanceof CustomEvent ? event.detail?.container : null;
            if (container instanceof HTMLElement) this.releaseHtmlViewer(container);
        });

        this.container.style.padding = '0';
        this.container.style.height = '100%';

        this.applyStoredFontSettings();

        this.injectStyles();
        this.updateDynamicStyles();

        const breakpoint = parseInt(localStorage.getItem('mdViewerNarrowBreakpoint') || '500', 10);
        updateNarrowModeCSS(breakpoint);

        try {
            invoke<string>('get_monolex_base_path')
                .then((p: string) => { if (p) this.monolexBasePath = p.endsWith('/') ? p : p + '/'; })
                .catch(() => {});
            invoke<string>('get_niia_base_path')
                .then((p: string) => { if (p) this.niiaBasePath = p.endsWith('/') ? p : p + '/'; })
                .catch(() => {});
        } catch (_) {}

        this.bindEvents();
        this.setupResizeSignals();

        this.setupKeyboardShortcuts();

        const debugDiv = document.getElementById('md-history-debug');
        if (debugDiv) {
            debugDiv.remove();
        }

        const self = this;
        win.renderMarkdown = function(content: string, fileExt?: string, filePath?: string): void {
            self.render(content, fileExt || '', filePath || null);
        };

        this.setupAutoRefresh();

        win.vmdManager?.register(this.vmdManagerId, this as unknown as VmdInstance);
        win.vmdManager?.createUnifiedControls();

        window.addEventListener("md-tab-history-navigate", async (e: Event) => {
            const customEvent = e as CustomEvent<{ tabId: string; filePath: string; historyIndex: number }>;
            const { filePath } = customEvent.detail;
            if (!filePath) return;

            await this.loadFile(filePath, { skipHistory: true });
        });

        this.initialized = true;
    }

    applyStoredFontSettings(): void {
        _applyStoredFontSettings(this.getSettingsContext());
    }

    setupBoxExpansion(): void {
        _setupBoxExpansion(this.getBoxContext());
    }

    wrapEmojisInElement(element: HTMLElement): void {
        _wrapEmojisInElement(element);
    }

    loadDiffContent(diffContent: string, originalFilePath: string): void {
        _loadDiffContent(this.getDiffContext(), diffContent, originalFilePath);
    }

    async loadFile(filePath: string, options: LoadFileOptions | boolean = {}): Promise<boolean> {
        let opts: LoadFileOptions;
        if (typeof options === 'boolean') {
            opts = { skipHistory: options };
        } else {
            opts = options;
        }

        const { skipHistory = false, skipUrlUpdate = false } = opts;
        const setAtStart = this.tabManager?.activeSetKey;

        let displayPath = filePath;
        let monolexBase = this.monolexBasePath;
        let niiaBase = this.niiaBasePath;
        try {
            if (!monolexBase) {
                const p = await invoke<string>('get_monolex_base_path');
                monolexBase = p ? (p.endsWith('/') ? p : p + '/') : '';
                this.monolexBasePath = monolexBase;
            }
            if (!niiaBase) {
                const p2 = await invoke<string>('get_niia_base_path');
                niiaBase = p2 ? (p2.endsWith('/') ? p2 : p2 + '/') : '';
                this.niiaBasePath = niiaBase;
            }
        } catch (_) {}

        if (monolexBase && filePath.includes(monolexBase)) {
            const relPath = filePath.split(monolexBase)[1];
            displayPath = `monolex://${relPath}`;
        } else if (niiaBase && filePath.includes(niiaBase)) {
            const relPath = filePath.split(niiaBase)[1];
            displayPath = `niia://${relPath}`;
        }

        if (!skipUrlUpdate && win.urlBarHub) {
            win.urlBarHub.setPath(displayPath, {
                source: 'mdViewer',
                addToHistory: !skipHistory && !this.isNavigating
            });
        }

        try {
            const ext = filePath.toLowerCase().match(/\.[^.]+$/);
            const extName = ext ? ext[0].substring(1) : '';
            const fileNameOnly = filePath.split('/').pop() || '';

            if (extName && NativeMdViewer.BINARY_EXTENSIONS.includes(extName)) {
                this.showError(`Cannot open binary file: .${extName}`);
                return false;
            }

            const fileExists = await tauriFS.checkFile(filePath);
            if (!fileExists) {
                this.readFailed(displayPath, 'not found');
                return false;
            }

            const imageExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico', '.bmp'];
            const isImage = ext ? imageExtensions.includes(ext[0].toLowerCase()) : false;

            let content;
            if (isImage) {
                content = await tauriFS.readFile(filePath, 'base64');
            } else {
                content = await tauriFS.readFile(filePath);
            }

            if (this.tabManager && this.tabManager.activeSetKey !== setAtStart) return false;

            this.currentFile = displayPath;

            if (!this.isNavigating && !skipHistory) {
                this.addToHistory(displayPath);

            }

            const fileExtForRender = ext ? ext[0].substring(1) : fileNameOnly;
            await this.render(content, fileExtForRender, displayPath);

            this.updateNavigationState();

            return true;
        } catch (error) {
            const errMsg = error instanceof Error ? error.message : String(error);
            this.readFailed(displayPath, `Not read - ${errMsg}`);
            return false;
        }
    }

    updateDynamicStyles() {
        _updateDynamicStyles(this.getStyleContext());
    }

    injectStyles() {
        _injectStyles(this.getStyleContext());
    }

    updateContainer() {
        if (this.tabManager) {
            this.container = this.tabManager.getActiveContainer();
        } else {
            this.container = this._defaultContainer;
        }
    }

    private holdHtmlViewer(container: HTMLElement, viewer: ViewerInstance): void {
        this.releaseHtmlViewer(container);
        this.htmlViewers.set(container, viewer);
    }

    private releaseHtmlViewer(container: HTMLElement | null): void {
        const viewer = container ? this.htmlViewers.get(container) : undefined;
        if (!container || !viewer) return;
        this.htmlViewers.delete(container);
        viewer.destroy();
    }

    private htmlFileReloaded(filePath: string, content: string): void {
        const tab = this.tabManager?.getTabByPath(filePath);
        if (tab) tab.content = content;
        if (this.currentFile === filePath) this.currentContent = content;
    }

    async render(content: string, fileExt: string, filePath: string | null = null): Promise<void> {
        const held = filePath ? this.tabManager?.getTabByPath(filePath) : null;
        if (held?.mode === 'editor') {
            this.tabManager?.activateTab(held.id);
            return;
        }

        if (this.currentJsonViewer && typeof this.currentJsonViewer.destroy === 'function') {
            this.currentJsonViewer.destroy();
            this.currentJsonViewer = null;
        }

        let renderTabId: string | null = null;
        if (this.tabManager && filePath) {
            const tabId = this.tabManager.openFileInTab(filePath, false);
            if (!tabId) return;
            renderTabId = tabId || null;
            const tab = tabId ? this.tabManager.tabs.get(tabId) : null;
            if (tab) {
                tab.content = content;
                this.container = tab.container ?? null;
            }
            if (renderTabId !== null) this.troubles.delete(renderTabId);
            window.dispatchEvent(new CustomEvent(DOCUMENT_ROW_EVENT));
        } else {
            this.updateContainer();
            renderTabId = this.tabManager?.activeTabId ?? null;
        }

        if (!this.container) {
            return;
        }

        this.releaseHtmlViewer(this.container);

        if (win.markdownSanitizer && fileExt === 'md') {
            content = win.markdownSanitizer.sanitize(content);
        }
        this.currentContent = content;

        if (filePath && win.urlBarHub) {
            win.urlBarHub.setPath(filePath, {
                source: 'mdViewerRender',
                addToHistory: true
            });
        }

        const fileName = filePath ? filePath.split('/').pop() || '' : '';

        const isMarkdownFile = NativeMdViewer.MARKDOWN_EXTENSIONS.includes(fileExt.toLowerCase());
        const isHtmlFile = NativeMdViewer.HTML_EXTENSIONS.includes(fileExt.toLowerCase());
        const isJsonFile = NativeMdViewer.JSON_EXTENSIONS.includes(fileExt.toLowerCase());
        const isImageFile = NativeMdViewer.IMAGE_EXTENSIONS.includes(fileExt.toLowerCase());

        const isGitignoreFile = NativeMdViewer.GITIGNORE_FILES.includes(fileName) ||
                               NativeMdViewer.GITIGNORE_FILES.includes(fileExt);

        const isCodeFile = !isMarkdownFile && !isHtmlFile && !isJsonFile && !isImageFile && !isGitignoreFile;

        if (filePath) {
            const monolexBase = this.monolexBasePath;
            const niiaBase = this.niiaBasePath;

            if (monolexBase && filePath.includes(monolexBase)) {
                const relPath = filePath.split(monolexBase)[1];
                filePath = `monolex://${relPath}`;
            } else if (niiaBase && filePath.includes(niiaBase)) {
                const relPath = filePath.split(niiaBase)[1];
                filePath = `niia://${relPath}`;
            }

            if (!this.currentFile || filePath !== this.currentFile) {
                this.currentFile = filePath;

                if (!this.isNavigating) {
                    this.addToHistory(filePath);

                if (win.addToHistory) {
                    win.addToHistory(filePath);
                }
                }

                if (win.updateUrlBar) {
                    win.updateUrlBar(filePath);
                }
            }

        }

        let processedHtml;

        if (isGitignoreFile) {
            this.currentFile = filePath || '';
            this.currentContent = content;

            if (this.container) {
                this.renderGitignoreFile(content, filePath || '', this.container);
            }
            this.drawHead(renderTabId, filePath, 'gitignore');
            return;
        }

        if (isJsonFile) {
            this.currentFile = filePath || '';
            this.currentContent = content;

            if (this.container) {
                this.renderJSONFile(content, filePath || '', this.container, true);
            }
            this.drawHead(renderTabId, filePath, 'json');
            return;
        }
        else if (isHtmlFile) {
            this.currentFile = filePath || '';
            this.currentContent = content;

            if (this.container) {
                await this.renderHTMLFile(content, filePath || '', this.container, true);
            }
            this.drawHead(renderTabId, filePath, 'code');
            return;
        }
        else if (isImageFile) {
            const filename = filePath ? (filePath.split('/').pop() || 'image.' + fileExt) : 'image.' + fileExt;

            let imageUrl;

            const mimeType = {
                'png': 'image/png',
                'jpg': 'image/jpeg',
                'jpeg': 'image/jpeg',
                'gif': 'image/gif',
                'svg': 'image/svg+xml',
                'webp': 'image/webp',
                'ico': 'image/x-icon',
                'bmp': 'image/bmp'
            }[fileExt.toLowerCase()] || 'image/png';

            if (content && content.startsWith('data:')) {
                imageUrl = content;
            } else if (content) {
                imageUrl = `data:${mimeType};base64,${content}`;
            } else if (filePath && filePath.startsWith('/')) {
                imageUrl = 'file://' + filePath;
            } else {
                imageUrl = '';
            }

            processedHtml = `
                <div class="image-viewer image-viewer--direct">
                    ${imageUrl ? `<img src="${imageUrl}" alt="${this.escapeHtml(filename)}">` : '<p class="image-viewer__unavailable">Unable to display image</p>'}
                </div>
            `;
        }
        else if (isCodeFile && win.syntaxHighlighter) {
            const filename = filePath ? (filePath.split('/').pop() || 'code.' + fileExt) : 'code.' + fileExt;

            const language = win.syntaxHighlighter.guessLanguage(filename) || fileExt;

            const highlighted = win.syntaxHighlighter.highlight(content, language);

            setTimeout(() => {
                if (!this.container) return;
                const codeViewerElement = this.container.querySelector('pre code');
                const event = new CustomEvent('codeViewerOpened', {
                    detail: {
                        element: codeViewerElement,
                        language: language,
                        content: content,
                        filePath: filePath
                    }
                });
                document.dispatchEvent(event);
            }, 100);

            processedHtml = `
                <div class="code-file-viewer">
                    <div class="file-content">
                        <pre class="hljs"><code>${highlighted}</code></pre>
                    </div>
                </div>
            `;
        } else if (isMarkdownFile) {
            processedHtml = this.mdProcessor ? DOMPurify.sanitize(this.mdProcessor.process(content)) : this.escapeHtml(content);
        } else {
            const filename = filePath ? (filePath.split('/').pop() || 'file') : 'file';
            processedHtml = `
                <div class="code-file-viewer">
                    <div class="file-content">
                        <pre class="hljs"><code>${this.escapeHtml(content)}</code></pre>
                    </div>
                </div>
            `;
        }

        if (this.tabManager && filePath) {
            const tabId = renderTabId ?? this.tabManager.activeTabId ?? '';
            this.tabManager.updateTabPath(tabId, filePath);

            const tab = this.tabManager.tabs.get(tabId);
            if (tab) {
                tab.content = content;
            }
        }

        this.container.innerHTML = '';

        this.container.scrollTop = 0;

        try {
            this.drawHead(renderTabId, filePath, isImageFile ? 'image' : isMarkdownFile ? 'markdown' : 'code');
        } catch (e) {
            console.error('[md-render] drawHead failed:', e);
        }

        const contentDiv = document.createElement('div');
        contentDiv.className = isCodeFile ? 'code-viewer-container' : 'vmd-content';
        contentDiv.innerHTML = processedHtml;

        if (isCodeFile) {
            const codeElement = contentDiv.querySelector('pre code') as HTMLElement | null;
            if (codeElement) {
                const fontSize = localStorage.getItem('codeEditorFontSize') || '11';
                const fontWeight = localStorage.getItem('codeEditorFontWeight') || '400';
                const lineHeight = localStorage.getItem('codeEditorLineHeight') || '1.3';
                const letterSpacing = localStorage.getItem('codeEditorLetterSpacing') || '0';

                codeElement.style.setProperty('--code-viewer-font-size', fontSize + 'px');
                codeElement.style.setProperty('--code-viewer-font-weight', fontWeight);
                codeElement.style.setProperty('--code-viewer-line-height', lineHeight);
                codeElement.style.setProperty('--code-viewer-letter-spacing', letterSpacing + 'px');
            }
        }

        try {
            const vmdBoxes = contentDiv.querySelectorAll('.vmd-box');
            const self = this;
            vmdBoxes.forEach(function(box) {
                self.wrapEmojisInElement(box as HTMLElement);
            });
        } catch (e) {
            console.error('[md-render] wrapEmojisInElement failed:', e);
        }

        this.container.appendChild(contentDiv);

        renderMermaidDiagrams(contentDiv);

        this.applyStoredFontSettings();

        setTimeout(() => {
            if (!this.container) return;
            this.container.style.display = 'block';
            this.container.style.flexDirection = '';
            this.container.style.justifyContent = '';

            window.dispatchEvent(new CustomEvent('md-content-rendered', {
                detail: { container: this.container }
            }));
        }, 100);

        this.wrapBoxBlocks();

        this.update(true);

        this.initDragging();

        this.setupResizeSignals();

        this.applyCurrentSettings();

        document.dispatchEvent(new CustomEvent('markdownRendered', {
            detail: {
                container: 'variable-md',
                filePath: this.currentFile,
                content: content
            }
        }));
    }

    async renderEmbedded(
        content: string,
        targetContainer: HTMLElement,
        fileExt: string = 'md',
        filePath?: string
    ): Promise<void> {
        if (!targetContainer) {
            console.warn('[NativeMdViewer] renderEmbedded: No target container');
            return;
        }

        const originalContainer = this.container;
        this.container = targetContainer;
        if (filePath) this.currentFile = filePath;

        try {
            const isCodeFile = NativeMdViewer.CODE_EXTENSIONS.includes(fileExt.toLowerCase());
            let processedHtml: string;

            if (isCodeFile) {
                const language = fileExt.toLowerCase();
                if (win.syntaxHighlighter) {
                    const highlighted = win.syntaxHighlighter.highlight(content, language);
                    processedHtml = `<div class="code-file-viewer" style="height: 100%;"><div class="file-content" style="height: 100%; overflow: auto;"><pre class="hljs"><code>${highlighted}</code></pre></div></div>`;
                } else {
                    processedHtml = `<pre><code>${this.escapeHtml(content)}</code></pre>`;
                }
            } else {
                processedHtml = this.mdProcessor
                    ? DOMPurify.sanitize(this.mdProcessor.process(content))
                    : this.escapeHtml(content);
            }

            targetContainer.innerHTML = '';

            const contentDiv = document.createElement('div');
            contentDiv.className = isCodeFile ? 'code-viewer-container' : 'vmd-content';
            contentDiv.innerHTML = processedHtml;
            if (filePath) contentDiv.dataset.filePath = filePath;

            const vmdBoxes = contentDiv.querySelectorAll('.vmd-box');
            const self = this;
            vmdBoxes.forEach(function(box) {
                self.wrapEmojisInElement(box as HTMLElement);
            });

            targetContainer.appendChild(contentDiv);

            renderMermaidDiagrams(contentDiv);

            this.applyStoredFontSettings();

            this.wrapBoxBlocks();
            this.initDragging();
            this.setupBoxExpansion();

            this.bindEmbeddedEvents(targetContainer, filePath);

            this.update(true);
        } finally {
            this.container = originalContainer;
        }
    }

    private bindEmbeddedEvents(container: HTMLElement, filePath?: string): void {
        if (this.embeddedContextMenuBound.has(container)) {
            return;
        }
        this.embeddedContextMenuBound.add(container);

        container.addEventListener('contextmenu', (e: MouseEvent) => {
            const target = e.target as Element | null;
            if (!target) return;

            const mdContent = target.closest('.vmd-content');
            const codeViewer = target.closest('.code-file-viewer') || target.closest('.code-viewer-container');
            if (!mdContent && !codeViewer) return;

            if (codeViewer) {
                const codeEl = codeViewer.querySelector('.file-content pre code') ||
                               codeViewer.querySelector('pre.hljs code') ||
                               codeViewer.querySelector('pre code');
                if (codeEl) {
                    e.preventDefault();
                    e.stopPropagation();
                    this.handleCodeRightClick(e, codeEl as HTMLElement);
                    return;
                }
            }

            if (target.matches('.vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6')) {
                e.preventDefault();
                const headerEl = target as HTMLElement;
                const headerMatch = headerEl.className.match(/vmd-h(\d)/);
                const headerLevel = parseInt(headerMatch ? headerMatch[1] : '6', 10);

                let sectionText = (headerEl.textContent || '') + '\n';
                let node = headerEl.nextSibling as ChildNode | null;
                while (node) {
                    if (node.nodeType === 1) {
                        const nodeEl = node as Element;
                        const match = nodeEl.className?.match(/vmd-h(\d)/);
                        if (match) {
                            const nextLevel = parseInt(match[1], 10);
                            if (nextLevel <= headerLevel) break;
                        }
                    }
                    sectionText += (node.textContent || '') + '\n';
                    node = node.nextSibling;
                }

                sectionText = sectionText.trim();
                if (sectionText) {
                    this.showHeaderContextMenu(e.clientX + 5, e.clientY + 5, sectionText, headerEl, headerLevel);
                }

                const selObj = window.getSelection();
                if (selObj) selObj.removeAllRanges();
                return;
            }

            e.preventDefault();
            const selectedText = window.getSelection()?.toString() || '';
            this.showContextMenu(e.clientX + 5, e.clientY + 5, selectedText, target as HTMLElement);
        });
    }

    applyCurrentSettings(): void {
        if (!this.container) return;
        const fontSizeSlider = document.getElementById('fontSizeSlider') as HTMLInputElement | null;
        const mdFontSizeSlider = document.getElementById('md-fontSizeSlider') as HTMLInputElement | null;
        const fontSize = localStorage.getItem('mdViewerFontSize') || fontSizeSlider?.value || mdFontSizeSlider?.value;
        if (fontSize) this.container.style.setProperty('--vmd-user-font-size', fontSize + 'px');
        else this.container.style.removeProperty('--vmd-user-font-size');

        const fontWeightSlider = document.getElementById('fontWeightSlider') as HTMLInputElement | null;
        const mdFontWeightSlider = document.getElementById('md-fontWeightSlider') as HTMLInputElement | null;
        const fontWeight = localStorage.getItem('mdViewerFontWeight') || fontWeightSlider?.value || mdFontWeightSlider?.value;
        if (fontWeight) this.container.style.setProperty('--vmd-user-font-weight', fontWeight);
        else this.container.style.removeProperty('--vmd-user-font-weight');

        const opacitySlider = document.getElementById('textOpacitySlider') as HTMLInputElement | null;
        const mdOpacitySlider = document.getElementById('md-textOpacitySlider') as HTMLInputElement | null;
        const opacity = opacitySlider?.value || mdOpacitySlider?.value || '100';
        this.container.style.opacity = String(Number(opacity) / 100);
    }

    private drawHead(tabId: string | null, filePath: string | null, kind: DocumentKind): void {
        if (tabId === null || !this.tabManager) return;
        const head = this.tabManager.getTabHead?.(tabId) ?? null;
        if (head === null) return;
        drawDocumentHead(head, filePath ? { path: filePath, kind } : null, this.headActions(tabId));
    }

    private headKind(path: string): DocumentKind {
        if (path === '') return 'markdown';
        const ext = this.getFileExtension(path).toLowerCase();
        const name = path.split('/').pop() || '';
        if (NativeMdViewer.GITIGNORE_FILES.includes(name)) return 'gitignore';
        if (NativeMdViewer.JSON_EXTENSIONS.includes(ext)) return 'json';
        if (NativeMdViewer.IMAGE_EXTENSIONS.includes(ext)) return 'image';
        if (NativeMdViewer.MARKDOWN_EXTENSIONS.includes(ext)) return 'markdown';
        return 'code';
    }

    private resumeReading(tabId: string, heading: string | null): void {
        const container = this.tabManager?.getTabContainer?.(tabId) ?? null;
        if (container === null) return;
        if (heading !== null && heading.trim() !== '') {
            const wanted = heading.trim().toLowerCase();
            const headings = Array.from(container.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6, .vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6'));
            const said = (el: HTMLElement): string => (el.textContent || '').trim().toLowerCase();
            const target = headings.find((el) => said(el) === wanted) ?? headings.find((el) => said(el).includes(wanted));
            target?.scrollIntoView({ block: 'start' });
        }
        if (this.tabManager?.activeTabId === tabId) {
            this.tabManager.getTabHead?.(tabId)?.querySelector<HTMLElement>('[data-action="edit"]')?.focus();
        }
    }

    private headActions(tabId: string): DocumentHeadActions {
        const tabOf = (): MdTabInfo | null => this.tabManager?.tabs.get(tabId) ?? null;
        const text = (): string => tabOf()?.content ?? '';
        const path = (): string => tabOf()?.filePath ?? '';
        const copy = (words: string, done: string): void => {
            navigator.clipboard.writeText(words).then(
                () => win.showToast?.(done, 'success'),
                () => win.showToast?.('Could not copy', 'error'),
            );
        };
        return {
            edit: () => {
                this.openEditor().catch((error: unknown) => {
                    const message = error instanceof Error ? error.message : String(error);
                    win.showToast?.(`Could not open the editor: ${message}`, 'error');
                });
            },
            copyText: () => copy(text(), 'Copied the text'),
            copyFormatted: () => {
                try {
                    copy(JSON.stringify(JSON.parse(text()), null, 2), 'Copied, formatted');
                } catch {
                    win.showToast?.('The JSON does not parse; copied nothing', 'error');
                }
            },
            copyPath: () => copy(path(), 'Copied the path'),
            copy: (words: string) => copy(words, 'Copied the text'),
            showFolder: (folder: string) => {
                if (folder && win.mdFileExplorer) {
                    win.mdFileExplorer.loadFiles(folder);
                }
            },
            outline: () => window.dispatchEvent(new CustomEvent(DOCUMENT_OUTLINE_EVENT)),
            modified: async (filePath: string) => {
                const stats = await invoke<{ exists?: boolean; modified?: string | null } | null>(
                    'get_file_stats',
                    { path: filePath },
                );
                return stats?.exists ? stats.modified ?? null : null;
            },
        };
    }

    async openEditor(): Promise<void> {
        await _openEditor(this.getEditorContext());
    }

    findNearestTOCHeading(): string | null {
        return _findNearestTOCHeading(this.container);
    }

    async openCodeEditor(): Promise<void> {
        await _openCodeEditor(this.getEditorContext());
    }

    async openMDEditor(forceMDEditor: boolean = false): Promise<void> {
        await _openMDEditor(this.getEditorContext(), forceMDEditor);
    }

    async renderHTMLFile(htmlContent: string, filePath: string, targetContainer: HTMLElement | null = null, skipFileSet: boolean = false): Promise<void> {
        await _renderHTMLFile(this.getRendererContext(), htmlContent, filePath, targetContainer, skipFileSet);
    }

    renderJSONFile(jsonContent: string, filePath: string, targetContainer: HTMLElement | null = null, skipFileSet: boolean = false): void {
        _renderJSONFile(this.getRendererContext(), jsonContent, filePath, targetContainer, skipFileSet);
    }

    renderGitignoreFile(content: string, filePath: string, targetContainer: HTMLElement | null = null): void {
        _renderGitignoreFile(this.getRendererContext(), content, filePath, targetContainer);
    }

    async openGitignoreEditor(): Promise<void> {
        await _openGitignoreEditor(this.getEditorContext());
    }

    getFileExtension(filePath: string): string {
        const match = filePath.toLowerCase().match(/\.[^.]+$/);
        return match ? match[0].substring(1) : 'txt';
    }

    isCodeFile(fileExt: string): boolean {
        return NativeMdViewer.CODE_EXTENSIONS.includes(fileExt.toLowerCase());
    }

    wrapBoxBlocks(): void {
        if (!this.container) return;
        const contentEl = this.container.querySelector('.vmd-content');
        if (!contentEl) return;

        contentEl.querySelectorAll(".vmd-box").forEach(block => {
            const wrapper = document.createElement("div");
            wrapper.className = "vmd-box-wrapper";
            if (block.parentNode) {
                block.parentNode.insertBefore(wrapper, block);
            }
            wrapper.appendChild(block);
        });

        contentEl.querySelectorAll(".vmd-code-block").forEach(block => {
            const wrapper = document.createElement("div");
            wrapper.className = "vmd-box-wrapper vmd-code-wrapper";
            if (block.parentNode) {
                block.parentNode.insertBefore(wrapper, block);
            }
            wrapper.appendChild(block);
        });
    }

    detectInitialScale() {
    }

    private isContainerVisible(): boolean {
        if (!this.container) return false;

        const hostPanel = this.container.closest('#variable-md') as HTMLElement | null;
        if (hostPanel?.classList.contains('sidebar-hidden')) {
            return false;
        }

        const rect = this.container.getBoundingClientRect();
        if (!rect || rect.width <= 0 || rect.height <= 0) {
            return false;
        }

        const style = window.getComputedStyle(this.container);
        if (style.display === 'none' || style.visibility === 'hidden') {
            return false;
        }

        return true;
    }

    update(immediate = false) {
        if (!this.isContainerVisible()) {
            if (this.updateTimer) {
                clearTimeout(this.updateTimer);
                this.updateTimer = null;
            }
            return;
        }

        if (immediate) {
            this.doUpdate();
            return;
        }

        if (this.updateTimer) {
            clearTimeout(this.updateTimer);
        }

        this.updateTimer = setTimeout(() => {
            this.doUpdate();
        }, 100);
    }

    private setupResizeSignals(): void {
        if (this.resizeSignalsInitialized) {
            return;
        }
        this.resizeSignalsInitialized = true;

        const onResizeSignal = () => {
            this.update();
        };

        this.resizeSignalHandler = onResizeSignal;
        document.addEventListener('layout-changed', onResizeSignal as EventListener);
        document.addEventListener('md-visibility-changed', onResizeSignal as EventListener);
        document.addEventListener('mouseup', onResizeSignal as EventListener);

        void listen('app-window-resized', () => {
            this.update();
        }).then((unlisten) => {
            if (!this.resizeSignalsInitialized) {
                unlisten();
                return;
            }
            this.windowResizeUnlisten = unlisten;
        }).catch(() => {
        });
    }

    doUpdate(): void {
        if (!this.isContainerVisible()) return;
        _doUpdate(this.getBoxContext());
        const treeContent = this.container ? this.container.querySelector('.vmd-content') : null;
        refreshTreeOverlay(treeContent instanceof HTMLElement ? treeContent : null);
    }

    initDragging(): void {
        _initDragging(this.getBoxContext());
    }

    private editingInFront(): boolean {
        return this.tabManager?.getTabMode() === 'editor';
    }

    bindEvents(): void {
        this.setupBoxExpansion();
        if (!this.container) return;

        this.container.addEventListener('contextmenu', (e: MouseEvent) => {
            if (this.editingInFront()) return;
            const target = e.target as Element | null;
            if (!target) return;

            const mdContent = target.closest('.vmd-content');
            const codeViewer = target.closest('.code-file-viewer') || target.closest('.code-viewer-container');

            if (!mdContent && !codeViewer) {
                return;
            }

            if (codeViewer) {
                const codeElement = codeViewer.querySelector('.file-content pre code') ||
                                   codeViewer.querySelector('pre.hljs code') ||
                                   codeViewer.querySelector('pre code');
                if (codeElement) {
                    e.preventDefault();
                    e.stopPropagation();
                    this.handleCodeRightClick(e, codeElement as HTMLElement);
                    return;
                }
            }

            const selection = window.getSelection();
            const selectedText = selection ? selection.toString().trim() : '';

            if (target.matches('.vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6')) {
                e.preventDefault();
                const headerEl = target as HTMLElement;
                const headerMatch = headerEl.className.match(/vmd-h(\d)/);
                const headerLevel = parseInt(headerMatch ? headerMatch[1] : '6', 10);

                let sectionText = (headerEl.textContent || '') + '\n';
                let node = headerEl.nextSibling as ChildNode | null;
                while (node) {
                    if (node.nodeType === 1) {
                        const nodeEl = node as Element;
                        const match = nodeEl.className?.match(/vmd-h(\d)/);
                        if (match) {
                            const nextLevel = parseInt(match[1], 10);
                            if (nextLevel <= headerLevel) break;
                        }
                    }
                    sectionText += (node.textContent || '') + '\n';
                    node = node.nextSibling;
                }

                sectionText = sectionText.trim();

                if (sectionText) {
                    this.showHeaderContextMenu(e.clientX + 5, e.clientY + 5, sectionText, headerEl, headerLevel);
                }

                const selObj = window.getSelection();
                if (selObj) selObj.removeAllRanges();

                return;
            }

            e.preventDefault();

            let currentElement: Element | null = target;
            let headerEl: HTMLElement | null = null;
            let headerLevel = 1;

            while (currentElement && currentElement !== this.container) {
                if (currentElement.matches('.vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6')) {
                    headerEl = currentElement as HTMLElement;
                    const match = currentElement.className.match(/vmd-h(\d)/);
                    headerLevel = parseInt(match ? match[1] : '1', 10);
                    break;
                }

                let prevSibling = currentElement.previousElementSibling;
                while (prevSibling) {
                    if (prevSibling.matches('.vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6')) {
                        headerEl = prevSibling as HTMLElement;
                        const match = prevSibling.className.match(/vmd-h(\d)/);
                        headerLevel = parseInt(match ? match[1] : '1', 10);
                        break;
                    }
                    prevSibling = prevSibling.previousElementSibling;
                }

                if (headerEl) break;
                currentElement = currentElement.parentElement;
            }

            let sectionText = '';
            if (headerEl) {
                sectionText = (headerEl.textContent || '') + '\n';
                let node = headerEl.nextSibling as ChildNode | null;
                while (node) {
                    if (node.nodeType === 1) {
                        const nodeEl = node as Element;
                        if (nodeEl.className) {
                            const match = nodeEl.className.match(/vmd-h(\d)/);
                            if (match) {
                                const nextLevel = parseInt(match[1], 10);
                                if (nextLevel <= headerLevel) break;
                            }
                        }
                    }
                    sectionText += (node.textContent || '') + '\n';
                    node = node.nextSibling;
                }
            } else {
                sectionText = this.container?.textContent || '';
                headerLevel = 0;
            }

            sectionText = sectionText.trim();

            this.showHeaderContextMenu(e.clientX + 5, e.clientY + 5, sectionText, target as HTMLElement, headerLevel);
        });

        document.body.addEventListener('click', (e: MouseEvent) => {
            const captureTarget = e.target as Element | null;
            if (!captureTarget) return;

            const linkInMd = captureTarget.closest(
                '#variable-md-content a.vmd-link, ' +
                '#variable-md-content a.mintlify-card, ' +
                '#variable-md-content a.mintlify-tile'
            );
            if (!linkInMd) return;

            const url = linkInMd.getAttribute('href');
            if (!url || url === '#') return;

            e.preventDefault();
            e.stopImmediatePropagation();

            if (url.startsWith('http://') || url.startsWith('https://')) {
                tauriAPI.openExternal(url).catch(() => { window.open(url, '_blank'); });
                return;
            }
            if (this.isSupportedFile(url)) {
                this.handleInternalLink(url);
            }
        }, true);

        this.container.addEventListener('click', (e: MouseEvent) => {
            if (this.editingInFront()) return;
            const clickTarget = e.target as Element | null;
            if (!clickTarget) return;
            if (clickTarget.matches('.vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6')) {
                e.preventDefault();
                e.stopPropagation();

                const headerClickEl = clickTarget as HTMLElement;
                const headerMatchClick = headerClickEl.className.match(/vmd-h(\d)/);
                const headerLevelClick = parseInt(headerMatchClick ? headerMatchClick[1] : '6', 10);

                let sectionTextClick = (headerClickEl.textContent || '') + '\n';
                let nodeClick = headerClickEl.nextSibling as ChildNode | null;
                while (nodeClick) {
                    if (nodeClick.nodeType === 1) {
                        const nodeElClick = nodeClick as Element;
                        if (nodeElClick.className) {
                            const match = nodeElClick.className.match(/vmd-h(\d)/);
                            if (match) {
                                const nextLevel = parseInt(match[1], 10);
                                if (nextLevel <= headerLevelClick) break;
                            }
                        }
                    }
                    sectionTextClick += (nodeClick.textContent || '') + '\n';
                    nodeClick = nodeClick.nextSibling;
                }

                sectionTextClick = sectionTextClick.trim();

                if (sectionTextClick) {
                    this.showHeaderContextMenu(e.clientX + 5, e.clientY + 5, sectionTextClick, headerClickEl, headerLevelClick);
                }

                const selObj = window.getSelection();
                if (selObj) selObj.removeAllRanges();

                return;
            }

            const codeBlockEl = clickTarget.closest('.vmd-code-block');
            if (codeBlockEl) {
                e.preventDefault();
                e.stopPropagation();

                const codeBlock = codeBlockEl;

                let codeText = '';

                const topFence = codeBlock.querySelector('.vmd-code-fence');
                if (topFence) {
                    const backticks = topFence.querySelector('.vmd-code-fence-backticks');
                    const lang = topFence.querySelector('.vmd-code-fence-lang');
                    if (backticks) codeText += backticks.textContent;
                    if (lang) codeText += lang.textContent;
                    codeText += '\n';
                }

                const codeContent = codeBlock.querySelector('.vmd-code-content pre code');
                if (codeContent) {
                    codeText += codeContent.textContent;
                }

                codeText += '\n```';

                if (codeText) {
                    this.showCodeBlockContextMenu(e.clientX + 5, e.clientY + 5, codeText, codeBlock);
                }
                const selObj = window.getSelection();
                if (selObj) selObj.removeAllRanges();

                return;
            }

            const targetEl = e.target as Element | null;
            if (!targetEl) return;

            const linkEl = targetEl.closest('a.vmd-link, a.mintlify-card, a.mintlify-tile, a[href], svg a');
            if (linkEl) {
                const url = linkEl.getAttribute('href') ?? linkEl.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
                if (!url || url === '#') return;

                if (url.startsWith('#')) {
                    const targetId = url.substring(1);
                    const targetElement = document.getElementById(targetId);
                    if (targetElement) {
                        targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                    return;
                }

                e.preventDefault();

                if (url.startsWith('http://') || url.startsWith('https://')) {
                    tauriAPI.openExternal(url).catch(() => {
                        window.open(url, '_blank');
                    });
                    return;
                }

                if (this.isSupportedFile(url)) {
                    this.handleInternalLink(url);
                    return;
                }
            }
        });

        this._selectTimer = null;
        this.container.addEventListener('mouseup', (e: MouseEvent) => {
            if (e.button !== 0) return;
            if (this.editingInFront()) return;
            const mouseTarget = e.target as Element | null;

            if (this._selectTimer !== null) {
                clearTimeout(this._selectTimer);
            }
            this._selectTimer = window.setTimeout(() => {
                const sel = window.getSelection();
                const txt = sel ? sel.toString().trim() : '';
                if (txt) {
                    this.showContextMenu(e.clientX + 5, e.clientY + 5, txt, mouseTarget as HTMLElement | null);
                }
            }, 40);
        });

        this.container.addEventListener('dblclick', (e) => {
            if (this.editingInFront()) return;
            e.preventDefault();
            const sel = window.getSelection();
            if (sel) sel.removeAllRanges();
        });

        window.addEventListener('md-tab-activated', (e: Event) => {
            const customEvent = e as CustomEvent<{ tabId?: string; filePath?: string }>;
            const { tabId, filePath } = customEvent.detail || {};

            this.updateContainer();

            if (this.tabManager) {
                const activeTab = this.tabManager.getActiveTabInfo();
                if (activeTab) {
                    this.currentFile = activeTab.filePath || '';
                    this.currentContent = activeTab.content || '';

                    if (win.urlBarHub && activeTab.filePath) {
                        win.urlBarHub.setPath(activeTab.filePath, {
                            source: 'mdTabSwitch',
                            addToHistory: false
                        });
                    }

                    document.dispatchEvent(new CustomEvent('markdownRendered', {
                        detail: {
                            container: 'variable-md',
                            filePath: activeTab.filePath,
                            content: activeTab.content
                        }
                    }));
                } else {
                    this.currentFile = '';
                    this.currentContent = '';
                    document.dispatchEvent(new CustomEvent('markdownRendered', {
                        detail: { container: 'variable-md', filePath: '', content: '' }
                    }));
                }
            }
        });
    }

    private getStyleContext(): StyleContext {
        return {
            buildFontFamily: this.buildFontFamily.bind(this),
        };
    }

    private getBoxContext(): BoxContext {
        return {
            container: this.container,
            buildFontFamily: this.buildFontFamily.bind(this),
        };
    }

    private getNavigationContext(): NavigationContext {
        const self = this;
        return {
            get historyIndex() { return self.historyIndex; },
            set historyIndex(val) { self.historyIndex = val; },
            get fileHistory() { return self.fileHistory; },
            set fileHistory(val) { self.fileHistory = val; },
            get maxHistorySize() { return self.maxHistorySize; },
            get currentFile() { return self.currentFile; },
            get isNavigating() { return self.isNavigating; },
            set isNavigating(val) { self.isNavigating = val; },
            get refreshDebounceTimer() { return self.refreshDebounceTimer; },
            set refreshDebounceTimer(val) { self.refreshDebounceTimer = val; },
            tabManager: self.tabManager,
            loadFile: self.loadFile.bind(self),
            updateContainer: self.updateContainer.bind(self),
            updateNavigationState: self.updateNavigationState.bind(self),
            addToHistory: self.addToHistory.bind(self),
            win,
        };
    }

    documentHost(): DocumentHost {
        return {
            setMode: (tabId, mode) => {
                this.tabManager?.setTabMode(tabId, mode);
            },
            setPath: (tabId, path) => {
                this.tabManager?.updateTabPath(tabId, path);
                if (this.tabManager?.getActiveTabInfo()?.id === tabId) {
                    this.currentFile = path;
                    win.urlBarHub?.setPath(path, { source: 'mdViewer', addToHistory: false });
                }
                window.dispatchEvent(new CustomEvent('niia-watcher-file-change', {
                    detail: { path, type: 'change' },
                }));
            },
            show: (tabId, path, text, at) => {
                if (this.tabManager?.isInActiveSet?.(tabId) === false) {
                    const tab = this.tabManager.tabs.get(tabId);
                    if (tab) tab.content = undefined;
                    return;
                }
                void this.render(text, this.getFileExtension(path), path)
                    .then(() => this.resumeReading(tabId, at?.heading ?? null));
            },
            closeTab: (tabId) => {
                this.tabManager?.closeTab(tabId);
            },
            editing: (tabId: string, state: EditState | null) => {
                this.tabManager?.setTabDirty?.(tabId, state?.dirty === true);
                if (state === null) this.editStates.delete(tabId);
                else this.editStates.set(tabId, state);
                window.dispatchEvent(new CustomEvent(DOCUMENT_ROW_EVENT));
                if (state === null) return;
                const head = this.tabManager?.getTabHead?.(tabId) ?? null;
                if (head === null) return;
                drawDocumentHead(head, { path: state.path, kind: this.headKind(state.path) }, this.headActions(tabId), state);
            },
            ask: (question, name) => askDialog(questionWords(question, name)),
        };
    }

    documentRowSource(): DocumentRowSource {
        return {
            front: (): RowTab | null => {
                const tab = this.tabManager?.getActiveTabInfo() ?? null;
                if (tab === null) return null;
                return {
                    id: tab.id,
                    filePath: tab.filePath ?? '',
                    viewerType: tab.viewerType,
                    mode: tab.mode ?? 'viewer',
                    history: tab.history ?? [],
                    historyIndex: tab.historyIndex ?? 0,
                    content: tab.content,
                };
            },
            step: (tabId, delta) => {
                this.tabManager?.stepHistory?.(tabId, delta);
            },
            reload: (tabId) => {
                const editing = this.editStates.get(tabId);
                if (editing !== undefined) {
                    void editing.session.reload();
                    return;
                }
                const path = this.tabManager?.tabs.get(tabId)?.filePath;
                if (path) void this.loadFile(path, { skipHistory: true });
            },
            trouble: (tabId) => this.troubles.get(tabId) ?? null,
            editorText: (tabId) => this.editStates.get(tabId)?.controls.text() ?? null,
        };
    }

    private readFailed(path: string, words: string): void {
        const tab = this.tabManager?.getTabByPath(path) ?? null;
        if (tab === null) {
            this.showError(`${path}: ${words}`);
            return;
        }
        this.troubles.set(tab.id, words);
        window.dispatchEvent(new CustomEvent(DOCUMENT_ROW_EVENT));
    }

    private getEditorContext(): EditorContext {
        const self = this;
        return {
            get container() { return self.container; },
            get currentFile() { return self.currentFile; },
            set currentFile(val) { self.currentFile = val; },
            get currentContent() { return self.currentContent; },
            set currentContent(val) { self.currentContent = val; },
            get pendingEditSearch() { return self.pendingEditSearch; },
            set pendingEditSearch(val) { self.pendingEditSearch = val; },
            tabManager: self.tabManager,
            updateContainer: self.updateContainer.bind(self),
            getFileExtension: self.getFileExtension.bind(self),
            isCodeFile: self.isCodeFile.bind(self),
            render: self.render.bind(self),
            findNearestTOCHeading: self.findNearestTOCHeading.bind(self),
            openCodeEditor: self.openCodeEditor.bind(self),
            openMDEditor: self.openMDEditor.bind(self),
            openGitignoreEditor: self.openGitignoreEditor.bind(self),
            documentHost: self.documentHost(),
            win,
            NativeMdViewer: NativeMdViewer,
        };
    }

    private getRendererContext(): RendererContext {
        const self = this;
        return {
            container: self.container,
            get currentFile() { return self.currentFile; },
            set currentFile(val) { self.currentFile = val; },
            get currentContent() { return self.currentContent; },
            set currentContent(val) { self.currentContent = val; },
            holdHtmlViewer: self.holdHtmlViewer.bind(self),
            htmlFileReloaded: self.htmlFileReloaded.bind(self),
            get currentJsonViewer() { return self.currentJsonViewer; },
            set currentJsonViewer(val) { self.currentJsonViewer = val; },
            updateContainer: self.updateContainer.bind(self),
            sendToPrompt: self.sendToPrompt.bind(self),
            copyText: self.copyText.bind(self),
            openEditor: self.openEditor.bind(self),
            win,
        };
    }

    private getDiffContext(): DiffContext {
        const self = this;
        return {
            get container() { return self.container; },
            get tabManager() { return self.tabManager; },
            escapeHtml: self.escapeHtml.bind(self),
            win,
        };
    }

    private getSettingsContext(): SettingsContext {
        const self = this;
        return {
            get container() { return self.container; },
            buildFontFamily: self.buildFontFamily.bind(self),
            updateTextLightness: self.updateTextLightness.bind(self),
            updateDynamicStyles: self.updateDynamicStyles.bind(self),
            update: self.update.bind(self),
        };
    }

    private getContextMenuContext(): ContextMenuContext {
        const self = this;
        return {
            get currentFile() { return self.currentFile; },
            get container() { return self.container; },
            get pendingEditSearch() { return self.pendingEditSearch; },
            set pendingEditSearch(text) { self.pendingEditSearch = text; },
            openEditor: self.openEditor.bind(self),
            fallbackSendToPrompt: self.fallbackSendToPrompt.bind(self),
            getFileExtension: self.getFileExtension.bind(self),
        };
    }

    getTextNodeAt(element: Node): Node | null {
        return _getTextNodeAt(element);
    }

    expandToSentence(textNode: Node, event: MouseEvent) {
        return _expandToSentence(textNode, event);
    }

    getParagraphElement(element: HTMLElement | null): HTMLElement | null {
        return _getParagraphElement(element, this.container);
    }

    showContextMenu(x: number, y: number, text: string, clickTarget: HTMLElement | null): void {
        _showContextMenu(
            this.getContextMenuContext(),
            x, y, text, clickTarget,
            (target) => this.openEditMode(target)
        );
    }

    showCodeBlockContextMenu(x: number, y: number, codeText: string, codeBlock: Element): void {
        _showCodeBlockContextMenu(this.getContextMenuContext(), x, y, codeText);
    }

    showHeaderContextMenu(x: number, y: number, sectionText: string, headerEl: HTMLElement, headerLevel: number): void {
        _showHeaderContextMenu(this.getContextMenuContext(), x, y, sectionText, headerLevel);
    }

    handleCodeRightClick(event: MouseEvent, codeElement: HTMLElement): void {
        _handleCodeRightClick(this.getContextMenuContext(), event, codeElement);
    }

    getIndentLevel(line: string): number {
        return _getIndentLevel(line);
    }

    extractCodeSection(lines: string[], clickedIndex: number): string | null {
        return _extractCodeSection(lines, clickedIndex);
    }

    showCodeSectionContextMenu(x: number, y: number, sectionText: string, codeElement: HTMLElement): void {
        _showCodeSectionContextMenu(this.getContextMenuContext(), x, y, sectionText);
    }

    sendWithPath(text: string): void {
        _sendWithPath(this.getContextMenuContext(), text);
    }

    sendToPrompt(text: string): void {
        _sendToPrompt(this.getContextMenuContext(), text);
    }

    copyText(text: string): void {
        _copyText(text);
    }

    openEditMode(clickTarget: HTMLElement | null): void {
        const editTarget = this.findEditPosition(clickTarget);
        const searchText = editTarget ? this.extractSearchText(editTarget) : '';

        this.pendingEditSearch = searchText;

        this.openEditor();

        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
    }

    findEditPosition(clickTarget: HTMLElement | null): HTMLElement | null {
        return _findEditPosition(clickTarget, this.container);
    }

    findPreviousHeader(element: Element): HTMLElement | null {
        return _findPreviousHeader(element);
    }

    extractSearchText(element: HTMLElement | null): string {
        return _extractSearchText(element);
    }

    fallbackSendToPrompt(text: string): boolean {
        return _fallbackSendToPrompt(text);
    }

    setFontSize(size: number): void {
        if (!this.container) return;
        this.container.style.setProperty('--vmd-user-font-size', size + 'px');
        this.updateDynamicStyles();
        this.invalidateBoxCache();
        this.update();
    }

    setFontWeight(weight: number | string): void {
        if (!this.container) return;
        this.container.style.setProperty('--vmd-user-font-weight', String(weight));
        this.updateDynamicStyles();
        this.invalidateBoxCache();
        this.update();
    }

    invalidateBoxCache(): void {
        if (!this.container) return;
        const wrappers = this.container.querySelectorAll('.vmd-box-wrapper');
        wrappers.forEach(el => {
            const wrapper = el as HTMLElement;
            delete wrapper.dataset.originalWidth;
        });
    }

    setOpacity(opacity: number): void {
        if (!this.container) return;
        this.container.style.opacity = String(opacity / 100);
    }

    updateTextLightness(lightnessAdjust: number): void {
        _updateTextLightness(lightnessAdjust);
    }

    adjustColorLightness(color: string, adjustment: number): string {
        return _adjustColorLightness(color, adjustment);
    }

    setLineHeight(lineHeight: string): void {
        if (!this.container) return;
        this.container.style.setProperty('--vmd-user-line-height', lineHeight);
        const parentContainer = document.getElementById('variable-md');
        if (parentContainer) {
            parentContainer.style.setProperty('--vmd-user-line-height', lineHeight);
        }
        this.updateDynamicStyles();
        this.invalidateBoxCache();
        this.update();
    }

    setInteractiveMode(enabled: boolean): void {
        this.interactiveMode = enabled;
        localStorage.setItem('mdViewerInteractiveMode', String(enabled));
    }

    isSupportedFile(url: string): boolean {
        const cleanUrl = url.split('#')[0];
        return this.supportedExtensions.some(ext => cleanUrl.toLowerCase().endsWith(ext));
    }

    async handleInternalLink(url: string): Promise<void> {
        try {
            const [filePath, anchor] = url.split('#');

            let targetPath = await this.resolveMintlifyPath(filePath);

            await this.loadFile(targetPath);

            if (anchor) {
                setTimeout(() => {
                    const targetElement = document.getElementById(anchor);
                    if (targetElement) {
                        targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                }, 100);
            }
        } catch (error) {
            this.showError(`Cannot open file: ${url}`);
        }
    }

    escapeHtml(str: string): string {
        return _escapeHtml(str);
    }

    buildFontFamily(fallbackFont: string, isAscii: boolean = false): string {
        return _buildFontFamily(fallbackFont, isAscii);
    }

    resolveRelativePath(relativePath: string): string {
        return _resolveRelativePath(relativePath, this.currentFile);
    }

    async resolveMintlifyPath(filePath: string): Promise<string> {
        if (/\.\w+$/.test(filePath)) {
            return this.resolveRelativePath(filePath);
        }

        const isMintlifyPath = filePath.startsWith('/') &&
            !filePath.startsWith('/Users') &&
            !filePath.startsWith('/home') &&
            !filePath.startsWith('/var') &&
            !filePath.startsWith('/tmp');

        if (!isMintlifyPath && !this.currentFile) {
            return filePath;
        }

        let docRoot = '';
        if (this.currentFile) {
            docRoot = this.currentFile.substring(0, this.currentFile.lastIndexOf('/'));
        }

        let basePath: string;
        if (isMintlifyPath) {
            basePath = docRoot + filePath;
        } else {
            basePath = this.resolveRelativePath(filePath);
        }

        const extensions = ['.mdx', '.md', '/index.mdx', '/index.md'];

        for (const ext of extensions) {
            const candidate = basePath + ext;
            try {
                const exists = await invoke<boolean>('file_exists', { path: candidate });
                if (exists) {
                    return candidate;
                }
            } catch {
            }
        }

        return isMintlifyPath ? basePath : this.resolveRelativePath(filePath);
    }

    showError(message: string): void {
        win.showToast?.(message, 'error');
    }

    addToHistory(filePath: string): void {
        _addToHistory(this.getNavigationContext(), filePath);
    }

    async goBack(): Promise<boolean> {
        return _goBack(this.getNavigationContext());
    }

    async goForward(): Promise<boolean> {
        return _goForward(this.getNavigationContext());
    }

    updateNavigationState(): void {
        _updateNavigationState(this.getNavigationContext());
    }

    async refresh(): Promise<boolean> {
        return _refresh(this.getNavigationContext());
    }

    setupAutoRefresh(): void {
        _setupAutoRefresh(this.getNavigationContext());
    }

    setupKeyboardShortcuts(): void {
        const step = (delta: -1 | 1) => async (): Promise<boolean> => {
            const tabId = this.tabManager?.activeTabId ?? null;
            return tabId !== null && (this.tabManager?.stepHistory?.(tabId, delta) ?? false);
        };
        _setupKeyboardShortcuts(step(-1), step(1));
    }
}

win.NativeMdViewer = NativeMdViewer;

export { NativeMdViewer };
export default NativeMdViewer;
