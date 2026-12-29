import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { FlatCompat } from '@eslint/eslintrc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'react/no-danger': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'MemberExpression[object.object.name="process"][object.property.name="env"][property.name=/^NEXT_PUBLIC_.*(SECRET|KEY|TOKEN|PASSWORD|PRIVATE)/i]',
          message:
            'Never expose secrets via NEXT_PUBLIC_ environment variables (Security Bible SB-9).',
        },
        {
          selector:
            'Literal[value=/^NEXT_PUBLIC_.*(SECRET|KEY|TOKEN|PASSWORD|PRIVATE)/i]',
          message:
            'Never reference secret NEXT_PUBLIC_ environment variable names in runtime code (Security Bible SB-9).',
        },
      ],
    },
  },
];

export default eslintConfig;
