import { openRowMenu } from '../misc/document-head';

export function foldToolbar(toolbar: HTMLElement): () => void {
    const more = toolbar.querySelector<HTMLButtonElement>('.vmd-toolbar__more');
    if (more === null) return () => undefined;
    const items = Array.from(toolbar.querySelectorAll<HTMLElement>('[data-fold]'))
        .sort((a, b) => Number(a.dataset.fold) - Number(b.dataset.fold));

    const tidy = (): void => {
        const kids = Array.from(toolbar.children) as HTMLElement[];
        let groupSince = false;
        kids.forEach((kid, index) => {
            if (kid.classList.contains('toolbar-group')) {
                if (!kid.hidden) groupSince = true;
                return;
            }
            if (!kid.classList.contains('toolbar-divider')) return;
            const groupAfter = kids.slice(index + 1).some((next) => next.classList.contains('toolbar-group') && !next.hidden);
            kid.hidden = !(groupSince && groupAfter);
            if (!kid.hidden) groupSince = false;
        });
    };
    const overflows = (): boolean => toolbar.scrollWidth > toolbar.clientWidth + 1;

    const refold = (): void => {
        if (toolbar.hidden || toolbar.clientWidth === 0) return;
        for (const item of items) item.hidden = false;
        more.hidden = true;
        tidy();
        if (!overflows()) return;
        more.hidden = false;
        for (const item of items) {
            if (!overflows()) break;
            item.hidden = true;
            tidy();
        }
    };

    let menu: ReturnType<typeof openRowMenu> | null = null;
    const closeMenu = (): void => {
        menu?.close();
        menu = null;
        more.setAttribute('aria-expanded', 'false');
    };
    more.addEventListener('click', () => {
        if (menu !== null) {
            closeMenu();
            return;
        }
        const rows = items
            .filter((item) => item.hidden)
            .flatMap((item) => Array.from(item.querySelectorAll<HTMLButtonElement>('button')))
            .map((button) => ({ label: button.getAttribute('aria-label') ?? button.textContent ?? '', run: () => button.click() }));
        if (rows.length === 0) return;
        menu = openRowMenu(more, 'Formatting', [rows], {
            close: () => {
                closeMenu();
                more.focus();
            },
            dismissed: (reason) => {
                closeMenu();
                if (reason === 'escape') more.focus();
            },
        }, more.getAttribute('aria-label') ?? 'More formatting');
        more.setAttribute('aria-expanded', 'true');
    });

    const View = toolbar.ownerDocument.defaultView?.ResizeObserver;
    const observer = View === undefined ? null : new View(() => refold());
    observer?.observe(toolbar);
    refold();
    return () => {
        observer?.disconnect();
        closeMenu();
    };
}
