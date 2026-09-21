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
  const headers: Record<string, string> = {
    'content-type': contentTypeFor(k),
    'cache-control': 'private, max-age=300',
    'accept-ranges': 'bytes',
  };
  // Range requests: browsers need them to seek in a video.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (range) {
    const size = data.length;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end)
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    return new Response(new Uint8Array(data.subarray(start, end + 1)), {
      status: 206,
      headers: {
        ...headers,
        'content-range': `bytes ${start}-${end}/${size}`,
        'content-length': String(end - start + 1),
      },
    });
  }
  return new Response(new Uint8Array(data), {
    headers: { ...headers, 'content-length': String(data.length) },
  });
}
