#!/usr/bin/env node
// Regression: a 500 Hz BRR square must land near 500 Hz, not hiss, and each
// NTSC frame must emit about 534 stereo samples.
import fs from "node:fs";
import { makeSquareRom, analyze } from "./audio_diag.mjs";

const wasmPath = "build/blood10do.wasm";
const bytes = fs.readFileSync(wasmPath);
const compiled = await WebAssembly.compile(bytes);
if (WebAssembly.Module.imports(compiled).length !== 0) {
  console.error("wasm imports");
  process.exit(1);
}
const instance = await WebAssembly.instantiate(compiled, {});
const e = instance.exports;
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
if ((e.snes_init() >>> 0) !== 0) process.exit(1);

const rom = makeSquareRom();
const ptr = e.blood_alloc(rom.length, 1) >>> 0;
new Uint8Array(e.memory.buffer, ptr, rom.length).set(rom);
if ((e.snes_load_rom(ptr, rom.length) >>> 0) !== 0) {
  console.error("square ROM failed to load");
  process.exit(1);
}
e.blood_free(ptr, rom.length);

const left = [];
const sampleCounts = [];
for (let f = 0; f < 60; f++) {
  e.snes_run_frame();
  const ap = e.snes_audio_ptr() >>> 0;
  const al = e.snes_audio_len() >>> 0;
  if (al !== 534 * 4) {
    console.error("unexpected audio length", al);
    process.exit(1);
  }
  const pcm = new Int16Array(e.memory.buffer, ap, al >> 1);
  let lastNz = -1;
  for (let i = 0; i < pcm.length; i += 2) {
    left.push(pcm[i]);
    if (pcm[i] !== 0) lastNz = i >> 1;
  }
  sampleCounts.push(lastNz + 1);
}
const stats = analyze(left);
const settled = sampleCounts.slice(20);
const badCount = settled.filter((n) => n < 533 || n > 534);
const report = {
  rms: Number(stats.rms.toFixed(2)),
  peak: stats.peak,
  dominant_hz: Math.round(stats.dominant_hz),
  spectral_centroid_hz: Number(stats.spectral_centroid_hz.toFixed(1)),
  highband_frac_ge_4k: Number(stats.highband_frac_ge_4k.toFixed(3)),
  zero_cross_hz: Number(stats.zero_cross_hz.toFixed(1)),
  sample_counts_tail: settled.slice(-5),
};
console.log(JSON.stringify(report));
if (stats.rms < 1000) {
  console.error("square tone RMS too low", stats.rms);
  process.exit(1);
}
if (stats.dominant_hz < 400 || stats.dominant_hz > 600) {
  console.error("square tone dominant frequency not near 500 Hz", stats.dominant_hz);
  process.exit(1);
}
if (stats.highband_frac_ge_4k > 0.35) {
  console.error("square tone looks like hiss", stats.highband_frac_ge_4k);
  process.exit(1);
}
if (badCount.length) {
  console.error("sample count per frame not 533-534", badCount.slice(0, 8));
  process.exit(1);
}
