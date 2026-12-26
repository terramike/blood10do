#!/usr/bin/env bash
# Build the wasm module, copy it next to the static host, and pack dist/.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

export PATH="${HOME}/.blood/bin:${PATH}"
export BLOOD_CC="${BLOOD_CC:-$(command -v clang || command -v clang-18 || true)}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$(command -v wasm-ld || command -v wasm-ld-18 || true)}"

if ! command -v blood >/dev/null 2>&1; then
  echo "blood is not on PATH. Install Blood 0.0.23." >&2
  exit 1
fi
if [[ -z "${BLOOD_CC}" ]]; then
  echo "clang is required for Blood wasm builds." >&2
  exit 1
fi
if [[ -z "${BLOOD_WASM_LD}" ]]; then
  echo "wasm-ld is required for Blood wasm builds." >&2
  exit 1
fi

ver="$(blood --version)"
echo "$ver"
case "$ver" in
  *"0.0.23"*) ;;
  *)
    echo "this tree pins Blood 0.0.23; found: $ver" >&2
    exit 1
    ;;
esac

mkdir -p build
blood check core
blood check web
blood build web --emit cdylib --target wasm32-unknown-unknown -o build/blood10do.wasm
python3 tools/check_wasm_imports.py build/blood10do.wasm
cp build/blood10do.wasm host/blood10do.wasm
echo "wrote host/blood10do.wasm ($(wc -c < host/blood10do.wasm) bytes)"
python3 tools/pack.py
