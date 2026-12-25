export interface UiFontsContext {
    showButtonFeedback: (buttonId: string, successText: string, originalText: string) => void;
    wrapFontFamilyString: (fontFamily: string) => string;
}

export function initializeUiFontControls(ctx: UiFontsContext): void {
    const sizeSlider = document.getElementById('uiFontSizeSlider') as HTMLInputElement | null;
    const sizeValue = document.getElementById('uiFontSizeValue');
    if (sizeSlider && sizeValue) {
        const storedSize = localStorage.getItem('uiFontSize');
        const savedSize = storedSize || '13';
        sizeSlider.value = savedSize;
        sizeValue.textContent = savedSize + 'px';

        if (storedSize) {
            document.documentElement.style.setProperty('--type-base', storedSize + 'px');
        }

        sizeSlider.addEventListener('input', function () {
            const value = sizeSlider.value;
            sizeValue.textContent = value + 'px';
            localStorage.setItem('uiFontSize', value);
            document.documentElement.style.setProperty('--type-base', value + 'px');
        });
    }

    const fontInput = document.getElementById('uiFontFamily') as HTMLInputElement | null;
    if (fontInput) {
        const savedFont = localStorage.getItem('uiFontFamily');
        if (savedFont) {
            fontInput.value = savedFont;
        }

        fontInput.addEventListener('input', function () {
            applyUiFontSettings(ctx);
        });
    }

    const applyBtn = document.getElementById('applyUiFontSettings');
    if (applyBtn) {
        applyBtn.addEventListener('click', function () {
            applyUiFontSettings(ctx);
        });
    }
}

export function applyUiFontSettings(ctx: UiFontsContext): void {
    const fontInput = document.getElementById('uiFontFamily') as HTMLInputElement | null;
    const rawFontFamily = fontInput?.value || '';

    if (rawFontFamily) {
        const fontFamily = ctx.wrapFontFamilyString(rawFontFamily);
        localStorage.setItem('uiFontFamily', fontFamily);
        document.documentElement.style.setProperty('--ui-font-family', fontFamily);
    } else {
        localStorage.removeItem('uiFontFamily');
        document.documentElement.style.removeProperty('--ui-font-family');
    }

    ctx.showButtonFeedback('applyUiFontSettings', 'Applied!', 'Apply UI Font');
}
