use crate::oklab::{deg_to_rad, hex_to_oklab, mix_in_oklab, oklch_to_hex, OklabColor};
use crate::theme_transform::{generate_ansi_16, generate_extended_ansi, generate_ui_colors};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    Dark,
    Light,
}

impl Default for ThemeMode {
    fn default() -> Self {
        ThemeMode::Dark
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeParams {
    pub mode: String,
    pub core_dark: u32,
    pub core_light: u32,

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

    pub ansi_red: u32,
    pub ansi_yellow: u32,
    pub ansi_green: u32,
    pub ansi_cyan: u32,
    pub ansi_blue: u32,
    pub ansi_magenta: u32,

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

    #[serde(default = "default_bg_secondary_ratio")]
    pub bg_secondary_ratio: f32,
    #[serde(default = "default_bg_tertiary_ratio")]
    pub bg_tertiary_ratio: f32,
    #[serde(default = "default_text_secondary_ratio")]
    pub text_secondary_ratio: f32,
    #[serde(default = "default_text_tertiary_ratio")]
    pub text_tertiary_ratio: f32,

    #[serde(default = "default_l_mid")]
    pub l_mid: f32,
    #[serde(default = "default_c_mid")]
    pub c_mid: f32,
    #[serde(default = "default_l_bright")]
    pub l_bright: f32,
    #[serde(default = "default_c_bright")]
    pub c_bright: f32,
    #[serde(default)]
    pub ansi_l_boost: f32,
    #[serde(default)]
    pub hue_shift: f32,
    #[serde(default)]
    pub ansi_dim: bool,
    #[serde(default)]
    pub ansi_high_contrast: bool,

    #[serde(default = "default_caustic_complementary")]
    pub caustic_complementary: f32,
    #[serde(default = "default_caustic_width")]
    pub caustic_width: f32,
    #[serde(default = "default_caustic_strength")]
    pub caustic_strength: f32,
    #[serde(default = "default_caustic_mode")]
    pub caustic_mode: String,

    #[serde(default)]
    pub flip_256: bool,
    #[serde(default)]
    pub flip_truecolor_l: bool,

    #[serde(default)]
    pub cursor_color: Option<u32>,
    #[serde(default)]
    pub cursor_accent_color: Option<u32>,
}

fn default_bg_secondary_ratio() -> f32 {
    0.94
}
fn default_bg_tertiary_ratio() -> f32 {
    0.88
}
fn default_text_secondary_ratio() -> f32 {
    0.70
}
fn default_text_tertiary_ratio() -> f32 {
    0.62
}
fn default_l_mid() -> f32 {
    55.0
}
fn default_c_mid() -> f32 {
    15.0
}
fn default_l_bright() -> f32 {
    72.0
}
fn default_c_bright() -> f32 {
    12.0
}
fn default_caustic_complementary() -> f32 {
    60.0
}
fn default_caustic_width() -> f32 {
    90.0
}
fn default_caustic_strength() -> f32 {
    10.0
}
fn default_caustic_mode() -> String {
    "compressGradient".to_string()
}

#[derive(Debug, Clone)]
pub struct ThemeTransformCache {
    pub mode: ThemeMode,
    pub core_dark: OklabColor,
    pub core_light: OklabColor,
    pub core_dark_hex: u32,
    pub core_light_hex: u32,

    pub dark_anchor_hue: f32,
    pub light_anchor_hue: f32,
    pub dark_anchor_chroma: f32,
    pub light_anchor_chroma: f32,
    pub anchor_hue: f32,
    pub anchor_chroma: f32,

    pub tint_hue: f32,
    pub tint_strength: f32,
    pub tint_chroma: f32,

    pub l_dark: f32,
    pub l_light: f32,
    pub l_range: f32,
    pub l_linear: [f32; 6],
    pub l_corrected: [f32; 6],
    pub rel_inc_23: f32,
    pub rel_inc_34: f32,

    pub c_base: f32,
    pub c_range: f32,

    pub ansi_red: OklabColor,
    pub ansi_yellow: OklabColor,
    pub ansi_green: OklabColor,
    pub ansi_cyan: OklabColor,
    pub ansi_blue: OklabColor,
    pub ansi_magenta: OklabColor,

    pub ansi_hues: [f32; 6],
    pub ansi_chromas: [f32; 6],

    pub bg_hue_inherit: f32,
    pub bg_chroma_boost: f32,
    pub bg_light_boost: f32,
    pub text_hue_inherit: f32,
    pub text_chroma_boost: f32,
    pub border_hue_inherit: f32,
    pub ansi_hue_inherit: f32,
    pub bright_hue_inherit: f32,

    pub bg_secondary_ratio: f32,
    pub bg_tertiary_ratio: f32,
    pub text_secondary_ratio: f32,
    pub text_tertiary_ratio: f32,

    pub l_mid: f32,
    pub c_mid: f32,
    pub l_bright: f32,
    pub c_bright: f32,
    pub ansi_l_boost: f32,
    pub hue_shift: f32,
    pub ansi_dim: bool,
    pub ansi_high_contrast: bool,

    pub normal_step: u8,
    pub bright_step: u8,

    pub caustic_hue: f32,
    pub caustic_width: f32,
    pub caustic_strength: f32,
    pub caustic_mode: u8,

    pub flip_256: bool,
    pub flip_truecolor_l: bool,

    pub ansi_16_hex: [u32; 16],
    pub extended_256_hex: [u32; 240],

    pub cursor_hex: Option<u32>,
    pub cursor_accent_hex: Option<u32>,

    pub ansi_16_dim_hex: [u32; 16],
    pub extended_256_dim_hex: [u32; 240],
    pub default_fg_dim_hex: u32,
    pub default_fg_bold_hex: u32,

    pub literal_ansi_16: Option<[u32; 16]>,
}

impl ThemeTransformCache {
    const CURSOR_ACCENT_HUE_DEG: f32 = 175.0;
    const CURSOR_BRIGHT_MIX_RATIO: f32 = 0.30;

    pub fn from_params(params: &ThemeParams) -> Self {
        let mode = if params.mode == "light" {
            ThemeMode::Light
        } else {
            ThemeMode::Dark
        };

        let core_dark = hex_to_oklab(params.core_dark);
        let core_light = hex_to_oklab(params.core_light);

        let l_dark = core_dark.l;
        let l_light = core_light.l;
        let l_range = (l_light - l_dark).max(0.001);

        let mut l_linear = [0.0f32; 6];
        for i in 0..6 {
            l_linear[i] = l_dark + (i as f32 / 5.0) * l_range;
        }

        let rel_inc_23 = if l_linear[2] > 0.0 {
            (l_linear[3] - l_linear[2]) / l_linear[2]
        } else {
            0.0
        };
        let rel_inc_34 = if l_linear[3] > 0.0 {
            (l_linear[4] - l_linear[3]) / l_linear[3]
        } else {
            0.0
        };

        let mut l_corrected = [0.0f32; 6];

        let l_step1_adjusted = if rel_inc_23 > -1.0 {
            l_linear[2] / (1.0 + rel_inc_23)
        } else {
            l_linear[1]
        };
        l_corrected[0] = if rel_inc_34 > -1.0 {
            l_step1_adjusted / (1.0 + rel_inc_34)
        } else {
            l_step1_adjusted
        };

        l_corrected[1] = if rel_inc_23 > -1.0 {
            l_linear[2] / (1.0 + rel_inc_23)
        } else {
            l_linear[1]
        };

        for i in 2..6 {
            l_corrected[i] = l_linear[i];
        }

        let ansi_red = hex_to_oklab(params.ansi_red);
        let ansi_yellow = hex_to_oklab(params.ansi_yellow);
        let ansi_green = hex_to_oklab(params.ansi_green);
        let ansi_cyan = hex_to_oklab(params.ansi_cyan);
        let ansi_blue = hex_to_oklab(params.ansi_blue);
        let ansi_magenta = hex_to_oklab(params.ansi_magenta);

        let ansi_colors = [
            ansi_red,
            ansi_yellow,
            ansi_green,
            ansi_cyan,
            ansi_blue,
            ansi_magenta,
        ];
        let mut ansi_hues = [0.0f32; 6];
        let mut ansi_chromas = [0.0f32; 6];
        for (i, c) in ansi_colors.iter().enumerate() {
            ansi_hues[i] = c.hue();
            ansi_chromas[i] = c.chroma();
        }

        let anchor_hue = if mode == ThemeMode::Dark {
            deg_to_rad(params.dark_anchor_hue)
        } else {
            deg_to_rad(params.light_anchor_hue)
        };
        let anchor_chroma = if mode == ThemeMode::Dark {
            params.dark_anchor_chroma
        } else {
            params.light_anchor_chroma
        };

        let mut normal_step = 3u8;
        let mut bright_step = 4u8;
        if params.ansi_high_contrast {
            bright_step = (bright_step + 1).min(5);
        }
        if params.ansi_dim {
            normal_step = normal_step.saturating_sub(1);
            bright_step = bright_step.saturating_sub(1);
        }

        let caustic_complementary_rad = deg_to_rad(params.caustic_complementary);
        let complementary = anchor_hue + std::f32::consts::PI;
        let caustic_hue =
            (complementary + caustic_complementary_rad).rem_euclid(2.0 * std::f32::consts::PI);
        let caustic_width = deg_to_rad(params.caustic_width);
        let caustic_strength = params.caustic_strength / 100.0;
        let caustic_mode = match params.caustic_mode.as_str() {
            "none" => 0u8,
            "compress" => 1u8,
            _ => 2u8,
        };

        Self {
            mode,
            core_dark,
            core_light,
            core_dark_hex: params.core_dark,
            core_light_hex: params.core_light,

            dark_anchor_hue: params.dark_anchor_hue,
            light_anchor_hue: params.light_anchor_hue,
            dark_anchor_chroma: params.dark_anchor_chroma,
            light_anchor_chroma: params.light_anchor_chroma,
            anchor_hue,
            anchor_chroma,

            tint_hue: deg_to_rad(params.tint_hue),
            tint_strength: params.tint_strength,
            tint_chroma: params.tint_chroma,

            l_dark,
            l_light,
            l_range,
            l_linear,
            l_corrected,
            rel_inc_23,
            rel_inc_34,

            c_base: params.c_mid / 100.0,
            c_range: (params.c_bright - params.c_mid) / 100.0,

            ansi_red,
            ansi_yellow,
            ansi_green,
            ansi_cyan,
            ansi_blue,
            ansi_magenta,
            ansi_hues,
            ansi_chromas,

            bg_hue_inherit: params.bg_hue_inherit,
            bg_chroma_boost: params.bg_chroma_boost,
            bg_light_boost: params.bg_light_boost,
            text_hue_inherit: params.text_hue_inherit,
            text_chroma_boost: params.text_chroma_boost,
            border_hue_inherit: params.border_hue_inherit,
            ansi_hue_inherit: params.ansi_hue_inherit,
            bright_hue_inherit: params.bright_hue_inherit,

            bg_secondary_ratio: params.bg_secondary_ratio,
            bg_tertiary_ratio: params.bg_tertiary_ratio,
            text_secondary_ratio: params.text_secondary_ratio,
            text_tertiary_ratio: params.text_tertiary_ratio,

            l_mid: params.l_mid,
            c_mid: params.c_mid,
            l_bright: params.l_bright,
            c_bright: params.c_bright,
            ansi_l_boost: params.ansi_l_boost,
            hue_shift: deg_to_rad(params.hue_shift),
            ansi_dim: params.ansi_dim,
            ansi_high_contrast: params.ansi_high_contrast,

            normal_step,
            bright_step,

            caustic_hue,
            caustic_width,
            caustic_strength,
            caustic_mode,

            flip_256: params.flip_256,
            flip_truecolor_l: params.flip_truecolor_l,

            ansi_16_hex: [0; 16],
            extended_256_hex: [0; 240],

            cursor_hex: None,
            cursor_accent_hex: None,

            ansi_16_dim_hex: [0; 16],
            extended_256_dim_hex: [0; 240],
            default_fg_dim_hex: 0,
            default_fg_bold_hex: 0,

            literal_ansi_16: None,
        }
    }

    pub fn set_literal_ansi_16(&mut self, ansi_16: [u32; 16]) {
        self.literal_ansi_16 = Some(ansi_16);
    }

    pub fn set_palettes(&mut self, ansi_16: [u32; 16], extended_256: [u32; 240]) {
        self.ansi_16_hex = ansi_16;
        self.extended_256_hex = extended_256;
    }

    pub fn set_cursor_colors(&mut self, cursor_bg: u32, cursor_fg: u32) {
        self.cursor_hex = Some(cursor_bg);
        self.cursor_accent_hex = Some(cursor_fg);
    }

    pub fn terminal_cursor_policy_fallback(&self) -> (u32, u32) {
        let ui = generate_ui_colors(self);
        let cursor_bg = match self.mode {
            ThemeMode::Light => ui.border_light,
            ThemeMode::Dark => {
                let accent = oklch_to_hex(
                    (self.l_mid / 100.0).clamp(0.0, 1.0),
                    (self.c_mid / 100.0).clamp(0.0, 0.4),
                    deg_to_rad(Self::CURSOR_ACCENT_HUE_DEG),
                );
                let core_bright = oklch_to_hex(
                    (self.l_bright / 100.0).clamp(0.0, 1.0),
                    (self.c_bright / 100.0).clamp(0.0, 0.4),
                    0.0,
                );
                mix_in_oklab(accent, core_bright, Self::CURSOR_BRIGHT_MIX_RATIO)
            }
        };

        let cursor_fg = ui.bg_primary;
        (cursor_bg, cursor_fg)
    }

    pub fn compute_dim_palettes(&mut self) {
        let shift_toward_bg_row = |hex: u32, cache: &ThemeTransformCache| -> u32 {
            let lab = hex_to_oklab(hex);
            let (input_l, input_c, input_h) = lab.to_lch();
            let mut nearest = 0usize;
            let mut best_delta = f32::MAX;
            for i in 0..6 {
                let delta = (cache.l_corrected[i] - input_l).abs();
                if delta < best_delta {
                    best_delta = delta;
                    nearest = i;
                }
            }

            let target = match cache.mode {
                ThemeMode::Dark => nearest.saturating_sub(1),
                ThemeMode::Light => (nearest + 1).min(5),
            };

            if target == nearest {
                hex
            } else {
                let target_l = cache.l_corrected[target];
                oklch_to_hex(target_l, input_c, input_h)
            }
        };

        for i in 0..16 {
            self.ansi_16_dim_hex[i] = shift_toward_bg_row(self.ansi_16_hex[i], self);
        }

        for i in 0..240 {
            self.extended_256_dim_hex[i] = shift_toward_bg_row(self.extended_256_hex[i], self);
        }

        let default_fg = if self.mode == ThemeMode::Dark {
            self.core_light_hex
        } else {
            self.core_dark_hex
        };
        self.default_fg_dim_hex = shift_toward_bg_row(default_fg, self);

        {
            use crate::oklab::{frame_drag, hex_to_oklab, oklch_to_hex};
            let fg_lab = hex_to_oklab(default_fg);
            let (fg_l, fg_c, fg_h) = fg_lab.to_lch();
            let effective_h = if fg_c < 0.01 { self.anchor_hue } else { fg_h };
            let base_chroma = if self.anchor_chroma > 0.0 {
                self.anchor_chroma
            } else {
                0.02
            };
            let border_chroma = base_chroma + self.border_hue_inherit * 0.06;
            let border_h = frame_drag(effective_h, self.anchor_hue, self.border_hue_inherit);
            self.default_fg_bold_hex = oklch_to_hex(fg_l - 0.1, border_chroma, border_h);
        }
    }

    pub fn get_ansi_color(&self, index: usize) -> Option<&OklabColor> {
        match index {
            0 => Some(&self.ansi_red),
            1 => Some(&self.ansi_yellow),
            2 => Some(&self.ansi_green),
            3 => Some(&self.ansi_cyan),
            4 => Some(&self.ansi_blue),
            5 => Some(&self.ansi_magenta),
            _ => None,
        }
    }
}

impl Default for ThemeTransformCache {
    fn default() -> Self {
        let params = ThemeParams {
            mode: "dark".to_string(),
            core_dark: 0x0b1117,
            core_light: 0x93a1a1,
            dark_anchor_hue: 250.0,
            light_anchor_hue: 197.0,
            dark_anchor_chroma: 0.018,
            light_anchor_chroma: 0.015,
            tint_hue: 210.0,
            tint_strength: 0.03,
            tint_chroma: 0.01,
            ansi_red: 0xc42e2b,
            ansi_yellow: 0xa37a00,
            ansi_green: 0x7a8c00,
            ansi_cyan: 0x26958c,
            ansi_blue: 0x2380c7,
            ansi_magenta: 0xc13179,
            bg_hue_inherit: 0.80,
            bg_chroma_boost: 0.008,
            bg_light_boost: 0.0,
            text_hue_inherit: 1.0,
            text_chroma_boost: 0.0,
            border_hue_inherit: 0.18,
            ansi_hue_inherit: 0.08,
            bright_hue_inherit: 0.05,
            bg_secondary_ratio: 0.96,
            bg_tertiary_ratio: 0.92,
            text_secondary_ratio: 0.70,
            text_tertiary_ratio: 0.62,
            l_mid: 50.0,
            c_mid: 10.0,
            l_bright: 75.0,
            c_bright: 12.0,
            ansi_l_boost: 0.0,
            hue_shift: 0.0,
            ansi_dim: false,
            ansi_high_contrast: false,
            caustic_complementary: 60.0,
            caustic_width: 90.0,
            caustic_strength: 10.0,
            caustic_mode: "compressGradient".to_string(),
            flip_256: false,
            flip_truecolor_l: false,
            cursor_color: None,
            cursor_accent_color: None,
        };
        let mut cache = Self::from_params(&params);

        let ansi_16 = generate_ansi_16(&cache);
        let extended_256 = generate_extended_ansi(&cache);

        let ansi_16_arr: [u32; 16] = [
            ansi_16.black,
            ansi_16.red,
            ansi_16.green,
            ansi_16.yellow,
            ansi_16.blue,
            ansi_16.magenta,
            ansi_16.cyan,
            ansi_16.white,
            ansi_16.bright_black,
            ansi_16.bright_red,
            ansi_16.bright_green,
            ansi_16.bright_yellow,
            ansi_16.bright_blue,
            ansi_16.bright_magenta,
            ansi_16.bright_cyan,
            ansi_16.bright_white,
        ];
        let mut extended_arr: [u32; 240] = [0; 240];
        extended_arr.copy_from_slice(&extended_256);

        cache.set_palettes(ansi_16_arr, extended_arr);
        cache.compute_dim_palettes();

        let (cursor_bg, cursor_fg) = cache.terminal_cursor_policy_fallback();
        cache.set_cursor_colors(cursor_bg, cursor_fg);

        cache
    }
}

