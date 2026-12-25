export type FloatingMenuDismissal = "escape" | "outside" | "resize" | "blur" | "replaced";

let current: { readonly dismiss: (reason: FloatingMenuDismissal) => void } | null = null;

export function watchFloatingMenu(
  menu: HTMLElement,
  onDismiss: (reason: FloatingMenuDismissal) => void,
): () => void {
  current?.dismiss("replaced");

  const documentRef = menu.ownerDocument;
  const view = documentRef.defaultView ?? window;
  let watching = true;

  const stop = (): void => {
    if (!watching) return;
    watching = false;
    documentRef.removeEventListener("keydown", onKeyDown, true);
    documentRef.removeEventListener("pointerdown", onPointerDown, true);
    view.removeEventListener("resize", onResize);
    view.removeEventListener("blur", onBlur);
    if (current === entry) current = null;
  };
  const dismiss = (reason: FloatingMenuDismissal): void => {
    if (!watching) return;
    stop();
    onDismiss(reason);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    dismiss("escape");
  };
  const onPointerDown = (event: Event): void => {
    const target = event.target;
    if (target instanceof Node && menu.contains(target)) return;
    dismiss("outside");
  };
  const onResize = (): void => dismiss("resize");
  const onBlur = (): void => dismiss("blur");

  const entry = { dismiss };
  documentRef.addEventListener("keydown", onKeyDown, true);
  documentRef.addEventListener("pointerdown", onPointerDown, true);
  view.addEventListener("resize", onResize);
  view.addEventListener("blur", onBlur);
  current = entry;
  return stop;
}

export function closeFloatingMenu(): void {
  current?.dismiss("replaced");
}
