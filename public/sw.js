import { matchesPublicStaticRoute } from '../src/config/publicRoutes.js';

const BUILD_ASSETS = self.__WB_MANIFEST || [];

function computeBuildCacheVersion(entries) {
    if (!Array.isArray(entries) || entries.length === 0) {
        return 'tasktime-cache-v6';
    }

    const signature = entries
        .map((entry) => (typeof entry === 'string' ? entry : `${entry?.url || ''}:${entry?.revision || ''}`))
        .sort()
        .join('|');
    let hash = 2166136261;

    for (let index = 0; index < signature.length; index += 1) {
        hash ^= signature.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }

    return `tasktime-cache-v6-${(hash >>> 0).toString(16)}`;
}

const CACHE_NAME = computeBuildCacheVersion(BUILD_ASSETS);
const APP_SHELL = [
    '/',
    '/index.html',
    '/manifest.json',
    '/favicon.svg',
    '/favicon-32x32.png',
    '/favicon-16x16.png',
    '/favicon-96x96.png',
    '/favicon.ico',
    '/icons/apple-touch-icon.png',
    '/icons/web-app-manifest-192x192.png',
    '/icons/web-app-manifest-512x512.png'
];

function getPrecacheUrls() {
    const precacheUrls = BUILD_ASSETS.map((entry) => {
        if (typeof entry === 'string') {
            return entry;
        }

        return entry?.url;
    }).filter(Boolean);

    const normalizeUrl = (value) => {
        if (typeof value !== 'string' || value.length === 0) {
            return null;
        }

        if (value.startsWith('http://') || value.startsWith('https://')) {
            return value;
        }

        return value.startsWith('/') ? value : `/${value}`;
    };

    return Array.from(
        new Set(
            [...APP_SHELL, ...precacheUrls]
                .map(normalizeUrl)
                .filter(Boolean)
        )
    );
}

function getRequestUrl(request) {
    if (typeof request?.url !== 'string' || request.url.length === 0) {
        return null;
    }

    return new URL(request.url, self.location?.origin ?? 'http://localhost');
}

function cacheResponse(cacheKey, response) {
    if (!response || response.status !== 200) {
        return Promise.resolve();
    }

    return caches.open(CACHE_NAME)
        .then((cache) => cache.put(cacheKey, response.clone()))
        .catch(() => undefined);
}

function createOfflineNavigationResponse() {
    return new Response('Offline', {
        status: 503,
        statusText: 'Offline',
        headers: {
            'Content-Type': 'text/plain; charset=utf-8',
        },
    });
}

function getNavigationFallbackResponse() {
    return caches.match('/index.html')
        .then((cachedResponse) => cachedResponse || createOfflineNavigationResponse())
        .catch(() => createOfflineNavigationResponse());
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(getPrecacheUrls()))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys.map((key) => (key === CACHE_NAME ? null : caches.delete(key)))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', (event) => {
    if (event?.data?.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

function getNotificationUrl(data) {
    if (data && typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//')) {
        try {
            const baseOrigin = self.location?.origin || 'http://localhost';
            const resolved = new URL(data.url, baseOrigin);

            if (resolved.origin === baseOrigin) {
                return `${resolved.pathname}${resolved.search}${resolved.hash}`;
            }
        } catch {
            return '/?notification=reminder';
        }
    }

    return '/?notification=reminder';
}

function getPushNotificationData(event) {
    if (!event.data) {
        return {};
    }

    try {
        return event.data.json();
    } catch {
        return {};
    }
}

self.addEventListener('push', (event) => {
    const data = getPushNotificationData(event);
    const title = typeof data.title === 'string' ? data.title : 'TaskTime Pro';
    const body = typeof data.body === 'string' ? data.body : 'TaskTime Pro has a reminder for you.';

    event.waitUntil(
        self.registration.showNotification(title, {
            body,
            tag: 'tasktime-reminder',
            renotify: false,
            data: {
                url: getNotificationUrl(data),
            },
            icon: '/icons/web-app-manifest-192x192.png',
            badge: '/favicon-96x96.png',
        })
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();

    const targetUrl = new URL(
        getNotificationUrl(event.notification?.data),
        self.location.origin
    ).href;

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true })
            .then((clients) => {
                const appClient = clients.find((client) => {
                    try {
                        return new URL(client.url).origin === self.location.origin;
                    } catch {
                        return false;
                    }
                });

                if (appClient) {
                    if ('navigate' in appClient) {
                        return appClient.navigate(targetUrl).then(() => appClient.focus());
                    }

                    return appClient.focus();
                }

                return self.clients.openWindow(targetUrl);
            })
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const requestUrl = getRequestUrl(request);
    const appOrigin = typeof self.location?.origin === 'string' ? self.location.origin : requestUrl?.origin;

    if (request.method !== 'GET') {
        return;
    }

    // Cache only same-origin app-shell/assets. Worker auth/proxy requests and
    // direct Google Drive/Dropbox traffic must remain network-only so credentials and
    // synced content can never enter Cache Storage.
    if (requestUrl && appOrigin && requestUrl.origin !== appOrigin) {
        return;
    }

    // Keep public static pages outside the app shell cache/fallback behavior.
    if (
        requestUrl
        && appOrigin
        && requestUrl.origin === appOrigin
        && matchesPublicStaticRoute(requestUrl.pathname)
    ) {
        return;
    }

    // Navigation requests: network-first, fallback to cache
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    event.waitUntil(cacheResponse('/index.html', response));
                    return response;
                })
                .catch(() => getNavigationFallbackResponse())
        );
        return;
    }

    // Public build assets are invariant by Origin. Module requests can carry
    // Origin while install-time precaching does not (notably with Vary: Origin).
    // Keep normal Vary matching for every request outside the build manifest.
    const isBuildAsset = requestUrl?.pathname.startsWith('/assets/') && BUILD_ASSETS.some((entry) => {
        const url = typeof entry === 'string' ? entry : entry?.url;
        return url && new URL(url, self.location.origin).href === requestUrl.href;
    });

    // Static assets: cache-first; immutable hashed build assets do not need background refetching
    event.respondWith(
        caches.match(request, isBuildAsset ? { ignoreVary: true } : undefined).then((cachedResponse) => {
            if (cachedResponse) {
                if (!isBuildAsset) {
                    event.waitUntil(
                        fetch(request)
                            .then((response) => cacheResponse(request, response))
                            .catch(() => undefined)
                    );
                }
                return cachedResponse;
            }

            return fetch(request)
                .then((response) => {
                    event.waitUntil(cacheResponse(request, response));
                    return response;
                })
                .catch(() => createOfflineNavigationResponse());
        })
    );
});

const notifyClients = async () => {
    const clients = await self.clients.matchAll({ includeUncontrolled: true });
    for (const client of clients) {
        client.postMessage({ type: 'BACKGROUND_SYNC_TRIGGER' });
    }
};

self.addEventListener('sync', (event) => {
    if (event.tag === 'tasktime-sync') {
        event.waitUntil(notifyClients());
    }
});

self.addEventListener('periodicsync', (event) => {
    if (event.tag === 'tasktime-periodic-sync') {
        event.waitUntil(notifyClients());
    }
});
