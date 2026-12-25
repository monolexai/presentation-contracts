import { mountDomScrollbars, type DomScrollbars } from "./scrollbar-dom";
export { mountScrollbar, type Scrollbar, type ScrollbarState, type ScrollbarOptions } from "./scrollbar-core";
export { mountDomScrollbars, type DomScrollbarOptions, type DomScrollbars } from "./scrollbar-dom";

export const OVERLAY_SCROLL_CLASS = "mlx-frame-overlay-scroll";
export const OVERLAY_TRACK_CLASS = "mlx-frame-scroll-track";
export const OVERLAY_THUMB_CLASS = "mlx-frame-scroll-thumb";
export type OverlayScrollbars = DomScrollbars;

export function mountOverlayScrollbars(root: Document, selectors: readonly string[]): OverlayScrollbars {
  return mountDomScrollbars(root, selectors, {
    scrollClass: OVERLAY_SCROLL_CLASS,
    trackClass: OVERLAY_TRACK_CLASS,
    thumbClass: OVERLAY_THUMB_CLASS,
  });
}
