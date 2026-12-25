type TerminalManager = any;

let _instance: TerminalManager | null = null;

export function setTerminalManager(instance: TerminalManager): void {
  _instance = instance;
}

export function getTerminalManager(): TerminalManager | null {
  return _instance;
}
