import type { HostClient } from "./client";
import {
  HostError,
  decodeEngineBytes,
  parseEngineNotify,
  parseEngineReply,
  type EngineNotify,
  type EngineReply,
  type JsonValue,
} from "./protocol";

export interface CallOptions {
  readonly signal?: AbortSignal;
}

export type NotifyHandler = (notify: EngineNotify) => void;

export type StreamHandler = (record: ArrayBuffer) => void;

export function readReply(answer: unknown): EngineReply {
  if (!(answer instanceof ArrayBuffer)) throw new HostError("invalid_args", "the host answered without engine bytes");
  const reply = parseEngineReply(decodeEngineBytes(answer));
  if (reply === null) throw new HostError("invalid_args", "the engine reply is not an EngineReply");
  return reply;
}

export class EngineClient {
  private readonly handlers = new Map<string, Set<NotifyHandler>>();
  private readonly streamHandlers = new Set<StreamHandler>();
  private stopEvents: (() => void) | null = null;
  private stopStreams: (() => void) | null = null;

  constructor(private readonly client: HostClient) {}

  async call(method: string, params: { [key: string]: JsonValue } = {}, options: CallOptions = {}): Promise<EngineReply> {
    const { id, answer } = this.client.send("engine.call", { method, params });
    const signal = options.signal;
    const onAbort = (): void => { void this.client.request("engine.cancel", { id }).catch(() => undefined); };
    if (signal !== undefined) {
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    try {
      return readReply(await answer);
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async result(method: string, params: { [key: string]: JsonValue } = {}, options: CallOptions = {}): Promise<unknown> {
    const reply = await this.call(method, params, options);
    if (reply.outcome === "ok" || reply.outcome === "partial") return reply.result ?? null;
    if (reply.error !== undefined) throw new HostError(reply.error.code, reply.error.message);
    throw new HostError(reply.outcome, reply.outcome === "unknown" ? "Result unknown — read the state again" : "The engine did not answer in time");
  }

  async on(topic: string, handler: NotifyHandler): Promise<() => void> {
    this.ensureEvents();
    let set = this.handlers.get(topic);
    if (set === undefined) {
      set = new Set();
      this.handlers.set(topic, set);
      await this.client.request("engine.on", { topic });
    }
    set.add(handler);
    const current = set;
    return () => {
      current.delete(handler);
      if (current.size > 0) return;
      this.handlers.delete(topic);
      void this.client.request("engine.on", { topic, on: false }).catch(() => undefined);
    };
  }

  onStream(handler: StreamHandler): () => void {
    this.streamHandlers.add(handler);
    if (this.stopStreams === null) {
      this.stopStreams = this.client.on("engine.stream", (payload) => {
        if (!(payload instanceof ArrayBuffer)) return;
        for (const listener of [...this.streamHandlers]) listener(payload);
      });
    }
    return () => { this.streamHandlers.delete(handler); };
  }

  private ensureEvents(): void {
    if (this.stopEvents !== null) return;
    this.stopEvents = this.client.on("engine.notify", (payload) => {
      if (!(payload instanceof ArrayBuffer)) return;
      const notify = parseEngineNotify(decodeEngineBytes(payload));
      if (notify === null) return;
      for (const handler of this.handlers.get(notify.topic) ?? []) handler(notify);
    });
  }
}
