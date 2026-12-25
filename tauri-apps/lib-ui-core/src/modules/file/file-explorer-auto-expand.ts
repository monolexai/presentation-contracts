import type { FileItem } from './file-explorer-protocol-handler';

export interface AutoExpandContext {
    allFilesCache: FileItem[];
    mdExpandedFolders: Set<string>;

    renderFileList: () => void;
}

export async function autoExpandFirstLevel(ctx: AutoExpandContext): Promise<void> {

    const topLevelFolders = ctx.allFilesCache.filter(function(f) {
        return f.depth === 0 && f.isDirectory;
    });

    topLevelFolders.forEach(function(folder) {
        ctx.mdExpandedFolders.add(folder.path);
    });

    ctx.renderFileList();
}

export async function autoExpandDotFolder(
    ctx: AutoExpandContext,
    folderName: string,
    maxDepth: number = 4
): Promise<void> {

    const targetFolder = ctx.allFilesCache.find(function(f) {
        return f.depth === 0 && f.isDirectory && f.name === folderName;
    });

    if (targetFolder) {
        expandFolderRecursively(ctx, targetFolder.path, maxDepth);
    }

    ctx.renderFileList();
}

export function expandFolderRecursively(
    ctx: AutoExpandContext,
    folderPath: string,
    maxDepth: number,
    currentDepth: number = 0
): void {
    if (currentDepth >= maxDepth) return;

    ctx.mdExpandedFolders.add(folderPath);

    ctx.allFilesCache.forEach(function(f) {
        if (f.parentPath === folderPath && f.isDirectory) {
            expandFolderRecursively(ctx, f.path, maxDepth, currentDepth + 1);
        }
    });
}
