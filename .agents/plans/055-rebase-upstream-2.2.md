---
name: 055-rebase-upstream-2.2
description: Checkpoint pruning fix, rebase onto upstream 2.2, validate preserved behavior, and push safely.
steps:
  - phase: checkpoint
    steps:
      - "- [x] step 1: commit pruning fix and create backup branch"
  - phase: integration
    steps:
      - "- [x] step 1: replay fork commits and reconcile upstream changes"
      - "- [x] step 2: verify routing, pruning lifecycle, thresholds, concurrency, status and abort behavior"
  - phase: delivery
    steps:
      - "- [x] step 1: commit integration adjustments and push with explicit lease"
---

# 055-rebase-upstream-2.2

## Checkpoint
- [x] step 1: commit pruning fix and create backup branch

## Integration
- [x] step 1: replay fork commits and reconcile upstream changes
- [x] step 2: verify routing, pruning lifecycle, thresholds, concurrency, status and abort behavior

## Delivery
- [x] step 1: commit integration adjustments and push with explicit lease

## Results

- Committed pruning delivery fix and created local backup `backup/pre-upstream-2.2-rebase` at `9b0657d`.
- Rebased five fork commits onto upstream/main `a29cf3e` (2.2.0). Reconciled README/settings lists, combined status output, summarizing footer formatting, package test selection, and provider signal/sessionId forwarding.
- Preserved raw-size guard, bounded workers, usage/progress callbacks, streaming size aborts, and non-triggering summaries.
- Updated test wiring for upstream status helpers; added explicit routing checks for worker and sequential paths and a combined status-command regression test.
- `mise exec -- npm run check` passes: build, package validation, 36/36 tests. `git diff --check` passes; upstream/main is an ancestor of HEAD.
- Pushed rebased integration `a7902ed` to origin/integrate/upstream-2.1-prune-features with an explicit expected-old-SHA lease; accepted as a forced update. No installed extension update or npm release performed.

Preserve unrelated untracked research files. Remote lease recorded before rebase: `2b8eb87baab345fdfb0c45b637105793230f0f4a` for origin/integrate/upstream-2.1-prune-features.
