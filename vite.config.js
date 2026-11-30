import { defineConfig } from 'vite';

// In local dev (`npm run dev`), serve /api/set from api/set.js so you don't need `vercel dev`.
// Put REBRICKABLE_KEY in a .env.local file (never committed).
export default defineConfig(({ mode }) => ({
  plugins: [{
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use('/api/scan', async (req, res) => {
        const { loadEnv } = await import('vite');
        Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
        const { default: handler } = await import('./api/scan.js');
        let raw = ''; for await (const c of req) raw += c;
        const shim = {
          status(c) { res.statusCode = c; return shim; },
          json(o) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); },
        };
        await handler({ method: req.method, body: raw, headers: req.headers }, shim);
      });
      server.middlewares.use('/api/set', async (req, res) => {
        const { loadEnv } = await import('vite');
        Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
        const { default: handler } = await import('./api/set.js');
        const url = new URL(req.url, 'http://x');
        const shim = {
          status(c) { res.statusCode = c; return shim; },
          setHeader: (k, v) => res.setHeader(k, v),
          json(o) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); },
        };
        await handler({ query: Object.fromEntries(url.searchParams), headers: req.headers }, shim);
      });
    },
  }],
}));
