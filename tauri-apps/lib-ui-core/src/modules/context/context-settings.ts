import { open } from "@tauri-apps/plugin-dialog";

interface Settings {
  savePath?: string;
  promptRefPaths?: string[];
}

const STORAGE_KEY = "contextSettings";

function loadSettings(): void {
  try {
    const savedSettings = localStorage.getItem(STORAGE_KEY);
    if (savedSettings) {
      const settings: Settings = JSON.parse(savedSettings);

      if (settings.savePath) {
        const savePathInput = document.getElementById("contextSavePath") as HTMLInputElement | null;
        if (savePathInput) savePathInput.value = settings.savePath;
      }
    }
  } catch {}
}

function saveSettings(): void {
  try {
    const settings: Settings = {
      savePath: (document.getElementById("contextSavePath") as HTMLInputElement)?.value || "",
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

function setupBrowseButtons(): void {
  const browseSavePathBtn = document.getElementById("browseContextSavePath");
  if (browseSavePathBtn) {
    browseSavePathBtn.addEventListener("click", async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      const result = await selectFolder("Select Export Folder");
      if (result?.filePaths?.[0]) {
        (document.getElementById("contextSavePath") as HTMLInputElement).value = result.filePaths[0];
        saveSettings();
      }
    });
  }
}

function setupInputListeners(): void {
  const inputs = ["contextSavePath"];

  inputs.forEach((inputId) => {
    const input = document.getElementById(inputId);
    if (input) {
      let debounceTimer: ReturnType<typeof setTimeout>;
      input.addEventListener("input", () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          saveSettings();
        }, 500);
      });
    }
  });
}

async function selectFolder(title: string): Promise<{ canceled: boolean; filePaths: string[] } | null> {
  try {
    const path = await open({
      title: title,
      directory: true,
    });
    if (path) {
      return { canceled: false, filePaths: [path as string] };
    }
    return { canceled: true, filePaths: [] };
  } catch {}
  return null;
}

function initializeContextSettings(): void {
  loadSettings();
  setupBrowseButtons();
  setupInputListeners();
}

document.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    initializeContextSettings();
  }, 500);
});

export const contextSettings = {
  getSettings: function (): Settings {
    try {
      const savedSettings = localStorage.getItem(STORAGE_KEY);
      return savedSettings ? JSON.parse(savedSettings) : {};
    } catch {
      return {};
    }
  },
  getSavePath: function (): string {
    return this.getSettings().savePath || "";
  },
  getPromptRefPaths: function (): string[] {
    return this.getSettings().promptRefPaths || [];
  },
  getPromptRefPath: function (): string {
    const paths = this.getPromptRefPaths();
    return paths.length > 0 ? paths[0] : "";
  },
};

window.contextSettings = contextSettings;

export default contextSettings;
