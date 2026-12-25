export const HOST_API_PROTOCOL = "monolex.app-host";
export const HOST_API_MAJOR = 1;

export const HOST_VERBS = [
  "engine.call", "engine.cancel", "engine.on",
  "peer.call", "peer.open",
  "tabs.open", "tabs.setDirty",
  "lifecycle.beforeReload", "lifecycle.focus",
  "files.open",
  "context.get", "context.changed",
  "ui.toast", "ui.confirm", "ui.prompt", "ui.pickFile", "ui.pickFolder",
  "os.reveal", "os.openPath", "os.openUrl",
  "clipboard.writeText",
  "prompt.insert",
  "session.resume",
  "prefs.get", "prefs.set",
  "entitlement.query",
  "keys.forward",
  "terminal.open",
  "slot.select",
  "ui.openDialog", "ui.closeDialog", "ui.setDialogDirty", "ui.dialogKey",
] as const;
export type HostVerb = (typeof HOST_VERBS)[number];

const VERB_SET: ReadonlySet<string> = new Set<string>(HOST_VERBS);

export function isHostVerb(value: unknown): value is HostVerb {
  return typeof value === "string" && VERB_SET.has(value);
}

export const BRIDGE_ERROR_CODES = ["not_granted", "rate_limited", "invalid_args", "needs_package", "refused"] as const;

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function arrayItems(value: unknown): unknown[] {
  if (!Array.isArray(value)) return [];
  const items: unknown[] = value;
  return items;
}

export function isLocalId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128
    && !value.startsWith("-") && /^[A-Za-z0-9._-]+$/.test(value);
}

export interface HostOffer {
  readonly major: number;
  readonly minor: number;
  readonly verbs: readonly HostVerb[];
}

export interface PortHandoff {
  readonly offer: HostOffer;
  readonly granted: readonly HostVerb[];
}

export function parsePortHandoff(value: unknown): PortHandoff | null {
  if (!isRecord(value) || value.type !== "port" || value.protocol !== HOST_API_PROTOCOL) return null;
  const offer = value.offer;
  if (!isRecord(offer)) return null;
  const major = offer.major;
  const minor = offer.minor;
  if (typeof major !== "number" || typeof minor !== "number" || major !== HOST_API_MAJOR) return null;
  const offered = arrayItems(offer.verbs).filter((verb): verb is HostVerb => isHostVerb(verb));
  const offeredSet = new Set<HostVerb>(offered);
  const granted = arrayItems(value.granted).filter((verb): verb is HostVerb => isHostVerb(verb) && offeredSet.has(verb));
  return { offer: { major, minor, verbs: offered }, granted };
}

export type HostMessage =
  | { readonly kind: "response"; readonly id: number; readonly ok: unknown }
  | { readonly kind: "error"; readonly id: number; readonly code: string; readonly message: string }
  | { readonly kind: "event"; readonly topic: string; readonly payload: unknown };

export function parseHostMessage(value: unknown): HostMessage | null {
  if (!isRecord(value)) return null;
  if (value.type === "response") {
    const id = value.id;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return null;
    const error = value.error;
    if (isRecord(error)) {
      const code = error.code;
      const message = error.message;
      return { kind: "error", id, code: typeof code === "string" ? code : "refused", message: typeof message === "string" ? message : "" };
    }
    return { kind: "response", id, ok: value.ok === undefined ? null : value.ok };
  }
  if (value.type === "event") {
    const topic = value.topic;
    return typeof topic === "string" ? { kind: "event", topic, payload: value.payload } : null;
  }
  return null;
}

export type EngineOutcome = "ok" | "partial" | "error" | "timeout" | "unknown";

export interface EngineReply {
  readonly id: number;
  readonly outcome: EngineOutcome;
  readonly result?: unknown;
  readonly error?: { readonly code: string; readonly message: string };
}

export interface EngineNotify {
  readonly topic: string;
  readonly job?: string;
  readonly payload: unknown;
}

function isOutcome(value: unknown): value is EngineOutcome {
  return value === "ok" || value === "partial" || value === "error" || value === "timeout" || value === "unknown";
}

const decoder = new TextDecoder();

export function decodeEngineBytes(bytes: ArrayBuffer): unknown {
  try {
    const parsed: unknown = JSON.parse(decoder.decode(new Uint8Array(bytes)));
    return parsed;
  } catch {
    return undefined;
  }
}

export function parseEngineReply(value: unknown): EngineReply | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const outcome = value.outcome;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 || !isOutcome(outcome)) return null;
  const error = value.error;
  if (isRecord(error)) {
    const code = error.code;
    const message = error.message;
    if (typeof code === "string" && typeof message === "string") return { id, outcome, error: { code, message } };
  }
  return value.result === undefined ? { id, outcome } : { id, outcome, result: value.result };
}

export function parseEngineNotify(value: unknown): EngineNotify | null {
  if (!isRecord(value) || value.type !== "notify") return null;
  const topic = value.topic;
  if (!isLocalId(topic) || !("payload" in value)) return null;
  const job = value.job;
  return typeof job === "string" ? { topic, job, payload: value.payload } : { topic, payload: value.payload };
}

export class HostError extends Error {
  constructor(readonly code: string, message: string) {
    super(message === "" ? code : message);
    this.name = "HostError";
  }
}
