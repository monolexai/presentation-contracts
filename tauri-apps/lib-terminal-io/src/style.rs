use crate::Command;
use std::{fmt::{self, Display, Formatter}, sync::OnceLock};
pub use crate::output::Print;

#[derive(Debug, Clone, Copy, Eq, PartialEq, Hash)]
pub enum Color {
    Reset, Black, DarkGrey, Red, DarkRed, Green, DarkGreen, Yellow, DarkYellow,
    Blue, DarkBlue, Magenta, DarkMagenta, Cyan, DarkCyan, White, Grey,
    Rgb { r: u8, g: u8, b: u8 }, AnsiValue(u8),
}

impl Color {
    pub(crate) fn index(self) -> u8 {
        use Color::*;
        match self {
            Black => 0, DarkRed => 1, DarkGreen => 2, DarkYellow => 3,
            DarkBlue => 4, DarkMagenta => 5, DarkCyan => 6, Grey => 7,
            DarkGrey => 8, Red => 9, Green => 10, Yellow => 11,
            Blue => 12, Magenta => 13, Cyan => 14, White => 15,
            AnsiValue(n) => n,
            Rgb { r, g, b } => u8::from(r >= 128) | (u8::from(g >= 128) << 1)
                | (u8::from(b >= 128) << 2) | (u8::from(r.max(g).max(b) > 192) << 3),
            Reset => 7,
        }
    }
}

pub struct Colored;
impl Colored {
    pub fn ansi_color_disabled_memoized() -> bool {
        static DISABLED: OnceLock<bool> = OnceLock::new();
        *DISABLED.get_or_init(|| std::env::var_os("NO_COLOR").is_some_and(|s| !s.is_empty()))
    }
}

macro_rules! color_command {
    ($name:ident, $channel:literal) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq)]
        pub struct $name(pub Color);
        impl Display for $name {
            fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
                if Colored::ansi_color_disabled_memoized() { return Ok(()); }
                match self.0 {
                    Color::Reset => write!(f, "\x1b[{}m", $channel + 1),
                    Color::Rgb { r, g, b } => write!(f, "\x1b[{};2;{r};{g};{b}m", $channel),
                    color => write!(f, "\x1b[{};5;{}m", $channel, color.index()),
                }
            }
        }
        impl Command for $name {
            #[cfg(windows)]
            fn execute_winapi(&self) -> std::io::Result<()> { crate::windows::color($channel, self.0) }
        }
    };
}

color_command!(SetForegroundColor, 38);
color_command!(SetBackgroundColor, 48);
color_command!(SetUnderlineColor, 58);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Attribute {
    Reset, Bold, Dim, Italic, Underlined, DoubleUnderlined, Undercurled, Underdotted,
    Underdashed, SlowBlink, RapidBlink, Reverse, Hidden, CrossedOut, Fraktur, NoBold,
    NormalIntensity, NoItalic, NoUnderline, NoBlink, NoReverse, NoHidden, NotCrossedOut,
    Framed, Encircled, OverLined, NotFramedOrEncircled, NotOverLined,
}

const CODES: [&str; 28] = ["0","1","2","3","4","4:2","4:3","4:4","4:5","5","6","7","8","9",
    "20","21","22","23","24","25","27","28","29","51","52","53","54","55"];

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub struct Attributes(u32);

impl Attributes {
    pub fn set(&mut self, a: Attribute) { self.0 |= 1 << (a as u8); }
    pub fn unset(&mut self, a: Attribute) { self.0 &= !(1 << (a as u8)); }
    pub fn has(self, a: Attribute) -> bool { self.0 & (1 << (a as u8)) != 0 }
    pub fn is_empty(self) -> bool { self.0 == 0 }
}

impl From<Attribute> for Attributes {
    fn from(a: Attribute) -> Self { Self(1 << (a as u8)) }
}

#[derive(Debug, Clone, Copy)]
pub struct SetAttribute(pub Attribute);
impl Display for SetAttribute {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result { write!(f, "\x1b[{}m", CODES[self.0 as usize]) }
}
impl Command for SetAttribute {
    #[cfg(windows)]
    fn execute_winapi(&self) -> std::io::Result<()> { crate::windows::attribute(self.0) }
}

pub struct ResetColor;
impl Display for ResetColor {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result { f.write_str("\x1b[0m") }
}
impl Command for ResetColor {
    #[cfg(windows)]
    fn execute_winapi(&self) -> std::io::Result<()> { crate::windows::attribute(Attribute::Reset) }
}

#[derive(Debug, Clone, Copy, Default, Eq, PartialEq, Hash)]
pub struct ContentStyle {
    pub foreground_color: Option<Color>,
    pub background_color: Option<Color>,
    pub underline_color: Option<Color>,
    pub attributes: Attributes,
}
pub struct StyledContent<T>(ContentStyle, T);
pub struct PrintStyledContent<T>(pub StyledContent<T>);
impl ContentStyle {
    pub fn apply<T>(self, value: T) -> StyledContent<T> { StyledContent(self, value) }
}
impl<T: Display> Display for PrintStyledContent<T> {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        let StyledContent(style, text) = &self.0;
        if let Some(c) = style.background_color { SetBackgroundColor(c).fmt(f)?; }
        if let Some(c) = style.foreground_color { SetForegroundColor(c).fmt(f)?; }
        if let Some(c) = style.underline_color { SetUnderlineColor(c).fmt(f)?; }
        for (i, code) in CODES.iter().enumerate() {
            if style.attributes.0 & (1 << i) != 0 { write!(f, "\x1b[{code}m")?; }
        }
        text.fmt(f)?;
        if !style.attributes.is_empty() { return ResetColor.fmt(f); }
        if style.background_color.is_some() { SetBackgroundColor(Color::Reset).fmt(f)?; }
        if style.foreground_color.is_some() { SetForegroundColor(Color::Reset).fmt(f)?; }
        if style.underline_color.is_some() { SetUnderlineColor(Color::Reset).fmt(f)?; }
        Ok(())
    }
}
impl<T: Display> Command for PrintStyledContent<T> {
    #[cfg(windows)]
    fn execute_winapi(&self) -> std::io::Result<()> {
        use std::io::Write;
        let StyledContent(style, text) = &self.0;
        if let Some(c) = style.foreground_color { crate::windows::color(38, c)?; }
        if let Some(c) = style.background_color { crate::windows::color(48, c)?; }
        let mut out = std::io::stdout().lock();
        let result = write!(out, "{text}").and_then(|_| out.flush());
        crate::windows::attribute(Attribute::Reset)?;
        result
    }
}
