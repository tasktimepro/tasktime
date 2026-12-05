/**
 * Custom handled incident catalog:
 * Private operations docs contain the handled incident catalog.
 */

import { createDebugBundleBrowserSdk } from '@debugbundle/sdk-browser'
import { SYNC_WORKER_CONFIG, TASKTIME_ORIGIN_CONFIG } from '@/config/syncWorker'
import { APP_VERSION } from '@/constants/app'
import { startProductAnalytics } from './productAnalytics'

let isInitialized = false
const debugBundle = createDebugBundleBrowserSdk()
const handledIncidentLastCapturedAt = new Map()

function recoveryId() {
    try {
        return globalThis.crypto?.randomUUID?.()
    } catch {
        return undefined
    }
}

function safeCaptureException(error, failureRef = undefined) {
    try {
        if (failureRef) debugBundle.captureException(error, { failureRef })
        else debugBundle.captureException(error)
        return true
    } catch {
        return false
    }
}

function normalizeUnknownError(error, fallbackMessage = 'Unexpected runtime error') {
    if (error instanceof Error) {
        return error
    }

    if (typeof error === 'string' && error.trim().length > 0) {
        return new Error(error)
    }

    return new Error(fallbackMessage)
}

function setErrorMetadata(targetError, key, value) {
    try {
        targetError[key] = value
    } catch {
        // Error objects can be frozen by browser APIs or third-party code.
    }
}

function stringifyOriginalValue(value) {
    try {
        return String(value)
    } catch {
        return '[unserializable]'
    }
}

function shouldCaptureHandledIncident(incidentKey, throttleMs) {
    if (!incidentKey || throttleMs <= 0) {
        return true
    }

    const now = Date.now()
    const lastCapturedAt = handledIncidentLastCapturedAt.get(incidentKey) ?? 0

    if ((now - lastCapturedAt) < throttleMs) {
        return false
    }

    handledIncidentLastCapturedAt.set(incidentKey, now)
    return true
}

function attachIncidentMetadata(targetError, {
    incidentKey,
    handled = false,
    context,
    originalError,
}) {
    if (incidentKey) {
        setErrorMetadata(targetError, 'debugbundleIncidentKey', incidentKey)
    }

    if (handled) {
        setErrorMetadata(targetError, 'debugbundleHandled', true)
    }

    if (context && Object.keys(context).length > 0) {
        setErrorMetadata(targetError, 'debugbundleContext', context)
    }

    if (originalError instanceof Error) {
        setErrorMetadata(targetError, 'debugbundleOriginalName', originalError.name)
        setErrorMetadata(targetError, 'debugbundleOriginalMessage', originalError.message)
    } else if (originalError != null) {
        setErrorMetadata(targetError, 'debugbundleOriginalValue', stringifyOriginalValue(originalError))
    }
}

function getProjectToken() {
    const token = import.meta.env.VITE_DEBUGBUNDLE_PROJECT_TOKEN

    if (typeof token !== 'string') {
        return null
    }

    const trimmedToken = token.trim()

    return trimmedToken.length > 0 ? trimmedToken : null
}

function getEnvironment() {
    const configuredEnvironment = import.meta.env.VITE_DEBUGBUNDLE_ENVIRONMENT

    if (typeof configuredEnvironment === 'string' && configuredEnvironment.trim().length > 0) {
        return configuredEnvironment.trim()
    }

    return import.meta.env.PROD ? 'production' : 'development'
}

export function initializeDebugBundle() {
    if (isInitialized) {
        return false
    }

    const projectToken = getProjectToken()

    if (!projectToken) {
        return false
    }

    const analyticsEnabled = import.meta.env.PROD && getEnvironment() === 'production'
        && window.location.origin === TASKTIME_ORIGIN_CONFIG.appOrigin

    try {
        debugBundle.init({
            projectToken,
            environment: getEnvironment(),
            service: 'tasktime-app',
            // Handled errors can wrap provider responses. Keep their nested causes local.
            captureExceptionEvidence: false,
            captureRecoveryObservations: true,
            analytics: {
                enabled: analyticsEnabled,
                privacyMode: 'standard',
                consentRequired: false,
                // Automatic paths can contain private record IDs. Send fixed sections instead.
                trackPageViews: false,
                trackRouteChanges: false,
                trackSessions: true,
                trackReferrers: true,
                trackActions: false,
                trackFrictionSignals: false,
                journeySampleRate: 0,
            },
            ...(SYNC_WORKER_CONFIG.workerUrl ? {
                // Only Worker auth calls need cross-origin trace headers for sync failures.
                tracePropagationTargets: [`${SYNC_WORKER_CONFIG.workerUrl}/auth/`],
            } : {}),
        })
    } catch {
        return false
    }

    try {
        debugBundle.setContext('deploy', { version: APP_VERSION })
    } catch {
        // Diagnostics context must not prevent app initialization.
    }

    isInitialized = true

    if (analyticsEnabled) startProductAnalytics(debugBundle)

    return true
}

export function captureDebugBundleException(error) {
    if (!isInitialized || error == null) {
        return false
    }

    const normalizedError = normalizeUnknownError(error)
    return safeCaptureException(normalizedError)
}

/**
 * @typedef {Object} HandledIncidentOptions
 * @property {string} incidentKey
 * @property {string} message
 * @property {string} [name]
 * @property {unknown} [error]
 * @property {Record<string, unknown>} [context]
 * @property {(failureRef: string) => void} [trackRecovery]
 * @property {number} [throttleMs]
 */

/**
 * @param {HandledIncidentOptions} options
 * @returns {boolean}
 */
export function captureDebugBundleIncident({
    incidentKey,
    name = 'TaskTimeHandledIncident',
    message,
    error = undefined,
    context = undefined,
    throttleMs = 5 * 60 * 1000,
    trackRecovery,
}) {
    if (!isInitialized || !incidentKey || !message) {
        return false
    }

    if (!shouldCaptureHandledIncident(incidentKey, throttleMs)) {
        return false
    }

    const incidentError = new Error(message)
    incidentError.name = name

    if (error != null) {
        incidentError.cause = normalizeUnknownError(error, message)
    }

    attachIncidentMetadata(incidentError, {
        incidentKey,
        handled: true,
        context,
        originalError: error,
    })

    const failureRef = trackRecovery && recoveryId()
    const captured = safeCaptureException(incidentError, failureRef)
    if (captured && failureRef) trackRecovery(failureRef)
    return captured
}

/** A later success observed by the same operation owner in this tab. */
export function captureDebugBundleRecovery(failureRef, operation) {
    if (!isInitialized || !failureRef) return
    try {
        const attemptId = recoveryId()
        if (attemptId) debugBundle.captureRecovery({ failureRef, attemptId, operation, state: 'recovery_observed' })
    } catch {
        // A diagnostic failure cannot change the outcome of a successful retry.
    }
}
