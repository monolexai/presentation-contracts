import { fail, type Diagnostic, type Result, type Snapshot } from './model.ts';

function freeze(value: unknown): void {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
  for (const key of Reflect.ownKeys(value)) { const child: unknown = Reflect.get(value, key); freeze(child); }
  Object.freeze(value);
}
function captured(value: Snapshot): Snapshot { const copy = structuredClone(value); freeze(copy); return copy; }

export class SnapshotSlot {
  private saved: Snapshot;
  private shown: Snapshot | null = null;
  private request = 0;
  diagnostic: Diagnostic | null = null;
  constructor(fallback: Snapshot) { this.saved = captured(fallback); }
  begin(): number {
    if (this.request >= Number.MAX_SAFE_INTEGER) fail('invalidValue', '/generation', 'presentation generation exhausted');
    this.request += 1; return this.request;
  }
  publish(request: number, value: Result<Snapshot>): boolean {
    if (request !== this.request) return false;
    if (value.ok) { this.saved = captured(value.value); this.diagnostic = null; }
    else this.diagnostic = structuredClone(value.error);
    return true;
  }
  preview(value: Snapshot): void { this.shown = captured(value); }
  cancelPreview(): void { this.shown = null; }
  current(): Snapshot { return this.shown ?? this.saved; }
  committed(): Snapshot { return this.saved; }
}
