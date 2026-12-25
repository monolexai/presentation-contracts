import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface ProjectFolder {
  path: string;
  folder_path?: string;
  folder_type?: string;
  name?: string;
  project_id?: number;
}

export interface ProjectWithFolders {
  id: number;
  name: string;
  description?: string;
  is_active: boolean;
  created_at?: string;
  last_active?: string;
  folders: ProjectFolder[];
}

class ProjectStore {
  private cache: ProjectWithFolders[] | null = null;
  private inflight: Promise<ProjectWithFolders[]> | null = null;
  private listeners: Set<() => void> = new Set();
  private eventsRegistered = false;

  async getAll(force = false): Promise<ProjectWithFolders[]> {
    if (!force && this.cache) return this.cache;

    if (this.inflight) return this.inflight;

    this.inflight = this.fetchAll();
    try {
      this.cache = await this.inflight;
      return this.cache;
    } finally {
      this.inflight = null;
    }
  }

  async getFolders(projectId: number, force = false): Promise<ProjectFolder[]> {
    const projects = await this.getAll(force);
    return projects.find((p) => p.id === projectId)?.folders ?? [];
  }

  async getByStatus(status: "active" | "archived", force = false): Promise<ProjectWithFolders[]> {
    const projects = await this.getAll(force);
    return projects.filter((p) => {
      if (status === "archived") return (p as ProjectWithFolders & { status?: string }).last_active && !p.is_active;
      return true;
    });
  }

  invalidate(): void {
    this.cache = null;
    this.notifyListeners();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  async registerEvents(): Promise<void> {
    if (this.eventsRegistered) return;
    this.eventsRegistered = true;

    const events = [
      "project-created",
      "project-deleted",
      "project-updated",
      "project-folder-added",
      "project-folder-removed",
    ];

    for (const event of events) {
      await listen(event, () => this.invalidate());
    }

    await listen("project-registry-changed", () => this.invalidate());

    window.addEventListener("projectChanged", () => this.invalidate());
    window.addEventListener("projectFoldersChanged", () => this.invalidate());
  }

  private async fetchAll(): Promise<ProjectWithFolders[]> {
    try {
      return await invoke<ProjectWithFolders[]>("onit_db_get_projects_with_folders", {});
    } catch {
      return this.fetchAllFallback();
    }
  }

  private async fetchAllFallback(): Promise<ProjectWithFolders[]> {
    const projects = await invoke<Array<{
      id: number; name: string; description?: string;
      is_active: boolean; created_at?: string; last_active?: string;
    }>>("onit_db_get_projects", {});

    const withFolders = await Promise.all(
      projects.map(async (p) => {
        try {
          const folders = await invoke<ProjectFolder[]>("onit_db_get_project_folders", { projectId: p.id });
          return { ...p, folders };
        } catch {
          return { ...p, folders: [] };
        }
      })
    );

    return withFolders;
  }

  private notifyListeners(): void {
    for (const cb of this.listeners) {
      try { cb(); } catch {   }
    }
  }
}

export const projectStore = new ProjectStore();
projectStore.registerEvents();
