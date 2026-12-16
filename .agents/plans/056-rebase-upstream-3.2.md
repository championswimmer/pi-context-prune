---
name: 056-rebase-upstream-3.2
description: Replay fork features onto upstream 3.2.1 (settings-tui, batchExecution) preserving fork behavior.
steps:
  - phase: integration
    steps:
      - "- [x] step 1: back up local and remote integration branches"
      - "- [x] step 2: replay the 7 fork commits from origin/integrate/upstream-2.1-prune-features onto source/main (3.2.1)"
  - phase: validation
    steps:
      - "- [x] step 1: adapt fork regression tests to upstream module layout and Pi 1.8 session internals"
      - "- [x] step 2: run npm run check"
---

# Rebase onto upstream 3.2.1

Branch: `integrate/upstream-3.2-prune-features` on `source/main` (`3a9b6c8`, v3.2.1).
Backups: `backup/local-integrate-2.1-20261205`, `backup/remote-integrate-2.2-20261205`.

## Preserved fork behavior
- `minRawCharsToPrune` (default 700): tiny batches skipped before summarization; now a settings-tui integer field (any value ≥ 0, was presets 0/700/1000).
- `summarizerConcurrency` (default 4): caps upstream's `batchExecution: "parallel"`; serial runs one at a time. Integer 1–16 field, shown only in parallel mode; `/pruner concurrency [n]` kept.
- Streaming abort once summary text exceeds the batch's raw chars (per-batch controller).
- Runtime summary delivery with `triggerTurn: false` (no extra agent turns).
- Working-status message with completed/total batches.

## Accepted upstream behavior
- `/pruner now` follows `batchExecution` instead of always running sequentially.
- Settings via `pi-extension-settings-tui` (global + trusted project scopes), unified model+thinking picker.

## Verification
- `mise exec -- npm run check`: build, package check, 44 tests pass.
- `scripts/test-rebase.mjs` still bundles with esbuild for module stubbing; `esbuild` re-added as a devDependency for tests only.
- Mutation check: removing `triggerTurn: false` fails the delivery test.
- No live provider or interactive TUI check performed.
