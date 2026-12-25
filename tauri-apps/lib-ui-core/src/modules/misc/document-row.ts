import { VIEWER_TYPES, viewerHasOwnRow } from '../config/viewer-config';
import { openRowMenu, type MenuRow } from './document-head';
import type { DockPopupHandle } from '../prompt/dock-popup';

export interface RowTab {
    readonly id: string;
    readonly filePath: string;
    readonly viewerType?: string;
    readonly mode: 'viewer' | 'editor';
    readonly history: readonly string[];
    readonly historyIndex: number;
    readonly content?: string;
}

export interface DocumentRowSource {
    front(): RowTab | null;
    step(tabId: string, delta: -1 | 1): void;
    reload(tabId: string): void;
    trouble(tabId: string): string | null;
    editorText(tabId: string): string | null;
}

export const DOCUMENT_ROW_EVENT = 'monolex:document-row-changed';

export function isFileTab(tab: Pick<RowTab, 'filePath' | 'viewerType'> | null | undefined): boolean {
    if (!tab || !tab.filePath) return false;
    return !tab.viewerType || !(tab.viewerType in VIEWER_TYPES);
}

export function readsAFile(tab: Pick<RowTab, 'filePath' | 'viewerType'> & { mode?: 'viewer' | 'editor' } | null | undefined): boolean {
    return isFileTab(tab) && tab?.mode !== 'editor';
}

export function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function rowFacts(text: string): string {
    const lines = text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    const bytes = new TextEncoder().encode(text).length;
    return `${lines} ${lines === 1 ? 'line' : 'lines'} · ${formatSize(bytes)}`;
}

export type ReadingMeasure = 'fit' | '72' | '100';

const MEASURE_KEY = 'vmd-reading-measure';

const MEASURES: ReadonlyArray<{ value: ReadingMeasure; label: string }> = [
    { value: 'fit', label: 'Fit the column' },
    { value: '72', label: '72 characters' },
    { value: '100', label: '100 characters' },
];

export function readingMeasure(): ReadingMeasure {
    try {
        const stored = localStorage.getItem(MEASURE_KEY);
        return stored === '72' || stored === '100' ? stored : 'fit';
    } catch {
        return 'fit';
    }
}

export function applyReadingMeasure(documentRef: Document, measure: ReadingMeasure = readingMeasure()): void {
    const column = documentRef.getElementById('variable-md');
    if (column === null) return;
    if (measure === 'fit') delete column.dataset.measure;
    else column.dataset.measure = measure;
}

function chooseMeasure(documentRef: Document, measure: ReadingMeasure): void {
    try {
        localStorage.setItem(MEASURE_KEY, measure);
    } catch {   }
    applyReadingMeasure(documentRef, measure);
}

const FOLD_FACTS_PX = 360;
const FOLD_WIDTH_PX = 300;
const FOLD_RELOAD_PX = 240;

function nameOf(path: string): string {
    return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

export function initDocumentRow(documentRef: Document, source: () => DocumentRowSource | null): () => void {
    const row = documentRef.getElementById('variable-md-footer');
    const back = documentRef.getElementById('md-backBtn') as HTMLButtonElement | null;
    const forward = documentRef.getElementById('md-forwardBtn') as HTMLButtonElement | null;
    const facts = documentRef.getElementById('md-row-facts');
    const width = documentRef.getElementById('md-row-width') as HTMLButtonElement | null;
    const reload = documentRef.getElementById('md-footer-refreshBtn') as HTMLButtonElement | null;
    const more = documentRef.getElementById('md-row-more') as HTMLButtonElement | null;
    if (row === null || back === null || forward === null || facts === null || width === null || reload === null || more === null) {
        return () => undefined;
    }
    const view = documentRef.defaultView ?? window;
    applyReadingMeasure(documentRef);

    let rowWidth = 0;
    let menu: { handle: DockPopupHandle; anchor: HTMLButtonElement } | null = null;

    const closeMenu = (): void => {
        if (menu === null) return;
        const open = menu;
        menu = null;
        open.handle.close();
        open.anchor.setAttribute('aria-expanded', 'false');
    };

    const openMenuAt = (anchor: HTMLButtonElement, caption: string, rows: MenuRow[][], label: string = caption): void => {
        closeMenu();
        const handle = openRowMenu(anchor, caption, rows, {
            close: () => {
                closeMenu();
                anchor.focus();
            },
            dismissed: (reason) => {
                closeMenu();
                if (reason === 'escape') anchor.focus();
            },
        }, label);
        menu = { handle, anchor };
        anchor.setAttribute('aria-expanded', 'true');
    };

    const measureRows = (): MenuRow[] => MEASURES.map((measure) => ({
        label: measure.label,
        chosen: () => readingMeasure() === measure.value,
        run: () => chooseMeasure(documentRef, measure.value),
    }));

    const front = (): { src: DocumentRowSource; tab: RowTab } | null => {
        const src = source();
        const tab = src?.front() ?? null;
        return src !== null && tab !== null ? { src, tab } : null;
    };

    const paint = (): void => {
        const now = front();
        const tab = now?.tab ?? null;
        row.hidden = tab !== null && viewerHasOwnRow(tab.viewerType);
        back.disabled = !(tab !== null && tab.historyIndex > 0);
        forward.disabled = !(tab !== null && tab.historyIndex < tab.history.length - 1);

        const file = tab !== null && isFileTab(tab);
        if (now !== null && file) {
            const trouble = now.src.trouble(now.tab.id);
            if (trouble !== null) {
                facts.textContent = `! ${trouble}`;
                facts.dataset.tone = 'error';
            } else {
                facts.textContent = rowFacts(now.src.editorText(now.tab.id) ?? now.tab.content ?? '');
                delete facts.dataset.tone;
            }
            const name = nameOf(now.tab.filePath);
            reload.setAttribute('aria-label', `Reload ${name} from disk`);
            reload.title = `Reload ${name} from disk`;
        } else {
            facts.textContent = '';
            delete facts.dataset.tone;
        }
        facts.hidden = !file;
        width.hidden = !file;
        reload.hidden = !file;

        const folded = {
            facts: file && rowWidth > 0 && rowWidth < FOLD_FACTS_PX,
            width: file && rowWidth > 0 && rowWidth < FOLD_WIDTH_PX,
            reload: file && rowWidth > 0 && rowWidth < FOLD_RELOAD_PX,
        };
        facts.classList.toggle('document-row__folded', folded.facts);
        width.classList.toggle('document-row__folded', folded.width);
        reload.classList.toggle('document-row__folded', folded.reload);
        more.hidden = !(folded.facts || folded.width || folded.reload);
    };

    back.addEventListener('click', () => {
        const now = front();
        if (now !== null) now.src.step(now.tab.id, -1);
    });
    forward.addEventListener('click', () => {
        const now = front();
        if (now !== null) now.src.step(now.tab.id, 1);
    });
    reload.addEventListener('click', () => {
        const now = front();
        if (now !== null && isFileTab(now.tab)) now.src.reload(now.tab.id);
    });
    width.addEventListener('click', () => {
        if (menu?.anchor === width) {
            closeMenu();
            return;
        }
        openMenuAt(width, 'Reading width', [measureRows()]);
    });
    more.addEventListener('click', () => {
        if (menu?.anchor === more) {
            closeMenu();
            return;
        }
        const now = front();
        if (now === null) return;
        const rows: MenuRow[][] = [];
        if (width.classList.contains('document-row__folded')) rows.push(measureRows());
        if (reload.classList.contains('document-row__folded')) {
            rows.push([{ label: reload.getAttribute('aria-label') ?? 'Reload', run: () => now.src.reload(now.tab.id) }]);
        }
        const caption = facts.classList.contains('document-row__folded') && facts.textContent ? facts.textContent : 'Document';
        if (rows.length === 0) rows.push([{ label: 'Reading width…', run: () => width.click() }]);
        openMenuAt(more, caption, rows, more.getAttribute('aria-label') ?? caption);
    });

    const events = ['md-tab-activated', 'md-tab-mode-changed', 'md-tab-closed', 'md-content-rendered', 'md-tab-history-navigate', DOCUMENT_ROW_EVENT];
    for (const name of events) view.addEventListener(name, paint);
    let typing: ReturnType<typeof setTimeout> | null = null;
    const onInput = (): void => {
        if (typing !== null) return;
        typing = setTimeout(() => {
            typing = null;
            paint();
        }, 250);
    };
    const content = documentRef.getElementById('variable-md-content');
    content?.addEventListener('input', onInput);

    const Observer = view.ResizeObserver;
    const observer = Observer === undefined ? null : new Observer((entries) => {
        const entry = entries[entries.length - 1];
        const next = entry === undefined ? 0 : Math.round(entry.contentRect.width);
        if (next === rowWidth) return;
        rowWidth = next;
        paint();
    });
    observer?.observe(row);
    paint();

    return () => {
        for (const name of events) view.removeEventListener(name, paint);
        content?.removeEventListener('input', onInput);
        if (typing !== null) clearTimeout(typing);
        observer?.disconnect();
        closeMenu();
    };
}
