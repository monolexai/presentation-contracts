import { invoke } from "@tauri-apps/api/core";

export interface IPCRetryOptions {
  maxRetries?: number;
  retryDelay?: number;
  exponentialBackoff?: boolean;
}

export class IPCRetry {
  private maxRetries: number;
  private retryDelay: number;
  private exponentialBackoff: boolean;

  constructor(options: IPCRetryOptions = {}) {
    this.maxRetries = options.maxRetries ?? 10;
    this.retryDelay = options.retryDelay ?? 100;
    this.exponentialBackoff = options.exponentialBackoff ?? true;
  }

  async invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const result = await invoke<T>(cmd, args);
        return result;
      } catch (error) {
        lastError = error as Error;

        const errorMessage = (error as Error).message || "";
        if (
          errorMessage.includes("not found") ||
          errorMessage.includes("not registered")
        ) {
          const delay = this.exponentialBackoff
            ? this.retryDelay * Math.pow(2, attempt)
            : this.retryDelay;

          if (attempt < this.maxRetries - 1) {
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
        }

        throw error;
      }
    }

    throw lastError;
  }

  async waitForCommand(cmd: string): Promise<boolean> {
    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        await invoke(cmd);
        return true;
      } catch (error) {
        const errorMessage = (error as Error).message || "";
        if (
          errorMessage.includes("not found") ||
          errorMessage.includes("not registered")
        ) {
          const delay = this.exponentialBackoff
            ? this.retryDelay * Math.pow(2, attempt)
            : this.retryDelay;

          if (attempt < this.maxRetries - 1) {
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
        }
        return false;
      }
    }
    return false;
  }

  async waitForCommands(commands: string[]): Promise<boolean> {
    const results = await Promise.all(
      commands.map((cmd) => this.waitForCommand(cmd))
    );
    return results.every((result) => result === true);
  }
}

const ipcRetry = new IPCRetry();

export async function ipcInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T> {
  return ipcRetry.invoke<T>(cmd, args);
}

export async function waitForIPCHandlers(
  commands: string | string[]
): Promise<boolean> {
  const cmdArray = typeof commands === "string" ? [commands] : commands;
  return ipcRetry.waitForCommands(cmdArray);
}

if (typeof window !== "undefined") {
  window.IPCRetry = IPCRetry;
  window.ipcRetry = ipcRetry;
  window.ipcInvoke = ipcInvoke;
  window.waitForIPCHandlers = waitForIPCHandlers;
}

export { ipcRetry };
export default ipcRetry;
