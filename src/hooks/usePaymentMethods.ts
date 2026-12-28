/**
 * usePaymentMethods - React hook for payment methods collection
 * 
 * Provides reactive payment method data and CRUD operations
 */

import { useMemo, useCallback, useContext } from 'react';
import { YjsContext } from '@/contexts/YjsContext.shared';
import { deletePaymentMethodSafely } from '@/stores/yjs/settingsDeletion';
import { useYjsCollection } from './useYjsCollection';
import type { PaymentMethod } from '@/stores/yjs/types';
import { planDefaultSelection } from '@/domain/settings/defaultSelection';

export function usePaymentMethods() {
    const yjs = useContext(YjsContext);
    const { items, isLoading, get, create, update, remove } = useYjsCollection<PaymentMethod>(
        (store) => store.paymentMethods,
        { collectionName: 'paymentMethods' }
    );

    // Get the default payment method
    const defaultPaymentMethod = useMemo(
        () => items.find(p => p.isDefault) ?? items[0],
        [items]
    );

    // Set a payment method as default
    const setDefault = useCallback((id: string) => {
        let result: PaymentMethod | undefined;

        planDefaultSelection({ items, targetId: id }).forEach((change) => {
            result = update(change.id, change.updates);
        });

        return result;
    }, [items, update]);

    const deletePaymentMethod = useCallback(async (id: string) => {
        if (yjs?.store) {
            return deletePaymentMethodSafely(yjs.store, id);
        }

        return remove(id);
    }, [remove, yjs]);

    return {
        // Data
        paymentMethods: items,
        defaultPaymentMethod,
        isLoading,
        
        // CRUD
        getPaymentMethod: get,
        createPaymentMethod: create,
        updatePaymentMethod: update,
        deletePaymentMethod,
        
        // Helpers
        setDefault,
    };
}
