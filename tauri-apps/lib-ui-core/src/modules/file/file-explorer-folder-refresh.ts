import { invoke } from "@tauri-apps/api/core";
import { readDir } from "@tauri-apps/plugin-fs";
import { sortFiles, SortableFile } from './file-explorer-sorting';
import { ToastType } from '../core/utils-core';

export interface FileItem {
    name: string;
    path: string;
    depth: number;
    parentPath: string;
    isDirectory: boolean;
    matchesSearch: boolean;
    prefix?: string;
    mtime?: number;
    size?: number;
}

interface WatcherFilesResponse {
    success: boolean;
    source?: string;
    files?: FileItem[];
}

export interface FolderRefreshContext {
    currentPath: string;
    searchTerm: string;
    mdSortByName: boolean;

    allFilesCache: FileItem[];
    mdExpandedFolders: Set<string>;
    searchModeExpandedFolders: Set<string>;
    lastRefreshTime: number;

    getIndexByPath: (path: string) => number;
    shouldIncludeFile: (name: string, isDir: boolean, path: string) => boolean;
    collectAllFiles: (path: string, depth: number, prefix: string, parentPath: string) => Promise<FileItem[]>;
    rebuildPathIndexMap: () => void;
    renderFileList: () => void;
    renderFolderPartial?: (folderPath: string) => boolean;
    loadFiles: (path: string, addToHistory: boolean) => Promise<void>;

    showToast?: (msg: string, type?: ToastType) => void;
}

export function arraysEqual<T>(a: T[], b: T[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

export async function refreshFolder(
    ctx: FolderRefreshContext,
    folderPath: string
): Promise<void> {
    if (!folderPath) return;

    if (folderPath !== ctx.currentPath && !ctx.mdExpandedFolders.has(folderPath)) {
        return;
    }

    const folderIndex = ctx.getIndexByPath(folderPath);
    if (folderIndex === -1) return;

    const folderInfo = ctx.allFilesCache[folderIndex];
    const parentDepth = folderInfo.depth;

    let endIndex = folderIndex + 1;
    const oldChildren: FileItem[] = [];
    while (endIndex < ctx.allFilesCache.length &&
           ctx.allFilesCache[endIndex].depth > parentDepth) {
        oldChildren.push(ctx.allFilesCache[endIndex]);
        endIndex++;
    }

    const expandedPaths = new Set<string>();
    oldChildren.forEach(function(child) {
        if (child.isDirectory && ctx.mdExpandedFolders.has(child.path)) {
            expandedPaths.add(child.path);
        }
    });

    const newFiles = await readDir(folderPath);
    const sortedNewFiles = sortFiles(newFiles as SortableFile[], ctx.mdSortByName);

    const newChildren: FileItem[] = [];
    for (const file of sortedNewFiles) {
        const filePath = file.path || '';
        if (!ctx.shouldIncludeFile(file.name, file.isDirectory, filePath)) {
            continue;
        }

        const fileInfo: FileItem = {
            name: file.name,
            path: filePath,
            isDirectory: file.isDirectory,
            depth: parentDepth + 1,
            prefix: parentDepth === 0 ? '│ ' : folderInfo.prefix + '│ ',
            parentPath: folderPath,
            matchesSearch: true,
            mtime: file.mtime || Date.now()
        };

        newChildren.push(fileInfo);

        if (file.isDirectory && expandedPaths.has(filePath)) {
            ctx.mdExpandedFolders.add(filePath);
            const subFiles = await ctx.collectAllFiles(
                filePath,
                parentDepth + 2,
                fileInfo.prefix + '│ ',
                filePath
            );
            subFiles.forEach(function(subFile: FileItem) {
                if (subFile.isDirectory && expandedPaths.has(subFile.path)) {
                    ctx.mdExpandedFolders.add(subFile.path);
                }
            });
            newChildren.push(...subFiles);
        }
    }

    ctx.allFilesCache.splice(folderIndex + 1, oldChildren.length, ...newChildren);

    ctx.rebuildPathIndexMap();

    const hasChanges = oldChildren.length !== newChildren.length ||
                       !arraysEqual(
                           oldChildren.map(function(c) { return c.name; }).sort(),
                           newChildren.map(function(c) { return c.name; }).sort()
                       );

    if (hasChanges) {
        if (ctx.searchTerm || !ctx.renderFolderPartial || !ctx.renderFolderPartial(folderPath)) {
            ctx.renderFileList();
        }
    }

    if (ctx.showToast) {
        const folderName = folderPath.split('/').pop() || folderPath;
        ctx.showToast(`✅ Refreshed: ${folderName}`, 'success');
    }
}

export async function updateFolderFromWatcherData(
    ctx: FolderRefreshContext,
    folderPath: string,
    files: FileItem[]
): Promise<void> {
    if (!folderPath || !files) return;

    try {
        const folderIndex = ctx.getIndexByPath(folderPath);
        if (folderIndex === -1) {
            await refreshFolder(ctx, folderPath);
            return;
        }

        const folderInfo = ctx.allFilesCache[folderIndex];
        const parentDepth = folderInfo.depth;

        let endIndex = folderIndex + 1;
        const oldChildren: FileItem[] = [];
        while (endIndex < ctx.allFilesCache.length &&
               ctx.allFilesCache[endIndex].depth > parentDepth) {
            oldChildren.push(ctx.allFilesCache[endIndex]);
            endIndex++;
        }

        const expandedPaths = new Set<string>();
        oldChildren.forEach(function(child) {
            if (child.isDirectory && ctx.mdExpandedFolders.has(child.path)) {
                expandedPaths.add(child.path);
            }
        });

        const sortedFiles = sortFiles(files, ctx.mdSortByName);
        const newChildren: FileItem[] = [];

        for (const file of sortedFiles) {
            if (!ctx.shouldIncludeFile(file.name, file.isDirectory, file.path)) {
                continue;
            }

            const fileInfo: FileItem = {
                name: file.name,
                path: file.path,
                isDirectory: file.isDirectory,
                depth: parentDepth + 1,
                prefix: parentDepth === 0
                    ? '│ '
                    : folderInfo.prefix + '│ ',
                parentPath: folderPath,
                matchesSearch: true,
                mtime: file.mtime || Date.now(),
                size: file.size || 0
            };

            newChildren.push(fileInfo);

            if (file.isDirectory && expandedPaths.has(file.path)) {
                ctx.mdExpandedFolders.add(file.path);

                try {
                    const subResult = await invoke<WatcherFilesResponse>('get_folder_contents_from_watcher', { path: file.path });

                    if (subResult && subResult.success && subResult.source === 'watcher-db') {
                        const subFiles = await buildFileTree(
                            ctx,
                            subResult.files || [],
                            parentDepth + 2,
                            fileInfo.prefix + '│ ',
                            file.path
                        );
                        newChildren.push(...subFiles);
                    } else {
                        const subFiles = await ctx.collectAllFiles(
                            file.path,
                            parentDepth + 2,
                            fileInfo.prefix + '│ ',
                            file.path
                        );
                        newChildren.push(...subFiles);
                    }
                } catch (err) {
                    const subFiles = await ctx.collectAllFiles(
                        file.path,
                        parentDepth + 2,
                        fileInfo.prefix + '│ ',
                        file.path
                    );
                    newChildren.push(...subFiles);
                }
            }
        }

        ctx.allFilesCache.splice(
            folderIndex + 1,
            oldChildren.length,
            ...newChildren
        );

        ctx.rebuildPathIndexMap();

        const hasChanges = oldChildren.length !== newChildren.length ||
                           !arraysEqual(
                               oldChildren.map(function(c) { return c.name; }).sort(),
                               newChildren.map(function(c) { return c.name; }).sort()
                           );

        if (hasChanges) {
            if (ctx.searchTerm || !ctx.renderFolderPartial || !ctx.renderFolderPartial(folderPath)) {
                ctx.renderFileList();
            }
        }

    } catch (err) {
        await refreshFolder(ctx, folderPath);
    }
}

export async function buildFileTree(
    ctx: FolderRefreshContext,
    files: FileItem[],
    startDepth: number,
    startPrefix: string,
    parentPath: string
): Promise<FileItem[]> {
    const result: FileItem[] = [];

    for (const file of files) {
        if (!ctx.shouldIncludeFile(file.name, file.isDirectory, file.path)) {
            continue;
        }

        const fileInfo: FileItem = {
            name: file.name,
            path: file.path,
            isDirectory: file.isDirectory,
            depth: startDepth,
            prefix: startPrefix,
            parentPath: parentPath,
            matchesSearch: true,
            mtime: file.mtime || Date.now(),
            size: file.size || 0
        };

        result.push(fileInfo);
    }

    return result;
}

export function refreshCurrentView(ctx: FolderRefreshContext): void {
    if (ctx.searchTerm && ctx.searchTerm.trim().length > 0) {
        return;
    }

    if (ctx.currentPath) {
        ctx.allFilesCache.length = 0;

        const expandedFolders = new Set(
            ctx.searchModeExpandedFolders && ctx.searchModeExpandedFolders.size > 0
                ? ctx.searchModeExpandedFolders
                : ctx.mdExpandedFolders
        );
        ctx.mdExpandedFolders.clear();

        ctx.loadFiles(ctx.currentPath, false).then(function() {
            expandedFolders.forEach(function(folderPath) {
                const folderIndex = ctx.getIndexByPath(folderPath);
                const folder = folderIndex !== -1 ? ctx.allFilesCache[folderIndex] : null;
                if (folder && folder.isDirectory) {
                    ctx.mdExpandedFolders.add(folderPath);
                }
            });

            ctx.renderFileList();
        });
    }

    ctx.lastRefreshTime = Date.now();
}
