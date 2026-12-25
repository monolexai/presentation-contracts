export const HEADING_COLOR_PREF_KEY = 'vmd-dynamic-headings-enabled';
export const HEADING_TREE_PREF_KEY = 'vmd-heading-tree-enabled';
export const HEADING_MODE_EVENT = 'vmd-heading-mode-changed';

const OVERLAY_CLASS = 'vmd-tree-overlay';
const SEG_CLASS = 'vmd-tree-seg';
const MAX_LEVEL = 6;
const EDGE_TAIL_PX = 4;

export function applyStoredHeadingModes(): void {
    const host = document.getElementById('variable-md');
    if (!host) return;
    host.classList.toggle(
        'vmd-plain-headings',
        localStorage.getItem(HEADING_COLOR_PREF_KEY) === 'false'
    );
    host.classList.toggle(
        'vmd-heading-tree',
        localStorage.getItem(HEADING_TREE_PREF_KEY) === 'true'
    );
}

export function removeTreeOverlay(content: HTMLElement | null): void {
    if (!content) return;
    const old = content.querySelector(`:scope > .${OVERLAY_CLASS}`);
    if (old) old.remove();
}

interface TreeSegment {
    level: number;
    top: number;
    bottom: number;
    drawTop: number;
    drawBottom: number;
}

export function refreshTreeOverlay(content: HTMLElement | null): void {
    if (!content) return;
    const host = content.closest('#variable-md');
    if (!host) return;
    if (!host.classList.contains('vmd-heading-tree')) {
        removeTreeOverlay(content);
        return;
    }
    const docEl = content.querySelector(':scope > .vmd-document');
    if (!(docEl instanceof HTMLElement)) {
        removeTreeOverlay(content);
        return;
    }

    const contentRect = content.getBoundingClientRect();
    const segments: TreeSegment[] = [];
    let level = 0;
    for (const child of Array.from(docEl.children)) {
        if (!(child instanceof HTMLElement)) continue;
        const match = child.className.match(/vmd-h(\d)/);
        if (match) level = parseInt(match[1], 10);
        if (level < 1) continue;
        const rect = child.getBoundingClientRect();
        if (rect.height === 0 && rect.width === 0) continue;
        segments.push({
            level,
            top: rect.top - contentRect.top,
            bottom: rect.bottom - contentRect.top,
            drawTop: 0,
            drawBottom: 0,
        });
    }

    removeTreeOverlay(content);
    if (segments.length === 0) return;

    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const prev = i > 0 ? segments[i - 1] : null;
        const next = i + 1 < segments.length ? segments[i + 1] : null;
        seg.drawTop = prev
            ? Math.min(seg.top, (prev.bottom + seg.top) / 2)
            : seg.top - EDGE_TAIL_PX;
        seg.drawBottom = next
            ? Math.max(seg.bottom, (seg.bottom + next.top) / 2)
            : seg.bottom + EDGE_TAIL_PX;
    }

    const overlay = document.createElement('div');
    overlay.className = OVERLAY_CLASS;
    overlay.setAttribute('aria-hidden', 'true');
    for (const seg of segments) {
        const el = document.createElement('div');
        el.className = `${SEG_CLASS} vmd-tree-lv${Math.min(seg.level, MAX_LEVEL)}`;
        el.style.top = `${seg.drawTop}px`;
        el.style.height = `${seg.drawBottom - seg.drawTop}px`;
        overlay.appendChild(el);
    }
    content.appendChild(overlay);
}
