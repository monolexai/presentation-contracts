import { dismissDockPopup } from "../prompt/dock-popup";
import { closeFloatingMenu } from "./floating-menu";
import { actClass } from "./ui-button";

export type DialogDismissReason = "escape" | "outside" | "close";

export interface DialogAction {
    readonly label: string;
    readonly tone?: "primary" | "danger" | "secondary";
    readonly side?: "start";
    readonly run: () => void;
}

export interface DialogOptions {
    readonly title: string;
    readonly subtitle?: string;
    readonly size?: "sm" | "md" | "lg";
    readonly className?: string;
    readonly content: HTMLElement;
    readonly actions?: readonly DialogAction[];
    readonly initialFocus?: HTMLElement;
    readonly bare?: boolean;
    readonly onKeyDown?: (event: KeyboardEvent) => void;
    readonly onDismiss: (reason: DialogDismissReason) => void;
}

export interface DialogHandle {
    readonly element: HTMLElement;
    readonly buttons: readonly HTMLButtonElement[];
    close(): void;
}

const FOCUSABLE = [
    "button:not([disabled])",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "a[href]",
    "[tabindex]:not([tabindex='-1'])",
].join(", ");

const FIELD = "input:not([disabled]):not([type='hidden']):not([type='checkbox']):not([type='radio']), select:not([disabled]), textarea:not([disabled])";

let serial = 0;

function shown(element: HTMLElement, within: HTMLElement): boolean {
    const view = element.ownerDocument.defaultView;
    for (let node: HTMLElement | null = element; node !== null && node !== within; node = node.parentElement) {
        if (node.hidden || view?.getComputedStyle(node).display === "none") return false;
    }
    return true;
}

function firstShown(within: HTMLElement, selector: string): HTMLElement | null {
    return Array.from(within.querySelectorAll<HTMLElement>(selector)).find((element) => shown(element, within)) ?? null;
}

export function openDialog(options: DialogOptions, documentRef: Document = document): DialogHandle {
    dismissDockPopup();
    closeFloatingMenu();
    serial += 1;
    const returnTo = documentRef.activeElement instanceof HTMLElement ? documentRef.activeElement : null;
    const content = options.content;
    const home = content.parentNode === null ? null : { parent: content.parentNode, next: content.nextSibling };

    const overlay = documentRef.createElement("div");
    overlay.className = "dialog-overlay ui-dialog-backdrop";
    const dialog = documentRef.createElement("section");
    const extra = options.className ? ` ${options.className}` : "";
    dialog.className = options.bare ? `dialog dialog--bare${extra}` : `dialog ui-dialog dialog--${options.size ?? "sm"}${extra}`;
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    overlay.append(dialog);

    let closed = false;
    const dismiss = (reason: DialogDismissReason): void => {
        if (!closed) options.onDismiss(reason);
    };
    overlay.addEventListener("mousedown", (event) => {
        if (event.target === overlay) dismiss("outside");
    });
    overlay.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.isComposing || event.defaultPrevented) return;
        options.onKeyDown?.(event);
        if (event.defaultPrevented) return;
        if (event.key === "Escape") {
            event.preventDefault();
            dismiss("escape");
            return;
        }
        if (event.key === "Tab") {
            const stops = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((stop) => stop.tabIndex >= 0 && shown(stop, dialog));
            if (stops.length === 0) return;
            event.preventDefault();
            const at = stops.findIndex((stop) => stop === documentRef.activeElement);
            const step = event.shiftKey ? -1 : 1;
            stops[(at + step + stops.length) % stops.length].focus();
        }
    });
    const handle = (buttons: readonly HTMLButtonElement[]): DialogHandle => ({
        element: dialog,
        buttons,
        close(): void {
            if (closed) return;
            closed = true;
            if (home !== null && home.parent.isConnected) {
                home.parent.insertBefore(content, home.next !== null && home.next.parentNode === home.parent ? home.next : null);
            }
            overlay.remove();
            if (returnTo?.isConnected) returnTo.focus();
        },
    });

    if (options.bare) {
        dialog.setAttribute("aria-label", options.title);
        dialog.append(options.content);
        documentRef.body.append(overlay);
        const first = options.initialFocus ?? firstShown(dialog, FIELD) ?? firstShown(dialog, FOCUSABLE);
        if (first) first.focus();
        else {
            dialog.tabIndex = -1;
            dialog.focus();
        }
        return handle([]);
    }

    const header = documentRef.createElement("div");
    header.className = "dialog__header";
    const words = documentRef.createElement("div");
    words.className = "dialog__header-text";
    const title = documentRef.createElement("h3");
    title.className = "dialog__title ui-dialog__title";
    title.id = `house-dialog-title-${serial}`;
    title.textContent = options.title;
    dialog.setAttribute("aria-labelledby", title.id);
    words.append(title);
    if (options.subtitle !== undefined) {
        const subtitle = documentRef.createElement("p");
        subtitle.className = "dialog__subtitle ui-dialog__message";
        subtitle.id = `house-dialog-subtitle-${serial}`;
        subtitle.textContent = options.subtitle;
        dialog.setAttribute("aria-describedby", subtitle.id);
        words.append(subtitle);
    }
    const closer = documentRef.createElement("button");
    closer.type = "button";
    closer.className = "dialog__close";
    closer.setAttribute("aria-label", "Close");
    closer.title = "Close";
    closer.textContent = "×";
    header.append(words, closer);

    const body = documentRef.createElement("div");
    body.className = "dialog__content";
    body.append(options.content);
    dialog.append(header, body);

    const buttons = (options.actions ?? []).map((action) => {
        const button = documentRef.createElement("button");
        button.type = "button";
        button.className = actClass(action.tone ?? "secondary");
        button.textContent = action.label;
        if (action.side === "start") button.dataset.side = "start";
        button.addEventListener("click", () => action.run());
        return button;
    });
    if (buttons.length > 0) {
        const footer = documentRef.createElement("div");
        footer.className = "dialog__footer ui-dialog__actions";
        footer.append(...buttons);
        dialog.append(footer);
    }
    closer.addEventListener("click", () => dismiss("close"));

    documentRef.body.append(overlay);
    const primary = buttons.find((_, index) => options.actions?.[index]?.tone === "primary" && !buttons[index].disabled);
    (options.initialFocus ?? firstShown(body, FIELD) ?? primary ?? closer).focus();

    return handle(buttons);
}

export interface ViewerOptions {
    readonly title: string;
    readonly subtitle?: string;
    readonly content: HTMLElement;
    readonly actions?: readonly DialogAction[];
    readonly onDismiss: (reason: DialogDismissReason) => void;
}

export function openViewer(options: ViewerOptions, documentRef: Document = document): DialogHandle {
    const { content } = options;
    content.classList.add("dialog__viewer");
    content.tabIndex = 0;
    content.addEventListener("keydown", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        const step = 40;
        switch (event.key) {
            case "ArrowDown": content.scrollTop += step; break;
            case "ArrowUp": content.scrollTop -= step; break;
            case "ArrowRight": content.scrollLeft += step; break;
            case "ArrowLeft": content.scrollLeft -= step; break;
            case "PageDown": content.scrollTop += content.clientHeight; break;
            case "PageUp": content.scrollTop -= content.clientHeight; break;
            case "Home": content.scrollTop = 0; content.scrollLeft = 0; break;
            case "End": content.scrollTop = content.scrollHeight; break;
            default: return;
        }
        event.preventDefault();
    });
    return openDialog({
        title: options.title,
        subtitle: options.subtitle,
        size: "lg",
        className: "dialog--viewer",
        content,
        actions: options.actions,
        initialFocus: content,
        onDismiss: options.onDismiss,
    }, documentRef);
}

export function dialogField(
    documentRef: Document,
    label: string,
    control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
    note?: string,
): HTMLElement {
    serial += 1;
    const group = documentRef.createElement("div");
    group.className = "dialog__form-group";
    const name = documentRef.createElement("label");
    name.className = "dialog__label";
    control.id = control.id || `house-dialog-field-${serial}`;
    name.htmlFor = control.id;
    name.textContent = label;
    if (note !== undefined) {
        const aside = documentRef.createElement("span");
        aside.className = "dialog__label-optional";
        aside.textContent = ` ${note}`;
        name.append(aside);
    }
    if (control instanceof HTMLTextAreaElement) control.classList.add("dialog__textarea", "ui-field", "ui-field--multiline");
    else if (control instanceof HTMLSelectElement) control.classList.add("dialog__input", "ui-field", "ui-select");
    else control.classList.add("dialog__input", "ui-field");
    group.append(name, control);
    return group;
}
