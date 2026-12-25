import { invoke } from "@tauri-apps/api/core";

export interface ChildProcess {
  pid: number;
  parentPid: number;
  name: string;
  command: string;
  memory: number;
  memoryPercent: number;
  runtime: string;
  isChildSession: boolean;
  terminalName?: string;
  terminalNumber?: number;
  sessionId?: string;
}

export interface ProcessGroup {
  shellPid: number;
  terminalName: string;
  terminalNumber: number;
  sessionId?: string;
  children: ChildProcess[];
}

export interface QueryChildProcessesResult {
  success: boolean;
  processes: ChildProcess[];
  groups: ProcessGroup[];
  error?: string;
}

export interface KillProcessResult {
  success: boolean;
  error?: string;
}

export interface SaveMarkdownResult {
  success: boolean;
  filename?: string;
  path?: string;
  error?: string;
}

export async function queryChildProcesses(): Promise<QueryChildProcessesResult> {
  try {
    return await invoke<QueryChildProcessesResult>("query_child_processes");
  } catch (error) {
    return {
      success: false,
      processes: [],
      groups: [],
      error: String(error),
    };
  }
}

export async function killChildProcess(pid: number): Promise<KillProcessResult> {
  try {
    return await invoke<KillProcessResult>("kill_child_process", { pid });
  } catch (error) {
    return {
      success: false,
      error: String(error),
    };
  }
}

export async function saveSectionAsMarkdown(
  folderPath: string,
  filename: string,
  content: string
): Promise<SaveMarkdownResult> {
  try {
    return await invoke<SaveMarkdownResult>("terminal_save_section_as_markdown", {
      request: {
        folderPath,
        filename,
        content,
      },
    });
  } catch (error) {
    return {
      success: false,
      error: String(error),
    };
  }
}

export class ProcessManager {
  async getChildProcesses(): Promise<QueryChildProcessesResult> {
    return queryChildProcesses();
  }

  async getTerminalProcesses(sessionId: string): Promise<ChildProcess[]> {
    const result = await queryChildProcesses();
    if (!result.success) return [];

    return result.processes.filter((p) => p.sessionId === sessionId);
  }

  async killProcess(pid: number): Promise<KillProcessResult> {
    const result = await killChildProcess(pid);

    if (result.success) {
    } else {
    }

    return result;
  }

  async killAllTerminalProcesses(sessionId: string): Promise<void> {
    const processes = await this.getTerminalProcesses(sessionId);

    for (const proc of processes) {
      await this.killProcess(proc.pid);
    }
  }

  async saveAsMarkdown(
    folderPath: string,
    filename: string,
    content: string
  ): Promise<SaveMarkdownResult> {
    const result = await saveSectionAsMarkdown(folderPath, filename, content);

    if (result.success) {
    } else {
    }

    return result;
  }

  formatProcess(proc: ChildProcess): string {
    const memStr = proc.memory > 0 ? `${proc.memory}MB` : `${proc.memoryPercent.toFixed(1)}%`;
    return `${proc.name} (PID: ${proc.pid}) - Memory: ${memStr} - Runtime: ${proc.runtime}`;
  }

  formatGroup(group: ProcessGroup): string {
    const lines = [`${group.terminalName} (Shell PID: ${group.shellPid})`];
    for (const child of group.children) {
      lines.push(`  └─ ${this.formatProcess(child)}`);
    }
    return lines.join("\n");
  }
}

export const processManager = new ProcessManager();

window.processManager = processManager;
window.ProcessManager = ProcessManager;
