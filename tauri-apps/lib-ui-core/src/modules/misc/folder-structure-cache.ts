import { invoke } from "@tauri-apps/api/core";

interface FolderStructure {
  path: string;
  name: string;
  children: Map<string, FolderStructure>;
  files: Set<string>;
}

interface ProjectFolder {
  folder_type: string;
  path?: string;
  folder_path?: string;
}

export class FolderStructureCache {
  private cache = new Map<number, FolderStructure>();
  private fileIndex = new Map<string, string[]>();
  private lastUpdate = new Map<number, number>();
  private cacheLifetime = 30 * 60 * 1000;
  private maxDepth = 5;
  private currentProjectId: number | null = null;

  constructor() {
    this.setupProjectChangeListener();
  }

  private setupProjectChangeListener(): void {
    window.addEventListener("projectChanged", ((event: CustomEvent<{ projectId?: number | null }>) => {
      const newProjectId = event.detail?.projectId ?? null;
      if (newProjectId === this.currentProjectId) return;
      if (this.currentProjectId) {
        this.clearCache(this.currentProjectId);
      }
      this.currentProjectId = newProjectId;
      if (newProjectId) {
        this.cacheProjectStructure(newProjectId).catch(() => {});
      }
    }) as EventListener);
    window.addEventListener("projectFoldersChanged", ((event: CustomEvent<{ projectId?: number | null }>) => {
      const projectId = event.detail?.projectId ?? null;
      if (!projectId || projectId !== this.currentProjectId) return;
      this.clearCache(projectId);
      this.cacheProjectStructure(projectId).catch(() => {});
    }) as EventListener);
  }

  async cacheProjectStructure(projectId: number): Promise<FolderStructure | null> {
    const lastUpdate = this.lastUpdate.get(projectId);
    if (lastUpdate && Date.now() - lastUpdate < this.cacheLifetime) {
      return this.cache.get(projectId) || null;
    }

    try {
      const folders = await invoke<ProjectFolder[]>("onit_db_get_project_folders", { projectId });
      if (!folders || folders.length === 0) return null;

      const projectFolder = folders.find((f) => f.folder_type === "project") || folders[0];
      const rootPath = projectFolder.path || projectFolder.folder_path;
      if (!rootPath) return null;

      const structure = await this.scanDirectory(rootPath, 0);
      if (structure) {
        this.cache.set(projectId, structure);
        this.lastUpdate.set(projectId, Date.now());
        this.buildFileIndex(structure);
      }

      return structure;
    } catch {
      return null;
    }
  }

  private async scanDirectory(dirPath: string, depth: number): Promise<FolderStructure | null> {
    if (depth > this.maxDepth) return null;

    const structure: FolderStructure = {
      path: dirPath,
      name: dirPath.split("/").pop() || "",
      children: new Map(),
      files: new Set(),
    };

    try {
      const items = await invoke<Array<{ name: string; isDirectory: boolean }>>("fs_readdir", { path: dirPath });

      for (const item of items) {
        const itemName = typeof item === "string" ? item : item.name;
        const isDirectory = typeof item === "object" ? item.isDirectory : false;

        if (itemName.startsWith(".")) continue;
        if (["node_modules", "dist", "build", ".git"].includes(itemName)) continue;

        const itemPath = `${dirPath}/${itemName}`;

        if (isDirectory) {
          const childStructure = await this.scanDirectory(itemPath, depth + 1);
          if (childStructure) {
            structure.children.set(itemName, childStructure);
          }
        } else {
          structure.files.add(itemName);
        }
      }
    } catch {
    }

    return structure;
  }

  private buildFileIndex(structure: FolderStructure): void {
    if (!structure) return;

    for (const fileName of structure.files) {
      const fullPath = `${structure.path}/${fileName}`;

      if (!this.fileIndex.has(fileName)) {
        this.fileIndex.set(fileName, []);
      }
      this.fileIndex.get(fileName)!.push(fullPath);
    }

    for (const [, child] of structure.children) {
      this.buildFileIndex(child);
    }
  }

  async resolvePartialPath(partialPath: string, projectId: number): Promise<string | null> {
    if (partialPath.startsWith("/")) {
      return partialPath;
    }

    if (!this.cache.has(projectId)) {
      await this.cacheProjectStructure(projectId);
    }

    const parts = partialPath.split("/").filter((p) => p && p !== ".");
    if (parts.length === 0) return null;

    const fileName = parts[parts.length - 1];
    const dirParts = parts.slice(0, -1);

    const candidates = this.fileIndex.get(fileName) || [];

    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];

    if (dirParts.length > 0) {
      const filtered = candidates.filter((path) => {
        for (let i = dirParts.length - 1; i >= 0; i--) {
          if (!path.includes(dirParts[i])) return false;
        }
        return true;
      });

      if (filtered.length === 1) return filtered[0];

      if (filtered.length > 1) {
        return filtered.sort((a, b) => a.length - b.length)[0];
      }
    }

    return candidates[0];
  }

  clearCache(projectId: number | null = null): void {
    if (projectId) {
      this.cache.delete(projectId);
      this.lastUpdate.delete(projectId);
    } else {
      this.cache.clear();
      this.lastUpdate.clear();
      this.fileIndex.clear();
    }
  }

  async refreshCache(projectId: number | null = null): Promise<FolderStructure | null> {
    const targetId = projectId || this.currentProjectId;
    if (!targetId) return null;

    this.clearCache(targetId);
    return await this.cacheProjectStructure(targetId);
  }
}

export const folderStructureCache = new FolderStructureCache();

window.FolderStructureCache = folderStructureCache;

export default folderStructureCache;
