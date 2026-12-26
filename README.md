# blood10do

Capability-jailed SNES emulator in Blood, compiled to WebAssembly for a static page.

The court writes the core clean-room from public hardware docs. LakeSnes may judge behavior. LakeSnes code does not enter this tree. Bring your own ROM. The page never uploads it.

Phase 0 is a spike: Blood 0.0.23, `caps: []`, zero wasm imports, a 256x224 test pattern, and a thin browser shell. It is not an emulator yet.

Spec: `SPEC.md`. Receipts: `RECEIPTS.md`. License: MIT.

## Boundary

The compiler enforces `caps: []` and effect checks. The browser enforces the wasm sandbox, CSP, and same-origin local ROM load. Discipline covers the rest: no copyrighted ROMs in git, clean-room authorship, honest accuracy claims, explicit `caps: []` on every package, and no deploy without Mike's OK.

## Build and test

Needs Blood 0.0.23, clang, wasm-ld, Python 3, and Node.

```sh
python3 tools/check_wasm_imports.py --self-test
python3 tools/test_check_wasm_imports.py
node --check host/main.js
./tools/build.sh
node tools/smoke.mjs
python3 -m http.server --directory host 8080
```

Open `http://127.0.0.1:8080/`. Arrow keys move the pattern. Z/X/A/S tint it.

## Phases

| Phase | Status |
| --- | --- |
| 0. Spec, license, wasm spike, browser shell | this tree |
| 1. 65C816, bus, LoROM | not started |
| 2. PPU, APU, HiROM, ExHiROM, SRAM | not started |
| 3. Oracle compares and tribunal properties | not started |
| 4. GitHub Pages, later SanguineOS embed | waits on Mike's OK |

*Agents bound by Blood.*
