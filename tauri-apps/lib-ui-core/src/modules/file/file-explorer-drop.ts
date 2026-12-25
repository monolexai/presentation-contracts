import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { copyFile, rename, stat } from "@tauri-apps/plugin-fs";
import { askDialog } from "../core/ask-dialog";
import { openPointMenu, type PointMenuHandle, type PointMenuRow } from "../core/point-menu";
import { showToast } from "../core/utils-core";
import { getMdFileExplorer } from "./file-explorer-holder";

interface DragDropPayload {
    paths: string[];
    position: { x: number; y: number };
}

interface DropActionMenuResult {
    action: 'copy' | 'move' | 'cancel';
}

let unlistenDrop: UnlistenFn | null = null;
let unlistenDragOver: UnlistenFn | null = null;
let unlistenDragLeave: UnlistenFn | null = null;
let activeMenu: { handle: PointMenuHandle; cancel(): void } | null = null;
let dragOverTimeout: ReturnType<typeof setTimeout> | null = null;

function isInDropZone(position: { x: number; y: number }): boolean {
    const sidebar = document.getElementById('md-sidebar');
    if (!sidebar) return false;

    const rect = sidebar.getBoundingClientRect();
    return (
        position.x >= rect.left &&
        position.x <= rect.right &&
        position.y >= rect.top &&
        position.y <= rect.bottom
    );
}

function isSidebarVisible(): boolean {
    const sidebar = document.getElementById('md-sidebar');
    if (!sidebar) return false;
    return sidebar.style.display !== 'none' && !sidebar.classList.contains('hidden')
        && !sidebar.classList.contains('sidebar-hidden');
}

async function containsDirectory(paths: string[]): Promise<boolean> {
    for (const path of paths) {
        try {
            const info = await stat(path);
            if (info.isDirectory) {
                return true;
            }
        } catch {
        }
    }
    return false;
}

function isSameMount(srcPath: string, destPath: string): boolean {
    const srcParts = srcPath.split('/').filter(p => p);
    const destParts = destPath.split('/').filter(p => p);

    if (srcParts.length < 2 || destParts.length < 2) return false;

    if (srcParts[0] === 'Volumes' && destParts[0] === 'Volumes') {
        return srcParts[1] === destParts[1];
    }

    if (srcParts[0] !== 'Volumes' && destParts[0] !== 'Volumes') {
        return true;
    }

    return false;
}

function itemWords(count: number): string {
    return count === 1 ? '1 item' : `${count} items`;
}

function showDropActionMenu(
    x: number,
    y: number,
    fileCount: number,
    srcPaths: string[],
    targetPath: string,
    hasFolders: boolean
): Promise<DropActionMenuResult> {
    return new Promise((resolve) => {
        activeMenu?.cancel();

        const canMove = srcPaths.length > 0 && isSameMount(srcPaths[0], targetPath);

        if (hasFolders && !canMove) {
            showToast('Folders can only be moved within the same volume', 'error');
            resolve({ action: 'cancel' });
            return;
        }

        const items = itemWords(fileCount);
        const folder = targetPath.split('/').filter(Boolean).pop() || targetPath;
        let answered = false;
        const answer = (action: DropActionMenuResult['action']): void => {
            if (answered) return;
            answered = true;
            if (activeMenu === menu) activeMenu = null;
            resolve({ action });
        };

        const rows: PointMenuRow[] = [];
        if (!hasFolders) {
            rows.push({ label: `Copy here (${items})`, icon: 'copy', run: () => answer('copy') });
        }
        if (canMove) {
            rows.push({
                label: `Move here${hasFolders ? ' (folder)' : ''}…`,
                icon: 'folderDown',
                run: async () => {
                    const choice = await askDialog({
                        title: `Move ${items} to ${folder}?`,
                        message: 'They leave the folder they are in now.',
                        choices: [
                            { label: 'Cancel', value: 'cancel' },
                            { label: 'Move', value: 'move', tone: 'primary' },
                        ],
                        dismiss: 'cancel',
                        initial: 'move',
                    });
                    answer(choice);
                },
            });
        }

        const handle = openPointMenu({ x, y }, rows, {
            label: `Drop ${items} in ${folder}`,
            onDismiss: () => answer('cancel'),
        });
        const menu = {
            handle,
            cancel: (): void => {
                handle.close();
                answer('cancel');
            },
        };
        activeMenu = menu;
    });
}

async function transferFilesToTarget(
    paths: string[],
    targetDir: string,
    mode: 'copy' | 'move'
): Promise<{ success: number; failed: number }> {
    let success = 0;
    let failed = 0;

    for (const srcPath of paths) {
        try {
            const fileName = srcPath.split('/').pop() || 'unknown';
            const destPath = `${targetDir}/${fileName}`;

            try {
                if (mode === 'move') {
                    await rename(srcPath, destPath);
                } else {
                    await copyFile(srcPath, destPath);
                }
                success++;
            } catch (firstError) {
                const errorMsg = String(firstError);
                if (errorMsg.includes('exists') || errorMsg.includes('already')) {
                    const ext = fileName.includes('.') ? '.' + fileName.split('.').pop() : '';
                    const baseName = ext ? fileName.slice(0, -ext.length) : fileName;
                    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
                    const destPathWithTimestamp = `${targetDir}/${baseName}-${timestamp}${ext}`;

                    if (mode === 'move') {
                        await rename(srcPath, destPathWithTimestamp);
                    } else {
                        await copyFile(srcPath, destPathWithTimestamp);
                    }
                    success++;
                } else {
                    throw firstError;
                }
            }
        } catch (error) {
            console.error(`[FileDrop] Failed to ${mode}: ${srcPath}`, error);
            failed++;
        }
    }

    return { success, failed };
}

function setDropZoneActive(active: boolean): void {
    const fileList = document.getElementById('md-fileList');
    if (fileList) {
        fileList.classList.toggle('drop-zone-active', active);
    }
}

async function handleFileDrop(payload: DragDropPayload): Promise<void> {
    const { paths, position } = payload;

    setDropZoneActive(false);

    if (!isSidebarVisible() || !isInDropZone(position)) {
        return;
    }

    const explorer = getMdFileExplorer();
    const targetPath = explorer?.currentPath;

    if (!targetPath) {
        showToast('No folder selected', 'error');
        return;
    }

    const hasFolders = await containsDirectory(paths);

    const result = await showDropActionMenu(position.x, position.y, paths.length, paths, targetPath, hasFolders);

    if (result.action === 'cancel') {
        return;
    }

    const actionLabel = result.action === 'move' ? 'Moving' : 'Copying';
    const pastLabel = result.action === 'move' ? 'moved' : 'copied';

    showToast(`${actionLabel} files...`, 'info');

    const { success, failed } = await transferFilesToTarget(paths, targetPath, result.action);

    if (failed === 0) {
        showToast(`${success} file${success > 1 ? 's' : ''} ${pastLabel}`, 'success');
    } else if (success === 0) {
        showToast(`Failed to ${result.action} ${failed} file${failed > 1 ? 's' : ''}`, 'error');
    } else {
        showToast(`${success} ${pastLabel}, ${failed} failed`, 'warning');
    }

    if (success > 0 && explorer) {
        await explorer.loadFiles(targetPath, false);
    }
}

export async function initFileDropHandler(): Promise<void> {
    await cleanupFileDropHandler();

    unlistenDrop = await listen<DragDropPayload>('tauri://drag-drop', (event) => {
        handleFileDrop(event.payload);
    });

    unlistenDragOver = await listen<DragDropPayload>('tauri://drag-over', (event) => {
        if (dragOverTimeout) {
            clearTimeout(dragOverTimeout);
            dragOverTimeout = null;
        }

        if (isSidebarVisible() && isInDropZone(event.payload.position)) {
            setDropZoneActive(true);
        } else {
            setDropZoneActive(false);
        }

        dragOverTimeout = setTimeout(() => {
            setDropZoneActive(false);
            dragOverTimeout = null;
        }, 500);
    });

    unlistenDragLeave = await listen('tauri://drag-leave', () => {
        if (dragOverTimeout) {
            clearTimeout(dragOverTimeout);
            dragOverTimeout = null;
        }
        setDropZoneActive(false);
    });
}

export async function cleanupFileDropHandler(): Promise<void> {
    if (unlistenDrop) {
        unlistenDrop();
        unlistenDrop = null;
    }
    if (unlistenDragOver) {
        unlistenDragOver();
        unlistenDragOver = null;
    }
    if (unlistenDragLeave) {
        unlistenDragLeave();
        unlistenDragLeave = null;
    }
    if (dragOverTimeout) {
        clearTimeout(dragOverTimeout);
        dragOverTimeout = null;
    }
    activeMenu?.cancel();
    setDropZoneActive(false);
}

window.initFileDropHandler = initFileDropHandler;
window.cleanupFileDropHandler = cleanupFileDropHandler;
