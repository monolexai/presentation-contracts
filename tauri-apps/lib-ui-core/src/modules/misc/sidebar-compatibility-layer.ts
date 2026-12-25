function getSidebarElement(type = "agent"): HTMLElement | null {
  if (type === "agent" || type === "right") {
    return document.getElementById("agent-sidebar") || document.getElementById("right-sidebar");
  } else if (type === "md") {
    return document.getElementById("md-sidebar");
  }
  return null;
}

function migrateLocalStorage(): void {
  const migrations = [
    { old: "right-sidebar-width", new: "agent-sidebar-width" },
    { old: "right-sidebar-collapsed", new: "agent-sidebar-collapsed" },
    { old: "right-sidebar-tab", new: "agent-sidebar-tab" },
    { old: "rightSidebarSettings", new: "agentSidebarSettings" },
  ];

  migrations.forEach(({ old: oldKey, new: newKey }) => {
    const oldValue = localStorage.getItem(oldKey);
    if (oldValue && !localStorage.getItem(newKey)) {
      localStorage.setItem(newKey, oldValue);
    }
  });
}

function setupEventCompatibility(): void {
  const agentSidebar = document.getElementById("agent-sidebar");
  const rightSidebar = document.getElementById("right-sidebar");

  if (!agentSidebar && rightSidebar) {
    rightSidebar.id = "agent-sidebar";
    rightSidebar.setAttribute("data-legacy-id", "right-sidebar");
  }
}

function addCompatibilityClasses(): void {
  const sidebar = getSidebarElement("agent");
  if (sidebar && !sidebar.classList.contains("right-sidebar-compat")) {
    sidebar.classList.add("right-sidebar-compat");
  }
}

export const SidebarSettings = {
  get(key: string): string | null {
    return localStorage.getItem(key.replace("right", "agent")) || localStorage.getItem(key);
  },

  set(key: string, value: string): void {
    const newKey = key.replace("right", "agent");
    localStorage.setItem(newKey, value);
    if (key !== newKey) {
      localStorage.setItem(key, value);
    }
  },
};

function checkSidebarCompatibility(): Record<string, unknown> {
  const report = {
    dom: {
      agentSidebar: !!document.getElementById("agent-sidebar"),
      rightSidebar: !!document.getElementById("right-sidebar"),
      mdSidebar: !!document.getElementById("md-sidebar"),
    },
    localStorage: {
      migrated: [] as string[],
      pending: [] as string[],
    },
    recommendations: [] as string[],
  };

  ["width", "collapsed", "tab"].forEach((suffix) => {
    const oldKey = `right-sidebar-${suffix}`;
    const newKey = `agent-sidebar-${suffix}`;

    if (localStorage.getItem(newKey)) {
      report.localStorage.migrated.push(newKey);
    } else if (localStorage.getItem(oldKey)) {
      report.localStorage.pending.push(oldKey);
    }
  });

  if (report.dom.rightSidebar && !report.dom.agentSidebar) {
    report.recommendations.push("Consider renaming #right-sidebar to #agent-sidebar");
  }

  if (report.localStorage.pending.length > 0) {
    report.recommendations.push("Run migrateLocalStorage() to migrate settings");
  }

  return report;
}

function init(): void {
  migrateLocalStorage();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      setupEventCompatibility();
      addCompatibilityClasses();
    });
  } else {
    setupEventCompatibility();
    addCompatibilityClasses();
  }
}

init();

export const SidebarCompatibility = {
  getSidebarElement,
  migrateLocalStorage,
  checkCompatibility: checkSidebarCompatibility,
};

window.getSidebarElement = getSidebarElement;
window.getAgentSidebar = () => getSidebarElement("agent");
window.getRightSidebar = () => getSidebarElement("agent");
window.SidebarSettings = SidebarSettings;
window.checkSidebarCompatibility = checkSidebarCompatibility;
window.SidebarCompatibility = SidebarCompatibility;

export default SidebarCompatibility;
