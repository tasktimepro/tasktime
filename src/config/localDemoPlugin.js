import { buildDemoWorkspaceBackup } from '../../scripts/generate-demo-data.mjs';

/**
 * Dev-only Vite middleware serving a freshly generated 12-month demo backup at
 * `/__dev/demo-workspace.json` when `VITE_LOCAL_DEMO_MODE=true`. Never runs in builds.
 */
export function localDemoPlugin(enabled) {
    return {
        name: 'tasktime-local-demo-data',
        apply: 'serve',
        configureServer(server) {
            if (enabled !== 'true') {
                return;
            }

            server.middlewares.use('/__dev/demo-workspace.json', (req, res, next) => {
                if (req.method !== 'GET') {
                    next();
                    return;
                }

                const payload = buildDemoWorkspaceBackup(new Date());
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.setHeader('Cache-Control', 'no-store');
                res.end(JSON.stringify(payload));
            });
        },
    };
}
