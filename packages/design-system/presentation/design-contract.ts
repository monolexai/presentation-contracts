export const DESIGN_CONTRACT = {
  "schema": "monolex.design-contract.v1",
  "contractVersion": 1,
  "packSchema": "monolex.design-pack.v1",
  "id": "design-monolex",
  "maxManifestBytes": 262144,
  "maxStylesheetBytes": 2097152,
  "maxIconsBytes": 1048576,
  "maxTokens": 2048,
  "maxIconIds": 512,
  "maxKeyBytes": 128,
  "internalTokens": [
    "--prose-unit",
    "--prose-region-density"
  ],
  "surfaces": [
    "desktop",
    "web",
    "frame"
  ],
  "roles": {
    "font.ui": {
      "kind": "font",
      "min": 1,
      "max": 256,
      "choices": [],
      "target": "--design-font-ui"
    },
    "font.mono": {
      "kind": "font",
      "min": 1,
      "max": 256,
      "choices": [],
      "target": "--design-font-mono"
    },
    "font.prose": {
      "kind": "font",
      "min": 1,
      "max": 256,
      "choices": [],
      "target": "--design-font-prose"
    },
    "font.heading": {
      "kind": "font",
      "min": 1,
      "max": 256,
      "choices": [],
      "target": "--design-font-heading"
    },
    "type.base": {
      "kind": "px",
      "min": 8,
      "max": 40,
      "choices": [],
      "target": "--design-type-base"
    },
    "type.monoRatio": {
      "kind": "number",
      "min": 0.5,
      "max": 2,
      "choices": [],
      "target": "--design-mono-ratio"
    },
    "space.unit": {
      "kind": "px",
      "min": 1,
      "max": 16,
      "choices": [],
      "target": "--design-space-unit"
    },
    "corner.shape": {
      "kind": "shape",
      "min": 0,
      "max": 0,
      "choices": [
        "round",
        "squircle",
        "bevel",
        "scoop",
        "notch",
        "square",
        "continuous"
      ],
      "target": "--design-corner-shape"
    },
    "corner.scale": {
      "kind": "number",
      "min": 0,
      "max": 3,
      "choices": [],
      "target": "--design-corner-scale"
    },
    "line.width": {
      "kind": "px",
      "min": 0,
      "max": 4,
      "choices": [],
      "target": "--design-line-width"
    },
    "line.focusWidth": {
      "kind": "px",
      "min": 1,
      "max": 8,
      "choices": [],
      "target": "--design-focus-width"
    },
    "line.focusOffset": {
      "kind": "px",
      "min": 0,
      "max": 12,
      "choices": [],
      "target": "--design-focus-offset"
    },
    "elevation.menu": {
      "kind": "shadow",
      "min": 0,
      "max": 0,
      "choices": [
        "none",
        "menu",
        "raised",
        "modal"
      ],
      "target": "--design-shadow-menu"
    },
    "elevation.popover": {
      "kind": "shadow",
      "min": 0,
      "max": 0,
      "choices": [
        "none",
        "menu",
        "raised",
        "modal"
      ],
      "target": "--design-shadow-popover"
    },
    "elevation.dialog": {
      "kind": "shadow",
      "min": 0,
      "max": 0,
      "choices": [
        "none",
        "menu",
        "raised",
        "modal"
      ],
      "target": "--design-shadow-modal"
    },
    "motion.fast": {
      "kind": "duration",
      "min": 0,
      "max": 2000,
      "choices": [],
      "target": "--design-motion-fast"
    },
    "motion.normal": {
      "kind": "duration",
      "min": 0,
      "max": 2000,
      "choices": [],
      "target": "--design-motion-normal"
    },
    "motion.easing": {
      "kind": "keyword",
      "min": 0,
      "max": 0,
      "choices": [
        "linear",
        "ease",
        "ease-in",
        "ease-out",
        "ease-in-out",
        "step-start",
        "step-end"
      ],
      "target": "--design-motion-easing"
    },
    "control.regular": {
      "kind": "px",
      "min": 20,
      "max": 64,
      "choices": [],
      "target": "--design-control-regular"
    },
    "control.small": {
      "kind": "px",
      "min": 16,
      "max": 48,
      "choices": [],
      "target": "--design-control-small"
    },
    "control.touch": {
      "kind": "px",
      "min": 44,
      "max": 80,
      "choices": [],
      "target": "--design-control-touch"
    },
    "icon.size": {
      "kind": "px",
      "min": 8,
      "max": 48,
      "choices": [],
      "target": "--design-icon-size"
    },
    "icon.stroke": {
      "kind": "number",
      "min": 0.5,
      "max": 4,
      "choices": [],
      "target": "--design-icon-stroke"
    }
  },
  "shapePresets": {
    "round": "round",
    "squircle": "squircle",
    "bevel": "bevel",
    "scoop": "scoop",
    "notch": "notch",
    "square": "square",
    "continuous": "superellipse(1.37)"
  },
  "shadowPresets": {
    "none": "none",
    "menu": "0 4px 12px var(--shadow-color)",
    "raised": "0 8px 24px var(--shadow-color)",
    "modal": "0 12px 48px var(--shadow-color)"
  }
} as const;
