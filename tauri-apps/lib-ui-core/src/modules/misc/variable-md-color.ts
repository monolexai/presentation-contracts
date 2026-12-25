export function adjustColorLightness(color: string, adjustment: number): string {
    return color;
}

export function updateTextLightness(_lightnessAdjust: number): void {
}

function refreshOnThemeChange(): void {
    const savedOpacity = localStorage.getItem('mdViewerOpacity') || '100';
    const lightnessAdjust = Math.round((parseInt(savedOpacity) - 100) * 0.5);
    updateTextLightness(lightnessAdjust);
}

window.addEventListener('themechange', refreshOnThemeChange);
window.addEventListener('theme-changed', refreshOnThemeChange);
