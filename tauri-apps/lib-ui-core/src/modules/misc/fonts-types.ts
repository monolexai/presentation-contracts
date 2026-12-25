export interface SliderConfig {
    min: number;
    max: number;
    default: number;
    step?: number;
    unit?: string;
}

export interface BooleanConfig {
    default: boolean;
}

export interface TerminalControls {
    fontSize: SliderConfig;
    fontWeight: SliderConfig;
    lineHeight: SliderConfig;
    opacity: SliderConfig;
}

export interface ChatControls {
    fontSize: SliderConfig;
    fontWeight: SliderConfig;
    lineHeight: SliderConfig;
}

export interface MdViewerControls {
    fontSize: SliderConfig;
    fontWeight: SliderConfig;
    lineHeight: SliderConfig;
    opacity: SliderConfig;
}

export interface CodeEditorControls {
    fontSize: SliderConfig;
    fontWeight: SliderConfig;
    lineHeight: SliderConfig;
    letterSpacing: SliderConfig;
    fontLigatures: BooleanConfig;
}

export interface SidebarControls {
    fontSize: SliderConfig;
    opacity: SliderConfig;
}

export interface FileTreeControls {
    fontSize: SliderConfig;
    height: SliderConfig;
}

export interface FontsControlsConfig {
    terminal: TerminalControls;
    chat: ChatControls;
    mdViewer: MdViewerControls;
    codeEditor: CodeEditorControls;
    sidebar: SidebarControls;
    fileTree: FileTreeControls;
}

export interface FitAddon {
    fit: () => void;
    proposeDimensions: () => { cols: number; rows: number } | undefined;
}

export interface XTerminal {
    options: {
        fontSize?: number;
        fontWeight?: string | number;
        fontWeightBold?: string | number;
        lineHeight?: number;
        letterSpacing?: number;
        fontFamily?: string;
    };
    cols: number;
    rows: number;
    resize: (cols: number, rows: number) => void;
    refresh: (start: number, end: number) => void;
    _terminalId?: string;
}

export interface TerminalTabInfo {
    term: XTerminal | null;
    fitAddon?: FitAddon;
    addons?: {
        webgl?: unknown;
        renderer?: unknown;
        search?: unknown;
        serialize?: unknown;
        webLinks?: unknown;
        unicode11?: unknown;
    };
    id: string;
    element?: HTMLElement | null;
    __lastMeasuredDims?: { cols: number; rows: number };
    terminalInstance?: {
        addons?: {
            webgl?: any;
            renderer?: any;
        };
    };
}

export interface TerminalTabManager {
    tabs: Map<string, TerminalTabInfo>;
    activeTabId: string | null;
    getActiveTerminal: () => XTerminal | null;
    getActiveTabInfo: () => TerminalTabInfo | null;
    getAllTabIds: () => string[];
    verifySizeAfterLayout?: (tabInfo: TerminalTabInfo, delay?: number) => void;
    resizeTab?: (tabId: string) => void;
    requestUnifiedResize?: (options?: { scope?: "active" | "visible" | "all"; ids?: string[] }) => void;
    applyThemeToTerminal?: (tabId: string) => void;
    applyResizePtyFirst?: (tabInfo: TerminalTabInfo, cols: number, rows: number) => void;
    applyThemeToAllTabs?: () => void;
}

export interface TerminalWidthControl {
    currentMode: string;
    fixedCols: number;
}

export interface PtyManager {
    resizeTab?: (cols: number, rows: number, terminalId: string, x: number, y: number) => void;
    resize?: (cols: number, rows: number) => void;
}

export interface MonacoEditor {
    updateOptions: (options: Record<string, unknown>) => void;
}

export interface MonacoNamespace {
    editor: {
        getEditors: () => MonacoEditor[];
    };
}

export interface NativeMdViewer {
    render: (content: string, ext: string, path: string) => void;
    loadFile: (path: string) => Promise<void>;
    applyStoredFontSettings?: () => void;
    setFontSize?: (size: number) => void;
    setFontWeight?: (weight: number) => void;
    setLineHeight?: (height: string) => void;
    updateTextLightness?: (adjust: number) => void;
}

export type FontsWindowGlobals = typeof window & {
    terminalTabManager?: TerminalTabManager;
    terminalWidthControl?: TerminalWidthControl;
    terminalManager?: {
        writeToTab: (data: string, terminalId?: string) => Promise<void>;
        resizeTab?: (cols: number, rows: number, terminalId: string, x: number, y: number) => void;
        resize?: (cols: number, rows: number) => void;
    };
    pty?: PtyManager;
    showToast?: (message: string, type?: string) => void;
    nativeMdViewer?: NativeMdViewer;
    monaco?: MonacoNamespace;
    mdEditor?: MonacoEditor;
    jsonEditor?: MonacoEditor;
};
