# Pascal Editor - Fork Notes

This folder (`frontend/pascal-editor`) is a customized copy of the open-source
Pascal editor. These notes record where it came from so you can pull upstream
updates later without losing your changes.

## Upstream

- Upstream repo: https://github.com/pascalorg/editor.git
- Upstream is public (no auth needed to `fetch`).
- Upstream HEAD at time of writing: `812b7306e8bc4bd6d8ac2efd59f5a9d74d0197e3`
- Latest upstream release tag at time of writing: `v0.9.0`

## Detected base version

Your copy is almost certainly based on upstream **v0.8.0**
(tag commit `60dbfcd3fe33c3a28125c64ec830dea64a28aaa7`).

Evidence:
- `packages/viewer/package.json` version is `0.8.0`.
- The peer/dep ranges across packages reference `^0.8.0`.
- Upstream tags available: v0.2.0 through v0.9.0.

This means there is roughly a **v0.8.0 -> v0.9.0 (and HEAD)** window of upstream
changes you can adopt once the fork is connected.

> Note: this is the best inference from package metadata. Confirm precisely by
> diffing a few source files against the `v0.8.0` tag when you set up the merge.

## How to verify the exact base later

```bash
# In a scratch clone of upstream (blobless = fast, no big assets):
git clone --filter=blob:none https://github.com/pascalorg/editor.git pascal-upstream
cd pascal-upstream
# Compare a representative source file against tags to find the closest match:
git --no-pager log --oneline v0.8.0..v0.9.0 -- packages/viewer/src
```

## Asset handling (RESOLVED)

The editor ships ~4,400 catalog items under `apps/editor/public/items/**`
(~4.6 GB of `model.glb` files). These had been committed only in the local-only
commits v2/v3 and made `git push` fail with `RPC failed; HTTP 500` (total push
size, not per-file - nothing exceeds GitHub's 100 MB limit).

Resolution applied:
- `public/items/` is now git-ignored (kept on disk for local dev, NOT tracked).
- Post-v1 work was squashed into a single clean commit on top of the already
  pushed `v1`, so `main` fast-forwarded to GitHub with no force-push.
- Full pre-fork history (with assets) is preserved locally in the
  `pre-fork-backup` tag, the `backup/pre-fork` branch, and the `C:\dev\3dhome`
  folder backup.

Production: serve `items` from a CDN / object storage via
`NEXT_PUBLIC_ASSETS_CDN_URL`. New clones of the repo/fork will NOT contain the
item assets - download them separately or point at the CDN for local dev.

## Fork setup (DONE)

- Fork: https://github.com/cristisebpix/editor
  - `main` = upstream `pascalorg/editor` (currently v0.9.0+).
  - `pascal-3dhome` = your customized, asset-free editor (seeded from this repo).
- This repo links the editor folder to the fork via git subtree:
  - Remote: `pascal-fork` -> https://github.com/cristisebpix/editor.git
  - Prefix: `frontend/pascal-editor` <-> fork branch `pascal-3dhome`.
- A ready merge workspace exists at `C:\dev\editor-fork`:
  - `origin` = your fork, `upstream` = pascalorg/editor (tags v0.7.0-v0.9.0 fetched).

## Update workflow

### A. Push your editor changes (3dhome -> fork)
Run from this repo root after committing editor changes:
```bash
git subtree push --prefix=frontend/pascal-editor pascal-fork pascal-3dhome
```

### B. Pull editor changes back (fork -> 3dhome)
The folder is linked via `subtree push` (split), not `subtree add --squash`
(the prefix already held untracked `node_modules`/`public/items`, which blocks
`subtree add`). The very first pull links the two histories; later pulls are
plain:
```bash
git fetch pascal-fork
# first time only (already done during setup):
git subtree pull --prefix=frontend/pascal-editor pascal-fork pascal-3dhome --allow-unrelated-histories
# every time after:
git subtree pull --prefix=frontend/pascal-editor pascal-fork pascal-3dhome
```

### C. Bring in upstream Pascal updates (the manual part)
Do this in the merge workspace, NOT in 3dhome:
```bash
cd C:\dev\editor-fork
git checkout pascal-3dhome
git merge upstream/main        # resolve conflicts (expect real conflicts: see note)
git push origin pascal-3dhome
```
Then pull into 3dhome with step B.

> Heads-up: your branch started from ~v0.8.0 without upstream history and
> upstream reorganized packages by v0.9.0, so the first `git merge upstream/main`
> will have substantial conflicts. For targeted updates, prefer cherry-picking
> specific upstream commits (`git cherry-pick <sha>`) instead of a full merge.
> The same workspace is how you integrate OTHER people's forks: add them as
> remotes and cherry-pick.

## Customizations already made (high level)

Tracked in this repo's commits `v1`/`v2`/`v3`. Notable local changes include the
build-menu redesign, viewer/header toolbar relocation, dev-startup
optimizations, and item-render/idle-load tweaks. Treat these as the "ours" side
when merging upstream.
