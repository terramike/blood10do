# blood10do

Capability-jailed SNES emulator in Blood, compiled to WebAssembly for a static page.

The court writes the core clean-room from public hardware docs. LakeSnes may judge behavior. LakeSnes code does not enter this tree. Bring your own ROM. The page never uploads it.

Phase 4 polishes the browser shell, packs a static `dist/` site, and adds a GitHub Pages workflow. A supported local ROM runs the PPU and SPC700/S-DSP. With no ROM, or with an unsupported coprocessor image, the Phase 0 test canvas stays.

Spec: `SPEC.md`. Receipts: `RECEIPTS.md`. License: MIT.

## Play

Needs Blood 0.0.23, clang, wasm-ld, Python 3, and Node to build. The packed page itself needs only a browser.

```sh
./tools/build.sh
python3 -m http.server --directory dist 8080
```

Open `http://127.0.0.1:8080/`. Drop a local `.sfc` / `.smc` / `.fig` ROM onto the viewport, or use the file picker. `.swc` still loads from the picker. Drop or pick a `.srm` file to restore cartridge SRAM.

`dist/blood10do-standalone.html` is a single file with the same shell, CSS, AudioWorklet, and wasm embedded. Open it from the same static server, or archive it. It makes no extra requests.

Once GitHub Pages is set to **GitHub Actions**, the published site is `https://terramike.github.io/blood10do/`. The workflow deploys `dist/` on push to `main` or `workflow_dispatch`. A SanguineOS embed is still later work and is not part of this tree.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| D-pad | Arrow keys | D-pad or left stick |
| B / A / Y / X | Z / X / A / S | Face buttons |
| L / R | Q / W | Shoulders |
| Start / Select | Enter / Shift | Start / Select |

The page uses the first non-null gamepad. Held keys clear on window `blur` and when the tab is hidden.

Shell buttons: Pause/Resume, Reset, Fullscreen, Aspect 8:7 vs 4:3, Enable audio, Mute, volume. Click the viewport or Enable audio once to unlock the AudioContext. SRAM auto-saves to IndexedDB on this origin. Save `.srm` downloads the current cartridge SRAM.

## Boundary

The compiler enforces `caps: []` and effect checks. The browser enforces the wasm sandbox, CSP, and same-origin local ROM load. Discipline covers the rest: no copyrighted ROMs in git, clean-room authorship, honest accuracy claims, and explicit `caps: []` on every package.

## Build and test

```sh
python3 tools/check_wasm_imports.py --self-test
python3 tools/test_check_wasm_imports.py
node --check host/main.js
node --check host/audio-worklet.js
./tools/build.sh
python3 tools/check_wasm_imports.py build/blood10do.wasm
node tools/smoke.mjs
node tools/audio_test.mjs
```

`./tools/build.sh` writes `build/blood10do.wasm`, copies it next to `host/`, and packs `dist/` through `tools/pack.py`.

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
| 3. SPC700, S-DSP, AudioWorklet, SRAM/.srm | done |
| 4. Shell polish, `dist/`, Pages workflow | this tree |

## v1 limits

LoROM, HiROM, and ExHiROM only. No coprocessors. Timing is still a scanline budget, not a cycle-accurate claim. DSP uses a per-sample model, not the 32-cycle hardware pipeline. Modes 5 and 6 still render into the 256-wide framebuffer. No hosted ROM library and no network ROM load.

*Agents bound by Blood.*
