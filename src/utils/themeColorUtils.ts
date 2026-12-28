export type ThemeColorId = 'neutral' | 'blue' | 'indigo' | 'violet' | 'teal' | 'orange';

export interface ThemeColorOption {
    id: ThemeColorId;
    label: string;
    swatchLight: string;
    swatchDark: string;
}

export const DEFAULT_THEME_COLOR: ThemeColorId = 'neutral';
export const THEME_COLOR_STORAGE_KEY = 'tasktime-theme-color';

export const THEME_COLOR_OPTIONS: readonly ThemeColorOption[] = [
    {
        id: 'neutral',
        label: 'Neutral',
        swatchLight: '#171717',
        swatchDark: '#e5e5e5',
    },
    {
        id: 'blue',
        label: 'Blue',
        swatchLight: '#2563eb',
        swatchDark: '#60a5fa',
    },
    {
        id: 'indigo',
        label: 'Indigo',
        swatchLight: '#4f46e5',
        swatchDark: '#818cf8',
    },
    {
        id: 'violet',
        label: 'Violet',
        swatchLight: '#7c3aed',
        swatchDark: '#a78bfa',
    },
    {
        id: 'teal',
        label: 'Teal',
        swatchLight: '#0d9488',
        swatchDark: '#2dd4bf',
    },
    {
        id: 'orange',
        label: 'Orange',
        swatchLight: '#ea580c',
        swatchDark: '#fb923c',
    },
] as const;

const VALID_THEME_COLOR_IDS = new Set<string>(THEME_COLOR_OPTIONS.map((option) => option.id));

/**
 * Normalize an arbitrary persisted or synced theme color value to a supported preset.
 */
export function normalizeThemeColor(value: unknown): ThemeColorId {
    if (typeof value !== 'string') {
        return DEFAULT_THEME_COLOR;
    }

    const normalized = value.trim().toLowerCase();
    return VALID_THEME_COLOR_IDS.has(normalized)
        ? (normalized as ThemeColorId)
        : DEFAULT_THEME_COLOR;
}

/**
 * Read the last-applied theme color from localStorage for flash-free startup before Yjs hydrates.
 */
export function getStoredThemeColor(): ThemeColorId {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return DEFAULT_THEME_COLOR;
    }

    try {
        return normalizeThemeColor(localStorage.getItem(THEME_COLOR_STORAGE_KEY));
    } catch {
        return DEFAULT_THEME_COLOR;
    }
}

/**
 * Apply the selected theme color attribute to the root element and cache it locally for fast reloads.
 */
export function applyThemeColorToDocument(themeColor: ThemeColorId): ThemeColorId {
    const resolved = normalizeThemeColor(themeColor);

    if (typeof document !== 'undefined' && document.documentElement) {
        if (resolved === DEFAULT_THEME_COLOR) {
            document.documentElement.removeAttribute('data-theme-color');
        } else {
            document.documentElement.setAttribute('data-theme-color', resolved);
        }
    }

    if (typeof localStorage !== 'undefined') {
        try {
            localStorage.setItem(THEME_COLOR_STORAGE_KEY, resolved);
        } catch {
            // Ignore restricted storage environments.
        }
    }

    return resolved;
}
