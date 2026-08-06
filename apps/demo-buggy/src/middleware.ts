import { NextResponse, type NextRequest } from 'next/server';
import { BUGS_COOKIE, specFromQuery } from './lib/bugs';

/** `?clean=1` or `?bugs=<spec>` on any page sets the bug cookie, then reloads without the param. */
export function middleware(req: NextRequest) {
  const spec = specFromQuery(req.nextUrl.searchParams);
  if (spec === undefined) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.searchParams.delete('clean');
  url.searchParams.delete('bugs');
  const res = NextResponse.redirect(url);
  res.cookies.set(BUGS_COOKIE, spec, { path: '/', sameSite: 'lax' });
  return res;
}

export const config = { matcher: ['/((?!_next|favicon.ico).*)'] };
