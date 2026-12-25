interface ProjectChangedDetail {
  projectName?: string;
  projectId?: number;
}

function initAgentSidebarProjectSync(): void {
  const label = document.getElementById("agent-sidebar-label");
  if (!label) return;

  const say = (projectName?: string): void => {
    label.textContent = projectName ?? "";
  };

  window.addEventListener("projectChanged", ((event: CustomEvent<ProjectChangedDetail>) => {
    say(event.detail?.projectName);
  }) as EventListener);

  say(window.getCurrentProject?.()?.name);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAgentSidebarProjectSync);
} else {
  initAgentSidebarProjectSync();
}

export {};
