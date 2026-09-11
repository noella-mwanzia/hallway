import { contentTypeFor, LocalFsArtifactStore } from '@hallway/storage';
import { hallway } from '@/lib/hallway';

/** Serves local artifacts behind the store's signed URLs (R2 URLs go straight to R2). */
export async function GET(req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const { key } = await ctx.params;
  const { store } = await hallway();
  if (!(store instanceof LocalFsArtifactStore)) return new Response('Not found', { status: 404 });
  const url = new URL(req.url);
  const k = key.map(decodeURIComponent).join('/');
  if (!store.verify(k, Number(url.searchParams.get('exp')), url.searchParams.get('sig') ?? '')) {
    return new Response('Link expired or invalid', { status: 403 });
  }
  const data = await store.get(k);
  if (!data) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { 'content-type': contentTypeFor(k), 'cache-control': 'private, max-age=300' },
  });
}
