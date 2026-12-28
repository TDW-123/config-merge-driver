import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('CLI strategy resolves only conflicting values and preserves other edits', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'config-merge-strategy-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const baseFile = join(dir, 'base.json');
  const oursFile = join(dir, 'ours.json');
  const theirsFile = join(dir, 'theirs.json');
  const base = JSON.stringify({ nested: { choice: 'base', unchanged: 'same' }, oursEdit: 0, theirsEdit: 0 });
  const ours = JSON.stringify({ nested: { choice: 'ours', unchanged: 'same' }, oursEdit: 1, theirsEdit: 0 });
  const theirs = JSON.stringify({ nested: { choice: 'theirs', unchanged: 'same' }, oursEdit: 0, theirsEdit: 2 });
  writeFileSync(baseFile, base);
  writeFileSync(theirsFile, theirs);
  const run = (...options) => {
    writeFileSync(oursFile, ours);
    const result = spawnSync(process.execPath, ['dist/cli.mjs', baseFile, oursFile, theirsFile, 'config.json', ...options], { encoding: 'utf8' });
    return { ...result, merged: JSON.parse(readFileSync(oursFile, 'utf8')) };
  };

  for (const strategy of ['ours', 'theirs']) {
    await t.test(`--strategy ${strategy}`, () => {
      const result = run('--strategy', strategy);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(result.merged, { nested: { choice: strategy, unchanged: 'same' }, oursEdit: 1, theirsEdit: 2 });
    });
  }
  await t.test('without a strategy the conflict remains unresolved', () => {
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unresolved conflicts: nested\.choice/);
    assert.deepEqual(result.merged, { nested: { choice: 'ours', unchanged: 'same' }, oursEdit: 1, theirsEdit: 2 });
    const library = mergeConfig('config.json', base, ours, theirs);
    assert.equal(library.resolved, false);
    assert.deepEqual(library.conflicts, ['nested.choice']);
    assert.deepEqual(JSON.parse(library.content), result.merged);
  });
  await t.test('invalid strategy fails without changing the ours file', () => {
    const result = run('--strategy', 'invalid');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Expected --strategy ours or --strategy theirs/);
    assert.deepEqual(result.merged, JSON.parse(ours));
  });
  await t.test('strategy selects a deletion or competing edit', () => {
    writeFileSync(baseFile, '{"choice":"base","keep":1}');
    writeFileSync(theirsFile, '{"choice":"edited","keep":1}');
    for (const strategy of ['ours', 'theirs']) {
      writeFileSync(oursFile, '{"keep":1}');
      const result = spawnSync(process.execPath, ['dist/cli.mjs', baseFile, oursFile, theirsFile, 'config.json', '--strategy', strategy], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(readFileSync(oursFile, 'utf8')), strategy === 'ours' ? { keep: 1 } : { choice: 'edited', keep: 1 });
    }
  });
  await t.test('YAML strategy selects a deletion or competing edit', () => {
    writeFileSync(baseFile, 'choice: base\nkeep: same\n');
    writeFileSync(theirsFile, 'choice: edited\nkeep: same\n');
    for (const strategy of ['ours', 'theirs']) {
      writeFileSync(oursFile, 'keep: same\n');
      const result = spawnSync(process.execPath, ['dist/cli.mjs', baseFile, oursFile, theirsFile, 'config.yaml', '--strategy', strategy], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      const content = readFileSync(oursFile, 'utf8');
      assert.match(content, /^keep: same$/m);
      assert.doesNotMatch(content, /undefined/);
      if (strategy === 'ours') assert.doesNotMatch(content, /^choice:/m);
      else assert.match(content, /^choice: edited$/m);
    }
  });
});
