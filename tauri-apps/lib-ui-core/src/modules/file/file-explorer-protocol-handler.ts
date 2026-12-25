export interface FileItem {
    name: string;
    path: string;
    isDirectory: boolean;
    depth: number;
    prefix?: string;
    parentPath: string;
    matchesSearch: boolean;
    mtime?: number;
    ext?: string;
    size?: number;
    children?: FileItem[];
    isFile?: boolean;
}

export interface FileExplorerForProtocol {
    currentPath: string;
    fileFilter: string;
    allFilesCache: FileItem[];
    mdExpandedFolders: Set<string>;
    loadFiles(path: string, addToHistory?: boolean): Promise<void>;
    autoExpandFirstLevel?(): void;
    normalPath?: string;
    projectPath?: string;
    niiaPath?: string;
    monolexPath?: string;
    _previousViewMode?: string;
}

export interface IconInfo {
    icon: string;
    title: string;
    color: string;
}

export interface ProtocolHandler {
    readonly name: string;

    readonly prefix: string;

    getBasePath(): Promise<string>;

    canNavigateTo(path: string, root: string): boolean;

    onTabSwitch(explorer: FileExplorerForProtocol): Promise<void>;

    onFileClick?(file: FileItem, explorer: FileExplorerForProtocol): void;

    getPackageIcon?(path: string): IconInfo | null;

    setupWatcher?(explorer: FileExplorerForProtocol): void;

    getDynamicDepth?(): number;
}

export class DefaultHandler implements ProtocolHandler {
    readonly name = 'default';
    readonly prefix = '';

    async getBasePath(): Promise<string> {
        return '';
    }

    canNavigateTo(_path: string, _root: string): boolean {
        return true;
    }

    async onTabSwitch(_explorer: FileExplorerForProtocol): Promise<void> {
    }
}
