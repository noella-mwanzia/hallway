'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { BugId } from './bugs';

const BugsContext = createContext<ReadonlySet<string>>(new Set());

export function BugsProvider({ bugs, children }: { bugs: BugId[]; children: ReactNode }) {
  return <BugsContext.Provider value={new Set(bugs)}>{children}</BugsContext.Provider>;
}

export function useBug(id: BugId): boolean {
  return useContext(BugsContext).has(id);
}
