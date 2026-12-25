import {
  createCheckCircleIcon,
  createAlertCircleIcon,
  createXCircleIcon,
  createInfoIcon,
} from "./lucide-icons";

export type ToastType = "info" | "success" | "warning" | "error";

function createToastIcon(type: ToastType): SVGSVGElement {
  switch (type) {
    case "success": return createCheckCircleIcon(14);
    case "warning": return createAlertCircleIcon(14);
    case "error":   return createXCircleIcon(14);
    default:        return createInfoIcon(14);
  }
}

export function showToast(message: string, type: ToastType = "info"): void {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "toast-stack";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = "toast ui-toast";
  toast.dataset.type = type;
  toast.dataset.tone = type === "error" ? "danger" : type;
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.setAttribute("aria-live", type === "error" ? "assertive" : "polite");

  const icon = createToastIcon(type);
  icon.classList.add("toast__icon", "ui-toast__icon");
  toast.appendChild(icon);

  const span = document.createElement("span");
  span.textContent = message;
  toast.appendChild(span);

  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

export function showStatus(message: string): void {
  showToast(message, "success");
}

if (typeof window !== "undefined") {
  window.showToast = showToast;
  window.showStatus = showStatus;
}

export default { showToast, showStatus };
