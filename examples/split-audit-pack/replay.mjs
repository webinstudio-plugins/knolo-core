import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBox, exportBox } from '@knolo/box';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = fileURLToPath(new URL('.', import.meta.url));
const cli = join(here, '../../packages/cli/bin/knolo.mjs');
const mcp = join(here, '../../packages/mcp/bin/knolo-mcp.mjs');
const query = 'component quarantine';
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

function receipt(...args) {
  const run = spawnSync(process.execPath, [cli, 'receipt', ...args], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(run.stderr || run.stdout);
  return JSON.parse(run.stdout);
}

async function search(config) {
  const client = new Client({ name: 'split-review', version: '1.0.0' });
  async function call(name, args = {}) {
    const response = await client.callTool({ name, arguments: args });
    assert.ok(!response.isError, response.content[0]?.text);
    return response.structuredContent;
  }
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [mcp, '--config', config],
      })
    );
    assert.equal((await call('knolo_verify')).results[0].valid, true);
    const result = await call('knolo_search', { query, limit: 1 });
    assert.equal(result.hits.length, 1);
    const { objectId, stateRoot, imageId } = result.hits[0];
    const rule = await call('knolo_get', { imageId, stateRoot, objectId });
    assert.match(rule.content, /hold the entire connected set/);
    return { objectId, receiptId: result.receipts[0].receiptId };
  } finally {
    await client.close();
  }
}

function verify(dir, objectId) {
  const bundle = join(dir, 'rule.receipt.json');
  const image = join(dir, 'files.v5');
  const record = json(bundle).receipt;
  assert.equal(record.query, query);
  assert.equal('caller' in record, false);
  assert.deepEqual(record.queryResult.hits, [{ objectId, kind: 'chunk' }]);
  const check = receipt('verify', bundle, '--pack', image);
  assert.equal(check.ok, true);
  assert.equal(check.redactedCaller, true);
  assert.equal(check.decision, 'allow');
  assert.equal(check.integrity, 'record-and-replay');
  const cite = receipt('cite', bundle, '--pack', image);
  return { check, cite };
}

async function replay(temp, out) {
  const config = {
    output: join(temp, 'publisher'),
    grokHome: temp,
    agents: ['reviewer'],
    scopes: {
      files: { roots: [join(here, 'notes')] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  const { scopes } = await buildBox(config);
  const dir = join(temp, 'reader');
  const report = await exportBox({
    config,
    out: dir,
    scopes: ['files'],
    license: 'Apache-2.0',
  });
  assert.equal(report.ok, true, JSON.stringify(report.findings));
  assert.equal(report.images[0].chunks, 3);
  const { sha256, stateRoot } = scopes.files;
  const image = join(dir, 'files.v5');
  const policyPath = join(dir, 'policy.json');
  copyFileSync(join(config.output, 'policy.json'), policyPath);
  const mount = join(dir, 'mount.json');
  writeFileSync(
    mount,
    JSON.stringify({
      agentId: 'reviewer',
      auditDir: join(dir, 'audit'),
      mounts: [
        {
          id: 'files',
          path: image,
          sha256,
          stateRoot,
          policyPath,
          agents: ['reviewer'],
          principal: 'box:reader',
        },
      ],
    })
  );
  const { objectId, receiptId } = await search(mount);
  const bundle = join(dir, 'rule.receipt.json');
  receipt('export', receiptId, '--config', mount, '--redact', '--out', bundle);
  const result = verify(dir, objectId);
  const bytes = readFileSync(image);
  const tampered = join(temp, 'damaged.v5');
  const bad = Buffer.from(bytes);
  bad[bad.length - 1] ^= 1;
  writeFileSync(tampered, bad);
  assert.throws(
    () => receipt('verify', bundle, '--pack', tampered),
    /sha256|digest|mismatch/i
  );

  if (out) {
    mkdirSync(out);
    for (const name of ['files.v5', 'policy.json', 'rule.receipt.json']) {
      copyFileSync(join(dir, name), join(out, name));
    }
    writeFileSync(
      join(out, 'evidence.json'),
      JSON.stringify(result, null, 2) + '\n'
    );
  } else {
    const saved = join(here, 'verification');
    assert.deepEqual(bytes, readFileSync(join(saved, 'files.v5')));
    assert.deepEqual(json(policyPath), json(join(saved, 'policy.json')));
    assert.deepEqual(
      verify(saved, objectId),
      json(join(saved, 'evidence.json'))
    );
  }
  console.log(
    JSON.stringify(
      { sha256, stateRoot, objectId, receiptId, tamperRejected: true },
      null,
      2
    )
  );
}

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--out' || !args[1])) {
  throw new Error('Usage: node replay.mjs [--out NEW_DIRECTORY]');
}
const temp = mkdtempSync(join(tmpdir(), 'knolo-split-audit-'));
try {
  await replay(temp, args[1]);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
