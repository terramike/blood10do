#!/usr/bin/env bash
# Fetch undisbeliever/snes-test-roms at a pinned commit. ROMs are built locally
# and are not committed to blood10do.
set -euo pipefail
PIN="ac6ef8006809c0ff5dabc8ff137a4623967697fe"
DEST="${SNES_TEST_ROMS_DIR:-$HOME/.cache/blood10do/snes-test-roms}"
if [[ ! -d "$DEST/.git" ]]; then
  git clone https://github.com/undisbeliever/snes-test-roms.git "$DEST"
fi
git -C "$DEST" fetch --depth 1 origin "$PIN"
git -C "$DEST" checkout --detach "$PIN"
git -C "$DEST" submodule update --init bass-untech
echo "snes-test-roms $PIN at $DEST"
