#![allow(dead_code)]

use std::f32::consts::PI;

static SRGB_LUT: std::sync::OnceLock<[f32; 256]> = std::sync::OnceLock::new();

fn get_srgb_lut() -> &'static [f32; 256] {
    SRGB_LUT.get_or_init(|| {
        let mut lut = [0.0f32; 256];
        for i in 0..256 {
            let c = i as f32 / 255.0;
            lut[i] = if c <= 0.04045 {
                c / 12.92
            } else {
                ((c + 0.055) / 1.055).powf(2.4)
            };
        }
        lut
    })
}

#[inline]
fn fast_cbrt(x: f32) -> f32 {
    if x == 0.0 {
        return 0.0;
    }
    let mut y = f32::from_bits((x.to_bits() / 3) + 0x2a510000);
    y = (2.0 * y + x / (y * y)) / 3.0;
    y = (2.0 * y + x / (y * y)) / 3.0;
    y
}

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Rgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Rgb {
    pub fn new(r: u8, g: u8, b: u8) -> Self {
        Self { r, g, b }
    }

    pub fn from_hex(hex: u32) -> Self {
        Self {
            r: ((hex >> 16) & 0xFF) as u8,
            g: ((hex >> 8) & 0xFF) as u8,
            b: (hex & 0xFF) as u8,
        }
    }

    pub fn to_hex(&self) -> u32 {
        ((self.r as u32) << 16) | ((self.g as u32) << 8) | (self.b as u32)
    }

    pub fn to_hex_string(&self) -> String {
        format!("#{:06x}", self.to_hex())
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct OklabColor {
    pub l: f32,
    pub a: f32,
    pub b: f32,
}

impl OklabColor {
    pub fn new(l: f32, a: f32, b: f32) -> Self {
        Self { l, a, b }
    }

    #[inline]
    pub fn hue(&self) -> f32 {
        self.b.atan2(self.a)
    }

    #[inline]
    pub fn chroma(&self) -> f32 {
        (self.a * self.a + self.b * self.b).sqrt()
    }

    pub fn from_lch(l: f32, c: f32, h: f32) -> Self {
        Self {
            l,
            a: c * h.cos(),
            b: c * h.sin(),
        }
    }

    pub fn to_lch(&self) -> (f32, f32, f32) {
        (self.l, self.chroma(), self.hue())
    }
}

#[inline]
fn to_linear(c: f32) -> f32 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

#[inline]
fn to_srgb(c: f32) -> f32 {
    if c <= 0.0031308 {
        12.92 * c
    } else {
        1.055 * c.powf(1.0 / 2.4) - 0.055
    }
}

#[inline]
pub fn rgb_to_oklab(rgb: Rgb) -> OklabColor {
    let lut = get_srgb_lut();
    let lr = lut[rgb.r as usize];
    let lg = lut[rgb.g as usize];
    let lb = lut[rgb.b as usize];

    let l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
    let m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
    let s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

    let l_ = fast_cbrt(l);
    let m_ = fast_cbrt(m);
    let s_ = fast_cbrt(s);

    OklabColor {
        l: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    }
}

pub fn oklab_to_rgb(lab: OklabColor) -> Rgb {
    let l_ = lab.l + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
    let m_ = lab.l - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
    let s_ = lab.l - 0.0894841775 * lab.a - 1.2914855480 * lab.b;

    let l = l_ * l_ * l_;
    let m = m_ * m_ * m_;
    let s = s_ * s_ * s_;

    let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    let b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    Rgb {
        r: (to_srgb(r) * 255.0).round().clamp(0.0, 255.0) as u8,
        g: (to_srgb(g) * 255.0).round().clamp(0.0, 255.0) as u8,
        b: (to_srgb(b) * 255.0).round().clamp(0.0, 255.0) as u8,
    }
}

#[inline]
pub fn hex_to_oklab(hex: u32) -> OklabColor {
    rgb_to_oklab(Rgb::from_hex(hex))
}

#[inline]
pub fn oklab_to_hex(lab: OklabColor) -> u32 {
    oklab_to_rgb(lab).to_hex()
}

#[inline]
pub fn oklch_to_hex(l: f32, c: f32, h: f32) -> u32 {
    oklab_to_hex(OklabColor::from_lch(l, c, h))
}

#[inline]
pub fn hex_to_oklch(hex: u32) -> (f32, f32, f32) {
    hex_to_oklab(hex).to_lch()
}

pub fn mix_in_oklab(hex1: u32, hex2: u32, ratio: f32) -> u32 {
    let lab1 = hex_to_oklab(hex1);
    let lab2 = hex_to_oklab(hex2);

    oklab_to_hex(mix_oklab(&lab1, &lab2, ratio))
}

#[inline]
pub fn mix_oklab(lab1: &OklabColor, lab2: &OklabColor, ratio: f32) -> OklabColor {
    OklabColor {
        l: lab1.l * (1.0 - ratio) + lab2.l * ratio,
        a: lab1.a * (1.0 - ratio) + lab2.a * ratio,
        b: lab1.b * (1.0 - ratio) + lab2.b * ratio,
    }
}

pub fn frame_drag(h1: f32, h2: f32, amount: f32) -> f32 {
    if amount <= 0.0 {
        return h1;
    }
    if amount >= 1.0 {
        return h2;
    }

    let mut diff = h2 - h1;
    if diff > PI {
        diff -= 2.0 * PI;
    }
    if diff < -PI {
        diff += 2.0 * PI;
    }

    let mut result = h1 + diff * amount;
    if result < -PI {
        result += 2.0 * PI;
    }
    if result > PI {
        result -= 2.0 * PI;
    }

    result
}

#[inline]
pub fn deg_to_rad(deg: f32) -> f32 {
    deg * PI / 180.0
}

#[inline]
pub fn rad_to_deg(rad: f32) -> f32 {
    rad * 180.0 / PI
}

