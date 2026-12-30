import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { mergeConfig } from '../dist/index.mjs';

const require = createRequire(import.meta.url);

test('resolves non-conflicting JSON, i18n, YAML, and lockfile 3-way merges cleanly', () => {
  const base = JSON.stringify({ a: 1, b: 2 });
  const ours = JSON.stringify({ a: 1, b: 2, c: 3 });
  const theirs = JSON.stringify({ a: 10, b: 2, d: 4 });
  const res = mergeConfig('config.json', base, ours, theirs);
  assert.equal(res.resolved, true);
  assert.deepEqual(JSON.parse(res.content), { a: 10, b: 2, c: 3, d: 4 });

  const i18n = mergeConfig('locales/en.json', '{"b":"B"}', '{"b":"B","z":"Z"}', '{"a":"A","b":"B"}');
  assert.equal(i18n.resolved, true);
  assert.deepEqual(Object.keys(JSON.parse(i18n.content)), ['a', 'b', 'z']);

  const yaml = mergeConfig('app.yaml', 'host: localhost\nport: 3000', 'host: prod\nport: 3000', 'host: localhost\nport: 8080');
  assert.equal(yaml.resolved, true);
  assert.match(yaml.content, /host: prod/);
  assert.match(yaml.content, /port: 8080/);

  const lock = mergeConfig('package-lock.json', '{"packages":{"b":{}}}', '{"packages":{"b":{},"z":{}}}', '{"packages":{"a":{},"b":{}}}');
  assert.equal(lock.resolved, true);
  assert.deepEqual(Object.keys(JSON.parse(lock.content).packages), ['a', 'b', 'z']);
});

test('reports real conflicting key edits and supports CJS', () => {
  const cjs = require('../dist/index.cjs');
  const res = cjs.mergeConfig('data.json', '{"x":1}', '{"x":2}', '{"x":3}');
  assert.equal(res.resolved, false);
  assert.deepEqual(res.conflicts, ['x']);
});

test('keeps edits to the same key under different YAML parents separate', () => {
  const base = 'web:\n  config:\n    port: 80\nworker:\n  port: 90\n';
  const ours = base.replace('80', '81');
  const theirs = base.replace('90', '91');
  const result = mergeConfig('app.yml', base, ours, theirs);
  assert.equal(result.resolved, true);
  assert.equal(result.content, ours.replace('90', '91'));

  const conflict = mergeConfig('app.yml', base, ours, base.replace('80', '83'));
  assert.deepEqual(conflict.conflicts, ['web.config.port']);
  assert.equal(conflict.content, ours);
});

test('merges a YAML block list alongside other edits but not by index', () => {
  const base = 'job:\n  tasks:\n    - name: build\n      args:\n        - fast\n  timeout: 1\n';
  const ours = base.replace('fast', 'slow');
  const result = mergeConfig('job.yml', base, ours, base.replace('timeout: 1', 'timeout: 2'));
  assert.equal(result.resolved, true);
  assert.equal(result.content, ours.replace('timeout: 1', 'timeout: 2'));

  const conflict = mergeConfig('job.yml', base, ours, base.replace('fast', 'full'));
  assert.equal(conflict.resolved, false);
  assert.deepEqual(conflict.conflicts, ['job.tasks']);
  assert.equal(conflict.content, ours);
});

test('handles YAML sequence roots, indentless lists and mapping deletions', () => {
  const base = 'tags:\n- a\n- b\nsub:\n  x: 1\n  y: 2\n';
  const ours = base.replace('  x: 1\n', '');
  const theirs = base.replace('  y: 2\n', '').replace('- b', '- c');
  const result = mergeConfig('app.yaml', base, ours, theirs);
  assert.equal(result.resolved, true);
  assert.equal(result.content, 'tags:\n  - a\n  - c\nsub: {}\n');
  const root = mergeConfig('list.yml', '- a\n', '- a\n', '- b\n- c\n');
  assert.equal(root.content, '- b\n- c\n');
});

test('does not silently flatten inconsistent indentation or multiline scalars', () => {
  const ours = 'a: kept\n';
  for (const other of ['a:\n    b: 2\n  c: 3', 'a: |\n  line one\n  line two']) {
    const result = mergeConfig('file.yml', ours, ours, other);
    assert.equal(result.resolved, false);
    assert.equal(result.content, ours);
  }
});
