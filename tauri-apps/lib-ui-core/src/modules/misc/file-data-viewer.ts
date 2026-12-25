import { invoke } from "@tauri-apps/api/core";

interface FileStats {
  size: number;
  created: string;
  modified: string;
  accessed?: string;
}

interface UsedPath {
  path: string;
  last_used?: string | null;
}

export class FileDataViewer {
  private container: HTMLElement | null = null;
  private currentFile: string | null = null;

  init(): void {
    this.container = document.getElementById("file-data-viewer");
    if (!this.container) return;

    document.addEventListener("fileSelected", ((e: CustomEvent<{ path?: string }>) => {
      if (e.detail && e.detail.path) {
        this.loadFileData(e.detail.path);
      }
    }) as EventListener);

    window.addEventListener("md-tab-activated", ((e: CustomEvent<{ tabId?: string | null }>) => {
      if (e.detail?.tabId != null || !this.container) return;
      this.currentFile = null;
      this.container.innerHTML = '<div class="empty-state-gray">Select a file to view its metadata</div>';
    }) as EventListener);

  }

  async loadFileData(filePath: string): Promise<void> {
    this.currentFile = filePath;

    try {
      const stats = await invoke<FileStats | null>("get_file_stats", { path: filePath });

      const usable = stats !== null
        && typeof stats.size === "number"
        && !Number.isNaN(new Date(stats.modified).getTime());
      if (usable) {
        await this.displayFileData(filePath, stats);
      } else {
        await this.displayBasicFileData(filePath);
      }
    } catch (error) {
      await this.displayBasicFileData(filePath);
    }
  }

  private async displayFileData(filePath: string, stats: FileStats): Promise<void> {
    const filename = filePath.split("/").pop() || "";
    const directory = filePath.substring(0, filePath.lastIndexOf("/"));

    const formatDate = (date: string): string => {
      return new Date(date).toLocaleString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    };

    const getRelativeTime = (date: string): string => {
      const now = new Date();
      const past = new Date(date);
      const diffMs = now.getTime() - past.getTime();
      const diffSecs = Math.floor(diffMs / 1000);
      const diffMins = Math.floor(diffSecs / 60);
      const diffHours = Math.floor(diffMins / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffDays > 0) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
      if (diffHours > 0) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
      if (diffMins > 0) return `${diffMins} minute${diffMins > 1 ? "s" : ""} ago`;
      return "just now";
    };

    const getFileAge = (birthtime: string): string => {
      const created = new Date(birthtime);
      const now = new Date();
      const ageMs = now.getTime() - created.getTime();
      const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24));

      if (ageDays === 0) return "Created today";
      if (ageDays === 1) return "Created yesterday";
      if (ageDays < 7) return `Created ${ageDays} days ago`;
      if (ageDays < 30) return `Created ${Math.floor(ageDays / 7)} weeks ago`;
      if (ageDays < 365) return `Created ${Math.floor(ageDays / 30)} months ago`;
      return `Created ${Math.floor(ageDays / 365)} years ago`;
    };

    const formatSize = (bytes: number): string => {
      if (bytes === 0) return "0 Bytes";
      const k = 1024;
      const sizes = ["Bytes", "KB", "MB", "GB"];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
    };

    const html = `
            <div class="file-data-item">
                <div class="file-data-label">File Name</div>
                <div class="file-data-value">${this.escapeHtml(filename)}</div>
            </div>
            <div class="file-data-item">
                <div class="file-data-label">Directory</div>
                <div class="file-data-value">${this.escapeHtml(directory)}</div>
            </div>
            <div class="file-data-item">
                <div class="file-data-label">Size</div>
                <div class="file-data-value">${formatSize(stats.size)}</div>
            </div>
            <div class="file-data-item">
                <div class="file-data-label">Created</div>
                <div class="file-data-value">${formatDate(stats.created)}</div>
            </div>
            <div class="file-data-item">
                <div class="file-data-label">Modified</div>
                <div class="file-data-value">${formatDate(stats.modified)} <span class="file-data-relative-time">(${getRelativeTime(stats.modified)})</span></div>
            </div>
            ${
              stats.accessed
                ? `
            <div class="file-data-item">
                <div class="file-data-label">Accessed</div>
                <div class="file-data-value">${formatDate(stats.accessed)}</div>
            </div>
            `
                : ""
            }
            
            <!-- Time Analytics Section -->
            <div class="file-data-section">
                <div class="file-data-section-title">Time Analytics</div>
                <div class="file-data-item">
                    <div class="file-data-label">File Age</div>
                    <div class="file-data-value">${getFileAge(stats.created)}</div>
                </div>
                <div class="file-data-item">
                    <div class="file-data-label">Last Activity</div>
                    <div class="file-data-value">${getRelativeTime(stats.modified)}</div>
                </div>
                <div class="file-data-item">
                    <div class="file-data-label">Update Frequency</div>
                    <div class="file-data-value">${this.calculateUpdateFrequency(stats)}</div>
                </div>
            </div>
            ${await this.getAdditionalData(filePath)}
        `;

    if (this.container) {
      this.container.innerHTML = html;
    }
  }

  private async displayBasicFileData(filePath: string): Promise<void> {
    const filename = filePath.split("/").pop() || "";
    const directory = filePath.substring(0, filePath.lastIndexOf("/"));
    const ext = filename.match(/\.([^.]+)$/)?.[1] || "unknown";

    const html = `
            <div class="file-data-item">
                <div class="file-data-label">File Name</div>
                <div class="file-data-value">${this.escapeHtml(filename)}</div>
            </div>
            <div class="file-data-item">
                <div class="file-data-label">Directory</div>
                <div class="file-data-value">${this.escapeHtml(directory)}</div>
            </div>
            <div class="file-data-item">
                <div class="file-data-label">File Type</div>
                <div class="file-data-value">.${ext} file</div>
            </div>
            ${await this.getAdditionalData(filePath)}
        `;

    if (this.container) {
      this.container.innerHTML = html;
    }
  }

  private async getAdditionalData(filePath: string): Promise<string> {
    let additionalHtml = "";

    const lastUsed = await this.getLastUsed(filePath);
    if (lastUsed) {
      additionalHtml += `
                <div class="file-data-item">
                    <div class="file-data-label">Last Opened in App</div>
                    <div class="file-data-value">${lastUsed}</div>
                </div>
            `;
    }

    return additionalHtml;
  }

  private async getLastUsed(filePath: string): Promise<string | null> {
    const cut = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
    if (cut <= 0) return null;
    try {
      const rows = await invoke<UsedPath[]>("paths_list", {
        request: { folder_path: filePath.slice(0, cut), limit: 500 },
      });
      const row = rows.find((entry) => entry.path === filePath);
      return row?.last_used ? this.escapeText(row.last_used) : null;
    } catch {
      return null;
    }
  }

  private escapeText(text: string): string {
    const node = document.createElement("div");
    node.textContent = text;
    return node.innerHTML;
  }

  showError(message: string): void {
    if (this.container) {
      this.container.innerHTML = `<div class="empty-state-gray">${message}</div>`;
    }
  }

  private escapeHtml(str: string): string {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  private calculateUpdateFrequency(stats: FileStats): string {
    const created = new Date(stats.created);
    const modified = new Date(stats.modified);
    const now = new Date();

    if (modified.getTime() - created.getTime() < 60000) {
      return "Never modified";
    }

    const daysSinceModified = Math.floor((now.getTime() - modified.getTime()) / (1000 * 60 * 60 * 24));

    if (daysSinceModified === 0) return "Active today";
    if (daysSinceModified === 1) return "Active yesterday";
    if (daysSinceModified < 7) return "Active this week";
    if (daysSinceModified < 30) return "Inactive for weeks";
    if (daysSinceModified < 90) return "Stale (months)";
    return "Dormant";
  }
}

export const fileDataViewer = new FileDataViewer();

window.fileDataViewer = fileDataViewer;
window.FileDataViewer = FileDataViewer;

export default fileDataViewer;
