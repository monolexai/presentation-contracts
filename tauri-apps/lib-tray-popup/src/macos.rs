#![cfg(target_os = "macos")]

use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel};
use objc2::{sel, ClassType};
use objc2_app_kit::{
    NSColor, NSPanel, NSWindow, NSWindowButton, NSWindowCollectionBehavior, NSWindowStyleMask,
};
use std::ffi::CStr;
use std::sync::Once;
use tauri::WebviewWindow;

extern "C" {
    fn object_setClass(obj: *mut AnyObject, cls: *const AnyClass) -> *const AnyClass;
}

extern "C-unwind" fn yes_method(_: &AnyObject, _: Sel) -> Bool {
    Bool::YES
}

const PANEL_CLASS_NAME: &CStr = c"MonolexTrayPopupPanel";

pub fn promote_to_panel(window: &WebviewWindow) {
    static PROMOTED: Once = Once::new();

    PROMOTED.call_once(|| {
        let panel_class: &'static AnyClass = unsafe {
            match ClassBuilder::new(PANEL_CLASS_NAME, NSPanel::class()) {
                Some(mut cls) => {
                    cls.add_method(
                        sel!(canBecomeKeyWindow),
                        yes_method as extern "C-unwind" fn(_, _) -> _,
                    );
                    cls.add_method(
                        sel!(canBecomeMainWindow),
                        yes_method as extern "C-unwind" fn(_, _) -> _,
                    );
                    cls.register()
                }
                None => AnyClass::get(PANEL_CLASS_NAME).unwrap(),
            }
        };

        if let Ok(ns_win) = window.ns_window() {
            unsafe {
                let ns_win = ns_win as *mut AnyObject;
                object_setClass(ns_win, panel_class);
                let win: &NSWindow = &*(ns_win as *const NSWindow);
                win.setStyleMask(win.styleMask() | NSWindowStyleMask::NonactivatingPanel);
                win.setHidesOnDeactivate(false);
            }
        }
    });
}

pub fn prepare_window_space_behavior(window: &WebviewWindow) {
    if let Ok(ns_win) = window.ns_window() {
        unsafe {
            let win: &NSWindow = &*(ns_win as *const NSWindow);
            win.setCollectionBehavior(
                NSWindowCollectionBehavior::CanJoinAllSpaces
                    | NSWindowCollectionBehavior::FullScreenAuxiliary
                    | NSWindowCollectionBehavior::IgnoresCycle,
            );
            win.setHidesOnDeactivate(false);
        }
    }
}

pub fn disable_window_shadow(window: &WebviewWindow) {
    if let Ok(ns_win) = window.ns_window() {
        unsafe {
            let win: &NSWindow = &*(ns_win as *const NSWindow);
            win.setHasShadow(false);
        }
    }
}

pub fn clear_window_bg(window: &WebviewWindow) {
    if let Ok(ns_win) = window.ns_window() {
        unsafe {
            let win: &NSWindow = &*(ns_win as *const NSWindow);
            win.setBackgroundColor(Some(&NSColor::clearColor()));
            win.setOpaque(false);
        }
    }
}

pub fn hide_standard_window_buttons(window: &WebviewWindow) {
    if let Ok(ns_win) = window.ns_window() {
        unsafe {
            let win: &NSWindow = &*(ns_win as *const NSWindow);
            for kind in [
                NSWindowButton::CloseButton,
                NSWindowButton::MiniaturizeButton,
                NSWindowButton::ZoomButton,
            ] {
                if let Some(btn) = win.standardWindowButton(kind) {
                    btn.setHidden(true);
                }
            }
        }
    }
}
