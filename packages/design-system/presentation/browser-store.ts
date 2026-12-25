import { checkedDocument, jsonValue, rebase, StoreFailure, type Capture, type Observation, type PreferenceStore } from './store.ts';
import type { PresentationDocument } from './model.ts';

const OBJECT_STORE = 'document';
const KEY = 'preferences';
interface Row { revision: number; document: unknown }
function row(value: unknown): Row | null {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object' || !('revision' in value) || !('document' in value)
    || typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 1) {
    throw new StoreFailure('invalidDocument', 'presentation storage record is malformed; retained for inspection');
  }
  checkedDocument(value.document);
  return { revision: value.revision, document: value.document };
}
export interface InvalidationChannel {
  postMessage(value: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  close(): void;
}
export class BrowserPreferenceStore implements PreferenceStore {
  private database: Promise<IDBDatabase> | null = null;
  private listeners = new Set<() => void>();
  private closed = false;
  private invalidated = () => { for (const listener of this.listeners) listener(); };
  private readonly factory: IDBFactory | undefined;
  readonly namespace: string;
  private readonly channel: InvalidationChannel | undefined;
  constructor(factory: IDBFactory | undefined, namespace: string, channel?: InvalidationChannel) {
    this.factory = factory; this.namespace = namespace; this.channel = channel;
    channel?.addEventListener('message', this.invalidated);
  }
  private open(): Promise<IDBDatabase> {
    const factory = this.factory;
    if (this.closed || !factory) return Promise.reject(new StoreFailure('unavailable', 'Presentation storage unavailable; changes are session only'));
    if (!this.database) this.database = new Promise<IDBDatabase>((resolve, reject) => {
      let request: IDBOpenDBRequest;
      let failed = false;
      try { request = factory.open(this.namespace, 1); }
      catch (error) { reject(new StoreFailure('unavailable', String(error))); return; }
      request.onupgradeneeded = () => { request.result.createObjectStore(OBJECT_STORE); };
      request.onerror = () => { failed = true; reject(new StoreFailure('unavailable', request.error?.message ?? 'Cannot open presentation storage')); };
      request.onblocked = () => { failed = true; reject(new StoreFailure('unavailable', 'Presentation storage upgrade is blocked by another page')); };
      request.onsuccess = () => {
        const db = request.result;
        if (this.closed || failed) { db.close(); reject(new StoreFailure('unavailable', 'Presentation storage closed')); return; }
        db.onversionchange = () => { db.close(); this.database = null; this.invalidated(); };
        resolve(db);
      };
    }).catch((error: unknown) => { this.database = null; throw error; });
    return this.database;
  }
  private capture(value: Row | null): Capture {
    return { source: `indexeddb:${this.namespace}`, observation: {
      revision: value ? `idb:${value.revision}` : 'idb:absent',
      document: value ? jsonValue(value.document) : null,
    } };
  }
  private async transaction(proposed?: { expected: Observation; document: PresentationDocument }): Promise<Capture> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      let result: Capture | undefined;
      let failure: unknown;
      let changed = false;
      let tx: IDBTransaction;
      try { tx = db.transaction(OBJECT_STORE, proposed ? 'readwrite' : 'readonly', proposed ? { durability: 'strict' } : {}); }
      catch (error) { reject(new StoreFailure('unavailable', String(error))); return; }
      tx.onabort = () => reject(failure ?? new StoreFailure('io', tx.error?.message ?? 'Presentation transaction aborted; preview retained'));
      tx.onerror = () => { failure ??= new StoreFailure('io', tx.error?.message ?? 'Presentation transaction failed'); };
      tx.oncomplete = () => {
        if (!result) { reject(new StoreFailure('io', 'Presentation transaction completed without a capture')); return; }
        resolve(result);
        if (changed) { try { this.channel?.postMessage({ revision: result.observation.revision }); } catch {   } }
      };
      const store = tx.objectStore(OBJECT_STORE);
      const request = store.get(KEY);
      request.onsuccess = () => {
        try {
          const raw: unknown = request.result;
          const current = row(raw);
          result = this.capture(current);
          if (!proposed) return;
          const document = rebase(proposed.expected, proposed.document, result.observation);
          if (JSON.stringify(current?.document) === JSON.stringify(document)) return;
          const revision = (current?.revision ?? 0) + 1;
          if (!Number.isSafeInteger(revision)) throw new StoreFailure('io', 'Presentation revision exhausted');
          const next: Row = { revision, document: jsonValue(document) };
          store.put(next, KEY);
          result = this.capture(next); changed = true;
        } catch (error) { failure = error; tx.abort(); }
      };
    });
  }
  read(): Promise<Capture> { return this.transaction(); }
  commit(expected: Observation, proposed: PresentationDocument): Promise<Capture> { return this.transaction({ expected: structuredClone(expected), document: checkedDocument(proposed) }); }
  subscribe(invalidate: () => void): () => void { this.listeners.add(invalidate); return () => { this.listeners.delete(invalidate); }; }
  close(): void {
    this.closed = true; this.listeners.clear();
    this.channel?.removeEventListener('message', this.invalidated); this.channel?.close();
    void this.database?.then((db) => { db.close(); }, () => {});
  }
}
