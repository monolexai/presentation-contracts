import { openViewer, type DialogHandle } from '../core/house-dialog';

export interface BoxContext {
    container: HTMLElement | null;
    buildFontFamily: (fontName: string, forAscii?: boolean) => string;
}

const boxExpansionBoundContainers = new WeakSet<HTMLElement>();

let activeViewer: DialogHandle | null = null;

function closeActiveViewer(): void {
    const viewer = activeViewer;
    activeViewer = null;
    viewer?.close();
}

export function setupBoxExpansion(ctx: BoxContext): void {
    if (!ctx.container) return;

    if (boxExpansionBoundContainers.has(ctx.container)) {
        return;
    }
    boxExpansionBoundContainers.add(ctx.container);

    ctx.container.addEventListener('click', (e: MouseEvent) => {
        const target = e.target as Element | null;
        if (!target) return;
        if (target.closest('.variable-md-editor-container')) return;

        const wrapper = target.closest('.vmd-box-wrapper') as HTMLElement | null;
        if (!wrapper) return;

        const isCodeBlock = wrapper.classList.contains('vmd-code-wrapper');
        const contentEl = isCodeBlock
            ? wrapper.querySelector('.vmd-code-block') as HTMLElement | null
            : wrapper.querySelector('.vmd-box') as HTMLElement | null;
        if (!contentEl) return;

        const transform = contentEl.style.transform;
        const scaleMatch = transform.match(/scale\(([^)]+)\)/);
        if (scaleMatch) {
            const scale = parseFloat(scaleMatch[1]);
            if (scale >= 0.99) return;
        } else {
            return;
        }

        closeActiveViewer();

        const popup = document.createElement('pre');
        popup.className = 'md-enlarged';

        if (isCodeBlock) {
            const codeEl = contentEl.querySelector('pre code') || contentEl.querySelector('code') || contentEl;
            const html = codeEl.innerHTML || '';
            const cleanHtml = html.replace(/^```[^\n]*\n/, '').replace(/\n```\s*$/, '');
            popup.innerHTML = cleanHtml;
        } else {
            const text = contentEl.textContent || '';
            const cleanText = text.replace(/^```[^\n]*\n/, '').replace(/\n```\s*$/, '');
            popup.textContent = cleanText;
        }

        const asciiFont = localStorage.getItem('mdViewerAsciiFontFamily') || '';
        const fontFamily = ctx.buildFontFamily(asciiFont || 'CodexMono, CodexMono EA', true);

        const lineHeight = localStorage.getItem('mdViewerAsciiLineHeight') || '1.4';
        const fontWeight = localStorage.getItem('mdViewerFontWeight') || '300';

        popup.style.setProperty('--md-enlarged-font', fontFamily);
        popup.style.setProperty('--md-enlarged-line-height', lineHeight);
        popup.style.setProperty('--md-enlarged-weight', fontWeight);

        activeViewer = openViewer({
            title: isCodeBlock ? 'Code block' : 'Box',
            content: popup,
            onDismiss: () => closeActiveViewer(),
        });
    });
}

function findScaleTarget(wrapper: HTMLElement): HTMLElement | null {
    if (wrapper.classList.contains('vmd-code-wrapper')) {
        return wrapper.querySelector('.vmd-code-block') as HTMLElement | null;
    }
    return wrapper.querySelector('.vmd-box') as HTMLElement | null;
}

export function doUpdate(ctx: BoxContext): void {
    if (!ctx.container) return;
    const contentElement = ctx.container.querySelector('.vmd-content');

    if (contentElement) {
        const wrappers = ctx.container.querySelectorAll(".vmd-box-wrapper");

        interface UpdateItem {
            block: HTMLElement;
            wrapper: HTMLElement;
            scale: number;
            height: number;
        }
        const updates: UpdateItem[] = [];

        wrappers.forEach(el => {
            const wrapper = el as HTMLElement;
            const block = findScaleTarget(wrapper);
            if (!block) return;

            if (!wrapper.dataset.originalWidth) {
                block.style.transform = 'scale(1)';
                block.style.transformOrigin = 'top left';
            }
        });

        wrappers.forEach(el => {
            const wrapper = el as HTMLElement;
            const block = findScaleTarget(wrapper);
            if (!block) return;

            const wrapperStyle = window.getComputedStyle(wrapper);
            const wrapperPaddingLeft = parseFloat(wrapperStyle.paddingLeft) || 0;
            const wrapperPaddingRight = parseFloat(wrapperStyle.paddingRight) || 0;
            const wrapperInnerWidth = wrapper.clientWidth - wrapperPaddingLeft - wrapperPaddingRight;

            if (wrapperInnerWidth <= 0) return;

            if (!wrapper.dataset.originalWidth) {
                const prevDisplay = block.style.display;
                block.style.display = 'inline-block';
                wrapper.dataset.originalWidth = String(block.scrollWidth);
                block.style.display = prevDisplay;
            }
            const originalWidth = parseFloat(wrapper.dataset.originalWidth);

            if (originalWidth <= 0) return;

            let boxScale = wrapperInnerWidth / originalWidth;
            if (boxScale > 1) boxScale = 1;

            const scrollHeight = block.scrollHeight;
            const wrapperPaddingTop = parseFloat(wrapperStyle.paddingTop) || 0;
            const wrapperPaddingBottom = parseFloat(wrapperStyle.paddingBottom) || 0;

            updates.push({
                block,
                wrapper,
                scale: boxScale,
                height: (scrollHeight * boxScale + wrapperPaddingTop + wrapperPaddingBottom)
            });
        });

        updates.forEach(update => {
            update.block.style.transform = `scale(${update.scale})`;
            update.block.style.transformOrigin = 'top left';
            update.wrapper.style.height = update.height + 'px';
            update.wrapper.style.overflow = 'hidden';
            update.wrapper.classList.remove('vmd-scrollable');
        });
    }
}

export function initDragging(ctx: BoxContext): void {
    if (!ctx.container) return;
    ctx.container.querySelectorAll(".vmd-box-wrapper").forEach(el => {
        const wrapper = el as HTMLElement;
        let isDragging = false;
        let startX = 0;
        let scrollLeft = 0;

        const isOverflowing = () => wrapper.scrollWidth > wrapper.clientWidth;

        wrapper.addEventListener("mousedown", (e: MouseEvent) => {
            if (!isOverflowing()) return;

            isDragging = true;
            wrapper.classList.add("vmd-dragging");
            startX = e.pageX - wrapper.offsetLeft;
            scrollLeft = wrapper.scrollLeft;
        });

        wrapper.addEventListener("mouseleave", () => {
            isDragging = false;
            wrapper.classList.remove("vmd-dragging");
        });

        wrapper.addEventListener("mouseup", () => {
            isDragging = false;
            wrapper.classList.remove("vmd-dragging");
        });

        wrapper.addEventListener("mousemove", (e: MouseEvent) => {
            if (!isDragging) return;
            e.preventDefault();
            const x = e.pageX - wrapper.offsetLeft;
            const walkX = (x - startX) * 2;
            wrapper.scrollLeft = scrollLeft - walkX;
        });

        let touchStartX = 0;

        wrapper.addEventListener("touchstart", (e: TouchEvent) => {
            if (!isOverflowing()) return;

            const touch = e.touches[0];
            touchStartX = touch.pageX - wrapper.offsetLeft;
            scrollLeft = wrapper.scrollLeft;
        }, { passive: true });

        wrapper.addEventListener("touchmove", (e: TouchEvent) => {
            if (!isDragging) return;

            const touch = e.touches[0];
            const x = touch.pageX - wrapper.offsetLeft;
            const walkX = (x - touchStartX);
            wrapper.scrollLeft = scrollLeft - walkX;
        }, { passive: true });
    });
}
