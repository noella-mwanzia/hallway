import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { BUGS_COOKIE, parseBugSpec, type BugId } from './bugs';
import { SESSION_COOKIE, userForSession, type User } from './store';

export async function activeBugs(): Promise<Set<BugId>> {
  const jar = await cookies();
  return parseBugSpec(jar.get(BUGS_COOKIE)?.value ?? process.env.BUGS);
}

export async function currentUser(): Promise<User | undefined> {
  const jar = await cookies();
  return userForSession(jar.get(SESSION_COOKIE)?.value);
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}
