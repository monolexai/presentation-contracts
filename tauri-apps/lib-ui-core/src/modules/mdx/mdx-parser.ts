import { createProcessor } from '@mdx-js/mdx';
import mermaid from 'mermaid';

let mermaidInitialized = false;

function initMermaid() {
    if (mermaidInitialized) return;
    mermaid.initialize({
        startOnLoad: false,
        theme: 'dark',
        securityLevel: 'strict',
        fontFamily: 'var(--font-mono, monospace)',
    });
    mermaidInitialized = true;
}

export function mermaidBlockHtml(source: string): string {
    return `<div class="mintlify-mermaid"><pre class="mermaid">${escapeHtml(source.trim())}</pre></div>`;
}

export async function renderMermaidDiagrams(container: HTMLElement): Promise<void> {
    initMermaid();
    const mermaidElements = container.querySelectorAll('.mermaid:not([data-processed])');
    if (mermaidElements.length === 0) return;

    try {
        await mermaid.run({ nodes: mermaidElements as NodeListOf<HTMLElement> });
    } catch (e) {
        console.error('[Mermaid] Render error:', e);
    }
}

let processor: ReturnType<typeof createProcessor> | null = null;

function getProcessor() {
    if (!processor) {
        processor = createProcessor({
            jsx: true,
            format: 'mdx'
        });
    }
    return processor;
}

interface MdxNode {
    type: string;
    name?: string;
    value?: string;
    attributes?: MdxAttribute[];
    children?: MdxNode[];
    data?: {
        estree?: {
            body?: Array<{
                expression?: {
                    value?: unknown;
                    raw?: string;
                };
            }>;
        };
    };
}

interface MdxAttribute {
    type: string;
    name: string;
    value: string | {
        type: string;
        value: string;
        data?: {
            estree?: {
                body?: Array<{
                    expression?: {
                        value?: unknown;
                        raw?: string;
                    };
                }>;
            };
        };
    };
}

const MINTLIFY_STYLES: Record<string, { icon: string; bgClass: string; borderClass: string }> = {
    Warning: { icon: '⚠️', bgClass: 'mintlify-warning', borderClass: 'border-warning' },
    Info: { icon: 'ℹ️', bgClass: 'mintlify-info', borderClass: 'border-info' },
    Tip: { icon: '💡', bgClass: 'mintlify-tip', borderClass: 'border-tip' },
    Note: { icon: '📝', bgClass: 'mintlify-note', borderClass: 'border-note' },
    Check: { icon: '✅', bgClass: 'mintlify-check', borderClass: 'border-check' },
    Danger: { icon: '🚨', bgClass: 'mintlify-danger', borderClass: 'border-danger' },
};

const CONTAINER_COMPONENTS = new Set([
    'CardGroup', 'Tabs', 'AccordionGroup', 'Steps', 'Columns'
]);

function getAttributeValue(attr: MdxAttribute): unknown {
    if (typeof attr.value === 'string') {
        return attr.value;
    }

    if (attr.value && typeof attr.value === 'object') {
        const estree = attr.value.data?.estree;
        if (estree?.body?.[0]?.expression?.value !== undefined) {
            return estree.body[0].expression.value;
        }
        return attr.value.value;
    }

    return null;
}

function getProps(node: MdxNode): Record<string, unknown> {
    const props: Record<string, unknown> = {};

    if (node.attributes) {
        for (const attr of node.attributes) {
            if (attr.type === 'mdxJsxAttribute' && attr.name) {
                props[attr.name] = getAttributeValue(attr);
            }
        }
    }

    return props;
}

function nodeToHtml(node: MdxNode): string {
    switch (node.type) {
        case 'root':
            return node.children?.map(nodeToHtml).join('') || '';

        case 'mdxJsxFlowElement':
        case 'mdxJsxTextElement':
            return renderMintlifyComponent(node);

        case 'paragraph':
            return `<p>${node.children?.map(nodeToHtml).join('') || ''}</p>`;

        case 'heading':
            const level = (node as { depth?: number }).depth || 1;
            return `<h${level}>${node.children?.map(nodeToHtml).join('') || ''}</h${level}>`;

        case 'strong':
            return `<strong>${node.children?.map(nodeToHtml).join('') || ''}</strong>`;

        case 'emphasis':
            return `<em>${node.children?.map(nodeToHtml).join('') || ''}</em>`;

        case 'inlineCode':
            return `<code>${node.value || ''}</code>`;

        case 'code':
            const lang = (node as { lang?: string }).lang || '';
            return `<pre><code class="language-${lang}">${escapeHtml(node.value || '')}</code></pre>`;

        case 'text':
            return node.value || '';

        case 'link':
            const href = (node as { url?: string }).url || '';
            return `<a href="${href}">${node.children?.map(nodeToHtml).join('') || ''}</a>`;

        case 'list':
            const ordered = (node as { ordered?: boolean }).ordered;
            const tag = ordered ? 'ol' : 'ul';
            return `<${tag}>${node.children?.map(nodeToHtml).join('') || ''}</${tag}>`;

        case 'listItem':
            return `<li>${node.children?.map(nodeToHtml).join('') || ''}</li>`;

        case 'blockquote':
            return `<blockquote>${node.children?.map(nodeToHtml).join('') || ''}</blockquote>`;

        case 'image':
            const imgSrc = (node as { url?: string }).url || '';
            const imgAlt = (node as { alt?: string }).alt || '';
            const imgTitle = (node as { title?: string }).title || '';
            return `<img src="${imgSrc}" alt="${imgAlt}"${imgTitle ? ` title="${imgTitle}"` : ''} />`;

        case 'thematicBreak':
            return '<hr />';

        case 'html':
            return node.value || '';

        case 'break':
            return '<br />';

        case 'delete':
            return `<del>${node.children?.map(nodeToHtml).join('') || ''}</del>`;

        case 'table':
            return `<table class="mintlify-table">${node.children?.map(nodeToHtml).join('') || ''}</table>`;

        case 'tableRow':
            return `<tr>${node.children?.map(nodeToHtml).join('') || ''}</tr>`;

        case 'tableCell':
            return `<td>${node.children?.map(nodeToHtml).join('') || ''}</td>`;

        case 'definition':
            return '';

        case 'footnoteDefinition':
            return `<div class="footnote" id="fn-${(node as { identifier?: string }).identifier || ''}">${node.children?.map(nodeToHtml).join('') || ''}</div>`;

        case 'footnoteReference':
            return `<sup><a href="#fn-${(node as { identifier?: string }).identifier || ''}">${(node as { identifier?: string }).identifier || ''}</a></sup>`;

        default:
            return node.children?.map(nodeToHtml).join('') || node.value || '';
    }
}

function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function renderMintlifyComponent(node: MdxNode): string {
    const name = node.name || 'div';
    const props = getProps(node);
    const childrenHtml = node.children?.map(nodeToHtml).join('') || '';

    if (MINTLIFY_STYLES[name]) {
        const style = MINTLIFY_STYLES[name];
        return `<div class="mintlify-callout ${style.bgClass}"><span class="mintlify-icon">${style.icon}</span><div class="mintlify-content">${childrenHtml}</div></div>`;
    }

    if (name === 'Card') {
        const title = props.title || '';
        const icon = props.icon || '';
        const href = props.href || '#';
        const iconHtml = icon ? `<span class="card-icon">${getIconEmoji(icon as string)}</span>` : '';

        return `<a class="mintlify-card" href="${href}">${iconHtml}<div class="card-content"><div class="card-title">${title}</div><div class="card-description">${childrenHtml}</div></div></a>`;
    }

    if (name === 'CardGroup') {
        const cols = props.cols || 2;
        return `<div class="mintlify-card-group" style="--cols: ${cols}">${childrenHtml}</div>`;
    }

    if (name === 'Tab') {
        const title = props.title || 'Tab';
        return `<div class="mintlify-tab" data-title="${title}"><div class="tab-title">${title}</div><div class="tab-content">${childrenHtml}</div></div>`;
    }

    if (name === 'Tabs') {
        return `<div class="mintlify-tabs">${childrenHtml}</div>`;
    }

    if (name === 'Accordion') {
        const title = props.title || 'Accordion';
        const icon = props.icon || '';
        const iconHtml = icon ? `<span class="accordion-icon">${getIconEmoji(icon as string)}</span>` : '';

        return `<details class="mintlify-accordion"><summary>${iconHtml}${title}</summary><div class="accordion-content">${childrenHtml}</div></details>`;
    }

    if (name === 'AccordionGroup') {
        return `<div class="mintlify-accordion-group">${childrenHtml}</div>`;
    }

    if (name === 'Step') {
        const title = props.title || '';
        const stepNumber = props.stepNumber || '';
        return `<div class="mintlify-step"><div class="step-marker">${stepNumber}</div><div class="step-content"><div class="step-title">${title}</div>${childrenHtml}</div></div>`;
    }

    if (name === 'Steps') {
        return `<div class="mintlify-steps">${childrenHtml}</div>`;
    }

    if (name === 'Frame') {
        const caption = props.caption || '';
        return `<figure class="mintlify-frame">${childrenHtml}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
    }

    if (name === 'CodeGroup') {
        return `<div class="mintlify-code-group">${childrenHtml}</div>`;
    }

    if (name === 'Panel') {
        return `<aside class="mintlify-panel">${childrenHtml}</aside>`;
    }

    if (name === 'Banner') {
        const title = props.title || '';
        const icon = props.icon || '';
        const iconStyle = props.iconStyle || '';
        const iconHtml = icon ? `<span class="banner-icon" data-style="${iconStyle}">${getIconEmoji(icon as string)}</span>` : '';
        const titleHtml = title ? `<div class="banner-title">${title}</div>` : '';

        return `<div class="mintlify-banner">${iconHtml}<div class="banner-content">${titleHtml}<div class="banner-body">${childrenHtml}</div></div></div>`;
    }

    if (name === 'Badge') {
        const color = props.color || 'default';
        return `<span class="mintlify-badge" data-color="${color}">${childrenHtml}</span>`;
    }

    if (name === 'Update') {
        const date = props.date || '';
        const label = props.label || '';
        const labelHtml = label ? `<span class="update-label">${label}</span>` : '';
        const dateHtml = date ? `<time class="update-date">${date}</time>` : '';

        return `<div class="mintlify-update"><div class="update-header">${labelHtml}${dateHtml}</div><div class="update-content">${childrenHtml}</div></div>`;
    }

    if (name === 'Tooltip') {
        const tip = props.tip || '';
        return `<span class="mintlify-tooltip" data-tip="${escapeHtml(tip as string)}">${childrenHtml}</span>`;
    }

    if (name === 'Expandable') {
        const title = props.title || 'Details';
        const defaultOpen = props.defaultOpen === 'true' || props.defaultOpen === true;

        return `<details class="mintlify-expandable"${defaultOpen ? ' open' : ''}><summary>${title}</summary><div class="expandable-content">${childrenHtml}</div></details>`;
    }

    if (name === 'View') {
        const mode = props.mode || 'default';
        return `<div class="mintlify-view" data-mode="${mode}">${childrenHtml}</div>`;
    }

    if (name === 'ParamField') {
        const path = props.path || '';
        const query = props.query || '';
        const body = props.body || '';
        const header = props.header || '';
        const fieldName = path || query || body || header || '';
        const fieldType = props.type || '';
        const required = props.required === 'true' || props.required === true;
        const defaultVal = props.default || '';

        const fieldTypeStr = path ? 'path' : query ? 'query' : body ? 'body' : header ? 'header' : '';
        const requiredHtml = required ? '<span class="param-required">required</span>' : '<span class="param-optional">optional</span>';
        const defaultHtml = defaultVal ? `<span class="param-default">default: ${defaultVal}</span>` : '';

        return `<div class="mintlify-param-field" data-field-type="${fieldTypeStr}"><div class="param-header"><code class="param-name">${fieldName}</code>${fieldType ? `<span class="param-type">${fieldType}</span>` : ''}${requiredHtml}${defaultHtml}</div><div class="param-description">${childrenHtml}</div></div>`;
    }

    if (name === 'ResponseField') {
        const fieldName = props.name || '';
        const fieldType = props.type || '';

        return `<div class="mintlify-response-field"><div class="response-header"><code class="response-name">${fieldName}</code>${fieldType ? `<span class="response-type">${fieldType}</span>` : ''}</div><div class="response-description">${childrenHtml}</div></div>`;
    }

    if (name === 'Tiles') {
        const cols = props.cols || 2;
        return `<div class="mintlify-tiles" style="--cols: ${cols}">${childrenHtml}</div>`;
    }

    if (name === 'Tile') {
        const title = props.title || '';
        const icon = props.icon || '';
        const href = props.href || '#';
        const iconHtml = icon ? `<span class="tile-icon">${getIconEmoji(icon as string)}</span>` : '';

        return `<a class="mintlify-tile" href="${href}">${iconHtml}<div class="tile-content">${title ? `<div class="tile-title">${title}</div>` : ''}<div class="tile-description">${childrenHtml}</div></div></a>`;
    }

    if (name === 'Mermaid') {
        return mermaidBlockHtml(childrenHtml.replace(/<[^>]*>/g, ''));
    }

    if (name === 'Color') {
        const hex = props.hex || '#000000';
        return `<span class="mintlify-color"><span class="color-swatch" style="background-color: ${hex}"></span><span class="color-label">${childrenHtml}</span><code class="color-hex">${hex}</code></span>`;
    }

    const propsStr = Object.entries(props)
        .map(([k, v]) => `data-${k}="${v}"`)
        .join(' ');

    return `<div class="mintlify-unknown" data-component="${name}" ${propsStr}>${childrenHtml}</div>`;
}

function getIconEmoji(iconName: string): string {
    const iconMap: Record<string, string> = {
        'apple': '🍎',
        'linux': '🐧',
        'windows': '🪟',
        'download': '⬇️',
        'upload': '⬆️',
        'file': '📄',
        'folder': '📁',
        'code': '💻',
        'terminal': '⌨️',
        'rocket': '🚀',
        'bolt': '⚡',
        'shield': '🛡️',
        'lock': '🔒',
        'key': '🔑',
        'eye': '👁️',
        'github': '🐙',
        'check': '✅',
        'x': '❌',
        'warning': '⚠️',
        'info': 'ℹ️',
        'star': '⭐',
        'heart': '❤️',
        'gear': '⚙️',
        'settings': '⚙️',
    };

    return iconMap[iconName.toLowerCase()] || '📌';
}

export function parseMdxToHtmlSync(mdxContent: string): string {
    try {
        const proc = getProcessor();
        const ast = proc.parse(mdxContent) as MdxNode;
        return nodeToHtml(ast);
    } catch (e) {
        console.error('[MDX Parser] Parse error:', e);
        return `<pre class="mdx-parse-error">${escapeHtml(mdxContent)}</pre>`;
    }
}

export function containsMdxComponents(content: string): boolean {
    const mdxComponentPattern = /<(Warning|Info|Tip|Note|Check|Danger|Card|CardGroup|Tab|Tabs|Accordion|AccordionGroup|Step|Steps|Frame|CodeGroup|Panel|Banner|Badge|Update|Tooltip|Expandable|View|ParamField|ResponseField|Tiles|Tile|Mermaid|Color)\b/;
    return mdxComponentPattern.test(content);
}
