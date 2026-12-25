import { closeFloatingMenu } from "../core/floating-menu";

export type DockPopupDismissReason = "escape" | "outside" | "anchor-gone" | "replaced";

export interface DockPopupOptions {
  readonly anchor: HTMLElement;
  readonly content: HTMLElement;
  readonly label: string;
  readonly className?: string;
  readonly tokenScope?: HTMLElement | null;
  readonly prefer?: DockPopupSide;
  readonly within?: HTMLElement | null;
  readonly onDismiss: (reason: DockPopupDismissReason) => void;
}

export type DockPopupSide = "above" | "below";

export interface DockPopupHandle {
  readonly host: HTMLElement;
  close(): void;
  place(): void;
}

const LAYER_ID = "dock-popup-layer";
const GAP = 8;
const MARGIN = 8;

let current: DockPopupHandle | null = null;
let currentDismiss: ((reason: DockPopupDismissReason) => void) | null = null;

function layerIn(documentRef: Document): HTMLElement {
  const existing = documentRef.getElementById(LAYER_ID);
  if (existing !== null) return existing;
  const layer = documentRef.createElement("div");
  layer.id = LAYER_ID;
  layer.className = "dock-popup-layer";
  documentRef.body.append(layer);
  return layer;
}

export function dockPopupPlacement(
  anchor: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number },
  size: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
  prefer: DockPopupSide = "above",
  within: { readonly left: number; readonly right: number } | null = null,
): { left: number; top: number | null; bottom: number | null; maxHeight: number; above: boolean } {
  const width = Math.min(size.width, viewport.width - 2 * MARGIN);
  const limitRight = Math.min(viewport.width - MARGIN, within === null ? Infinity : within.right);
  const limitLeft = Math.max(MARGIN, within === null ? -Infinity : within.left);
  const start = anchor.left + width <= limitRight ? anchor.left : Math.max(limitLeft, anchor.right - width);
  const left = Math.max(MARGIN, Math.min(start, viewport.width - width - MARGIN));
  const roomAbove = Math.max(0, anchor.top - GAP - MARGIN);
  const roomBelow = Math.max(0, viewport.height - anchor.bottom - GAP - MARGIN);
  const above = prefer === "below"
    ? !(size.height <= roomBelow || roomBelow >= roomAbove)
    : size.height <= roomAbove || roomAbove >= roomBelow;
  return above
    ? { left, top: null, bottom: viewport.height - anchor.top + GAP, maxHeight: roomAbove, above }
    : { left, top: anchor.bottom + GAP, bottom: null, maxHeight: roomBelow, above };
}

export function dismissDockPopup(): void {
  const replaced = current;
  currentDismiss?.("replaced");
  replaced?.close();
}

export function floatingLayerIn(documentRef: Document): HTMLElement {
  return layerIn(documentRef);
}

export function openDockPopup(options: DockPopupOptions): DockPopupHandle {
  dismissDockPopup();
  closeFloatingMenu();
  const { anchor, content } = options;
  const documentRef = anchor.ownerDocument;
  const view = documentRef.defaultView ?? window;
  const home = content.parentNode === null
    ? null
    : { parent: content.parentNode, next: content.nextSibling };

  const host = documentRef.createElement("div");
  host.className = `dock-popup${options.className ? ` ${options.className}` : ""}`;
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-label", options.label);
  const scope = options.tokenScope;
  if (scope) {
    for (const name of Array.from(scope.style)) {
      if (name.startsWith("--")) host.style.setProperty(name, scope.style.getPropertyValue(name));
    }
  }
  host.append(content);
  layerIn(documentRef).append(host);

  let dismissed = false;
  const dismiss = (reason: DockPopupDismissReason): void => {
    if (dismissed) return;
    dismissed = true;
    options.onDismiss(reason);
  };

  const place = (): void => {
    if (!anchor.isConnected) {
      dismiss("anchor-gone");
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const region = options.within?.isConnected === true ? options.within.getBoundingClientRect() : null;
    const spot = dockPopupPlacement(
      rect,
      { width: host.offsetWidth, height: host.scrollHeight },
      { width: view.innerWidth, height: view.innerHeight },
      options.prefer ?? "above",
      region,
    );
    host.style.setProperty("--dock-popup-left", `${spot.left}px`);
    host.style.setProperty("--dock-popup-top", spot.top === null ? "auto" : `${spot.top}px`);
    host.style.setProperty("--dock-popup-bottom", spot.bottom === null ? "auto" : `${spot.bottom}px`);
    host.style.setProperty("--dock-popup-max-height", `${spot.maxHeight}px`);
    host.dataset.placement = spot.above ? "above" : "below";
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    dismiss("escape");
  };
  const onPointerDown = (event: PointerEvent | MouseEvent): void => {
    const target = event.target;
    if (target instanceof Node && (host.contains(target) || anchor.contains(target))) return;
    dismiss("outside");
  };
  documentRef.addEventListener("keydown", onKeyDown, true);
  documentRef.addEventListener("pointerdown", onPointerDown, true);
  view.addEventListener("resize", place);

  let closed = false;
  const handle: DockPopupHandle = {
    host,
    place,
    close(): void {
      if (closed) return;
      closed = true;
      if (current === handle) {
        current = null;
        currentDismiss = null;
      }
      documentRef.removeEventListener("keydown", onKeyDown, true);
      documentRef.removeEventListener("pointerdown", onPointerDown, true);
      view.removeEventListener("resize", place);
      const focusWasInside = host.contains(documentRef.activeElement);
      if (home !== null && home.parent.isConnected) {
        home.parent.insertBefore(content, home.next !== null && home.next.parentNode === home.parent ? home.next : null);
      } else {
        content.remove();
      }
      host.remove();
      if (focusWasInside && anchor.isConnected) anchor.focus();
    },
  };
  current = handle;
  currentDismiss = dismiss;
  place();
  return handle;
}

export function currentDockPopup(): DockPopupHandle | null {
  return current;
}
