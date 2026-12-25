import type { ActionSpec } from './types.ts';

export const CORE_ACTIONS: readonly ActionSpec[] = [
  { id: 'mode.enter', domain: 'mode', title: 'Enter key mode', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'mode.exit', domain: 'mode', title: 'Exit key mode', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'mode.exit_all', domain: 'mode', title: 'Exit all key modes', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },

  { id: 'view.toggle_tty_chat', domain: 'view', title: 'Switch TTY and Chat', shortLabel: 'view', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'view.focus_mode_controls', domain: 'view', title: 'Focus view controls', surfaces: ['web', 'desktop'], defaultWhen: 'global' },
  { id: 'view.zoom_in', domain: 'view', title: 'Increase font size', surfaces: ['web', 'desktop'], repeatable: true, defaultWhen: 'global' },
  { id: 'view.zoom_out', domain: 'view', title: 'Decrease font size', surfaces: ['web', 'desktop'], repeatable: true, defaultWhen: 'global' },
  { id: 'view.zoom_reset', domain: 'view', title: 'Reset font size', surfaces: ['web', 'desktop'], defaultWhen: 'global' },

  { id: 'sidebar.toggle_left', domain: 'sidebar', title: 'Toggle left sidebar', shortLabel: 'fold', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'sidebar.focus_left', domain: 'sidebar', title: 'Focus left sidebar', shortLabel: 'sidebar', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'sidebar.toggle_right', domain: 'sidebar', title: 'Toggle right sidebar', surfaces: ['web', 'desktop'], defaultWhen: 'global' },
  { id: 'sidebar.focus_search', domain: 'sidebar', title: 'Focus sidebar search', shortLabel: 'search', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },

  { id: 'pane.split', domain: 'pane', title: 'Split pane', shortLabel: 'split', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'pane.close', domain: 'pane', title: 'Close pane', shortLabel: 'close', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'pane.zoom_toggle', domain: 'pane', title: 'Toggle pane zoom', shortLabel: 'zoom', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'pane.focus_next', domain: 'pane', title: 'Focus next pane', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'pane.focus_prev', domain: 'pane', title: 'Focus previous pane', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'pane.focus_dir', domain: 'pane', title: 'Focus pane in direction', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'pane.focus_index', domain: 'pane', title: 'Focus pane by number', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'pane.resize', domain: 'pane', title: 'Resize pane', shortLabel: 'resize', surfaces: ['web', 'tui', 'desktop'], repeatable: true, defaultWhen: 'global' },
  { id: 'pane.swap', domain: 'pane', title: 'Swap pane', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'pane.broadcast_toggle', domain: 'pane', title: 'Toggle broadcast input', surfaces: ['desktop'], defaultWhen: 'global' },

  { id: 'session.new', domain: 'session', title: 'New session', shortLabel: 'new', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'session.close', domain: 'session', title: 'Close session', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'session.next', domain: 'session', title: 'Next session', surfaces: ['web', 'tui', 'desktop'], repeatable: true, defaultWhen: 'global' },
  { id: 'session.prev', domain: 'session', title: 'Previous session', surfaces: ['web', 'tui', 'desktop'], repeatable: true, defaultWhen: 'global' },
  { id: 'session.index', domain: 'session', title: 'Session by number', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'session.last', domain: 'session', title: 'Previous active session', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'session.next_attention', domain: 'session', title: 'Next session needing attention', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'session.rename', domain: 'session', title: 'Rename session', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'session.group_marked', domain: 'session', title: 'Group marked sessions', surfaces: ['web', 'desktop'], defaultWhen: 'sidebar' },

  { id: 'composer.toggle_focus', domain: 'composer', title: 'Switch composer and terminal', surfaces: ['web', 'desktop'], defaultWhen: 'global' },
  { id: 'composer.toggle_visibility', domain: 'composer', title: 'Show or hide composer', surfaces: ['desktop'], defaultWhen: 'global' },
  { id: 'composer.send', domain: 'composer', title: 'Send message', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'composer' },
  { id: 'composer.newline', domain: 'composer', title: 'Insert new line', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'composer' },
  { id: 'composer.stop_turn', domain: 'composer', title: 'Stop active turn', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'composer' },
  { id: 'composer.history_prev', domain: 'composer', title: 'Previous prompt', surfaces: ['web', 'tui', 'desktop'], repeatable: true, defaultWhen: 'composer' },
  { id: 'composer.history_next', domain: 'composer', title: 'Next prompt', surfaces: ['web', 'tui', 'desktop'], repeatable: true, defaultWhen: 'composer' },
  { id: 'composer.save_prompt', domain: 'composer', title: 'Save prompt', surfaces: ['desktop'], defaultWhen: 'composer' },
  { id: 'composer.open_keys_help', domain: 'composer', title: 'Open composer keys list', surfaces: ['web', 'desktop'], defaultWhen: 'composer' },
  { id: 'composer.cycle_model', domain: 'composer', title: 'Cycle model', surfaces: ['tui'], defaultWhen: 'composer' },
  { id: 'composer.select_model', domain: 'composer', title: 'Open model selector', surfaces: ['tui'], defaultWhen: 'composer' },
  { id: 'composer.cycle_thinking', domain: 'composer', title: 'Cycle thinking level', surfaces: ['tui'], defaultWhen: 'composer' },
  { id: 'composer.toggle_tools', domain: 'composer', title: 'Toggle tool output expansion', surfaces: ['tui'], defaultWhen: 'composer' },
  { id: 'composer.toggle_thinking', domain: 'composer', title: 'Toggle thinking visibility', surfaces: ['tui'], defaultWhen: 'composer' },
  { id: 'composer.external_editor', domain: 'composer', title: 'Edit message in external editor', surfaces: ['tui'], defaultWhen: 'composer' },
  { id: 'composer.copy_last_assistant', domain: 'composer', title: 'Copy last assistant message', surfaces: ['tui'], defaultWhen: 'composer' },
  { id: 'composer.queue_followup', domain: 'composer', title: 'Queue follow-up message', surfaces: ['tui'], defaultWhen: 'composer' },
  { id: 'composer.restore_queued', domain: 'composer', title: 'Restore queued messages', surfaces: ['tui'], defaultWhen: 'composer' },

  { id: 'terminal.send_text', domain: 'terminal', title: 'Send text to terminal', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'terminal' },
  { id: 'terminal.send_key', domain: 'terminal', title: 'Send key to terminal', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'terminal' },
  { id: 'terminal.send_leader_literal', domain: 'terminal', title: 'Send leader key to terminal', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'terminal' },
  { id: 'terminal.copy', domain: 'terminal', title: 'Copy selection', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'terminal' },
  { id: 'terminal.paste', domain: 'terminal', title: 'Paste clipboard', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'terminal' },
  { id: 'terminal.scroll_page_up', domain: 'terminal', title: 'Scroll page up', surfaces: ['web', 'tui', 'desktop'], repeatable: true, defaultWhen: 'terminal' },
  { id: 'terminal.scroll_page_down', domain: 'terminal', title: 'Scroll page down', surfaces: ['web', 'tui', 'desktop'], repeatable: true, defaultWhen: 'terminal' },
  { id: 'terminal.scroll_bottom', domain: 'terminal', title: 'Scroll to bottom', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'terminal' },
  { id: 'terminal.copy_mode', domain: 'terminal', title: 'Enter copy mode', surfaces: ['tui'], defaultWhen: 'global' },
  { id: 'terminal.edit_scrollback', domain: 'terminal', title: 'Edit scrollback in editor', surfaces: ['tui'], defaultWhen: 'global' },
  { id: 'terminal.find', domain: 'terminal', title: 'Find in view', surfaces: ['web', 'desktop'], defaultWhen: 'file_viewer' },

  { id: 'palette.open', domain: 'palette', title: 'Open menu or command palette', shortLabel: 'menu', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'help.open_shortcuts', domain: 'help', title: 'Show keyboard shortcuts', shortLabel: 'help', surfaces: ['web', 'tui', 'desktop'], defaultWhen: 'global' },
  { id: 'layout.cycle', domain: 'layout', title: 'Cycle layout', surfaces: ['desktop'], defaultWhen: 'global' },
  { id: 'layout.toggle_document', domain: 'layout', title: 'Toggle document view', surfaces: ['web', 'desktop'], defaultWhen: 'global' },

  { id: 'command.run', domain: 'command', title: 'Run local command', surfaces: ['tui', 'desktop'], localOnly: true, defaultWhen: 'global' },
];

export function buildCatalogMap(actions: readonly ActionSpec[] = CORE_ACTIONS): Map<string, ActionSpec> {
  const map = new Map<string, ActionSpec>();
  for (const spec of actions) {
    map.set(spec.id, spec);
  }
  return map;
}

export function isLocalOnlyAction(actionId: string, catalog: ReadonlyMap<string, ActionSpec>): boolean {
  if (actionId.startsWith('command.') || actionId.startsWith('exec.')) return true;
  return catalog.get(actionId)?.localOnly === true;
}
