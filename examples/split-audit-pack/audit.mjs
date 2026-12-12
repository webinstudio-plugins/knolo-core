import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const splits = new Set(['train', 'calibration', 'development', 'test']);
const isId = (value) =>
  typeof value === 'string' && value.length > 0 && value === value.trim();

export function auditSplits(rows) {
  if (!Array.isArray(rows)) throw new Error('Expected an array of records.');
  const parent = new Map();
  const groups = new Map();
  const digests = new Map();
  // Follow group and digest links transitively, shortening paths as we go.
  function root(id) {
    while (parent.get(id) !== id) {
      parent.set(id, parent.get(parent.get(id)));
      id = parent.get(id);
    }
    return id;
  }
  for (const [index, row] of rows.entries()) {
    const { id, split, group, sha256 } = row ?? {};
    if (
      !isId(id) ||
      parent.has(id) ||
      !isId(group) ||
      !splits.has(split) ||
      typeof sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(sha256)
    ) {
      throw new Error(`Invalid row at index ${index}`);
    }
    parent.set(id, id);
    for (const [seen, key] of [
      [groups, group],
      [digests, sha256],
    ]) {
      if (seen.has(key)) parent.set(root(id), root(seen.get(key)));
      else seen.set(key, id);
    }
  }

  const components = new Map();
  for (const { id, split } of rows) {
    const key = root(id);
    if (!components.has(key))
      components.set(key, { ids: [], splits: new Set() });
    const component = components.get(key);
    component.ids.push(id);
    component.splits.add(split);
  }
  return [...components.values()]
    .filter((component) => component.splits.size > 1)
    .map((component) => component.ids.sort())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.length !== 3)
    throw new Error('Usage: node audit.mjs manifest.json');
  const flagged = auditSplits(
    JSON.parse(readFileSync(process.argv[2], 'utf8'))
  );
  console.log(JSON.stringify(flagged));
  if (flagged.length) process.exitCode = 1;
}
