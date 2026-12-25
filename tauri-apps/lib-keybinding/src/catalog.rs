use crate::types::{ActionSpec, SurfaceId};
use std::collections::HashMap;

const ALL: &[SurfaceId] = &[SurfaceId::Web, SurfaceId::Tui, SurfaceId::Desktop];
const WEB_DESKTOP: &[SurfaceId] = &[SurfaceId::Web, SurfaceId::Desktop];
const TUI_DESKTOP: &[SurfaceId] = &[SurfaceId::Tui, SurfaceId::Desktop];
const TUI_ONLY: &[SurfaceId] = &[SurfaceId::Tui];
const DESKTOP_ONLY: &[SurfaceId] = &[SurfaceId::Desktop];

pub const CORE_ACTIONS: &[ActionSpec] = &[
    ActionSpec { id: "mode.enter", domain: "mode", title: "Enter key mode", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "mode.exit", domain: "mode", title: "Exit key mode", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "mode.exit_all", domain: "mode", title: "Exit all key modes", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },

    ActionSpec { id: "view.toggle_tty_chat", domain: "view", title: "Switch TTY and Chat", short_label: Some("view"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "view.focus_mode_controls", domain: "view", title: "Focus view controls", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "view.zoom_in", domain: "view", title: "Increase font size", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: Some(true), default_when: "global" },
    ActionSpec { id: "view.zoom_out", domain: "view", title: "Decrease font size", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: Some(true), default_when: "global" },
    ActionSpec { id: "view.zoom_reset", domain: "view", title: "Reset font size", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: None, default_when: "global" },

    ActionSpec { id: "sidebar.toggle_left", domain: "sidebar", title: "Toggle left sidebar", short_label: Some("fold"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "sidebar.focus_left", domain: "sidebar", title: "Focus left sidebar", short_label: Some("sidebar"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "sidebar.toggle_right", domain: "sidebar", title: "Toggle right sidebar", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "sidebar.focus_search", domain: "sidebar", title: "Focus sidebar search", short_label: Some("search"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },

    ActionSpec { id: "pane.split", domain: "pane", title: "Split pane", short_label: Some("split"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "pane.close", domain: "pane", title: "Close pane", short_label: Some("close"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "pane.zoom_toggle", domain: "pane", title: "Toggle pane zoom", short_label: Some("zoom"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "pane.focus_next", domain: "pane", title: "Focus next pane", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "pane.focus_prev", domain: "pane", title: "Focus previous pane", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "pane.focus_dir", domain: "pane", title: "Focus pane in direction", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "pane.focus_index", domain: "pane", title: "Focus pane by number", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "pane.resize", domain: "pane", title: "Resize pane", short_label: Some("resize"), surfaces: ALL, local_only: false, repeatable: Some(true), default_when: "global" },
    ActionSpec { id: "pane.swap", domain: "pane", title: "Swap pane", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "pane.broadcast_toggle", domain: "pane", title: "Toggle broadcast input", short_label: None, surfaces: DESKTOP_ONLY, local_only: false, repeatable: None, default_when: "global" },

    ActionSpec { id: "session.new", domain: "session", title: "New session", short_label: Some("new"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "session.close", domain: "session", title: "Close session", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "session.next", domain: "session", title: "Next session", short_label: None, surfaces: ALL, local_only: false, repeatable: Some(true), default_when: "global" },
    ActionSpec { id: "session.prev", domain: "session", title: "Previous session", short_label: None, surfaces: ALL, local_only: false, repeatable: Some(true), default_when: "global" },
    ActionSpec { id: "session.index", domain: "session", title: "Session by number", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "session.last", domain: "session", title: "Previous active session", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "session.next_attention", domain: "session", title: "Next session needing attention", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "session.rename", domain: "session", title: "Rename session", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "session.group_marked", domain: "session", title: "Group marked sessions", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: None, default_when: "sidebar" },

    ActionSpec { id: "composer.toggle_focus", domain: "composer", title: "Switch composer and terminal", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "composer.toggle_visibility", domain: "composer", title: "Show or hide composer", short_label: None, surfaces: DESKTOP_ONLY, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "composer.send", domain: "composer", title: "Send message", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.newline", domain: "composer", title: "Insert new line", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.stop_turn", domain: "composer", title: "Stop active turn", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.history_prev", domain: "composer", title: "Previous prompt", short_label: None, surfaces: ALL, local_only: false, repeatable: Some(true), default_when: "composer" },
    ActionSpec { id: "composer.history_next", domain: "composer", title: "Next prompt", short_label: None, surfaces: ALL, local_only: false, repeatable: Some(true), default_when: "composer" },
    ActionSpec { id: "composer.save_prompt", domain: "composer", title: "Save prompt", short_label: None, surfaces: DESKTOP_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.open_keys_help", domain: "composer", title: "Open composer keys list", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.cycle_model", domain: "composer", title: "Cycle model", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.select_model", domain: "composer", title: "Open model selector", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.cycle_thinking", domain: "composer", title: "Cycle thinking level", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.toggle_tools", domain: "composer", title: "Toggle tool output expansion", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.toggle_thinking", domain: "composer", title: "Toggle thinking visibility", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.external_editor", domain: "composer", title: "Edit message in external editor", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.copy_last_assistant", domain: "composer", title: "Copy last assistant message", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.queue_followup", domain: "composer", title: "Queue follow-up message", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },
    ActionSpec { id: "composer.restore_queued", domain: "composer", title: "Restore queued messages", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "composer" },

    ActionSpec { id: "terminal.send_text", domain: "terminal", title: "Send text to terminal", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "terminal" },
    ActionSpec { id: "terminal.send_key", domain: "terminal", title: "Send key to terminal", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "terminal" },
    ActionSpec { id: "terminal.send_leader_literal", domain: "terminal", title: "Send leader key to terminal", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "terminal" },
    ActionSpec { id: "terminal.copy", domain: "terminal", title: "Copy selection", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "terminal" },
    ActionSpec { id: "terminal.paste", domain: "terminal", title: "Paste clipboard", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "terminal" },
    ActionSpec { id: "terminal.scroll_page_up", domain: "terminal", title: "Scroll page up", short_label: None, surfaces: ALL, local_only: false, repeatable: Some(true), default_when: "terminal" },
    ActionSpec { id: "terminal.scroll_page_down", domain: "terminal", title: "Scroll page down", short_label: None, surfaces: ALL, local_only: false, repeatable: Some(true), default_when: "terminal" },
    ActionSpec { id: "terminal.scroll_bottom", domain: "terminal", title: "Scroll to bottom", short_label: None, surfaces: ALL, local_only: false, repeatable: None, default_when: "terminal" },
    ActionSpec { id: "terminal.copy_mode", domain: "terminal", title: "Enter copy mode", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "terminal.edit_scrollback", domain: "terminal", title: "Edit scrollback in editor", short_label: None, surfaces: TUI_ONLY, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "terminal.find", domain: "terminal", title: "Find in view", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: None, default_when: "file_viewer" },

    ActionSpec { id: "palette.open", domain: "palette", title: "Open menu or command palette", short_label: Some("menu"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "help.open_shortcuts", domain: "help", title: "Show keyboard shortcuts", short_label: Some("help"), surfaces: ALL, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "layout.cycle", domain: "layout", title: "Cycle layout", short_label: None, surfaces: DESKTOP_ONLY, local_only: false, repeatable: None, default_when: "global" },
    ActionSpec { id: "layout.toggle_document", domain: "layout", title: "Toggle document view", short_label: None, surfaces: WEB_DESKTOP, local_only: false, repeatable: None, default_when: "global" },

    ActionSpec { id: "command.run", domain: "command", title: "Run local command", short_label: None, surfaces: TUI_DESKTOP, local_only: true, repeatable: None, default_when: "global" },
];

pub fn build_catalog_map(actions: &[ActionSpec]) -> HashMap<&'static str, ActionSpec> {
    let mut map = HashMap::with_capacity(actions.len());
    for spec in actions {
        map.insert(spec.id, spec.clone());
    }
    map
}

pub fn is_local_only_action(action_id: &str, catalog: &HashMap<&'static str, ActionSpec>) -> bool {
    if action_id.starts_with("command.") || action_id.starts_with("exec.") {
        return true;
    }
    catalog.get(action_id).is_some_and(|spec| spec.local_only)
}
