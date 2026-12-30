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
        {
          // `no-restricted-imports` below does not see dynamic imports.
          selector: 'ImportExpression[source.value=/^@huggingface/]',
          message: 'Call a model through src/llm/llm.js. See backend/AGENTS.md, section 7.',
        },
      ],
      'no-console': ['error', { allow: ['log'] }],
    },
  },
  {
    files: ['**/*.js'],
    ignores: ['src/llm/huggingFace.adapter.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@huggingface/*'],
              message: 'Call a model through src/llm/llm.js. See backend/AGENTS.md, section 7.',
            },
          ],
        },
      ],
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
