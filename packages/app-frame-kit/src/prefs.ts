import type { HostClient } from "./client";
import { isLocalId } from "./protocol";

export function prefKey(key: string): string | null {
  if (isLocalId(key)) return key;
  const bytes = new TextEncoder().encode(key);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = `b.${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  return encoded.length <= 128 ? encoded : null;
}

function asStored(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : JSON.stringify(value);
}

export class PrefsStorage {
  private readonly cache = new Map<string, string>();
  private writes: Promise<void> = Promise.resolve();

  private constructor(private readonly client: HostClient) {}

  static async load(client: HostClient, keys: readonly string[]): Promise<PrefsStorage> {
    const store = new PrefsStorage(client);
    await Promise.all(keys.map(async (key) => {
      const hostKey = prefKey(key);
      if (hostKey === null) return;
      const value = asStored(await client.request("prefs.get", { key: hostKey }));
      if (value !== null) store.cache.set(key, value);
    }));
    return store;
  }

  get length(): number {
    return this.cache.size;
  }

  key(index: number): string | null {
    return [...this.cache.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.cache.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    const hostKey = prefKey(key);
    if (hostKey === null) throw new RangeError("preference key too long");
    const stored = String(value);
    this.cache.set(key, stored);
    this.queue(hostKey, stored);
  }

  removeItem(key: string): void {
    const hostKey = prefKey(key);
    if (hostKey === null || !this.cache.delete(key)) return;
    this.queue(hostKey, null);
  }

  clear(): void {
    for (const key of [...this.cache.keys()]) this.removeItem(key);
  }

  flush(): Promise<void> {
    return this.writes;
  }

  private queue(hostKey: string, value: string | null): void {
    this.writes = this.writes
      .then(() => this.client.request("prefs.set", { key: hostKey, value }))
      .then(() => undefined, () => undefined);
  }
}
