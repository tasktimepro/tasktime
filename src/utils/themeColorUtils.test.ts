import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    applyThemeColorToDocument,
    DEFAULT_THEME_COLOR,
    getStoredThemeColor,
    normalizeThemeColor,
    THEME_COLOR_OPTIONS,
    THEME_COLOR_STORAGE_KEY,
} from './themeColorUtils';

describe('themeColorUtils', () => {
    const storage = new Map<string, string>();

    beforeEach(() => {
        storage.clear();
        vi.spyOn(localStorage, 'getItem').mockImplementation((key) => storage.get(key) ?? null);
        vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
            storage.set(key, String(value));
        });
        document.documentElement.removeAttribute('data-theme-color');
    });

    it('exposes neutral as the default first preset alongside 5 accent colors including orange', () => {
        expect(THEME_COLOR_OPTIONS.map((item) => item.id)).toEqual([
            'neutral',
            'blue',
            'indigo',
            'violet',
            'teal',
            'orange',
        ]);
        expect(DEFAULT_THEME_COLOR).toBe('neutral');
    });

    it('normalizes valid, mixed-case, and unknown values safely', () => {
        expect(normalizeThemeColor('Blue')).toBe('blue');
        expect(normalizeThemeColor('  TEAL ')).toBe('teal');
        expect(normalizeThemeColor('ORANGE')).toBe('orange');
        expect(normalizeThemeColor('unknown-future-color')).toBe('neutral');
        expect(normalizeThemeColor(null)).toBe('neutral');
        expect(normalizeThemeColor(42)).toBe('neutral');
    });

    it('applies and removes data-theme-color and caches the choice in localStorage', () => {
        expect(getStoredThemeColor()).toBe('neutral');

        expect(applyThemeColorToDocument('violet')).toBe('violet');
        expect(document.documentElement.getAttribute('data-theme-color')).toBe('violet');
        expect(localStorage.getItem(THEME_COLOR_STORAGE_KEY)).toBe('violet');
        expect(getStoredThemeColor()).toBe('violet');

        expect(applyThemeColorToDocument('neutral')).toBe('neutral');
        expect(document.documentElement.hasAttribute('data-theme-color')).toBe(false);
        expect(localStorage.getItem(THEME_COLOR_STORAGE_KEY)).toBe('neutral');
    });
});
