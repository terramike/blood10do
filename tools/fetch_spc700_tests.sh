#!/usr/bin/env bash
# Fetch SingleStepTests/spc700 at the pinned commit. The JSON corpus is not stored in git.
set -euo pipefail
SHA="67d15f492b2740964abd4efd1229e0ec9c342228"
DEST="${SSTSPC700_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/blood10do/spc700}"
mkdir -p "$DEST"
if [[ ! -d "$DEST/.git" ]]; then
  git clone --filter=blob:none https://github.com/SingleStepTests/spc700.git "$DEST"
fi
git -C "$DEST" fetch --depth 1 origin "$SHA"
git -C "$DEST" checkout --force "$SHA"
echo "SingleStepTests/spc700 at $SHA"
echo "v1 files: $(find "$DEST/v1" -name '*.json' | wc -l)"
echo "Set SSTSPC700_DIR=$DEST/v1"
