use crate::grammar::{event_matches_step, format_step, is_bare_modifier_key};
use crate::resolver::ROOT_MODE_KEY;
use crate::types::{
    ConcreteStep, EvalContext, HintItem, MachineDecision, NormalizedKeyEvent, ResolvedBinding,
    ResolvedKeymap, ResolvedMode, SwallowReason,
};
use std::collections::HashSet;

#[derive(Debug, Clone)]
struct ActiveModeFrame {
    id: String,
    expires_at_ms: Option<u64>,
}

pub struct KeymapMachine {
    resolved: ResolvedKeymap,
    pending_steps: Vec<ConcreteStep>,
    pending_keys: Vec<String>,
    pending_expires_at_ms: Option<u64>,
    mode_stack: Vec<ActiveModeFrame>,
}

impl KeymapMachine {
    pub fn new(resolved: ResolvedKeymap) -> Self {
        Self {
            resolved,
            pending_steps: Vec::new(),
            pending_keys: Vec::new(),
            pending_expires_at_ms: None,
            mode_stack: Vec::new(),
        }
    }

    pub fn resolved(&self) -> &ResolvedKeymap {
        &self.resolved
    }

    pub fn update(&mut self, resolved: ResolvedKeymap) {
        self.mode_stack.retain(|frame| resolved.modes.contains_key(&frame.id));
        self.resolved = resolved;
        self.clear_pending();
    }

    pub fn reset(&mut self) {
        self.clear_pending();
        self.mode_stack.clear();
    }

    pub fn active_mode(&self) -> Option<&ResolvedMode> {
        let top = self.mode_stack.last()?;
        self.resolved.modes.get(&top.id)
    }

    pub fn active_mode_id(&self) -> Option<String> {
        self.active_mode().map(|m| m.id.clone())
    }

    pub fn is_pending(&self) -> bool {
        !self.pending_steps.is_empty()
    }

    pub fn remaining_ms(&self, now_ms: u64) -> Option<u64> {
        let mut soonest: Option<u64> = self
            .pending_expires_at_ms
            .map(|exp| exp.saturating_sub(now_ms));
        if let Some(top) = self.mode_stack.last() {
            if let Some(exp) = top.expires_at_ms {
                let rem = exp.saturating_sub(now_ms);
                soonest = Some(soonest.map_or(rem, |s| s.min(rem)));
            }
        }
        soonest
    }

    pub fn expire(&mut self, now_ms: u64) -> bool {
        let mut changed = false;
        if let Some(exp) = self.pending_expires_at_ms {
            if now_ms >= exp {
                self.clear_pending();
                changed = true;
            }
        }
        while let Some(top) = self.mode_stack.last() {
            if let Some(exp) = top.expires_at_ms {
                if now_ms >= exp {
                    self.mode_stack.pop();
                    changed = true;
                    continue;
                }
            }
            break;
        }
        changed
    }

    pub fn feed(
        &mut self,
        event: &NormalizedKeyEvent,
        now_ms: u64,
        ctx: &EvalContext<'_>,
    ) -> MachineDecision {
        self.expire(now_ms);

        if event.is_composing || is_bare_modifier_key(&event.key) {
            return MachineDecision::Passthrough;
        }

        if !self.pending_steps.is_empty() {
            if !event.ctrl
                && !event.alt
                && !event.shift
                && !event.super_key
                && (event.key == "Escape" || event.code.as_deref() == Some("Escape"))
            {
                self.clear_pending();
                return MachineDecision::Swallow {
                    reason: SwallowReason::Cancel,
                    mode: self.active_mode_id(),
                };
            }
            if event.ctrl && !event.alt && !event.shift && !event.super_key {
                let k = event.key.to_ascii_lowercase();
                if k == "c"
                    || k == "d"
                    || event.code.as_deref() == Some("KeyC")
                    || event.code.as_deref() == Some("KeyD")
                {
                    self.clear_pending();
                    return MachineDecision::Passthrough;
                }
            }
        }

        if let Some(mode) = self.active_mode().cloned() {
            if self.pending_steps.is_empty() {
                for exit_step in &mode.exit_steps {
                    if event_matches_step(event, exit_step) {
                        self.mode_stack.pop();
                        return MachineDecision::Swallow {
                            reason: SwallowReason::Cancel,
                            mode: self.active_mode_id(),
                        };
                    }
                }
            }

            if let Some(decision) = self.try_mode_lookup(&mode.id, event, now_ms, ctx) {
                if let MachineDecision::Dispatch {
                    action,
                    args,
                    consume,
                    ..
                } = decision
                {
                    if mode.one_shot && action != "mode.enter" {
                        self.mode_stack.pop();
                    }
                    return MachineDecision::Dispatch {
                        action,
                        args,
                        consume,
                        mode: self.active_mode_id(),
                    };
                }
                return decision;
            }

            if self.is_blocked_in_mode(&mode, event) {
                self.clear_pending();
                return MachineDecision::Swallow {
                    reason: SwallowReason::ModeBlocked,
                    mode: Some(mode.id),
                };
            }

            if mode.exclusive {
                self.clear_pending();
                return MachineDecision::Swallow {
                    reason: SwallowReason::ModeExclusive,
                    mode: Some(mode.id),
                };
            }
        }

        if let Some(decision) = self.try_mode_lookup(ROOT_MODE_KEY, event, now_ms, ctx) {
            return decision;
        }

        if !self.pending_steps.is_empty() {
            self.clear_pending();
            return MachineDecision::Swallow {
                reason: SwallowReason::UnknownChord,
                mode: self.active_mode_id(),
            };
        }

        MachineDecision::Passthrough
    }

    fn clear_pending(&mut self) {
        self.pending_steps.clear();
        self.pending_keys.clear();
        self.pending_expires_at_ms = None;
    }

    fn is_blocked_in_mode(&self, mode: &ResolvedMode, event: &NormalizedKeyEvent) -> bool {
        if mode.blocked.is_empty() {
            return false;
        }
        let prefix = if self.pending_keys.is_empty() {
            String::new()
        } else {
            format!("{}>", self.pending_keys.join(">"))
        };
        let root_map = self.resolved.by_mode.get(ROOT_MODE_KEY);
        for blocked in &mode.blocked {
            let Some(rem) = blocked.strip_prefix(&prefix) else {
                continue;
            };
            if rem.contains('>') {
                continue;
            }
            if let Some(step) = root_map
                .and_then(|m| m.get(blocked))
                .and_then(|stack| stack.first())
                .and_then(|b| b.steps.get(self.pending_steps.len()))
            {
                if event_matches_step(event, step) {
                    return true;
                }
            }
        }
        false
    }

    fn try_mode_lookup(
        &mut self,
        mode_key: &str,
        event: &NormalizedKeyEvent,
        now_ms: u64,
        ctx: &EvalContext<'_>,
    ) -> Option<MachineDecision> {
        let mode_map = self.resolved.by_mode.get(mode_key)?;
        let depth = self.pending_steps.len();
        let prefix = if depth > 0 {
            format!("{}>", self.pending_keys.join(">"))
        } else {
            String::new()
        };

        let mut exact_candidates: Vec<(ResolvedBinding, u8)> = Vec::new();
        let mut prefix_matches: Vec<(ConcreteStep, String, String)> = Vec::new();
        let mut seen_prefix_steps: HashSet<String> = HashSet::new();

        for (trigger_key, stack) in mode_map {
            if !prefix.is_empty() && !trigger_key.starts_with(&prefix) {
                continue;
            }
            for binding in stack {
                let Some(step) = binding.steps.get(depth) else {
                    continue;
                };
                if !event_matches_step(event, step) {
                    continue;
                }
                if binding.steps.len() == depth + 1 {
                    let priority = match step.atom {
                        crate::types::ConcreteAtom::Physical(_) => 0,
                        crate::types::ConcreteAtom::Logical(_) => 1,
                    };
                    exact_candidates.push((binding.clone(), priority));
                } else {
                    let step_key = binding.step_keys[depth].clone();
                    if seen_prefix_steps.insert(step_key.clone()) {
                        let full_prefix = binding.step_keys[..=depth].join(">");
                        prefix_matches.push((step.clone(), step_key, full_prefix));
                    }
                }
            }
        }

        exact_candidates.sort_by_key(|(_, prio)| *prio);

        for (binding, _) in exact_candidates {
            if binding.when != "global" && !ctx.active_contexts.contains(&binding.when) {
                continue;
            }
            if event.repeat && binding.action != "ignore" {
                if let Some(spec) = self.resolved.catalog.get(binding.action.as_str()) {
                    if spec.repeatable == Some(false) {
                        continue;
                    }
                }
            }
            if binding.action == "ignore" {
                self.clear_pending();
                return Some(MachineDecision::Swallow {
                    reason: SwallowReason::Ignore,
                    mode: self.active_mode_id(),
                });
            }
            if binding.performable
                && !(ctx.is_performable)(&binding.action, binding.args.as_ref())
            {
                continue;
            }
            self.clear_pending();
            self.apply_mode_action(&binding, now_ms);
            return Some(MachineDecision::Dispatch {
                action: binding.action,
                args: binding.args,
                consume: !binding.unconsumed,
                mode: self.active_mode_id(),
            });
        }

        if let Some((step, step_key, full_prefix)) = prefix_matches.into_iter().next() {
            self.pending_steps.push(step);
            self.pending_keys.push(step_key);
            let expires = now_ms.saturating_add(self.resolved.leader_timeout_ms);
            self.pending_expires_at_ms = Some(expires);
            let hints = self.collect_pending_hints(mode_key, &full_prefix);
            return Some(MachineDecision::Pending {
                steps: self.pending_steps.clone(),
                mode: self.active_mode_id(),
                expires_at_ms: Some(expires),
                hints,
            });
        }

        None
    }

    fn apply_mode_action(&mut self, binding: &ResolvedBinding, now_ms: u64) {
        if binding.action == "mode.enter" {
            let target = binding
                .args
                .as_ref()
                .and_then(|a| a.get("mode"))
                .and_then(|v| v.as_str())
                .map(str::to_ascii_lowercase)
                .unwrap_or_default();
            if let Some(mode) = self.resolved.modes.get(&target) {
                let expires_at_ms = (mode.timeout_ms > 0)
                    .then(|| now_ms.saturating_add(mode.timeout_ms));
                let id = mode.id.clone();
                self.mode_stack.retain(|frame| frame.id != id);
                self.mode_stack.push(ActiveModeFrame { id, expires_at_ms });
            }
        } else if binding.action == "mode.exit" {
            self.mode_stack.pop();
        } else if binding.action == "mode.exit_all" {
            self.mode_stack.clear();
        }
    }

    fn collect_pending_hints(&self, mode_key: &str, full_prefix: &str) -> Vec<HintItem> {
        let Some(mode_map) = self.resolved.by_mode.get(mode_key) else {
            return Vec::new();
        };
        let prefix = format!("{full_prefix}>");
        let depth = self.pending_steps.len();
        let mut hints = Vec::new();
        let mut seen = HashSet::new();

        for (trigger_key, stack) in mode_map {
            if !trigger_key.starts_with(&prefix) {
                continue;
            }
            let Some(top) = stack.first() else {
                continue;
            };
            if top.action == "ignore" || top.steps.len() != depth + 1 {
                continue;
            }
            let mode_arg = top
                .args
                .as_ref()
                .and_then(|a| a.get("mode"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let dedupe = format!("{}:{mode_arg}", top.action);
            if !seen.insert(dedupe) {
                continue;
            }
            let spec = self.resolved.catalog.get(top.action.as_str());
            let label = if top.action == "mode.enter" && !mode_arg.is_empty() {
                mode_arg.to_owned()
            } else {
                spec.and_then(|s| s.short_label)
                    .or_else(|| spec.map(|s| s.title))
                    .unwrap_or(&top.action)
                    .to_owned()
            };
            hints.push(HintItem {
                key: format_step(&top.steps[depth], self.resolved.platform),
                label,
                action: top.action.clone(),
                args: top.args.clone(),
            });
        }
        hints
    }
}
