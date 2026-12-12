import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditSplits } from './audit.mjs';

function row(id, split, group, input) {
  const sha256 = createHash('sha256').update(input).digest('hex');
  return { id, split, group, sha256 };
}

const rows = [
  row('A', 'train', 'capture-1', 'left'),
  row('B', 'train', 'capture-1', 'shared'),
  row('C', 'test', 'capture-2', 'shared'),
  row('D', 'test', 'capture-2', 'right'),
  row('E', 'test', 'capture-3', 'independent'),
];

test('one duplicate links both captures, including their distinct crops', () => {
  const expected = [['A', 'B', 'C', 'D']];
  assert.deepEqual(auditSplits(rows), expected);
  assert.deepEqual(auditSplits([...rows].reverse()), expected);
  assert.deepEqual(
    auditSplits(rows.map((r) => ({ ...r, split: 'train' }))),
    []
  );
});

test('a repeated group and a repeated digest form separate review sets', () => {
  const manifest = [
    row('B', 'test', 'one', 'detail'),
    row('A', 'train', 'one', 'full'),
    row('D', 'development', 'two', 'copy'),
    row('C', 'calibration', 'three', 'copy'),
  ];
  assert.deepEqual(auditSplits(manifest), [
    ['A', 'B'],
    ['C', 'D'],
  ]);
});

test('ambiguous identifiers and missing evidence reject the manifest', () => {
  assert.throws(() => auditSplits({}), /Expected an array/);
  for (const patch of [
    { id: 'B' },
    { group: ' ' },
    { sha256: 'xyz' },
    { split: 'tset' },
  ]) {
    assert.throws(
      () => auditSplits([...rows, { ...rows[0], id: 'F', ...patch }]),
      /Invalid row/
    );
  }
});

test('the CLI flags mixed groups and accepts a corrected split', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'split-audit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'manifest.json');
  const script = fileURLToPath(new URL('./audit.mjs', import.meta.url));
  for (const [manifest, expected] of [
    [rows, [['A', 'B', 'C', 'D']]],
    [
      rows.map((r) => (r.group === 'capture-2' ? { ...r, split: 'train' } : r)),
      [],
    ],
  ]) {
    writeFileSync(file, JSON.stringify(manifest));
    const run = spawnSync(process.execPath, [script, file], {
      encoding: 'utf8',
    });
    assert.equal(run.status, expected.length ? 1 : 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), expected);
  }
});
