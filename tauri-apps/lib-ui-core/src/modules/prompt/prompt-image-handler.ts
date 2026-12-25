import { invoke } from "@tauri-apps/api/core";
import { showToast } from "../core/utils-core";
import { promptEventBus } from "./prompt-event-bus";

export interface SaveTempResult {
    success: boolean;
    path: string | null;
    error: string | null;
}

interface FileWithPath extends File {
    path?: string;
}

export function clipboardFiles(data: DataTransfer | null): File[] {
    if (!data || data.getData('text/plain')) return [];
    if (data.files.length) return Array.from(data.files);
    return Array.from(data.items)
        .filter(item => item.kind === 'file')
        .map(item => item.getAsFile())
        .filter((file): file is File => file !== null);
}

export function insertPromptText(box: HTMLTextAreaElement, text: string): boolean {
    if (!text || !box.isConnected || promptEventBus.getElement() !== box) return false;
    window.promptUndoManager?.saveSnapshot();
    box.setRangeText(text, box.selectionStart, box.selectionStart, 'end');
    window.promptUndoManager?.saveSnapshot();
    promptEventBus.dispatchSyntheticInput();
    return true;
}

export async function savePromptImage(file: File): Promise<string> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reader.onabort = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
    const result = await invoke<SaveTempResult>('save_image_temp', {
        dataUrl,
        filename: file.name || 'clipboard-image.png',
    });
    if (!result.success || !result.path) throw new Error(result.error || 'Image save failed');
    return `IMG:"${result.path}"`;
}

export async function insertPromptFiles(
    box: HTMLTextAreaElement,
    files: FileWithPath[],
    format: (file: FileWithPath) => Promise<string>,
): Promise<void> {
    const parts: string[] = [];
    for (const file of files) {
        try {
            parts.push(await format(file));
        } catch {
            showToast(`Failed to attach ${file.name || file.type}`, 'error');
        }
    }
    if (parts.length) insertPromptText(box, `\n---\n${parts.join('\n')}\n---\n`);
}

class PromptImageHandler {
    private antiAutoAttachmentEnabled: boolean = false;
    private maxTextBytes: number = 24000;
    private bound: HTMLTextAreaElement | null = null;
    private subscriptions: Array<() => void> = [];

    constructor() {
        this.init();
    }

    init() {
        const promptBox = promptEventBus.getElement();
        if (!promptBox || this.bound === promptBox) return;
        for (const stop of this.subscriptions) stop();
        this.bound = promptBox;

        const preference = promptEventBus.onPaste('image-anti-attachment', (e: ClipboardEvent): boolean | void => {
            if (!this.antiAutoAttachmentEnabled) return;

            const items = Array.from(e.clipboardData?.items || []);
            const hasImage = items.some(item => item.type.startsWith('image/'));
            const hasText = items.some(item => item.type.startsWith('text/')) || e.clipboardData?.getData('text/plain');

            if (hasImage && !hasText) {
                e.preventDefault();
                showToast('Image auto-attachment blocked', 'warning');
                return true;
            }
        }, 100);

        const paste = promptEventBus.onPaste('image-paste', (e: ClipboardEvent): boolean | void => {
            if (window._promptSending) return;
            if (e.target !== promptBox) return;

            const files = clipboardFiles(e.clipboardData);
            if (!files.length) return;
            e.preventDefault();
            if (files.every(file => !file.type.startsWith('image/'))) {
                insertPromptText(promptBox, files.map((file: FileWithPath) => file.path || file.name).join('\n'));
            } else {
                void insertPromptFiles(promptBox, files, async file =>
                    file.type.startsWith('image/') ? savePromptImage(file) : `"${file.path || file.name}"`);
            }
            return true;
        }, 90);

        const large = promptEventBus.onPaste('large-text', (e: ClipboardEvent): boolean | void => {
            if (window._promptSending) return;
            if (e.target !== promptBox) return;

            const text = e.clipboardData?.getData('text/plain');
            if (!text) return;

            const textBytes = new TextEncoder().encode(text).length;

            if (textBytes > this.maxTextBytes) {
                e.preventDefault();

                void (async () => {
                    try {
                        const result = await invoke<SaveTempResult>(
                            'save_content_temp',
                            {
                                data: text,
                                filename: 'clipboard-content.md',
                                contentType: 'text/markdown'
                            }
                        );

                        if (result.success && result.path) {
                            const sizeKB = (textBytes / 1024).toFixed(1);
                            const pathText = `\n---\nFILE:"${result.path}" (${sizeKB}KB)\n---\n`;

                            if (insertPromptText(promptBox, pathText)) {
                                showToast(`Large text saved to temp file (${sizeKB}KB)`, 'success');
                            }
                        } else {
                            console.error('[PromptImageHandler] save_content_temp failed:', result.error);
                            showToast('Failed to save large text', 'error');
                        }
                    } catch (err) {
                        console.error('[PromptImageHandler] Error saving large text:', err);
                        showToast('Failed to save large text', 'error');
                    }
                })();
                return true;
            }
        }, 80);

        const drag = promptEventBus.onDragOver('image-drag', (e: DragEvent) => {
            e.preventDefault();
            if (e.dataTransfer) {
                e.dataTransfer.dropEffect = 'copy';
            }
        });

        const drop = promptEventBus.onDrop('file-path-drop', (e: DragEvent): boolean | void => {
            const files = e.dataTransfer?.files;
            if (!files || files.length === 0) return;
            e.preventDefault();
            const paths = Array.from(files, (file: FileWithPath) => `"${file.path || file.name}"`);
            insertPromptText(promptBox, `\n---\n${paths.join('\n')}\n---\n`);
            return true;
        }, 50);
        this.subscriptions = [preference, paste, large, drag, drop];
    }

    getImages(): string[] { return []; }
    clearImages(): void {}
    removeImage(): void {}
    updatePreview(): void {}

    enableAntiAutoAttachment(): void {
        this.antiAutoAttachmentEnabled = true;
    }

    disableAntiAutoAttachment(): void {
        this.antiAutoAttachmentEnabled = false;
    }
}

export const promptImageHandler = new PromptImageHandler();
window.promptImageHandler = promptImageHandler;
window.PromptImageHandler = PromptImageHandler;

export { PromptImageHandler };
export default PromptImageHandler;
