import { actClass } from './ui-button';

export interface AskChoice<T extends string> {
    readonly label: string;
    readonly value: T;
    readonly tone?: 'primary' | 'danger' | 'secondary';
}

export interface AskRequest<T extends string> {
    readonly title: string;
    readonly message?: string;
    readonly choices: readonly AskChoice<T>[];
    readonly dismiss: T;
    readonly initial: T;
    readonly holdOthersMs?: number;
}

export interface AskTextRequest {
    readonly title: string;
    readonly message?: string;
    readonly label: string;
    readonly value?: string;
    readonly confirm: string;
    readonly cancel?: string;
    readonly allowEmpty?: boolean;
}

const open = new WeakMap<Document, HTMLElement>();
let serial = 0;

interface Frame {
    readonly overlay: HTMLElement;
    readonly dialog: HTMLElement;
    readonly body: HTMLElement;
    readonly footer: HTMLElement;
}

function frame(documentRef: Document, question: string, line: string | undefined): Frame {
    serial += 1;
    const overlay = documentRef.createElement('div');
    overlay.className = 'dialog-overlay ui-dialog-backdrop';
    const dialog = documentRef.createElement('section');
    dialog.className = 'dialog ui-dialog dialog--confirm ask-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');

    const body = documentRef.createElement('div');
    body.className = 'dialog__body';
    const words = documentRef.createElement('div');
    const title = documentRef.createElement('h3');
    title.className = 'dialog__title ui-dialog__title';
    title.id = `ask-dialog-title-${serial}`;
    title.textContent = question;
    dialog.setAttribute('aria-labelledby', title.id);
    words.append(title);
    if (line !== undefined) {
        const message = documentRef.createElement('p');
        message.className = 'dialog__message ui-dialog__message';
        message.id = `ask-dialog-message-${serial}`;
        message.textContent = line;
        dialog.setAttribute('aria-describedby', message.id);
        words.append(message);
    }
    body.append(words);

    const footer = documentRef.createElement('div');
    footer.className = 'dialog__footer ui-dialog__actions';
    overlay.append(dialog);
    return { overlay, dialog, body, footer };
}

function answerButton(documentRef: Document, label: string, tone: 'primary' | 'danger' | 'secondary'): HTMLButtonElement {
    const button = documentRef.createElement('button');
    button.type = 'button';
    button.className = actClass(tone);
    button.textContent = label;
    return button;
}

export function askDialog<T extends string>(request: AskRequest<T>, documentRef: Document = document): Promise<T> {
    if (open.get(documentRef)?.isConnected === true) return Promise.resolve(request.dismiss);

    const returnTo = documentRef.activeElement instanceof HTMLElement ? documentRef.activeElement : null;
    const { overlay, dialog, body, footer } = frame(documentRef, request.title, request.message);
    open.set(documentRef, overlay);
    const buttons = request.choices.map((choice) => {
        const button = answerButton(documentRef, choice.label, choice.tone ?? 'secondary');
        button.dataset.answer = choice.value;
        footer.append(button);
        return button;
    });
    dialog.append(body, footer);

    return new Promise<T>((resolve) => {
        const answer = (value: T): void => {
            overlay.remove();
            if (open.get(documentRef) === overlay) open.delete(documentRef);
            if (returnTo?.isConnected) returnTo.focus();
            resolve(value);
        };
        buttons.forEach((button, index) => {
            button.addEventListener('click', () => answer(request.choices[index].value));
        });
        overlay.addEventListener('mousedown', (event) => {
            if (event.target === overlay) answer(request.dismiss);
        });
        overlay.addEventListener('keydown', (event) => {
            event.stopPropagation();
            if (event.isComposing) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                answer(request.dismiss);
                return;
            }
            if (event.key === 'Tab' && buttons.length > 0) {
                event.preventDefault();
                const at = buttons.findIndex((button) => button === documentRef.activeElement);
                const step = event.shiftKey ? -1 : 1;
                buttons[(at + step + buttons.length) % buttons.length].focus();
            }
        });
        documentRef.body.append(overlay);
        const first = buttons.find((button) => button.dataset.answer === request.initial) ?? buttons[0];
        first?.focus();
        if (request.holdOthersMs !== undefined) {
            const held = buttons.filter((button) => button !== first);
            held.forEach((button) => { button.disabled = true; });
            setTimeout(() => held.forEach((button) => { button.disabled = false; }), request.holdOthersMs);
        }
    });
}

export interface AskConfirmRequest {
    readonly title: string;
    readonly message?: string;
    readonly confirm: string;
    readonly cancel?: string;
    readonly tone?: 'danger' | 'primary';
}

export async function askToConfirm(request: AskConfirmRequest, documentRef: Document = document): Promise<boolean> {
    const answer = await askDialog<'confirm' | 'cancel'>({
        title: request.title,
        message: request.message,
        choices: [
            { label: request.cancel ?? 'Cancel', value: 'cancel' },
            { label: request.confirm, value: 'confirm', tone: request.tone ?? 'danger' },
        ],
        dismiss: 'cancel',
        initial: 'confirm',
    }, documentRef);
    return answer === 'confirm';
}

export function askText(request: AskTextRequest, documentRef: Document = document): Promise<string | null> {
    if (open.get(documentRef)?.isConnected === true) return Promise.resolve(null);

    const returnTo = documentRef.activeElement instanceof HTMLElement ? documentRef.activeElement : null;
    const { overlay, dialog, body, footer } = frame(documentRef, request.title, request.message);
    open.set(documentRef, overlay);

    const field = documentRef.createElement('div');
    field.className = 'dialog__form-group ask-dialog__field';
    const label = documentRef.createElement('label');
    label.className = 'dialog__label';
    label.htmlFor = `ask-dialog-field-${serial}`;
    label.textContent = request.label;
    const input = documentRef.createElement('input');
    input.className = 'dialog__input ui-field';
    input.id = label.htmlFor;
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = request.value ?? '';
    field.append(label, input);

    const cancel = answerButton(documentRef, request.cancel ?? 'Cancel', 'secondary');
    const confirm = answerButton(documentRef, request.confirm, 'primary');
    footer.append(cancel, confirm);
    dialog.append(body, field, footer);

    const text = (): string => input.value.trim();
    const taken = (): boolean => request.allowEmpty === true || text() !== '';
    const judge = (): void => {
        confirm.disabled = !taken();
    };
    judge();

    return new Promise<string | null>((resolve) => {
        const answer = (value: string | null): void => {
            overlay.remove();
            if (open.get(documentRef) === overlay) open.delete(documentRef);
            if (returnTo?.isConnected) returnTo.focus();
            resolve(value);
        };
        const take = (): void => {
            if (taken()) answer(text());
        };
        input.addEventListener('input', judge);
        cancel.addEventListener('click', () => answer(null));
        confirm.addEventListener('click', take);
        overlay.addEventListener('mousedown', (event) => {
            if (event.target === overlay) answer(null);
        });
        overlay.addEventListener('keydown', (event) => {
            event.stopPropagation();
            if (event.isComposing) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                answer(null);
                return;
            }
            if (event.key === 'Enter' && event.target === input) {
                event.preventDefault();
                take();
                return;
            }
            if (event.key === 'Tab') {
                event.preventDefault();
                const stops = [input, cancel, confirm].filter((stop) => !stop.disabled);
                const at = stops.findIndex((stop) => stop === documentRef.activeElement);
                const step = event.shiftKey ? -1 : 1;
                stops[(at + step + stops.length) % stops.length].focus();
            }
        });
        documentRef.body.append(overlay);
        input.focus();
        input.select();
    });
}
