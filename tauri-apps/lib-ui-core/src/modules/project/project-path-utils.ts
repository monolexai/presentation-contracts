import { invoke } from "@tauri-apps/api/core";
import { isSelfLocatingPath } from "../utils/path-kind";

interface ProjectFolder {
  folder_type: string;
  path?: string;
  folder_path?: string;
}

export const ProjectPathUtils = {
  async getActiveProjectPath(): Promise<string | null> {
    try {
      const projectId = window.getCurrentProjectId?.();
      if (!projectId) {
        return null;
      }

      const folders = await invoke<ProjectFolder[]>("onit_db_get_project_folders", { projectId });
      if (!folders || folders.length === 0) {
        return null;
      }

      const projectFolder = folders.find((f) => f.folder_type === "project") || folders[0];
      return projectFolder.path || projectFolder.folder_path || null;
    } catch {
      return null;
    }
  },

  async resolveFilePath(filePath: string | null): Promise<string> {
    if (filePath && isSelfLocatingPath(filePath)) {
      return filePath;
    }

    const projectPath = await this.getActiveProjectPath();
    if (!projectPath) {
      return filePath || "";
    }

    return projectPath + "/" + (filePath || "").replace(/^\.?\//, "");
  },

  async getRelativePath(absolutePath: string): Promise<string> {
    const projectPath = await this.getActiveProjectPath();
    if (!projectPath) return absolutePath;

    if (absolutePath.startsWith(projectPath)) {
      return absolutePath.substring(projectPath.length).replace(/^\//, "") || ".";
    }

    return absolutePath;
  },

  async getNIIAWorkPath(): Promise<string | null> {
    try {
      const projectId = window.getCurrentProjectId?.();
      if (!projectId) {
        return null;
      }

      const workPath = await invoke<string>("onit_db_get_project_work_path", { projectId });
      return workPath;
    } catch {
      return null;
    }
  },
};

window.ProjectPathUtils = ProjectPathUtils;

export default ProjectPathUtils;
