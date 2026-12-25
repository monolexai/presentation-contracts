#![cfg(target_os = "macos")]

use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, NSObject, NSObjectProtocol, Sel};
use objc2::{msg_send, sel, ClassType, MainThreadMarker};
use objc2_app_kit::{
    NSApplication, NSEventMask, NSEventModifierFlags, NSEventType, NSStatusBarButton,
};
use std::ffi::CStr;
use std::sync::{Arc, Mutex, OnceLock};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StatusClick {
    Left,
    Right,
}

pub fn classify(kind: NSEventType, modifiers: NSEventModifierFlags) -> StatusClick {
    if kind == NSEventType::RightMouseUp
        || kind == NSEventType::RightMouseDown
        || modifiers.contains(NSEventModifierFlags::Control)
    {
        StatusClick::Right
    } else {
        StatusClick::Left
    }
}

type Handler = Arc<dyn Fn(StatusClick) + Send + Sync + 'static>;

static HANDLER: Mutex<Option<Handler>> = Mutex::new(None);

struct MainThreadTarget(Retained<AnyObject>);
unsafe impl Send for MainThreadTarget {}
unsafe impl Sync for MainThreadTarget {}
static TARGET: OnceLock<MainThreadTarget> = OnceLock::new();

const TARGET_CLASS_NAME: &CStr = c"MonolexTrayClickTarget";

extern "C-unwind" fn tray_clicked(_this: &AnyObject, _sel: Sel, _sender: *mut AnyObject) {
    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    let click = match NSApplication::sharedApplication(mtm).currentEvent() {
        Some(event) => classify(event.r#type(), event.modifierFlags()),
        None => StatusClick::Left,
    };
    let handler = HANDLER.lock().ok().and_then(|guard| guard.clone());
    if let Some(handler) = handler {
        handler(click);
    }
}

fn target_class() -> &'static AnyClass {
    static CLASS: OnceLock<&'static AnyClass> = OnceLock::new();
    CLASS.get_or_init(|| unsafe {
        let mut builder = objc2::runtime::ClassBuilder::new(TARGET_CLASS_NAME, NSObject::class())
            .expect("MonolexTrayClickTarget is registered once per process");
        builder.add_method(
            sel!(trayClicked:),
            tray_clicked as extern "C-unwind" fn(_, _, _),
        );
        builder.register()
    })
}

pub fn status_bar_button(tooltip: &str) -> Option<Retained<NSStatusBarButton>> {
    let mtm = MainThreadMarker::new()?;
    let app = NSApplication::sharedApplication(mtm);
    for window in app.windows().iter() {
        let Some(view) = window.contentView() else {
            continue;
        };
        if !view.isKindOfClass(NSStatusBarButton::class()) {
            continue;
        }
        let matches = view
            .toolTip()
            .map(|text| text.to_string() == tooltip)
            .unwrap_or(false);
        if matches {
            return Some(unsafe { Retained::cast_unchecked::<NSStatusBarButton>(view) });
        }
    }
    None
}

pub fn route_status_button_clicks(tooltip: &str, handler: Handler) -> Result<(), String> {
    let button = status_bar_button(tooltip)
        .ok_or_else(|| format!("no status bar button with tooltip {tooltip:?} is on screen"))?;
    *HANDLER
        .lock()
        .map_err(|_| "status click handler lock poisoned".to_string())? = Some(handler);
    let target = TARGET.get_or_init(|| {
        MainThreadTarget(unsafe { msg_send![target_class(), new] })
    });
    unsafe {
        button.setTarget(Some(&target.0));
        button.setAction(Some(sel!(trayClicked:)));
    }
    button.sendActionOn(NSEventMask::LeftMouseUp | NSEventMask::RightMouseUp);
    Ok(())
}

