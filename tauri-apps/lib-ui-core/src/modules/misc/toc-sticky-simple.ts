export class TOCStickySimple {
  private container: HTMLElement | null = null;
  private scrollHandler: (() => void) | null = null;

  init(container?: HTMLElement): void {
    this.container = container || document.getElementById("md-toc-container");
    if (!this.container) return;

    this.scrollHandler = () => {
      requestAnimationFrame(() => this.updateSticky());
    };

    this.container.addEventListener("scroll", this.scrollHandler);
    this.updateSticky();
  }

  private updateSticky(): void {
    if (!this.container) return;

    const items = Array.from(this.container.querySelectorAll(".toc-item")) as HTMLElement[];
    if (items.length === 0) return;

    const scrollTop = this.container.scrollTop;
    const containerHeight = this.container.clientHeight;
    const scrollHeight = this.container.scrollHeight;
    const isNearBottom = scrollTop + containerHeight > scrollHeight - 100;

    items.forEach((item) => {
      item.classList.remove("toc-sticky");
      for (let i = 1; i <= 6; i++) {
        item.classList.remove(`depth-${i}`);
      }
      item.style.top = "";
    });

    if (scrollTop < 40 || isNearBottom) {
      return;
    }

    const stickyItems: HTMLElement[] = [];
    let totalStickyHeight = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const level = parseInt(item.dataset.headerLevel || "1");
      const itemTop = item.offsetTop;
      const itemHeight = item.offsetHeight;

      let rangeEnd = scrollHeight;
      for (let j = i + 1; j < items.length; j++) {
        const nextLevel = parseInt(items[j].dataset.headerLevel || "1");
        if (nextLevel <= level) {
          rangeEnd = items[j].offsetTop;
          break;
        }
      }

      if (itemTop < scrollTop + totalStickyHeight && rangeEnd > scrollTop + totalStickyHeight) {
        const newStickyItems: HTMLElement[] = [];
        let newTotalHeight = 0;

        for (const sticky of stickyItems) {
          const stickyLevel = parseInt(sticky.dataset.headerLevel || "1");
          if (stickyLevel < level) {
            newStickyItems.push(sticky);
            newTotalHeight += sticky.offsetHeight;
          } else {
            sticky.classList.remove("toc-sticky", `depth-${stickyLevel}`);
            sticky.style.top = "";
          }
        }

        stickyItems.length = 0;
        stickyItems.push(...newStickyItems);
        totalStickyHeight = newTotalHeight;

        item.classList.add("toc-sticky", `depth-${level}`);
        item.style.top = `${totalStickyHeight}px`;
        stickyItems.push(item);
        totalStickyHeight += itemHeight;
      }
    }
  }

  destroy(): void {
    if (this.scrollHandler && this.container) {
      this.container.removeEventListener("scroll", this.scrollHandler);

      const items = this.container.querySelectorAll(".toc-item");
      items.forEach((item) => {
        item.classList.remove("toc-sticky");
        for (let i = 1; i <= 6; i++) {
          item.classList.remove(`depth-${i}`);
        }
      });
    }
  }
}

window.TOCStickySimple = TOCStickySimple;

export default TOCStickySimple;
