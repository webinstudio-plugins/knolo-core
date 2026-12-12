# Split audit pack

A reviewer finds the same input in a training set and a test set. Which
other records should they hold back? This pack gives an agent three short
notes on grouping examples, following duplicate links, and reviewing the
result. A small offline checker applies that rule to a local manifest.

| Example | Split | Capture | Input bytes |
| ------- | ----- | ------- | ----------- |
| A       | train | 1       | left        |
| B       | train | 1       | shared      |
| C       | test  | 2       | shared      |
| D       | test  | 2       | right       |
| E       | test  | 3       | independent |

B and C contain identical bytes, linking captures 1 and 2. The checker returns
`[["A","B","C","D"]]`. E stays out of the review set. The
[rule](notes/quarantine.md) explains why both crops belong in the review.

## Check a manifest locally

Use Node 20 or later. From the repository root, run the synthetic example
and its tests with `node --test examples/split-audit-pack/audit.test.mjs`.
For your own data run `node examples/split-audit-pack/audit.mjs manifest.json`.
Supply a JSON array with one object per record.

| Field    | Meaning                                                 |
| -------- | ------------------------------------------------------- |
| `id`     | Unique, nonempty string identifying a record            |
| `group`  | String shared by examples derived from the same capture |
| `sha256` | Lowercase 64-character hex digest of the input bytes    |
| `split`  | `train`, `calibration`, `development`, or `test`        |

Exit code 0 means the report is empty. A mixed component produces an ID
list on stdout and exit code 1. Invalid data produces an error on stderr.
This check trusts the supplied groups and digests. It can miss near
duplicates. Keep the manifest local. Only the three files in [notes](notes)
go into the image.

## Verify the saved rule

The original notes, synthetic examples, code and image are licensed under
[Apache-2.0](../../LICENSE). Codex wrote and tested this example. The
[recorded verification and citation](verification/evidence.json) use the
redacted query `component quarantine`.

| Pin        | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| SHA-256    | `4e41cd443440a8d4435a5a99235f3a5bcdd5b9fd2c1b67eed0514f63de1382d8`        |
| State root | `sha256-f9c75253505110c7b7b772e610d68c1610014a6c37b2b5d1231af2c51a0720ce` |

After installing workspace dependencies, run these commands from the root.

```bash
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/split-audit-pack/replay.mjs
```

Replay builds and exports the notes in a temporary directory. A separate
MCP process mounts the exported copy, verifies the pin, searches and reads
the rule. The CLI exports a fresh redacted receipt, verifies it, cites it
and rejects a one-byte change to the image. Replay also checks the saved
image byte for byte and compares both saved CLI outputs. To keep a fresh
bundle, append `--out NEW_DIRECTORY`. Each run has its own receipt ID.

For the saved evidence alone, run the CLI from this directory.

```bash
node ../../packages/cli/bin/knolo.mjs receipt verify verification/rule.receipt.json --pack verification/files.v5
node ../../packages/cli/bin/knolo.mjs receipt cite verification/rule.receipt.json --pack verification/files.v5
```

The receipt establishes which rule the reader retrieved and whether the
policy allowed it. The checker and the source manifest determine which
records need review. A receipt cannot certify a dataset as leakage-free.
