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
