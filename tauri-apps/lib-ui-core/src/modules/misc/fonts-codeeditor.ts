import { SliderConfig, BooleanConfig, MonacoEditor, MonacoNamespace } from './fonts-types';
import { eachEditor } from '../editor/editor-registry';

export interface CodeEditorFontsContext {
    controls: {
        codeEditor: {
            fontSize: SliderConfig;
            fontWeight: SliderConfig;
            lineHeight: SliderConfig;
            letterSpacing: SliderConfig;
            fontLigatures: BooleanConfig;
        };
    };
    initializeSlider: (id: string, config: SliderConfig, onChange: (value: number) => void) => void;
    showButtonFeedback: (buttonId: string, successText: string, originalText: string) => void;
}

interface CodeEditorWindow {
    monaco?: MonacoNamespace;
    jsonEditor?: MonacoEditor & { applyFontSettings?: (fontSize: number, fontWeight: string, lineHeight: number, letterSpacing: number) => void };
    mdEditor?: MonacoEditor & { applyFontSettings?: (fontSize: number, fontWeight: string, lineHeight: number, letterSpacing: number) => void };
}

export function initializeCodeEditorControls(ctx: CodeEditorFontsContext): void {
    const { fontSize, fontWeight, lineHeight, letterSpacing, fontLigatures } = ctx.controls.codeEditor;

    ctx.initializeSlider('codeEditorFontSize', fontSize, (value: number) => {
        localStorage.setItem('codeEditorFontSize', String(value));
        applyCodeEditorSettings();
    });

    ctx.initializeSlider('codeEditorFontWeight', fontWeight, (value: number) => {
        localStorage.setItem('codeEditorFontWeight', String(value));
        applyCodeEditorSettings();
    });

    ctx.initializeSlider('codeEditorLineHeight', lineHeight, (value: number) => {
        localStorage.setItem('codeEditorLineHeight', String(value));
        applyCodeEditorSettings();
    });

    ctx.initializeSlider('codeEditorLetterSpacing', letterSpacing, (value: number) => {
        localStorage.setItem('codeEditorLetterSpacing', String(value));
        applyCodeEditorSettings();
    });

    const ligaturesCheckbox = document.getElementById('codeEditorFontLigatures') as HTMLInputElement | null;
    if (ligaturesCheckbox) {
        const savedLigatures = localStorage.getItem('codeEditorFontLigatures');
        if (savedLigatures !== null) {
            ligaturesCheckbox.checked = savedLigatures === 'true';
        } else {
            ligaturesCheckbox.checked = fontLigatures.default;
        }

        ligaturesCheckbox.addEventListener('change', (e: Event) => {
            const target = e.target as HTMLInputElement;
            localStorage.setItem('codeEditorFontLigatures', String(target.checked));
            applyCodeEditorSettings();
        });
    }

    const fontInput = document.getElementById('codeEditorFont') as HTMLInputElement;
    if (fontInput) {
        const savedFont = localStorage.getItem('codeEditorFontFamily');
        if (savedFont) fontInput.value = savedFont;
    }

    const applyBtn = document.getElementById('applyCodeEditorSettings');
    if (applyBtn) {
        applyBtn.addEventListener('click', () => {
            const fontInput = document.getElementById('codeEditorFont') as HTMLInputElement;
            if (fontInput) {
                localStorage.setItem('codeEditorFontFamily', fontInput.value);
            }
            applyCodeEditorSettings();
            ctx.showButtonFeedback('applyCodeEditorSettings', 'Applied!', 'Apply');
        });
    }
}

export function applyCodeEditorSettings(): void {
    const win = window as unknown as CodeEditorWindow;
    const fontSize = parseInt(localStorage.getItem('codeEditorFontSize') || '11');
    const fontWeight = localStorage.getItem('codeEditorFontWeight') || '400';
    const lineHeight = parseFloat(localStorage.getItem('codeEditorLineHeight') || '1.3');
    const letterSpacing = parseFloat(localStorage.getItem('codeEditorLetterSpacing') || '0');
    const fontLigatures = localStorage.getItem('codeEditorFontLigatures') === 'true';
    const fontFamily = localStorage.getItem('codeEditorFontFamily') || 'CodexMono, CodexMono EA';

    if (win.monaco) {
        const editors = win.monaco.editor.getEditors();
        editors.forEach((editor: MonacoEditor) => {
            editor.updateOptions({
                fontSize: fontSize,
                fontWeight: fontWeight,
                lineHeight: lineHeight,
                letterSpacing: letterSpacing,
                fontLigatures: fontLigatures,
                fontFamily: fontFamily
            });
        });
    }

    eachEditor((editor) => editor.updateOptions({ fontSize, fontWeight, lineHeight, letterSpacing, fontLigatures, fontFamily }));

    if (win.jsonEditor?.applyFontSettings) {
        win.jsonEditor.applyFontSettings(fontSize, fontWeight, lineHeight, letterSpacing);
    }

    if (win.mdEditor?.applyFontSettings) {
        win.mdEditor.applyFontSettings(fontSize, fontWeight, lineHeight, letterSpacing);
    }
}
