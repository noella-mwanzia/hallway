import type { NextConfig } from 'next';

// Server-only packages load at runtime from node_modules instead of being bundled: the workspace
// packages (built to dist by turbo first), the browser driver and PGlite's WASM.
const EXTERNAL =
  /^(@hallway\/(agent|db|eval|jobs|storage|shared)|playwright|playwright-core|@electric-sql\/pglite|postgres|@trigger\.dev\/.*)(\/.*)?$/;

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  webpack(cfg, { isServer }) {
    if (isServer) {
      const prev = cfg.externals ?? [];
      cfg.externals = [
        ...(Array.isArray(prev) ? prev : [prev]),
        ({ request }: { request?: string }, cb: (err?: Error | null, result?: string) => void) =>
          request && EXTERNAL.test(request) ? cb(null, `commonjs ${request}`) : cb(),
      ];
    }
    return cfg;
  },
};

export default config;
