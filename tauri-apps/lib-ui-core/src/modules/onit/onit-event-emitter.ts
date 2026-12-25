interface EventLogEntry {
  timestamp: string;
  action: "emit" | "on" | "once" | "off";
  type: string;
  data: string | null;
}

function getFunctionName(fn: EventListener): string {
  return (fn as Function).name || "anonymous";
}

export class OnItEventEmitter extends EventTarget {
  private debugMode = false;
  private eventLog: EventLogEntry[] = [];
  private maxLogSize = 100;
  private eventStats: Record<string, number> = {};

  emit(type: string, data?: unknown): boolean {
    if (this.debugMode) {
      this.logEvent("emit", type, data);
    }

    const event = new CustomEvent(type, {
      detail: data,
      bubbles: false,
      cancelable: true,
    });

    this.updateEventStats(type);

    return this.dispatchEvent(event);
  }

  on(type: string, handler: EventListener): () => void {
    this.addEventListener(type, handler);

    if (this.debugMode) {
      this.logEvent("on", type, { handlerName: getFunctionName(handler) });
    }

    return () => this.removeEventListener(type, handler);
  }

  once(type: string, handler: EventListener): () => void {
    const wrapper: EventListener = (event) => {
      handler(event);
      this.removeEventListener(type, wrapper);
    };

    if (this.debugMode) {
      this.logEvent("once", type, { handlerName: getFunctionName(handler) });
    }

    this.addEventListener(type, wrapper);
    return () => this.removeEventListener(type, wrapper);
  }

  off(type: string, handler: EventListener): void {
    this.removeEventListener(type, handler);

    if (this.debugMode) {
      this.logEvent("off", type, { handlerName: getFunctionName(handler) });
    }
  }

  setDebugMode(enabled: boolean): void {
    this.debugMode = enabled;
  }

  private logEvent(action: EventLogEntry["action"], type: string, data?: unknown): void {
    const logEntry: EventLogEntry = {
      timestamp: new Date().toLocaleTimeString("ko-KR"),
      action,
      type,
      data: data ? JSON.stringify(data).substring(0, 100) : null,
    };

    this.eventLog.unshift(logEntry);

    if (this.eventLog.length > this.maxLogSize) {
      this.eventLog.pop();
    }
  }

  private updateEventStats(type: string): void {
    if (!this.eventStats[type]) {
      this.eventStats[type] = 0;
    }
    this.eventStats[type]++;
  }

  getEventLog(): EventLogEntry[] {
    return [...this.eventLog];
  }

  clearEventLog(): void {
    this.eventLog = [];
    this.eventStats = {};
  }
}

export const onitEvents = new OnItEventEmitter();

window.onitEvents = onitEvents;
window.OnItEventEmitter = OnItEventEmitter;

export default onitEvents;
