# blood10do specification

Status: Phase 4. Date: 2026-12-26. Toolchain pin: Blood 0.0.23.

blood10do is a SNES emulator written in Blood and shipped as a static browser page. The core is clean-room. LakeSnes is a behavioral oracle only. No LakeSnes source, and no other emulator source, enters this tree.

## Locked decisions

- License: MIT. See `LICENSE`. Copyright 2026 Michael Mingucci / Terramike.
- v1 cartridge scope: LoROM, HiROM, and ExHiROM. No coprocessors.
- Hosting: static GitHub Pages at `terramike.github.io/blood10do/` first. A SanguineOS embed at `bloodgrimoire.com` comes later, and only after Mike's OK.
- Blood pin: 0.0.23, matching `blood-grimoire/grimoire` and `blood-grimoire/bloodhook-defense`.
- Every Blood package sets `caps: []`. In Blood 0.0.23 an omitted `caps` field allows every capability.

## Pipeline

Blood 0.0.23 compiles `web` to a `wasm32-unknown-unknown` cdylib:

```sh
blood build web --emit cdylib --target wasm32-unknown-unknown -o build/blood10do.wasm
```

The built module must list zero host imports. `tools/check_wasm_imports.py` reads the wasm import section and exits non-zero if any import is present. The browser host instantiates the module with an empty import object.

The page is static files: `host/index.html`, `host/main.js`, `host/audio-worklet.js`, `host/style.css`, and the built `blood10do.wasm`. `./tools/build.sh` packs those files, plus `favicon.svg` and `.nojekyll`, into `dist/`. `tools/pack.py` also writes `dist/blood10do-standalone.html`, a single file that embeds the CSS, JS, AudioWorklet, and base64 wasm. The host makes no third-party network requests.

## Clean-room architecture

Public hardware documents are the source for the core: the SNESdev wiki, fullsnes, and the WDC 65C816 manual. LakeSnes may be run as an oracle to compare outputs. LakeSnes code is not copied, ported, or translated.

The core package (`core/`) owns machine state. The web package (`web/`) owns the C-ABI exports. The browser host owns canvas drawing, local file input, keyboard, and the Gamepad API. The host holds no emulation rule.

Phase 0 does not emulate the SNES. The core holds a 256x224 RGBA framebuffer, an input bitmask, and a frame counter. `run_frame` paints a deterministic test pattern that moves with the frame counter and changes when input bits are set. That spike proves the Blood-to-wasm pipeline, the C-ABI, and the browser shell.

## Core / host C-ABI

The wasm module exports memory plus these functions:

| Export | Role |
| --- | --- |
| `snes_init` | Create the machine, store it in a `std.hot.box_new` handle, return 0 on success. |
| `snes_load_rom` | Accept ROM bytes. Phase 0 records the length and does not execute the image. |
| `snes_run_frame` | Advance one frame and write the framebuffer. |
| `snes_framebuffer_ptr` | Byte offset of the RGBA framebuffer in wasm memory. |
| `snes_framebuffer_len` | Framebuffer length in bytes. Phase 0 length is 256 * 224 * 4. |
| `snes_audio_ptr` | Byte offset of the audio buffer. |
| `snes_audio_len` | Audio buffer length in bytes. Phase 0 is a silent interleaved stereo i16 block. |
| `snes_dsp_log_enable` | Start or stop recording S-DSP register writes as `(register, value)` byte pairs. |
| `snes_dsp_log_clear` | Drop the recorded S-DSP write log. |
| `snes_dsp_log_ptr` | Byte offset of the S-DSP write log. Zero when the log is empty. |
| `snes_dsp_log_len` | S-DSP write log length in bytes. |
| `snes_set_input` | Set the host input bitmask for the next frame. |
| `snes_sram_ptr` | Byte offset of the SRAM buffer. |
| `snes_sram_len` | SRAM length in bytes. Zero when the loaded cartridge has no SRAM. |
| `snes_sram_dirty` | 1 when cartridge SRAM was written since the last clear or load. |
| `snes_sram_clear_dirty` | Clear the SRAM dirty flag after the host persists it. |
| `snes_load_sram` | Copy a raw `.srm` image into cartridge SRAM. |
| `snes_cart_checksum` | Cartridge header checksum, used with the title as a local save key. |

A `[u8]` argument crosses as `(ptr, len)`. The host allocates that scratch with `blood_alloc` and releases it with `blood_free`. After any call that can grow wasm memory, the host rebuilds typed-array views on `memory.buffer`.

Host input bitmask, used by `snes_set_input`:

| Bit | Button |
| --- | --- |
| 0 | B |
| 1 | Y |
| 2 | Select |
| 3 | Start |
| 4 | Up |
| 5 | Down |
| 6 | Left |
| 7 | Right |
| 8 | A |
| 9 | X |
| 10 | L |
| 11 | R |

This bitmask is the browser ABI. Mapping it onto SNES `$4218`/`$4219` is a later core task.

`snes_init` keeps one machine handle inside the module. The page does not pass the handle on later calls.

## Capability and trust boundary

Three layers are separate. A claim that belongs to one layer is not evidence for another.

### What the compiler enforces

- `caps: []` on `core/package.blood` and `web/package.blood` denies host capabilities: filesystem, network, process, environment, stdio, tty, clock, random, database, and scheduler.
- Blood effect checking refuses a function that needs a capability the package does not list.
- Overflow traps by default. Wrapping arithmetic is marked `@overflow(wrap)`.
- The wasm import check is a separate tool, not the compiler. The compiler can still emit a module with imports if the package declares host FFI. This tree forbids that: the web package's FFI symbols are its own exports and the local `blood10do_*` helpers linked from `web/hold.c`.

Blood 0.0.23 also documents a limit: `caps` does not restrict a capability a caller passes in through `needs`. Phase 0 packages declare no such caller-passed host services.

### What the browser environment enforces

- The wasm sandbox: the module runs with the imports the page supplies. This page supplies none.
- Same-origin policy and the page CSP: scripts, styles, wasm, and `fetch` stay on this origin. The CSP is a meta tag in `host/index.html`.
- Local BYO-ROM: the file input reads bytes in the browser and copies them into wasm memory. The page does not upload the file.

The browser does not enforce clean-room authorship, ROM copyright, or honesty of accuracy claims.

### What stands on discipline alone

- No copyrighted ROM is committed or hosted.
- The core stays clean-room. LakeSnes stays an oracle.
- Accuracy claims stay inside the evidence in `RECEIPTS.md` and later test logs.
- Every Blood package keeps an explicit `caps: []`.
- A SanguineOS embed ships only after Mike's OK. The Pages workflow publishes `dist/` after the repository Pages source is set to GitHub Actions.

## Verification strategy

Phase 0 evidence is the Blood check/test/lint run, the wasm build, the zero-import check, the Node ABI smoke, and the Python checker tests. Later phases add:

- `SingleStepTests/65816` (MIT): instruction-level 65816 vectors.
- `undisbeliever/snes-test-roms` (Zlib): SNES test ROMs, fetched for local runs, not committed here unless the license and Mike's OK both allow a specific vendoring.
- `PeterLemon/SNES`: unvendored and run-only. The repository has no license file. ROMs and sources from that tree are not copied into blood10do.
- `blood-grimoire/blood-tribunal`: one-way dependency. The tribunal may depend on blood10do for property and regression checks. blood10do does not depend on the tribunal.

A passing sample is evidence. A passing sample is not a proof of cycle accuracy.

## Phased roadmap

**Phase 0.** Spec, MIT license, `caps: []` packages, zero-import wasm spike, static browser shell, import checker. This document and PR #1.

**Phase 1.** Clean-room 65C816 interpreter, bus, and cartridge loader for LoROM, HiROM, and ExHiROM, including SRAM windows and coprocessor rejection. Run `SingleStepTests/65816`. Framebuffer still comes from the Phase 0 test pattern until the PPU is ready.

**Phase 2.** Scanline PPU, DMA/HDMA, SNES I/O, NMI/IRQ, and joypad. A supported ROM produces a visible frame. Audio stays silent behind a temporary APU IPL stub until Phase 3. Run selected `undisbeliever/snes-test-roms` images locally.

**Phase 3.** Clean-room SPC700, S-DSP, live CPU/APU ports, 32 kHz stereo output, browser AudioWorklet playback, and cartridge SRAM persistence through IndexedDB and raw `.srm` files. Run `SingleStepTests/spc700`. Cycle-accurate DSP pipeline timing and LakeSnes oracle compares remain later work.

APU time is paid in SPC cycles. `Machine.step_apu` converts CPU cycles with the NTSC ratio 17088/47160, then runs SPC700 instructions until that many SPC cycles have elapsed. A taken SPC700 branch ticks those extra cycles through the DSP. Each NTSC frame emits 534 stereo samples at 32 kHz, or 533 when an instruction overshoots the frame budget and the leftover cycle is carried as lag.

Echo RAM stores a 15-bit sample left-aligned in 16 bits. The mixer result is clamped, the low bit is dropped, and the word is written as-is. Reading shifts that word right by one. Echo feedback, the 8-tap FIR, eight-voice mix clamping, noise, and pitch modulation are covered by synthetic DSP tests. `tools/audio_diag.mjs <rom> --wav out.wav --frames N` writes a 32 kHz stereo WAV and a per-register DSP write log for a local ROM.

**Phase 4.** Polished static shell, packed `dist/` and standalone HTML, GitHub Actions CI, and a Pages deploy workflow. SanguineOS embed later, same wasm bytes, same C-ABI.

## Out of scope for v1

Coprocessors (SA-1, Super FX, DSP, CX4, S-DD1, SPC7110, and the rest). Cycle-accurate claims without recorded tests. Hosted ROM libraries. Network ROM loading.
