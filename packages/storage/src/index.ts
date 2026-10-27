import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import { AwsClient } from 'aws4fetch';

/**
 * Where screenshots, traces and videos live. Keys look like `runs/<runId>/<personaId>/trace.zip`.
 * Local stand-in by default (decision 011); R2 (S3-compatible) with ARTIFACT_STORE=r2.
 */
export interface ArtifactStore {
  readonly kind: 'local' | 'r2';
  put(key: string, data: Buffer | Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | undefined>;
  /** A URL a browser can read the object from until `expiresInSeconds` passes. */
  signedUrl(key: string, expiresInSeconds?: number): Promise<string>;
}

export class ArtifactKeyError extends Error {}

/** Keys are relative, slash-separated and can't climb out of their root. */
export function checkKey(key: string): string {
  const k = key.replace(/\\/g, '/');
  if (!k || k.startsWith('/') || k.split('/').some((p) => p === '..' || p === '' || p === '.')) {
    throw new ArtifactKeyError(`Bad artifact key "${key}".`);
  }
  return k;
}

export const contentTypeFor = (key: string) =>
  key.endsWith('.png')
    ? 'image/png'
    : key.endsWith('.zip')
      ? 'application/zip'
      : key.endsWith('.webm')
        ? 'video/webm'
        : key.endsWith('.json')
          ? 'application/json'
          : 'application/octet-stream';

/**
 * Files under a root folder. Signed URLs point at the web app (`baseUrl` + `/api/artifacts/<key>`)
 * with an expiry and an HMAC; `verifySignedPath` checks them when the request comes in.
 */
export class LocalFsArtifactStore implements ArtifactStore {
  readonly kind = 'local' as const;

  constructor(
    readonly root: string,
    private readonly secret: string,
    private readonly baseUrl = 'http://localhost:3000',
  ) {}

  private path(key: string): string {
    const p = normalize(join(this.root, checkKey(key)));
    if (!p.startsWith(normalize(this.root) + sep))
      throw new ArtifactKeyError(`Bad artifact key "${key}".`);
    return p;
  }

  async put(key: string, data: Buffer | Uint8Array, _contentType?: string): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data);
  }

  async get(key: string): Promise<Buffer | undefined> {
    const p = this.path(key);
    try {
      await stat(p);
      return await readFile(p);
    } catch {
      return undefined;
    }
  }

  async signedUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    const k = checkKey(key);
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    return `${this.baseUrl}/api/artifacts/${k}?exp=${exp}&sig=${sign(this.secret, k, exp)}`;
  }

  /** True if `sig` was made by this store for `key` and `exp` is still in the future. */
  verify(
    key: string,
    exp: number,
    sig: string,
    nowSeconds = Math.floor(Date.now() / 1000),
  ): boolean {
    let k: string;
    try {
      k = checkKey(key);
    } catch {
      return false;
    }
    if (!Number.isInteger(exp) || exp < nowSeconds) return false;
    const want = Buffer.from(sign(this.secret, k, exp));
    const got = Buffer.from(sig);
    return want.length === got.length && timingSafeEqual(want, got);
  }
}

function sign(secret: string, key: string, exp: number): string {
  return createHmac('sha256', secret).update(`${key}\n${exp}`).digest('base64url');
}

export interface R2Options {
  accountId?: string;
  /** Override for tests or other S3-compatible stores; defaults to the account's R2 endpoint. */
  endpoint?: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** Cloudflare R2 through its S3 API, signed with SigV4 (aws4fetch). */
export class R2ArtifactStore implements ArtifactStore {
  readonly kind = 'r2' as const;
  private readonly client: AwsClient;
  private readonly base: string;

  constructor(opts: R2Options) {
    if (!opts.endpoint && !opts.accountId)
      throw new Error('R2 needs R2_ACCOUNT_ID (or an endpoint).');
    this.client = new AwsClient({
      accessKeyId: opts.accessKeyId,
      secretAccessKey: opts.secretAccessKey,
      service: 's3',
      region: 'auto',
    });
    const endpoint = (
      opts.endpoint ?? `https://${opts.accountId}.r2.cloudflarestorage.com`
    ).replace(/\/$/, '');
    this.base = `${endpoint}/${opts.bucket}`;
  }

  private url(key: string): string {
    return `${this.base}/${checkKey(key).split('/').map(encodeURIComponent).join('/')}`;
  }

  async put(key: string, data: Buffer | Uint8Array, contentType: string): Promise<void> {
    const res = await this.client.fetch(this.url(key), {
      method: 'PUT',
      body: new Uint8Array(data),
      headers: { 'content-type': contentType },
    });
    if (!res.ok) throw new Error(`R2 put ${key} failed: HTTP ${res.status}`);
  }

  async get(key: string): Promise<Buffer | undefined> {
    const res = await this.client.fetch(this.url(key));
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error(`R2 get ${key} failed: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async signedUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    const u = new URL(this.url(key));
    u.searchParams.set('X-Amz-Expires', String(expiresInSeconds));
    const signed = await this.client.sign(u.href, { method: 'GET', aws: { signQuery: true } });
    return signed.url;
  }
}

/** Picks the store from the environment: ARTIFACT_STORE=local (default) or r2. */
export function artifactStoreFromEnv(env: NodeJS.ProcessEnv = process.env): ArtifactStore {
  if (env.ARTIFACT_STORE === 'r2') {
    const need = ['R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'].filter((k) => !env[k]);
    if (need.length) throw new Error(`ARTIFACT_STORE=r2 needs ${need.join(', ')}.`);
    return new R2ArtifactStore({
      bucket: env.R2_BUCKET!,
      accessKeyId: env.R2_ACCESS_KEY_ID!,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      ...(env.R2_ACCOUNT_ID ? { accountId: env.R2_ACCOUNT_ID } : {}),
      ...(env.R2_ENDPOINT ? { endpoint: env.R2_ENDPOINT } : {}),
    });
  }
  return new LocalFsArtifactStore(
    env.ARTIFACTS_DIR ?? '.hallway/artifacts',
    env.ARTIFACT_SIGNING_SECRET ?? defaultSigningSecret(env),
    env.HALLWAY_WEB_URL ?? 'http://localhost:3000',
  );
}

let processSecret: string | undefined;
/**
 * Without ARTIFACT_SIGNING_SECRET: a fixed secret in development (links survive restarts), but in
 * production a random one per process, so links can't be forged with a value from this repo.
 * Links then stop working after a restart; set the variable in production.
 */
function defaultSigningSecret(env: Record<string, string | undefined>): string {
  if (env.NODE_ENV !== 'production') return 'hallway-local-dev-secret';
  processSecret ??= randomBytes(32).toString('base64url');
  return processSecret;
}
