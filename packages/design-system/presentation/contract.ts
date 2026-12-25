export const CONTRACT = {
  "colorDepths": [
    "auto",
    "truecolor",
    "256",
    "16",
    "plain"
  ],
  "compactPolicies": [
    "recent",
    "configured"
  ],
  "documentSchema": "monolex.presentation.v1",
  "maxAliasLevels": 64,
  "maxBaseHops": 8,
  "maxDocumentBytes": 1048576,
  "maxThemeBytes": 262144,
  "maxVisits": 65536,
  "nativeDefaults": {
    "appearance": {
      "colorDepth": "auto",
      "roles": {},
      "runtimeColors": {},
      "theme": "builtin:terminal"
    },
    "navigation": {
      "new": {
        "compact": "recent",
        "groups": [
          "shell",
          "leashed",
          "unleashed"
        ],
        "ranks": {}
      }
    },
    "schema": "monolex.presentation-defaults.v1",
    "surface": "native"
  },
  "roles": [
    {
      "id": "ui.background",
      "legacy": null
    },
    {
      "id": "ui.cursor",
      "legacy": null
    },
    {
      "id": "ui.text.primary",
      "legacy": "text"
    },
    {
      "id": "ui.text.secondary",
      "legacy": "muted"
    },
    {
      "id": "ui.text.tertiary",
      "legacy": "dim"
    },
    {
      "id": "ui.accent",
      "legacy": "accent"
    },
    {
      "id": "ui.border",
      "legacy": "borderMuted"
    },
    {
      "id": "ui.border.focus",
      "legacy": "borderAccent"
    },
    {
      "id": "ui.selection.foreground",
      "legacy": "selectedText"
    },
    {
      "id": "ui.selection.background",
      "legacy": "selectedBg"
    },
    {
      "id": "ui.success",
      "legacy": "success"
    },
    {
      "id": "ui.error",
      "legacy": "error"
    },
    {
      "id": "ui.scrollbar.track",
      "legacy": "scrollbarTrack"
    },
    {
      "id": "ui.scrollbar.thumb",
      "legacy": "scrollbarThumb"
    },
    {
      "id": "composer.border.off",
      "legacy": "thinkingOff"
    },
    {
      "id": "composer.border.minimal",
      "legacy": "thinkingMinimal"
    },
    {
      "id": "composer.border.low",
      "legacy": "thinkingLow"
    },
    {
      "id": "composer.border.medium",
      "legacy": "thinkingMedium"
    },
    {
      "id": "composer.border.high",
      "legacy": "thinkingHigh"
    },
    {
      "id": "composer.border.xhigh",
      "legacy": "thinkingXhigh"
    },
    {
      "id": "composer.border.max",
      "legacy": "thinkingMax"
    },
    {
      "id": "composer.border.bash",
      "legacy": "bashMode"
    },
    {
      "id": "composer.background",
      "legacy": "composerBg"
    },
    {
      "id": "message.user.background",
      "legacy": "userMessageBg"
    },
    {
      "id": "state.working",
      "legacy": null
    },
    {
      "id": "state.current",
      "legacy": null
    },
    {
      "id": "state.complete",
      "legacy": "success"
    },
    {
      "id": "state.attention",
      "legacy": null
    },
    {
      "id": "state.interrupted",
      "legacy": "error"
    },
    {
      "id": "state.ready",
      "legacy": "muted"
    },
    {
      "id": "state.unavailable",
      "legacy": "muted"
    },
    {
      "id": "code.background",
      "legacy": null
    },
    {
      "id": "code.keyword",
      "legacy": null
    },
    {
      "id": "code.string",
      "legacy": null
    },
    {
      "id": "code.number",
      "legacy": null
    },
    {
      "id": "code.function",
      "legacy": null
    },
    {
      "id": "code.type",
      "legacy": null
    },
    {
      "id": "code.attribute",
      "legacy": null
    },
    {
      "id": "code.comment",
      "legacy": null
    },
    {
      "id": "code.punctuation",
      "legacy": null
    },
    {
      "id": "code.diff.add.background",
      "legacy": null
    },
    {
      "id": "code.diff.remove.background",
      "legacy": null
    },
    {
      "id": "code.diff.add.word.background",
      "legacy": null
    },
    {
      "id": "code.diff.remove.word.background",
      "legacy": null
    },
    {
      "id": "code.diff.remove.text",
      "legacy": null
    }
  ],
  "schema": "monolex.presentation-contract.v1"
} as const;
export const SCHEMA_FIELDS = {
  "root": [
    "appearance",
    "navigation",
    "schema"
  ],
  "appearance": [
    "byTheme",
    "colorDepth",
    "roles",
    "runtimeColors",
    "theme"
  ],
  "scope": [
    "roles",
    "runtimeColors"
  ],
  "badge": [
    "background",
    "foreground"
  ],
  "navigation": [
    "new"
  ],
  "new": [
    "compact",
    "groups",
    "ranks"
  ]
} as const;
