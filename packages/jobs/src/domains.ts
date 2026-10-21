import { resolveTxt } from 'node:dns/promises';
import type { Repo } from '@hallway/db';
import type { RunConfig } from '@hallway/shared';

/**
 * Domain verification (HW-602): a workspace may only send personas to domains it has proven it
 * controls. Proof is any one of:
 *   - DNS:  TXT record on `_hallway.<domain>` with the token
 *   - file: `https://<domain>/.well-known/hallway-verify.txt` containing the token
 *   - meta: `<meta name="hallway-verification" content="<token>">` on `https://<domain>/`
 */
export class DomainError extends Error {}

export interface VerifyDeps {
  resolveTxt?: (name: string) => Promise<string[][]>;
  fetch?: typeof fetch;
}

const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?)(:\d+)?$/i;
const hostOf = (pattern: string) => pattern.replace(/^\*\./, '').replace(/:\d+$/, '').toLowerCase();

export function isLocalTarget(pattern: string): boolean {
  return LOCAL.test(pattern.replace(/^\*\./, ''));
}

/** True if `host` is the verified domain or one of its subdomains. */
export function coveredBy(host: string, verified: readonly string[]): boolean {
  const h = hostOf(host);
  return verified.some((v) => h === v || h.endsWith(`.${v}`));
}

/**
 * Refuses a run unless its start URL and every allowlist entry are inside the workspace's
 * verified domains. Local targets (localhost) only when `allowLocal` (CLI and local development).
 */
export async function assertTargetsAllowed(
  repo: Repo,
  workspaceId: string,
  config: Pick<RunConfig, 'url' | 'allowlist'>,
  opts: { allowLocal?: boolean } = {},
): Promise<void> {
  const verified = await repo.verifiedDomains(workspaceId);
  const start = new URL(config.url);
  const targets = [
    start.port ? `${start.hostname}:${start.port}` : start.hostname,
    ...config.allowlist,
  ];
  const refused = targets.filter((t) =>
    isLocalTarget(t) ? !opts.allowLocal : !coveredBy(t, verified),
  );
  if (refused.length) {
    const local = refused.filter(isLocalTarget);
    throw new DomainError(
      local.length === refused.length
        ? `Local targets (${[...new Set(local)].join(', ')}) are only allowed for CLI runs.`
        : `Not a verified domain for this workspace: ${[...new Set(refused)].join(', ')}. Verify it under Settings → Domains first.`,
    );
  }
}

/** Checks the three proofs; marks the domain verified on the first that matches. */
export async function verifyDomain(
  repo: Repo,
  workspaceId: string,
  domain: string,
  deps: VerifyDeps = {},
): Promise<'dns' | 'file' | 'meta' | null> {
  const row = (await repo.listDomains(workspaceId)).find((d) => d.domain === domain);
  if (!row) throw new DomainError(`Add ${domain} first.`);
  const token = row.token;
  const lookup = deps.resolveTxt ?? resolveTxt;
  const get = deps.fetch ?? fetch;
  try {
    const records = await lookup(`_hallway.${domain}`);
    if (records.some((parts) => parts.join('').trim() === token)) {
      await repo.markDomainVerified(workspaceId, domain, 'dns');
      return 'dns';
    }
  } catch {
    // no record
  }
  try {
    const res = await get(`https://${domain}/.well-known/hallway-verify.txt`, {
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    });
    if (res.ok && (await res.text()).trim() === token) {
      await repo.markDomainVerified(workspaceId, domain, 'file');
      return 'file';
    }
  } catch {
    // unreachable
  }
  try {
    const res = await get(`https://${domain}/`, {
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    });
    const html = res.ok ? await res.text() : '';
    const m =
      /<meta[^>]+name=["']hallway-verification["'][^>]*content=["']([^"']+)["']/i.exec(html) ??
      /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']hallway-verification["']/i.exec(html);
    if (m?.[1] === token) {
      await repo.markDomainVerified(workspaceId, domain, 'meta');
      return 'meta';
    }
  } catch {
    // unreachable
  }
  return null;
}
