export interface SettingsContext {
    get container(): HTMLElement | null;
    buildFontFamily(fallbackFont: string): string;
    updateTextLightness(adjust: number): void;
    updateDynamicStyles(): void;
    update(): void;
}

export function applyStoredFontSettings(ctx: SettingsContext): void {
    if (!ctx.container) return;

    const fontSize = localStorage.getItem('mdViewerFontSize');
    if (fontSize) ctx.container.style.setProperty('--vmd-user-font-size', fontSize + 'px');
    else ctx.container.style.removeProperty('--vmd-user-font-size');

    const fontWeight = localStorage.getItem('mdViewerFontWeight');
    if (fontWeight) ctx.container.style.setProperty('--vmd-user-font-weight', fontWeight);
    else ctx.container.style.removeProperty('--vmd-user-font-weight');

    const lineHeight = localStorage.getItem('mdViewerLineHeight');
    if (lineHeight) ctx.container.style.setProperty('--vmd-user-line-height', lineHeight);
    else ctx.container.style.removeProperty('--vmd-user-line-height');

    const opacity = localStorage.getItem('mdViewerOpacity') || '75';
    const lightnessAdjust = Math.round((parseInt(opacity) - 100) * 0.5);

    document.documentElement.style.setProperty('--md-lightness-adjust', String(lightnessAdjust));

    ctx.updateTextLightness(lightnessAdjust);

    const fallbackFont = localStorage.getItem('mdViewerFontFamily') || '';
    const fontFamily = ctx.buildFontFamily(fallbackFont);
    if (fallbackFont) ctx.container.style.setProperty('--vmd-user-font-family', fontFamily);
    else ctx.container.style.removeProperty('--vmd-user-font-family');

    const headingFont = localStorage.getItem('mdViewerHeadingFontFamily');
    if (headingFont) {
        const headingFontFamily = ctx.buildFontFamily(headingFont);
        const headings = ctx.container.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6');
        headings.forEach(h => h.style.setProperty('--vmd-user-heading-font-family', headingFontFamily));
    }

    const parentContainer = document.getElementById('variable-md');
    if (parentContainer) {
        if (fallbackFont) parentContainer.style.setProperty('--vmd-user-font-family', fontFamily);
        else parentContainer.style.removeProperty('--vmd-user-font-family');
        if (lineHeight) parentContainer.style.setProperty('--vmd-user-line-height', lineHeight);
        else parentContainer.style.removeProperty('--vmd-user-line-height');
    }

    ctx.updateDynamicStyles();

    ctx.update();
}
