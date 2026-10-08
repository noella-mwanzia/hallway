import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { handleApi, type ApiDeps } from './api';

/** Serves the API from plain Node (tests, local use). The dashboard mounts the same handler. */
export async function serveApi(
  deps: Omit<ApiDeps, 'baseUrl'> & { baseUrl?: string },
  port = 0,
): Promise<{ url: string; server: Server; close(): Promise<void> }> {
  let base = deps.baseUrl ?? '';
  const server = createServer(async (req: IncomingMessage, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(`http://localhost${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      ...(body && req.method !== 'GET' ? { body } : {}),
    });
    const response = await handleApi(request, { ...deps, baseUrl: base });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  base ||= url;
  return { url, server, close: () => new Promise((r) => server.close(() => r())) };
}
