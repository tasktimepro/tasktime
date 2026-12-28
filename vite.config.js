import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'
import { readFileSync } from 'fs'
import { PUBLIC_STATIC_ROUTE_DENYLIST } from './src/config/publicRoutes.js'
import { syncWorkerCspPlugin } from './src/config/syncWorkerCsp.js'
import { publicSitePlugin } from './src/config/publicSitePlugin.js'
import { localDemoPlugin } from './src/config/localDemoPlugin.js'

const packageJson = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url))
)
const appBuildVersion = `${packageJson.version}-${Date.now()}`

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')

  return {
    esbuild: command === 'build' && mode === 'production'
      ? { pure: ['console.log', 'console.info', 'console.debug'] }
      : undefined,
    plugins: [
      syncWorkerCspPlugin(env.VITE_SYNC_WORKER_URL, {
        stripDevWorkerOrigins: command === 'build' && mode === 'production',
      }),
      publicSitePlugin(env.VITE_MARKETING_ORIGIN),
      localDemoPlugin(env.VITE_LOCAL_DEMO_MODE),
      react(),
      VitePWA({
        strategies: 'injectManifest',
        // The app owns service worker registration in src/utils/serviceWorkerRegistration.js
        // so the plugin must not inject its own registerSW.js script into production HTML.
        injectRegister: false,
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'favicon.ico', 'favicon-96x96.png', 'icons/*.png'],
        manifest: false, // Use our custom manifest.json in public/
        injectManifest: {
          injectionPoint: 'self.__WB_MANIFEST',
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        },
        workbox: {
          navigateFallbackDenylist: PUBLIC_STATIC_ROUTE_DENYLIST,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/api\.exchangerate-api\.com/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'exchange-rates-cache',
                expiration: {
                  maxEntries: 1,
                  maxAgeSeconds: 60 * 60 * 24, // 24 hours
                },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    define: {
      __APP_VERSION__: JSON.stringify(appBuildVersion),
    },
    server: {
      port: 5173,
      strictPort: true, // Exit if port is already in use instead of automatically trying the next available port
      host: 'localhost',
      watch: {
        ignored: ['**/coverage/**', '**/dist/**', '**/tasktime-site/**', '**/tasktime-infra/**'],
      },
      // Handle SPA routing - redirect all requests to index.html
      historyApiFallback: true
    },
    // Ensure preview server also handles SPA routing
    preview: {
      port: 4173,
      strictPort: true
    },
    build: {
      outDir: 'dist-app',
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Rollup's shared CommonJS helpers belong with React/vendor, not in
            // the lazy chart chunk (which would introduce a vendor/chart cycle).
            if (id.includes('commonjsHelpers')) return 'vendor';
            if (!id.includes('node_modules')) return undefined;

            // Keep the dashboard's optional chart and its exclusive dependencies
            // out of the app's startup vendor chunk. The PWA precaches this chunk.
            if (/\/node_modules\/(?:recharts|victory-vendor|d3-[^/]+|@reduxjs\/toolkit|@standard-schema\/utils|react-redux|redux(?:-thunk)?|reselect|immer|internmap|es-toolkit|eventemitter3|decimal\.js-light|tiny-invariant)\//.test(id)) return 'charts';

            // Precache validation separately to keep the shared vendor chunk
            // within the PWA's 2 MiB per-asset budget.
            if (id.includes('/node_modules/zod/')) return 'validation';

            if (id.includes('@radix-ui')) return 'radix';
            if (id.includes('lucide-react')) return 'icons';
            if (id.includes('date-fns')) return 'date-fns';
            if (id.includes('sonner')) return 'sonner';

            return 'vendor';
          }
        }
      }
    }
  }
})
