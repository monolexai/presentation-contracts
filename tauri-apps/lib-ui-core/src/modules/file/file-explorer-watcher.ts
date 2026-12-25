import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { readDir } from "@tauri-apps/plugin-fs";
import type { FileItem } from './file-explorer-protocol-handler';
import { showToast } from "../core/utils-core";

export interface WatcherEventData {
    path: string;
    event_type: string;
    is_directory?: boolean;
    abs_path?: string;
}

interface WatcherFilesResponse {
    success: boolean;
    source: string;
    files?: FileItem[];
    error?: string;
}

export interface WatcherContext {
    currentPath: string;
    useWatcherPush: boolean;
    watcherPushActive: boolean;
    lastPushEventTime: number;
    pushEventCount: number;
    pushHealthCheckTimer: ReturnType<typeof setInterval> | null;
    rateLimitResetTimer: ReturnType<typeof setTimeout> | null;
    refreshDebounceTimer: ReturnType<typeof setTimeout> | null;
    unlistenWatcher: (() => void) | null;
    unlistenNavigate: (() => void) | null;
    viewMode: string;
    mdExpandedFolders: Set<string>;
    allFilesCache: FileItem[];
    lastRefreshTime: number;

    loadFiles: (path: string) => Promise<void>;
    refreshFolder: (path: string) => Promise<void>;
    updateFolderFromWatcherData: (path: string, files: FileItem[]) => Promise<void>;
    refreshCurrentView: () => void;
    handleWatcherPush: (events: WatcherEventData[]) => void;
    refreshFolderFromWatcher: (path: string, events: WatcherEventData[]) => Promise<void>;
}

export function initializeWatcherPush(ctx: WatcherContext): void {
    ctx.useWatcherPush = true;
    if (window.localStorage) {
        const saved = window.localStorage.getItem('file-tree-watcher-push');
        if (saved === 'false') {
            ctx.useWatcherPush = false;
            return;
        }
    }

    ctx.watcherPushActive = false;
    ctx.lastPushEventTime = 0;
    ctx.pushEventCount = 0;
    ctx.pushHealthCheckTimer = null;
    ctx.unlistenWatcher = null;
    ctx.unlistenNavigate = null;

    listen<Array<{ ts: number; event_type: string; abs_path: string; rel_path?: string; size?: number }>>('watcher-file-added', function(event) {
        const rawEvents = event.payload;
        if (!ctx.currentPath || !rawEvents || rawEvents.length === 0) {
            return;
        }

        const fileEvents: WatcherEventData[] = rawEvents.map(function(e) {
            return {
                path: e.abs_path,
                event_type: e.event_type,
                abs_path: e.abs_path
            };
        });

        ctx.lastPushEventTime = Date.now();
        ctx.pushEventCount++;
        ctx.watcherPushActive = true;

        if (ctx.pushEventCount > 100) {
            return;
        }

        if (!ctx.rateLimitResetTimer) {
            ctx.rateLimitResetTimer = setInterval(function() {
                ctx.pushEventCount = 0;
            }, 1000);
        }

        if (ctx.refreshDebounceTimer) clearTimeout(ctx.refreshDebounceTimer);
        ctx.refreshDebounceTimer = setTimeout(function() {
            ctx.handleWatcherPush(fileEvents);
        }, 500);
    }).then(function(unlisten) {
        ctx.unlistenWatcher = unlisten;
    });

    ctx.pushHealthCheckTimer = setInterval(function() {
        const timeSinceLastPush = Date.now() - ctx.lastPushEventTime;

        if (ctx.watcherPushActive && timeSinceLastPush > 30000) {
            ctx.watcherPushActive = false;
        }
    }, 30000);

    listen<string>('navigate-to-project', async function(event) {
        const projectPath = event.payload;

        ctx.viewMode = 'project';

        await ctx.loadFiles(projectPath);

        const projectName = projectPath.split('/').pop();
        showToast(`📦 Project extracted: ${projectName}`, 'success');
    }).then(function(unlisten) {
        ctx.unlistenNavigate = unlisten;
    });
}

export function handleWatcherPush(ctx: WatcherContext, fileEvents: WatcherEventData[]): void {
    try {
        const affectedDirs = new Set<string>();

        fileEvents.forEach(function(event: WatcherEventData) {
            const path = event.abs_path || event.path;

            if (path && path.startsWith(ctx.currentPath)) {
                const dir = path.substring(0, path.lastIndexOf('/'));
                if (dir) {
                    affectedDirs.add(dir);
                }
            }
        });

        affectedDirs.forEach(function(dir: string) {
            ctx.refreshFolderFromWatcher(dir, fileEvents);
        });

    } catch (err) {
        ctx.watcherPushActive = false;
    }
}

export async function refreshFolderFromWatcher(
    ctx: WatcherContext,
    folderPath: string,
    watcherEvents: WatcherEventData[]
): Promise<void> {
    if (!folderPath) return;

    if (folderPath !== ctx.currentPath && !ctx.mdExpandedFolders.has(folderPath)) {
        return;
    }

    try {
        const watcherResult = await invoke<WatcherFilesResponse>('get_folder_contents_from_watcher', { path: folderPath });

        if (watcherResult && watcherResult.success && watcherResult.source === 'watcher-db') {
            await ctx.updateFolderFromWatcherData(folderPath, watcherResult.files || []);
        } else {
            await ctx.refreshFolder(folderPath);
        }

    } catch (err) {
        await ctx.refreshFolder(folderPath);
    }
}

export async function lightRefresh(ctx: WatcherContext): Promise<boolean> {
    if (!ctx.currentPath) return false;

    try {
        const currentFiles = await readDir(ctx.currentPath);

        if (!Array.isArray(currentFiles)) {
            return false;
        }

        const currentSet = new Set(currentFiles.map(function(f) { return ctx.currentPath + '/' + f.name; }));

        const cachedTopLevel = ctx.allFilesCache.filter(function(f) { return f.depth === 0; });
        const cachedSet = new Set(cachedTopLevel.map(function(f) { return f.path; }));

        const removed = cachedTopLevel.filter(function(f) { return !currentSet.has(f.path); });

        const added = currentFiles.filter(function(f) { return !cachedSet.has(ctx.currentPath + '/' + f.name); });

        if (removed.length > 0 || added.length > 0) {
            ctx.refreshCurrentView();
            ctx.lastRefreshTime = Date.now();
            return true;
        }

        ctx.lastRefreshTime = Date.now();
        return false;
    } catch (error) {
        return false;
    }
}

export function cleanupWatcher(ctx: WatcherContext): void {
    if (ctx.unlistenWatcher) {
        ctx.unlistenWatcher();
        ctx.unlistenWatcher = null;
    }
    if (ctx.unlistenNavigate) {
        ctx.unlistenNavigate();
        ctx.unlistenNavigate = null;
    }
    if (ctx.pushHealthCheckTimer) {
        clearInterval(ctx.pushHealthCheckTimer);
        ctx.pushHealthCheckTimer = null;
    }
    if (ctx.rateLimitResetTimer) {
        clearTimeout(ctx.rateLimitResetTimer);
        ctx.rateLimitResetTimer = null;
    }
    if (ctx.refreshDebounceTimer) {
        clearTimeout(ctx.refreshDebounceTimer);
        ctx.refreshDebounceTimer = null;
    }
}
