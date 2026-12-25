export type ActTone = "primary" | "danger" | "danger-outline" | "secondary";

export function actClass(tone: ActTone, small = false): string {
    const variant = tone === "primary" ? " ui-button--primary"
        : tone === "danger" || tone === "danger-outline" ? " ui-button--danger"
        : "";
    return `dialog__btn dialog__btn--${tone}${small ? " dialog__btn--sm" : ""} ui-button${variant}${small ? " ui-button--small" : ""}`;
}
