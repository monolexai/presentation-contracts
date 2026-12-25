#![allow(dead_code)]

use crate::oklab::{
    frame_drag, hex_to_oklab, mix_in_oklab, mix_oklab, oklab_to_hex, oklch_to_hex, OklabColor,
};
use crate::theme_cache::{ThemeMode, ThemeTransformCache};
use serde::Serialize;

#[inline]
fn einstein_arc_compress(hue: f32, caustic_hue: f32, strength: f32, width: f32) -> f32 {
    if width == 0.0 || strength == 0.0 {
        return hue;
    }

    let mut delta = hue - caustic_hue;
    let two_pi = 2.0 * std::f32::consts::PI;
    while delta > std::f32::consts::PI {
        delta -= two_pi;
    }
    while delta < -std::f32::consts::PI {
        delta += two_pi;
    }

    let abs_d = delta.abs();
    let side = if delta >= 0.0 { 1.0 } else { -1.0 };

    const MIN_ZONE_RATIO: f32 = 0.1;
    let zone_ratio = 1.0 - strength * (1.0 - MIN_ZONE_RATIO);
    let compressed_width = width * zone_ratio;

    let rest_original = std::f32::consts::PI - width;
    let freed_space = width - compressed_width;
    let rest_expanded = rest_original + freed_space;

    let new_diff = if abs_d <= width {
        (abs_d / width) * compressed_width
    } else {
        if rest_original <= 0.0 {
            return hue;
        }
        let pos_in_rest = abs_d - width;
        let normalized_pos = pos_in_rest / rest_original;
        compressed_width + normalized_pos * rest_expanded
    };

    let result = caustic_hue + side * new_diff;
    result.rem_euclid(two_pi)
}

#[inline]
fn inverse_einstein_arc(display_hue: f32, caustic_hue: f32, strength: f32, width: f32) -> f32 {
    if width == 0.0 || strength == 0.0 {
        return display_hue;
    }

    const MIN_ZONE_RATIO: f32 = 0.1;
    let zone_ratio = 1.0 - strength * (1.0 - MIN_ZONE_RATIO);
    let compressed_width = width * zone_ratio;
    let rest_original = std::f32::consts::PI - width;
    let freed_space = width - compressed_width;
    let rest_expanded = rest_original + freed_space;

    let two_pi = 2.0 * std::f32::consts::PI;
    let mut diff = display_hue - caustic_hue;
    while diff > std::f32::consts::PI {
        diff -= two_pi;
    }
    while diff < -std::f32::consts::PI {
        diff += two_pi;
    }

    let abs_diff = diff.abs();
    let side = if diff >= 0.0 { 1.0 } else { -1.0 };

    let original_diff = if abs_diff <= compressed_width {
        (abs_diff / compressed_width) * width
    } else {
        if rest_expanded <= 0.0 {
            return display_hue;
        }
        let pos_in_expanded = abs_diff - compressed_width;
        let normalized_pos = pos_in_expanded / rest_expanded;
        width + normalized_pos * rest_original
    };

    let original_hue = caustic_hue + side * original_diff;
    original_hue.rem_euclid(two_pi)
}

#[inline]
fn fill_with_caustic_gradient(
    hue: f32,
    caustic_hue: f32,
    strength: f32,
    width: f32,
    base_l: f32,
    base_c: f32,
) -> Option<(f32, f32, f32)> {
    if width == 0.0 || strength == 0.0 {
        return None;
    }

    let two_pi = 2.0 * std::f32::consts::PI;
    let mut delta = hue - caustic_hue;
    while delta > std::f32::consts::PI {
        delta -= two_pi;
    }
    while delta < -std::f32::consts::PI {
        delta += two_pi;
    }

    let abs_d = delta.abs();
    if abs_d > width {
        return None;
    }

    let left_boundary = (caustic_hue - width).rem_euclid(two_pi);
    let right_boundary = (caustic_hue + width).rem_euclid(two_pi);

    let t = (delta + width) / (2.0 * width);

    let left_a = base_c * left_boundary.cos();
    let left_b = base_c * left_boundary.sin();
    let right_a = base_c * right_boundary.cos();
    let right_b = base_c * right_boundary.sin();

    Some((
        base_l,
        left_a * (1.0 - t) + right_a * t,
        left_b * (1.0 - t) + right_b * t,
    ))
}

#[inline]
pub fn apply_einstein_arc(
    hue: f32,
    l: f32,
    c: f32,
    cache: &ThemeTransformCache,
) -> (f32, f32, f32) {
    if cache.caustic_mode == 0 || cache.caustic_width == 0.0 || cache.caustic_strength == 0.0 {
        return (l, c * hue.cos(), c * hue.sin());
    }

    if c <= 0.01 {
        return (l, c * hue.cos(), c * hue.sin());
    }

    match cache.caustic_mode {
        1 => {
            let warped_hue = inverse_einstein_arc(
                hue,
                cache.caustic_hue,
                cache.caustic_strength,
                cache.caustic_width,
            );
            (l, c * warped_hue.cos(), c * warped_hue.sin())
        }
        _ => {
            const MIN_ZONE_RATIO: f32 = 0.1;
            let zone_ratio = 1.0 - cache.caustic_strength * (1.0 - MIN_ZONE_RATIO);
            let compressed_width = cache.caustic_width * zone_ratio;

            let two_pi = 2.0 * std::f32::consts::PI;
            let mut diff = hue - cache.caustic_hue;
            while diff > std::f32::consts::PI {
                diff -= two_pi;
            }
            while diff < -std::f32::consts::PI {
                diff += two_pi;
            }
            let dist = diff.abs();

            if dist > compressed_width {
                let original_hue = inverse_einstein_arc(
                    hue,
                    cache.caustic_hue,
                    cache.caustic_strength,
                    cache.caustic_width,
                );
                (l, c * original_hue.cos(), c * original_hue.sin())
            } else {
                let left_boundary = (cache.caustic_hue - cache.caustic_width).rem_euclid(two_pi);
                let right_boundary = (cache.caustic_hue + cache.caustic_width).rem_euclid(two_pi);

                let normalized_pos = (diff + compressed_width) / (2.0 * compressed_width);

                let left_a = c * left_boundary.cos();
                let left_b = c * left_boundary.sin();
                let right_a = c * right_boundary.cos();
                let right_b = c * right_boundary.sin();

                (
                    l,
                    left_a + (right_a - left_a) * normalized_pos,
                    left_b + (right_b - left_b) * normalized_pos,
                )
            }
        }
    }
}

pub fn color_scale_truecolor(
    input_hex: u32,
    step: u32,
    max_steps: u32,
    cache: &ThemeTransformCache,
) -> u32 {
    let input_lab = hex_to_oklab(input_hex);

    let h = input_lab.hue();
    let base_c = input_lab.chroma();

    let max_steps = max_steps.max(2) as f32;
    let normalized_step = (step as f32 / (max_steps - 1.0)) * 5.0;
    let step_floor = (normalized_step as usize).min(5);
    let step_frac = normalized_step - step_floor as f32;

    let l = if step_floor >= 5 {
        cache.l_corrected[5]
    } else {
        cache.l_corrected[step_floor]
            + (cache.l_corrected[step_floor + 1] - cache.l_corrected[step_floor]) * step_frac
    };

    let ratio = step as f32 / (max_steps - 1.0);
    let c = base_c * (0.4 + ratio * 0.6);

    let (final_l, final_a, final_b) = apply_einstein_arc(h, l, c, cache);

    let output_lab = OklabColor {
        l: final_l,
        a: final_a,
        b: final_b,
    };
    oklab_to_hex(output_lab)
}

pub fn transform_truecolor(input_hex: u32, cache: &ThemeTransformCache) -> u32 {
    let input_lab = hex_to_oklab(input_hex);

    let (input_l, input_c, input_h) = input_lab.to_lch();

    let effective_l = if cache.flip_truecolor_l {
        1.0 - input_l.clamp(0.0, 1.0) * 0.8
    } else {
        input_l.clamp(0.0, 1.0)
    };

    let normalized = effective_l * 5.0;
    let step_floor = (normalized as usize).min(5);
    let step_frac = normalized - step_floor as f32;

    let output_l = if step_floor >= 5 {
        cache.l_corrected[5]
    } else {
        cache.l_corrected[step_floor]
            + (cache.l_corrected[step_floor + 1] - cache.l_corrected[step_floor]) * step_frac
    };

    let ratio = normalized / 5.0;
    let output_c = input_c * (0.4 + ratio * 0.6);

    let output_h = if cache.tint_strength > 0.0 {
        frame_drag(input_h, cache.tint_hue, cache.tint_strength)
    } else {
        input_h
    };

    let (final_l, final_a, final_b) = apply_einstein_arc(output_h, output_l, output_c, cache);

    let output_lab = OklabColor {
        l: final_l,
        a: final_a,
        b: final_b,
    };
    oklab_to_hex(output_lab)
}

pub fn generate_hue_wheel(cache: &ThemeTransformCache, hue_steps: u32) -> Vec<u32> {
    let primary_hues = [
        &cache.ansi_red,
        &cache.ansi_yellow,
        &cache.ansi_green,
        &cache.ansi_cyan,
        &cache.ansi_blue,
        &cache.ansi_magenta,
    ];

    let mut hues = Vec::with_capacity(hue_steps as usize);
    let steps_per_segment = hue_steps / 6;

    for segment in 0..6 {
        let hue1 = primary_hues[segment];
        let hue2 = primary_hues[(segment + 1) % 6];

        for step in 0..steps_per_segment {
            let ratio = step as f32 / steps_per_segment as f32;
            let mixed = mix_oklab(hue1, hue2, ratio);
            hues.push(oklab_to_hex(mixed));
        }
    }

    hues
}

pub fn generate_grayscale(cache: &ThemeTransformCache, steps: u32) -> Vec<u32> {
    let mut grays = Vec::with_capacity(steps as usize);

    for i in 0..steps {
        let ratio = i as f32 / (steps - 1).max(1) as f32;
        let mixed = mix_oklab(&cache.core_dark, &cache.core_light, ratio);
        grays.push(oklab_to_hex(mixed));
    }

    grays
}

pub fn generate_extended_ansi(cache: &ThemeTransformCache) -> Vec<u32> {
    let mut colors = Vec::with_capacity(240);

    const LEVELS: [u32; 6] = [0x00, 0x5f, 0x87, 0xaf, 0xd7, 0xff];
    for offset in 0..216 {
        let r = LEVELS[(offset / 36) as usize];
        let g = LEVELS[((offset / 6) % 6) as usize];
        let b = LEVELS[(offset % 6) as usize];
        let input_hex = (r << 16) | (g << 8) | b;
        colors.push(transform_truecolor(input_hex, cache));
    }

    for n in 0..24 {
        let c = 8 + n * 10;
        let input_hex = ((c as u32) << 16) | ((c as u32) << 8) | (c as u32);
        colors.push(transform_truecolor(input_hex, cache));
    }

    colors
}

pub fn generate_chromatic_cube(cache: &ThemeTransformCache) -> Vec<u32> {
    let hues = generate_hue_wheel(cache, 36);
    let mut cube: Vec<u32> = Vec::with_capacity(216);
    for light in 0..6u32 {
        for hue_idx in 0..36usize {
            cube.push(color_scale_truecolor(hues[hue_idx], light, 6, cache));
        }
    }
    cube
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiColors {
    pub bg_primary: u32,
    pub bg_secondary: u32,
    pub bg_tertiary: u32,
    pub text_primary: u32,
    pub text_secondary: u32,
    pub text_tertiary: u32,
    pub border_primary: u32,
    pub border_secondary: u32,
    pub border_light: u32,

    pub l_mid: f32,
    pub c_mid: f32,
    pub l_bright: f32,
    pub c_bright: f32,

    pub core_dark: u32,
    pub core_light: u32,
}

fn apply_warp_to_hex(hex: u32, cache: &ThemeTransformCache) -> u32 {
    if cache.caustic_mode == 0 || cache.caustic_strength == 0.0 {
        return hex;
    }

    let lab = hex_to_oklab(hex);
    let (l, c, h) = lab.to_lch();

    let (new_l, new_a, new_b) = apply_einstein_arc(h, l, c, cache);

    oklab_to_hex(OklabColor {
        l: new_l,
        a: new_a,
        b: new_b,
    })
}

pub fn generate_ui_colors(cache: &ThemeTransformCache) -> UiColors {
    let (bg, text) = if cache.mode == ThemeMode::Dark {
        (cache.core_dark_hex, cache.core_light_hex)
    } else {
        (cache.core_light_hex, cache.core_dark_hex)
    };

    let bg_primary = bg;
    let bg_secondary = apply_warp_to_hex(generate_bg_secondary(cache, bg, text), cache);
    let bg_tertiary = apply_warp_to_hex(generate_bg_tertiary(cache, bg, text), cache);

    let text_primary = text;
    let text_secondary = apply_warp_to_hex(generate_text_secondary(cache, bg, text), cache);
    let text_tertiary = apply_warp_to_hex(generate_text_tertiary(cache, bg, text), cache);

    let (bp, bs, bl) = generate_borders(cache, bg, text);
    let border_primary = apply_warp_to_hex(bp, cache);
    let border_secondary = apply_warp_to_hex(bs, cache);
    let border_light = apply_warp_to_hex(bl, cache);

    UiColors {
        bg_primary,
        bg_secondary,
        bg_tertiary,
        text_primary,
        text_secondary,
        text_tertiary,
        border_primary,
        border_secondary,
        border_light,
        l_mid: cache.l_mid,
        c_mid: cache.c_mid,
        l_bright: cache.l_bright,
        c_bright: cache.c_bright,
        core_dark: cache.core_dark_hex,
        core_light: cache.core_light_hex,
    }
}

const TEXT_FLOOR: f64 = 4.5;
const FLOOR_MARGIN: f64 = 0.05;

fn over(top: u32, alpha: f64, ground: u32) -> u32 {
    let channel = |shift: u32| {
        let t = f64::from((top >> shift) & 255);
        let g = f64::from((ground >> shift) & 255);
        ((t * alpha + g * (1.0 - alpha)).round() as u32) & 255
    };
    (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

fn lift_to_read(tier: u32, text: u32, grounds: &[u32]) -> u32 {
    let reads = |color: u32| {
        grounds
            .iter()
            .all(|&ground| crate::surface::contrast(color, ground) >= TEXT_FLOOR + FLOOR_MARGIN)
    };
    for point in 0..=100 {
        let color = if point == 0 {
            tier
        } else {
            mix_in_oklab(tier, text, point as f32 / 100.0)
        };
        if reads(color) {
            return color;
        }
    }
    text
}

pub fn readable_ui_colors(cache: &ThemeTransformCache) -> UiColors {
    let ui = generate_ui_colors(cache);
    let grounds = [
        ui.bg_primary,
        ui.bg_secondary,
        mix_in_oklab(ui.bg_secondary, ui.text_primary, 0.06),
        over(ui.text_primary, 0.09, ui.bg_secondary),
    ];
    UiColors {
        text_secondary: lift_to_read(ui.text_secondary, ui.text_primary, &grounds),
        text_tertiary: lift_to_read(ui.text_tertiary, ui.text_primary, &grounds),
        ..ui
    }
}

fn generate_bg_secondary(cache: &ThemeTransformCache, bg: u32, text: u32) -> u32 {
    let effective_boost = if cache.bg_light_boost > 0.0 {
        cache.bg_light_boost
    } else if bg == 0x000000 {
        0.10
    } else {
        0.0
    };

    if cache.bg_hue_inherit > 0.0 || cache.bg_chroma_boost > 0.0 || effective_boost > 0.0 {
        let base = mix_in_oklab(bg, text, 1.0 - cache.bg_secondary_ratio);
        let lab = hex_to_oklab(base);
        let (l, c, h) = lab.to_lch();

        let effective_h = if c < 0.01 { cache.anchor_hue } else { h };
        let new_h = if cache.bg_chroma_boost > 0.0 {
            cache.anchor_hue
        } else {
            frame_drag(effective_h, cache.anchor_hue, cache.bg_hue_inherit)
        };
        let new_c = if effective_boost > 0.0 && cache.bg_chroma_boost == 0.0 {
            cache.anchor_chroma
        } else {
            c + cache.bg_chroma_boost
        };
        let new_l = if effective_boost > 0.0 {
            effective_boost * 2.0
        } else {
            l
        };

        oklch_to_hex(new_l, new_c, new_h)
    } else {
        mix_in_oklab(bg, text, 1.0 - cache.bg_secondary_ratio)
    }
}

fn generate_bg_tertiary(cache: &ThemeTransformCache, bg: u32, text: u32) -> u32 {
    let effective_boost = if cache.bg_light_boost > 0.0 {
        cache.bg_light_boost
    } else if bg == 0x000000 {
        0.10
    } else {
        0.0
    };

    let result =
        if cache.bg_hue_inherit > 0.0 || cache.bg_chroma_boost > 0.0 || effective_boost > 0.0 {
            let base = mix_in_oklab(bg, text, 1.0 - cache.bg_tertiary_ratio);
            let lab = hex_to_oklab(base);
            let (l, c, h) = lab.to_lch();

            let effective_h = if c < 0.01 { cache.anchor_hue } else { h };
            let new_h = if cache.bg_chroma_boost > 0.0 {
                cache.anchor_hue
            } else {
                frame_drag(effective_h, cache.anchor_hue, cache.bg_hue_inherit)
            };
            let new_c = if effective_boost > 0.0 && cache.bg_chroma_boost == 0.0 {
                cache.anchor_chroma
            } else {
                c + cache.bg_chroma_boost * 1.5
            };
            let new_l = if effective_boost > 0.0 {
                effective_boost * 2.4
            } else {
                l
            };

            oklch_to_hex(new_l, new_c, new_h)
        } else {
            mix_in_oklab(bg, text, 1.0 - cache.bg_tertiary_ratio)
        };

    if cache.tint_strength > 0.0 && effective_boost == 0.0 {
        let tint_l = if cache.mode == ThemeMode::Light {
            0.9
        } else {
            0.2
        };
        let tint = oklch_to_hex(tint_l, cache.tint_chroma, cache.tint_hue);
        mix_in_oklab(result, tint, cache.tint_strength)
    } else {
        result
    }
}

fn generate_text_secondary(cache: &ThemeTransformCache, bg: u32, text: u32) -> u32 {
    if cache.text_hue_inherit > 0.0 {
        let base = mix_in_oklab(text, bg, 1.0 - cache.text_secondary_ratio);
        let lab = hex_to_oklab(base);
        let (l, c, h) = lab.to_lch();

        let effective_h = if c < 0.01 { cache.anchor_hue } else { h };
        let new_h = frame_drag(effective_h, cache.anchor_hue, cache.text_hue_inherit);
        let new_c = c + cache.text_chroma_boost;

        oklch_to_hex(l, new_c, new_h)
    } else {
        mix_in_oklab(text, bg, 1.0 - cache.text_secondary_ratio)
    }
}

fn generate_text_tertiary(cache: &ThemeTransformCache, bg: u32, text: u32) -> u32 {
    if cache.text_hue_inherit > 0.0 {
        let base = mix_in_oklab(text, bg, 1.0 - cache.text_tertiary_ratio);
        let lab = hex_to_oklab(base);
        let (l, c, h) = lab.to_lch();

        let effective_h = if c < 0.01 { cache.anchor_hue } else { h };
        let new_h = frame_drag(effective_h, cache.anchor_hue, cache.text_hue_inherit);
        let new_c = c + cache.text_chroma_boost * 1.5;

        oklch_to_hex(l, new_c, new_h)
    } else {
        mix_in_oklab(text, bg, 1.0 - cache.text_tertiary_ratio)
    }
}

fn generate_borders(cache: &ThemeTransformCache, bg: u32, text: u32) -> (u32, u32, u32) {
    let effective_boost = if cache.bg_light_boost > 0.0 {
        cache.bg_light_boost
    } else if bg == 0x000000 {
        0.10
    } else {
        0.0
    };

    let border_base = mix_in_oklab(bg, text, 0.15);

    if cache.border_hue_inherit > 0.0 || effective_boost > 0.0 {
        let lab = hex_to_oklab(border_base);
        let (l, c, h) = lab.to_lch();

        let effective_h = if c < 0.01 { cache.anchor_hue } else { h };

        let base_chroma = if cache.anchor_chroma > 0.0 {
            cache.anchor_chroma
        } else {
            0.02
        };
        let border_chroma = base_chroma + cache.border_hue_inherit * 0.06;
        let border_h = frame_drag(effective_h, cache.anchor_hue, cache.border_hue_inherit);

        let bp = oklch_to_hex(l + effective_boost, border_chroma, border_h);

        let b2_base = mix_in_oklab(bg, text, 0.25);
        let b2_lab = hex_to_oklab(b2_base);
        let bs = oklch_to_hex(b2_lab.l + effective_boost, border_chroma * 1.2, border_h);

        let b3_base = mix_in_oklab(bg, text, 0.35);
        let b3_lab = hex_to_oklab(b3_base);
        let bl = oklch_to_hex(b3_lab.l + effective_boost, border_chroma * 1.4, border_h);

        (bp, bs, bl)
    } else {
        (
            border_base,
            mix_in_oklab(bg, text, 0.25),
            mix_in_oklab(bg, text, 0.35),
        )
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ansi16Colors {
    pub black: u32,
    pub red: u32,
    pub green: u32,
    pub yellow: u32,
    pub blue: u32,
    pub magenta: u32,
    pub cyan: u32,
    pub white: u32,
    pub bright_black: u32,
    pub bright_red: u32,
    pub bright_green: u32,
    pub bright_yellow: u32,
    pub bright_blue: u32,
    pub bright_magenta: u32,
    pub bright_cyan: u32,
    pub bright_white: u32,
}

pub fn generate_ansi_16(cache: &ThemeTransformCache) -> Ansi16Colors {
    if let Some(slots) = cache.literal_ansi_16 {
        return Ansi16Colors {
            black: slots[0],
            red: slots[1],
            green: slots[2],
            yellow: slots[3],
            blue: slots[4],
            magenta: slots[5],
            cyan: slots[6],
            white: slots[7],
            bright_black: slots[8],
            bright_red: slots[9],
            bright_green: slots[10],
            bright_yellow: slots[11],
            bright_blue: slots[12],
            bright_magenta: slots[13],
            bright_cyan: slots[14],
            bright_white: slots[15],
        };
    }

    let normal_step = cache.normal_step as u32;
    let bright_step = cache.bright_step as u32;

    let black = cache.core_dark_hex;

    let white = color_scale_truecolor(cache.core_light_hex, 4, 6, cache);

    let bright_black = color_scale_truecolor(
        cache.core_light_hex,
        normal_step.saturating_sub(1),
        6,
        cache,
    );

    let bright_white = if cache.ansi_dim {
        color_scale_truecolor(cache.core_light_hex, 4, 6, cache)
    } else {
        cache.core_light_hex
    };

    let base_colors = [
        oklab_to_hex(cache.ansi_red),
        oklab_to_hex(cache.ansi_green),
        oklab_to_hex(cache.ansi_yellow),
        oklab_to_hex(cache.ansi_blue),
        oklab_to_hex(cache.ansi_magenta),
        oklab_to_hex(cache.ansi_cyan),
    ];

    let red = color_scale_truecolor(base_colors[0], normal_step, 6, cache);
    let green = color_scale_truecolor(base_colors[1], normal_step, 6, cache);
    let yellow = color_scale_truecolor(base_colors[2], normal_step, 6, cache);
    let blue = color_scale_truecolor(base_colors[3], normal_step, 6, cache);
    let magenta = color_scale_truecolor(base_colors[4], normal_step, 6, cache);
    let cyan = color_scale_truecolor(base_colors[5], normal_step, 6, cache);

    let bright_red = color_scale_truecolor(base_colors[0], bright_step, 6, cache);
    let bright_green = color_scale_truecolor(base_colors[1], bright_step, 6, cache);
    let bright_yellow = color_scale_truecolor(base_colors[2], bright_step, 6, cache);
    let bright_blue = color_scale_truecolor(base_colors[3], bright_step, 6, cache);
    let bright_magenta = color_scale_truecolor(base_colors[4], bright_step, 6, cache);
    let bright_cyan = color_scale_truecolor(base_colors[5], bright_step, 6, cache);

    Ansi16Colors {
        black,
        red,
        green,
        yellow,
        blue,
        magenta,
        cyan,
        white,
        bright_black,
        bright_red,
        bright_green,
        bright_yellow,
        bright_blue,
        bright_magenta,
        bright_cyan,
        bright_white,
    }
}

#[inline]
pub fn transform_cell_color(r: u8, g: u8, b: u8, cache: &ThemeTransformCache) -> (u8, u8, u8) {
    let input_hex = ((r as u32) << 16) | ((g as u32) << 8) | (b as u32);
    let output_hex = transform_truecolor(input_hex, cache);

    (
        ((output_hex >> 16) & 0xFF) as u8,
        ((output_hex >> 8) & 0xFF) as u8,
        (output_hex & 0xFF) as u8,
    )
}

pub fn hex_array_to_strings(colors: &[u32]) -> Vec<String> {
    colors.iter().map(|&hex| format!("#{:06x}", hex)).collect()
}

