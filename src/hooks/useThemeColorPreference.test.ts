import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useThemeColorPreference } from './useThemeColorPreference';
import { THEME_COLOR_STORAGE_KEY } from '@/utils/themeColorUtils';

describe('useThemeColorPreference', () => {
    const storage = new Map<string, string>();

    beforeEach(() => {
        storage.clear();
        vi.spyOn(localStorage, 'getItem').mockImplementation((key) => storage.get(key) ?? null);
        vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
            storage.set(key, String(value));
        });
        document.documentElement.removeAttribute('data-theme-color');
    });

    it('uses the cached localStorage color while preferences are loading, then syncs to persisted Yjs preferences', () => {
        localStorage.setItem(THEME_COLOR_STORAGE_KEY, 'teal');

        const { result, rerender } = renderHook(
            ({ color, loading }) => useThemeColorPreference(color, loading),
            { initialProps: { color: undefined as string | undefined, loading: true } }
        );

        expect(result.current).toBe('teal');
        expect(document.documentElement.getAttribute('data-theme-color')).toBe('teal');

        rerender({ color: 'indigo', loading: false });
        expect(result.current).toBe('indigo');
        expect(document.documentElement.getAttribute('data-theme-color')).toBe('indigo');

        rerender({ color: 'neutral', loading: false });
        expect(result.current).toBe('neutral');
        expect(document.documentElement.hasAttribute('data-theme-color')).toBe(false);
    });
});
