# blood10do

Capability-jailed SNES emulator in Blood, compiled to WebAssembly for a static page.

The court writes the core clean-room from public hardware docs. LakeSnes may judge behavior. LakeSnes code does not enter this tree. Bring your own ROM. The page never uploads it.

Phase 1 adds a clean-room cartridge loader and a WDC 65C816 interpreter. The canvas is still the Phase 0 test pattern until the PPU lands.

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

Open `http://127.0.0.1:8080/`. Arrow keys move the pattern. Z/X/A/S tint it. A local `.sfc` / `.smc` / `.fig` / `.swc` file is parsed in the page; the status line shows title, mapper, sizes, SMC header stripping, and coprocessor support.

`SingleStepTests/65816` is fetched, not vendored:

```sh
tools/fetch_65816_tests.sh
blood build sst --emit cdylib -o build/libblood10do_sst.so
SST65816_DIR="$HOME/.cache/blood10do/65816/v1" python3 tools/run_65816_tests.py
```

## Phases

| Phase | Status |
| --- | --- |
| 0. Spec, license, wasm spike, browser shell | done |
| 1. 65C816, bus, cartridge loader | this tree |
| 2. PPU, APU | not started |
| 3. Oracle compares and tribunal properties | not started |
| 4. GitHub Pages, later SanguineOS embed | waits on Mike's OK |

Phase 1 includes LoROM, HiROM, and ExHiROM mapping, SRAM windows, and coprocessor rejection. PPU and APU stay in Phase 2.

*Agents bound by Blood.*
