---
name: 052-abort-oversized-streams
description: Stop runaway summarization as soon as streamed text exceeds the original raw tool outputs.
steps:
  - phase: discovery
    steps:
      - "- [x] step 1: inspect streaming, size rejection, cancellation, and usage accounting"
  - phase: implementation
    steps:
      - "- [x] step 1: add per-call size cancellation while preserving oversized skip and usage accounting"
      - "- [x] step 2: document early cancellation"
  - phase: validation
    steps:
      - "- [x] step 1: cover streaming boundaries, cancellation isolation, usage, and frontier behavior"
      - "- [x] step 2: run package checks and inspect diff"
  - phase: local installation and commit
    steps:
      - "- [x] step 1: verify Pi loads this checkout and rebuild the installed bundle"
      - "- [x] step 2: commit only the patch files on the current branch"
---
# 052-abort-oversized-streams

## Discovery
- [x] step 1: inspect streaming, size rejection, cancellation, and usage accounting

## Implementation
- [x] step 1: add per-call size cancellation while preserving oversized skip and usage accounting
- [x] step 2: document early cancellation

## Validation
- [x] step 1: cover streaming boundaries, cancellation isolation, usage, and frontier behavior
- [x] step 2: run package checks and inspect diff

Verification: `mise exec -- npm run check` passed; final `mise exec -- npm test` passed all 26 tests; `git diff --check` passed.

## Local installation and commit
- [x] step 1: verify Pi loads this checkout and rebuild the installed bundle
- [x] step 2: commit only the patch files on the current branch

`mise exec -- pi list` confirms the user-scoped local package resolves to this checkout. Rebuilt `dist/index.js` for local loading; existing Pi sessions need `/reload`. Commit on `integrate/upstream-2.1-prune-features`; no version bump or release requested.
