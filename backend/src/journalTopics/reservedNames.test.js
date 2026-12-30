import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTopicName } from './parseTopicName.js';

test('Books and Podcasts names cannot be used for a Custom Topic, in either language or case', () => {
  for (const name of ['books', 'Books', 'libros', 'LIBROS', 'podcasts', 'Podcasts']) {
    assert.deepEqual(parseTopicName(name), { ok: false, messageKey: 'topicNameReserved' }, name);
  }
});
