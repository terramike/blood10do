#!/usr/bin/env bash
# Assemble selected Zlib test ROMs and record framebuffer hashes.
# This is a sample run, not a cycle-accuracy claim.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
dest="${SNES_TEST_ROMS_DIR:-$HOME/.cache/blood10do/snes-test-roms}"
"$root/tools/fetch_snes_test_roms.sh"
if ! python3 -c "import PIL" >/dev/null 2>&1; then
  echo "Pillow is required to build snes-test-roms resources." >&2
  exit 1
fi
make -C "$dest" directories
make -C "$dest" resources
bass="$dest/bass-untech/bass/out/bass-untech"
assemble() {
  local src="$1" out="$2"
  mkdir -p "$(dirname "$out")"
  "$bass" -strict -o "$out" "$src"
  python3 "$dest/tools/write-sfc-checksum.py" --lorom "$out"
}
assemble "$dest/src/examples/textbuffer-hello-world.asm" "$dest/bin/examples/textbuffer-hello-world.sfc"
assemble "$dest/src/examples/vram-writes-without-dma.asm" "$dest/bin/examples/vram-writes-without-dma.sfc"
assemble "$dest/src/examples/hdma-to-cgram.asm" "$dest/bin/examples/hdma-to-cgram.sfc"
assemble "$dest/src/hardware-tests/inidisp_brightness_0.asm" "$dest/bin/hardware-tests/inidisp_brightness_0.sfc"
mkdir -p "$root/build/golden"
for rom in \
  "$dest/bin/examples/textbuffer-hello-world.sfc" \
  "$dest/bin/examples/vram-writes-without-dma.sfc" \
  "$dest/bin/examples/hdma-to-cgram.sfc" \
  "$dest/bin/hardware-tests/inidisp_brightness_0.sfc"
do
  name="$(basename "$rom" .sfc)"
  node "$root/tools/run_rom_frames.mjs" "$rom" 12 0 "$root/build/golden/${name}.ppm"
done
