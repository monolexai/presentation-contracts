type MdFileExplorer = {
  loadFiles: (path: string, addToHistory?: boolean) => Promise<void>;
  autoExpandDotFolder?: (folderName: string, depth: number) => void;
  currentPath: string;
  fileFilter: string;
  dynamicDotFolder: string | null;
  allFilesCache?: unknown[];
  searchTerm?: string;
  searchVisibleOnly?: boolean;
  domFilterActive?: boolean;
  filterVisibleItemsOnly?: () => void;
  renderFileList?: () => void;
  setShowAllDotEntries?: (enabled: boolean) => void;
  showAllDotEntries?: boolean;
  [key: string]: unknown;
};

let _instance: MdFileExplorer | null = null;

export function setMdFileExplorer(instance: MdFileExplorer): void {
  _instance = instance;
}

export function getMdFileExplorer(): MdFileExplorer | null {
  return _instance;
}

export function isMdFileExplorerReady(): boolean {
  return _instance !== null;
}
