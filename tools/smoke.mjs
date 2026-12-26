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
const rom = Uint8Array.from([0x53, 0x4e, 0x45, 0x53]);
const romPtr = e.blood_alloc(rom.length, 1) >>> 0;
new Uint8Array(e.memory.buffer, romPtr, rom.length).set(rom);
const loadRc = e.snes_load_rom(romPtr, rom.length) >>> 0;
if (loadRc !== 0 && loadRc !== 3) {
  console.error("snes_load_rom failed", loadRc);
  process.exit(1);
}
e.blood_free(romPtr, rom.length);
e.snes_set_input(128); // RIGHT
e.snes_run_frame();
const fbPtr = e.snes_framebuffer_ptr() >>> 0;
const fbLen = e.snes_framebuffer_len() >>> 0;
if (fbLen !== 256 * 224 * 4) {
  console.error("unexpected framebuffer length", fbLen);
  process.exit(1);
}
const fb = new Uint8Array(e.memory.buffer, fbPtr, fbLen);
if (fb[3] !== 255) {
  console.error("framebuffer alpha is not opaque");
  process.exit(1);
}
const audioLen = e.snes_audio_len() >>> 0;
const sramLen = e.snes_sram_len() >>> 0;
if (audioLen === 0 || sramLen === 0) {
  console.error("audio or sram length is zero");
  process.exit(1);
}
console.log(
  JSON.stringify({
    imports: 0,
    framebuffer_len: fbLen,
    audio_len: audioLen,
    sram_len: sramLen,
    first_pixel: [fb[0], fb[1], fb[2], fb[3]],
  }),
);
