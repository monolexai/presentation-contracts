import { invoke } from "@tauri-apps/api/core";

interface ContextDoc {
  id: number;
  doc_type: string;
  project_id: number | null;
  file_path: string;
  display_name: string;
}

interface ContextDocsResult {
  success: boolean;
  error?: string;
  id?: number;
  docs?: ContextDoc[];
}

export class ContextDocsDB {
  private currentProjectId: number | null = null;

  setCurrentProject(projectId: number | null): void {
    this.currentProjectId = projectId;
  }

  async getContextDocs(docType: string, projectId: number | null): Promise<ContextDoc[]> {
    const result = await invoke<ContextDocsResult>("context_docs_list", {
      request: { docType, projectId },
    });

    if (!result.success) {
      throw new Error(result.error);
    }

    return result.docs || [];
  }

  async updateDocUsage(id: number): Promise<void> {
    const result = await invoke<ContextDocsResult>("context_docs_update_usage", { id });

    if (!result.success) {
      throw new Error(result.error);
    }
  }

  async getActiveProjectDocs(): Promise<ContextDoc[]> {
    const currentProject = window.getCurrentProject?.();

    if (!currentProject || !currentProject.id) {
      return [];
    }

    this.currentProjectId = currentProject.id;

    try {
      const result = await invoke<ContextDocsResult>("context_docs_get_by_project", {
        projectId: this.currentProjectId,
      });


      if (!result || !result.success) {
        return [];
      }

      return result.docs || [];
    } catch (error) {
      return [];
    }
  }

  async getAllUserDocs(): Promise<ContextDoc[]> {
    return this.getContextDocs("user", null);
  }
}

export const contextDocsDB = new ContextDocsDB();

window.contextDocsDB = contextDocsDB;

export default ContextDocsDB;
