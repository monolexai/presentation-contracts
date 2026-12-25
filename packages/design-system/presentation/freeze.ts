export const THEME_SWITCHING_CLASS = 'theme-switching';

let latest = 0;

export interface FreezeDocument {
  documentElement: { classList: { add(name: string): void; remove(name: string): void } };
  defaultView?: { requestAnimationFrame?(callback: () => void): unknown } | null;
}

export function freezeTransitions(doc: FreezeDocument): void {
  const root = doc.documentElement;
  const mine = ++latest;
  root.classList.add(THEME_SWITCHING_CLASS);
  const release = (): void => {
    if (mine === latest) root.classList.remove(THEME_SWITCHING_CLASS);
  };
  const win = doc.defaultView;
  const frame = win && typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame.bind(win) : null;
  if (!frame) {
    release();
    return;
  }
  frame(() => { frame(release); });
}
