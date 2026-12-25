import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openDialog } from "../core/house-dialog";
import { showToast } from "../core/utils-core";

interface ProjectInitHelperInstance {
  modalShown: boolean;
  init: () => Promise<void>;
}

interface Project {
  id: number;
  name: string;
  description?: string;
  is_active?: boolean;
  last_active?: string;
}

interface ProjectFolder {
  path?: string;
  folder_path?: string;
  folder_type?: string;
}

class ProjectInitHelper {
  private initialized = false;
  public modalShown = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;


    await this.waitForDB();
    await this.checkProjectStatus();

    window.addEventListener(
      "projectChanged",
      () => this.checkProjectStatus(),
      { once: false }
    );

    listen("project-created", () => this.checkProjectStatus());
    listen("project-deleted", () => this.checkProjectStatus());

  }

  private async waitForDB(): Promise<void> {
    try {
      await invoke("onit_db_init");
    } catch (error) {
      console.error("[project-init-helper] onit_db_init failed — DbState missing", error);
      throw error;
    }
  }

  async checkProjectStatus(silent = false): Promise<boolean> {
    try {
      const { projectStore } = await import("./project-store");
      const allProjects = await projectStore.getAll();

      if (!allProjects || allProjects.length === 0) {
        if (!silent && !this.modalShown) {
          this.modalShown = true;
          this.showFirstTimeSetup();
        }
        return false;
      }

      return true;
    } catch (error) {
      return false;
    }
  }

  async showFirstTimeSetup(forceShow = false): Promise<void> {
    if (!forceShow && this.modalShown) {
      return;
    }
    if (!forceShow) {
      this.modalShown = true;
    }

    const self = this;

    let allProjects: Project[] = [];
    try {
      allProjects = ((await invoke("onit_db_get_projects", { filter: "active" })) as Project[]) || [];
    } catch (error) {
      allProjects = [];
      showToast("Failed to load project list", "error");
    }

    function getTimeAgo(date: Date): string {
      const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
      if (seconds < 60) return "Just now";
      const minutes = Math.floor(seconds / 60);
      if (minutes < 60) return `${minutes} minute${minutes > 1 ? "s" : ""} ago`;
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return `${hours} hour${hours > 1 ? "s" : ""} ago`;
      const days = Math.floor(hours / 24);
      if (days < 30) return `${days} day${days > 1 ? "s" : ""} ago`;
      const months = Math.floor(days / 30);
      return `${months} month${months > 1 ? "s" : ""} ago`;
    }

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.id = "projectSearchInput";
    searchInput.className = "dialog__search-input";
    searchInput.placeholder = " 🔍 Search projects...";
    searchInput.setAttribute("aria-label", "Search projects");
    const searchSection = document.createElement("div");
    searchSection.className = "dialog__search";
    searchSection.appendChild(searchInput);

    const projectList = document.createElement("div");
    projectList.id = "projectList";
    projectList.className = "dialog__list project-ready__list";

    const content = document.createElement("div");
    content.className = "project-ready";
    content.append(searchSection, projectList);

    const toComposer = (): void => {
      const promptBox = document.getElementById("promptBox");
      if (promptBox) {
        promptBox.focus({ preventScroll: true });
      }
    };
    let closed = false;
    const cleanupModal = (): void => {
      if (closed) return;
      closed = true;
      dialog.close();
    };
    const later = (): void => {
      cleanupModal();
      self.modalShown = false;
      toComposer();
    };

    const dialog = openDialog({
      title: "Monolex Ready",
      subtitle: "NIIA:Connected for AI Agents",
      size: "md",
      className: "project-ready-dialog",
      content,
      actions: [
        { label: "+ New Project", tone: "primary", run: () => void createFirstProject() },
        { label: "Set Up Later", run: later },
      ],
      initialFocus: searchInput,
      onDismiss: later,
    });

    const projectFolderCache = new Map<number, string>();
    const projectFolderLoading = new Map<number, Promise<string>>();

    const applyFolderPathToElement = (targetElement: HTMLElement | null, folderPath: string): void => {
      if (!targetElement) {
        return;
      }
      targetElement.textContent = folderPath;
      targetElement.hidden = !folderPath;
    };

    const ensureProjectFolderPath = async (projectId: number, targetElement: HTMLElement | null): Promise<void> => {
      if (!targetElement) {
        return;
      }
      if (projectFolderCache.has(projectId)) {
        applyFolderPathToElement(targetElement, projectFolderCache.get(projectId)!);
        return;
      }

      if (projectFolderLoading.has(projectId)) {
        try {
          const cachedPath = await projectFolderLoading.get(projectId)!;
          if (targetElement.isConnected) {
            applyFolderPathToElement(targetElement, cachedPath);
          }
        } catch {
          if (targetElement.isConnected) {
            applyFolderPathToElement(targetElement, "");
          }
        }
        return;
      }

      const loaderPromise = (async (): Promise<string> => {
        try {
          const folders = (await invoke("onit_db_get_project_folders", { projectId: projectId })) as ProjectFolder[] | null;
          const mainFolder = (folders || []).find(function (folder) {
            return folder && (folder.folder_type === "project" || !folder.folder_type);
          });
          const folderPath = mainFolder ? mainFolder.path || mainFolder.folder_path || "" : "";
          projectFolderCache.set(projectId, folderPath);
          return folderPath;
        } catch (error) {
          projectFolderCache.set(projectId, "");
          return "";
        } finally {
          projectFolderLoading.delete(projectId);
        }
      })();

      projectFolderLoading.set(projectId, loaderPromise);

      try {
        const resolvedPath = await loaderPromise;
        if (targetElement.isConnected) {
          applyFolderPathToElement(targetElement, resolvedPath);
        }
      } catch {
        if (targetElement.isConnected) {
          applyFolderPathToElement(targetElement, "");
        }
      }
    };

    let selectedIndex = -1;

    function renderProjects(searchQuery: string): void {
      projectList.replaceChildren();

      let filteredProjects = allProjects;
      if (searchQuery && searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        filteredProjects = allProjects.filter(function (project) {
          const name = (project.name || "").toLowerCase();
          const desc = (project.description || "").toLowerCase();
          return name.includes(query) || desc.includes(query);
        });
      }

      if (filteredProjects.length === 0) {
        const empty = document.createElement("p");
        empty.className = "project-ready__empty";
        empty.textContent = "No projects found";
        projectList.replaceChildren(empty);
        return;
      }

      filteredProjects.forEach(function (project) {
        const timeAgo = project.last_active ? getTimeAgo(new Date(project.last_active)) : "Never used";

        const projectBtn = document.createElement("button");
        projectBtn.className = "project-select-btn dialog__list-item dialog__list-item--vertical";
        projectBtn.setAttribute("data-project-id", String(project.id));

        const headerRow = document.createElement("div");
        headerRow.className = "dialog__list-item-header";

        const titleEl = document.createElement("div");
        titleEl.className = "dialog__list-item-name";
        titleEl.textContent = project.name;

        const metaEl = document.createElement("div");
        metaEl.className = "dialog__list-item-meta dialog__list-item-meta--inline";
        metaEl.textContent = timeAgo;

        headerRow.appendChild(titleEl);
        headerRow.appendChild(metaEl);

        const pathEl = document.createElement("div");
        pathEl.className = "dialog__list-item-path";
        pathEl.hidden = true;

        projectBtn.appendChild(headerRow);
        projectBtn.appendChild(pathEl);

        if (projectFolderCache.has(project.id)) {
          applyFolderPathToElement(pathEl, projectFolderCache.get(project.id)!);
        } else {
          ensureProjectFolderPath(project.id, pathEl);
        }

        projectBtn.type = "button";
        projectBtn.onclick = async function () {
          const projectId = parseInt(projectBtn.getAttribute("data-project-id")!);
          cleanupModal();

          try {
            if (window.selectProject) {
              await window.selectProject(projectId);
            }

            showToast("✅ Project selected", "success");
          } catch (error) {
            showToast("❌ Failed to select project", "error");
          } finally {
            self.modalShown = false;
            toComposer();
          }
        };

        projectList.appendChild(projectBtn);
      });
    }

    let searchTimer: ReturnType<typeof setTimeout> | null = null;

    function updateSelection(projectButtons: HTMLElement[]): void {
      projectButtons.forEach(function (btn, index) {
        if (index === selectedIndex) {
          btn.classList.add("dialog__list-item--selected");
          btn.scrollIntoView({ block: "nearest", behavior: "smooth" });
        } else {
          btn.classList.remove("dialog__list-item--selected");
        }
      });
    }

    searchInput.addEventListener("input", function () {
      if (searchTimer) {
        clearTimeout(searchTimer);
      }
      searchTimer = setTimeout(function () {
        renderProjects(searchInput.value);
        const projectButtons = Array.from(projectList.querySelectorAll(".project-select-btn")) as HTMLElement[];
        if (projectButtons.length > 0) {
          selectedIndex = Math.max(0, Math.min(selectedIndex, projectButtons.length - 1));
          updateSelection(projectButtons);
        } else {
          selectedIndex = -1;
        }
      }, 300);
    });

    searchInput.addEventListener("keydown", function (e) {
      const projectButtons = Array.from(projectList.querySelectorAll(".project-select-btn")) as HTMLElement[];

      if (projectButtons.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        selectedIndex = Math.min(selectedIndex + 1, projectButtons.length - 1);
        updateSelection(projectButtons);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        selectedIndex = Math.max(selectedIndex - 1, -1);
        updateSelection(projectButtons);
      } else if (e.key === "Enter" && selectedIndex >= 0) {
        e.preventDefault();
        (projectButtons[selectedIndex] as HTMLButtonElement).click();
      }
    });

    async function createFirstProject(): Promise<void> {
      cleanupModal();

      if (window.newProjectFromFolder) {
        try {
          if (await window.newProjectFromFolder()) self.modalShown = false;
        } finally {
          toComposer();
        }
      } else {
        toComposer();
      }
    }

    renderProjects("");
    const initialButtons = Array.from(projectList.querySelectorAll(".project-select-btn")) as HTMLElement[];
    if (initialButtons.length > 0) {
      selectedIndex = 0;
      updateSelection(initialButtons);
    }
  }

  destroy(): void {
  }
}

const projectInitHelperInstance = new ProjectInitHelper();
window.projectInitHelper = projectInitHelperInstance;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", function () {
    projectInitHelperInstance.init();
  });
} else {
  projectInitHelperInstance.init();
}

export { ProjectInitHelper };
export default ProjectInitHelper;
