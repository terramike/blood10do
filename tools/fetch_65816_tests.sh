#!/usr/bin/env bash
# Fetch SingleStepTests/65816 at the pinned commit. The JSON corpus is not stored in git.
set -euo pipefail
SHA="307c63f5673c8c6b861c52f71ddb89212a227480"
DEST="${SST65816_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/blood10do/65816}"
mkdir -p "$DEST"
if [[ ! -d "$DEST/.git" ]]; then
  git clone --filter=blob:none https://github.com/SingleStepTests/65816.git "$DEST"
fi
git -C "$DEST" fetch --depth 1 origin "$SHA"
git -C "$DEST" checkout --force "$SHA"
echo "SingleStepTests/65816 at $SHA"
echo "v1 files: $(find "$DEST/v1" -name '*.json' | wc -l)"
echo "Set SST65816_DIR=$DEST/v1"
