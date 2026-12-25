use tauri::tray::TrayIcon;
use tauri::{LogicalPosition, LogicalSize, Position, Size, WebviewWindow};

const POPUP_WIDTH: f64 = 440.0;
const MIN_HEIGHT: f64 = 120.0;
const MAX_HEIGHT: f64 = 600.0;
const PADDING: f64 = 12.0;

pub fn position_window_near_tray(
    window: &WebviewWindow,
    tray: &TrayIcon,
) -> Result<(), Box<dyn std::error::Error>> {
    let Some(tray_rect) = tray.rect()? else {
        window.set_size(Size::Logical(LogicalSize {
            width: POPUP_WIDTH,
            height: MAX_HEIGHT,
        }))?;
        window.center()?;
        return Ok(());
    };
    let scale = window.scale_factor()?;

    let tray_pos = tray_rect.position.to_logical::<f64>(scale);
    let tray_size = tray_rect.size.to_logical::<f64>(scale);
    let tray_center_x = tray_pos.x + (tray_size.width / 2.0);

    let monitors = window.available_monitors()?;
    let spans: Vec<(f64, f64, f64, f64)> = monitors
        .iter()
        .map(|m| {
            let pos = m.position().to_logical::<f64>(scale);
            let size = m.size().to_logical::<f64>(scale);
            (pos.x, pos.y, size.width, size.height)
        })
        .collect();
    if let Some(monitor) =
        pick_monitor((tray_pos.x, tray_pos.y), &spans).and_then(|index| monitors.get(index))
    {
        let monitor_pos = monitor.position().to_logical::<f64>(scale);
        let monitor_size = monitor.size().to_logical::<f64>(scale);
        let screen_mid_y = monitor_pos.y + (monitor_size.height / 2.0);
        let tray_at_bottom = tray_pos.y > screen_mid_y;

        if tray_at_bottom {
            let available_height = (tray_pos.y - monitor_pos.y - PADDING).max(MIN_HEIGHT);
            let desired_height = available_height.min(MAX_HEIGHT);

            window.set_size(Size::Logical(LogicalSize {
                width: POPUP_WIDTH,
                height: desired_height,
            }))?;

            let window_size = window.outer_size()?.to_logical::<f64>(scale);
            let x = tray_center_x - (window_size.width / 2.0);
            let y = tray_pos.y - window_size.height - PADDING;

            window.set_position(Position::Logical(LogicalPosition { x, y }))?;
        } else {
            let y = tray_pos.y + tray_size.height;
            let screen_bottom = monitor_pos.y + monitor_size.height;
            let max_height = (screen_bottom - y - PADDING).max(MIN_HEIGHT);
            let desired_height = max_height.min(MAX_HEIGHT);

            window.set_size(Size::Logical(LogicalSize {
                width: POPUP_WIDTH,
                height: desired_height,
            }))?;

            let window_size = window.outer_size()?.to_logical::<f64>(scale);
            let x = tray_center_x - (window_size.width / 2.0);

            window.set_position(Position::Logical(LogicalPosition { x, y }))?;
        }
    } else {
        let y = tray_pos.y + tray_size.height;
        let window_size = window.outer_size()?.to_logical::<f64>(scale);
        let x = tray_center_x - (window_size.width / 2.0);

        window.set_position(Position::Logical(LogicalPosition { x, y }))?;
    }

    Ok(())
}

pub(crate) fn pick_monitor(tray: (f64, f64), monitors: &[(f64, f64, f64, f64)]) -> Option<usize> {
    let contains_x = |m: &(f64, f64, f64, f64)| tray.0 >= m.0 && tray.0 < m.0 + m.2;
    let contains_y = |m: &(f64, f64, f64, f64)| tray.1 >= m.1 && tray.1 < m.1 + m.3;
    monitors
        .iter()
        .position(|m| contains_x(m) && contains_y(m))
        .or_else(|| monitors.iter().position(contains_x))
}

