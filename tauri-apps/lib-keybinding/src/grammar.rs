use crate::types::{
    ConcreteAtom, ConcreteStep, KeyAtom, Modifiers, NormalizedKeyEvent, ParsedStep, ParsedTrigger,
    PlatformId, TriggerFlags,
};

fn named_logical_key(lower: &str) -> Option<&'static str> {
    Some(match lower {
        "up" | "arrowup" | "↑" => "arrowup",
        "down" | "arrowdown" | "↓" => "arrowdown",
        "left" | "arrowleft" | "←" => "arrowleft",
        "right" | "arrowright" | "→" => "arrowright",
        "tab" => "tab",
        "backtab" => "backtab",
        "enter" | "return" => "enter",
        "esc" | "escape" => "escape",
        "space" => " ",
        "backspace" => "backspace",
        "del" | "delete" => "delete",
        "ins" | "insert" => "insert",
        "home" => "home",
        "end" => "end",
        "pgup" | "pageup" => "pageup",
        "pgdn" | "pagedown" => "pagedown",
        "plus" => "+",
        "minus" => "-",
        _ => return None,
    })
}

fn logical_to_physical_code(key: &str) -> Option<String> {
    if key.len() == 1 {
        let ch = key.chars().next()?;
        if ch.is_ascii_alphabetic() {
            return Some(format!("Key{}", ch.to_ascii_uppercase()));
        }
        if ch.is_ascii_digit() {
            return Some(format!("Digit{ch}"));
        }
    }
    if let Some(rest) = key.strip_prefix('f') {
        if let Ok(n) = rest.parse::<u8>() {
            if (1..=12).contains(&n) {
                return Some(format!("F{n}"));
            }
        }
    }
    Some(
        match key {
            "\\" => "Backslash",
            "`" => "Backquote",
            "[" => "BracketLeft",
            "]" => "BracketRight",
            "/" => "Slash",
            ";" => "Semicolon",
            "'" => "Quote",
            "," => "Comma",
            "." => "Period",
            "-" => "Minus",
            "=" => "Equal",
            " " => "Space",
            "tab" => "Tab",
            "enter" => "Enter",
            "escape" => "Escape",
            "backspace" => "Backspace",
            "delete" => "Delete",
            "insert" => "Insert",
            "home" => "Home",
            "end" => "End",
            "pageup" => "PageUp",
            "pagedown" => "PageDown",
            "arrowup" => "ArrowUp",
            "arrowdown" => "ArrowDown",
            "arrowleft" => "ArrowLeft",
            "arrowright" => "ArrowRight",
            _ => return None,
        }
        .to_owned(),
    )
}

fn physical_display(code: &str) -> Option<&'static str> {
    Some(match code {
        "Backslash" => "\\",
        "Backquote" => "`",
        "BracketLeft" => "[",
        "BracketRight" => "]",
        "Slash" => "/",
        "Semicolon" => ";",
        "Quote" => "'",
        "Comma" => ",",
        "Period" => ".",
        "Minus" => "-",
        "Equal" => "=",
        "Space" => "Space",
        "ArrowUp" => "↑",
        "ArrowDown" => "↓",
        "ArrowLeft" => "←",
        "ArrowRight" => "→",
        _ => return None,
    })
}

fn split_step_token(raw: &str) -> Option<(Vec<&str>, &str)> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed == "+" {
        return Some((Vec::new(), "+"));
    }
    match trimmed.rsplit_once('+') {
        None => Some((Vec::new(), trimmed)),
        Some((mods, "")) => {
            let prefix = mods.strip_suffix('+')?;
            let list = prefix.split('+').filter(|p| !p.is_empty()).collect();
            Some((list, "+"))
        }
        Some((mods, key)) => {
            let list = mods.split('+').filter(|p| !p.is_empty()).collect();
            Some((list, key))
        }
    }
}

fn parse_key_atom(key_part: &str, force_physical: bool, mods: &mut Modifiers) -> KeyAtom {
    if key_part == "<leader>" {
        return KeyAtom::Leader;
    }
    if key_part == "literal" {
        return KeyAtom::Literal;
    }
    if key_part == "1-9" {
        return KeyAtom::DigitRange;
    }
    if key_part.starts_with('[') && key_part.ends_with(']') && key_part.len() > 2 {
        return KeyAtom::Physical(key_part[1..key_part.len() - 1].to_owned());
    }

    let lower = key_part.to_ascii_lowercase();
    if let Some(named) = named_logical_key(&lower) {
        if force_physical {
            if let Some(code) = logical_to_physical_code(named) {
                return KeyAtom::Physical(code);
            }
        }
        return KeyAtom::Logical(named.to_owned());
    }

    if let Some(rest) = lower.strip_prefix('f') {
        if let Ok(n) = rest.parse::<u8>() {
            if (1..=12).contains(&n) {
                if force_physical {
                    return KeyAtom::Physical(format!("F{n}"));
                }
                return KeyAtom::Logical(format!("f{n}"));
            }
        }
    }

    let mut chars = key_part.chars();
    if let (Some(ch), None) = (chars.next(), chars.next()) {
        if force_physical {
            let mut buf = [0u8; 4];
            if let Some(code) = logical_to_physical_code(ch.encode_utf8(&mut buf)) {
                return KeyAtom::Physical(code);
            }
        }
        let has_non_shift = mods.ctrl || mods.alt || mods.super_key || mods.primary;
        if !has_non_shift && mods.shift && ch.is_ascii_lowercase() {
            mods.shift = false;
            return KeyAtom::Logical(ch.to_ascii_uppercase().to_string());
        }
        if has_non_shift && ch.is_ascii_uppercase() {
            return KeyAtom::Logical(ch.to_ascii_lowercase().to_string());
        }
        return KeyAtom::Logical(ch.to_string());
    }

    KeyAtom::Opaque(key_part.to_owned())
}

fn split_sequence_steps(input: &str) -> Vec<String> {
    let mut steps = Vec::new();
    let mut current = String::new();
    let mut depth: usize = 0;
    for ch in input.chars() {
        if ch == '<' {
            depth += 1;
            current.push(ch);
        } else if ch == '>' {
            if depth > 0 {
                depth -= 1;
                current.push(ch);
            } else {
                steps.push(std::mem::take(&mut current));
            }
        } else {
            current.push(ch);
        }
    }
    steps.push(current);
    steps
}

pub fn parse_trigger(raw: &str) -> ParsedTrigger {
    let mut rest = raw.trim();
    let mut flags = TriggerFlags::default();
    let mut unknown_tokens = Vec::new();

    loop {
        let Some((prefix, after)) = rest.split_once(':') else {
            break;
        };
        if prefix.is_empty() {
            break;
        }
        match prefix.to_ascii_lowercase().as_str() {
            "performable" => {
                flags.performable = true;
                rest = after;
            }
            "unconsumed" => {
                flags.unconsumed = true;
                rest = after;
            }
            "physical" => {
                flags.physical = true;
                rest = after;
            }
            _ => break,
        }
    }

    let mut mode = None;
    if let Some((candidate, after)) = rest.split_once('/') {
        if !candidate.is_empty()
            && candidate
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
        {
            mode = Some(candidate.to_ascii_lowercase());
            rest = after;
        }
    }

    let mut steps = Vec::new();
    for raw_step in split_sequence_steps(rest) {
        let Some((mod_parts, key_part)) = split_step_token(&raw_step) else {
            unknown_tokens.push(raw_step.clone());
            steps.push(ParsedStep {
                mods: Modifiers::default(),
                atom: KeyAtom::Opaque(raw_step),
            });
            continue;
        };
        let mut mods = Modifiers::default();
        let mut bad_mod = false;
        for m in mod_parts {
            match m.to_ascii_lowercase().as_str() {
                "ctrl" | "control" => mods.ctrl = true,
                "alt" | "opt" | "option" => mods.alt = true,
                "shift" => mods.shift = true,
                "super" | "cmd" | "meta" | "win" => mods.super_key = true,
                "primary" => mods.primary = true,
                _ => {
                    unknown_tokens.push(m.to_owned());
                    bad_mod = true;
                }
            }
        }
        if bad_mod {
            steps.push(ParsedStep {
                mods,
                atom: KeyAtom::Opaque(raw_step),
            });
            continue;
        }
        let atom = parse_key_atom(key_part, flags.physical, &mut mods);
        if let KeyAtom::Opaque(ref bad) = atom {
            unknown_tokens.push(bad.clone());
        }
        if matches!(&atom, KeyAtom::Logical(k) if k == "tab")
            && mods.shift
            && !mods.ctrl
            && !mods.alt
            && !mods.super_key
            && !mods.primary
        {
            steps.push(ParsedStep {
                mods: Modifiers::default(),
                atom: KeyAtom::Logical("backtab".to_owned()),
            });
        } else {
            steps.push(ParsedStep { mods, atom });
        }
    }

    ParsedTrigger {
        flags,
        mode,
        steps,
        unknown_tokens,
    }
}

pub fn resolve_concrete_step(step: &ParsedStep, platform: PlatformId) -> Option<ConcreteStep> {
    let mut atom = match &step.atom {
        KeyAtom::Logical(k) => ConcreteAtom::Logical(k.clone()),
        KeyAtom::Physical(c) => ConcreteAtom::Physical(c.clone()),
        _ => return None,
    };
    let is_mac = platform == PlatformId::Mac;
    let ctrl = step.mods.ctrl || (step.mods.primary && !is_mac);
    let super_key = step.mods.super_key || (step.mods.primary && is_mac);
    let alt = step.mods.alt;
    let mut shift = step.mods.shift;

    if let ConcreteAtom::Logical(ref k) = atom {
        if k == "backtab" {
            return Some(ConcreteStep {
                ctrl: false,
                alt: false,
                shift: false,
                super_key: false,
                atom: ConcreteAtom::Logical("backtab".to_owned()),
            });
        }
        let has_mod = ctrl || alt || super_key;
        if !has_mod && k.chars().count() == 1 {
            shift = false;
        } else if has_mod && k.len() == 1 {
            let ch = k.chars().next()?;
            if ch.is_ascii_uppercase() {
                atom = ConcreteAtom::Logical(ch.to_ascii_lowercase().to_string());
            }
        }
    }

    Some(ConcreteStep {
        ctrl,
        alt,
        shift,
        super_key,
        atom,
    })
}

pub fn canonical_step_key(step: &ConcreteStep) -> String {
    let mut parts: Vec<String> = Vec::new();
    if step.ctrl {
        parts.push("ctrl".to_owned());
    }
    if step.alt {
        parts.push("alt".to_owned());
    }
    if step.shift {
        parts.push("shift".to_owned());
    }
    if step.super_key {
        parts.push("super".to_owned());
    }
    match &step.atom {
        ConcreteAtom::Physical(code) => parts.push(format!("[{code}]")),
        ConcreteAtom::Logical(key) => {
            if key == " " {
                parts.push("space".to_owned());
            } else {
                parts.push(key.clone());
            }
        }
    }
    parts.join("+")
}

pub fn canonical_trigger_key(steps: &[ConcreteStep]) -> String {
    steps
        .iter()
        .map(canonical_step_key)
        .collect::<Vec<_>>()
        .join(">")
}

pub fn derive_literal_step(leader: &ConcreteStep) -> ConcreteStep {
    ConcreteStep {
        ctrl: false,
        alt: false,
        shift: false,
        super_key: false,
        atom: leader.atom.clone(),
    }
}

pub fn normalize_event_logical_key(key: &str) -> String {
    if key.chars().count() == 1 {
        return key.to_owned();
    }
    let lower = key.to_ascii_lowercase();
    named_logical_key(&lower)
        .map(str::to_owned)
        .unwrap_or(lower)
}

pub fn is_bare_modifier_key(key: &str) -> bool {
    matches!(key, "Shift" | "Control" | "Alt" | "Meta" | "Super")
}

pub fn event_matches_step(event: &NormalizedKeyEvent, step: &ConcreteStep) -> bool {
    if let ConcreteAtom::Logical(ref k) = step.atom {
        if k == "backtab" {
            let is_tab = event.key == "Tab"
                || event.code.as_deref() == Some("Tab")
                || event.key == "BackTab";
            return is_tab
                && (event.shift || event.key == "BackTab")
                && !event.ctrl
                && !event.alt
                && !event.super_key;
        }
    }

    match &step.atom {
        ConcreteAtom::Physical(code) => {
            event.code.as_deref() == Some(code.as_str())
                && event.ctrl == step.ctrl
                && event.alt == step.alt
                && event.shift == step.shift
                && event.super_key == step.super_key
        }
        ConcreteAtom::Logical(k) => {
            if event.ctrl != step.ctrl
                || event.alt != step.alt
                || event.super_key != step.super_key
            {
                return false;
            }
            let ev_key = normalize_event_logical_key(&event.key);
            let has_mod = step.ctrl || step.alt || step.super_key;
            if k.chars().count() == 1 && !has_mod {
                return ev_key == *k;
            }
            if event.shift != step.shift {
                return false;
            }
            if ev_key.eq_ignore_ascii_case(k) {
                return true;
            }
            if let Some(ref ev_code) = event.code {
                if let Some(expected) = logical_to_physical_code(k) {
                    if *ev_code == expected {
                        return true;
                    }
                }
            }
            false
        }
    }
}

pub fn format_step(step: &ConcreteStep, platform: PlatformId) -> String {
    let mac = platform == PlatformId::Mac;
    let mut parts: Vec<String> = Vec::new();
    if step.ctrl {
        parts.push("Ctrl".to_owned());
    }
    if step.alt {
        parts.push(if mac { "Option" } else { "Alt" }.to_owned());
    }
    if step.shift {
        parts.push("Shift".to_owned());
    }
    if step.super_key {
        parts.push(if mac { "Cmd" } else { "Super" }.to_owned());
    }

    match &step.atom {
        ConcreteAtom::Physical(code) => {
            if let Some(rest) = code.strip_prefix("Key") {
                if rest.len() == 1 {
                    parts.push(rest.to_owned());
                } else {
                    parts.push(code.clone());
                }
            } else if let Some(rest) = code.strip_prefix("Digit") {
                if rest.len() == 1 {
                    parts.push(rest.to_owned());
                } else {
                    parts.push(code.clone());
                }
            } else if let Some(disp) = physical_display(code) {
                parts.push(disp.to_owned());
            } else {
                parts.push(code.clone());
            }
        }
        ConcreteAtom::Logical(k) => {
            let disp = match k.as_str() {
                "arrowup" => "↑".to_owned(),
                "arrowdown" => "↓".to_owned(),
                "arrowleft" => "←".to_owned(),
                "arrowright" => "→".to_owned(),
                " " => "Space".to_owned(),
                "enter" => "Enter".to_owned(),
                "escape" => "Esc".to_owned(),
                "tab" => "Tab".to_owned(),
                "backtab" => "Shift+Tab".to_owned(),
                "backspace" => "Backspace".to_owned(),
                "delete" => "Delete".to_owned(),
                "pageup" => "PgUp".to_owned(),
                "pagedown" => "PgDn".to_owned(),
                "home" => "Home".to_owned(),
                "end" => "End".to_owned(),
                other => {
                    if other.chars().count() == 1 {
                        other.to_owned()
                    } else {
                        other.to_ascii_uppercase()
                    }
                }
            };
            parts.push(disp);
        }
    }
    parts.join("+")
}

pub fn format_trigger(steps: &[ConcreteStep], mode: Option<&str>, platform: PlatformId) -> String {
    let seq = steps
        .iter()
        .map(|s| format_step(s, platform))
        .collect::<Vec<_>>()
        .join(" ");
    match mode {
        Some(m) => format!("{m} / {seq}"),
        None => seq,
    }
}
