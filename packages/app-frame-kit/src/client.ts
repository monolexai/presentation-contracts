import {
  HOST_API_PROTOCOL,
  HostError,
  parseHostMessage,
  parsePortHandoff,
  type HostOffer,
  type HostVerb,
  type PortHandoff,
} from "./protocol";

export type EventHandler = (payload: unknown) => void;

export interface HandshakeMessage {
  readonly source: unknown;
  readonly data: unknown;
  readonly ports: readonly MessagePort[];
}

export interface HandshakeWindow {
  readonly parent: { postMessage(message: unknown, targetOrigin: string): void } | null;
  addEventListener(type: "message", listener: (event: HandshakeMessage) => void): void;
  removeEventListener(type: "message", listener: (event: HandshakeMessage) => void): void;
}

export interface ConnectOptions {
  readonly timeoutMs?: number;
  readonly retryMs?: number;
  readonly win?: HandshakeWindow;
}

export class HostClient {
  private nextId = 1;
  private readonly pending = new Map<number, { readonly resolve: (value: unknown) => void; readonly reject: (error: Error) => void }>();
  private readonly listeners = new Map<string, Set<EventHandler>>();
  private readonly grantedSet: ReadonlySet<HostVerb>;
  private closed = false;

  constructor(private readonly port: MessagePort, readonly handoff: PortHandoff) {
    this.grantedSet = new Set(handoff.granted);
    port.onmessage = (event: MessageEvent): void => this.receive(event.data);
  }

  get offer(): HostOffer {
    return this.handoff.offer;
  }

  granted(verb: HostVerb): boolean {
    return this.grantedSet.has(verb);
  }

  send(verb: HostVerb, args: Record<string, unknown> = {}): { readonly id: number; readonly answer: Promise<unknown> } {
    const id = this.nextId;
    this.nextId += 1;
    if (this.closed) return { id, answer: Promise.reject(new HostError("refused", "the bridge is closed")) };
    if (!this.grantedSet.has(verb)) return { id, answer: Promise.reject(new HostError("not_granted", `${verb} is not declared`)) };
    const answer = new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
    this.port.postMessage({ type: "request", id, verb, args });
    return { id, answer };
  }

  request(verb: HostVerb, args: Record<string, unknown> = {}): Promise<unknown> {
    return this.send(verb, args).answer;
  }

  on(topic: string, handler: EventHandler): () => void {
    let set = this.listeners.get(topic);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(topic, set);
    }
    set.add(handler);
    return () => { set?.delete(handler); };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.port.onmessage = null;
    this.port.close();
    for (const { reject } of this.pending.values()) reject(new HostError("refused", "the bridge closed"));
    this.pending.clear();
  }

  private receive(data: unknown): void {
    const message = parseHostMessage(data);
    if (message === null) return;
    if (message.kind === "event") {
      for (const handler of this.listeners.get(message.topic) ?? []) handler(message.payload);
      return;
    }
    const waiter = this.pending.get(message.id);
    if (waiter === undefined) return;
    this.pending.delete(message.id);
    if (message.kind === "error") waiter.reject(new HostError(message.code, message.message));
    else waiter.resolve(message.ok);
  }
}

export function connect(options: ConnectOptions = {}): Promise<HostClient> {
  const win: HandshakeWindow = options.win ?? window;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const retryMs = options.retryMs ?? 500;
  return new Promise<HostClient>((resolve, reject) => {
    const parent = win.parent;
    if (parent === null) {
      reject(new HostError("refused", "not inside a host frame"));
      return;
    }
    let retry: ReturnType<typeof setInterval> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (): void => {
      clearInterval(retry);
      clearTimeout(timer);
      win.removeEventListener("message", onMessage);
    };
    const onMessage = (event: HandshakeMessage): void => {
      if (event.source !== parent) return;
      const handoff = parsePortHandoff(event.data);
      const port = event.ports[0];
      if (handoff === null || port === undefined) return;
      finish();
      resolve(new HostClient(port, handoff));
    };
    win.addEventListener("message", onMessage);
    const ready = (): void => parent.postMessage({ type: "ready", protocol: HOST_API_PROTOCOL }, "*");
    ready();
    retry = setInterval(ready, retryMs);
    timer = setTimeout(() => {
      finish();
      reject(new HostError("refused", "the host did not answer"));
    }, timeoutMs);
  });
}
