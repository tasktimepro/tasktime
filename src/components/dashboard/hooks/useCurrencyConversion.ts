import { useEffect, useMemo, useRef, useState } from 'react';
import { convertCurrency, fetchExchangeRates, getProjectCurrency, hasAllRequiredRates, normalizeCurrencyCode } from '../../../utils/currencyUtils';
import { useToast } from '../../../hooks/useToast';
import { usePreferences } from '../../../hooks/usePreferences';

type ProjectItem = {
    id: string;
    preferredClientId?: string | null;
};

type InvoiceItem = {
    currency?: string;
};

type ClientItem = {
    id: string;
    defaultCurrency?: string | null;
};

type CurrencyConversionParams = {
    projects: ProjectItem[];
    invoices: InvoiceItem[];
    clients: ClientItem[];
    expenses?: InvoiceItem[];
};

const NO_EXPENSES: InvoiceItem[] = [];

type ConversionResult = {
    amounts: Record<string, number>;
    hadConversionError: boolean;
};

/**
 * useCurrencyConversion hook - manages currency preferences and exchange rates.
 * @param {Object} params
 * @param {Array} params.projects
 * @param {Array} params.invoices
 * @param {Array} params.clients
 * @returns {Object}
 */
const useCurrencyConversion = ({ projects, invoices, clients, expenses = NO_EXPENSES }: CurrencyConversionParams) => {
    const { showWarning } = useToast();
    const { preferences } = usePreferences();
    const preferredCurrency = normalizeCurrencyCode(preferences.currency);
    const [exchangeRates, setExchangeRates] = useState<Record<string, number> | null>(null);
    const [exchangeRatesLoading, setExchangeRatesLoading] = useState(false);
    const [exchangeRatesError, setExchangeRatesError] = useState<string | null>(null);
    const [onlineRetryTick, setOnlineRetryTick] = useState(0);
    const lastRatesFetchKeyRef = useRef<string | null>(null);
    const isFetchingRef = useRef(false);
    const isMountedRef = useRef(true);
    const showWarningRef = useRef(showWarning);
    showWarningRef.current = showWarning;

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // Track currencies in use across projects, invoices and expenses.
    const currenciesInUse = useMemo(() => {
        const projectCurrencies = Array.from(new Set(projects.map(p => getProjectCurrency(p, clients, preferredCurrency))));
        const invoiceCurrencies = Array.from(new Set(invoices.map(i => normalizeCurrencyCode(i.currency || preferredCurrency))));
        const expenseCurrencies = expenses.map(expense => normalizeCurrencyCode(expense.currency || preferredCurrency));
        return Array.from(new Set([...projectCurrencies, ...invoiceCurrencies, ...expenseCurrencies]));
    }, [projects, invoices, expenses, preferredCurrency, clients]);

    const sortedCurrenciesInUse = useMemo(() => {
        return [...currenciesInUse].sort();
    }, [currenciesInUse]);

    // Check if we need exchange rates (any currency differs from preferred)
    const needsExchangeRates = useMemo(() => {
        return currenciesInUse.some(currency => currency !== preferredCurrency);
    }, [currenciesInUse, preferredCurrency]);

    const missingExchangeRates = useMemo(() => {
        if (!needsExchangeRates || !exchangeRates) return [] as string[];
        return currenciesInUse.filter(currency => currency !== 'USD' && !(typeof exchangeRates[currency] === 'number' && Number.isFinite(exchangeRates[currency]) && exchangeRates[currency] > 0));
    }, [needsExchangeRates, exchangeRates, currenciesInUse]);

    // Retry loading exchange rates when network connectivity returns after an offline/failed attempt
    useEffect(() => {
        if (typeof window === 'undefined' || !needsExchangeRates || exchangeRates) {
            return;
        }

        const handleOnline = () => {
            lastRatesFetchKeyRef.current = null;
            setOnlineRetryTick(tick => tick + 1);
        };

        window.addEventListener('online', handleOnline);
        return () => window.removeEventListener('online', handleOnline);
    }, [needsExchangeRates, exchangeRates]);

    // Fetch exchange rates only if we have multiple currencies
    useEffect(() => {
        const loadExchangeRates = async () => {
            if (needsExchangeRates) {
                const fetchKey = `${preferredCurrency}|${sortedCurrenciesInUse.join(',')}`;
                // A failed request also settles this input set; do not spin while offline.
                if (isFetchingRef.current || lastRatesFetchKeyRef.current === fetchKey) {
                    return;
                }
                lastRatesFetchKeyRef.current = fetchKey;
                isFetchingRef.current = true;
                setExchangeRatesLoading(true);
                try {
                    const { rates, error } = await fetchExchangeRates();
                    if (!isMountedRef.current) return;
                    setExchangeRates(rates);
                    setExchangeRatesError(error || null);
                    if (!rates) {
                        showWarningRef.current(error || 'Unable to load current exchange rates. Currency conversion may use outdated rates or show original amounts.');
                        return;
                    }

                    if (!hasAllRequiredRates(currenciesInUse, rates)) {
                        const missing = currenciesInUse
                            .filter(currency => currency !== 'USD' && !(typeof rates[currency] === 'number' && Number.isFinite(rates[currency]) && rates[currency] > 0));
                        if (missing.length > 0) {
                            showWarningRef.current(`Missing exchange rates for: ${missing.join(', ')}. Amounts will show in original currency.`);
                        }
                    }
                } finally {
                    isFetchingRef.current = false;
                    if (isMountedRef.current) {
                        setExchangeRatesLoading(false);
                    }
                }
            } else {
                lastRatesFetchKeyRef.current = null;
                isFetchingRef.current = false;
                setExchangeRates(null);
                setExchangeRatesLoading(false);
                setExchangeRatesError(null);
            }
        };
        loadExchangeRates();
    }, [needsExchangeRates, preferredCurrency, sortedCurrenciesInUse, currenciesInUse, onlineRetryTick]);

    // Memoize the currency conversion function to prevent unnecessary recalculations
    const convertToCurrency = useMemo(() => {
        return (amountsByCurrency: Record<string, number>): ConversionResult => {
            // If there's only one currency and it matches preferred, or no exchange rates needed, return as-is
            const currencies = Object.keys(amountsByCurrency);
            if (currencies.length === 1 && currencies[0] === preferredCurrency) {
                return { amounts: amountsByCurrency, hadConversionError: false };
            }

            // Check if we actually need to do any conversions
            const hasNonPreferredCurrency = currencies.some(currency => currency !== preferredCurrency);
            if (!hasNonPreferredCurrency) {
                return { amounts: amountsByCurrency, hadConversionError: false };
            }

            // Only convert if we have exchange rates and actually need them
            if (needsExchangeRates && exchangeRates) {
                let totalInPreferredCurrency = 0;
                let hadConversionError = false;

                Object.entries(amountsByCurrency).forEach(([currency, amount]) => {
                    if (currency === preferredCurrency) {
                        totalInPreferredCurrency += amount;
                    } else {
                        const result = convertCurrency(
                            amount,
                            currency,
                            preferredCurrency,
                            exchangeRates
                        );
                        totalInPreferredCurrency += result.amount;
                        if (!result.success) {
                            hadConversionError = true;
                        }
                    }
                });

                return {
                    amounts: hadConversionError ? amountsByCurrency : { [preferredCurrency]: totalInPreferredCurrency },
                    hadConversionError
                };
            }

            // If we need exchange rates but don't have them, return original amounts with error flag
            return { amounts: amountsByCurrency, hadConversionError: true };
        };
    }, [preferredCurrency, needsExchangeRates, exchangeRates]);

    return {
        preferredCurrency,
        exchangeRates,
        exchangeRatesLoading,
        exchangeRatesError,
        needsExchangeRates,
        missingExchangeRates,
        currenciesInUse,
        convertToCurrency
    };
};

export default useCurrencyConversion;
