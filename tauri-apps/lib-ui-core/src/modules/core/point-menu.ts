import { dismissDockPopup, floatingLayerIn } from "../prompt/dock-popup";
import { watchFloatingMenu } from "./floating-menu";

export interface PointMenuRow {
  readonly label: string;
  readonly icon?: string;
  readonly shortcut?: string;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  readonly data?: Readonly<Record<string, string>>;
  readonly run: () => void | Promise<void>;
}

export interface PointMenuOpener {
  readonly label: string;
  readonly icon?: string;
  readonly rows: readonly PointMenuRow[];
}

export type PointMenuEntry = PointMenuRow | PointMenuOpener | "separator";

export interface PointMenuOptions {
  readonly label: string;
  readonly className?: string;
  readonly onDismiss?: () => void;
  readonly keepFocus?: boolean;
}

export interface PointMenuHandle {
  readonly element: HTMLElement;
  add(entries: readonly PointMenuEntry[]): void;
  close(): void;
}

const MARGIN = 8;

export function pointMenuIconClass(name: string): string {
  return `icon-${name.replace(/([A-Z])/g, "-$1").toLowerCase()}`;
}

export function pointMenuRows(entries: readonly PointMenuEntry[], afterRows = false): PointMenuEntry[] {
  const kept: PointMenuEntry[] = [];
  for (const entry of entries) {
    if (entry === "separator" && (kept.length === 0 ? !afterRows : kept[kept.length - 1] === "separator")) continue;
    kept.push(entry);
  }
  while (kept[kept.length - 1] === "separator") kept.pop();
  return kept;
}

export function openPointMenu(
  at: { readonly x: number; readonly y: number },
  entries: readonly PointMenuEntry[],
  options: PointMenuOptions,
  documentRef: Document = document,
): PointMenuHandle {
  dismissDockPopup();
  const returnTo = documentRef.activeElement instanceof HTMLElement ? documentRef.activeElement : null;

  const menu = documentRef.createElement("div");
  menu.className = options.className ? `point-menu ui-menu ui-menu--plain ${options.className}` : "point-menu ui-menu ui-menu--plain";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", options.label);

  let closed = false;
  let stop: () => void = () => undefined;
  const close = (giveBack: boolean): void => {
    if (closed) return;
    closed = true;
    stop();
    menu.remove();
    if (giveBack && returnTo?.isConnected) returnTo.focus();
  };

  const view = documentRef.defaultView ?? window;
  const place = (): void => {
    const size = menu.getBoundingClientRect();
    const x = Math.max(MARGIN, Math.min(at.x, view.innerWidth - size.width - MARGIN));
    const y = Math.max(MARGIN, Math.min(at.y, view.innerHeight - size.height - MARGIN));
    menu.style.setProperty("--point-menu-x", `${x}px`);
    menu.style.setProperty("--point-menu-y", `${y}px`);
  };

  const button = (label: string, icon: string | undefined): HTMLButtonElement => {
    const row = documentRef.createElement("button");
    row.type = "button";
    row.className = "point-menu__row ui-menu__row";
    row.setAttribute("role", "menuitem");
    row.tabIndex = -1;
    const mark = documentRef.createElement("span");
    mark.className = icon ? `point-menu__icon ui-menu__icon ${pointMenuIconClass(icon)}` : "point-menu__icon ui-menu__icon";
    mark.setAttribute("aria-hidden", "true");
    if (icon) menu.classList.remove("ui-menu--plain");
    const words = documentRef.createElement("span");
    words.className = "point-menu__words ui-menu__words";
    words.textContent = label;
    row.append(mark, words);
    return row;
  };

  const rowOf = (entry: PointMenuRow): HTMLButtonElement => {
    const row = button(entry.label, entry.icon);
    if (entry.danger) {
      row.dataset.tone = "danger";
      row.classList.add("ui-menu__row--danger");
    }
    if (entry.disabled) row.disabled = true;
    for (const [name, value] of Object.entries(entry.data ?? {})) row.dataset[name] = value;
    if (entry.shortcut) {
      const key = documentRef.createElement("span");
      key.className = "point-menu__key ui-menu__key";
      key.setAttribute("aria-hidden", "true");
      key.textContent = entry.shortcut;
      row.append(key);
    }
    row.addEventListener("click", () => {
      close(true);
      void entry.run();
    });
    return row;
  };

  const openerOf = (entry: PointMenuOpener): HTMLButtonElement => {
    const row = button(entry.label, entry.icon);
    row.setAttribute("aria-expanded", "false");
    row.addEventListener("click", () => {
      if (row.getAttribute("aria-expanded") === "true") return;
      row.setAttribute("aria-expanded", "true");
      const held = entry.rows.map((child) => {
        const drawn = rowOf(child);
        drawn.dataset.depth = "1";
        return drawn;
      });
      row.after(...held);
      place();
      if (menu.contains(documentRef.activeElement)) held.find((child) => !child.disabled)?.focus();
    });
    return row;
  };

  const draw = (drawn: readonly PointMenuEntry[]): void => {
    for (const entry of drawn) {
      if (entry === "separator") {
        const rule = documentRef.createElement("div");
        rule.className = "point-menu__rule ui-menu__rule";
        rule.setAttribute("role", "separator");
        menu.append(rule);
        continue;
      }
      menu.append("rows" in entry ? openerOf(entry) : rowOf(entry));
    }
  };
  draw(pointMenuRows(entries));

  const liveRows = (): HTMLButtonElement[] =>
    Array.from(menu.querySelectorAll<HTMLButtonElement>(".point-menu__row")).filter((row) => !row.disabled);

  menu.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const live = liveRows();
    if (live.length === 0) return;
    const at = live.indexOf(documentRef.activeElement as HTMLButtonElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = at < 0 ? 0 : (at + 1) % live.length;
    else if (event.key === "ArrowUp") next = at <= 0 ? live.length - 1 : at - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = live.length - 1;
    else if (event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      options.onDismiss?.();
      return;
    }
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    live[next]?.focus();
  });

  floatingLayerIn(documentRef).append(menu);
  place();
  stop = watchFloatingMenu(menu, (reason) => {
    close(reason === "escape");
    options.onDismiss?.();
  });
  if (!options.keepFocus) liveRows()[0]?.focus();

  return {
    element: menu,
    add(more: readonly PointMenuEntry[]): void {
      if (closed) return;
      draw(pointMenuRows(more, menu.querySelector(".point-menu__row") !== null));
      place();
    },
    close: () => close(false),
  };
}
