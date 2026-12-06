---
name: release
description: Release pi-context-prune (major, minor, or patch) via GitHub Actions trusted publishing and git-cliff changelog automation by pushing semver tags — never manual npm publish. Use when asked to cut a major, minor, or patch release, bump and tag a version, or verify a release.
---

# Release

Never cut a release without explicit user authorization for that specific release. Preparing or validating (`npm run check`, `npm pack --dry-run`) or previewing release notes is always fine; bumping versions, pushing tags, creating GitHub Releases, or publishing is not.

## Strict rules

- **Never run `npm publish` locally.** All npm releases happen through `.github/workflows/release.yml` via npm OIDC trusted publishing when a semver tag (`vX.Y.Z` or `vX.Y.Z-*`) is pushed.
- **No `NPM_TOKEN` secret.** Do not add or expect an npm token in GitHub Secrets.
- **Never edit `CHANGELOG.md` by hand.** It is regenerated automatically on every stable tag push by `git-cliff`.
- **Never `--force` push, amend published commits, or move/delete a published tag.**

## Release model

- Workflow: `.github/workflows/release.yml`
- Triggers: `push` of tags matching `v[0-9]+.[0-9]+.[0-9]+` (publishes to npm `latest`) or `v[0-9]+.[0-9]+.[0-9]+-*` (publishes to npm `next` and marks the GitHub Release as prerelease).
- `publish` job checks:
  1. Tag version (`${GITHUB_REF_NAME#v}`) matches `package.json` `version`.
  2. Tagged commit is an ancestor of `origin/main`.
  3. Runs `npm ci --ignore-scripts` and `npm run check` (which runs `build`, `check:package`, and `test`).
  4. Publishes with `npm publish --access public --provenance --tag <latest|next>`.
- `release` job (`needs: publish`):
  1. Generates release notes for the pushed tag with `git-cliff` (`cliff.toml`).
  2. Creates (or updates if already present) the GitHub Release via `gh release create` / `gh release edit` so the changelog appears on the GitHub Releases page.
  3. For stable releases, regenerates `CHANGELOG.md` with `git-cliff` (`--ignore-tags "-"`) and commits it to `main` (`docs: update changelog [skip ci]`).
- Trusted publisher on npmjs.com: owner `championswimmer`, repo `pi-context-prune`, workflow `release.yml`, no environment, **"Allow npm publish"** enabled.

## Changelog format (`cliff.toml`)

- **Reverse chronological order**: newer releases appear at the top (`1.1.0` above `1.0.1` above `1.0.0`).
- **Heading levels by release type**:
  - Major (`X.0.0`): `## [X.0.0]` with `###` section headings
  - Minor (`X.Y.0`): `### [X.Y.0]` with `####` section headings
  - Patch (`X.Y.Z`, `Z > 0`): `#### [X.Y.Z]` with `#####` section headings
- **Commit grouping**: `feat` -> Added, `fix` -> Fixed, `perf` -> Performance, `refactor`/`revert` -> Changed, `docs` -> Documentation, `build` -> Build, other non-skipped commits -> Other. Skips `chore`, `ci`, `test`, `style`, release commits, changelog commits, and merge commits.

## Standard releases (`major`, `minor`, `patch`)

Confirm the bump type (`major`, `minor`, or `patch`) with the user if not explicitly stated.

1. **Sync and verify clean `main`**:
   ```sh
   git status --porcelain            # must be empty
   git fetch origin --tags && git checkout main && git pull --ff-only origin main
   ```
2. **Validate locally**:
   ```sh
   npm ci --ignore-scripts && npm run check && npm pack --dry-run --ignore-scripts
   ```
3. **(Optional) Preview release notes locally**:
   ```sh
   npx -y git-cliff --unreleased --tag vNEXT_VERSION --strip header
   ```
4. **Bump version, commit, tag, and push atomically** (replace `<major|minor|patch>`):
   ```sh
   npm version <major|minor|patch> -m "chore: release v%s"
   VERSION=$(node -p "require('./package.json').version")
   TAG="v$VERSION"
   SHA=$(git rev-parse HEAD)
   git push --atomic origin main "$TAG"
   ```
   (For a prerelease, e.g. `minor` RC, use `npm version premajor|preminor|prepatch --preid=rc -m "chore: release v%s"`. `node scripts/release.mjs <major|minor|patch>` also works as a shortcut for stable releases.)
5. **Watch the GitHub Actions release workflow**:
   ```sh
   gh run list --workflow release.yml --commit "$SHA" --event push --json databaseId,headBranch,status,url
   gh run watch <run-id> --exit-status
   ```
6. **Verify npm, GitHub Release, and sync `CHANGELOG.md`**:
   ```sh
   npm view "pi-context-prune@$VERSION" version --registry=https://registry.npmjs.org
   case "$VERSION" in *-*) DIST_TAG=next ;; *) DIST_TAG=latest ;; esac
   npm view pi-context-prune "dist-tags.$DIST_TAG" --registry=https://registry.npmjs.org
   gh release view "$TAG" --json url,tagName,isPrerelease
   git pull --ff-only origin main
   ```

## Failure handling

- Never guess or blindly re-bump after a failure. Inspect logs with `gh run view <run-id> --log-failed`, quote the failing command/stderr, and state what already completed (e.g., tag pushed to GitHub, npm publish failed).
- If `npm publish` fails with an authorization or `"staged only"` error, verify the npmjs.com Trusted Publisher matches `championswimmer/pi-context-prune` + `release.yml` + no environment + **"Allow npm publish"** ticked, then re-run the failed workflow run via `gh run rerun <run-id> --failed`.
