import js from '@eslint/js'
import globals from 'globals'

export default [
  { ignores: ['node_modules'] },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      ...js.configs.recommended.rules,
    },
  },
  {
    files: ['src/**/*.js', 'api/**/*.js'],
    ignores: ['**/*.test.js'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.property.name=/^(status|sendStatus)$/][arguments.0.value>=400]',
          message: 'Throw an AppError instead. See backend/AGENTS.md, section 6.',
        },
      ],
      'no-console': ['error', { allow: ['log'] }],
    },
  },
  {
    files: ['src/errors/logError.js'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.test.js'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
]
