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

