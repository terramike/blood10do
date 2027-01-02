# blood10do Phase 0 receipts

Date: 2026-12-26. VM: Linux x86_64.

Blood 0.0.23 was not on `PATH` at the start of this run. It was installed from the official `v0.0.23` GitHub release archive `blood-0.0.23-linux-x86_64.tar.gz`. `sha256sum -c` reported `OK` against the archive line in that release's `SHA256SUMS.txt`. `wasm-ld` was not on `PATH` at the start either. `lld-18` was installed with apt, and `wasm-ld` was linked to `wasm-ld-18`.

No build output below is invented. Every block is a command that ran on this VM after that install.

## Toolchain

```
blood --version
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)

wasm-ld --version
Ubuntu LLD 18.1.3

clang --version
Ubuntu clang version 18.1.3 (1ubuntu1)
Target: x86_64-pc-linux-gnu
Thread model: posix
InstalledDir: /usr/bin
```

## Checker and host syntax

```
python3 tools/check_wasm_imports.py --self-test
self-test: ok

python3 tools/test_check_wasm_imports.py
.....
----------------------------------------------------------------------
Ran 5 tests in 0.061s

OK

node --check host/main.js
ok
```

`python3 tools/check_wasm_imports.py /tmp/dirty.wasm` on a hand-built module with one `env.now` import exited 1 and printed `1 import(s)`.

## Blood check, test, lint

```
blood check core
ok: check

blood check web
ok: check

blood test core
ok listed=0 picked=7 executed=0 passed=7 failed=0 skipped=0 refused=0 cached=7

blood lint core web
ok: 0 lint findings
```

The seven core tests cover framebuffer size, `run_frame` opacity and the frame counter, deterministic pixels, input-shifted pixels, the white input marker, the gold bar for button B, and `load_rom` length recording.

## Wasm build

```
./tools/build.sh
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)
ok: check
ok: check
ok: built blood10do.web -> build/blood10do.wasm
build/blood10do.wasm: 0 imports
wrote host/blood10do.wasm (25126 bytes)
```

Exact compile command inside that script:

```
blood build web --emit cdylib --target wasm32-unknown-unknown -o build/blood10do.wasm
```

```
python3 tools/check_wasm_imports.py build/blood10do.wasm
build/blood10do.wasm: 0 imports

wc -c build/blood10do.wasm
25126 build/blood10do.wasm
```

## Node ABI smoke

```
node tools/smoke.mjs
{"imports":0,"framebuffer_len":229376,"audio_len":2136,"sram_len":2048,"first_pixel":[0,0,2,255]}
```

The smoke instantiates the module with an empty import object, checks the `snes_*` exports, loads four local bytes through `blood_alloc` / `snes_load_rom`, runs one frame with the Right bit set, and reads the framebuffer.

## Browser pass

A local `python3 -m http.server --directory host 8080` served the page. Headless Chrome loaded `http://127.0.0.1:8080/`. The canvas drew a non-black animated pattern. The wasm module instantiated. Keyboard input reached `snes_set_input`. A dummy local file stayed in the page; the status line reported that Phase 0 does not execute it. Requests stayed on `127.0.0.1:8080`.

The first browser pass found two host defects, both fixed in this tree: the CSP meta tag included `frame-ancestors`, which browsers ignore in meta, and `/favicon.ico` returned 404. After the fix the page serves `favicon.svg`.

## What this does not verify

- A human play session.
- Gamepad hardware.
- Any SNES instruction, PPU, APU, or mapper behavior. Phase 0 does not emulate those.
- GitHub Pages or a SanguineOS embed. Neither is deployed in this PR.

# blood10do Phase 1 receipts

Date: 2026-12-26. VM: Linux x86_64.

Blood 0.0.23 was installed from `blood-0.0.23-linux-x86_64.tar.gz`. `sha256sum -c` reported `OK` against that release's `SHA256SUMS.txt`. The archive SHA-256 was `22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a`. `SHA256SUMS.txt` itself hashed to `94ebc7de3960f5c4b0279d58216e9520788a4a682a566a12838d08e8ea55ffbb`. `lld-18` was installed with apt, and `wasm-ld` was linked to `wasm-ld-18`.

`SingleStepTests/65816` was checked out at commit `307c63f5673c8c6b861c52f71ddb89212a227480`. The JSON corpus is not in this git tree. The pinned checkout contained 512 files under `v1/`.

No build output below is invented. Every block is a command that ran on this VM.

## Toolchain

```
blood --version
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)

wasm-ld --version
Ubuntu LLD 18.1.3
```

## Blood check, test, lint

```
blood check core
ok: check

blood check web
ok: check

blood check sst
ok: check

blood test core
ok listed=0 picked=20 executed=0 passed=20 failed=0 skipped=0 refused=0 cached=20

blood lint core web sst
ok: 0 lint findings
```

The 20 core tests are the Phase 0 framebuffer tests plus cartridge and CPU smoke tests: SMC stripping by `len % 1024 == 512`, LoROM/HiROM/ExHiROM header scoring, 3 MiB mirroring, LoROM and HiROM SRAM windows, coprocessor rejection, LDA immediate, XCE/REP, and SNES WRAM plus LoROM reads.

## Wasm build

```
./tools/build.sh
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)
ok: check
ok: check
ok: built blood10do.web -> build/blood10do.wasm
build/blood10do.wasm: 0 imports
wrote host/blood10do.wasm (42375 bytes)
```

```
python3 tools/check_wasm_imports.py build/blood10do.wasm
build/blood10do.wasm: 0 imports

wc -c build/blood10do.wasm
42375 build/blood10do.wasm
```

## Node ABI smoke

```
node --check host/main.js
ok

node tools/smoke.mjs
{"imports":0,"framebuffer_len":229376,"audio_len":2136,"sram_len":2048,"first_pixel":[0,0,2,255]}
```

The smoke still loads a four-byte dummy. That image is too small for an internal header, so `snes_load_rom` returns 3 (`LOAD_UNPARSED`). The smoke accepts 0 or 3.

## SingleStepTests/65816

Harness build:

```
blood build sst --emit cdylib -o build/libblood10do_sst.so
ok: built blood10do.sst -> build/libblood10do_sst.so
```

Full register and RAM run, cycles not compared:

```
python3 tools/run_65816_tests.py
summary: files=512 file_fail=0 vectors_passed=5080400 vectors_failed=0 cycles=off pin=307c63f5673c8c6b861c52f71ddb89212a227480
```

That is every vector in all 512 opcode files. MVN and MVP files contain 100 vectors each in this checkout; the other files contain 10000.

Cycle traces were sampled, not claimed as a full pass:

```
python3 tools/run_65816_tests.py --cycles --limit 3
summary: files=512 file_fail=247 vectors_passed=871 vectors_failed=665 cycles=on pin=307c63f5673c8c6b861c52f71ddb89212a227480
```

NOP, LDA immediate, and CLC matched cycle traces in a three-vector sample. Many other opcodes still differ in idle-cycle addresses, RMW lock pins, or dummy cycles. Register and RAM results are the verified instruction evidence. Cycle accuracy is not claimed.

## Browser pass

A local `python3 -m http.server --directory host 8080` served the page. Headless Chrome loaded `http://127.0.0.1:8080/`. Requests were:

- `http://127.0.0.1:8080/`
- `http://127.0.0.1:8080/style.css`
- `http://127.0.0.1:8080/main.js`
- `http://127.0.0.1:8080/blood10do.wasm`
- `http://127.0.0.1:8080/favicon.svg`

Off-origin requests: none. The canvas drew the Phase 0 pattern. ArrowRight moved the white marker. A window `blur` cleared the held key and the marker returned to center. `navigator.getGamepads()` returning `[null, pad]` with B pressed painted the gold bar. A synthetic 32 KiB LoROM file produced this status line:

```
Local ROM held in wasm memory only: phase1.sfc. Title: PHASE1 TEST CART. Mapper: LoROM. Raw size: 32768. ROM size: 32768. SMC header stripped: no. supported mapper. Load code 0. Phase 1 keeps the test canvas until the PPU lands.
```

## What this does not verify

- Cycle-accurate bus traces for every opcode.
- PPU, APU, or a playable frame.
- A physical gamepad.
- GitHub Pages or a SanguineOS embed.

# blood10do Phase 2 receipts

Date: 2026-12-26. VM: Linux x86_64.

Blood 0.0.23 was installed from `blood-0.0.23-linux-x86_64.tar.gz`. `sha256sum -c` reported `OK` against that release's `SHA256SUMS.txt`. The archive SHA-256 was `22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a`. `SHA256SUMS.txt` itself hashed to `94ebc7de3960f5c4b0279d58216e9520788a4a682a566a12838d08e8ea55ffbb`. `lld-18` was installed with apt, and `wasm-ld` was linked to `wasm-ld-18`.

No build output below is invented. Every block is a command that ran on this VM.

## Toolchain

```
blood --version
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)

wasm-ld --version
Ubuntu LLD 18.1.3
```

## Blood check, test, lint

```
blood check core
ok: check

blood check web
ok: check

blood check sst
ok: check

blood test core
ok listed=0 picked=47 executed=13 passed=47 failed=0 skipped=0 refused=0 cached=34

blood lint core web sst
ok: 0 lint findings
```

The 47 core tests are the Phase 1 set plus PPU memory and Mode 1 render checks, DMA/HDMA, multiply/divide, NMI flag clear, auto-joypad and manual strobe, the APU IPL stub, and synthetic homebrew frames for Mode 0, Mode 1, sprites, Mode 7, and joypad scroll.

## Wasm build

```
./tools/build.sh
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)
ok: check
ok: check
ok: built blood10do.web -> build/blood10do.wasm
build/blood10do.wasm: 0 imports
wrote host/blood10do.wasm (116399 bytes)
```

```
python3 tools/check_wasm_imports.py build/blood10do.wasm
build/blood10do.wasm: 0 imports

wc -c build/blood10do.wasm
116399 build/blood10do.wasm

node --check host/main.js
# exit 0, no output

node tools/smoke.mjs
{"imports":0,"framebuffer_len":229376,"audio_len":2136,"sram_len":2048,"first_pixel":[0,0,2,255]}
```

The smoke still loads a four-byte dummy. That image is unparsed, so the Phase 0 test canvas remains and the first pixel stays `[0,0,2,255]`.

## Homebrew frame

A 32 KiB original LoROM, `phase2-homebrew.sfc`, was generated outside the git tree. It sets Mode 1, uploads a 4-pixel red / 4-pixel black tile, and enables the display.

```
node tools/run_rom_frames.mjs /tmp/phase2-homebrew.sfc 8 0
{"rom":"phase2-homebrew.sfc","load":0,"frames":8,"hash":"1b47ef8c7e033463579f70c2c95833b2dde90dfddb379879353840b29dffa21d","nonzero_pixels":28672,"first_pixel":[255,0,0,255]}
```

## snes-test-roms sample

`undisbeliever/snes-test-roms` was checked out at commit `ac6ef8006809c0ff5dabc8ff137a4623967697fe`. The repository is Zlib licensed. No ROM from that tree is committed here. Resources were built with Pillow 13.0.0. ROMs were assembled with the pinned `bass-untech` submodule at `9db6088a378061afc7b82f50997a5b9a1d951175`.

Each ROM ran 30 frames through the wasm module:

```
node tools/run_rom_frames.mjs .../textbuffer-hello-world.sfc 30 0
{"rom":"textbuffer-hello-world.sfc","load":0,"frames":30,"hash":"89ab590f7f0b893cabc35dee47875d6bd96bac39a47aa9f458bcdf03e11e924e","nonzero_pixels":311,"first_pixel":[0,0,0,255]}

node tools/run_rom_frames.mjs .../vram-writes-without-dma.sfc 30 0
{"rom":"vram-writes-without-dma.sfc","load":0,"frames":30,"hash":"ddf6e6cda524871f0f7eca4545dfc4f70fee932bdfd223e68d6b9ba9bc56c259","nonzero_pixels":151,"first_pixel":[0,0,0,255]}

node tools/run_rom_frames.mjs .../hdma-to-cgram.sfc 30 0
{"rom":"hdma-to-cgram.sfc","load":0,"frames":30,"hash":"3ef90832f4d6c4d15e1a2391681f87c1547f90f174b100adf39c4e1000bfa897","nonzero_pixels":16384,"first_pixel":[0,0,0,255]}

node tools/run_rom_frames.mjs .../inidisp_brightness_0.sfc 30 0
{"rom":"inidisp_brightness_0.sfc","load":0,"frames":30,"hash":"f07f9de0f87fd1fe5a0422b2be825c0cec5e7cec03b5744220152dd41deb5bad","nonzero_pixels":0,"first_pixel":[0,0,0,255]}
```

Visual inspection of those frames:

- `textbuffer-hello-world` showed `001C Hello World!` in white on black.
- `vram-writes-without-dma` showed `HELLO WORLD` in white on black.
- `hdma-to-cgram` showed a blue band and `Hello World!`.
- `inidisp_brightness_0` was a black frame, which matches brightness 0.

These are sample renders. They were not compared pixel-for-pixel against a second emulator. A full `make roms` of the test suite was not run.

## Browser pass

A local `python3 -m http.server --directory host 8080` served the page. Headed Chrome loaded `http://127.0.0.1:8080/`. Before a ROM was chosen, the canvas showed the Phase 0 test pattern. Loading `/tmp/phase2-homebrew.sfc` produced this status line:

```
Local ROM held in wasm memory only: phase2-homebrew.sfc. Title: PHASE2 HOMEBREW. Mapper: LoROM. Raw size: 32768. ROM size: 32768. SMC header stripped: no. supported mapper. Load code 0. Running the scanline PPU.
```

The canvas then showed static red and black vertical stripes, 4 pixels wide, matching the homebrew tile.

## What this does not verify

- Cycle-accurate PPU, DMA, or CPU timing.
- A pixel oracle compare against LakeSnes or hardware captures.
- The full `snes-test-roms` set, including ROMs that need resources this sample did not assemble.
- SPC700, DSP, or audible output. The APU ports are a temporary IPL handshake stub.
- Modes 5 and 6 at 512-pixel width. Those modes are drawn into the 256-wide framebuffer.
- Offset-per-tile, mosaic, and interlace are present only as partial register behavior.
- A physical gamepad.
- GitHub Pages or a SanguineOS embed.

# blood10do Phase 3 receipts

Date: 2026-12-26. VM: Linux x86_64.

Blood 0.0.23 was installed from `blood-0.0.23-linux-x86_64.tar.gz`. `sha256sum -c` reported `OK` against the pinned archive hash `22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a`. `SHA256SUMS.txt` hashed to `94ebc7de3960f5c4b0279d58216e9520788a4a682a566a12838d08e8ea55ffbb`. `lld-18` was installed with apt, and `wasm-ld` was linked to `wasm-ld-18`.

`SingleStepTests/spc700` was checked out at commit `67d15f492b2740964abd4efd1229e0ec9c342228`. The repository is MIT licensed. The JSON corpus is not in this git tree. The pinned checkout contained 256 opcode files under `v1/`.

No build output below is invented. Every block is a command that ran on this VM.

## Toolchain

```
blood --version
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)

wasm-ld --version
Ubuntu LLD 18.1.3
```

## Blood check, test, lint

```
blood check core
ok: check

blood check web
ok: check

blood check sst
ok: check

blood test core
ok listed=0 picked=65 executed=0 passed=65 failed=0 skipped=0 refused=0 cached=65

blood lint core web sst
ok: 0 lint findings
```

The 65 core tests are the Phase 2 set plus SPC700 opcode/flag/direct-page/stack/MUL/DIV/DAA/bit/TCALL/SLEEP tests, timer 2, the IPL `$AA`/`$BB`/`$CC` upload and execute path, live CPU/SPC700 port handshake, S-DSP BRR decode, ADSR, GAIN, echo FIR, and SRAM dirty/load persistence.

## Wasm build

```
./tools/build.sh
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)
ok: check
ok: check
ok: built blood10do.web -> build/blood10do.wasm
build/blood10do.wasm: 0 imports
wrote host/blood10do.wasm (168741 bytes)

python3 tools/check_wasm_imports.py build/blood10do.wasm
build/blood10do.wasm: 0 imports

wc -c build/blood10do.wasm
168741 build/blood10do.wasm

node --check host/main.js
# exit 0, no output

node --check host/audio-worklet.js
# exit 0, no output
```

## Node ABI, audio, and SRAM smoke

```
node tools/smoke.mjs
{"imports":0,"framebuffer_len":229376,"audio_len":2136,"sram_len":2048,"first_pixel":[0,0,2,255],"audio_nonzero":95870,"audio_peak":14007,"sram_roundtrip":90}
```

The smoke still loads a four-byte dummy first, then a synthetic LoROM that uploads an SPC700/DSP tone program over `$2140-$2143`. After 90 frames the audio buffer held 95870 non-zero i16 samples and a peak of 14007. A second synthetic LoROM wrote `$5A` to SRAM; `snes_load_sram` restored that byte after a zero fill. `90` is `$5A`.

## SingleStepTests/spc700

```
blood build sst --emit cdylib -o build/libblood10do_sst.so
ok: built blood10do.sst -> build/libblood10do_sst.so

python3 tools/run_spc700_tests.py
summary: files=256 file_fail=0 vectors_passed=256000 vectors_failed=0 pin=67d15f492b2740964abd4efd1229e0ec9c342228
```

That is every vector in all 256 opcode files, 1000 vectors each. Register and RAM results are the verified instruction evidence. Cycle traces were not compared.

## Browser pass

A local `python3 -m http.server --directory host 8080` served the page. Headless Chrome loaded `http://127.0.0.1:8080/`. Requests stayed on that origin:

- `http://127.0.0.1:8080/`
- `http://127.0.0.1:8080/style.css`
- `http://127.0.0.1:8080/main.js`
- `http://127.0.0.1:8080/blood10do.wasm`
- `http://127.0.0.1:8080/favicon.svg`

Off-origin requests: none. Console exceptions: 0. `AudioContext.audioWorklet.addModule("audio-worklet.js")` registered `blood10do-audio` and the context reached `running`. Loading `/tmp/phase3-sram.sfc` produced the Phase 3 status line. Loading `/tmp/phase3.srm` reported `Loaded local .srm into cartridge SRAM.` Save `.srm` is a client-side download.

## Boundary

Compiler-enforced: `caps: []` on `core`, `web`, and `sst`; effect checks; overflow traps unless `@overflow(wrap)` is marked.

Browser-enforced: wasm sandbox with zero imports, CSP, same-origin ROM/`.srm` file reads, IndexedDB on this origin, AudioWorklet from this origin.

Discipline-only: clean-room authorship, no copyrighted ROMs or SST JSON in git, honest accuracy claims, explicit `caps: []`, no deploy without Mike's OK.

## What this does not verify

- Cycle-accurate SPC700, DSP, PPU, or CPU timing.
- The DSP 32-cycle hardware pipeline, KON delay quirks, or TEST-register side effects beyond the documented RAM-write and timer gates.
- A LakeSnes oracle compare.
- Commercial game audio or a human listening session.
- Modes 5 and 6 at 512-pixel width.
- GitHub Pages or a SanguineOS embed.

# blood10do Phase 4 receipts

Date: 2026-12-26. VM: Linux x86_64.

Blood 0.0.23 was installed from the official `anomalyco/blood` `v0.0.23` release archive `blood-0.0.23-linux-x86_64.tar.gz`. `sha256sum -c` reported `OK` against the pinned hash `22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a`. `lld-18` was installed with apt, and `wasm-ld` was linked to `wasm-ld-18`.

No build output below is invented. Every block is a command that ran on this VM.

## Toolchain

```
blood --version
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)

wasm-ld --version
Ubuntu LLD 18.1.3

clang --version
Ubuntu clang version 18.1.3 (1ubuntu1)
```

## Blood check, test, lint

```
blood check core
ok: check

blood check web
ok: check

blood check sst
ok: check

blood test core
ok listed=0 picked=65 executed=0 passed=65 failed=0 skipped=0 refused=0 cached=65

blood lint core web sst
ok: 0 lint findings
```

## Wasm build and dist pack

```
./tools/build.sh
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)
ok: check
ok: check
ok: built blood10do.web -> build/blood10do.wasm
build/blood10do.wasm: 0 imports
wrote host/blood10do.wasm (168741 bytes)
wrote dist/ (168741 wasm bytes)
wrote dist/blood10do-standalone.html (253356 bytes)

python3 tools/check_wasm_imports.py build/blood10do.wasm
build/blood10do.wasm: 0 imports

wc -c build/blood10do.wasm dist/blood10do-standalone.html
168741 build/blood10do.wasm
253356 dist/blood10do-standalone.html
```

`dist/` contains `index.html`, `style.css`, `main.js`, `audio-worklet.js`, `blood10do.wasm`, `favicon.svg`, `.nojekyll`, and `blood10do-standalone.html`.

## Node syntax and ABI smoke

```
node --check host/main.js
# exit 0

node --check host/audio-worklet.js
# exit 0

node --check dist/main.js
# exit 0

node --check dist/audio-worklet.js
# exit 0

node tools/smoke.mjs
{"imports":0,"framebuffer_len":229376,"audio_len":2136,"sram_len":2048,"first_pixel":[0,0,2,255],"audio_nonzero":95870,"audio_peak":14007,"sram_roundtrip":90}
```

## Browser pass

Headless Chrome loaded both `http://127.0.0.1:8094/` (`dist/index.html`) and `http://127.0.0.1:8094/blood10do-standalone.html`. A synthetic LoROM `phase4-homebrew.sfc` drew red and black vertical stripes. Pause held the canvas hash still. Resume and Reset kept the same ROM title. Aspect toggled from `256 / 224` to `4 / 3`. Enable audio registered the worklet and the button became `Audio on`. Load `.srm` and Save `.srm` updated the status line.

Served `dist/index.html` requests:

- `http://127.0.0.1:8094/`
- `http://127.0.0.1:8094/style.css`
- `http://127.0.0.1:8094/main.js`
- `http://127.0.0.1:8094/blood10do.wasm`
- `http://127.0.0.1:8094/favicon.svg`

Standalone requests:

- `http://127.0.0.1:8094/blood10do-standalone.html`

Off-origin requests: none. Console exceptions: 0. Page exceptions: 0.

The homebrew frame first pixel was `[255,0,0,255]` on both pages. The PPU canvas hash was `56ecfdc5` on both pages.

## Boundary

Compiler-enforced: `caps: []` on `core`, `web`, and `sst`; effect checks; overflow traps unless `@overflow(wrap)` is marked.

Browser-enforced: wasm sandbox with zero imports, CSP, same-origin ROM/`.srm` file reads, IndexedDB on this origin, AudioWorklet from this origin or from a standalone blob URL.

Discipline-only: clean-room authorship, no copyrighted ROMs or SST JSON in git, honest accuracy claims, explicit `caps: []`. The Pages workflow is in this tree. The live `https://terramike.github.io/blood10do/` site still needs the repository Pages source set to GitHub Actions. A SanguineOS embed is not in this PR.

## What this does not verify

- Cycle-accurate SPC700, DSP, PPU, or CPU timing.
- A LakeSnes oracle compare.
- Commercial game audio or a human listening session.
- A physical gamepad or a real fullscreen session.
- The live GitHub Pages deploy. That runs only after merge to `main` and Pages source set to GitHub Actions.
- A SanguineOS embed.

# blood10do audio hiss receipts

Date: 2027-01-02. VM: Linux x86_64. Base: `ae83543`.

Blood 0.0.23, clang 18.1.3, and LLD 18.1.3 were used. No commercial ROM was downloaded or committed. The square-tone ROM is generated by `tools/audio_diag.mjs`. PeterLemon `Twinkle.sfc`, `PlayBRRSample.sfc`, and `PlayNoise.sfc` were fetched at test time and are not in this tree.

## Before

`Machine.step_apu` treated each `Apu.step()` as one SPC cycle. One measured frame advanced the SPC cycle counter by 76896 instead of about 17088. Taken branches also added two cycles without ticking the DSP, so 17088 counted cycles produced only 417 samples.

A generated square ROM, pitch `$0800`, measured:

- dominant bin 15969 Hz
- high-band fraction above 4 kHz: 0.645
- longest negative run: 2 samples

PeterLemon `Twinkle.sfc` measured spectral centroid 8084 Hz, high-band fraction 0.762, and 59 frame-boundary jumps in 120 frames. Sample packing itself was little-endian i16: bytes `b7 36` read as 14007.

## After

```
blood test core
ok listed=0 picked=83 executed=55 passed=83 failed=0 skipped=0 refused=0 cached=28

blood lint core web sst
ok: 0 lint findings

./tools/build.sh
ok: built blood10do.web -> build/blood10do.wasm
build/blood10do.wasm: 0 imports
wrote host/blood10do.wasm (168926 bytes)

node tools/smoke.mjs
{"imports":0,"framebuffer_len":229376,"audio_len":2136,"sram_len":2048,"first_pixel":[0,0,2,255],"audio_nonzero":95956,"audio_peak":14007,"sram_roundtrip":90}

node tools/audio_test.mjs
{"rms":6798.5,"peak":8006,"dominant_hz":500,"spectral_centroid_hz":1564.6,"highband_frac_ge_4k":0.1,"zero_cross_hz":498.4,"sample_counts_tail":[534,534,534,534,534]}
```

The square ROM uses a 32-sample BRR loop at pitch `$0800`, so 500 Hz is the expected fundamental. `tools/audio_test.mjs` requires RMS above 1000, dominant frequency 400-600 Hz, high-band fraction at most 0.35, and 533-534 samples per settled frame.

`Twinkle.sfc` after the fix: RMS 474, dominant 875 Hz, centroid 1484 Hz, high-band fraction 0.077, zero frame-boundary jumps in 90 frames.

Headless Chrome loaded `dist/index.html` and `dist/blood10do-standalone.html`, loaded `/tmp/square-tone.sfc`, and clicked Enable audio. Both builds reported button text `Audio on`, `AudioContext` `running`, and worklet PCM peak 8006 across 106 `pcm` messages. No page exceptions.

## What this does not verify

- A human listening session on a commercial game.
- Cycle-accurate DSP pipeline timing or a LakeSnes oracle compare.
- The live GitHub Pages deploy.

## Echo static, 2027-01-02

The commercial ROM Mike heard was not available here and was not committed. A synthetic echo case reproduced the static: with echo feedback and FIR enabled, the loudest sample-to-sample jump was 32771. Echo RAM was being written with `sample << 1`. A 16-bit mix louder than 16383 overflowed that shift and flipped the stored sign. Test tones stayed under that level, so they sounded clean. The write now drops the low bit and stores the 15-bit sample left-aligned, which is what the later `>> 1` read expects.

Before the fix, `blood test core` failed `echo feedback keeps a loud BRR tone free of full-scale jumps` with `32771 >= 20000`. After the fix:

```
blood test core
ok listed=0 picked=91 executed=0 passed=91 failed=0 skipped=0 refused=0 cached=91

blood lint core web
ok: 0 lint findings

./tools/build.sh
blood 0.0.23 (#304e45c1, store vintage #ce5d0f30)
ok: check
ok: check
ok: built blood10do.web -> build/blood10do.wasm
build/blood10do.wasm: 0 imports
wrote host/blood10do.wasm (174370 bytes)
wrote dist/ (174370 wasm bytes)
wrote dist/blood10do-standalone.html (261179 bytes)

python3 tools/check_wasm_imports.py build/blood10do.wasm
build/blood10do.wasm: 0 imports

node tools/audio_test.mjs
{"rms":6798.5,"peak":8006,"dominant_hz":500,"spectral_centroid_hz":1564.6,"highband_frac_ge_4k":0.1,"zero_cross_hz":498.4,"sample_counts_tail":[534,534,534,534,534]}

node tools/audio_diag.mjs --wav /tmp/square.wav --frames 30
label square-tone, frames 30, wav /tmp/square.wav, log /tmp/square.dsp.txt, dsp_writes 12
```

`/tmp/square.wav` is stereo, 32000 Hz, 16-bit, 16020 frames. The DSP log recorded the square ROM's 12 register writes, including `5d 04`, `6c 20`, and `4c 01`.

Headless Chrome loaded `http://127.0.0.1:8765/` and `http://127.0.0.1:8765/blood10do-standalone.html`, loaded `/tmp/square-tone.sfc`, and clicked Enable audio. Both reported `Audio on`, frame counts rising at 60 FPS, and worklet PCM peak 8006. Opening the standalone file as `file://` loaded the ROM, but Enable audio left the button on `Enable audio` and the status line reported that the blob worklet module failed to load. That file-URL path was not changed in this fix.

This still does not include a listening pass on The Addams Family. Mike can run `node tools/audio_diag.mjs <rom> --wav out.wav --frames 180` on that ROM locally.


