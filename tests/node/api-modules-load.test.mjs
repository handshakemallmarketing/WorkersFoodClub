import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';

test('every API route loads and exports a handler', async () => {
  const dir = new URL('../../api/', import.meta.url);
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const module = await import(new URL(name, dir));
    assert.equal(typeof module.default, 'function', name);
  }
});
