type NativeMdViewer = any;

let _instance: NativeMdViewer | null = null;

export function setNativeMdViewer(instance: NativeMdViewer): void {
  _instance = instance;
}

export function getNativeMdViewer(): NativeMdViewer | null {
  return _instance;
}
