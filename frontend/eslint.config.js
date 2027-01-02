import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';
export default [
  { ignores:['dist/**','android/**','node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {...jsxA11y.flatConfigs.recommended,files:['src/**/*.{ts,tsx}']},
];
