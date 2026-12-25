use crate::builtin_themes::{build_params, BuiltinOverrides, BuiltinTheme};
use crate::oklab::{hex_to_oklch, rad_to_deg};
use crate::theme_cache::ThemeParams;
use serde::Deserialize;
use std::collections::HashSet;
use std::sync::OnceLock;

const RAW_JSON: &str = include_str!("../palettes.json");

const ACCENT_SLOTS: [&str; 16] = [
    "black", "red", "green", "yellow", "blue", "magenta", "cyan", "white",
    "bright-black", "bright-red", "bright-green", "bright-yellow",
    "bright-blue", "bright-magenta", "bright-cyan", "bright-white",
];

const ACHROMATIC_CHROMA: f32 = 0.002;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AnsiPalette {
    pub id: String,
    pub name: String,
    pub family: String,
    pub mode: String,
    pub background: u32,
    pub foreground: u32,
    pub cursor: u32,
    pub selection: u32,
    pub ansi: [u32; 16],
    pub accent: usize,
}

#[derive(Deserialize)]
struct RawCatalogue {
    themes: Vec<RawPalette>,
}

#[derive(Deserialize)]
struct RawPalette {
    id: String,
    name: String,
    family: String,
    mode: String,
    background: String,
    foreground: String,
    cursor: String,
    selection: String,
    ansi: Vec<String>,
    accent: String,
}

static PALETTES: OnceLock<Vec<AnsiPalette>> = OnceLock::new();

pub fn palettes() -> &'static [AnsiPalette] {
    PALETTES.get_or_init(|| {
        parse(RAW_JSON).unwrap_or_else(|error| {
            eprintln!("[lib-theme] palettes.json refused: {}", error);
            Vec::new()
        })
    })
}

pub fn palette(id: &str) -> Option<&'static AnsiPalette> {
    palettes().iter().find(|palette| palette.id == id)
}

impl AnsiPalette {
    pub fn params(&self) -> ThemeParams {
        let light = self.mode == "light";
        let (core_dark, core_light) = if light {
            (self.foreground, self.background)
        } else {
            (self.background, self.foreground)
        };
        let spec = BuiltinTheme {
            name: self.name.clone(),
            mode: self.mode.clone(),
            core_dark: format!("#{:06x}", core_dark),
            core_light: format!("#{:06x}", core_light),
            ..BuiltinTheme::default()
        };
        let mut params = build_params(&spec, &BuiltinOverrides::default());

        let (_, background_chroma, _) = hex_to_oklch(self.background);
        let anchor_chroma = if background_chroma < ACHROMATIC_CHROMA {
            0.0
        } else {
            background_chroma
        };
        let anchor_hue = self.anchor_hue();
        if light {
            params.light_anchor_chroma = anchor_chroma;
            if let Some(hue) = anchor_hue {
                params.light_anchor_hue = hue;
            }
        } else {
            params.dark_anchor_chroma = anchor_chroma;
            if let Some(hue) = anchor_hue {
                params.dark_anchor_hue = hue;
            }
        }
        if let Some(hue) = hue_degrees(self.ansi[self.accent]) {
            params.tint_hue = hue;
        }

        params.ansi_red = self.ansi[1];
        params.ansi_yellow = self.ansi[3];
        params.ansi_green = self.ansi[2];
        params.ansi_cyan = self.ansi[6];
        params.ansi_blue = self.ansi[4];
        params.ansi_magenta = self.ansi[5];

        params.cursor_color = Some(self.cursor);
        params.cursor_accent_color = Some(self.background);
        params
    }

    fn anchor_hue(&self) -> Option<f32> {
        hue_degrees(self.background).or_else(|| hue_degrees(self.foreground))
    }
}

fn hue_degrees(hex: u32) -> Option<f32> {
    let (_, chroma, hue) = hex_to_oklch(hex);
    (chroma >= ACHROMATIC_CHROMA).then(|| rad_to_deg(hue).rem_euclid(360.0))
}

fn parse(raw: &str) -> Result<Vec<AnsiPalette>, String> {
    let catalogue: RawCatalogue = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    let mut seen = HashSet::new();
    catalogue
        .themes
        .into_iter()
        .map(|theme| {
            let id = theme.id;
            if !seen.insert(id.clone()) {
                return Err(format!("duplicate theme id: {}", id));
            }
            if theme.mode != "dark" && theme.mode != "light" {
                return Err(format!(
                    "{}: mode must be dark or light, not {:?}",
                    id, theme.mode
                ));
            }
            let accent = ACCENT_SLOTS
                .iter()
                .position(|slot| *slot == theme.accent)
                .ok_or_else(|| {
                    format!(
                        "{}: accent must name an ANSI slot ({}), not {:?}",
                        id,
                        ACCENT_SLOTS.join(", "),
                        theme.accent
                    )
                })?;
            if theme.ansi.len() != 16 {
                return Err(format!(
                    "{}: ansi must hold sixteen colours, not {}",
                    id,
                    theme.ansi.len()
                ));
            }
            let colour = |what: String, value: &str| {
                hex_color(value)
                    .ok_or_else(|| format!("{}: not a #rrggbb colour: {:?}", what, value))
            };
            let mut ansi = [0u32; 16];
            for (slot, value) in theme.ansi.iter().enumerate() {
                ansi[slot] = colour(format!("{}.ansi[{}]", id, slot), value)?;
            }
            let background = colour(format!("{}.background", id), &theme.background)?;
            let foreground = colour(format!("{}.foreground", id), &theme.foreground)?;
            let cursor = colour(format!("{}.cursor", id), &theme.cursor)?;
            let selection = colour(format!("{}.selection", id), &theme.selection)?;
            Ok(AnsiPalette {
                id,
                name: theme.name,
                family: theme.family,
                mode: theme.mode,
                background,
                foreground,
                cursor,
                selection,
                ansi,
                accent,
            })
        })
        .collect()
}

fn hex_color(value: &str) -> Option<u32> {
    let digits = value.strip_prefix('#')?;
    let well_formed = digits.len() == 6
        && digits
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    if well_formed {
        u32::from_str_radix(digits, 16).ok()
    } else {
        None
    }
}

