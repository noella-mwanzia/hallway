import globals from 'globals';
import { config } from '@hallway/config/eslint';

export default config({
  files: ['src/**/*.tsx'],
  languageOptions: { globals: { ...globals.browser } },
});
