/**
 * useBusinessInfos - React hook for business info collection
 * 
 * Provides reactive business info data and CRUD operations
 */

import { useMemo, useCallback, useContext } from 'react';
import { YjsContext } from '@/contexts/YjsContext.shared';
import { deleteBusinessInfoSafely } from '@/stores/yjs/settingsDeletion';
import { useYjsCollection } from './useYjsCollection';
import type { BusinessInfo } from '@/stores/yjs/types';
import { planDefaultSelection } from '@/domain/settings/defaultSelection';

export function useBusinessInfos() {
    const yjs = useContext(YjsContext);
    const { items, isLoading, get, create, update, remove } = useYjsCollection<BusinessInfo>(
        (store) => store.businessInfos,
        { collectionName: 'businessInfos' }
    );

    // Get the default business info
    const defaultBusinessInfo = useMemo(
        () => items.find(b => b.isDefault) ?? items[0],
        [items]
    );

    // Set a business info as default
    const setDefault = useCallback((id: string) => {
        let result: BusinessInfo | undefined;

        planDefaultSelection({ items, targetId: id }).forEach((change) => {
            result = update(change.id, change.updates);
        });

        return result;
    }, [items, update]);

    const deleteBusinessInfo = useCallback(async (id: string) => {
        if (yjs?.store) {
            return deleteBusinessInfoSafely(yjs.store, id);
        }

        return remove(id);
    }, [remove, yjs]);

    return {
        // Data
        businessInfos: items,
        defaultBusinessInfo,
        isLoading,
        
        // CRUD
        getBusinessInfo: get,
        createBusinessInfo: create,
        updateBusinessInfo: update,
        deleteBusinessInfo,
        
        // Helpers
        setDefault,
    };
}
