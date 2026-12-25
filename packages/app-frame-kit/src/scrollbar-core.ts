export interface ScrollbarState {
  readonly total: number;
  readonly viewport: number;
  readonly offset: number;
  readonly visible: boolean;
}

export interface ScrollbarOptions {
  readonly host: HTMLElement;
  readonly hover: HTMLElement;
  readonly trackClass: string;
  readonly thumbClass: string;
  readonly state: () => ScrollbarState;
  readonly scrollTo: (offset: number) => void;
  readonly pageBy?: (delta: number) => void;
  readonly place?: (track: HTMLElement) => number;
  readonly round?: (value: number) => number;
  readonly wheel?: boolean;
  readonly axis?: "x" | "y";
}

export interface Scrollbar {
  readonly track: HTMLElement;
  readonly thumb: HTMLElement;
  refresh(): void;
  destroy(): void;
}

function clamp(value: number, high: number): number {
  return Math.max(0, Math.min(Number.isFinite(value) ? value : 0, high));
}

export function mountScrollbar(options: ScrollbarOptions): Scrollbar {
  const doc = options.host.ownerDocument;
  const view = doc.defaultView;
  const track = doc.createElement("div");
  const thumb = doc.createElement("div");
  track.className = options.trackClass;
  thumb.className = options.thumbClass;
  track.setAttribute("aria-hidden", "true");
  thumb.setAttribute("aria-hidden", "true");
  track.append(thumb);
  options.host.append(track);
  let destroyed = false;
  let height = -1;
  let top = -1;
  let drag: { kind: "mouse" | "pointer"; pointer: number; at: number; top: number } | null = null;
  const round = options.round ?? Math.round;
  const across = options.axis === "x";
  const length = across ? "width" : "height";
  const along = (event: MouseEvent): number => across ? event.clientX : event.clientY;
  const trackHeight = (): number => Math.max(0, options.place?.(track)
    ?? (across ? track.clientWidth || options.hover.clientWidth : track.clientHeight || options.hover.clientHeight));
  const minHeight = (): number => {
    const value = Number.parseFloat(view?.getComputedStyle(thumb).getPropertyValue("--ui-scrollbar-min-thumb") ?? "");
    return Number.isFinite(value) && value > 0 ? value : 24;
  };
  const refresh = (): void => {
    if (destroyed) return;
    const size = trackHeight();
    const state = options.state();
    const visible = state.visible && size > 0 && Number.isFinite(state.total)
      && state.total > state.viewport && state.viewport > 0;
    track.classList.toggle("is-scrollable", visible);
    if (!visible) {
      thumb.style[length] = "";
      thumb.style.transform = "";
      height = -1;
      top = -1;
      return;
    }
    const nextHeight = Math.min(size, Math.max(minHeight(), round(size * state.viewport / state.total)));
    const travel = Math.max(0, size - nextHeight);
    const nextTop = clamp(round(travel * state.offset / (state.total - state.viewport)), travel);
    if (height !== nextHeight) { thumb.style[length] = `${nextHeight}px`; height = nextHeight; }
    if (top !== nextTop) { thumb.style.transform = `${across ? "translateX" : "translateY"}(${nextTop}px)`; top = nextTop; }
  };
  const enter = (): void => { track.classList.add("is-hover"); };
  const leave = (): void => { track.classList.remove("is-hover"); };
  const end = (): void => {
    drag = null;
    track.classList.remove("is-dragging");
    view?.removeEventListener("mousemove", mouseMove, true);
    view?.removeEventListener("mouseup", mouseUp, true);
    view?.removeEventListener("pointermove", pointerMove, true);
    view?.removeEventListener("pointerup", pointerEnd, true);
    view?.removeEventListener("pointercancel", pointerEnd, true);
    view?.removeEventListener("blur", end);
  };
  const begin = (event: MouseEvent, kind: "mouse" | "pointer", pointer = 0): void => {
    if (destroyed || drag !== null || event.button !== 0 || !track.classList.contains("is-scrollable")) return;
    event.preventDefault();
    event.stopPropagation();
    drag = { kind, pointer, at: along(event), top: Math.max(0, top) };
    track.classList.add("is-dragging");
    view?.addEventListener("mousemove", mouseMove, true);
    view?.addEventListener("mouseup", mouseUp, true);
    view?.addEventListener("pointermove", pointerMove, true);
    view?.addEventListener("pointerup", pointerEnd, true);
    view?.addEventListener("pointercancel", pointerEnd, true);
    view?.addEventListener("blur", end);
  };
  const mouseDown = (event: MouseEvent): void => begin(event, "mouse");
  const pointerDown = (event: PointerEvent): void => {
    begin(event, "pointer", event.pointerId);
    if (drag !== null && typeof thumb.setPointerCapture === "function") thumb.setPointerCapture(event.pointerId);
  };
  const move = (event: MouseEvent, kind: "mouse" | "pointer", pointer = 0): void => {
    if (drag === null || drag.kind !== kind || (kind === "pointer" && drag.pointer !== pointer)) return;
    event.preventDefault();
    const state = options.state();
    const travel = Math.max(0, trackHeight() - Math.max(0, height));
    if (travel > 0) options.scrollTo(clamp(drag.top + along(event) - drag.at, travel) / travel * Math.max(0, state.total - state.viewport));
  };
  const mouseMove = (event: MouseEvent): void => move(event, "mouse");
  const pointerMove = (event: PointerEvent): void => move(event, "pointer", event.pointerId);
  const mouseUp = (): void => { if (drag?.kind === "mouse") end(); };
  const pointerEnd = (event: PointerEvent): void => { if (drag?.kind === "pointer" && drag.pointer === event.pointerId) end(); };
  const page = (event: MouseEvent): void => {
    if (view !== null && event.target instanceof view.Node && thumb.contains(event.target)) return;
    const state = options.state();
    if (!state.visible || state.total <= state.viewport) return;
    const box = track.getBoundingClientRect();
    const at = along(event) - (across ? box.left : box.top);
    const delta = at < top ? -state.viewport : at > top + height ? state.viewport : 0;
    if (delta === 0) return;
    if (options.pageBy !== undefined) options.pageBy(delta);
    else options.scrollTo(clamp(state.offset + delta, state.total - state.viewport));
  };
  const wheel = (event: WheelEvent): void => {
    if (!options.wheel) return;
    const state = options.state();
    if (!state.visible) return;
    event.preventDefault();
    event.stopPropagation();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? state.viewport : 1;
    const step = across && event.deltaX !== 0 ? event.deltaX : event.deltaY;
    options.scrollTo(clamp(state.offset + step * unit, Math.max(0, state.total - state.viewport)));
  };
  options.hover.addEventListener("mouseenter", enter);
  options.hover.addEventListener("mouseleave", leave);
  options.hover.addEventListener("pointerenter", enter);
  options.hover.addEventListener("pointerleave", leave);
  track.addEventListener("pointerenter", enter);
  track.addEventListener("pointerleave", leave);
  track.addEventListener("mousedown", page);
  thumb.addEventListener("mousedown", mouseDown);
  thumb.addEventListener("pointerdown", pointerDown);
  thumb.addEventListener("lostpointercapture", pointerEnd);
  thumb.addEventListener("wheel", wheel, { passive: false });
  refresh();
  return { track, thumb, refresh, destroy: () => {
    if (destroyed) return;
    destroyed = true;
    end();
    options.hover.removeEventListener("mouseenter", enter);
    options.hover.removeEventListener("mouseleave", leave);
    options.hover.removeEventListener("pointerenter", enter);
    options.hover.removeEventListener("pointerleave", leave);
    track.removeEventListener("pointerenter", enter);
    track.removeEventListener("pointerleave", leave);
    track.removeEventListener("mousedown", page);
    thumb.removeEventListener("mousedown", mouseDown);
    thumb.removeEventListener("pointerdown", pointerDown);
    thumb.removeEventListener("lostpointercapture", pointerEnd);
    thumb.removeEventListener("wheel", wheel);
    track.remove();
  } };
}
