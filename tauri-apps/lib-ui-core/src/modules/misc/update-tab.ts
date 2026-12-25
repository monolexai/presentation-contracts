import { invoke } from "@tauri-apps/api/core";
import { askToConfirm } from "../core/ask-dialog";

export interface UpdateStatus {
  update_available: boolean;
  current_version: string;
  latest_version: string | null;
  release_notes: string | null;
  release_date: string | null;
  error: string | null;
}

export const UpdateTab = {
  isChecking: false,
  isInstalling: false,
  readOnly: false,
  restartPending: false,

  async initialize(readOnly = false): Promise<void> {
    this.readOnly = readOnly;
    const checkBtn = document.getElementById("update-check-btn");
    const installBtn = document.getElementById("update-install-btn");

    if (checkBtn) {
      checkBtn.addEventListener("click", () => this.checkForUpdates());
    }

    if (installBtn instanceof HTMLButtonElement && readOnly) {
      installBtn.hidden = true;
      installBtn.disabled = true;
    } else if (installBtn) {
      installBtn.addEventListener("click", () => this.installUpdate());
    }

    await this.loadCurrentVersion();

    if (this.restartPending) this.showRestartPending();
    else if (!readOnly) setTimeout(() => this.checkOnBoot(), 5000);
  },

  showRestartPending(): void {
    const status = document.getElementById("update-status");
    if (status) {
      status.textContent = "Install completed. Please restart the app.";
      status.className = "update-status update-status--current";
    }
    const install = document.getElementById("update-install-btn");
    if (install instanceof HTMLButtonElement) {
      install.hidden = true;
      install.disabled = true;
    }
  },

  showLookupError(message: string): void {
    if (this.restartPending || this.isInstalling) return;
    const status = document.getElementById("update-status");
    if (status) {
      status.textContent = message;
      status.className = "update-status update-status--error";
    }
    const latest = document.getElementById("update-latest-version");
    if (latest) latest.textContent = "-";
    const install = document.getElementById("update-install-btn");
    if (install) install.style.display = "none";
    const notes = document.getElementById("update-notes");
    if (notes) notes.style.display = "none";
  },

  async checkOnBoot(): Promise<void> {
    if (this.readOnly || this.isChecking || this.isInstalling || this.restartPending) return;
    this.isChecking = true;
    try {
      const status = await invoke<UpdateStatus>("updater_check");
      if (this.isInstalling || this.restartPending) return;
      if (status.error) {
        this.showLookupError(`Error: ${status.error}`);
      } else if (status.update_available && status.latest_version) {
        const showToast = window.showToast;
        if (showToast) {
          showToast(
            `Update ${status.latest_version} available! Go to Settings > Update to install.`,
            "info"
          );
        }
      }
    } catch (e) {
      this.showLookupError(`Failed to check: ${e}`);
    } finally {
      this.isChecking = false;
    }
  },

  async loadCurrentVersion(): Promise<void> {
    const versionEl = document.getElementById("update-current-version");
    if (!versionEl) return;

    try {
      const version = await invoke<string>("updater_get_version");
      versionEl.textContent = version;
    } catch (e) {
      versionEl.textContent = "Unknown";
    }
  },

  async checkForUpdates(): Promise<void> {
    if (this.restartPending) return this.showRestartPending();
    if (this.isChecking || this.isInstalling) return;

    const checkBtn = document.getElementById("update-check-btn") as HTMLButtonElement | null;
    const installBtn = document.getElementById("update-install-btn") as HTMLButtonElement | null;
    const statusEl = document.getElementById("update-status");
    const latestVersionEl = document.getElementById("update-latest-version");
    const notesEl = document.getElementById("update-notes");
    const notesContentEl = document.getElementById("update-notes-content");

    if (!checkBtn || !statusEl) return;

    this.isChecking = true;
    const originalText = checkBtn.textContent;
    checkBtn.textContent = "Checking...";
    checkBtn.disabled = true;

    try {
      const status = await invoke<UpdateStatus>("updater_check");

      if (this.restartPending || this.isInstalling) return;
      if (status.error) {
        this.showLookupError(`Error: ${status.error}`);
      } else if (status.update_available) {
        statusEl.textContent = "Update available!";
        statusEl.className = "update-status update-status--available";
        if (latestVersionEl) latestVersionEl.textContent = status.latest_version || "-";
        if (installBtn) installBtn.style.display = this.readOnly ? "none" : "inline-block";

        if (status.release_notes && notesEl && notesContentEl) {
          notesContentEl.textContent = status.release_notes;
          notesEl.style.display = "block";
        }
      } else {
        statusEl.textContent = "You are on the latest version.";
        statusEl.className = "update-status update-status--current";
        if (latestVersionEl) latestVersionEl.textContent = status.current_version;
        if (installBtn) installBtn.style.display = "none";
        if (notesEl) notesEl.style.display = "none";
      }
    } catch (e) {
      this.showLookupError(`Failed to check: ${e}`);
    } finally {
      this.isChecking = false;
      checkBtn.textContent = originalText;
      checkBtn.disabled = false;
    }
  },

  async installUpdate(): Promise<void> {
    if (this.readOnly || this.isInstalling || this.restartPending) return;

    const installBtn = document.getElementById("update-install-btn") as HTMLButtonElement | null;
    const statusEl = document.getElementById("update-status");

    if (!installBtn || !statusEl) return;

    this.isInstalling = true;
    const originalText = installBtn.textContent;
    try {
      const install = await askToConfirm({
        title: "Install the update?",
        message: "The app will restart after installation. Unsaved documents will keep it open until you restart.",
        confirm: "Install and Restart",
        tone: "primary",
      });
      if (!install) return;
      installBtn.textContent = "Installing...";
      installBtn.disabled = true;
      statusEl.textContent = "Downloading and installing update...";
      statusEl.className = "update-status update-status--installing";
      await invoke("updater_install");
      this.restartPending = true;
      this.showRestartPending();
    } catch (e) {
      statusEl.textContent = `Install failed: ${e}`;
      statusEl.className = "update-status update-status--error";
      installBtn.textContent = originalText;
      installBtn.disabled = false;
    } finally {
      this.isInstalling = false;
    }
  },
};

window.UpdateTab = UpdateTab;

export default UpdateTab;
