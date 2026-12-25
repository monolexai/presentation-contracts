import {
  canonicalStepKey,
  eventMatchesStep,
  formatStep,
  isBareModifierKey,
} from './grammar.ts';
import { ROOT_MODE_KEY } from './resolver.ts';
import type {
  ConcreteStep,
  EvalContext,
  HintItem,
  MachineDecision,
  NormalizedKeyEvent,
  ResolvedBinding,
  ResolvedKeymap,
  ResolvedMode,
} from './types.ts';

interface ActiveModeFrame {
  id: string;
  expiresAtMs: number | null;
}

export class KeymapMachine {
  private resolved: ResolvedKeymap;
  private pendingSteps: ConcreteStep[] = [];
  private pendingKeys: string[] = [];
  private pendingExpiresAtMs: number | null = null;
  private modeStack: ActiveModeFrame[] = [];

  constructor(resolved: ResolvedKeymap) {
    this.resolved = resolved;
  }

  update(resolved: ResolvedKeymap): void {
    this.resolved = resolved;
    this.modeStack = this.modeStack.filter((frame) => resolved.modes.has(frame.id));
    this.clearPending();
  }

  reset(): void {
    this.clearPending();
    this.modeStack = [];
  }

  activeMode(): ResolvedMode | null {
    const top = this.modeStack[this.modeStack.length - 1];
    if (!top) return null;
    return this.resolved.modes.get(top.id) ?? null;
  }

  activeModeId(): string | null {
    return this.activeMode()?.id ?? null;
  }

  isPending(): boolean {
    return this.pendingSteps.length > 0;
  }

  remainingMs(nowMs: number): number | null {
    let soonest: number | null = null;
    if (this.pendingExpiresAtMs !== null) {
      soonest = Math.max(0, this.pendingExpiresAtMs - nowMs);
    }
    const top = this.modeStack[this.modeStack.length - 1];
    if (top && top.expiresAtMs !== null) {
      const rem = Math.max(0, top.expiresAtMs - nowMs);
      soonest = soonest === null ? rem : Math.min(soonest, rem);
    }
    return soonest;
  }

  expire(nowMs: number): boolean {
    let changed = false;
    if (this.pendingExpiresAtMs !== null && nowMs >= this.pendingExpiresAtMs) {
      this.clearPending();
      changed = true;
    }
    while (this.modeStack.length > 0) {
      const top = this.modeStack[this.modeStack.length - 1];
      if (top.expiresAtMs !== null && nowMs >= top.expiresAtMs) {
        this.modeStack.pop();
        changed = true;
      } else {
        break;
      }
    }
    return changed;
  }

  feed(event: NormalizedKeyEvent, nowMs: number, ctx: EvalContext): MachineDecision {
    this.expire(nowMs);

    if (event.isComposing || isBareModifierKey(event.key)) {
      return { kind: 'passthrough' };
    }

    if (this.pendingSteps.length > 0) {
      if (!event.ctrl && !event.alt && !event.shift && !event.super && (event.key === 'Escape' || event.code === 'Escape')) {
        this.clearPending();
        return { kind: 'swallow', reason: 'cancel', mode: this.activeModeId() };
      }
      if (event.ctrl && !event.alt && !event.shift && !event.super) {
        const k = event.key.toLowerCase();
        if (k === 'c' || k === 'd' || event.code === 'KeyC' || event.code === 'KeyD') {
          this.clearPending();
          return { kind: 'passthrough' };
        }
      }
    }

    const mode = this.activeMode();
    if (mode) {
      if (this.pendingSteps.length === 0) {
        for (const exitStep of mode.exitSteps) {
          if (eventMatchesStep(event, exitStep)) {
            this.modeStack.pop();
            return { kind: 'swallow', reason: 'cancel', mode: this.activeModeId() };
          }
        }
      }

      const modeResult = this.tryModeLookup(mode.id, event, nowMs, ctx);
      if (modeResult) {
        if (modeResult.kind === 'dispatch' && mode.oneShot && modeResult.action !== 'mode.enter') {
          this.modeStack.pop();
          return { ...modeResult, mode: this.activeModeId() };
        }
        return modeResult;
      }

      if (this.isBlockedInMode(mode, event)) {
        this.clearPending();
        return { kind: 'swallow', reason: 'mode_blocked', mode: mode.id };
      }

      if (mode.exclusive) {
        this.clearPending();
        return { kind: 'swallow', reason: 'mode_exclusive', mode: mode.id };
      }
    }

    const rootResult = this.tryModeLookup(ROOT_MODE_KEY, event, nowMs, ctx);
    if (rootResult) return rootResult;

    if (this.pendingSteps.length > 0) {
      this.clearPending();
      return { kind: 'swallow', reason: 'unknown_chord', mode: this.activeModeId() };
    }

    return { kind: 'passthrough' };
  }

  private clearPending(): void {
    this.pendingSteps = [];
    this.pendingKeys = [];
    this.pendingExpiresAtMs = null;
  }

  private isBlockedInMode(mode: ResolvedMode, event: NormalizedKeyEvent): boolean {
    if (mode.blocked.size === 0) return false;
    const prefix = this.pendingKeys.length > 0 ? `${this.pendingKeys.join('>')}>` : '';
    for (const blocked of mode.blocked) {
      if (!blocked.startsWith(prefix)) continue;
      const remainder = blocked.slice(prefix.length);
      if (remainder.includes('>')) continue;
      const bindings = this.resolved.byMode.get(ROOT_MODE_KEY)?.get(blocked);
      const step = bindings?.[0]?.steps[this.pendingSteps.length];
      if (step && eventMatchesStep(event, step)) return true;
    }
    return false;
  }

  private tryModeLookup(
    modeKey: string,
    event: NormalizedKeyEvent,
    nowMs: number,
    ctx: EvalContext,
  ): MachineDecision | null {
    const modeMap = this.resolved.byMode.get(modeKey);
    if (!modeMap) return null;

    const depth = this.pendingSteps.length;
    const prefix = depth > 0 ? `${this.pendingKeys.join('>')}>` : '';

    const exactCandidates: Array<{ binding: ResolvedBinding; step: ConcreteStep; priority: number }> = [];
    const prefixMatches: Array<{ step: ConcreteStep; stepKey: string; fullPrefix: string }> = [];
    const seenPrefixSteps = new Set<string>();

    for (const [triggerKey, stack] of modeMap.entries()) {
      if (prefix && !triggerKey.startsWith(prefix)) continue;
      for (const binding of stack) {
        if (binding.steps.length <= depth) continue;
        const step = binding.steps[depth];
        if (!eventMatchesStep(event, step)) continue;
        if (binding.steps.length === depth + 1) {
          const priority = step.atom.kind === 'physical' ? 0 : 1;
          exactCandidates.push({ binding, step, priority });
        } else {
          const stepKey = binding.stepKeys[depth];
          if (!seenPrefixSteps.has(stepKey)) {
            seenPrefixSteps.add(stepKey);
            const fullPrefix = binding.stepKeys.slice(0, depth + 1).join('>');
            prefixMatches.push({ step, stepKey, fullPrefix });
          }
        }
      }
    }

    exactCandidates.sort((a, b) => a.priority - b.priority);

    for (const { binding } of exactCandidates) {
      if (binding.when !== 'global' && !ctx.activeContexts.has(binding.when)) continue;
      if (event.repeat && binding.action !== 'ignore') {
        const spec = this.resolved.catalog.get(binding.action);
        if (spec && spec.repeatable === false) continue;
      }
      if (binding.action === 'ignore') {
        this.clearPending();
        return { kind: 'swallow', reason: 'ignore', mode: this.activeModeId() };
      }
      if (binding.performable && !ctx.isPerformable(binding.action, binding.args)) {
        continue;
      }
      this.clearPending();
      this.applyModeAction(binding, nowMs);
      return {
        kind: 'dispatch',
        action: binding.action,
        ...(binding.args ? { args: binding.args } : {}),
        consume: !binding.unconsumed,
        mode: this.activeModeId(),
      };
    }

    if (prefixMatches.length > 0) {
      const chosen = prefixMatches[0];
      this.pendingSteps = [...this.pendingSteps, chosen.step];
      this.pendingKeys = [...this.pendingKeys, chosen.stepKey];
      this.pendingExpiresAtMs = nowMs + this.resolved.leaderTimeoutMs;
      const hints = this.collectPendingHints(modeKey, chosen.fullPrefix);
      return {
        kind: 'pending',
        steps: [...this.pendingSteps],
        mode: this.activeModeId(),
        expiresAtMs: this.pendingExpiresAtMs,
        hints,
      };
    }

    return null;
  }

  private applyModeAction(binding: ResolvedBinding, nowMs: number): void {
    if (binding.action === 'mode.enter') {
      const target = typeof binding.args?.mode === 'string' ? binding.args.mode.toLowerCase() : '';
      const mode = this.resolved.modes.get(target);
      if (mode) {
        const expiresAtMs = mode.timeoutMs > 0 ? nowMs + mode.timeoutMs : null;
        this.modeStack = this.modeStack.filter((frame) => frame.id !== mode.id);
        this.modeStack.push({ id: mode.id, expiresAtMs });
      }
    } else if (binding.action === 'mode.exit') {
      this.modeStack.pop();
    } else if (binding.action === 'mode.exit_all') {
      this.modeStack = [];
    }
  }

  private collectPendingHints(modeKey: string, fullPrefix: string): HintItem[] {
    const modeMap = this.resolved.byMode.get(modeKey);
    if (!modeMap) return [];
    const prefix = `${fullPrefix}>`;
    const hints: HintItem[] = [];
    const seenActions = new Set<string>();
    const depth = this.pendingSteps.length;

    for (const [triggerKey, stack] of modeMap.entries()) {
      if (!triggerKey.startsWith(prefix)) continue;
      const top = stack[0];
      if (!top || top.action === 'ignore' || top.steps.length !== depth + 1) continue;
      const actionKey = `${top.action}:${typeof top.args?.mode === 'string' ? top.args.mode : ''}`;
      if (seenActions.has(actionKey)) continue;
      seenActions.add(actionKey);
      const spec = this.resolved.catalog.get(top.action);
      const label =
        top.action === 'mode.enter' && typeof top.args?.mode === 'string'
          ? top.args.mode
          : spec?.shortLabel ?? spec?.title ?? top.action;
      hints.push({
        key: formatStep(top.steps[depth], this.resolved.platform),
        label,
        action: top.action,
        ...(top.args ? { args: top.args } : {}),
      });
    }
    return hints;
  }
}

export function createKeymapMachine(resolved: ResolvedKeymap): KeymapMachine {
  return new KeymapMachine(resolved);
}

export function stepKeyOf(step: ConcreteStep): string {
  return canonicalStepKey(step);
}
