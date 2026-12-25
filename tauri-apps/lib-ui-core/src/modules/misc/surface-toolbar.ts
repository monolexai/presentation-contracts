export interface SurfaceAction {
    readonly label: string;
    readonly title?: string;
    readonly run: (button: HTMLButtonElement) => void;
}

export function surfaceToolbar(
    documentRef: Document,
    heading: string,
    actions: readonly SurfaceAction[],
    detail?: string,
): HTMLElement {
    const bar = documentRef.createElement('div');
    bar.className = 'surface-toolbar ui-bar ui-bar--doc-head';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', heading);
    const caption = documentRef.createElement('span');
    caption.className = 'surface-toolbar__caption ui-caption ui-caption--inline';
    caption.textContent = heading;
    if (detail) caption.title = detail;
    const doing = documentRef.createElement('span');
    doing.className = 'surface-toolbar__actions';
    for (const action of actions) {
        const button = documentRef.createElement('button');
        button.type = 'button';
        button.className = 'surface-toolbar__action ui-button ui-button--quiet ui-button--small';
        button.textContent = action.label;
        if (action.title) button.title = action.title;
        button.addEventListener('click', () => action.run(button));
        doing.append(button);
    }
    bar.append(caption, doing);
    return bar;
}
