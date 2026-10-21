import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC = [
  /^\/$/,
  /^\/login/,
  /^\/signup/,
  /^\/invite\//,
  /^\/api\//,
  /^\/terms/,
  /^\/docs/,
  /^\/landing/,
];

/** Pages need a session cookie (checked properly on the server); APIs check their own credentials. */
export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (PUBLIC.some((r) => r.test(path)) || req.cookies.has('hallway_session'))
    return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?next=${encodeURIComponent(path + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/((?!_next|favicon.ico).*)'] };
