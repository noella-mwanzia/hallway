import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const PAGES = new URL('../fixtures/pages/', import.meta.url);

export interface FixtureServer {
  url: string;
  host: string;
  close(): Promise<void>;
}

/** Serves test/fixtures/pages/<name>.html at /<name>, plus /big (≈150 KB) for throttling tests. */
export async function startFixtureServer(): Promise<FixtureServer> {
  const server: Server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (path === '/redirect-out' || path === '/redirect-in' || path === '/redirect-hop') {
      const to =
        path === '/redirect-out'
          ? 'https://example.com/landed'
          : path === '/redirect-hop'
            ? '/redirect-out'
            : '/index';
      res.writeHead(302, { location: to });
      res.end();
      return;
    }
    if (path === '/big') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<!doctype html><title>Big</title><h1>Big page</h1><p>${'x'.repeat(150_000)}</p>`);
      return;
    }
    const name = path === '/' ? 'index' : path.slice(1);
    try {
      const html = readFileSync(new URL(`${name}.html`, PAGES), 'utf8');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch {
      res.writeHead(404, { 'content-type': 'text/html' });
      res.end('<!doctype html><title>404</title><h1>Not found</h1>');
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    host: `127.0.0.1:${port}`,
    close: () => new Promise((r) => server.close(() => r())),
  };
}
