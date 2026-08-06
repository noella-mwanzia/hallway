// Rule 1 (CONTRIBUTING.md): tests never reach the network. Loaded by every package's
// Vitest run through `hallwayVitest()`. Any outbound connection to a host that isn't local is
// refused AND recorded, and the test that tried fails in `afterEach`, even if it swallowed the error.
import net from 'node:net';
import { afterEach } from 'vitest';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0', '']);

export class NetworkBlockedError extends Error {
  constructor(target) {
    super(`Rule 1: tests may not reach the network. Blocked connection to ${target}.`);
    this.name = 'NetworkBlockedError';
  }
}

// Shared across test files in the same worker: the socket patch is installed once.
const violations = (globalThis.__hallwayNetworkViolations ??= []);

/** Returns and clears the recorded violations. Only the guard's own self-test should call this. */
export function takeNetworkViolations() {
  return violations.splice(0, violations.length);
}

export function isLocalHost(host) {
  if (host === undefined || host === null) return true;
  const h = String(host).toLowerCase();
  return LOCAL_HOSTS.has(h) || h.endsWith('.localhost') || h.startsWith('127.');
}

function block(target) {
  violations.push(target);
  return new NetworkBlockedError(target);
}

// 1. fetch (global undici): check the URL before anything is sent.
const realFetch = globalThis.fetch;
if (realFetch && !realFetch.__hallwayGuarded) {
  const guarded = async function (input, init) {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (!isLocalHost(url.hostname)) throw block(url.href);
    return realFetch(input, init);
  };
  guarded.__hallwayGuarded = true;
  globalThis.fetch = guarded;
}

// 2. Raw sockets: covers http, https, tls, undici dispatchers and SDK clients.
const proto = net.Socket.prototype;
if (!proto.connect.__hallwayGuarded) {
  const realConnect = proto.connect;
  const guardedConnect = function (...args) {
    const first = args[0];
    const opts = Array.isArray(first) ? first[0] : first;
    let host;
    let ipc = false;
    if (opts && typeof opts === 'object') {
      // http(s) passes the URL path in `path` too, so a unix socket is only `path` with no port/host.
      ipc = typeof opts.path === 'string' && opts.port === undefined && opts.host === undefined;
      host = opts.host ?? opts.hostname;
    } else if (typeof opts === 'string' && Number.isNaN(Number(opts))) {
      ipc = true; // connect('/tmp/socket')
    } else {
      host = typeof args[1] === 'string' ? args[1] : undefined;
    }
    if (!ipc && !isLocalHost(host)) {
      const err = block(`${host}`);
      setImmediate(() => this.destroy(err));
      return this;
    }
    return realConnect.apply(this, args);
  };
  guardedConnect.__hallwayGuarded = true;
  proto.connect = guardedConnect;
}

// 3. No test may run live, whatever the shell has exported.
delete process.env.HALLWAY_LIVE;
delete process.env.ANTHROPIC_API_KEY;

afterEach(() => {
  const seen = takeNetworkViolations();
  if (seen.length > 0) {
    throw new NetworkBlockedError(`${seen.join(', ')} (this test tried to reach the network)`);
  }
});
