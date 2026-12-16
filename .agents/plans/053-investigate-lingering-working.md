---
name: 053-investigate-lingering-working
description: Determine whether agent-triggered pruning can leave Pi working after a final response.
steps:
  - phase: investigation
    steps:
      - "- [x] step 1: trace pruning delivery and Pi working-status lifecycle"
      - "- [x] step 2: reproduce relevant lifecycle behavior and report cause and limitations"
---

# 053-investigate-lingering-working

## Investigation
- [x] step 1: trace pruning delivery and Pi working-status lifecycle
- [x] step 2: reproduce relevant lifecycle behavior and report cause and limitations

Scope: investigation only; preserve unrelated working-tree files.

## Findings

- `index.ts:375` sends one hidden steer message per successful batch. `context_prune` uses this runtime path.
- Installed Pi 1.5.0 defaults to one-at-a-time steering. Local global settings do not override steeringMode. Local pruner settings use agentic-auto and per-turn batching, allowing several summaries per prune.
- The agent loop polls steering after each completed turn, including text-only final responses. Remaining summary messages therefore cause additional model requests before agent_end.
- Interactive mode clears Working on agent_end, not assistant message_end. setWorkingMessage(undefined) only resets the label; it neither starts nor stops the indicator.
- Controlled offline reproduction using the installed real Agent and a fake model/tool: enqueue three hidden summary messages during context_prune. Default mode produces four model calls (tool call plus three final answers), with queued messages remaining after the first two final answers. Mode all produces two model calls. Both eventually settle normally.
- Existing tests pass (26/26 via `mise exec -- npm test`) but stub sendMessage as a simple array append, so do not model steering queue continuation.

## Recommendation and limitations

Prefer non-triggering runtime delivery (`triggerTurn: false`, retaining safe end-of-turn insertion) on Pi versions supporting it. Add real-session lifecycle coverage to verify summary visibility on the next request, persistence, no extra model turns, and Working cleanup. Combining summaries into one steering message is a narrower compatibility alternative. Changing global steering mode is only a workaround and changes user-message behavior too.

This reproduces a concrete cause consistent with the observation, not the exact reported incident. A single-batch prune should not have leftover summary steering after its immediate next answer; persistent Working in that case requires event/session diagnostics. No production source or settings were changed.
