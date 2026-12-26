import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildStatement } from '../../scripts/migrate.mjs';

const sha = 'a'.repeat(64);
const dir = new URL('../../packages/durability/sql/', import.meta.url);

test('a file without its own transaction gets the record appended', () => {
  const s = buildStatement('CREATE TABLE t(a int);', '001_x.sql', sha);
  assert.match(s, /^CREATE TABLE t\(a int\);\n;INSERT INTO schema_migration\(filename, sha256\) VALUES \('001_x\.sql','a{64}'\);$/);
});
test('a PL/pgSQL BEGIN is not a transaction; the record goes after the file', () => {
  const text = fs.readFileSync(new URL('027_catalog_administration_v1.sql', dir), 'utf8');
  const s = buildStatement(text, '027_catalog_administration_v1.sql', sha);
  assert.ok(s.startsWith(text) && s.endsWith(';'));
});
test('a file with BEGIN; and COMMIT; records just before its COMMIT;', () => {
  const s = buildStatement('BEGIN;\nCREATE TABLE t(a int);\nCOMMIT;\n', '012_x.sql', sha);
  assert.match(s, /CREATE TABLE t\(a int\);\nINSERT INTO schema_migration\(filename, sha256\) VALUES \('012_x\.sql','a{64}'\);\nCOMMIT;\n$/);
});
test('every real migration file builds', () => {
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql'))) assert.doesNotThrow(() => buildStatement(fs.readFileSync(new URL(f, dir), 'utf8'), f, sha), f);
});
test('odd shapes and names are refused', () => {
  assert.throws(() => buildStatement('BEGIN;\nSELECT 1;\n', '1.sql', sha), /MIGRATION_TRANSACTION_SHAPE/);
  assert.throws(() => buildStatement('BEGIN;\nCOMMIT;\nBEGIN;\nCOMMIT;\n', '1.sql', sha), /MIGRATION_TRANSACTION_SHAPE/);
  assert.throws(() => buildStatement('SELECT 1;', "x'; DROP TABLE t; --.sql", sha), /MIGRATION_NAME_INVALID/);
  assert.throws(() => buildStatement('SELECT 1;', '1.sql', 'zz'), /MIGRATION_NAME_INVALID/);
});
