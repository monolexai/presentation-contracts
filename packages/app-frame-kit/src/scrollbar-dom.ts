import { mountScrollbar, type Scrollbar } from "./scrollbar-core";

export interface DomScrollbarOptions {
  readonly trackClass: string;
  readonly thumbClass: string;
  readonly scrollClass: string;
  readonly floating?: boolean;
  readonly sideways?: boolean;
}

export interface DomScrollbars {
  refresh(): void;
  destroy(): void;
}

class DomScrollbar {
  private readonly core: Scrollbar;
  private readonly view: Window & typeof globalThis;
  private raf: number | null = null;
  private readonly resize: ResizeObserver | null;
  private readonly content: MutationObserver;
  private readonly intersection: IntersectionObserver | null;
  private inView = true;

  constructor(private readonly element: HTMLElement, parent: HTMLElement, options: DomScrollbarOptions) {
    const view = element.ownerDocument.defaultView;
    if (view === null) throw new Error("a mounted scrollbar needs a document window");
    this.view = view;
    element.classList.add(options.scrollClass);
    this.core = mountScrollbar({
      host: parent, hover: element, trackClass: options.trackClass, thumbClass: options.thumbClass,
      round: Math.floor, wheel: true,
      state: () => {
        const style = view.getComputedStyle(element);
        const axes = (style.overflowY || style.overflow).trim().split(/\s+/);
        const vertical = axes.length > 1 ? axes[1] : axes[0];
        return { total: element.scrollHeight, viewport: element.clientHeight, offset: element.scrollTop,
          visible: this.inView && !element.hidden && style.display !== "none" && style.visibility !== "hidden"
            && (vertical === "auto" || vertical === "scroll") && element.scrollHeight > element.clientHeight + 1 };
      },
      scrollTo: (offset) => { element.scrollTop = offset; },
      place: (track) => {
        const host = element.parentElement;
        if (host !== null) {
          const position = view.getComputedStyle(host).position;
          if (position === "static" || position === "") host.style.position = "relative";
          if (track.parentElement !== host) host.append(track);
        }
        const width = track.offsetWidth || Number.parseFloat(view.getComputedStyle(track).width) || 10;
        track.style.top = `${element.offsetTop}px`;
        track.style.left = `${element.offsetLeft + element.offsetWidth - width}px`;
        const height = element.offsetHeight || element.clientHeight;
        track.style.height = `${height}px`;
        return height;
      },
    });
    element.addEventListener("scroll", this.request, { passive: true });
    this.resize = typeof view.ResizeObserver === "function" ? new view.ResizeObserver(this.request) : null;
    this.resize?.observe(element);
    this.resize?.observe(parent);
    this.content = new view.MutationObserver(this.request);
    this.content.observe(element, { childList: true, subtree: true, characterData: true });
    this.intersection = typeof view.IntersectionObserver === "function"
      ? new view.IntersectionObserver(entries => {
          for (const entry of entries) this.inView = entry.isIntersecting;
          this.request();
        }) : null;
    this.intersection?.observe(element);
  }

  readonly request = (): void => {
    if (this.raf !== null) return;
    this.raf = this.view.requestAnimationFrame(() => { this.raf = null; this.core.refresh(); });
  };

  refresh(): void { this.core.refresh(); }

  destroy(): void {
    if (this.raf !== null) this.view.cancelAnimationFrame(this.raf);
    this.raf = null;
    this.element.removeEventListener("scroll", this.request);
    this.resize?.disconnect();
    this.content.disconnect();
    this.intersection?.disconnect();
    this.core.destroy();
  }
}

function px(value: string): number { return Number.parseFloat(value) || 0; }

function unregistered(doc: Document, start: Element, owns: (element: HTMLElement) => boolean, across = false): HTMLElement | null {
  const view = doc.defaultView;
  if (view === null) return null;
  let node: Element | null = start;
  while (node !== null && node !== doc.body && node !== doc.documentElement) {
    const current: Element = node;
    node = current.parentElement;
    if (!(current instanceof view.HTMLElement)) continue;
    if (across ? current.scrollWidth <= current.clientWidth + 1 : current.scrollHeight <= current.clientHeight + 1) continue;
    const style = view.getComputedStyle(current);
    const overflow = across ? style.overflowX : style.overflowY;
    if (overflow !== "auto" && overflow !== "scroll") continue;
    if (owns(current) || style.getPropertyValue("scrollbar-width") === "none") return null;
    const gutter = across
      ? current.offsetHeight - current.clientHeight - px(style.borderTopWidth) - px(style.borderBottomWidth)
      : current.offsetWidth - current.clientWidth - px(style.borderLeftWidth) - px(style.borderRightWidth);
    return gutter > 0 ? null : current;
  }
  return null;
}

function mountFloating(doc: Document, owns: (element: HTMLElement) => boolean, options: DomScrollbarOptions): DomScrollbars {
  const view = doc.defaultView;
  if (view === null) return { refresh() {}, destroy() {} };
  let target: HTMLElement | null = null;
  let wide: HTMLElement | null = null;
  let raf: number | null = null;
  let core: Scrollbar | null = null;
  let side: Scrollbar | null = null;
  const corner = (other: number | undefined): number => target !== null && target === wide ? other || 10 : 0;
  const mount = (): Scrollbar => mountScrollbar({
    host: doc.body, hover: doc.body,
    trackClass: `${options.trackClass} overlay-scrollbar-track--floating is-hover`, thumbClass: options.thumbClass,
    round: Math.floor, wheel: true,
    state: () => ({ total: target?.scrollHeight ?? 0, viewport: target?.clientHeight ?? 0,
      offset: target?.scrollTop ?? 0, visible: target !== null && target.isConnected }),
    scrollTo: (offset) => { if (target !== null) target.scrollTop = offset; },
    place: (track) => {
      if (target === null) return 0;
      const rect = target.getBoundingClientRect();
      const style = view.getComputedStyle(target);
      const width = track.offsetWidth || Number.parseFloat(view.getComputedStyle(track).width) || 10;
      const height = target.clientHeight - corner(side?.track.offsetHeight);
      track.style.top = `${rect.top + px(style.borderTopWidth)}px`;
      track.style.left = `${rect.right - px(style.borderRightWidth) - width}px`;
      track.style.height = `${height}px`;
      return height;
    },
  });
  const mountSide = (): Scrollbar => mountScrollbar({
    host: doc.body, hover: doc.body, axis: "x",
    trackClass: `${options.trackClass} overlay-scrollbar-track--floating overlay-scrollbar-track--sideways is-hover`,
    thumbClass: options.thumbClass,
    round: Math.floor, wheel: true,
    state: () => ({ total: wide?.scrollWidth ?? 0, viewport: wide?.clientWidth ?? 0,
      offset: wide?.scrollLeft ?? 0, visible: wide !== null && wide.isConnected }),
    scrollTo: (offset) => { if (wide !== null) wide.scrollLeft = offset; },
    place: (track) => {
      if (wide === null) return 0;
      const rect = wide.getBoundingClientRect();
      const style = view.getComputedStyle(wide);
      const height = track.offsetHeight || Number.parseFloat(view.getComputedStyle(track).height) || 10;
      const width = wide.clientWidth - corner(core?.track.offsetWidth);
      track.style.left = `${rect.left + px(style.borderLeftWidth)}px`;
      track.style.top = `${rect.bottom - px(style.borderBottomWidth) - height}px`;
      track.style.width = `${width}px`;
      return width;
    },
  });
  const request = (): void => {
    if ((core === null && side === null) || raf !== null) return;
    raf = view.requestAnimationFrame(() => { raf = null; core?.refresh(); side?.refresh(); });
  };
  const dragging = (): boolean => core?.track.classList.contains("is-dragging") === true
    || side?.track.classList.contains("is-dragging") === true;
  const over = (event: Event): void => {
    if (dragging()) return;
    if (event.target instanceof view.Node && (core?.track.contains(event.target) || side?.track.contains(event.target))) return;
    const start = event.target instanceof view.Element ? event.target : null;
    target = start === null ? null : unregistered(doc, start, owns);
    if (target !== null && core === null) core = mount();
    if (options.sideways) {
      wide = start === null ? null : unregistered(doc, start, owns, true);
      if (wide !== null && side === null) side = mountSide();
    }
    request();
  };
  const leave = (): void => {
    if (dragging()) return;
    target = null;
    wide = null;
    request();
  };
  doc.addEventListener("pointerover", over, { capture: true, passive: true });
  doc.documentElement.addEventListener("pointerleave", leave);
  doc.addEventListener("scroll", request, { capture: true, passive: true });
  view.addEventListener("resize", request, { passive: true });
  return { refresh: () => { core?.refresh(); side?.refresh(); }, destroy: () => {
    if (raf !== null) view.cancelAnimationFrame(raf);
    doc.removeEventListener("pointerover", over, true);
    doc.documentElement.removeEventListener("pointerleave", leave);
    doc.removeEventListener("scroll", request, true);
    view.removeEventListener("resize", request);
    core?.destroy();
    side?.destroy();
  } };
}

export function mountDomScrollbars(doc: Document, selectors: readonly string[], options: DomScrollbarOptions): DomScrollbars {
  const view = doc.defaultView;
  const selector = selectors.join(", ");
  const instances = new Map<HTMLElement, DomScrollbar>();
  if (view === null || selector === "" || doc.body === null) return { refresh() {}, destroy() {} };
  const attach = (element: Element): void => {
    if (!(element instanceof view.HTMLElement) || element.parentElement === null) return;
    const mounted = instances.get(element);
    if (mounted !== undefined) { mounted.request(); return; }
    instances.set(element, new DomScrollbar(element, element.parentElement, options));
  };
  const scan = (node: Element): void => {
    if (node.matches(selector)) attach(node);
    node.querySelectorAll(selector).forEach(attach);
  };
  scan(doc.documentElement);
  const floating = options.floating ? mountFloating(doc, (element) => instances.has(element), options) : null;
  const observer = new view.MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "attributes" && mutation.target instanceof view.Element) {
        scan(mutation.target);
        for (const [element, instance] of instances) if (mutation.target.contains(element)) instance.request();
      }
      for (const node of mutation.addedNodes) if (node instanceof view.Element) scan(node);
    }
    for (const [element, instance] of instances) {
      if (!element.isConnected) { instance.destroy(); instances.delete(element); }
    }
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true,
    attributes: true, attributeFilter: ["class", "style", "hidden"] });
  const refresh = (): void => { for (const instance of instances.values()) instance.refresh(); floating?.refresh(); };
  view.addEventListener("resize", refresh, { passive: true });
  return { refresh, destroy: () => {
    observer.disconnect();
    view.removeEventListener("resize", refresh);
    for (const instance of instances.values()) instance.destroy();
    instances.clear();
    floating?.destroy();
  } };
}
