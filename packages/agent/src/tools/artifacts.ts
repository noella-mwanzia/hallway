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
