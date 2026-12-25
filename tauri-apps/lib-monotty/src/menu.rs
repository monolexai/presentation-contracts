use crate::geometry::Rect;
use crate::text::{pad_to_width, str_width, truncate_to_width};
use lib_terminal_io::{
    cursor,
    event::{Event, KeyCode, KeyEventKind, MouseButton, MouseEventKind},
    queue,
    style::{
        Attribute, Color, Print, ResetColor, SetAttribute, SetBackgroundColor, SetForegroundColor,
    },
    terminal,
};
use std::io::{self, Write};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AnchoredMenuStyle {
    pub border: Color,
    pub background: Color,
    pub edge_background: Color,
    pub text: Color,
    pub selected_text: Color,
    pub selected_background: Color,
}

impl Default for AnchoredMenuStyle {
    fn default() -> Self {
        Self {
            border: Color::DarkGrey,
            background: Color::Black,
            edge_background: Color::Black,
            text: Color::Grey,
            selected_text: Color::White,
            selected_background: Color::DarkGrey,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MenuAnchor {
    Point { x: u16, y: u16 },
    Field(Rect),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct MenuGeometry {
    rect: Rect,
    list_rows: usize,
}

pub async fn show_anchored_menu<W: Write, T: Clone>(
    out: &mut W,
    items: &[(String, T)],
    anchor_x: u16,
    anchor_y: u16,
    term_cols: u16,
    term_rows: u16,
    style: AnchoredMenuStyle,
) -> io::Result<Option<T>> {
    show_menu(
        out,
        items,
        MenuAnchor::Point {
            x: anchor_x,
            y: anchor_y,
        },
        0,
        term_cols,
        term_rows,
        style,
    )
    .await
}

pub async fn show_menu<W: Write, T: Clone>(
    out: &mut W,
    items: &[(String, T)],
    anchor: MenuAnchor,
    initial: usize,
    term_cols: u16,
    term_rows: u16,
    style: AnchoredMenuStyle,
) -> io::Result<Option<T>> {
    if items.is_empty() {
        return Ok(None);
    }

    let geometry = menu_geometry(items, anchor, term_cols, term_rows);
    let mut selected = initial.min(items.len() - 1);
    queue!(out, cursor::Hide, terminal::DisableLineWrap)?;

    loop {
        render_anchored_menu(out, items, selected, geometry, style)?;
        out.flush()?;

        match crate::read_event()? {
            Event::Key(k) => {
                if k.kind != KeyEventKind::Press {
                    continue;
                }
                match k.code {
                    KeyCode::Esc | KeyCode::Char('q') => return Ok(None),
                    KeyCode::Enter | KeyCode::Char(' ') | KeyCode::Char('l') => {
                        return Ok(Some(items[selected].1.clone()));
                    }
                    KeyCode::Up | KeyCode::Char('k') => {
                        selected = if selected == 0 {
                            items.len() - 1
                        } else {
                            selected - 1
                        };
                    }
                    KeyCode::Down | KeyCode::Char('j') => {
                        selected = (selected + 1) % items.len();
                    }
                    KeyCode::Home => selected = 0,
                    KeyCode::End => selected = items.len() - 1,
                    KeyCode::Char(c) if c.is_ascii_digit() && c != '0' => {
                        let n = (c as u8 - b'1') as usize;
                        if n < items.len() {
                            return Ok(Some(items[n].1.clone()));
                        }
                    }
                    _ => {}
                }
            }
            Event::Mouse(m) => {
                let list_y = geometry.rect.y + 1;
                let visible_rows = geometry.list_rows.min(items.len()) as u16;
                let in_list = m.column >= geometry.rect.x
                    && m.column < geometry.rect.right()
                    && m.row >= list_y
                    && m.row < list_y + visible_rows;
                let in_popup = geometry.rect.contains(m.column, m.row);

                match m.kind {
                    MouseEventKind::Down(MouseButton::Left)
                    | MouseEventKind::Down(MouseButton::Right) => {
                        if in_list {
                            return Ok(Some(items[(m.row - list_y) as usize].1.clone()));
                        } else if !in_popup {
                            return Ok(None);
                        }
                    }
                    MouseEventKind::Moved | MouseEventKind::Drag(_) => {
                        if in_list {
                            selected = (m.row - list_y) as usize;
                        }
                    }
                    MouseEventKind::ScrollUp => {
                        selected = if selected == 0 {
                            items.len() - 1
                        } else {
                            selected - 1
                        };
                    }
                    MouseEventKind::ScrollDown => selected = (selected + 1) % items.len(),
                    _ => {}
                }
            }
            _ => {}
        }
    }
}

fn menu_geometry<T>(
    items: &[(String, T)],
    anchor: MenuAnchor,
    term_cols: u16,
    term_rows: u16,
) -> MenuGeometry {
    let label_width = items
        .iter()
        .map(|(label, _)| str_width(label))
        .max()
        .unwrap_or(8);
    let width = ((label_width as u16) + 4)
        .min(term_cols.saturating_sub(2))
        .max(8);
    let height = ((items.len() as u16) + 2)
        .min(term_rows.saturating_sub(1))
        .max(3);

    let (x, y) = match anchor {
        MenuAnchor::Point { x: ax, y: ay } => {
            let x = if ax + width <= term_cols {
                ax
            } else {
                term_cols.saturating_sub(width)
            };
            let y = if ay + height <= term_rows {
                ay
            } else {
                ay.saturating_sub(height)
                    .min(term_rows.saturating_sub(height))
            };
            (x, y)
        }
        MenuAnchor::Field(field) => {
            let right = field.right();
            let x = if right + width <= term_cols {
                right
            } else if field.x + width <= term_cols {
                field.x
            } else {
                term_cols.saturating_sub(width)
            };
            let y = if field.y + height <= term_rows {
                field.y
            } else if field.bottom() + height <= term_rows {
                field.bottom()
            } else {
                term_rows.saturating_sub(height)
            };
            (x, y)
        }
    };

    MenuGeometry {
        rect: Rect {
            x,
            y,
            width,
            height,
        },
        list_rows: height.saturating_sub(2) as usize,
    }
}

fn render_anchored_menu<W: Write, T>(
    out: &mut W,
    items: &[(String, T)],
    selected: usize,
    geometry: MenuGeometry,
    style: AnchoredMenuStyle,
) -> io::Result<()> {
    let Rect {
        x,
        y,
        width,
        height,
    } = geometry.rect;
    let inner = width.saturating_sub(2) as usize;

    queue!(
        out,
        cursor::MoveTo(x, y),
        SetForegroundColor(style.border),
        SetBackgroundColor(style.background),
        Print("╭"),
        Print("─".repeat(inner)),
        Print("╮"),
        ResetColor
    )?;

    for row in 0..geometry.list_rows {
        queue!(
            out,
            cursor::MoveTo(x, y + 1 + row as u16),
            SetForegroundColor(style.border),
            Print("│"),
            ResetColor,
            SetBackgroundColor(style.background)
        )?;
        if let Some((label, _)) = items.get(row) {
            let text = truncate_to_width(label, inner.saturating_sub(1));
            let padded = pad_to_width(&format!(" {text}"), inner);
            if row == selected {
                queue!(
                    out,
                    SetBackgroundColor(style.selected_background),
                    SetForegroundColor(style.selected_text),
                    SetAttribute(Attribute::Bold)
                )?;
            } else {
                queue!(out, SetForegroundColor(style.text))?;
            }
            queue!(out, Print(padded), SetAttribute(Attribute::Reset))?;
        } else {
            queue!(out, Print(" ".repeat(inner)))?;
        }
        queue!(
            out,
            SetForegroundColor(style.border),
            SetBackgroundColor(style.edge_background),
            Print("│"),
            ResetColor
        )?;
    }

    queue!(
        out,
        cursor::MoveTo(x, y + height - 1),
        SetForegroundColor(style.border),
        SetBackgroundColor(style.background),
        Print("╰"),
        Print("─".repeat(inner)),
        Print("╯"),
        ResetColor
    )?;
    Ok(())
}

