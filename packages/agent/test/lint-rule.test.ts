import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const eslint = new ESLint({ cwd });

async function lint(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result?.messages.filter((m) => m.ruleId === 'no-restricted-imports') ?? [];
}

describe('no-restricted-imports for @anthropic-ai/sdk (Rule 1)', () => {
  // The first lint loads the config and plugins: seconds on a cold CI runner.
  beforeAll(() => lint('export {};\n', 'src/warm-up.ts'), 60_000);

  it.each([
    "import Anthropic from '@anthropic-ai/sdk';",
    "import type { Message } from '@anthropic-ai/sdk/resources/messages';",
    "export { default } from '@anthropic-ai/sdk';",
  ])('fails outside live-model.ts: %s', async (code) => {
    const messages = await lint(`${code}\n`, 'src/agent/loop.ts');
    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toMatch(/Rule 1/);
  });

  it('allows it in src/model/live-model.ts only', async () => {
    expect(
      await lint(
        "import Anthropic from '@anthropic-ai/sdk';\nexport { Anthropic };\n",
        'src/model/live-model.ts',
      ),
    ).toEqual([]);
  });
});
