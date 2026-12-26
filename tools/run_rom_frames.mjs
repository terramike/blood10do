import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wasmPath = path.join(root, "build", "blood10do.wasm");
const romPath = process.argv[2];
const frames = Number(process.argv[3] || "8");
const input = Number(process.argv[4] || "0");
if (!romPath) {
  console.error("usage: node tools/run_rom_frames.mjs ROM [frames] [input]");
  process.exit(2);
}

const wasmBytes = fs.readFileSync(wasmPath);
const compiled = await WebAssembly.compile(wasmBytes);
if (WebAssembly.Module.imports(compiled).length !== 0) {
  console.error("wasm imports are not zero");
  process.exit(1);
}
const instance = await WebAssembly.instantiate(compiled, {});
const e = instance.exports;
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
if ((e.snes_init() >>> 0) !== 0) {
  console.error("snes_init failed");
  process.exit(1);
}
const rom = fs.readFileSync(romPath);
const ptr = e.blood_alloc(rom.length, 1) >>> 0;
new Uint8Array(e.memory.buffer, ptr, rom.length).set(rom);
const rc = e.snes_load_rom(ptr, rom.length) >>> 0;
e.blood_free(ptr, rom.length);
e.snes_set_input(input >>> 0);
for (let i = 0; i < frames; i++) e.snes_run_frame();
const fbPtr = e.snes_framebuffer_ptr() >>> 0;
const fbLen = e.snes_framebuffer_len() >>> 0;
const fb = Buffer.from(new Uint8Array(e.memory.buffer, fbPtr, fbLen));
const hash = crypto.createHash("sha256").update(fb).digest("hex");
let nonzero = 0;
for (let i = 0; i < fb.length; i += 4) {
  if (fb[i] || fb[i + 1] || fb[i + 2]) nonzero++;
}
const outPpm = process.argv[5];
if (outPpm) {
  const header = Buffer.from(`P6\n256 224\n255\n`);
  const rgb = Buffer.alloc(256 * 224 * 3);
  for (let i = 0, j = 0; i < fb.length; i += 4, j += 3) {
    rgb[j] = fb[i];
    rgb[j + 1] = fb[i + 1];
    rgb[j + 2] = fb[i + 2];
  }
  fs.writeFileSync(outPpm, Buffer.concat([header, rgb]));
}
console.log(JSON.stringify({
  rom: path.basename(romPath),
  load: rc,
  frames,
  hash,
  nonzero_pixels: nonzero,
  first_pixel: [fb[0], fb[1], fb[2], fb[3]],
}));
