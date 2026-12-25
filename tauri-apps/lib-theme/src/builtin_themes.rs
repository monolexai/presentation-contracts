use crate::theme_cache::ThemeParams;
use serde::Deserialize;
use std::collections::HashMap;
use std::sync::OnceLock;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinTheme {
    pub name: String,
    pub mode: String,
    pub core_dark: String,
    pub core_light: String,

    #[serde(default)]
    pub dark_anchor_hue: f32,
    #[serde(default)]
    pub light_anchor_hue: f32,
    #[serde(default)]
    pub dark_anchor_chroma: f32,
    #[serde(default)]
    pub light_anchor_chroma: f32,

    #[serde(default)]
    pub tint_hue: f32,
    #[serde(default)]
    pub tint_strength: f32,
    #[serde(default)]
    pub tint_chroma: f32,

    #[serde(rename = "Lmid", default)]
    pub l_mid: f32,
    #[serde(rename = "Cmid", default)]
    pub c_mid: f32,
    #[serde(rename = "Lbright", default)]
    pub l_bright: f32,
    #[serde(rename = "Cbright", default)]
    pub c_bright: f32,

    #[serde(default)]
    pub ansi_l_boost: f32,
    #[serde(default)]
    pub hue_shift: f32,

    #[serde(default)]
    pub bg_hue_inherit: f32,
    #[serde(default)]
    pub bg_chroma_boost: f32,
    #[serde(default)]
    pub bg_light_boost: f32,
    #[serde(default)]
    pub text_hue_inherit: f32,
    #[serde(default)]
    pub text_chroma_boost: f32,
    #[serde(default)]
    pub border_hue_inherit: f32,
    #[serde(default)]
    pub ansi_hue_inherit: f32,
    #[serde(default)]
    pub bright_hue_inherit: f32,

    #[serde(default)]
    pub bg_secondary_ratio: f32,
    #[serde(default)]
    pub bg_tertiary_ratio: f32,
    #[serde(default)]
    pub text_secondary_ratio: f32,
    #[serde(default)]
    pub text_tertiary_ratio: f32,

    #[serde(default)]
    pub ansi_dim: bool,
    #[serde(default)]
    pub ansi_high_contrast: bool,

    #[serde(default)]
    pub caustic_complementary: Option<f32>,
    #[serde(default)]
    pub caustic_width: Option<f32>,
    #[serde(default)]
    pub caustic_strength: Option<f32>,
    #[serde(default)]
    pub caustic_mode: Option<String>,

    #[serde(default)]
    pub heading_hue_rotation: Option<f32>,
}

#[derive(Debug, Clone, Default)]
pub struct BuiltinOverrides {
    pub flip_l: Option<bool>,
    pub ansi_dim: Option<bool>,
    pub ansi_high_contrast: Option<bool>,
    pub cursor_color: Option<u32>,
    pub cursor_accent_color: Option<u32>,
}

const RAW_JSON: &str = include_str!("../builtin_themes.json");

static REGISTRY: OnceLock<HashMap<String, BuiltinTheme>> = OnceLock::new();

pub fn registry() -> &'static HashMap<String, BuiltinTheme> {
    REGISTRY.get_or_init(|| {
        let raw: HashMap<String, serde_json::Value> =
            serde_json::from_str(RAW_JSON).expect("builtin_themes.json must be valid JSON");
        raw.into_iter()
            .filter(|(k, _)| !k.starts_with('_'))
            .map(|(k, v)| {
                let theme: BuiltinTheme = serde_json::from_value(v.clone())
                    .unwrap_or_else(|e| panic!("Invalid theme '{}': {} | data: {}", k, e, v));
                (k, theme)
            })
            .collect()
    })
}

pub fn get(id: &str) -> Option<&'static BuiltinTheme> {
    registry().get(id)
}

pub fn list() -> Vec<(&'static String, &'static BuiltinTheme)> {
    let mut all: Vec<_> = registry().iter().collect();
    all.sort_by_key(|(k, _)| k.as_str());
    all
}

pub fn build_params(theme: &BuiltinTheme, ov: &BuiltinOverrides) -> ThemeParams {
    const CHROMA_SCALE: f32 = 0.4 / 100.0;

    const DEFAULT_ANSI_RED: u32 = 0xc42e2b;
    const DEFAULT_ANSI_YELLOW: u32 = 0xa37a00;
    const DEFAULT_ANSI_GREEN: u32 = 0x7a8c00;
    const DEFAULT_ANSI_CYAN: u32 = 0x26958c;
    const DEFAULT_ANSI_BLUE: u32 = 0x2380c7;
    const DEFAULT_ANSI_MAGENTA: u32 = 0xc13179;

    let core_dark = parse_hex(&theme.core_dark).unwrap_or(0x000000);
    let core_light = parse_hex(&theme.core_light).unwrap_or(0xffffff);

    let ansi_dim = ov.ansi_dim.unwrap_or(theme.ansi_dim);
    let ansi_high_contrast = ov.ansi_high_contrast.unwrap_or(theme.ansi_high_contrast);

    let flip_default_for_mode = theme.mode == "light";
    let flip_256 = ov.flip_l.unwrap_or(flip_default_for_mode);
    let flip_truecolor_l = flip_256;

    let dark_anchor_hue = if theme.dark_anchor_hue == 0.0 {
        250.0
    } else {
        theme.dark_anchor_hue
    };
    let light_anchor_hue = if theme.light_anchor_hue == 0.0 {
        197.0
    } else {
        theme.light_anchor_hue
    };
    let dark_anchor_chroma_raw = if theme.dark_anchor_chroma == 0.0 {
        4.5
    } else {
        theme.dark_anchor_chroma
    };
    let light_anchor_chroma_raw = if theme.light_anchor_chroma == 0.0 {
        3.75
    } else {
        theme.light_anchor_chroma
    };
    let tint_hue = if theme.tint_hue == 0.0 {
        210.0
    } else {
        theme.tint_hue
    };
    let tint_strength_raw = if theme.tint_strength == 0.0 {
        3.0
    } else {
        theme.tint_strength
    };
    let tint_chroma_raw = if theme.tint_chroma == 0.0 {
        1.0
    } else {
        theme.tint_chroma
    };

    let bg_hue_inherit = if theme.bg_hue_inherit == 0.0 {
        80.0
    } else {
        theme.bg_hue_inherit
    };
    let text_hue_inherit = if theme.text_hue_inherit == 0.0 {
        100.0
    } else {
        theme.text_hue_inherit
    };
    let border_hue_inherit = if theme.border_hue_inherit == 0.0 {
        18.0
    } else {
        theme.border_hue_inherit
    };
    let ansi_hue_inherit = if theme.ansi_hue_inherit == 0.0 {
        8.0
    } else {
        theme.ansi_hue_inherit
    };
    let bright_hue_inherit = if theme.bright_hue_inherit == 0.0 {
        5.0
    } else {
        theme.bright_hue_inherit
    };
    let bg_chroma_boost_raw = if theme.bg_chroma_boost == 0.0 {
        2.0
    } else {
        theme.bg_chroma_boost
    };

    let bg_secondary_ratio = if theme.bg_secondary_ratio == 0.0 {
        96.0
    } else {
        theme.bg_secondary_ratio
    };
    let bg_tertiary_ratio = if theme.bg_tertiary_ratio == 0.0 {
        92.0
    } else {
        theme.bg_tertiary_ratio
    };
    let text_secondary_ratio = if theme.text_secondary_ratio == 0.0 {
        70.0
    } else {
        theme.text_secondary_ratio
    };
    let text_tertiary_ratio = if theme.text_tertiary_ratio == 0.0 {
        62.0
    } else {
        theme.text_tertiary_ratio
    };

    ThemeParams {
        mode: theme.mode.clone(),
        core_dark,
        core_light,
        dark_anchor_hue,
        light_anchor_hue,
        dark_anchor_chroma: dark_anchor_chroma_raw * CHROMA_SCALE,
        light_anchor_chroma: light_anchor_chroma_raw * CHROMA_SCALE,
        tint_hue,
        tint_strength: tint_strength_raw / 100.0,
        tint_chroma: tint_chroma_raw * CHROMA_SCALE,
        ansi_red: DEFAULT_ANSI_RED,
        ansi_yellow: DEFAULT_ANSI_YELLOW,
        ansi_green: DEFAULT_ANSI_GREEN,
        ansi_cyan: DEFAULT_ANSI_CYAN,
        ansi_blue: DEFAULT_ANSI_BLUE,
        ansi_magenta: DEFAULT_ANSI_MAGENTA,
        bg_hue_inherit: bg_hue_inherit / 100.0,
        bg_chroma_boost: bg_chroma_boost_raw * CHROMA_SCALE,
        bg_light_boost: theme.bg_light_boost / 100.0,
        text_hue_inherit: text_hue_inherit / 100.0,
        text_chroma_boost: theme.text_chroma_boost * CHROMA_SCALE,
        border_hue_inherit: border_hue_inherit / 100.0,
        ansi_hue_inherit: ansi_hue_inherit / 100.0,
        bright_hue_inherit: bright_hue_inherit / 100.0,
        bg_secondary_ratio: bg_secondary_ratio / 100.0,
        bg_tertiary_ratio: bg_tertiary_ratio / 100.0,
        text_secondary_ratio: text_secondary_ratio / 100.0,
        text_tertiary_ratio: text_tertiary_ratio / 100.0,
        l_mid: if theme.l_mid == 0.0 {
            50.0
        } else {
            theme.l_mid
        },
        c_mid: if theme.c_mid == 0.0 {
            10.0
        } else {
            theme.c_mid
        },
        l_bright: if theme.l_bright == 0.0 {
            75.0
        } else {
            theme.l_bright
        },
        c_bright: if theme.c_bright == 0.0 {
            12.0
        } else {
            theme.c_bright
        },
        ansi_l_boost: theme.ansi_l_boost,
        hue_shift: theme.hue_shift,
        ansi_dim,
        ansi_high_contrast,
        caustic_complementary: theme.caustic_complementary.unwrap_or(60.0),
        caustic_width: theme.caustic_width.unwrap_or(90.0),
        caustic_strength: theme.caustic_strength.unwrap_or(10.0),
        caustic_mode: theme
            .caustic_mode
            .clone()
            .unwrap_or_else(|| "compressGradient".to_string()),
        flip_256,
        flip_truecolor_l,
        cursor_color: ov.cursor_color,
        cursor_accent_color: ov.cursor_accent_color,
    }
}

fn parse_hex(s: &str) -> Option<u32> {
    let s = s.trim_start_matches('#');
    u32::from_str_radix(s, 16).ok()
}

