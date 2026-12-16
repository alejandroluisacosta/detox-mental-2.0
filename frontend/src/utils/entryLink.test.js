import { describe, expect, test } from 'vitest';
import { entryHref } from './reflectionMonth.js';
import { entryIdFromHash } from './entryLink.js';

describe('entry links', () => {
  test('the journal history reads back the entry id a reflection link points to', () => {
    for (const id of ['e2', 'a0000000-0000-4000-8000-00000000000a', 'id with spaces/and#hash']) {
      const { hash } = new URL(entryHref(id), 'https://example.test');
      expect(entryIdFromHash(hash)).toBe(id);
    }
  });

  test('a hash that does not name an entry, or is malformed, names none', () => {
    for (const hash of ['', '#', '#entry-', '#compass', '#entry-%E0%A4%A']) {
      expect(entryIdFromHash(hash)).toBeNull();
    }
  });
});
