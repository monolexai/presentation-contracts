import { VIEWER_TYPES } from "../config/viewer-config";
import {
  createElement,
  type IconNode,
  Send,
  ArrowUp,
  Mic,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Lock,
  ArrowLeftRight,
  ArrowDownToLine,
  ArrowUpDown,
  ArrowDownAZ,
  FileDown,
  SunMoon,
  MoveHorizontal,
  Search,
  Globe,
  Building2,
  Activity,
  Archive,
  BadgeCheck,
  BookOpen,
  CircleDot,
  ClipboardList,
  Database,
  FileDiff,
  Flame,
  GitBranch,
  GitMerge,
  History,
  LayoutDashboard,
  Link2,
  ListTree,
  MessagesSquare,
  Microscope,
  Puzzle,
  RotateCcw,
  CheckCircle,
  RefreshCw,
  FileText,
  AlertTriangle,
  AlertCircle,
  Loader,
  XCircle,
  Info,
  LockKeyhole,
  ExternalLink,
  Terminal,
  SquareTerminal,
  Trash2,
  Pencil,
  Plus,
  PanelBottomClose,
  PanelBottomOpen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Scroll,
  ScrollText,
  Settings,
} from "lucide";

export function createChevronDownIcon(): SVGSVGElement {
  const icon = createElement(ChevronDown);
  if (!(icon instanceof SVGSVGElement)) throw new Error("A caret must be an SVG icon.");
  icon.classList.add("ui-icon", "ui-icon--caret");
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("focusable", "false");
  return icon;
}

export function hydrateCarets(root: ParentNode = document): void {
  for (const slot of root.querySelectorAll<HTMLElement>("[data-ui-caret]")) {
    if (slot.querySelector("svg") === null) slot.appendChild(createChevronDownIcon());
  }
}

export function createArrowUpDownIcon(size: number = 12): SVGSVGElement {
  const icon = createElement(ArrowUpDown) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createArrowDownAZIcon(size: number = 12): SVGSVGElement {
  const icon = createElement(ArrowDownAZ) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

function initPromptHeaderIcons(): void {
  hydrateCarets();
  const copyBtn = document.getElementById("copyBtn");
  if (copyBtn && !copyBtn.querySelector("svg")) {
    const sendIcon = createElement(ArrowUp) as SVGSVGElement;
    sendIcon.setAttribute("width", "16");
    sendIcon.setAttribute("height", "16");
    sendIcon.setAttribute("stroke-width", "2");
    copyBtn.appendChild(sendIcon);
  }

  const micSlot = document.querySelector("#prompt-mic .prompt-mic__icon");
  if (micSlot && !micSlot.querySelector("svg")) {
    const micIcon = createElement(Mic) as SVGSVGElement;
    micIcon.setAttribute("width", "16");
    micIcon.setAttribute("height", "16");
    micSlot.appendChild(micIcon);
  }

}

function initMdSidebarIcons(): void {
  const mdSidebarBackBtn = document.getElementById("md-sidebar-backBtn");
  if (mdSidebarBackBtn) {
    mdSidebarBackBtn.textContent = "";
    const icon = createElement(ChevronLeft) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    mdSidebarBackBtn.appendChild(icon);
  }

  const mdPathSendBtn = document.getElementById("md-pathCopyBtn");
  if (mdPathSendBtn) {
    mdPathSendBtn.replaceChildren(createSendIcon(12));
  }

  const mdSidebarForwardBtn = document.getElementById("md-sidebar-forwardBtn");
  if (mdSidebarForwardBtn) {
    mdSidebarForwardBtn.textContent = "";
    const icon = createElement(ChevronRight) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    mdSidebarForwardBtn.appendChild(icon);
  }

  const mdBackBtn = document.getElementById("md-backBtn");
  if (mdBackBtn) {
    mdBackBtn.textContent = "";
    const icon = createElement(ChevronLeft) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    mdBackBtn.appendChild(icon);
  }

  const mdForwardBtn = document.getElementById("md-forwardBtn");
  if (mdForwardBtn) {
    mdForwardBtn.textContent = "";
    const icon = createElement(ChevronRight) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    mdForwardBtn.appendChild(icon);
  }

  const mdFooterRefreshBtn = document.getElementById("md-footer-refreshBtn");
  if (mdFooterRefreshBtn) {
    mdFooterRefreshBtn.textContent = "";
    const icon = createElement(RotateCw) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    mdFooterRefreshBtn.appendChild(icon);
  }

  for (const id of ["watcher-refreshBtn"]) {
    const button = document.getElementById(id);
    if (!button) continue;
    button.textContent = "";
    const icon = createElement(RotateCw) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    button.appendChild(icon);
  }

}

function initHeaderActionIcons(): void {
  const licenseBtn = document.getElementById("licenseBtn");
  if (licenseBtn) {
    licenseBtn.textContent = "";
    const icon = createElement(Lock) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    licenseBtn.appendChild(icon);
  }

  const layoutSwitchBtn = document.getElementById("layoutSwitchBtn");
  if (layoutSwitchBtn) {
    layoutSwitchBtn.textContent = "";
    const icon = createElement(ArrowLeftRight) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    layoutSwitchBtn.appendChild(icon);
  }

  const headerScrollToBottom = document.getElementById("header-scroll-to-bottom");
  if (headerScrollToBottom) {
    headerScrollToBottom.textContent = "";
    const icon = createElement(ArrowDownToLine) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    headerScrollToBottom.appendChild(icon);
  }

  const terminalExportBtn = document.getElementById("terminal-export-btn");
  if (terminalExportBtn) {
    terminalExportBtn.textContent = "";
    const icon = createElement(FileDown) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    terminalExportBtn.appendChild(icon);
  }

  const themeToggleBtn = document.getElementById("themeToggleBtn");
  if (themeToggleBtn) {
    themeToggleBtn.textContent = "";
    const icon = createElement(SunMoon) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    themeToggleBtn.appendChild(icon);
  }

  const fitTerminalBtn = document.getElementById("fitTerminalBtn");
  if (fitTerminalBtn) {
    fitTerminalBtn.textContent = "";
    const icon = createElement(MoveHorizontal) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    fitTerminalBtn.appendChild(icon);
  }

  const newTerminalBtnIds = [
    "new-daemon-terminal-tab",
  ];
  for (const id of newTerminalBtnIds) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.textContent = "";
    const icon = createElement(Plus) as SVGSVGElement;
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    btn.appendChild(icon);
  }

}

const VIEWER_TAB_ICONS: Readonly<Record<string, IconNode>> = {
  Activity,
  Archive,
  BadgeCheck,
  BookOpen,
  CircleDot,
  ClipboardList,
  Database,
  FileDiff,
  Flame,
  GitBranch,
  GitMerge,
  Globe,
  History,
  LayoutDashboard,
  Link2,
  ListTree,
  MessagesSquare,
  Microscope,
  Puzzle,
  RotateCcw,
  Search,
};

export function getViewerTabIcon(viewerType: string, size: number = 12): SVGSVGElement | null {
  const name = VIEWER_TYPES[viewerType]?.icon;
  const iconType = name ? VIEWER_TAB_ICONS[name] : undefined;
  if (!iconType) return null;
  const icon = createElement(iconType) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  icon.classList.add("ui-icon--viewer");
  return icon;
}

export function createBookOpenIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(BookOpen) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createBadgeCheckIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(BadgeCheck) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createCheckCircleIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(CheckCircle) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createRefreshCwIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(RefreshCw) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createFileTextIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(FileText) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createAlertTriangleIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(AlertTriangle) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createAlertCircleIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(AlertCircle) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createLoaderIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(Loader) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createXCircleIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(XCircle) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createInfoIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(Info) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createLockKeyholeIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(LockKeyhole) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createExternalLinkIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(ExternalLink) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createGlobeIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(Globe) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createBuilding2Icon(size: number = 14): SVGSVGElement {
  const icon = createElement(Building2) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createSendIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(Send) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createTrash2Icon(size: number = 14): SVGSVGElement {
  const icon = createElement(Trash2) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createPencilIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(Pencil) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createPanelBottomCloseIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(PanelBottomClose) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createPanelBottomOpenIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(PanelBottomOpen) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createPanelLeftCloseIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(PanelLeftClose) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createPanelLeftOpenIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(PanelLeftOpen) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createPanelRightCloseIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(PanelRightClose) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createPanelRightOpenIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(PanelRightOpen) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createScrollIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(Scroll) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createScrollTextIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(ScrollText) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createTerminalToggleIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(Terminal) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

export function createSquareTerminalToggleIcon(size: number = 14): SVGSVGElement {
  const icon = createElement(SquareTerminal) as SVGSVGElement;
  icon.setAttribute("width", String(size));
  icon.setAttribute("height", String(size));
  return icon;
}

function initSidebarTabIcons(): void {
  const searchLabel = document.getElementById('search-tab-label');
  if (searchLabel && !searchLabel.querySelector('svg')) {
    const icon = createElement(Search) as SVGSVGElement;
    icon.setAttribute('width', '12');
    icon.setAttribute('height', '12');
    searchLabel.appendChild(icon);
  }

  const settingLabel = document.getElementById('setting-tab-label');
  if (settingLabel && !settingLabel.querySelector('svg')) {
    const icon = createElement(Settings) as SVGSVGElement;
    icon.setAttribute('width', '12');
    icon.setAttribute('height', '12');
    settingLabel.appendChild(icon);
  }
}

export function initAllIcons(): void {
  initPromptHeaderIcons();
  initMdSidebarIcons();
  initHeaderActionIcons();
  initSidebarTabIcons();
}
