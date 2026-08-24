/**
 * Allowlist matching, shared by the browser guard (HW-101) and domain verification (HW-602).
 *
 * Patterns:
 *   `example.com`      exactly that host, any port
 *   `example.com:8080` that host and port
 *   `*.example.com`    any subdomain of example.com (not example.com itself)
 */
export function hostMatches(pattern: string, url: URL): boolean {
  const p = pattern.trim().toLowerCase();
  const [hostPattern, portPattern] = splitPort(p);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const port =
    url.port || (url.protocol === 'https:' ? '443' : url.protocol === 'http:' ? '80' : '');
  if (portPattern !== undefined && portPattern !== port) return false;
  if (hostPattern.startsWith('*.')) {
    const base = hostPattern.slice(2);
    return host.endsWith(`.${base}`);
  }
  return host === hostPattern;
}

function splitPort(p: string): [string, string | undefined] {
  const m = /^(.*):(\d{1,5})$/.exec(p);
  return m ? [m[1] ?? p, m[2]] : [p, undefined];
}

/** URL schemes that never leave the browser and are always allowed. */
const LOCAL_SCHEMES = new Set(['data:', 'blob:', 'about:', 'chrome-error:']);

export function isAllowed(allowlist: readonly string[], rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (LOCAL_SCHEMES.has(url.protocol)) return true;
  if (
    url.protocol !== 'http:' &&
    url.protocol !== 'https:' &&
    url.protocol !== 'ws:' &&
    url.protocol !== 'wss:'
  ) {
    return false;
  }
  return allowlist.some((p) => hostMatches(p, url));
}

/** Payment and checkout URLs, blocked by default even on allowlisted hosts. */
export const PAYMENT_URL_PATTERNS: readonly RegExp[] = [
  /\/(checkout|payments?|pay|billing|purchase|subscribe|subscription|cart\/checkout)(\/|$|\?)/i,
  /(^|\.)(stripe\.com|paypal\.com|checkout\.com|adyen\.com|braintreegateway\.com|klarna\.com)$/i,
];

export function isPaymentUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  return PAYMENT_URL_PATTERNS.some((re) => re.test(url.pathname) || re.test(url.hostname));
}

const LOOPBACK = ['localhost', '127.0.0.1'];

/** The default allowlist for a start URL: its host and port (loopback names count as one host). */
export function defaultAllowlist(startUrl: string): string[] {
  const u = new URL(startUrl);
  const hosts = LOOPBACK.includes(u.hostname) ? LOOPBACK : [u.hostname];
  return hosts.map((h) => (u.port ? `${h}:${u.port}` : h));
}
