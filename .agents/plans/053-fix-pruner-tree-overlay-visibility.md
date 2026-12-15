---
name: 053-fix-pruner-tree-overlay-visibility
description: Keep `/pruner tree` rows and Ctrl-O summary visible when the overlay height is capped.
steps:
  - phase: discovery
    steps:
      - "- [x] step 1: inspect tree browser rendering and `/pruner tree` overlay options"
      - "- [x] step 2: identify minimal scroll and overlay placement changes"
  - phase: implementation
    steps:
      - "- [x] step 1: add a tree viewport window that follows selection"
      - "- [x] step 2: render Ctrl-O summary overlay without dependence on full tree height"
  - phase: validation
    steps:
      - "- [x] step 1: add focused tests for scrolling and summary visibility behavior"
      - "- [x] step 2: run targeted tests/build checks and verify results"
---

# 053-fix-pruner-tree-overlay-visibility

## Phase 1 — Discovery
- [x] step 1: inspect tree browser rendering and `/pruner tree` overlay options
- [x] step 2: identify minimal scroll and overlay placement changes

## Phase 2 — Implementation
- [x] step 1: add a tree viewport window that follows selection
- [x] step 2: render Ctrl-O summary overlay without dependence on full tree height

## Phase 3 — Validation
- [x] step 1: add focused tests for scrolling and summary visibility behavior
- [x] step 2: run targeted tests/build checks and verify results
