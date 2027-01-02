import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wasmPath = path.join(root, "build", "blood10do.wasm");
const bytes = fs.readFileSync(wasmPath);
const compiled = await WebAssembly.compile(bytes);
const imports = WebAssembly.Module.imports(compiled);
if (imports.length !== 0) {
  console.error("imports:", imports);
  process.exit(1);
}
const need = [
  "memory",
  "blood_alloc",
  "blood_free",
  "snes_init",
  "snes_load_rom",
  "snes_run_frame",
  "snes_framebuffer_ptr",
  "snes_framebuffer_len",
  "snes_audio_ptr",
  "snes_audio_len",
  "snes_set_input",
  "snes_sram_ptr",
  "snes_sram_len",
  "snes_load_sram",
  "snes_sram_dirty",
  "snes_dsp_log_enable",
  "snes_dsp_log_clear",
  "snes_dsp_log_ptr",
  "snes_dsp_log_len",
];
const exported = new Set(WebAssembly.Module.exports(compiled).map((e) => e.name));
for (const name of need) {
  if (!exported.has(name)) {
    console.error("missing export", name);
    process.exit(1);
  }
}
const instance = await WebAssembly.instantiate(compiled, {});
const e = instance.exports;
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
if ((e.snes_init() >>> 0) !== 0) {
  console.error("snes_init failed");
  process.exit(1);
}

function loadRom(rom) {
  const ptr = e.blood_alloc(rom.length, 1) >>> 0;
  new Uint8Array(e.memory.buffer, ptr, rom.length).set(rom);
  const rc = e.snes_load_rom(ptr, rom.length) >>> 0;
  e.blood_free(ptr, rom.length);
  return rc;
}

function fillHeader(rom, title, cartType, sramCode) {
  for (let i = 0; i < 21; i++) rom[0x7fc0 + i] = i < title.length ? title.charCodeAt(i) : 0x20;
  rom[0x7fd5] = 0x20;
  rom[0x7fd6] = cartType;
  rom[0x7fd7] = 0x08;
  rom[0x7fd8] = sramCode;
  rom[0x7fdc] = 0xff;
  rom[0x7fdd] = 0xff;
  rom[0x7ffc] = 0x00;
  rom[0x7ffd] = 0x80;
}

function spcToneProgram() {
  const prog = [];
  const wr = (addr, val) => {
    prog.push(0x8f, addr, 0xf2);
    prog.push(0x8f, val, 0xf3);
  };
  wr(0x5d, 0x04); // DIR page $0400
  wr(0x0c, 0x7f);
  wr(0x1c, 0x7f);
  wr(0x6c, 0x20); // unmute, echo writes disabled
  wr(0x00, 0x7f);
  wr(0x01, 0x7f);
  wr(0x02, 0x00);
  wr(0x03, 0x10);
  wr(0x04, 0x00);
  wr(0x05, 0x00);
  wr(0x07, 0x7f);
  wr(0x4c, 0x01);
  prog.push(0x2f, 0xfe); // BRA *
  return Uint8Array.from(prog);
}

function spcBrrBlock() {
  const out = new Uint8Array(9);
  out[0] = 0xc3;
  for (let i = 1; i < 9; i++) out[i] = 0x77;
  return out;
}

function spcDirEntry() {
  return Uint8Array.from([0x00, 0x03, 0x00, 0x03]);
}

function makeAudioRom() {
  const rom = new Uint8Array(0x8000);
  fillHeader(rom, "PHASE3 AUDIO", 0x00, 0x00);
  const prog = spcToneProgram();
  const brr = spcBrrBlock();
  const dir = spcDirEntry();
  rom.set(prog, 0x0200);
  rom.set(brr, 0x0300);
  rom.set(dir, 0x0400);
  let pc = 0;
  const emit = (...xs) => { for (const x of xs) rom[pc++] = x; };
  const waitPort = (port, value) => {
    const top = pc;
    emit(0xad, port, 0x21);
    emit(0xc9, value);
    emit(0xd0, (top - (pc + 2)) & 0xff);
  };
  const upload = (addrLo, addrHi, dataAddr, len, first) => {
    emit(0xa9, addrLo, 0x8d, 0x42, 0x21);
    emit(0xa9, addrHi, 0x8d, 0x43, 0x21);
    emit(0xa9, 0x01, 0x8d, 0x41, 0x21);
    if (first) {
      emit(0xa9, 0xcc, 0x8d, 0x40, 0x21);
      waitPort(0x40, 0xcc);
    } else {
      emit(0xad, 0x40, 0x21, 0x1a, 0x1a, 0x8d, 0x40, 0x21);
      const w = pc;
      emit(0xcd, 0x40, 0x21);
      emit(0xd0, (w - (pc + 2)) & 0xff);
    }
    emit(0xa2, 0x00);
    const loop = pc;
    emit(0xbd, dataAddr & 0xff, (dataAddr >> 8) & 0xff);
    emit(0x8d, 0x41, 0x21);
    emit(0x8a, 0x8d, 0x40, 0x21);
    const waitb = pc;
    emit(0xcd, 0x40, 0x21);
    emit(0xd0, (waitb - (pc + 2)) & 0xff);
    emit(0xe8, 0xe0, len);
    emit(0xd0, (loop - (pc + 2)) & 0xff);
  };
  emit(0x78);
  waitPort(0x40, 0xaa);
  waitPort(0x41, 0xbb);
  upload(0x00, 0x02, 0x8200, prog.length, true);
  upload(0x00, 0x03, 0x8300, brr.length, false);
  upload(0x00, 0x04, 0x8400, dir.length, false);
  emit(0xa9, 0x00, 0x8d, 0x42, 0x21);
  emit(0xa9, 0x02, 0x8d, 0x43, 0x21);
  emit(0x9c, 0x41, 0x21);
  emit(0xad, 0x40, 0x21, 0x1a, 0x1a, 0x8d, 0x40, 0x21);
  const waitend = pc;
  emit(0xcd, 0x40, 0x21);
  emit(0xd0, (waitend - (pc + 2)) & 0xff);
  emit(0x80, 0xfe);
  return rom;
}

function makeSramRom() {
  const rom = new Uint8Array(0x8000);
  fillHeader(rom, "PHASE3 SRAM", 0x02, 0x01);
  rom[0] = 0x78;
  rom[1] = 0xa9;
  rom[2] = 0x5a;
  rom[3] = 0x8f;
  rom[4] = 0x00;
  rom[5] = 0x00;
  rom[6] = 0x70; // STA $700000
  rom[7] = 0x80;
  rom[8] = 0xfe;
  return rom;
}

const dummy = Uint8Array.from([0x53, 0x4e, 0x45, 0x53]);
const loadRc = loadRom(dummy);
if (loadRc !== 0 && loadRc !== 3) {
  console.error("snes_load_rom failed", loadRc);
  process.exit(1);
}
e.snes_set_input(128);
e.snes_run_frame();
const fbPtr = e.snes_framebuffer_ptr() >>> 0;
const fbLen = e.snes_framebuffer_len() >>> 0;
if (fbLen !== 256 * 224 * 4) {
  console.error("unexpected framebuffer length", fbLen);
  process.exit(1);
}
const fb = Uint8Array.from(new Uint8Array(e.memory.buffer, fbPtr, fbLen));
if (fb[3] !== 255) {
  console.error("framebuffer alpha is not opaque");
  process.exit(1);
}

if ((e.snes_init() >>> 0) !== 0) process.exit(1);
const audioRom = makeAudioRom();
if (loadRom(audioRom) !== 0) {
  console.error("audio ROM failed to load");
  process.exit(1);
}
let nonzero = 0;
let peak = 0;
for (let i = 0; i < 90; i++) {
  e.snes_run_frame();
  const ap = e.snes_audio_ptr() >>> 0;
  const al = e.snes_audio_len() >>> 0;
  const pcm = new Int16Array(e.memory.buffer, ap, al >> 1);
  for (let s = 0; s < pcm.length; s++) {
    const v = Math.abs(pcm[s]);
    if (v) nonzero++;
    if (v > peak) peak = v;
  }
}
if (nonzero === 0) {
  console.error("synthesized audio stayed silent");
  process.exit(1);
}

if ((e.snes_init() >>> 0) !== 0) process.exit(1);
const sramRom = makeSramRom();
if (loadRom(sramRom) !== 0) {
  console.error("SRAM ROM failed to load");
  process.exit(1);
}
e.snes_run_frame();
e.snes_run_frame();
const sramLen = e.snes_sram_len() >>> 0;
if (sramLen !== 2048) {
  console.error("expected 2048-byte SRAM", sramLen);
  process.exit(1);
}
const sramPtr = e.snes_sram_ptr() >>> 0;
const written = new Uint8Array(e.memory.buffer, sramPtr, sramLen)[0];
if (written !== 0x5a) {
  console.error("SRAM write did not land", written);
  process.exit(1);
}
const snap = Uint8Array.from(new Uint8Array(e.memory.buffer, sramPtr, sramLen));
const zero = new Uint8Array(sramLen);
const zptr = e.blood_alloc(sramLen, 1) >>> 0;
new Uint8Array(e.memory.buffer, zptr, sramLen).set(zero);
e.snes_load_sram(zptr, sramLen);
e.blood_free(zptr, sramLen);
const sptr = e.blood_alloc(sramLen, 1) >>> 0;
new Uint8Array(e.memory.buffer, sptr, sramLen).set(snap);
const src = e.snes_load_sram(sptr, sramLen) >>> 0;
e.blood_free(sptr, sramLen);
const restored = new Uint8Array(e.memory.buffer, e.snes_sram_ptr() >>> 0, sramLen)[0];
if (src !== 0 || restored !== 0x5a) {
  console.error("SRAM roundtrip failed", src, restored);
  process.exit(1);
}

console.log(JSON.stringify({
  imports: 0,
  framebuffer_len: fbLen,
  audio_len: e.snes_audio_len() >>> 0,
  sram_len: sramLen,
  first_pixel: [fb[0], fb[1], fb[2], fb[3]],
  audio_nonzero: nonzero,
  audio_peak: peak,
  sram_roundtrip: restored,
}));
