export class MDSidebarManager {
  private sidebar: HTMLElement;
  private resizeHandle: HTMLElement;

  private isDragging = false;
  private startX = 0;
  private startWidth = 0;

  constructor() {
    this.sidebar = document.getElementById("md-sidebar")!;
    this.resizeHandle = document.getElementById("resizer-t-m")!;

    this.init();
  }

  private init(): void {
    this.setupResize();

    this.loadState();
  }

  private setupResize(): void {
    if (!this.resizeHandle) return;

    this.resizeHandle.addEventListener("mousedown", (e) => {
      this.isDragging = true;
      this.startX = e.clientX;
      this.startWidth = this.sidebar.offsetWidth;
      document.body.style.cursor = "ew-resize";
      document.body.style.userSelect = "none";
    });

    document.addEventListener("mousemove", (e) => {
      if (!this.isDragging) return;
      const delta = e.clientX - this.startX;
      const newWidth = Math.max(200, Math.min(500, this.startWidth + delta));
      this.sidebar.style.width = `${newWidth}px`;
    });

    document.addEventListener("mouseup", () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      this.saveState();
    });
  }

  private saveState(): void {
    const width = this.sidebar.offsetWidth;
    if (width >= 200) {
      localStorage.setItem("md-sidebar-state", JSON.stringify({ width }));
    }
  }

  private loadState(): void {
    try {
      const saved = localStorage.getItem("md-sidebar-state");
      if (saved) {
        const state = JSON.parse(saved);
        if (state.width && state.width >= 200) {
          this.sidebar.style.width = `${state.width}px`;
        }
      }
    } catch (e) {
    }
  }
}
