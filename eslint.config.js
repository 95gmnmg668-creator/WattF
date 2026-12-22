import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['dist', 'dist-preview', 'dist-voice', 'data', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended, ...ts.configs.recommended,
  { files: ['web/**/*.tsx'], ...hooks.configs.flat.recommended }
);
