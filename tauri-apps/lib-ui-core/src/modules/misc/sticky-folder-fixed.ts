interface CachedItem {
  el: HTMLElement;
  top: number;
  bottom: number;
  depth: number;
  isFolder: boolean;
}

export class StickyFolderFixed {
  private container: HTMLElement | null = null;
  private scrollHandler: (() => void) | null = null;
  private rafPending = false;
  private layoutCache: CachedItem[] = [];
  private itemHeight = 20;
  private prevSticky = new Map<HTMLElement, number>();

  init(container: HTMLElement): void {
    this.container = container;
    this.setupScrollHandler();
    this.rebuildLayoutCache();
    this.updateStickyOnScroll();
  }

  invalidate(): void {
    this.rebuildLayoutCache();
    this.updateStickyOnScroll();
  }

  private setupScrollHandler(): void {
    if (this.scrollHandler && this.container) {
      this.container.removeEventListener("scroll", this.scrollHandler);
    }

    this.scrollHandler = () => {
      if (this.rafPending) return;
      this.rafPending = true;
      requestAnimationFrame(() => {
        this.rafPending = false;
        this.updateStickyOnScroll();
      });
    };

    this.container?.addEventListener("scroll", this.scrollHandler);
  }

  private rebuildLayoutCache(): void {
    if (!this.container) {
      this.layoutCache = [];
      return;
    }

    const items = Array.from(
      this.container.querySelectorAll<HTMLElement>(
        '.file-item:not([data-removing="true"])'
      )
    );

    const cache: CachedItem[] = new Array(items.length);
    for (let i = 0; i < items.length; i++) {
      const el = items[i];
      const top = el.offsetTop;
      const height = el.offsetHeight;
      const depth = parseInt(
        el.dataset.actualDepth || el.dataset.depth || "0",
        10,
      );
      cache[i] = {
        el,
        top,
        bottom: top + height,
        depth,
        isFolder: el.classList.contains("folder-item"),
      };
    }
    this.layoutCache = cache;
    this.itemHeight = items.length > 0 ? items[0].offsetHeight : 20;

    if (this.prevSticky.size > 0) {
      const live = new Set<HTMLElement>(items);
      for (const el of this.prevSticky.keys()) {
        if (!live.has(el)) this.prevSticky.delete(el);
      }
    }
  }

  private updateStickyOnScroll(): void {
    if (!this.container || this.layoutCache.length === 0) return;

    const visibleTop = this.container.scrollTop;
    const itemHeight = this.itemHeight;
    const cache = this.layoutCache;

    const target = new Map<HTMLElement, number>();
    const lastStickyByDepth = new Map<number, HTMLElement>();

    for (let i = 0; i < cache.length; i++) {
      const c = cache[i];
      if (!c.isFolder) continue;

      let hasDeepChildren = false;
      let deepChildrenEnd = c.bottom;
      for (let j = i + 1; j < cache.length; j++) {
        const next = cache[j];
        if (next.depth > c.depth) {
          hasDeepChildren = true;
          deepChildrenEnd = next.bottom;
        } else {
          break;
        }
      }

      const earlyTrigger = c.depth > 0 ? itemHeight : 0;
      if (
        hasDeepChildren &&
        c.top < visibleTop + earlyTrigger &&
        deepChildrenEnd > visibleTop
      ) {
        const prevAtDepth = lastStickyByDepth.get(c.depth);
        if (prevAtDepth) target.delete(prevAtDepth);
        target.set(c.el, c.depth);
        lastStickyByDepth.set(c.depth, c.el);
      }
    }

    for (const [el, depth] of this.prevSticky) {
      const newDepth = target.get(el);
      if (newDepth === undefined) {
        el.classList.remove("sticky-folder", `depth-${depth}`);
      } else if (newDepth !== depth) {
        el.classList.remove(`depth-${depth}`);
      }
    }

    for (const [el, depth] of target) {
      const prevDepth = this.prevSticky.get(el);
      if (prevDepth === undefined) {
        el.classList.add("sticky-folder", `depth-${depth}`);
      } else if (prevDepth !== depth) {
        el.classList.add(`depth-${depth}`);
      }
    }

    this.prevSticky = target;
  }

  destroy(): void {
    if (this.scrollHandler && this.container) {
      this.container.removeEventListener("scroll", this.scrollHandler);
    }
    this.layoutCache = [];
    this.prevSticky.clear();
  }
}

window.StickyFolderFixed = StickyFolderFixed;

export default StickyFolderFixed;
