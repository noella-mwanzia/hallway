import { NextResponse, type NextRequest } from 'next/server';
import { BUGS_COOKIE, specFromQuery } from './lib/bugs';

/**
 * `?clean=1` or `?bugs=<spec>` on any page sets the bug cookie for this browser.
 * No redirect: the new value is also passed to this request, so the page renders with it.
 * (A redirect would go through Next.js, which rewrites 127.0.0.1 to localhost and so would
 * take a persona off a 127.0.0.1 allowlist.)
 */
export function middleware(req: NextRequest) {
  const spec = specFromQuery(req.nextUrl.searchParams);
  if (spec === undefined) return NextResponse.next();
  req.cookies.set(BUGS_COOKIE, spec);
  const headers = new Headers(req.headers);
  headers.set('cookie', req.cookies.toString());
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set(BUGS_COOKIE, spec, { path: '/', sameSite: 'lax' });
  return res;
}

export const config = { matcher: ['/((?!_next|favicon.ico).*)'] };
