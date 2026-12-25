import { SliderConfig } from './fonts-types';
import { styleLayer } from '../core/style-layers';

export interface TocFontsContext {
    initializeSlider: (id: string, config: SliderConfig, onChange: (value: number) => void) => void;
    showButtonFeedback: (buttonId: string, successText: string, originalText: string) => void;
    wrapFontFamilyString: (fontFamily: string) => string;
}

interface TocSettings {
    fontSize: string;
    height: string;
    opacity: number;
    fontWeight: string;
    fontFamily: string;
    [key: string]: string | number;
}

export function initializeTocControls(ctx: TocFontsContext): void {
    ctx.initializeSlider('tocFontSize', { min: 10, max: 18, default: 11, unit: 'px' }, (value: number) => {
        updateTocStyles(ctx, 'fontSize', value + 'px');
    });

    ctx.initializeSlider('tocHeight', { min: 16, max: 24, default: 20, unit: 'px' }, (value: number) => {
        updateTocStyles(ctx, 'height', value + 'px');
    });

    ctx.initializeSlider('tocOpacity', { min: 30, max: 100, default: 100, unit: '%' }, (value: number) => {
        updateTocStyles(ctx, 'opacity', value / 100);
    });

    ctx.initializeSlider('tocWeight', { min: 100, max: 700, step: 100, default: 400 }, (value: number) => {
        updateTocStyles(ctx, 'fontWeight', String(value));
    });

    const fontInput = document.getElementById('tocFont') as HTMLInputElement | null;
    if (fontInput) {
        const savedFont = localStorage.getItem('tocFontFamily');
        if (savedFont) {
            fontInput.value = savedFont;
        }
    }

    const applyBtn = document.getElementById('applyTocSettings');
    if (applyBtn) {
        applyBtn.addEventListener('click', () => applyTocSettings(ctx));
    }

    const tocSettings = getTocSettings(ctx);
    applyTocDynamicStyles(ctx, tocSettings);
}

export function updateTocStyles(ctx: TocFontsContext, property: string, value: string | number): void {
    const tocSettings = getTocSettings(ctx);
    tocSettings[property] = value;
    applyTocDynamicStyles(ctx, tocSettings);
}

export function getTocSettings(ctx: TocFontsContext): TocSettings {
    const savedFontFamily = localStorage.getItem('tocFontFamily');
    const tocOpacity = localStorage.getItem('tocOpacity');
    const styles: TocSettings = {
        fontSize: localStorage.getItem('tocFontSize') ? localStorage.getItem('tocFontSize') + 'px' : '11px',
        height: localStorage.getItem('tocHeight') ? localStorage.getItem('tocHeight') + 'px' : '20px',
        opacity: tocOpacity ? parseInt(tocOpacity) / 100 : 1,
        fontWeight: localStorage.getItem('tocWeight') || '400',
        fontFamily: savedFontFamily ? ctx.wrapFontFamilyString(savedFontFamily) : ''
    };
    return styles;
}

export function applyTocDynamicStyles(ctx: TocFontsContext, currentStyles: TocSettings): void {
    let styleEl = document.getElementById('tocDynamicStyles');
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'tocDynamicStyles';
        document.head.appendChild(styleEl);
    }

    const opacity = currentStyles.opacity !== undefined ? currentStyles.opacity : 1;
    const fontWeight = currentStyles.fontWeight || '400';
    const rawFontFamily = String(currentStyles.fontFamily || '');
    const fontFamily = rawFontFamily ? ctx.wrapFontFamilyString(rawFontFamily) : 'var(--font-family-ui)';

    styleEl.textContent = styleLayer("surface", `
        #md-toc-container .toc-item {
            font-size: ${currentStyles.fontSize || '11px'} !important;
            height: ${currentStyles.height || '20px'} !important;
            line-height: ${currentStyles.height || '20px'} !important;
            font-weight: ${fontWeight} !important;
            font-family: ${fontFamily} !important;
        }

        #md-toc-container .toc-item > span:last-child {
            opacity: ${opacity} !important;
        }

        #md-toc-container .toc-item.toc-sticky {
            position: sticky !important;
            background: var(--color-bg-secondary) !important;
            z-index: 10;
            align-items: center !important;
        }

        #md-toc-container .toc-item.toc-sticky.depth-1 {
            z-index: 15;
        }
        #md-toc-container .toc-item.toc-sticky.depth-2 {
            z-index: 14;
        }
        #md-toc-container .toc-item.toc-sticky.depth-3 {
            z-index: 13;
        }
        #md-toc-container .toc-item.toc-sticky.depth-4 {
            z-index: 12;
        }
        #md-toc-container .toc-item.toc-sticky.depth-5 {
            z-index: 11;
        }
        #md-toc-container .toc-item.toc-sticky.depth-6 {
            z-index: 10;
        }
    `);
}

export function applyTocSettings(ctx: TocFontsContext): void {
    const fontInput = document.getElementById('tocFont') as HTMLInputElement | null;
    const rawFontFamily = fontInput?.value.trim() || '';
    const fontFamily = rawFontFamily ? ctx.wrapFontFamilyString(rawFontFamily) : '';

    if (fontFamily) {
        localStorage.setItem('tocFontFamily', fontFamily);
    } else {
        localStorage.removeItem('tocFontFamily');
    }
    updateTocStyles(ctx, 'fontFamily', fontFamily);

    ctx.showButtonFeedback('applyTocSettings', 'Applied!', 'Apply TOC Settings');
}
