import { styleLayer } from "../core/style-layers";

export interface StyleContext {
    buildFontFamily: (fontName: string, forAscii?: boolean) => string;
}

export function updateDynamicStyles(ctx: StyleContext): void {
    const styleId = 'native-md-viewer-dynamic-styles';
    let styleTag = document.getElementById(styleId);
    if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = styleId;
        document.head.appendChild(styleTag);
    }

    const asciiFont = localStorage.getItem('mdViewerAsciiFontFamily') || '';
    const asciiFontFamily = asciiFont ? ctx.buildFontFamily(asciiFont, true) : 'var(--prose-mono, var(--font-family-mono))';

    const fallbackFont = localStorage.getItem('mdViewerFontFamily') || '';
    const contentFontFamily = fallbackFont ? ctx.buildFontFamily(fallbackFont) : 'var(--prose-font, var(--design-font-prose, var(--font-family-default)))';

    const savedFontSize = localStorage.getItem('mdViewerFontSize');
    const fontSize = savedFontSize ? `${savedFontSize}px` : 'var(--type-read)';

    const root = document.documentElement;
    function userChannel(name: string, value: string | null): void {
        if (value && root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
        else if (!value && root.style.getPropertyValue(name) !== '') root.style.removeProperty(name);
    }
    userChannel('--vmd-user-font-size', savedFontSize ? fontSize : null);
    userChannel('--vmd-user-font-family', fallbackFont ? contentFontFamily : null);
    userChannel('--vmd-user-font-weight', localStorage.getItem('mdViewerFontWeight'));
    userChannel('--vmd-user-line-height', localStorage.getItem('mdViewerLineHeight'));
    userChannel('--vmd-user-code-font-family', asciiFont ? asciiFontFamily : null);
    userChannel('--vmd-user-code-line-height', localStorage.getItem('mdViewerAsciiLineHeight'));
    userChannel('--vmd-user-strong-weight', localStorage.getItem('mdViewerFontWeightBold'));

    styleTag.textContent = styleLayer("surface", `
        .vmd-content {
            font-family: var(--vmd-user-font-family, var(--prose-font, var(--design-font-prose, var(--font-family-default)))) !important;
            font-size: var(--vmd-user-font-size, var(--prose-size, var(--type-read))) !important;
            font-weight: var(--vmd-user-font-weight, var(--prose-weight, var(--font-weight-normal))) !important;
            line-height: var(--vmd-user-line-height, var(--prose-leading, var(--line-read))) !important;
        }

        .native-md-viewer {
            --vmd-unit: var(--vmd-user-font-size, var(--prose-size, var(--type-read)));
        }

        .vmd-box {
            font-family: var(--vmd-user-code-font-family, var(--prose-mono, var(--font-family-mono))) !important;
            font-weight: var(--vmd-user-font-weight, var(--font-weight-normal)) !important;
            line-height: var(--vmd-user-code-line-height, 1.2) !important;
        }

        .vmd code {
            font-family: var(--vmd-user-code-font-family, var(--prose-mono, var(--font-family-mono))) !important;
            font-weight: var(--vmd-user-font-weight, var(--font-weight-normal)) !important;
            font-style: normal !important;
        }

        .vmd pre code {
            font-family: var(--vmd-user-code-font-family, var(--prose-mono, var(--font-family-mono))) !important;
            font-weight: var(--vmd-user-font-weight, var(--font-weight-normal)) !important;
            font-style: normal !important;
        }

        .vmd code *,
        .vmd pre code * {
            font-style: normal !important;
        }

        .vmd-box strong,
        .vmd-box b,
        .vmd code strong,
        .vmd code b,
        .vmd pre code strong,
        .vmd pre code b {
            font-weight: var(--vmd-user-strong-weight, 700) !important;
        }

        .vmd-box .emoji-2ch {
            display: inline-block;
            width: 2ch;
            text-align: center;
            box-sizing: border-box;
            overflow: visible;
            margin: 0;
            padding: 0;
            vertical-align: baseline;
        }
    `);
}

export function injectStyles(_ctx: StyleContext): void {
    const styleId = 'native-md-viewer-styles';
    if (document.getElementById(styleId)) return;

    const defaultFontFamily = 'var(--vmd-user-code-font-family, var(--prose-mono, var(--font-family-mono)))';

    const styleTag = document.createElement('style');
    styleTag.id = styleId;
    styleTag.textContent = styleLayer("surface", getBaseStyles(defaultFontFamily));
    document.head.appendChild(styleTag);
}

function getBaseStyles(defaultFontFamily: string): string {
    return `
        .native-md-viewer {
            background: transparent;
            color: var(--color-text-primary);
            overflow-x: hidden;
            user-select: text;
            position: relative;
        }

        .native-md-viewer {
            --vmd-content-padding-top: var(--spacing-sm, 8px);
            --vmd-content-padding-x: var(--spacing-2xl, 32px);
            --vmd-content-padding-bottom: var(--spacing-2xl, 32px);
            --vmd-unit: var(--type-read);
        }

        .native-md-viewer * {
            user-select: text;
            box-sizing: border-box;
        }

        .vmd-content {
            padding: var(--vmd-content-padding-top) var(--vmd-content-padding-x) var(--vmd-content-padding-bottom);
            width: 100%;
            box-sizing: border-box;
            overflow-x: hidden;
            word-wrap: break-word;
            overflow-wrap: break-word;
        }

        .vmd-document {
            margin: 0;
            padding: 0;
            font-family: inherit;
            font-size: inherit;
            line-height: inherit;
            white-space: pre-wrap;
            word-wrap: break-word;
            overflow-wrap: break-word;
            color: var(--color-text-primary);
            background: transparent;
            max-width: 100%;
        }

        .vmd-hr {
            margin: 1em 0;
            padding: 0;
            border: none;
            height: 1px;
            background: currentColor;
            opacity: 0.2;
            width: 100%;
        }

        .vmd-h1 {
            font-size: var(--prose-h1);
            font-weight: var(--prose-strong);
            color: var(--md-h1);
            margin: calc(var(--prose-unit) * var(--prose-h1-before) * var(--prose-density)) 0 calc(var(--prose-unit) * var(--prose-h1-after));
            line-height: var(--prose-heading-leading);
            padding: 0;
            font-family: inherit;
        }

        .vmd-h2 {
            font-size: var(--prose-h2);
            font-weight: var(--prose-strong);
            color: var(--md-h2);
            margin: calc(var(--prose-unit) * var(--prose-h2-before) * var(--prose-density)) 0 calc(var(--prose-unit) * var(--prose-h2-after));
            line-height: var(--prose-heading-leading);
            padding: 0;
            font-family: inherit;
        }

        .vmd-h3 {
            font-size: var(--prose-h3);
            font-weight: var(--prose-strong);
            color: var(--md-h3);
            margin: calc(var(--prose-unit) * var(--prose-h3-before) * var(--prose-density)) 0 calc(var(--prose-unit) * var(--prose-h3-after));
            line-height: var(--prose-heading-leading);
            padding: 0;
            font-family: inherit;
        }

        .vmd-h4 {
            font-size: var(--prose-h4);
            font-weight: var(--prose-strong);
            color: var(--md-h4);
            margin: calc(var(--prose-unit) * var(--prose-h4-before) * var(--prose-density)) 0 calc(var(--prose-unit) * var(--prose-h4-after));
            line-height: var(--prose-heading-leading);
            padding: 0;
            font-family: inherit;
        }

        .vmd-h5 {
            font-size: var(--prose-h4);
            font-weight: var(--prose-strong);
            color: var(--md-h5);
            margin: calc(var(--prose-unit) * var(--prose-h4-before) * var(--prose-density)) 0 calc(var(--prose-unit) * var(--prose-h4-after));
            line-height: var(--prose-heading-leading);
            padding: 0;
            font-family: inherit;
        }

        .vmd-h6 {
            font-size: var(--prose-h4);
            font-weight: var(--prose-strong);
            color: var(--md-h6);
            margin: calc(var(--prose-unit) * var(--prose-h4-before) * var(--prose-density)) 0 calc(var(--prose-unit) * var(--prose-h4-after));
            line-height: var(--prose-heading-leading);
            padding: 0;
            font-family: inherit;
        }

        .vmd-bold {
            font-weight: var(--prose-strong);
            margin: 0;
            padding: 0;
        }

        .vmd-inline-code {
            background: var(--prose-code-bg);
            padding: 0.08em 0.32em;
            border: var(--prose-rule) solid var(--prose-line);
            margin: 0;
            border-radius: var(--prose-radius);
            font-family: ${defaultFontFamily} !important;
            font-size: calc(var(--prose-code-ratio) * var(--type-mono-ratio, 1));
        }

        .vmd-math {
            font-style: italic;
            color: #66b3ff;
        }

        .vmd-p {
            margin: 0 0 var(--prose-gap);
            padding: 0;
        }

        .vmd-p + .vmd-p {
            margin-top: 0;
        }

        .vmd-p:empty {
            min-height: 0.5em;
        }

        .vmd-pre {
            margin: 0 0 var(--prose-gap);
            padding: 0.75em 1em;
            font-family: ${defaultFontFamily} !important;
            background: var(--prose-code-bg);
            border: var(--prose-rule) solid var(--prose-line);
            border-radius: var(--prose-radius);
            font-size: calc(var(--prose-code-ratio) * var(--type-mono-ratio, 1));
            line-height: var(--prose-code-leading);
            overflow-x: auto;
            white-space: pre;
            word-break: normal;
            display: block;
        }

        .vmd-pre code {
            font-family: ${defaultFontFamily} !important;
            background: transparent;
            padding: 0;
            font-size: inherit;
            display: block;
            overflow-x: visible;
            white-space: pre;
        }

        .vmd-blockquote {
            border-inline-start: calc(var(--prose-rule) * 2) solid var(--prose-line);
            padding-inline-start: 0.9em;
            margin: 0 0 var(--prose-gap);
            color: var(--prose-muted);
            font-style: normal;
        }

        .vmd-link {
            color: var(--prose-link);
            text-decoration: underline;
            text-underline-offset: 0.15em;
            cursor: pointer;
        }

        .vmd-link:hover {
            text-decoration: underline;
            opacity: 0.8;
        }

        .vmd-list-block {
            display: block;
            margin: 0 0 var(--prose-gap);
            padding: 0;
        }

        .vmd-li {
            margin: var(--prose-list-gap) 0;
            padding: 0;
            list-style: none;
        }

        .vmd-box-wrapper {
            position: relative;
            background: var(--color-bg-secondary);
            border: 1px solid var(--color-border-primary);
            border-radius: var(--border-radius-md);
            padding: var(--spacing-lg) var(--spacing-xl);
            margin: var(--spacing-lg) 0;
            overflow: hidden;
            cursor: default;
            box-sizing: border-box;
        }

        .vmd-box-wrapper.vmd-scrollable {
            overflow-x: auto;
            cursor: grab;
        }

        .vmd-box-wrapper.vmd-dragging {
            cursor: grabbing;
        }

        .vmd-box-wrapper:hover {
            border-color: var(--color-accent);
        }

        .vmd-box-wrapper::-webkit-scrollbar {
            width: var(--scrollbar-compact-gutter, 6px);
            height: var(--scrollbar-compact-gutter, 6px);
        }

        .vmd-box-wrapper::-webkit-scrollbar-track {
            background: transparent;
        }

        .vmd-box-wrapper::-webkit-scrollbar-thumb {
            background: var(--color-scrollbar-thumb);
            border-radius: var(--scrollbar-gutter, 8px);
        }

        .vmd-box-wrapper::-webkit-scrollbar-thumb:hover {
            background: var(--color-scrollbar-thumb-hover);
        }

        .vmd-box {
            margin: 0;
            padding: 0;
            background: transparent;
            white-space: pre;
            font-family: ${defaultFontFamily} !important;
            display: inline-block;
            transform-origin: top left;
            max-width: none;
            width: auto;
            border: none;
            color: var(--color-text-primary);
        }

        .vmd-box-wrapper .vmd-box {
            white-space: pre !important;
            word-wrap: normal !important;
            overflow-wrap: normal !important;
            word-break: keep-all !important;
            overflow: visible !important;
        }

        .vmd-box-wrapper .vmd-box * {
            font-family: inherit !important;
            font-style: normal !important;
            white-space: pre !important;
            word-wrap: normal !important;
            overflow-wrap: normal !important;
            word-break: keep-all !important;
            display: inline !important;
        }

        .vmd-box-row {
            display: inline;
        }

        .vmd-box-line {
            display: block;
            cursor: pointer;
            transition: background 0.1s ease;
            white-space: pre;
        }

        .vmd-box-line:hover {
            background: var(--color-hover-subtle);
        }

        .vmd-box-toggle {
            position: absolute;
            left: -24px;
            top: 0;
            padding: 0 4px;
            color: var(--color-text-muted);
            background: transparent;
            border: none;
            font-size: 11px;
            font-family: inherit;
            cursor: pointer;
            line-height: 1.2;
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 1;
        }

        .vmd-box-toggle:hover {
            color: var(--color-text-primary);
        }

        .vmd-box-collapsible {
            position: relative;
        }

        .vmd-box-collapsible.collapsed .vmd-box-content {
            display: none;
        }

        .vmd-box-collapsible.collapsed::after {
            content: '...';
            color: var(--color-text-muted);
            display: inline;
        }

        .vmd-box *,
        .vmd-pre * {
            user-select: text !important;
        }

        .vmd-table-wrapper {
            position: relative;
            overflow: hidden;
            margin: var(--spacing-lg) 0;
            padding: var(--spacing-lg) var(--spacing-xl);
            max-width: 100%;
            background: var(--color-bg-secondary);
            border: 1px solid var(--color-border-primary);
            border-radius: var(--border-radius-md);
            box-sizing: border-box;
            cursor: default;
        }

        .vmd-table-wrapper:hover {
            border-color: var(--color-accent);
        }

        .vmd-table-content {
            display: inline-block;
            font-family: ${defaultFontFamily} !important;
            font-size: inherit;
            transform-origin: top left;
        }

        .vmd-code-wrapper {
            position: relative;
            overflow: hidden;
            margin: var(--spacing-lg) 0;
            padding: var(--spacing-lg) var(--spacing-xl);
            background: var(--color-bg-secondary);
            border: 1px solid var(--color-border-primary);
            border-radius: var(--border-radius-md);
            box-sizing: border-box;
            cursor: default;
        }

        .vmd-code-wrapper:hover {
            border-color: var(--color-accent);
        }

        .vmd-code-wrapper .vmd-code-block {
            display: inline-block !important;
            transform-origin: top left;
            background: transparent !important;
            border: none !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
        }

        .vmd-code-wrapper .vmd-code-block pre {
            margin: 0;
            padding: 0;
            background: transparent;
        }

        .vmd-document .mintlify-callout,
        .vmd-document .mintlify-card,
        .vmd-document .mintlify-card-group,
        .vmd-document .mintlify-tabs,
        .vmd-document .mintlify-tab,
        .vmd-document .mintlify-accordion,
        .vmd-document .mintlify-accordion-group,
        .vmd-document .mintlify-steps,
        .vmd-document .mintlify-step,
        .vmd-document .mintlify-frame,
        .vmd-document .mintlify-code-group,
        .vmd-document .mintlify-panel,
        .vmd-document .mintlify-banner,
        .vmd-document .mintlify-update,
        .vmd-document .mintlify-expandable,
        .vmd-document .mintlify-param-field,
        .vmd-document .mintlify-response-field,
        .vmd-document .mintlify-tiles,
        .vmd-document .mintlify-tile,
        .vmd-document .mintlify-mermaid,
        .vmd-document .mintlify-unknown,
        .vmd-document .mintlify-table {
            white-space: normal;
        }

        .vmd-document .mintlify-callout {
            border-radius: 6px;
            border-left: 4px solid var(--mintlify-accent, #6366f1);
            background: color-mix(in srgb, var(--mintlify-accent, #6366f1) 10%, var(--color-bg-secondary, #1e1e1e));
            padding: 12px 16px;
            margin: 12px 0;
            display: flex;
            align-items: flex-start;
            gap: 10px;
        }
        .vmd-document .mintlify-icon {
            font-size: 16px;
            flex-shrink: 0;
            line-height: 1.6;
        }
        .vmd-document .mintlify-content {
            flex: 1;
            font-size: inherit;
            line-height: 1.6;
        }
        .vmd-document .mintlify-content p {
            margin: 0.4em 0;
        }
        .vmd-document .mintlify-content p:first-child { margin-top: 0; }
        .vmd-document .mintlify-content p:last-child { margin-bottom: 0; }

        .vmd-document .mintlify-warning { --mintlify-accent: #f59e0b; }
        .vmd-document .mintlify-info { --mintlify-accent: #3b82f6; }
        .vmd-document .mintlify-tip { --mintlify-accent: #22c55e; }
        .vmd-document .mintlify-note { --mintlify-accent: #6366f1; }
        .vmd-document .mintlify-check { --mintlify-accent: #10b981; }
        .vmd-document .mintlify-danger { --mintlify-accent: #ef4444; }

        .vmd-document .mintlify-card {
            display: flex;
            gap: 12px;
            padding: 16px;
            border: 1px solid var(--color-border-primary, #333);
            border-radius: 6px;
            text-decoration: none;
            color: inherit;
            transition: border-color 0.15s, background 0.15s;
        }
        .vmd-document .mintlify-card:hover {
            border-color: var(--color-accent, #0078d4);
            background: var(--color-bg-secondary, #1e1e1e);
        }
        .vmd-document .card-icon {
            font-size: 24px;
            flex-shrink: 0;
        }
        .vmd-document .card-content { flex: 1; }
        .vmd-document .card-title {
            font-weight: 600;
            margin-bottom: 4px;
        }
        .vmd-document .card-description {
            font-size: 0.9em;
            color: var(--color-text-secondary, #999);
        }

        .vmd-document .mintlify-card-group {
            display: grid;
            grid-template-columns: repeat(var(--cols, 2), 1fr);
            gap: 12px;
            margin: 12px 0;
        }

        .vmd-document .mintlify-tabs {
            border: 1px solid var(--color-border-primary, #333);
            border-radius: 6px;
            margin: 12px 0;
            overflow: hidden;
        }
        .vmd-document .mintlify-tab {
            border-bottom: 1px solid var(--color-border-primary, #333);
        }
        .vmd-document .mintlify-tab:last-child {
            border-bottom: none;
        }
        .vmd-document .tab-title {
            background: var(--color-bg-secondary, #1e1e1e);
            padding: 8px 16px;
            font-weight: 600;
            font-size: 0.9em;
            border-bottom: 1px solid var(--color-border-primary, #333);
        }
        .vmd-document .tab-content {
            padding: 16px;
        }

        .vmd-document .mintlify-accordion {
            border: 1px solid var(--color-border-primary, #333);
            border-radius: 6px;
            margin: 12px 0;
        }
        .vmd-document .mintlify-accordion summary {
            padding: 12px 16px;
            cursor: pointer;
            font-weight: 500;
            background: var(--color-bg-secondary, #1e1e1e);
            border-radius: 6px;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .vmd-document .mintlify-accordion[open] summary {
            border-radius: 6px 6px 0 0;
            border-bottom: 1px solid var(--color-border-primary, #333);
        }
        .vmd-document .accordion-content {
            padding: 16px;
        }
        .vmd-document .mintlify-accordion-group {
            margin: 12px 0;
        }
        .vmd-document .mintlify-accordion-group .mintlify-accordion {
            margin: 0;
            border-radius: 0;
            border-bottom: none;
        }
        .vmd-document .mintlify-accordion-group .mintlify-accordion:first-child {
            border-radius: 6px 6px 0 0;
        }
        .vmd-document .mintlify-accordion-group .mintlify-accordion:last-child {
            border-radius: 0 0 6px 6px;
            border-bottom: 1px solid var(--color-border-primary, #333);
        }

        .vmd-document .mintlify-steps {
            margin: 12px 0;
            counter-reset: step-counter;
        }
        .vmd-document .mintlify-step {
            display: flex;
            gap: 12px;
            padding: 12px 0;
            border-left: 2px solid var(--color-border-primary, #333);
            margin-left: 12px;
            padding-left: 20px;
            counter-increment: step-counter;
        }
        .vmd-document .step-marker {
            width: 24px;
            height: 24px;
            border-radius: 50%;
            background: var(--color-bg-secondary, #1e1e1e);
            border: 1px solid var(--color-border-primary, #333);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: 600;
            flex-shrink: 0;
        }
        .vmd-document .step-marker:empty::before {
            content: counter(step-counter);
        }
        .vmd-document .step-content { flex: 1; }
        .vmd-document .step-title {
            font-weight: 600;
            margin-bottom: 4px;
        }

        .vmd-document .mintlify-frame {
            border: 1px solid var(--color-border-primary, #333);
            border-radius: 6px;
            padding: 16px;
            margin: 12px 0;
        }
        .vmd-document .mintlify-frame img {
            max-width: 100%;
            border-radius: 4px;
        }
        .vmd-document .mintlify-frame figcaption {
            text-align: center;
            font-size: 0.85em;
            color: var(--color-text-secondary, #999);
            margin-top: 8px;
        }

        .vmd-document .mintlify-code-group {
            border: 1px solid var(--color-border-primary, #333);
            border-radius: 6px;
            margin: 12px 0;
            overflow: hidden;
        }
        .vmd-document .mintlify-code-group pre {
            margin: 0;
            border: none;
            border-radius: 0;
        }

        .vmd-document .mintlify-table {
            width: 100%;
            border-collapse: collapse;
            margin: 12px 0;
            font-size: 0.9em;
        }
        .vmd-document .mintlify-table th,
        .vmd-document .mintlify-table td {
            padding: 8px 12px;
            border: 1px solid var(--color-border-primary, #333);
            text-align: left;
        }
        .vmd-document .mintlify-table th {
            background: var(--color-bg-secondary, #1e1e1e);
            font-weight: 600;
        }

        .vmd-document .mintlify-unknown {
            border: 1px dashed var(--color-border-primary, #333);
            border-radius: 6px;
            padding: 12px 16px;
            margin: 12px 0;
            background: var(--color-bg-secondary, #1e1e1e);
        }
        .vmd-document .mintlify-unknown::before {
            content: attr(data-component);
            display: block;
            font-size: 11px;
            color: var(--color-text-secondary, #999);
            margin-bottom: 4px;
            font-family: monospace;
        }

        .vmd-document .mintlify-panel {
            padding: 16px;
            border-radius: 6px;
            border: 1px solid color-mix(in srgb, #8b5cf6 30%, transparent);
            background: color-mix(in srgb, #8b5cf6 8%, var(--color-bg-secondary, #1e1e1e));
            margin: 12px 0;
        }

        .vmd-document .mintlify-banner {
            display: flex;
            align-items: flex-start;
            gap: 12px;
            padding: 16px;
            border-radius: 6px;
            background: color-mix(in srgb, #0ea5e9 10%, var(--color-bg-secondary, #1e1e1e));
            border: 1px solid color-mix(in srgb, #0ea5e9 30%, transparent);
            margin: 12px 0;
        }
        .vmd-document .banner-title {
            font-weight: 600;
            margin-bottom: 4px;
        }

        .vmd-document .mintlify-badge {
            display: inline-flex;
            align-items: center;
            padding: 2px 8px;
            border-radius: 10px;
            font-size: 0.8em;
            font-weight: 500;
            background: var(--color-bg-secondary, #1e1e1e);
            border: 1px solid var(--color-border-primary, #333);
        }

        .vmd-document .mintlify-update {
            border-left: 3px solid var(--color-accent, #0078d4);
            padding: 12px 16px;
            margin: 12px 0;
        }
        .vmd-document .update-header {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 8px;
        }
        .vmd-document .update-label {
            font-weight: 600;
            font-size: 0.85em;
            padding: 2px 8px;
            border-radius: 4px;
            background: var(--color-bg-secondary, #1e1e1e);
        }
        .vmd-document .update-date {
            font-size: 0.85em;
            color: var(--color-text-secondary, #999);
        }

        .vmd-document .mintlify-tooltip {
            border-bottom: 1px dotted var(--color-text-secondary, #999);
            cursor: help;
            position: relative;
        }

        .vmd-document .mintlify-expandable {
            border: 1px solid var(--color-border-primary, #333);
            border-radius: 6px;
            margin: 12px 0;
        }
        .vmd-document .mintlify-expandable summary {
            padding: 12px 16px;
            cursor: pointer;
            font-weight: 500;
        }
        .vmd-document .expandable-content {
            padding: 16px;
            border-top: 1px solid var(--color-border-primary, #333);
        }

        .vmd-document .mintlify-tiles {
            display: grid;
            grid-template-columns: repeat(var(--cols, 2), 1fr);
            gap: 12px;
            margin: 12px 0;
        }
        .vmd-document .mintlify-tile {
            display: flex;
            gap: 12px;
            padding: 16px;
            border: 1px solid var(--color-border-primary, #333);
            border-radius: 6px;
            text-decoration: none;
            color: inherit;
        }
        .vmd-document .mintlify-tile:hover {
            border-color: var(--color-accent, #0078d4);
        }

        .vmd-document .mintlify-param-field {
            border: 1px solid var(--color-border-primary, #333);
            border-radius: 6px;
            padding: 12px 16px;
            margin: 8px 0;
        }
        .vmd-document .param-header {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 8px;
        }
        .vmd-document .param-name {
            font-weight: 600;
            font-size: 0.9em;
        }
        .vmd-document .param-type {
            font-size: 0.8em;
            color: var(--color-text-secondary, #999);
        }
        .vmd-document .param-required {
            font-size: 0.75em;
            color: #ef4444;
            font-weight: 500;
        }
        .vmd-document .param-optional {
            font-size: 0.75em;
            color: var(--color-text-secondary, #999);
        }

        .vmd-document .mintlify-response-field {
            border-left: 3px solid var(--color-border-primary, #333);
            padding: 8px 16px;
            margin: 8px 0;
        }

        .vmd-document .mintlify-mermaid {
            margin: 12px 0;
            padding: 16px;
            background: var(--color-bg-secondary, #1e1e1e);
            border-radius: 6px;
            overflow-x: auto;
        }

        .vmd-document .mintlify-color {
            display: inline-flex;
            align-items: center;
            gap: 8px;
        }
        .vmd-document .color-swatch {
            display: inline-block;
            width: 16px;
            height: 16px;
            border-radius: 3px;
            border: 1px solid var(--color-border-primary, #333);
        }
        .vmd-document .color-hex {
            font-size: 0.85em;
            color: var(--color-text-secondary, #999);
        }

        .vmd-document > .mintlify-callout,
        .vmd-document > .mintlify-card-group,
        .vmd-document > .mintlify-tabs,
        .vmd-document > .mintlify-accordion,
        .vmd-document > .mintlify-accordion-group,
        .vmd-document > .mintlify-steps,
        .vmd-document > .mintlify-frame,
        .vmd-document > .mintlify-code-group,
        .vmd-document > .mintlify-panel,
        .vmd-document > .mintlify-banner,
        .vmd-document > .mintlify-update,
        .vmd-document > .mintlify-expandable,
        .vmd-document > .mintlify-tiles,
        .vmd-document > .mintlify-mermaid {
            margin: 16px 0;
        }

        .vmd-document ol {
            list-style-type: decimal;
            padding-left: 2em;
            margin: 0.75em 0;
        }
        .vmd-document ul:not(.vmd-list-block) {
            list-style-type: disc;
            padding-left: 2em;
            margin: 0.75em 0;
        }
        .vmd-document li:not(.vmd-li) {
            margin: 0.3em 0;
        }
        .vmd-document .tab-content p,
        .vmd-document .accordion-content p,
        .vmd-document .step-content p,
        .vmd-document .expandable-content p,
        .vmd-document .update-content p,
        .vmd-document .banner-body p,
        .vmd-document .param-description p,
        .vmd-document .response-description p {
            margin: 0.4em 0;
        }
        .vmd-document .tab-content a,
        .vmd-document .card-description a,
        .vmd-document .accordion-content a,
        .vmd-document .mintlify-content a {
            color: var(--color-link, #58a6ff);
            text-decoration: underline;
        }
        .vmd-document .tab-content code,
        .vmd-document .mintlify-content code,
        .vmd-document .accordion-content code,
        .vmd-document .step-content code {
            background: var(--color-bg-tertiary, #2a2a2a);
            padding: 0.15em 0.4em;
            border-radius: 3px;
            font-size: 0.9em;
        }
        .vmd-document .tab-content strong,
        .vmd-document .mintlify-content strong,
        .vmd-document .accordion-content strong {
            font-weight: 600;
        }
        .vmd-document .tab-content blockquote,
        .vmd-document .mintlify-content blockquote,
        .vmd-document .accordion-content blockquote {
            border-left: 3px solid var(--color-border-primary, #333);
            padding-left: 12px;
            color: var(--color-text-secondary, #999);
            margin: 0.5em 0;
        }

        .native-md-viewer {
            container-type: inline-size;
            container-name: md-viewer;
        }

        @container md-viewer (max-width: 600px) {
            .vmd-content {
                padding-left: var(--spacing-xl, 24px);
                padding-right: var(--spacing-xl, 24px);
            }
        }

        @container md-viewer (max-width: 400px) {
            .vmd-content {
                padding-left: var(--spacing-lg, 16px);
                padding-right: var(--spacing-lg, 16px);
            }
        }

        @container md-viewer (max-width: 600px) {
            .vmd-box-wrapper,
            .vmd-table-wrapper,
            .vmd-code-wrapper {
                padding: var(--spacing-md, 12px) var(--spacing-lg, 16px);
            }
        }

        @container md-viewer (max-width: 400px) {
            .vmd-box-wrapper,
            .vmd-table-wrapper,
            .vmd-code-wrapper {
                padding: var(--spacing-sm, 8px) var(--spacing-md, 12px);
            }
        }
    `;
}
