import { config, LIVE_MODEL_FILE } from '@hallway/config/eslint';

export default config({
  // Rule 1: the one file allowed to import @anthropic-ai/sdk.
  files: [LIVE_MODEL_FILE],
  rules: { 'no-restricted-imports': 'off' },
});
