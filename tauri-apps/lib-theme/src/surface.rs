use crate::{
    builtin_themes, generate_ansi_16, generate_chromatic_cube, generate_extended_ansi,
    generate_ui_colors, hex_to_oklab, hex_to_oklch, mix_in_oklab, oklab_to_hex, oklch_to_hex,
    palette, OklabColor, ThemeTransformCache,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceTheme {
    pub id: String,
    pub name: String,
    pub mode: String,
    pub background: u32,
    pub cursor: u32,
    pub ansi: Vec<u32>,
    pub roles: SurfaceRoles,
    pub diff_remove_syntax: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceRoles {
    pub text: u32,
    pub muted: u32,
    pub dim: u32,
    pub accent: u32,
    pub border: u32,
    pub selection: u32,
    pub selected_text: u32,
    pub code_background: u32,
    pub success: u32,
    pub warning: u32,
    pub error: u32,
    pub working: u32,
    pub current: u32,
    pub keyword: u32,
    pub string: u32,
    pub number: u32,
    pub function: u32,
    pub type_name: u32,
    pub attribute: u32,
    pub comment: u32,
    pub punctuation: u32,
    pub diff_add_background: u32,
    pub diff_remove_background: u32,
    pub diff_add_word_background: u32,
    pub diff_remove_word_background: u32,
    pub diff_remove_text: u32,
}

pub fn catalogue() -> Vec<SurfaceTheme> {
    builtin_themes::list()
        .into_iter()
        .filter(|(id, _)| palette::palette(id).is_none())
        .filter_map(|(id, _)| resolve(id))
        .chain(palette::palettes().iter().filter_map(|p| resolve(&p.id)))
        .collect()
}

pub fn resolve(id: &str) -> Option<SurfaceTheme> {
    let authored = palette::palette(id);
    let (name, mode, mut cache) = if let Some(palette) = authored {
        let mut cache = ThemeTransformCache::from_params(&palette.params());
        cache.set_literal_ansi_16(palette.ansi);
        (palette.name.clone(), palette.mode.clone(), cache)
    } else {
        let theme = builtin_themes::get(id)?;
        let params = builtin_themes::build_params(theme, &Default::default());
        (
            theme.name.clone(),
            theme.mode.clone(),
            ThemeTransformCache::from_params(&params),
        )
    };
    let a = generate_ansi_16(&cache);
    let base = [
        a.black,
        a.red,
        a.green,
        a.yellow,
        a.blue,
        a.magenta,
        a.cyan,
        a.white,
        a.bright_black,
        a.bright_red,
        a.bright_green,
        a.bright_yellow,
        a.bright_blue,
        a.bright_magenta,
        a.bright_cyan,
        a.bright_white,
    ];
    let extended = generate_extended_ansi(&cache);
    let extended_array: [u32; 240] = extended.as_slice().try_into().ok()?;
    cache.set_palettes(base, extended_array);
    let mut semantic = base;
    if authored.is_none() {
        for (index, degrees, anchor) in [
            (1, 25.0_f32, cache.ansi_red),
            (2, 130.0, cache.ansi_green),
            (3, 85.0, cache.ansi_yellow),
            (4, 230.0, cache.ansi_blue),
            (5, 340.0, cache.ansi_magenta),
            (6, 190.0, cache.ansi_cyan),
        ] {
            let (lightness, chroma, hue) = hex_to_oklch(base[index]);
            let (_, source_chroma, _) = anchor.to_lch();
            let source_hue = degrees.to_radians();
            let delta = (hue - source_hue + std::f32::consts::PI).rem_euclid(std::f32::consts::TAU)
                - std::f32::consts::PI;
            let bound = 15.0_f32.to_radians();
            semantic[index] = oklch_to_hex(
                lightness,
                chroma.max(source_chroma * 0.5),
                source_hue + delta.clamp(-bound, bound),
            );
        }
    }
    let ui = generate_ui_colors(&cache);
    let bg = ui.bg_primary;
    let foreground = authored.map_or(ui.text_primary, |p| p.foreground);
    let selection = authored.map_or(ui.bg_tertiary, |p| p.selection);
    let accent = authored.map_or_else(
        || standard_accent(ui.l_mid, ui.c_mid, bg, mode == "light"),
        |p| p.ansi[p.accent],
    );
    let code_background = ui.bg_secondary;
    let success = readable(semantic[2], bg, 4.5);
    let warning = readable(semantic[3], bg, 4.5);
    let error = readable(semantic[1], bg, 4.5);
    let seed_add = mix_in_oklab(bg, success, 0.12);
    let seed_remove = mix_in_oklab(bg, error, 0.12);
    let text_surfaces = [bg, code_background, seed_add, seed_remove];
    let cube = generate_chromatic_cube(&cache);
    let chromatic = |source| {
        let candidates = cube
            .iter()
            .copied()
            .filter(|candidate| {
                text_surfaces
                    .iter()
                    .all(|bg| contrast(*candidate, *bg) >= 4.5)
            })
            .filter(|candidate| hue_distance(source, *candidate) <= 0.55);
        let nearest =
            candidates.min_by(|a, b| distance(*a, source).total_cmp(&distance(*b, source)));
        nearest.unwrap_or_else(|| readable_on(source, &text_surfaces, 4.5))
    };
    let text = readable(foreground, bg, 4.5);
    let muted = readable(ui.text_secondary, bg, 4.5);
    let dim = readable(ui.text_tertiary, bg, 4.5);
    let keyword = chromatic(semantic[5]);
    let string = chromatic(semantic[2]);
    let number = chromatic(mix_in_oklab(semantic[1], semantic[3], 0.5));
    let function = chromatic(semantic[4]);
    let type_name = chromatic(semantic[3]);
    let attribute = chromatic(semantic[6]);
    let comment = readable_on(ui.text_secondary, &text_surfaces, 4.5);
    let punctuation = readable_on(foreground, &text_surfaces, 4.5);
    let light = mode == "light";
    let inks = [
        text,
        keyword,
        string,
        number,
        function,
        type_name,
        attribute,
        comment,
        punctuation,
    ];
    let diff_add_background = diff_fill(bg, success, &inks, DIFF_LINE, light);
    let diff_remove_background = diff_fill(bg, error, &inks, DIFF_LINE, light);
    let diff_add_word_background = diff_fill(bg, success, &inks, DIFF_WORD, light);
    let diff_remove_word_background = diff_fill(bg, error, &inks, DIFF_WORD, light);
    let diff_remove_text = readable_on(
        muted,
        &[diff_remove_background, diff_remove_word_background],
        4.5,
    );
    let diff_remove_syntax = [keyword, string, number, function, type_name, attribute]
        .into_iter()
        .all(|ink| !shares_hue(ink, error));
    let cursor = authored.map_or_else(
        || {
            if mode == "light" {
                ui.border_light
            } else {
                oklch_to_hex(
                    ui.l_bright / 100.0,
                    css_chroma(ui.c_bright),
                    175_f32.to_radians(),
                )
            }
        },
        |p| p.cursor,
    );
    Some(SurfaceTheme {
        id: id.to_owned(),
        name,
        mode,
        background: bg,
        cursor,
        ansi: base.into_iter().chain(extended).collect(),
        roles: SurfaceRoles {
            text,
            muted,
            dim,
            accent: readable(accent, bg, 4.5),
            border: ui.border_primary,
            selection,
            selected_text: readable(text, selection, 4.5),
            code_background,
            success,
            warning,
            error,
            working: readable(semantic[4], bg, 4.5),
            current: readable(semantic[6], bg, 4.5),
            keyword,
            string,
            number,
            function,
            type_name,
            attribute,
            comment,
            punctuation,
            diff_add_background,
            diff_remove_background,
            diff_add_word_background,
            diff_remove_word_background,
            diff_remove_text,
        },
        diff_remove_syntax,
    })
}

#[derive(Clone, Copy)]
struct DiffFill {
    target: f32,
    chroma: f32,
    floor: f64,
}

const DIFF_LINE: DiffFill = DiffFill {
    target: 26.0,
    chroma: 0.07,
    floor: 4.5,
};
const DIFF_WORD: DiffFill = DiffFill {
    target: 42.0,
    chroma: 0.11,
    floor: 3.0,
};

fn diff_fill(background: u32, signal: u32, inks: &[u32], fill: DiffFill, light: bool) -> u32 {
    let canvas = hex_to_oklab(background);
    let towards = hex_to_oklab(signal);
    let hue = (towards.b - canvas.b).atan2(towards.a - canvas.a);
    let (cos, sin) = (hue.cos(), hue.sin());
    let direction = if light { -1.0 } else { 1.0 };
    let mut best: Option<(f32, u32, u32)> = None;
    for step in 0..=30u32 {
        let lightness = canvas.l + direction * step as f32 / 100.0;
        for chroma_step in 0..=((fill.chroma * 200.0).round() as u32) {
            let chroma = chroma_step as f32 / 200.0;
            let candidate =
                OklabColor::new(lightness, canvas.a + chroma * cos, canvas.b + chroma * sin);
            if !in_gamut(candidate) {
                continue;
            }
            let color = oklab_to_hex(candidate);
            if inks.iter().any(|ink| contrast(*ink, color) < fill.floor) {
                continue;
            }
            let reach = lab_distance(background, color);
            let miss = if reach < fill.target {
                fill.target - reach
            } else {
                (reach - fill.target) * 0.5
            };
            if best.is_none_or(|(score, _, moved)| miss < score || (miss == score && step < moved))
            {
                best = Some((miss, color, step));
            }
        }
    }
    best.map_or(background, |(_, color, _)| color)
}

fn in_gamut(lab: OklabColor) -> bool {
    let l = (lab.l + 0.396_337_78 * lab.a + 0.215_803_76 * lab.b).powi(3);
    let m = (lab.l - 0.105_561_346 * lab.a - 0.063_854_17 * lab.b).powi(3);
    let s = (lab.l - 0.089_484_18 * lab.a - 1.291_485_5 * lab.b).powi(3);
    [
        4.076_741_7 * l - 3.307_711_6 * m + 0.230_969_94 * s,
        -1.268_438 * l + 2.609_757_4 * m - 0.341_319_38 * s,
        -0.004_196_086_3 * l - 0.703_418_6 * m + 1.707_614_7 * s,
    ]
    .iter()
    .all(|channel| (-0.0005..=1.0005).contains(channel))
}

fn lab_distance(a: u32, b: u32) -> f32 {
    let lab = |hex: u32| {
        let linear = |v: u32| {
            let v = (v & 255) as f32 / 255.0;
            if v <= 0.040_45 {
                v / 12.92
            } else {
                ((v + 0.055) / 1.055).powf(2.4)
            }
        };
        let (r, g, b) = (linear(hex >> 16), linear(hex >> 8), linear(hex));
        let x = (0.412_4 * r + 0.357_6 * g + 0.180_5 * b) / 0.950_47;
        let y = 0.212_6 * r + 0.715_2 * g + 0.072_2 * b;
        let z = (0.019_3 * r + 0.119_2 * g + 0.950_5 * b) / 1.088_83;
        let f = |t: f32| {
            if t > 216.0 / 24389.0 {
                t.cbrt()
            } else {
                (24389.0 / 27.0 * t + 16.0) / 116.0
            }
        };
        let (fx, fy, fz) = (f(x), f(y), f(z));
        (116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz))
    };
    let (a, b) = (lab(a), lab(b));
    ((a.0 - b.0).powi(2) + (a.1 - b.1).powi(2) + (a.2 - b.2).powi(2)).sqrt()
}

fn shares_hue(ink: u32, signal: u32) -> bool {
    hex_to_oklab(ink).chroma() > 0.06 && hue_distance(ink, signal) < 0.45
}

fn css_chroma(chroma: f32) -> f32 {
    format!("{:.2}", f64::from(chroma) / 100.0)
        .parse()
        .expect("finite preset chroma")
}

fn standard_accent(lightness: f32, chroma: f32, background: u32, light: bool) -> u32 {
    let mut l = lightness;
    let step = if light { -1.0 } else { 1.0 };
    loop {
        let color = oklch_to_hex(l / 100.0, css_chroma(chroma), 175_f32.to_radians());
        if contrast(color, background) >= 4.5 {
            return color;
        }
        if !(0.0..=100.0).contains(&(l + step)) {
            return readable(color, background, 4.5);
        }
        l += step;
    }
}

pub fn contrast(a: u32, b: u32) -> f64 {
    let luminance = |hex: u32| {
        let linear = |v: u32| {
            let v = f64::from(v & 255) / 255.0;
            if v <= 0.04045 {
                v / 12.92
            } else {
                ((v + 0.055) / 1.055).powf(2.4)
            }
        };
        0.2126 * linear(hex >> 16) + 0.7152 * linear(hex >> 8) + 0.0722 * linear(hex)
    };
    let (a, b) = (luminance(a), luminance(b));
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

fn distance(a: u32, b: u32) -> f32 {
    let (a, b) = (hex_to_oklab(a), hex_to_oklab(b));
    ((a.l - b.l).powi(2) + (a.a - b.a).powi(2) + (a.b - b.b).powi(2)).sqrt()
}

fn hue_distance(a: u32, b: u32) -> f32 {
    let (a, b) = (hex_to_oklab(a), hex_to_oklab(b));
    let ca = a.a.hypot(a.b);
    let cb = b.a.hypot(b.b);
    if ca < 0.015 {
        return if cb < 0.025 {
            0.0
        } else {
            std::f32::consts::PI
        };
    }
    if cb < 0.015 {
        return std::f32::consts::PI;
    }
    let delta = (a.b.atan2(a.a) - b.b.atan2(b.a)).abs();
    delta.min(2.0 * std::f32::consts::PI - delta)
}

pub fn readable(color: u32, background: u32, target: f64) -> u32 {
    readable_on(color, &[background], target)
}

fn readable_on(color: u32, backgrounds: &[u32], target: f64) -> u32 {
    let passes = |color| backgrounds.iter().all(|bg| contrast(color, *bg) >= target);
    if passes(color) {
        return color;
    }
    let original = hex_to_oklab(color);
    (0..=200)
        .map(|step| {
            let mut candidate = original;
            candidate.l = step as f32 / 200.0;
            oklab_to_hex(candidate)
        })
        .chain([0, 0xffffff])
        .filter(|candidate| passes(*candidate))
        .min_by(|a, b| distance(*a, color).total_cmp(&distance(*b, color)))
        .unwrap_or(color)
}

pub fn xterm_rgb(index: u8) -> u32 {
    const ANSI: [u32; 16] = [
        0, 0x800000, 0x008000, 0x808000, 0x000080, 0x800080, 0x008080, 0xc0c0c0, 0x808080,
        0xff0000, 0x00ff00, 0xffff00, 0x0000ff, 0xff00ff, 0x00ffff, 0xffffff,
    ];
    if index < 16 {
        return ANSI[usize::from(index)];
    }
    if index >= 232 {
        return u32::from(8 + 10 * (index - 232)) * 0x010101;
    }
    const LEVELS: [u32; 6] = [0, 95, 135, 175, 215, 255];
    let n = usize::from(index - 16);
    (LEVELS[n / 36] << 16) | (LEVELS[n / 6 % 6] << 8) | LEVELS[n % 6]
}

fn nearest_index(color: u32, background: Option<u32>, used: &[u8]) -> u8 {
    let readable: Vec<u8> = (16..=255)
        .filter(|index| background.is_none_or(|bg| contrast(xterm_rgb(*index), bg) >= 4.5))
        .collect();
    let unused: Vec<u8> = readable
        .iter()
        .copied()
        .filter(|index| !used.contains(index))
        .collect();
    let candidates = if unused.is_empty() { readable } else { unused };
    if background.is_none() {
        return candidates
            .into_iter()
            .min_by(|a, b| {
                distance(xterm_rgb(*a), color).total_cmp(&distance(xterm_rgb(*b), color))
            })
            .unwrap_or(255);
    }
    let nearest_hue = candidates
        .iter()
        .map(|index| hue_distance(color, xterm_rgb(*index)))
        .min_by(f32::total_cmp)
        .unwrap_or(0.0);
    candidates
        .iter()
        .copied()
        .filter(|index| hue_distance(color, xterm_rgb(*index)) <= nearest_hue + 0.35)
        .min_by(|a, b| {
            let score = |index: u8| {
                let rgb = xterm_rgb(index);
                let crowding = used
                    .iter()
                    .map(|prior| (0.075 - distance(rgb, xterm_rgb(*prior))).max(0.0))
                    .fold(0.0_f32, f32::max);
                distance(rgb, color) + crowding * 3.0
            };
            score(*a).total_cmp(&score(*b))
        })
        .unwrap_or(255)
}

fn signal_fill_index(color: u32, avoid: &[u8]) -> u8 {
    let candidates: Vec<u8> = (16..=255).filter(|index| !avoid.contains(index)).collect();
    let nearest_hue = candidates
        .iter()
        .map(|index| hue_distance(color, xterm_rgb(*index)))
        .min_by(f32::total_cmp)
        .unwrap_or(0.0);
    candidates
        .into_iter()
        .filter(|index| hue_distance(color, xterm_rgb(*index)) <= nearest_hue + 0.35)
        .min_by(|a, b| distance(xterm_rgb(*a), color).total_cmp(&distance(xterm_rgb(*b), color)))
        .unwrap_or(255)
}

impl SurfaceRoles {
    pub fn indexed(&self, background: u32) -> Self {
        let text = |color| u32::from(nearest_index(color, Some(background), &[]));
        let fill = |color| u32::from(nearest_index(color, None, &[]));
        let selection = fill(self.selection);
        let canvas = nearest_index(background, None, &[]);
        let add = signal_fill_index(self.diff_add_background, &[canvas]);
        let remove = signal_fill_index(self.diff_remove_background, &[canvas, add]);
        let add_word = signal_fill_index(self.diff_add_word_background, &[canvas, add, remove]);
        let remove_word = signal_fill_index(
            self.diff_remove_word_background,
            &[canvas, add, remove, add_word],
        );
        let (diff_add_background, diff_remove_background) = (u32::from(add), u32::from(remove));
        let (diff_add_word_background, diff_remove_word_background) =
            (u32::from(add_word), u32::from(remove_word));
        let mut used = Vec::new();
        let mut syntax = |color| {
            let index = nearest_index(color, Some(background), &used);
            used.push(index);
            u32::from(index)
        };
        let keyword = syntax(self.keyword);
        let string = syntax(self.string);
        let number = syntax(self.number);
        let function = syntax(self.function);
        let type_name = syntax(self.type_name);
        let attribute = syntax(self.attribute);
        Self {
            text: text(self.text),
            muted: text(self.muted),
            dim: text(self.dim),
            accent: text(self.accent),
            border: fill(self.border),
            selection,
            selected_text: u32::from(nearest_index(
                self.selected_text,
                Some(xterm_rgb(selection as u8)),
                &[],
            )),
            code_background: fill(self.code_background),
            success: text(self.success),
            warning: text(self.warning),
            error: text(self.error),
            working: text(self.working),
            current: text(self.current),
            keyword,
            string,
            number,
            function,
            type_name,
            attribute,
            comment: text(self.comment),
            punctuation: text(self.punctuation),
            diff_add_background,
            diff_remove_background,
            diff_add_word_background,
            diff_remove_word_background,
            diff_remove_text: u32::from(nearest_index(
                self.diff_remove_text,
                Some(xterm_rgb(diff_remove_background as u8)),
                &[],
            )),
        }
    }
}

