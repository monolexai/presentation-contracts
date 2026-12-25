import type { HostClient } from "./client";
import { isRecord } from "./protocol";

export function onBeforeReload(client: HostClient, save: () => void | Promise<void>): () => void {
  if (!client.granted("lifecycle.beforeReload")) return () => undefined;
  return client.on("lifecycle.beforeReload", (payload) => {
    const deadline = isRecord(payload) && typeof payload.deadlineMs === "number" ? payload.deadlineMs : 2000;
    const saved = Promise.resolve().then(save).catch(() => undefined);
    const late = new Promise<void>((resolve) => { setTimeout(resolve, Math.max(0, deadline - 100)); });
    void Promise.race([saved, late]).then(() => client.request("lifecycle.beforeReload", { ready: true })).catch(() => undefined);
  });
}

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"])";

function stops(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => {
    if (element.tabIndex < 0 || element.matches(":disabled")) return false;
    const view = element.ownerDocument.defaultView;
    const visibility = view?.getComputedStyle(element).visibility;
    if (visibility === "hidden" || visibility === "collapse") return false;
    for (let node: HTMLElement | null = element; node !== null; node = node.parentElement) {
      if (node.hidden || node.hasAttribute("inert")) return false;
      const style = view?.getComputedStyle(node);
      if (style?.display === "none" || style?.getPropertyValue("content-visibility") === "hidden") return false;
    }
    return true;
  });
}

export function onFocus(client: HostClient, take?: () => void): () => void {
  return client.on("lifecycle.focus", (payload) => {
    if (take !== undefined) { take(); return; }
    const all = stops(document);
    (isRecord(payload) && payload.edge === "last" ? all[all.length - 1] : all[0])?.focus();
  });
}

export function forwardDialogEscape(client: HostClient, isDialog: () => boolean, root: Document = document): () => void {
  if (!client.granted("ui.dialogKey")) return () => undefined;
  const onKey = (event: KeyboardEvent): void => {
    if (!isDialog() || event.key !== "Escape" || event.defaultPrevented || event.isComposing
      || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    event.preventDefault(); event.stopPropagation();
    void client.request("ui.dialogKey", { key: "Escape" }).catch(() => undefined);
  };
  root.addEventListener("keydown", onKey);
  return () => root.removeEventListener("keydown", onKey);
}

export function returnFocus(client: HostClient): void {
  if (client.granted("lifecycle.focus")) void client.request("lifecycle.focus", {}).catch(() => undefined);
}

export function releaseFocusAtEdges(client: HostClient, root: Document = document): () => void {
  if (!client.granted("lifecycle.focus")) return () => undefined;
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Tab" || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    const all = stops(root);
    if (all.length === 0) return;
    const at = root.activeElement;
    const leaving = event.shiftKey ? at === all[0] : at === all[all.length - 1];
    if (!leaving) return;
    event.preventDefault();
    returnFocus(client);
  };
  root.addEventListener("keydown", onKey);
  return () => root.removeEventListener("keydown", onKey);
}
