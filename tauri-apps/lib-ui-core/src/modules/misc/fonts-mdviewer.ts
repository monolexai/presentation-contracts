import { SliderConfig, NativeMdViewer, MonacoNamespace } from './fonts-types';
import { eachEditor } from '../editor/editor-registry';
import { styleLayer } from '../core/style-layers';

export interface MdViewerFontsContext {
    controls: {
        mdViewer: {
            fontSize: SliderConfig;
            fontWeight: SliderConfig;
            lineHeight: SliderConfig;
            opacity: SliderConfig;
        };
    };
    initializeSlider: (id: string, config: SliderConfig, onChange: (value: number) => void) => void;
    buildFontFamily: (type: string, fallbackFont: string, emojiFont?: string) => string;
    showButtonFeedback: (buttonId: string, successText: string, originalText: string) => void;
}

interface MdViewerWindow {
    nativeMdViewer?: NativeMdViewer & {
        setFontSize?: (size: number) => void;
        setFontWeight?: (weight: number) => void;
        setLineHeight?: (height: number) => void;
        updateTextLightness?: (adjust: number) => void;
    };
    monaco?: MonacoNamespace;
    syntaxHighlighter?: {
        applyDynamicColors?: () => void;
    };
}

export function initializeMdViewerControls(ctx: MdViewerFontsContext): void {
    const { fontSize, fontWeight, lineHeight, opacity } = ctx.controls.mdViewer;
    const win = window as unknown as MdViewerWindow;

    const probe = document.createElement('span');
    probe.hidden = true;
    probe.className = 'vmd-reading-role-probe';
    document.body.appendChild(probe);
    const reading = getComputedStyle(probe);
    const readingSize = parseFloat(reading.fontSize) || 14;
    const readingLeading = Math.round((parseFloat(reading.lineHeight) / readingSize || 1.6) * 1000) / 1000;
    const readingWeight = parseFloat(reading.fontWeight) || 400;
    const readingStrong = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--prose-strong')) || 600;
    probe.remove();

    function initializeReadingSlider(name: string, config: SliderConfig, onChange: (value: number) => void): void {
        let initializing = true;
        ctx.initializeSlider(name, config, (value) => {
            if (initializing && localStorage.getItem(name) === null) return;
            onChange(value);
        });
        initializing = false;
    }

    initializeReadingSlider('mdViewerFontSize', { ...fontSize, default: readingSize }, (value: number) => {
        localStorage.setItem('mdViewerFontSize', String(value));

        if (win.nativeMdViewer?.setFontSize) {
            win.nativeMdViewer.setFontSize(value);
        } else {
            const mdViewer = document.getElementById('variable-md');
            const mdContent = document.getElementById('variable-md-content');
            if (mdViewer) mdViewer.style.setProperty('--vmd-user-font-size', value + 'px');
            if (mdContent) mdContent.style.setProperty('--vmd-user-font-size', value + 'px');
        }

        if (win.monaco) {
            const editors = win.monaco.editor.getEditors();
            editors.forEach((editor) => {
                editor.updateOptions({ fontSize: value });
            });
        }
        eachEditor((e) => e.updateOptions({ fontSize: value }));
    });

    initializeReadingSlider('mdViewerFontWeight', { ...fontWeight, default: readingWeight }, (value: number) => {
        localStorage.setItem('mdViewerFontWeight', String(value));

        if (win.nativeMdViewer?.setFontWeight) {
            win.nativeMdViewer.setFontWeight(value);
        } else {
            const mdViewer = document.getElementById('variable-md');
            const mdContent = document.getElementById('variable-md-content');
            if (mdViewer) mdViewer.style.setProperty('--vmd-user-font-weight', String(value));
            if (mdContent) mdContent.style.setProperty('--vmd-user-font-weight', String(value));
        }
    });

    initializeReadingSlider('mdViewerFontWeightBold', { min: 500, max: 900, step: 100, default: readingStrong }, (value: number) => {
        localStorage.setItem('mdViewerFontWeightBold', String(value));
        updateMdViewerBoldWeight(value);
    });

    const savedBoldWeight = localStorage.getItem('mdViewerFontWeightBold');
    if (savedBoldWeight !== null) updateMdViewerBoldWeight(parseInt(savedBoldWeight));

    initializeReadingSlider('mdViewerLineHeight', { ...lineHeight, default: readingLeading }, (value: number) => {
        localStorage.setItem('mdViewerLineHeight', String(value));

        if (win.nativeMdViewer?.setLineHeight) {
            win.nativeMdViewer.setLineHeight(value);
        } else {
            const mdViewer = document.getElementById('variable-md');
            const mdContent = document.getElementById('variable-md-content');
            if (mdViewer) mdViewer.style.setProperty('--vmd-user-line-height', String(value));
            if (mdContent) mdContent.style.setProperty('--vmd-user-line-height', String(value));
        }
    });

    ctx.initializeSlider('mdViewerOpacity', opacity, (value: number) => {
        localStorage.setItem('mdViewerOpacity', String(value));

        const lightnessAdjust = Math.round((value - 100) * 0.5);
        document.documentElement.style.setProperty('--md-lightness-adjust', String(lightnessAdjust));

        if (win.syntaxHighlighter?.applyDynamicColors) {
            win.syntaxHighlighter.applyDynamicColors();
        }

        if (win.nativeMdViewer?.updateTextLightness) {
            win.nativeMdViewer.updateTextLightness(lightnessAdjust);
        }
    });

    initializeHeadingScaleSlider('mdViewerH1Scale', 1.69, '--vmd-h1-scale');

    initializeNarrowBreakpointSlider('mdViewerNarrowBreakpoint', 500);

    initializeCharsPerLineSlider('mdViewerH1Chars', 20, '--vmd-h1-chars');

    initializeHeadingCharsStepSlider('mdViewerHeadingCharsStep', 4, '--vmd-heading-chars-step');

    initializeBodyModeSelect();

    initializeBodyCharsSlider('mdViewerBodyChars', 40, '--vmd-body-chars');

    initializeBodySizeSlider('mdViewerBodySize', 14, '--vmd-body-size');

    const headingFontInput = document.getElementById('mdViewerHeadingFont') as HTMLInputElement | null;
    if (headingFontInput) {
        const savedHeadingFont = localStorage.getItem('mdViewerHeadingFontFamily');
        if (savedHeadingFont) {
            headingFontInput.value = savedHeadingFont;
        }
        headingFontInput.addEventListener('input', () => {
            localStorage.setItem('mdViewerHeadingFontFamily', headingFontInput.value);
            applyMdViewerFont(ctx);
        });
    }

    const fontInput = document.getElementById('mdViewerFallbackFont') as HTMLInputElement | null;
    if (fontInput) {
        const savedFont = localStorage.getItem('mdViewerFontFamily');
        if (savedFont) {
            fontInput.value = savedFont;
        }
        fontInput.addEventListener('input', () => {
            applyMdViewerFont(ctx);
        });
    }

    const asciiFontInput = document.getElementById('mdViewerAsciiFallbackFont') as HTMLInputElement | null;
    if (asciiFontInput) {
        const savedAsciiFont = localStorage.getItem('mdViewerAsciiFontFamily');
        if (savedAsciiFont) {
            asciiFontInput.value = savedAsciiFont;
        }
        asciiFontInput.addEventListener('input', () => {
            applyMdViewerFont(ctx);
        });
    }

    const emojiSelectMdV = document.getElementById('mdViewerEmojiFontSelect') as HTMLSelectElement | null;
    if (emojiSelectMdV) {
        const savedEmojiFont = localStorage.getItem('mdViewerEmojiFont') || 'system';
        emojiSelectMdV.value = savedEmojiFont;
        emojiSelectMdV.addEventListener('change', () => {
            localStorage.setItem('mdViewerEmojiFont', emojiSelectMdV.value);
            applyMdViewerFont(ctx);
        });
    }

    const asciiEmojiSelect = document.getElementById('mdViewerAsciiEmojiFontSelect') as HTMLSelectElement | null;
    if (asciiEmojiSelect) {
        const savedAsciiEmojiFont = localStorage.getItem('mdViewerAsciiEmojiFont') || 'system';
        asciiEmojiSelect.value = savedAsciiEmojiFont;
        asciiEmojiSelect.addEventListener('change', () => {
            localStorage.setItem('mdViewerAsciiEmojiFont', asciiEmojiSelect.value);
            applyMdViewerFont(ctx);
        });
    }

    const asciiLineHeightSlider = document.getElementById('mdViewerAsciiLineHeightSlider') as HTMLInputElement | null;
    const asciiLineHeightValue = document.getElementById('mdViewerAsciiLineHeightValue');
    if (asciiLineHeightSlider && asciiLineHeightValue) {
        const savedAsciiLineHeight = localStorage.getItem('mdViewerAsciiLineHeight') || '1.2';
        asciiLineHeightSlider.value = savedAsciiLineHeight;
        asciiLineHeightValue.textContent = savedAsciiLineHeight;
        asciiLineHeightSlider.addEventListener('input', () => {
            asciiLineHeightValue.textContent = asciiLineHeightSlider.value;
            localStorage.setItem('mdViewerAsciiLineHeight', asciiLineHeightSlider.value);
            applyMdViewerFont(ctx);
        });
    }

    const ligaturesCheckboxMdV = document.getElementById('mdViewerFontLigatures') as HTMLInputElement | null;
    if (ligaturesCheckboxMdV) {
        const savedLigatures = localStorage.getItem('mdViewerFontLigatures');
        if (savedLigatures !== null) {
            ligaturesCheckboxMdV.checked = savedLigatures === 'true';
        } else {
            ligaturesCheckboxMdV.checked = true;
        }

        applyMdViewerLigatures(ligaturesCheckboxMdV.checked);

        ligaturesCheckboxMdV.addEventListener('change', (e: Event) => {
            const target = e.target as HTMLInputElement;
            localStorage.setItem('mdViewerFontLigatures', String(target.checked));
            applyMdViewerLigatures(target.checked);
        });
    }

    const applyBtn = document.getElementById('applyMdViewerFontSettings');
    if (applyBtn) {
        applyBtn.addEventListener('click', () => applyMdViewerFont(ctx));
    }
}

function initializeHeadingScaleSlider(name: string, defaultValue: number, cssVar: string): void {
    const slider = document.getElementById(name + 'Slider') as HTMLInputElement | null;
    const valueDisplay = document.getElementById(name + 'Value');

    if (!slider || !valueDisplay) return;

    const explicitValue = localStorage.getItem(name);
    const savedValue = explicitValue || String(defaultValue);
    slider.value = savedValue;
    valueDisplay.textContent = savedValue + 'x';

    const editorContainer = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
    const viewerContainer = document.getElementById('variable-md') as HTMLElement | null;
    if (explicitValue !== null) {
        if (editorContainer) editorContainer.style.setProperty(cssVar, savedValue);
        if (viewerContainer) viewerContainer.style.setProperty(cssVar, savedValue);
        updateMdViewerHeadingScale(parseFloat(savedValue));
    }

    slider.addEventListener('input', (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = target.value;
        valueDisplay.textContent = value + 'x';
        localStorage.setItem(name, value);

        const editor = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
        const viewer = document.getElementById('variable-md') as HTMLElement | null;
        if (editor) editor.style.setProperty(cssVar, value);
        if (viewer) viewer.style.setProperty(cssVar, value);

        updateMdViewerHeadingScale(parseFloat(value));
    });
}

function updateMdViewerHeadingScale(h1Scale: number): void {
    let styleEl = document.getElementById('mdViewerHeadingScaleStyles') as HTMLStyleElement | null;
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'mdViewerHeadingScaleStyles';
        document.head.appendChild(styleEl);
    }

    const h6 = 1;
    const h5 = 1 + (h1Scale - 1) * 0.2;
    const h4 = 1 + (h1Scale - 1) * 0.4;
    const h3 = 1 + (h1Scale - 1) * 0.6;
    const h2 = 1 + (h1Scale - 1) * 0.8;
    const h1 = h1Scale;

    styleEl.textContent = styleLayer("surface", `
        .variable-md-editor-container {
            --vmd-font-h1: ${h1}em;
            --vmd-font-h2: ${h2}em;
            --vmd-font-h3: ${h3}em;
            --vmd-font-h4: ${h4}em;
            --vmd-font-h5: ${h5}em;
            --vmd-font-h6: ${h6}em;
        }
        .vmd-h1 { font-size: ${h1}em !important; }
        .vmd-h2 { font-size: ${h2}em !important; }
        .vmd-h3 { font-size: ${h3}em !important; }
        .vmd-h4 { font-size: ${h4}em !important; }
        .vmd-h5 { font-size: ${h5}em !important; }
        .vmd-h6 { font-size: ${h6}em !important; }
    `);
}

function initializeHeadingCharsStepSlider(name: string, defaultValue: number, cssVar: string): void {
    const slider = document.getElementById(name + 'Slider') as HTMLInputElement | null;
    const valueDisplay = document.getElementById(name + 'Value');

    if (!slider || !valueDisplay) return;

    const savedValue = localStorage.getItem(name) || String(defaultValue);
    slider.value = savedValue;
    valueDisplay.textContent = '+' + savedValue;

    const editorContainer = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
    const viewerContainer = document.getElementById('variable-md') as HTMLElement | null;
    const viewerContent = document.getElementById('variable-md-content') as HTMLElement | null;
    if (editorContainer) editorContainer.style.setProperty(cssVar, savedValue);
    if (viewerContainer) viewerContainer.style.setProperty(cssVar, savedValue);
    if (viewerContent) viewerContent.style.setProperty(cssVar, savedValue);

    slider.addEventListener('input', (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = target.value;
        valueDisplay.textContent = '+' + value;
        localStorage.setItem(name, value);

        const editor = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
        const viewer = document.getElementById('variable-md') as HTMLElement | null;
        const content = document.getElementById('variable-md-content') as HTMLElement | null;
        if (editor) editor.style.setProperty(cssVar, value);
        if (viewer) viewer.style.setProperty(cssVar, value);
        if (content) content.style.setProperty(cssVar, value);
    });
}

function initializeCharsPerLineSlider(name: string, defaultValue: number, cssVar: string): void {
    const slider = document.getElementById(name + 'Slider') as HTMLInputElement | null;
    const valueDisplay = document.getElementById(name + 'Value');

    if (!slider || !valueDisplay) return;

    const savedValue = localStorage.getItem(name) || String(defaultValue);
    slider.value = savedValue;
    valueDisplay.textContent = savedValue;

    const editorContainer = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
    const viewerContainer = document.getElementById('variable-md') as HTMLElement | null;
    const viewerContent = document.getElementById('variable-md-content') as HTMLElement | null;
    if (editorContainer) editorContainer.style.setProperty(cssVar, savedValue);
    if (viewerContainer) viewerContainer.style.setProperty(cssVar, savedValue);
    if (viewerContent) viewerContent.style.setProperty(cssVar, savedValue);

    slider.addEventListener('input', (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = target.value;
        valueDisplay.textContent = value;
        localStorage.setItem(name, value);

        const editor = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
        const viewer = document.getElementById('variable-md') as HTMLElement | null;
        const content = document.getElementById('variable-md-content') as HTMLElement | null;
        if (editor) editor.style.setProperty(cssVar, value);
        if (viewer) viewer.style.setProperty(cssVar, value);
        if (content) content.style.setProperty(cssVar, value);
    });
}

function initializeBodyCharsSlider(name: string, defaultValue: number, cssVar: string): void {
    const slider = document.getElementById(name + 'Slider') as HTMLInputElement | null;
    const valueDisplay = document.getElementById(name + 'Value');

    if (!slider || !valueDisplay) return;

    const savedValue = localStorage.getItem(name) || String(defaultValue);
    slider.value = savedValue;
    valueDisplay.textContent = savedValue;

    const editorContainer = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
    const viewerContainer = document.getElementById('variable-md') as HTMLElement | null;
    const viewerContent = document.getElementById('variable-md-content') as HTMLElement | null;
    if (editorContainer) editorContainer.style.setProperty(cssVar, savedValue);
    if (viewerContainer) viewerContainer.style.setProperty(cssVar, savedValue);
    if (viewerContent) viewerContent.style.setProperty(cssVar, savedValue);

    const breakpoint = parseInt(localStorage.getItem('mdViewerNarrowBreakpoint') || '500', 10);
    updateNarrowModeCSS(breakpoint);

    slider.addEventListener('input', (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = target.value;
        valueDisplay.textContent = value;
        localStorage.setItem(name, value);

        const editor = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
        const viewer = document.getElementById('variable-md') as HTMLElement | null;
        const content = document.getElementById('variable-md-content') as HTMLElement | null;
        if (editor) editor.style.setProperty(cssVar, value);
        if (viewer) viewer.style.setProperty(cssVar, value);
        if (content) content.style.setProperty(cssVar, value);

        const bp = parseInt(localStorage.getItem('mdViewerNarrowBreakpoint') || '500', 10);
        updateNarrowModeCSS(bp);
    });
}

function initializeBodyModeSelect(): void {
    const select = document.getElementById('mdViewerBodyModeSelect') as HTMLSelectElement | null;
    const charsRow = document.getElementById('mdViewerBodyCharsRow') as HTMLElement | null;
    const sizeRow = document.getElementById('mdViewerBodySizeRow') as HTMLElement | null;

    if (!select || !charsRow || !sizeRow) return;

    const savedMode = localStorage.getItem('mdViewerBodyMode') || 'chars';
    select.value = savedMode;

    updateBodyModeUI(savedMode, charsRow, sizeRow);

    const bp = parseInt(localStorage.getItem('mdViewerNarrowBreakpoint') || '500', 10);
    updateNarrowModeCSS(bp);

    select.addEventListener('change', () => {
        const mode = select.value;
        localStorage.setItem('mdViewerBodyMode', mode);
        updateBodyModeUI(mode, charsRow, sizeRow);

        const breakpoint = parseInt(localStorage.getItem('mdViewerNarrowBreakpoint') || '500', 10);
        updateNarrowModeCSS(breakpoint);
    });
}

function updateBodyModeUI(mode: string, charsRow: HTMLElement, sizeRow: HTMLElement): void {
    if (mode === 'chars') {
        charsRow.style.display = 'flex';
        sizeRow.style.display = 'none';
    } else {
        charsRow.style.display = 'none';
        sizeRow.style.display = 'flex';
    }
}

function initializeBodySizeSlider(name: string, defaultValue: number, cssVar: string): void {
    const slider = document.getElementById(name + 'Slider') as HTMLInputElement | null;
    const valueDisplay = document.getElementById(name + 'Value');

    if (!slider || !valueDisplay) return;

    const savedValue = localStorage.getItem(name) || String(defaultValue);
    slider.value = savedValue;
    valueDisplay.textContent = savedValue + 'px';

    const editorContainer = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
    const viewerContainer = document.getElementById('variable-md') as HTMLElement | null;
    const viewerContent = document.getElementById('variable-md-content') as HTMLElement | null;
    if (editorContainer) editorContainer.style.setProperty(cssVar, savedValue + 'px');
    if (viewerContainer) viewerContainer.style.setProperty(cssVar, savedValue + 'px');
    if (viewerContent) viewerContent.style.setProperty(cssVar, savedValue + 'px');

    slider.addEventListener('input', (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = target.value;
        valueDisplay.textContent = value + 'px';
        localStorage.setItem(name, value);

        const editor = document.querySelector('.variable-md-editor-container') as HTMLElement | null;
        const viewer = document.getElementById('variable-md') as HTMLElement | null;
        const content = document.getElementById('variable-md-content') as HTMLElement | null;
        if (editor) editor.style.setProperty(cssVar, value + 'px');
        if (viewer) viewer.style.setProperty(cssVar, value + 'px');
        if (content) content.style.setProperty(cssVar, value + 'px');

        const bp = parseInt(localStorage.getItem('mdViewerNarrowBreakpoint') || '500', 10);
        updateNarrowModeCSS(bp);
    });
}

function initializeNarrowBreakpointSlider(name: string, defaultValue: number): void {
    const slider = document.getElementById(name + 'Slider') as HTMLInputElement | null;
    const valueDisplay = document.getElementById(name + 'Value');

    if (!slider || !valueDisplay) return;

    const savedValue = localStorage.getItem(name) || String(defaultValue);
    slider.value = savedValue;
    valueDisplay.textContent = savedValue + 'px';

    updateNarrowModeCSS(parseInt(savedValue, 10));

    slider.addEventListener('input', (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = parseInt(target.value, 10);
        valueDisplay.textContent = value + 'px';
        localStorage.setItem(name, String(value));

        updateNarrowModeCSS(value);
    });
}

export function updateNarrowModeCSS(breakpoint: number): void {
    const styleId = 'vmd-narrow-mode-style';
    const hasNarrowChoice = [
        'mdViewerNarrowBreakpoint', 'mdViewerH1Chars', 'mdViewerHeadingCharsStep',
        'mdViewerBodyMode', 'mdViewerBodyChars', 'mdViewerBodySize',
    ].some((name) => localStorage.getItem(name) !== null);
    if (!hasNarrowChoice) {
        document.getElementById(styleId)?.remove();
        return;
    }
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;

    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
    }

    const bodyMode = localStorage.getItem('mdViewerBodyMode') || 'chars';
    const bodyStyleChars = 'calc(100cqw / var(--vmd-body-chars))';
    const bodyStyleFixed = 'var(--vmd-body-size)';
    const bodyStyle = bodyMode === 'chars' ? bodyStyleChars : bodyStyleFixed;

    styleEl.textContent = styleLayer("surface", `
@container vmd-editor (max-width: ${breakpoint}px) {
  .variable-md-editor-container .tiptap h1 {
    font-size: calc(100cqw / var(--vmd-h1-chars));
  }
  .variable-md-editor-container .tiptap h2 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step)));
  }
  .variable-md-editor-container .tiptap h3 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step) * 2));
  }
  .variable-md-editor-container .tiptap h4 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step) * 3));
  }
  .variable-md-editor-container .tiptap h5 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step) * 4));
  }
  .variable-md-editor-container .tiptap h6 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step) * 5));
  }
  .variable-md-editor-container {
    --vmd-body-font-size: ${bodyStyle};
  }
}

@container vmd-viewer (max-width: ${breakpoint}px) {
  .vmd-content,
  .md-tab-content {
    font-size: ${bodyStyle} !important;
  }
  .vmd-h1 {
    font-size: calc(100cqw / var(--vmd-h1-chars)) !important;
    margin: var(--vmd-h1-margin-top) 0 0.3em !important;
  }
  .vmd-h2 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step))) !important;
    margin: var(--vmd-h2-margin-top) 0 0.3em !important;
  }
  .vmd-h3 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step) * 2)) !important;
    margin: var(--vmd-h3-margin-top) 0 0.3em !important;
  }
  .vmd-h4 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step) * 3)) !important;
    margin: var(--vmd-h4-margin-top) 0 0.3em !important;
  }
  .vmd-h5 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step) * 4)) !important;
    margin: var(--vmd-h5-margin-top) 0 0.3em !important;
  }
  .vmd-h6 {
    font-size: calc(100cqw / (var(--vmd-h1-chars) + var(--vmd-heading-chars-step) * 5)) !important;
    margin: var(--vmd-h6-margin-top) 0 0.3em !important;
  }
  .vmd-document > :first-child {
    margin-top: 0 !important;
  }
  .vmd-p,
  .vmd-table {
    font-size: ${bodyStyle} !important;
  }
  .vmd-p + .vmd-p {
    margin-top: 0.5em !important;
  }
  .vmd-h1 + .vmd-p,
  .vmd-h2 + .vmd-p,
  .vmd-h3 + .vmd-p,
  .vmd-h4 + .vmd-p,
  .vmd-h5 + .vmd-p,
  .vmd-h6 + .vmd-p {
    margin-top: 0.2em !important;
  }
}`);
}

export function applyMdViewerLigatures(enabled: boolean): void {
    const ligatureCSS = enabled ?
        'common-ligatures contextual' :
        'none';
    const featureSettings = enabled ?
        '"liga" 1, "calt" 1' :
        '"liga" 0, "calt" 0';

    const mdContent = document.getElementById('variable-md-content');
    if (mdContent) {
        mdContent.style.fontVariantLigatures = ligatureCSS;
        mdContent.style.fontFeatureSettings = featureSettings;

        const codeElements = mdContent.querySelectorAll<HTMLElement>('code, pre, .vmd-code-content, .vmd-code-content pre code');
        codeElements.forEach((el: HTMLElement) => {
            el.style.fontVariantLigatures = ligatureCSS;
            el.style.fontFeatureSettings = featureSettings;
        });
    }

    const vmdBoxes = document.querySelectorAll<HTMLElement>('.vmd-box');
    vmdBoxes.forEach((box: HTMLElement) => {
        box.style.fontVariantLigatures = ligatureCSS;
        box.style.fontFeatureSettings = featureSettings;
    });
}

export function applyMdViewerFont(ctx: MdViewerFontsContext): void {
    const win = window as unknown as MdViewerWindow;
    const fallbackFont = (document.getElementById('mdViewerFallbackFont') as HTMLInputElement | null)?.value.trim() || '';
    const asciiFallbackFont = (document.getElementById('mdViewerAsciiFallbackFont') as HTMLInputElement | null)?.value || '';
    const emojiFont = (document.getElementById('mdViewerEmojiFontSelect') as HTMLSelectElement | null)?.value || 'system';
    const asciiEmojiFont = (document.getElementById('mdViewerAsciiEmojiFontSelect') as HTMLSelectElement | null)?.value || 'system';
    const lineHeight = (document.getElementById('mdViewerLineHeightSlider') as HTMLInputElement | null)?.value || '1.5';
    const asciiLineHeight = (document.getElementById('mdViewerAsciiLineHeightSlider') as HTMLInputElement | null)?.value || '1.2';
    const mdViewer = document.getElementById('variable-md');
    const mdContent = document.getElementById('variable-md-content');

    const headingFont = (document.getElementById('mdViewerHeadingFont') as HTMLInputElement | null)?.value || 'SF Pro Text, -apple-system, BlinkMacSystemFont, system-ui, sans-serif';

    if (fallbackFont) {
        localStorage.setItem('mdViewerFontFamily', fallbackFont);
    } else {
        localStorage.removeItem('mdViewerFontFamily');
    }
    localStorage.setItem('mdViewerAsciiFontFamily', asciiFallbackFont);
    localStorage.setItem('mdViewerEmojiFont', emojiFont);
    localStorage.setItem('mdViewerAsciiEmojiFont', asciiEmojiFont);
    localStorage.setItem('mdViewerLineHeight', lineHeight);
    localStorage.setItem('mdViewerAsciiLineHeight', asciiLineHeight);
    localStorage.setItem('mdViewerHeadingFontFamily', headingFont);

    if (win.nativeMdViewer && typeof win.nativeMdViewer.applyStoredFontSettings === 'function') {
        win.nativeMdViewer.applyStoredFontSettings();
    } else {
        const fontFamily = ctx.buildFontFamily('mdViewer', fallbackFont, emojiFont);
        const headingFontFamily = ctx.buildFontFamily('mdViewer', headingFont, emojiFont);

        if (mdViewer) {
            mdViewer.style.setProperty('--vmd-user-font-family', fontFamily);
        }
        if (mdContent) {
            mdContent.style.setProperty('--vmd-user-font-family', fontFamily);
            const headings = mdContent.querySelectorAll('h1, h2, h3, h4, h5, h6') as NodeListOf<HTMLElement>;
            headings.forEach(h => h.style.setProperty('--vmd-user-heading-font-family', headingFontFamily));
        }
    }

    ctx.showButtonFeedback('applyMdViewerFontSettings', 'Applied!', 'Apply MD Font');
}

export function updateMdViewerBoldWeight(weight: number): void {
    document.documentElement.style.setProperty('--vmd-user-strong-weight', String(weight));
}
