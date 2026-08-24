#!/usr/bin/env node
import { buildProgram } from './program';

buildProgram()
  .parseAsync(process.argv)
  .catch((e: unknown) => {
    process.stderr.write(`hallway: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  });
