import type { AskRequest } from '../core/ask-dialog';
import { openDockPopup, type DockPopupDismissReason, type DockPopupHandle } from '../prompt/dock-popup';
import type { DocumentAnswer, DocumentQuestion, EditState, EditorWord } from './document-session';
import { HEADING_COLOR_PREF_KEY, HEADING_MODE_EVENT, HEADING_TREE_PREF_KEY } from './variable-md-tree';

export type DocumentKind = 'markdown' | 'json' | 'gitignore' | 'code' | 'image';

export const DOCUMENT_OUTLINE_EVENT = 'monolex:document-outline';

export interface DocumentHeadFacts {
    readonly path: string;
    readonly kind: DocumentKind;
}

export interface DocumentHeadActions {
    edit(): void;
    copyText(): void;
    copyFormatted(): void;
    copyPath(): void;
    copy(words: string): void;
    showFolder(folder: string): void;
    outline(): void;
    modified(path: string): Promise<string | null>;
}

function headingColours(): boolean {
    try {
        return localStorage.getItem(HEADING_COLOR_PREF_KEY) !== 'false';
    } catch {
        return true;
    }
}

function headingTree(): boolean {
    try {
        return localStorage.getItem(HEADING_TREE_PREF_KEY) === 'true';
    } catch {
        return false;
    }
}

function applyHeadingModes(documentRef: Document): void {
    const host = documentRef.getElementById('variable-md');
    host?.classList.toggle('vmd-plain-headings', !headingColours());
    host?.classList.toggle('vmd-heading-tree', headingTree());
}

export function headName(path: string): string {
    return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

export function headFolder(path: string): string {
    const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    const folder = cut > 0 ? path.slice(0, cut) : '';
    return folder.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~');
}

function fullFolder(path: string): string {
    const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    return cut > 0 ? path.slice(0, cut) : '';
}

export function headTime(iso: string, now: Date = new Date()): string {
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) return '';
    const two = (n: number): string => String(n).padStart(2, '0');
    const sameDay = at.getFullYear() === now.getFullYear()
        && at.getMonth() === now.getMonth()
        && at.getDate() === now.getDate();
    return sameDay ? `${two(at.getHours())}:${two(at.getMinutes())}` : `${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

export function editWords(word: EditorWord | null, dirty: boolean): { text: string; tone: 'quiet' | 'warning' | 'error' } | null {
    if (word !== null) {
        switch (word.kind) {
            case 'changed-on-disk':
                return { text: 'changed on disk', tone: 'warning' };
            case 'not-saved':
                return { text: `Not saved - ${word.reason}`, tone: 'error' };
            case 'not-renamed':
                return { text: `Not renamed - ${word.reason}`, tone: 'error' };
            case 'not-valid':
                return { text: 'not valid JSON', tone: 'warning' };
        }
    }
    return dirty ? { text: 'unsaved', tone: 'quiet' } : null;
}

export function questionWords(question: DocumentQuestion, name: string): AskRequest<DocumentAnswer> {
    switch (question) {
        case 'leave':
            return {
                title: `Discard your changes to ${name}?`,
                message: 'The file keeps what it had when it was last saved.',
                choices: [
                    { label: 'Keep editing', value: 'keep' },
                    { label: 'Discard', value: 'discard', tone: 'danger' },
                ],
                dismiss: 'keep',
                initial: 'keep',
            };
        case 'close':
            return {
                title: `Save your changes to ${name}?`,
                message: 'Closing the tab without saving loses them.',
                choices: [
                    { label: 'Cancel', value: 'keep' },
                    { label: 'Discard', value: 'discard', tone: 'danger' },
                    { label: 'Save', value: 'save', tone: 'primary' },
                ],
                dismiss: 'keep',
                initial: 'save',
            };
        case 'reload':
            return {
                title: `Read ${name} from disk again?`,
                message: 'Your changes since the last save are lost.',
                choices: [
                    { label: 'Keep editing', value: 'keep' },
                    { label: 'Reload', value: 'discard', tone: 'danger' },
                ],
                dismiss: 'keep',
                initial: 'keep',
            };
    }
}

export interface MenuRow {
    readonly label: string;
    readonly checked?: () => boolean;
    readonly chosen?: () => boolean;
    readonly key?: string;
    readonly detail?: string;
    readonly disabled?: boolean;
    readonly run: () => void;
}

function headingRows(documentRef: Document): MenuRow[] {
    const changed = (): void => {
        applyHeadingModes(documentRef);
        documentRef.dispatchEvent(new CustomEvent(HEADING_MODE_EVENT));
    };
    return [
        {
            label: 'Heading colours',
            checked: headingColours,
            run: () => {
                try {
                    localStorage.setItem(HEADING_COLOR_PREF_KEY, headingColours() ? 'false' : 'true');
                } catch {   }
                changed();
            },
        },
        {
            label: 'Heading tree',
            checked: headingTree,
            run: () => {
                try {
                    localStorage.setItem(HEADING_TREE_PREF_KEY, headingTree() ? 'false' : 'true');
                } catch {   }
                changed();
            },
        },
    ];
}

function menuRows(kind: DocumentKind, actions: DocumentHeadActions, documentRef: Document): MenuRow[][] {
    const pathRow: MenuRow = { label: 'Copy path', run: () => actions.copyPath() };
    switch (kind) {
        case 'markdown':
            return [headingRows(documentRef), [{ label: 'Outline', run: () => actions.outline() }, pathRow]];
        case 'json':
            return [[{ label: 'Copy formatted', run: () => actions.copyFormatted() }, pathRow]];
        case 'gitignore':
        case 'code':
            return [[pathRow]];
        case 'image':
            return [];
    }
}

function editRows(
    head: HTMLElement,
    facts: DocumentHeadFacts,
    actions: DocumentHeadActions,
    editing: EditState,
    documentRef: Document,
): MenuRow[][] {
    const { controls } = editing;
    const file: MenuRow[] = [];
    if (controls.saveAs !== undefined) file.push({ label: 'Save As…', run: () => void controls.saveAs?.() });
    if (controls.rename !== undefined && facts.path !== '') {
        file.push({ label: 'Rename…', run: () => startRename(head, facts.path) });
    }
    const tools: MenuRow[] = [];
    if (controls.formatDocument !== undefined) tools.push({ label: 'Format document', run: () => controls.formatDocument?.() });
    if (controls.codeEditor !== undefined) tools.push({ label: 'Open in Code Editor', run: () => controls.codeEditor?.() });
    const copies: MenuRow[] = [{ label: 'Copy', run: () => actions.copy(controls.text()) }];
    if (facts.path !== '') copies.push({ label: 'Copy path', run: () => actions.copyPath() });
    return [file, facts.kind === 'markdown' ? headingRows(documentRef) : [], tools, copies]
        .filter((group) => group.length > 0);
}

const menus = new WeakMap<HTMLElement, DockPopupHandle>();
const draws = new WeakMap<HTMLElement, number>();
const drawn = new WeakMap<HTMLElement, { facts: DocumentHeadFacts; actions: DocumentHeadActions; editing: EditState | null }>();

function closeMenu(head: HTMLElement): void {
    const open = menus.get(head);
    if (open === undefined) return;
    menus.delete(head);
    open.close();
    head.querySelector('.document-head__more')?.setAttribute('aria-expanded', 'false');
}

function openMenu(head: HTMLElement, more: HTMLButtonElement, name: string, rows: MenuRow[][]): void {
    const handle = openRowMenu(more, name, rows, {
        close: () => {
            closeMenu(head);
            more.focus();
        },
        dismissed: (reason) => {
            if (menus.get(head) !== handle) return;
            closeMenu(head);
            if (reason === 'escape') more.focus();
        },
    }, `More for ${name}`);
    menus.set(head, handle);
    more.setAttribute('aria-expanded', 'true');
}

export function openRowMenu(
    anchor: HTMLElement,
    name: string,
    rows: MenuRow[][],
    on: { close(): void; dismissed(reason: DockPopupDismissReason): void },
    label: string = name,
): DockPopupHandle {
    const documentRef = anchor.ownerDocument;
    const root = documentRef.createElement('div');
    root.className = 'document-head-menu ui-menu ui-menu--plain';
    root.setAttribute('role', 'menu');
    root.setAttribute('aria-label', label);
    const caption = documentRef.createElement('div');
    caption.className = 'document-head-menu__caption ui-menu__caption';
    caption.setAttribute('role', 'presentation');
    caption.textContent = name;
    root.append(caption);
    const buttons: HTMLButtonElement[] = [];
    rows.forEach((group, index) => {
        if (index > 0) {
            const rule = documentRef.createElement('div');
            rule.className = 'document-head-menu__rule ui-menu__rule';
            rule.setAttribute('role', 'separator');
            root.append(rule);
        }
        for (const row of group) {
            const button = documentRef.createElement('button');
            button.type = 'button';
            button.className = 'document-head-menu__row ui-menu__row';
            button.tabIndex = -1;
            if (row.disabled === true) button.disabled = true;
            if (row.key !== undefined) {
                const key = documentRef.createElement('span');
                key.className = 'document-head-menu__key ui-menu__key';
                key.setAttribute('aria-hidden', 'true');
                key.textContent = row.key;
                button.append(key);
                button.setAttribute('aria-keyshortcuts', row.key);
                button.dataset.key = row.key;
            }
            const words = documentRef.createElement('span');
            words.className = 'document-head-menu__words ui-menu__words';
            words.textContent = row.label;
            button.append(words);
            if (row.detail !== undefined && row.detail !== '') {
                const detail = documentRef.createElement('span');
                detail.className = 'document-head-menu__detail ui-menu__detail';
                detail.textContent = row.detail;
                button.append(' ', detail);
            }
            if (row.checked !== undefined) {
                button.setAttribute('role', 'menuitemcheckbox');
                const state = documentRef.createElement('span');
                state.className = 'document-head-menu__state ui-menu__state';
                button.append(state);
                const paint = (): void => {
                    const on = row.checked?.() === true;
                    button.setAttribute('aria-checked', String(on));
                    state.textContent = on ? 'On' : 'Off';
                };
                paint();
                button.addEventListener('click', () => {
                    row.run();
                    paint();
                });
            } else {
                button.setAttribute('role', row.chosen !== undefined ? 'menuitemradio' : 'menuitem');
                if (row.chosen !== undefined) button.setAttribute('aria-checked', String(row.chosen()));
                button.addEventListener('click', () => {
                    on.close();
                    row.run();
                });
            }
            buttons.push(button);
            root.append(button);
        }
    });
    const live = (): HTMLButtonElement[] => buttons.filter((button) => !button.disabled);
    root.addEventListener('keydown', (event) => {
        if (event.isComposing) return;
        const picked = event.metaKey || event.ctrlKey || event.altKey
            ? undefined
            : live().find((button) => button.dataset.key === event.key);
        if (picked !== undefined) {
            event.preventDefault();
            picked.click();
            return;
        }
        const rows = live();
        const at = rows.findIndex((button) => button === documentRef.activeElement);
        let next: number | null = null;
        if (event.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % rows.length;
        else if (event.key === 'ArrowUp') next = at <= 0 ? rows.length - 1 : at - 1;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = rows.length - 1;
        else if (event.key === 'Tab') {
            event.preventDefault();
            on.close();
            return;
        }
        if (next === null) return;
        event.preventDefault();
        rows[next]?.focus();
    });
    const handle = openDockPopup({
        anchor,
        content: root,
        label,
        className: 'dock-popup--head',
        prefer: 'below',
        within: anchor.closest<HTMLElement>('[role="region"]'),
        onDismiss: (reason) => on.dismissed(reason),
    });
    (live().find((button) => button.getAttribute('role') === 'menuitemradio' && button.getAttribute('aria-checked') === 'true')
        ?? live()[0])?.focus();
    return handle;
}

function control(documentRef: Document, className: string, words: string, name: string): HTMLButtonElement {
    const button = documentRef.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = words;
    button.setAttribute('aria-label', name);
    button.title = name;
    return button;
}

function action(documentRef: Document, key: string, words: string, name: string, run: () => void, primary = false): HTMLButtonElement {
    const button = control(documentRef, primary
        ? 'document-head__action document-head__action--primary ui-button ui-button--small ui-button--primary'
        : 'document-head__action ui-button ui-button--quiet ui-button--small', words, name);
    button.dataset.action = key;
    button.addEventListener('click', run);
    return button;
}

function editButtons(documentRef: Document, name: string, editing: EditState): HTMLButtonElement[] {
    const { controls, session, word, dirty } = editing;
    const save = (): HTMLButtonElement => action(documentRef, 'save', 'Save', `Save ${name}`, () => void controls.save(), true);
    const leave = (words: 'Done' | 'Cancel'): HTMLButtonElement => action(
        documentRef,
        words.toLowerCase(),
        words,
        words === 'Done' ? `Done editing ${name}` : `Stop editing ${name} without saving`,
        () => void session.leave(),
    );
    if (word?.kind === 'not-valid') {
        const out: HTMLButtonElement[] = [];
        if (controls.codeEditor !== undefined) {
            out.push(action(documentRef, 'code-editor', 'Code Editor', `Fix ${name} in the code editor`, () => controls.codeEditor?.(), true));
        }
        out.push(leave('Done'));
        return out;
    }
    if (word?.kind === 'changed-on-disk') {
        return [
            action(documentRef, 'reload', 'Reload', `Read ${name} from disk again`, () => void session.reload()),
            action(documentRef, 'keep', 'Keep mine', `Keep your text; Save writes it over the file`, () => session.say(null)),
            save(),
        ];
    }
    if (word?.kind === 'not-saved') {
        return [
            action(documentRef, 'retry', 'Retry', `Try to save ${name} again`, () => void controls.save()),
            leave('Cancel'),
        ];
    }
    const out: HTMLButtonElement[] = [];
    const row = controls.formatRow;
    if (row !== undefined) {
        const format = action(documentRef, 'format', 'Format', 'Show the formatting row', () => {
            row.toggle();
            format.setAttribute('aria-pressed', String(row.shown()));
        });
        format.setAttribute('aria-pressed', String(row.shown()));
        out.push(format);
    }
    if (dirty) out.push(leave('Cancel'), save());
    else out.push(leave('Done'));
    return out;
}

function startRename(head: HTMLElement, path: string): void {
    const last = drawn.get(head);
    const controls = last?.editing?.controls;
    const where = head.querySelector<HTMLElement>('.document-head__where');
    if (last === undefined || controls?.rename === undefined || where === null) return;
    const documentRef = head.ownerDocument;
    const name = headName(path);
    const input = documentRef.createElement('input');
    input.type = 'text';
    input.className = 'document-head__name-input ui-field ui-field--small';
    input.value = name;
    input.setAttribute('aria-label', `Rename ${name}`);
    input.spellcheck = false;
    where.replaceChildren(input);
    input.focus();
    const dated = name.match(/^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}(?:-\d{2})?-/);
    const dot = name.lastIndexOf('.');
    const start = dated !== null ? dated[0].length : 0;
    input.setSelectionRange(start, dot > start ? dot : name.length);

    let settled = false;
    const finish = (rename: boolean): void => {
        if (settled) return;
        settled = true;
        const next = input.value.trim();
        if (rename && next !== '' && next !== name) {
            void controls.rename?.(next).catch(() => undefined).finally(() => {
                if (input.isConnected) redraw(head);
            });
            return;
        }
        redraw(head);
    };
    input.addEventListener('keydown', (event) => {
        if (event.isComposing) return;
        if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            finish(true);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            finish(false);
        }
    });
    input.addEventListener('blur', () => finish(true));
}

function redraw(head: HTMLElement): void {
    const last = drawn.get(head);
    if (last !== undefined) drawDocumentHead(head, last.facts, last.actions, last.editing);
}

export const HEAD_FOLDER_MIN_PX = 96;

function markFold(part: HTMLElement | null, rank: number): void {
    if (part !== null) part.dataset.foldRank = String(rank);
}

export function fitDocumentHead(head: HTMLElement): string[] {
    const parts = Array.from(head.querySelectorAll<HTMLElement>('[data-fold-rank]'))
        .sort((a, b) => Number(a.dataset.foldRank) - Number(b.dataset.foldRank));
    for (const part of parts) delete part.dataset.folded;
    const more = head.querySelector<HTMLElement>('.document-head__more');
    const moreOwn = more?.dataset.rows === 'true';
    if (more !== null && !moreOwn) more.hidden = true;
    if (head.hidden || head.clientWidth === 0) return [];
    const folder = head.querySelector<HTMLElement>('.document-head__folder');
    const fits = (): boolean => folder === null
        || folder.dataset.folded === 'true'
        || folder.clientWidth >= Math.min(HEAD_FOLDER_MIN_PX, folder.scrollWidth);
    const folded: string[] = [];
    if (!fits() && more !== null) more.hidden = false;
    for (const part of parts) {
        if (fits()) break;
        if (part.hidden) continue;
        part.dataset.folded = 'true';
        folded.push(part.className.split(' ').find((name) => name.startsWith('document-head__')) ?? part.className);
    }
    if (folded.length === 0 && more !== null && !moreOwn) more.hidden = true;
    const time = head.querySelector<HTMLElement>('.document-head__time');
    const sep = head.querySelector<HTMLElement>('.document-head__sep');
    if (sep !== null) {
        if (time?.dataset.folded === 'true' || folder?.dataset.folded === 'true') sep.dataset.folded = 'true';
        else delete sep.dataset.folded;
    }
    return folded;
}

const fitters = new WeakMap<HTMLElement, ResizeObserver>();

function watchFit(head: HTMLElement): void {
    if (!fitters.has(head)) {
        const Observer = head.ownerDocument.defaultView?.ResizeObserver;
        if (Observer !== undefined) {
            const observer = new Observer(() => fitDocumentHead(head));
            observer.observe(head);
            fitters.set(head, observer);
        }
    }
    fitDocumentHead(head);
}

function foldedRows(head: HTMLElement): MenuRow[] {
    return Array.from(head.querySelectorAll<HTMLElement>('[data-folded="true"]'))
        .filter((part) => part instanceof HTMLButtonElement)
        .map((part) => ({
            label: part.classList.contains('document-head__folder') ? part.getAttribute('aria-label') ?? '' : part.textContent ?? '',
            run: () => part.click(),
        }));
}

export function drawDocumentHead(
    head: HTMLElement,
    facts: DocumentHeadFacts | null,
    actions: DocumentHeadActions,
    editing: EditState | null = null,
): void {
    closeMenu(head);
    const draw = (draws.get(head) ?? 0) + 1;
    draws.set(head, draw);
    if (facts === null) {
        drawn.delete(head);
        head.replaceChildren();
        head.removeAttribute('aria-label');
        head.hidden = true;
        return;
    }
    drawn.set(head, { facts, actions, editing });
    const documentRef = head.ownerDocument;
    const focused = documentRef.activeElement instanceof HTMLElement && head.contains(documentRef.activeElement)
        ? documentRef.activeElement.dataset.action ?? ''
        : null;
    applyHeadingModes(documentRef);
    const untitled = facts.path === '';
    const name = untitled ? 'New document' : headName(facts.path);
    const folder = headFolder(facts.path);
    head.setAttribute('aria-label', name);
    head.dataset.kind = facts.kind;
    head.dataset.editing = String(editing !== null);

    const where = documentRef.createElement('span');
    where.className = 'document-head__where';
    let folderButton: HTMLButtonElement | null = null;
    if (folder !== '') {
        const open = control(documentRef, 'document-head__folder ui-link ui-link--quiet', folder, `Show ${folder} in Files`);
        open.dataset.action = 'folder';
        const full = fullFolder(facts.path);
        open.addEventListener('click', () => actions.showFolder(full));
        where.append(open);
        folderButton = open;
    } else if (untitled) {
        const words = documentRef.createElement('span');
        words.className = 'document-head__untitled';
        words.textContent = name;
        where.append(words);
    }
    const sep = documentRef.createElement('span');
    sep.className = 'document-head__sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';
    sep.hidden = true;
    const time = documentRef.createElement('span');
    time.className = 'document-head__time';
    time.hidden = true;
    where.append(sep, time);

    const said = editing === null ? null : editWords(editing.word, editing.dirty);
    if (said !== null) {
        const word = documentRef.createElement('span');
        word.className = 'document-head__word ui-state-word';
        word.dataset.tone = said.tone === 'error' ? 'danger' : said.tone === 'quiet' ? 'neutral' : said.tone;
        word.setAttribute('role', said.tone === 'error' ? 'alert' : 'status');
        word.textContent = said.text;
        where.append(word);
        sep.hidden = folder === '' && !untitled;
    }

    const doing = documentRef.createElement('span');
    doing.className = 'document-head__actions';
    if (editing !== null) {
        doing.append(...editButtons(documentRef, name, editing));
    } else if (facts.kind === 'image') {
        const copyPath = control(documentRef, 'document-head__action ui-button ui-button--quiet ui-button--small', 'Copy path', `Copy the path of ${name}`);
        copyPath.addEventListener('click', () => actions.copyPath());
        doing.append(copyPath);
    } else {
        const edit = control(documentRef, 'document-head__action ui-button ui-button--quiet ui-button--small', 'Edit', `Edit ${name}`);
        edit.dataset.action = 'edit';
        edit.addEventListener('click', () => actions.edit());
        const copy = control(documentRef, 'document-head__action ui-button ui-button--quiet ui-button--small', 'Copy', `Copy the text of ${name}`);
        copy.dataset.action = 'copy';
        copy.addEventListener('click', () => actions.copyText());
        doing.append(edit, copy);
    }
    if (editing === null) {
        markFold(doing.querySelector<HTMLElement>('[data-action="copy"]'), 1);
        markFold(time, 2);
        markFold(folderButton, 3);
    } else {
        markFold(doing.querySelector<HTMLElement>('[data-action="format"]'), 1);
        markFold(doing.querySelector<HTMLElement>('[data-action="cancel"]'), 2);
        markFold(time, 3);
        markFold(folderButton, 4);
    }

    const rows = editing !== null ? editRows(head, facts, actions, editing, documentRef) : menuRows(facts.kind, actions, documentRef);
    const more = control(documentRef, 'document-head__action document-head__more ui-button ui-button--quiet ui-button--small', '…', `More for ${name}`);
    more.dataset.action = 'more';
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', () => {
        if (menus.has(head)) {
            closeMenu(head);
            return;
        }
        const withFolded = [foldedRows(head), ...rows].filter((group) => group.length > 0);
        const caption = time.dataset.folded === 'true' && !time.hidden && time.textContent
            ? `${name} · ${time.textContent}`
            : name;
        openMenu(head, more, caption, withFolded);
    });
    more.dataset.rows = String(rows.length > 0);
    more.hidden = rows.length === 0;
    doing.append(more);

    head.replaceChildren(where, doing);
    head.hidden = false;
    watchFit(head);
    if (focused !== null) {
        const again = (focused === '' ? null : head.querySelector<HTMLElement>(`[data-action="${focused}"]`))
            ?? doing.querySelector<HTMLElement>('button');
        again?.focus();
    }

    if (said !== null || untitled) return;
    actions.modified(facts.path).then((iso) => {
        if (draws.get(head) !== draw || iso === null) return;
        const words = headTime(iso);
        if (words === '') return;
        time.textContent = `modified ${words}`;
        time.hidden = false;
        sep.hidden = folder === '';
        fitDocumentHead(head);
    }).catch(() => undefined);
}
