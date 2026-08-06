import { randomUUID } from 'node:crypto';

export interface User {
  email: string;
  name: string;
  password: string;
  workspace: string | null;
  emailNotifications: boolean;
}
export interface Task {
  id: string;
  owner: string;
  title: string;
  due: string;
  createdAt: string;
}

interface Store {
  users: Map<string, User>;
  sessions: Map<string, string>;
  tasks: Map<string, Task>;
}

/** Seed account (test credentials, documented in BUGS.md). */
export const SEED_USER = {
  email: 'demo@tasklet.test',
  password: 'tasklet-demo-1',
  name: 'Dana Demo',
};

function seed(): Store {
  const users = new Map<string, User>();
  users.set(SEED_USER.email, { ...SEED_USER, workspace: 'Demo', emailNotifications: true });
  const tasks = new Map<string, Task>();
  for (const [i, title] of [
    'Water the plants',
    'Book dentist appointment',
    'Reply to Sam',
  ].entries()) {
    const id = `seed-${i + 1}`;
    tasks.set(id, {
      id,
      owner: SEED_USER.email,
      title,
      due: `2026-12-0${i + 1}`,
      createdAt: new Date(0).toISOString(),
    });
  }
  return { users, sessions: new Map(), tasks };
}

// In-memory and per process. Survives dev hot reloads via globalThis.
const g = globalThis as unknown as { __tasklet?: Store };
export const store: Store = (g.__tasklet ??= seed());

export function resetStore(): void {
  const fresh = seed();
  store.users = fresh.users;
  store.sessions = fresh.sessions;
  store.tasks = fresh.tasks;
}

export const SESSION_COOKIE = 'tasklet_session';

export function createSession(email: string): string {
  const id = randomUUID();
  store.sessions.set(id, email);
  return id;
}

export function userForSession(id: string | undefined): User | undefined {
  const email = id ? store.sessions.get(id) : undefined;
  return email ? store.users.get(email) : undefined;
}

export function passwordProblems(password: string): string[] {
  const problems: string[] = [];
  if (password.length < 8) problems.push('at least 8 characters');
  if (!/\d/.test(password)) problems.push('at least one number');
  return problems;
}

export function newTaskId(): string {
  return randomUUID().slice(0, 8);
}
