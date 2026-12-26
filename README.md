# blood10do

Capability-jailed SNES emulator in Blood, compiled to WebAssembly for a static page.

The court writes the core clean-room from public hardware docs. LakeSnes may judge behavior. LakeSnes code does not enter this tree. Bring your own ROM. The page never uploads it.

Phase 3 adds a clean-room SPC700, S-DSP, browser AudioWorklet playback, and cartridge SRAM with IndexedDB plus `.srm` import/export. A supported local ROM runs a 256x224 frame and can produce audio after a user gesture. With no ROM, or with an unsupported coprocessor image, the Phase 0 test canvas stays.

Spec: `SPEC.md`. Receipts: `RECEIPTS.md`. License: MIT.

## Boundary

The compiler enforces `caps: []` and effect checks. The browser enforces the wasm sandbox, CSP, and same-origin local ROM load. Discipline covers the rest: no copyrighted ROMs in git, clean-room authorship, honest accuracy claims, explicit `caps: []` on every package, and no deploy without Mike's OK.

## Build and test

Needs Blood 0.0.23, clang, wasm-ld, Python 3, and Node.

```sh
python3 tools/check_wasm_imports.py --self-test
python3 tools/test_check_wasm_imports.py
node --check host/main.js
node --check host/audio-worklet.js
./tools/build.sh
node tools/smoke.mjs
python3 -m http.server --directory host 8080
```

Open `http://127.0.0.1:8080/`. With no ROM, arrow keys move the pattern. A local `.sfc` / `.smc` / `.fig` / `.swc` file is parsed in the page. A supported mapper then runs the PPU and APU. Click Enable audio, then use mute and volume. Save `.srm` downloads cartridge SRAM. Load `.srm` writes it back.

`SingleStepTests/spc700` is fetched, not vendored:

```sh
tools/fetch_spc700_tests.sh
blood build sst --emit cdylib -o build/libblood10do_sst.so
SSTSPC700_DIR="$HOME/.cache/blood10do/spc700/v1" python3 tools/run_spc700_tests.py
```

`SingleStepTests/65816` is fetched, not vendored:

```sh
tools/fetch_65816_tests.sh
blood build sst --emit cdylib -o build/libblood10do_sst.so
SST65816_DIR="$HOME/.cache/blood10do/65816/v1" python3 tools/run_65816_tests.py
```

Selected `undisbeliever/snes-test-roms` images are fetched and assembled locally, not committed:

```sh
tools/run_golden_frames.sh
```

That script needs Pillow, `make`, and a C++ compiler for `bass-untech`.

## Phases

| Phase | Status |
| --- | --- |
| 0. Spec, license, wasm spike, browser shell | done |
| 1. 65C816, bus, cartridge loader | done |
| 2. PPU, DMA/HDMA, I/O, joypad | done |
| 3. SPC700, S-DSP, AudioWorklet, SRAM/.srm | this tree |
| 4. GitHub Pages, later SanguineOS embed | waits on Mike's OK |

Phase 3 timing is still a scanline budget, not a cycle-accurate claim. The SPC700 instruction results match SingleStepTests/spc700. DSP sample generation is a per-sample model, not the 32-cycle hardware pipeline. Modes 5 and 6 still render into the 256-wide framebuffer.

*Agents bound by Blood.*
