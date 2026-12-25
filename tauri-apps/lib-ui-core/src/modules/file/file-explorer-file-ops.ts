import { readTextFile, writeTextFile, mkdir } from "@tauri-apps/plugin-fs";
import { showToast } from "../core/utils-core";

interface FileItem {
    path: string;
    name: string;
    isDirectory: boolean;
}

interface MDFileExplorerLike {
    refreshFolder(folderPath: string): Promise<void>;
    handleFileClick(file: FileItem): Promise<void>;
}

export async function createNewDocument(explorer: MDFileExplorerLike, folderPath: string): Promise<void> {
    try {
        const now = new Date();
        const timestamp = now.toISOString()
            .replace(/T/, '-')
            .replace(/:/g, '-')
            .replace(/\..+/, '');
        const fileName = `${timestamp}-Untitled.md`;
        const filePath = `${folderPath}/${fileName}`;

        const initialContent = '# New Document\n\n';
        try {
            await writeTextFile(filePath, initialContent);
        } catch (err) {
            showToast(`❌ Failed to create file: ${(err as Error).message}`, 'error');
            return;
        }

        showToast(`✅ Created: ${fileName}`, 'success');

        await explorer.refreshFolder(folderPath);

        const fileObj: FileItem = {
            path: filePath,
            name: fileName,
            isDirectory: false
        };
        await explorer.handleFileClick(fileObj);

    } catch (error) {
        showToast(`❌ Error: ${(error as Error).message}`, 'error');
    }
}

export async function duplicateFile(explorer: MDFileExplorerLike, file: FileItem): Promise<void> {
    try {
        if (!file || typeof file.path !== 'string') {
            showToast(`❌ Invalid file object`, 'error');
            return;
        }


        let content: string;
        try {
            content = await readTextFile(file.path);
        } catch (readErr) {
            const msg = readErr instanceof Error ? readErr.message : String(readErr);
            showToast(`❌ Failed to read file: ${msg}`, 'error');
            return;
        }

        const now = new Date();
        const timestamp = now.toISOString()
            .replace(/T/, '-')
            .replace(/:/g, '-')
            .replace(/\..+/, '');

        const lastSlash = file.path.lastIndexOf('/');
        const folderPath = file.path.substring(0, lastSlash);
        const fileName = file.path.substring(lastSlash + 1);

        const lastDot = fileName.lastIndexOf('.');
        const baseName = lastDot > 0 ? fileName.substring(0, lastDot) : fileName;
        const extension = lastDot > 0 ? fileName.substring(lastDot) : '';

        const newFileName = `${baseName}-${timestamp}${extension}`;
        const newFilePath = `${folderPath}/${newFileName}`;

        try {
            await writeTextFile(newFilePath, content);
        } catch (writeErr) {
            const msg = writeErr instanceof Error ? writeErr.message : String(writeErr);
            showToast(`❌ Failed to duplicate: ${msg}`, 'error');
            return;
        }

        showToast(`✅ Duplicated: ${newFileName}`, 'success');

        await explorer.refreshFolder(folderPath);

        const fileObj: FileItem = {
            path: newFilePath,
            name: newFileName,
            isDirectory: false
        };
        await explorer.handleFileClick(fileObj);

    } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        showToast(`❌ Error: ${msg}`, 'error');
    }
}

export async function duplicateFileWithTimestamp(explorer: MDFileExplorerLike, file: FileItem): Promise<void> {
    try {
        if (!file || typeof file.path !== 'string') {
            showToast(`❌ Invalid file object`, 'error');
            return;
        }


        let content: string;
        try {
            content = await readTextFile(file.path);
        } catch (readErr) {
            const msg = readErr instanceof Error ? readErr.message : String(readErr);
            showToast(`❌ Failed to read file: ${msg}`, 'error');
            return;
        }

        const now = new Date();
        const timestamp = now.toISOString()
            .replace(/T/, '-')
            .replace(/:/g, '-')
            .replace(/\..+/, '');

        const lastSlash = file.path.lastIndexOf('/');
        const folderPath = file.path.substring(0, lastSlash);
        const fileName = file.path.substring(lastSlash + 1);

        const lastDot = fileName.lastIndexOf('.');
        const baseName = lastDot > 0 ? fileName.substring(0, lastDot) : fileName;
        const extension = lastDot > 0 ? fileName.substring(lastDot) : '';

        const newFileName = `${timestamp}-${baseName}${extension}`;
        const newFilePath = `${folderPath}/${newFileName}`;

        try {
            await writeTextFile(newFilePath, content);
        } catch (writeErr) {
            const msg = writeErr instanceof Error ? writeErr.message : String(writeErr);
            showToast(`❌ Failed to duplicate: ${msg}`, 'error');
            return;
        }

        showToast(`✅ Duplicated: ${newFileName}`, 'success');

        await explorer.refreshFolder(folderPath);

        const fileObj: FileItem = {
            path: newFilePath,
            name: newFileName,
            isDirectory: false
        };
        await explorer.handleFileClick(fileObj);

    } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        showToast(`❌ Error: ${msg}`, 'error');
    }
}

export async function copyToNIIA(explorer: MDFileExplorerLike, file: FileItem): Promise<void> {
    try {
        if (!file || typeof file.path !== 'string') {
            showToast(`❌ Invalid file object`, 'error');
            return;
        }

        const projectPath = await window.ProjectPathUtils?.getActiveProjectPath();
        if (!projectPath) {
            showToast('❌ No project selected. Please select a project in the Project tab.', 'error');
            return;
        }

        const stampedPath = `${projectPath}/.niia/work/stamped`;

        try {
            await mkdir(stampedPath, { recursive: true });
        } catch {
        }

        let content: string;
        try {
            content = await readTextFile(file.path);
        } catch (readErr) {
            const msg = readErr instanceof Error ? readErr.message : String(readErr);
            showToast(`❌ Failed to read file: ${msg}`, 'error');
            return;
        }

        const now = new Date();
        const timestamp = now.toISOString()
            .replace(/T/, '-')
            .replace(/:/g, '-')
            .replace(/\..+/, '');

        const fileName = file.name;
        const lastDot = fileName.lastIndexOf('.');
        const baseName = lastDot > 0 ? fileName.substring(0, lastDot) : fileName;
        const extension = lastDot > 0 ? fileName.substring(lastDot) : '';

        const newFileName = `${timestamp}-${baseName}${extension}`;
        const newFilePath = `${stampedPath}/${newFileName}`;

        try {
            await writeTextFile(newFilePath, content);
        } catch (writeErr) {
            const msg = writeErr instanceof Error ? writeErr.message : String(writeErr);
            showToast(`❌ Failed to copy to NIIA: ${msg}`, 'error');
            return;
        }

        const currentProject = window.getCurrentProject?.();
        const projectName = currentProject ? currentProject.name : 'project';
        showToast(`✅ Copied to NIIA: ${projectName}/.niia/work/stamped/${newFileName}`, 'success');

        const fileObj: FileItem = {
            path: newFilePath,
            name: newFileName,
            isDirectory: false
        };
        await explorer.handleFileClick(fileObj);

    } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        showToast(`❌ Error: ${msg}`, 'error');
    }
}
