import { invoke } from "@tauri-apps/api/core";

export interface ProjectFolderRef {
  folder_path: string;
  folder_type: string | null;
}

export interface ProjectContext {
  id: number;
  name: string;
  path: string;
  main_folder: string | null;
  work_key: string | null;
  folders: ProjectFolderRef[];
  roots: string[];
}

export type StageState = "project" | "none" | "unset" | "rekeyed" | "stale";

export interface WindowProjectView {
  stage: StageState;
  project: ProjectContext | null;
}

export async function readWindowProject(): Promise<WindowProjectView> {
  return await invoke<WindowProjectView>("project_context_current_window");
}

export async function getCurrentProjectContext(): Promise<ProjectContext | null> {
  try {
    return (await readWindowProject()).project;
  } catch {
    return null;
  }
}

if (typeof window !== "undefined") {
  window.getCurrentProjectContext = getCurrentProjectContext;
}

export default {
  getCurrentProjectContext,
  readWindowProject,
};
