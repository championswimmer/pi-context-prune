---
name: 054-fix-prune-delivery-and-assess-upstream
description: Prevent summary delivery from extending agent runs and assess upstream rebase options.
steps:
  - phase: implementation
    steps:
      - "- [x] step 1: verify delivery API and implement non-triggering summaries"
      - "- [x] step 2: add lifecycle coverage and run checks"
  - phase: upstream
    steps:
      - "- [x] step 1: fetch upstream and assess divergence, conflicts, and recommendation"
---

# 054-fix-prune-delivery-and-assess-upstream

## Implementation
- [x] step 1: verify delivery API and implement non-triggering summaries
- [x] step 2: add lifecycle coverage and run checks

## Upstream
- [x] step 1: fetch upstream and assess divergence, conflicts, and recommendation

Do not rebase, commit, or push without further instruction. Preserve unrelated work.

## Results

- Runtime summaries now explicitly use `triggerTurn: false`; Pi appends these safely at turn end without consuming steering slots or forcing more answers.
- Added regression coverage to `scripts/test-rebase.mjs` using real Agent execution, AgentSession delivery/flush methods, and in-memory persistence. Three pruning batches yield exactly two requests (tool invocation plus final answer), all summaries are visible before the answer, summaries persist after the tool result, the run ends, no queue remains, and the pruning Working-label override resets. This does not render the TUI itself.
- Documentation and delivery type comments updated.
- `mise exec -- npm run check`: build, package check, and 27/27 tests passed. `git diff --check` passed.

## Upstream assessment

Fetched upstream/main: `a29cf3e`, release `v2.2.0` (`4935ed9`). Current committed branch has four fork-only commits; upstream has nine new commits including merges/docs.

New functionality:
- Forward sessionId through summarizer calls for OpenCode routing.
- Configurable footer status/cost visibility, opt-in Nerd Font icons, status tests and changelog.
- Upstream still sends summaries as steer without `triggerTurn: false`; retain our fix.

Non-mutating `git merge-tree --write-tree HEAD upstream/main` finds conflicts in README.md, index.ts, package.json, src/commands.ts, src/summarizer.ts. This approximates integration overlap for committed HEAD, not an exact replay of each rebase commit or the uncommitted fix.

Recommendation: rebase after checkpointing the current fix. Preserve threshold, bounded concurrency, progress, early oversized-summary abort, and non-triggering delivery. Carefully propagate upstream sessionId through the fork's bounded worker runner and sequential summarization path; retain the wildcard test command so both fork tests and upstream status tests execute. Re-run package checks and lifecycle/provider-routing/status tests after resolution. Existing unrelated untracked research/plans should not be included or overwritten. No rebase, commit, push, or installed-package update performed.
