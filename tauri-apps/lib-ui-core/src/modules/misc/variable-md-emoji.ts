const EMOJI_REGEX = /\p{Extended_Pictographic}/gu;

export function wrapEmojisInElement(element: HTMLElement): void {
    function processTextNode(node: Text): void {
        const text = node.textContent || '';
        if (!EMOJI_REGEX.test(text)) {
            return;
        }

        EMOJI_REGEX.lastIndex = 0;

        const matches = Array.from(text.matchAll(EMOJI_REGEX));
        if (matches.length === 0) return;

        const fragment = document.createDocumentFragment();
        let lastIndex = 0;

        matches.forEach(function(match: RegExpMatchArray) {
            const matchIndex = match.index ?? 0;
            if (matchIndex > lastIndex) {
                const textBefore = text.substring(lastIndex, matchIndex);
                fragment.appendChild(document.createTextNode(textBefore));
            }

            const span = document.createElement('span');
            span.className = 'emoji-2ch';
            span.textContent = match[0];
            fragment.appendChild(span);

            lastIndex = matchIndex + match[0].length;
        });

        if (lastIndex < text.length) {
            const textAfter = text.substring(lastIndex);
            fragment.appendChild(document.createTextNode(textAfter));
        }

        if (node.parentNode) {
            node.parentNode.replaceChild(fragment, node);
        }
    }

    function walkNodes(node: Node): void {
        if (node.nodeType === Node.TEXT_NODE) {
            processTextNode(node as Text);
        } else if (node.nodeType === Node.ELEMENT_NODE) {
            if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes((node as Element).tagName)) {
                return;
            }

            Array.from(node.childNodes).forEach(function(child: ChildNode) {
                walkNodes(child);
            });
        }
    }

    walkNodes(element);
}
