use std::cmp::min;
use std::mem;

use crate::grid::row::Row;
use crate::grid::{Dimensions, Grid, GridCell};
use crate::index::{Column, Line, Point};
use crate::term::cell::Flags;

impl<T: GridCell + Default + PartialEq> Grid<T> {
    pub(super) fn resize_like_the_console(&mut self, lines: usize, columns: usize) {
        let mut history = self.raw.take_all();
        history.reverse();
        let top = history.len() - self.lines;
        let kept = min(self.kept, top);
        let mut screen = history.split_off(top - kept);
        screen.iter_mut().for_each(Row::fill);
        let mut cursor =
            (self.cursor.point.line.0 as usize + kept, self.cursor.point.column.0);
        let mut shown = (min(history.len(), top.saturating_sub(self.display_offset)), 0);

        let text = screen.iter().rposition(|row| text_len(row) > 0).map_or(0, |row| row + 1);
        screen.truncate(text.max(cursor.0 + 1));
        if columns != self.columns {
            (screen, cursor) = reflow(screen, columns, cursor, false);
            (history, shown) = reflow(history, columns, shown, self.short_rows);
        }
        screen.truncate(cursor.0 + lines);
        let over = screen.len().saturating_sub(lines);
        let top = history.len() + over;
        let dropped = top.saturating_sub(self.max_scroll_limit);
        history.append(&mut screen);
        history.resize_with(top + lines, || Row::new(columns));
        history.drain(..dropped);
        history.reverse();
        self.raw.replace_all(history, lines);

        self.lines = lines;
        self.columns = columns;
        self.cursor.point = Point::new(Line((cursor.0 - over) as i32), Column(cursor.1));
        self.cursor.input_needs_wrap = false;
        self.saved_cursor.point.line = min(self.saved_cursor.point.line, Line(lines as i32 - 1));
        self.saved_cursor.point.column = min(self.saved_cursor.point.column, Column(columns - 1));
        self.scrolled_into_history_total =
            self.scrolled_into_history_total.saturating_add(over.saturating_sub(kept) as u64);
        self.history_evicted_total = self.history_evicted_total.saturating_add(dropped as u64);
        self.kept = over;
        if self.display_offset != 0 {
            self.display_offset = min(top - shown.0, self.history_size());
        }
    }
}

fn text_len<T: GridCell>(row: &Row<T>) -> usize {
    row[..].iter().rposition(|cell| !cell.is_blank()).map_or(0, |last| last + 1)
}

fn put_down<T: GridCell + Default + PartialEq>(
    out: &mut Vec<Row<T>>,
    cells: Vec<T>,
    columns: usize,
    short: bool,
) {
    let mut row = Row::from_vec(cells, columns);
    if short {
        row.shorten();
    }
    out.push(row);
}

fn reflow<T: GridCell + Default + PartialEq>(
    rows: Vec<Row<T>>,
    columns: usize,
    mark: (usize, usize),
    short: bool,
) -> (Vec<Row<T>>, (usize, usize)) {
    let mut out = Vec::with_capacity(rows.len());
    let mut line: Vec<T> = Vec::with_capacity(columns);
    let mut moved = None;
    for (index, mut row) in rows.into_iter().enumerate() {
        row.fill();
        let mut limit = text_len(&row);
        let mut cells = row.front_split_off(row.len());
        let wraps = cells.last().is_some_and(|cell| cell.flags().contains(Flags::WRAPLINE));
        if let Some(last) = cells.last_mut().filter(|_| wraps) {
            last.flags_mut().remove(Flags::WRAPLINE);
            limit -= usize::from(last.flags().contains(Flags::LEADING_WIDE_CHAR_SPACER));
        }
        if index == mark.0 {
            limit = limit.max(min(mark.1 + 1, cells.len()));
        }
        if !wraps && line.is_empty() && limit <= columns {
            if index == mark.0 {
                moved = Some((out.len(), min(mark.1, columns - 1)));
            }
            let mut edge = T::default();
            if let Some(last) = cells.last().filter(|last| last.is_blank()) {
                edge.reset(last);
            }
            fill(&mut cells, edge, columns);
            put_down(&mut out, cells, columns, short);
            continue;
        }
        let blank = cells.split_off(limit);
        let mut cells = cells.into_iter().peekable();
        let mut from = 0;
        loop {
            if line.len() >= columns {
                if let Some(last) = line.last_mut() {
                    last.flags_mut().insert(Flags::WRAPLINE);
                }
                put_down(&mut out, mem::replace(&mut line, Vec::with_capacity(columns)), columns, short);
            }
            if index == mark.0 && mark.1 >= from {
                moved = Some((out.len(), min(line.len() + mark.1 - from, columns - 1)));
            }
            while line.len() < columns {
                let room = line.len() + 1 < columns;
                let Some(cell) = cells.next_if(|cell| room || !cell.flags().contains(Flags::WIDE_CHAR))
                else {
                    break;
                };
                line.push(cell);
                from += 1;
            }
            if cells.peek().is_none() {
                break;
            }
            if line.len() < columns {
                let mut spacer = T::default();
                spacer.flags_mut().insert(Flags::LEADING_WIDE_CHAR_SPACER);
                line.push(spacer);
            }
        }
        if !wraps {
            let mut edge = T::default();
            if let Some(last) = blank.last() {
                edge.reset(last);
            }
            line.extend(blank);
            fill(&mut line, edge, columns);
            put_down(&mut out, mem::replace(&mut line, Vec::with_capacity(columns)), columns, short);
        }
    }
    if !line.is_empty() {
        fill(&mut line, T::default(), columns);
        put_down(&mut out, line, columns, short);
    }
    let moved = moved.unwrap_or((out.len(), 0));
    (out, moved)
}

fn fill<T: GridCell + Default>(line: &mut Vec<T>, edge: T, columns: usize) {
    line.resize_with(columns, || {
        let mut cell = T::default();
        cell.reset(&edge);
        cell
    });
}
