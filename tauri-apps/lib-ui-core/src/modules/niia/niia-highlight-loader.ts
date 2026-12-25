declare const window: Window & {
    highlightThemeSelector?: { apply?: () => void };
    themeManager?: { getCurrentTheme: () => string };
};

export function loadHighlightStyles(): void {
    if (window.highlightThemeSelector) {
        return;
    }

    try {
        const theme = window.themeManager ? window.themeManager.getCurrentTheme() : 'dark';
        const themeMap: Record<string, string> = {
            'dark': 'github-dark',
            'light': 'github',
            'monokai': 'monokai',
            'dracula': 'dracula',
            'nord': 'nord',
            'atom': 'atom-one-dark',
            'vs': 'vs2015'
        };

        const highlightTheme = themeMap[theme] || 'github-dark';
        const link = document.createElement('link');
        link.id = 'highlight-theme';
        link.rel = 'stylesheet';
        link.href = `lib/highlight-${highlightTheme}.min.css`;
        document.head.appendChild(link);

    } catch (error) {
    }
}

export function initHighlightThemeListeners(): void {
    window.addEventListener('theme-changed', loadHighlightStyles);
    window.addEventListener('themechange', loadHighlightStyles);
}
