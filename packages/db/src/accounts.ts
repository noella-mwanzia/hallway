import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { HallwayDb } from './client';
import {
  invites,
  memberships,
  sessions,
  users,
  workspaces,
  type UserRow,
  type WorkspaceRow,
} from './schema';

/**
 * Accounts and workspaces (HW-601, decision 019): scrypt password hashes, server-side sessions
 * (the cookie holds a random token; only its hash is stored, so sessions can be revoked), and
 * invites by single-use link. Everything a page or API call reads is scoped to the session's
 * workspace.
 */
export class AccountError extends Error {}

const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex');
const SESSION_DAYS = 14;

/** Sign-in throttling: this many wrong passwords per email, then a pause until the window ends. */
export const MAX_FAILED_SIGN_INS = 10;
export const SIGN_IN_WINDOW_MS = 15 * 60_000;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const got = scryptSync(password, Buffer.from(salt, 'hex'), 64);
  const want = Buffer.from(hash, 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
}

export interface SessionInfo {
  user: Pick<UserRow, 'id' | 'email' | 'name'>;
  workspace: WorkspaceRow;
  role: 'owner' | 'member';
}

export class Accounts {
  constructor(private readonly db: HallwayDb) {}

  /** New user with their own workspace; returns a session token for the cookie. */
  async signUp(input: {
    email: string;
    name: string;
    password: string;
    workspaceName?: string;
  }): Promise<{ token: string; userId: string; workspaceId: string }> {
    const email = input.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
      throw new AccountError('Enter a valid email address.');
    if (input.password.length < 10)
      throw new AccountError('Use a password of at least 10 characters.');
    if (!input.name.trim()) throw new AccountError('Enter your name.');
    const [exists] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email));
    if (exists) throw new AccountError('An account with that email already exists.');
    const [user] = await this.db
      .insert(users)
      .values({ email, name: input.name.trim(), passwordHash: hashPassword(input.password) })
      .returning();
    const ws = await this.createWorkspace(
      input.workspaceName?.trim() || `${input.name.trim()}'s workspace`,
      user!.id,
    );
    return {
      token: await this.createSession(user!.id, ws.id),
      userId: user!.id,
      workspaceId: ws.id,
    };
  }

  async createWorkspace(name: string, ownerId: string): Promise<WorkspaceRow> {
    const id = `ws_${randomBytes(8).toString('hex')}`;
    const [ws] = await this.db.insert(workspaces).values({ id, name }).returning();
    await this.db.insert(memberships).values({ userId: ownerId, workspaceId: id, role: 'owner' });
    return ws!;
  }

  /** Failed sign-ins per email in the current window (per process; see the security review). */
  private readonly failures = new Map<string, { count: number; since: number }>();

  async signIn(emailRaw: string, password: string): Promise<string> {
    const email = emailRaw.trim().toLowerCase();
    const now = Date.now();
    const f = this.failures.get(email);
    if (f && now - f.since > SIGN_IN_WINDOW_MS) this.failures.delete(email);
    const current = this.failures.get(email);
    if (current && current.count >= MAX_FAILED_SIGN_INS) {
      const minutes = Math.ceil((current.since + SIGN_IN_WINDOW_MS - now) / 60_000);
      throw new AccountError(
        `Too many wrong passwords for this email. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      );
    }
    const [user] = await this.db.select().from(users).where(eq(users.email, email));
    // Same message either way, and always do the hashing work.
    const ok = user
      ? verifyPassword(password, user.passwordHash)
      : (verifyPassword(password, hashPassword('x')), false);
    if (!user || !ok) {
      const prev = this.failures.get(email);
      this.failures.set(email, { count: (prev?.count ?? 0) + 1, since: prev?.since ?? now });
      throw new AccountError('Wrong email or password.');
    }
    this.failures.delete(email);
    const [m] = await this.db.select().from(memberships).where(eq(memberships.userId, user.id));
    if (!m) throw new AccountError('This account has no workspace.');
    return this.createSession(user.id, m.workspaceId);
  }

  async createSession(userId: string, workspaceId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.insert(sessions).values({
      tokenHash: tokenHash(token),
      userId,
      workspaceId,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
    });
    return token;
  }

  async session(token: string | undefined): Promise<SessionInfo | undefined> {
    if (!token) return undefined;
    const [row] = await this.db
      .select({ s: sessions, u: users, w: workspaces, m: memberships })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .innerJoin(workspaces, eq(workspaces.id, sessions.workspaceId))
      .innerJoin(
        memberships,
        and(
          eq(memberships.userId, sessions.userId),
          eq(memberships.workspaceId, sessions.workspaceId),
        ),
      )
      .where(and(eq(sessions.tokenHash, tokenHash(token)), gt(sessions.expiresAt, new Date())));
    if (!row) return undefined;
    return {
      user: { id: row.u.id, email: row.u.email, name: row.u.name },
      workspace: row.w,
      role: row.m.role,
    };
  }

  async signOut(token: string) {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, tokenHash(token)));
  }

  /** Switch the session to another workspace the user belongs to. */
  async switchWorkspace(token: string, workspaceId: string) {
    const s = await this.session(token);
    if (!s) throw new AccountError('Not signed in.');
    const [m] = await this.db
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, s.user.id), eq(memberships.workspaceId, workspaceId)));
    if (!m) throw new AccountError('Not a member of that workspace.');
    await this.db
      .update(sessions)
      .set({ workspaceId })
      .where(eq(sessions.tokenHash, tokenHash(token)));
  }

  workspacesOf(userId: string) {
    return this.db
      .select({ id: workspaces.id, name: workspaces.name, role: memberships.role })
      .from(memberships)
      .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
      .where(eq(memberships.userId, userId));
  }

  members(workspaceId: string) {
    return this.db
      .select({ id: users.id, email: users.email, name: users.name, role: memberships.role })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.workspaceId, workspaceId));
  }

  /** A single-use invite link token (7 days). Only its hash is stored. */
  async invite(workspaceId: string, email: string, invitedBy: string): Promise<string> {
    const token = randomBytes(24).toString('base64url');
    await this.db.insert(invites).values({
      tokenHash: tokenHash(token),
      workspaceId,
      email: email.trim().toLowerCase(),
      invitedBy,
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    });
    return token;
  }

  /** Joins the invite's workspace; the signed-in user's email must match the invite. */
  async acceptInvite(token: string, userId: string): Promise<string> {
    const [inv] = await this.db
      .select()
      .from(invites)
      .where(
        and(
          eq(invites.tokenHash, tokenHash(token)),
          isNull(invites.acceptedAt),
          gt(invites.expiresAt, new Date()),
        ),
      );
    if (!inv) throw new AccountError('This invite link is invalid, used or expired.');
    const [u] = await this.db.select().from(users).where(eq(users.id, userId));
    if (!u || u.email !== inv.email)
      throw new AccountError('This invite is for a different email address.');
    await this.db
      .insert(memberships)
      .values({ userId, workspaceId: inv.workspaceId, role: 'member' })
      .onConflictDoNothing();
    await this.db
      .update(invites)
      .set({ acceptedAt: new Date() })
      .where(eq(invites.tokenHash, inv.tokenHash));
    return inv.workspaceId;
  }

  async getWorkspace(id: string) {
    const [w] = await this.db.select().from(workspaces).where(eq(workspaces.id, id));
    return w;
  }
}
