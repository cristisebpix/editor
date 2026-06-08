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

## Known blocker before forking (read this)

The editor ships ~4,400 catalog items under
`apps/editor/public/items/**` (many `model.glb` files, largest ~46 MB). These
were committed into Git history, which makes the repo ~4.6 GB and causes
`git push` to fail to GitHub with `RPC failed; HTTP 500`.

No single file exceeds GitHub's 100 MB hard limit, so the issue is total push
size, not per-file size. Before the fork/subtree workflow can push to GitHub,
decide how to handle these assets. Options:

1. Git LFS - track `*.glb` (and large thumbnails) via LFS so Git stores
   pointers, not the binaries.
2. Stop tracking assets - host them on a CDN / object storage and `gitignore`
   `public/items/**` (the viewer already supports a CDN base URL via
   `NEXT_PUBLIC_ASSETS_CDN_URL`).
3. History cleanup - rewrite history to drop the large blobs (destructive;
   requires explicit confirmation and a force-push).

## Customizations already made (high level)

Tracked in this repo's commits `v1`/`v2`/`v3`. Notable local changes include the
build-menu redesign, viewer/header toolbar relocation, dev-startup
optimizations, and item-render/idle-load tweaks. Treat these as the "ours" side
when merging upstream.
