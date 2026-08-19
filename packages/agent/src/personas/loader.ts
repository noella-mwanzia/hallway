import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { Persona } from '@hallway/shared';

/** The built-in persona folder, found by walking up from this file (works from src/ and dist/). */
export function builtinPersonaDir(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    const candidate = join(dir, 'personas');
    if (existsSync(join(dir, 'package.json')) && existsSync(candidate)) return candidate;
    dir = dirname(dir);
  }
  throw new Error('Could not find the built-in personas folder.');
}

export class PersonaFileError extends Error {}

/** Parses and validates one persona file (YAML or JSON). */
export function loadPersonaFile(path: string): Persona {
  let raw: unknown;
  try {
    raw = parse(readFileSync(path, 'utf8'));
  } catch (e) {
    throw new PersonaFileError(
      `${path}: not valid YAML (${e instanceof Error ? e.message : String(e)})`,
    );
  }
  const r = Persona.safeParse(raw);
  if (!r.success) {
    const problems = r.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new PersonaFileError(`${path}: not a valid persona:\n${problems}`);
  }
  return r.data;
}

export function listBuiltinPersonas(): Persona[] {
  const dir = builtinPersonaDir();
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => loadPersonaFile(join(dir, f)));
}

/** Loads a persona by built-in id (`keyboard-only`) or by file path (`./my-persona.yaml`). */
export function loadPersona(idOrPath: string): Persona {
  if (/[/\\]|\.ya?ml$|\.json$/.test(idOrPath)) return loadPersonaFile(resolve(idOrPath));
  const found = listBuiltinPersonas().find((p) => p.id === idOrPath);
  if (!found) {
    const ids = listBuiltinPersonas()
      .map((p) => p.id)
      .join(', ');
    throw new PersonaFileError(
      `No built-in persona "${idOrPath}". Built-in: ${ids}. Or pass a path to a .yaml file.`,
    );
  }
  return found;
}
