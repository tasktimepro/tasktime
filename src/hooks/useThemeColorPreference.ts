import { useEffect, useLayoutEffect } from 'react';
import {
    applyThemeColorToDocument,
    getStoredThemeColor,
    normalizeThemeColor,
    type ThemeColorId,
} from '@/utils/themeColorUtils';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Keep the root document accent color synchronized with Yjs preferences while
 * avoiding a flash of neutral styling before Yjs hydration completes.
 */
export function useThemeColorPreference(
    persistedThemeColor: string | undefined,
    isPreferencesLoading = false
): ThemeColorId {
    const resolvedThemeColor = isPreferencesLoading
        ? getStoredThemeColor()
        : normalizeThemeColor(persistedThemeColor);

    useBrowserLayoutEffect(() => {
        applyThemeColorToDocument(resolvedThemeColor);
    }, [resolvedThemeColor]);

    return resolvedThemeColor;
}
