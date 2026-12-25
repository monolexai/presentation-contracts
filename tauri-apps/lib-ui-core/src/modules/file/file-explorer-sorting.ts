export interface SortableFile {
    name: string;
    isDirectory: boolean;
    mtime?: number;
    path?: string;
}

const DOT_FOLDER_PRIORITY = new Map<string, number>([
    ['.monolex', 0],
    ['.niia', 1],
    ['.claude', 2],
    ['.agent', 3],
    ['.codex', 4],
    ['.cursor', 5],
    ['.gemini', 6],
    ['.kiro', 7],
    ['.grok', 8],
    ['.git', 9],
    ['.github', 10],
    ['.vscode', 11],
    ['.env', 12],
    ['.env.local', 13],
]);

function getDotFolderPriority(name: string): number {
    return DOT_FOLDER_PRIORITY.get(name) ?? Infinity;
}

export function sortFiles<T extends SortableFile>(files: T[], sortByName: boolean): T[] {
    return files.sort(function(a: T, b: T) {
        const aMd = !a.isDirectory && a.name.toLowerCase().endsWith('.md');
        const bMd = !b.isDirectory && b.name.toLowerCase().endsWith('.md');
        if (aMd !== bMd) {
            return aMd ? -1 : 1;
        }

        const aDot = a.isDirectory && a.name.startsWith('.');
        const bDot = b.isDirectory && b.name.startsWith('.');
        if (aDot !== bDot) {
            return aDot ? -1 : 1;
        }
        if (aDot && bDot) {
            const aPriority = getDotFolderPriority(a.name);
            const bPriority = getDotFolderPriority(b.name);
            const aInWhitelist = aPriority !== Infinity;
            const bInWhitelist = bPriority !== Infinity;

            if (aInWhitelist !== bInWhitelist) {
                return aInWhitelist ? -1 : 1;
            }
            if (aInWhitelist && bInWhitelist) {
                return aPriority - bPriority;
            }
        }

        if (a.isDirectory !== b.isDirectory) {
            return a.isDirectory ? -1 : 1;
        }

        if (sortByName) {
            if (!a.isDirectory && !b.isDirectory) {
                const aExt = a.name.toLowerCase().match(/\.([^.]+)$/)?.[1] || '';
                const bExt = b.name.toLowerCase().match(/\.([^.]+)$/)?.[1] || '';
                if (aExt !== bExt) {
                    return aExt.localeCompare(bExt);
                }
            }
            const datePattern = /^\d{4}-\d{2}-\d{2}/;
            const aStartsWithDate = datePattern.test(a.name);
            const bStartsWithDate = datePattern.test(b.name);

            if (aStartsWithDate && bStartsWithDate) {
                return b.name.localeCompare(a.name);
            }
            return a.name.localeCompare(b.name);
        } else {
            const datePattern = /^\d{4}-\d{2}-\d{2}/;
            const aStartsWithDate = datePattern.test(a.name);
            const bStartsWithDate = datePattern.test(b.name);

            if (aStartsWithDate && bStartsWithDate) {
                return b.name.localeCompare(a.name);
            }
            return ((b.mtime || 0) - (a.mtime || 0));
        }
    });
}
