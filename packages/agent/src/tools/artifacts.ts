import type { ArtifactStore } from '@hallway/storage';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Where screenshots go. The key is what Steps and Issues store. Phase 3 adds R2 behind the same idea. */
export interface ScreenshotSink {
  save(name: string, png: Buffer): Promise<string>;
}

export class DirScreenshotSink implements ScreenshotSink {
  constructor(private readonly dir: string) {}
  async save(name: string, png: Buffer): Promise<string> {
    const key = `screenshots/${name}`;
    const path = join(this.dir, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, png);
    return key;
  }
}

export class NullScreenshotSink implements ScreenshotSink {
  async save(name: string): Promise<string> {
    return `screenshots/${name}`;
  }
}

/** Screenshots go straight to an ArtifactStore (local folder or R2) under a run/persona prefix. */
export class StoreScreenshotSink implements ScreenshotSink {
  constructor(
    private readonly store: ArtifactStore,
    private readonly prefix: string,
  ) {}
  async save(name: string, png: Buffer): Promise<string> {
    const key = `${this.prefix}/screenshots/${name}`;
    await this.store.put(key, png, 'image/png');
    return key;
  }
}
