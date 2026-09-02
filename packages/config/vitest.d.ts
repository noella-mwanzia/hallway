// Deliberately self-contained: importing Vitest's types here ties every package to whichever
// copy of Vite pnpm resolved for @hallway/config, and optional peers (tsx, yaml) make several.
export interface HallwayVitestOverrides {
  root?: string;
  test?: Record<string, unknown>;
  [key: string]: unknown;
}

export declare function hallwayVitest(overrides?: HallwayVitestOverrides): Record<string, unknown>;
