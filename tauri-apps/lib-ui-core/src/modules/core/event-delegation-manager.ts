export class EventDelegationManager {
  private clickHandlers: Map<string, (this: HTMLElement, e: MouseEvent) => void> =
    new Map();
  private focusHandlers: Map<string, (e: FocusEvent) => void> = new Map();
  private initialized = false;

  init(): void {
    if (this.initialized) {
      return;
    }

    document.addEventListener(
      "click",
      (e) => {
        this.handleClick(e);
      },
      true
    );

    document.addEventListener(
      "focus",
      (e) => {
        this.handleFocus(e);
      },
      true
    );

    this.initialized = true;
  }

  registerClick(
    action: string,
    handler: (this: HTMLElement, e: MouseEvent) => void
  ): void {
    if (typeof handler !== "function") {
      return;
    }
    this.clickHandlers.set(action, handler);
  }

  registerClicks(
    handlers: Record<string, (this: HTMLElement, e: MouseEvent) => void>
  ): void {
    Object.entries(handlers).forEach(([action, handler]) => {
      this.registerClick(action, handler);
    });
  }

  private handleClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const actionElement = target.closest("[data-action]") as HTMLElement | null;
    if (!actionElement) return;

    const action = actionElement.dataset.action;
    if (!action) return;

    const handler = this.clickHandlers.get(action);

    if (handler) {
      if (actionElement.dataset.preventDefault === "true") {
        e.preventDefault();
      }
      if (actionElement.dataset.stopPropagation === "true") {
        e.stopPropagation();
      }
      handler.call(actionElement, e);
    }
  }

  registerFocus(selector: string, handler: (e: FocusEvent) => void): void {
    this.focusHandlers.set(selector, handler);
  }

  private handleFocus(e: FocusEvent): void {
    const target = e.target as HTMLElement;
    this.focusHandlers.forEach((handler, selector) => {
      if (target.matches(selector)) {
        handler(e);
      }
    });
  }

  removeClick(action: string): void {
    this.clickHandlers.delete(action);
  }

  clear(): void {
    this.clickHandlers.clear();
    this.focusHandlers.clear();
  }

  getStats(): {
    clickHandlers: number;
    focusHandlers: number;
    total: number;
  } {
    return {
      clickHandlers: this.clickHandlers.size,
      focusHandlers: this.focusHandlers.size,
      total: this.clickHandlers.size + this.focusHandlers.size,
    };
  }
}

export const eventDelegationManager = new EventDelegationManager();

if (typeof window !== "undefined") {
  window.EventDelegationManager = EventDelegationManager;
  window.eventDelegationManager = eventDelegationManager;
}

export default eventDelegationManager;
