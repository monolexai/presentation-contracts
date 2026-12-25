import { promptEventBus } from "../prompt/prompt-event-bus";

const feedbackTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

export function findEditPosition(
    clickTarget: HTMLElement | null,
    container: HTMLElement | null
): HTMLElement | null {
    if (!clickTarget) return null;

    const element = clickTarget.closest('.vmd-p, .vmd-li, .vmd-pre, .vmd-blockquote, .vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6') as HTMLElement | null;

    if (element) {
        return element;
    }

    let current: Element | null = clickTarget;
    while (current && current.previousElementSibling) {
        current = current.previousElementSibling;
        if (current.matches('.vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6')) {
            return current as HTMLElement;
        }
    }

    let parent: HTMLElement | null = clickTarget.parentElement;
    while (parent && parent !== container) {
        const prevHeader = findPreviousHeader(parent);
        if (prevHeader) {
            return prevHeader;
        }
        parent = parent.parentElement;
    }

    return null;
}

export function findPreviousHeader(element: Element): HTMLElement | null {
    let sibling = element.previousElementSibling;
    while (sibling) {
        if (sibling.matches('.vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6')) {
            return sibling as HTMLElement;
        }
        sibling = sibling.previousElementSibling;
    }
    return null;
}

export function extractSearchText(element: HTMLElement | null): string {
    if (!element) return '';

    if (element.matches('.vmd-h1, .vmd-h2, .vmd-h3, .vmd-h4, .vmd-h5, .vmd-h6')) {
        const match = element.className.match(/vmd-h(\d)/);
        const level = match ? match[1] : '1';
        const headerText = (element.textContent || '').trim();
        return '#'.repeat(parseInt(level)) + ' ' + headerText;
    }

    let text = element.textContent || '';

    if (text.length > 30) {
        text = text.substring(0, 30).trim();
        const lastSpace = text.lastIndexOf(' ');
        if (lastSpace > 15) {
            text = text.substring(0, lastSpace);
        }
    }

    return text.trim();
}

export function fallbackSendToPrompt(text: string): boolean {
    const promptBox = document.getElementById('promptBox') as HTMLTextAreaElement | null;
    if (!promptBox) {
        return false;
    }

    const currentValue = promptBox.value;
    promptBox.value = currentValue ? `${currentValue}\n\n${text}` : text;

    promptBox.focus();
    const newLength = promptBox.value.length;
    promptBox.setSelectionRange(newLength, newLength);

    promptEventBus.dispatchSyntheticInput();

    const previousTimer = feedbackTimers.get(promptBox);
    if (previousTimer !== undefined) clearTimeout(previousTimer);
    promptBox.classList.add('is-prompt-feedback');
    feedbackTimers.set(promptBox, setTimeout(() => {
        promptBox.classList.remove('is-prompt-feedback');
        feedbackTimers.delete(promptBox);
    }, 500));

    return true;
}
