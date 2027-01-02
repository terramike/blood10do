#!/usr/bin/env node
// Headless audio diagnostic. Builds nothing commercial. Pass a local ROM path
// or omit it to run the built-in square-tone upload ROM.
import fs from "node:fs";
import path from "node:path";

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

function fillHeader(rom, title) {
  for (let i = 0; i < 21; i++) rom[0x7fc0 + i] = i < title.length ? title.charCodeAt(i) : 0x20;
  rom[0x7fd5] = 0x20;
  rom[0x7fd6] = 0x00;
  rom[0x7fd7] = 0x08;
  rom[0x7fdc] = 0xff;
  rom[0x7fdd] = 0xff;
  rom[0x7ffc] = 0x00;
  rom[0x7ffd] = 0x80;
}

export function makeSquareRom() {
  const prog = [];
  const wr = (addr, val) => {
    prog.push(0x8f, addr, 0xf2);
    prog.push(0x8f, val, 0xf3);
  };
  wr(0x5d, 0x04);
  wr(0x0c, 0x7f);
  wr(0x1c, 0x7f);
  wr(0x6c, 0x20);
  wr(0x00, 0x7f);
  wr(0x01, 0x7f);
  wr(0x02, 0x00);
  wr(0x03, 0x08);
  wr(0x04, 0x00);
  wr(0x05, 0x00);
  wr(0x07, 0x7f);
  wr(0x4c, 0x01);
  prog.push(0x2f, 0xfe);
  const brr = new Uint8Array(18);
  brr[0] = 0xc0;
  for (let i = 1; i < 9; i++) brr[i] = 0x33;
  brr[9] = 0xc3;
  for (let i = 10; i < 18; i++) brr[i] = 0xcc;
  const dir = Uint8Array.from([0x00, 0x03, 0x00, 0x03]);
  const rom = new Uint8Array(0x8000);
  fillHeader(rom, "SQUARE TONE");
  rom.set(Uint8Array.from(prog), 0x0200);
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

function fftMag(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1, wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
        const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const nRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nRe;
      }
    }
  }
  const mag = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

export function analyze(left, sampleRate = 32000) {
  const n = left.length;
  let sum = 0, sumSq = 0, peak = 0, zc = 0;
  let min = 32767, max = -32768;
  const hist = new Array(16).fill(0);
  for (let i = 0; i < n; i++) {
    const v = left[i];
    sum += v;
    sumSq += v * v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    if (v < min) min = v;
    if (v > max) max = v;
    if (i && ((left[i - 1] >= 0) !== (v >= 0))) zc++;
    hist[Math.min(15, Math.floor(((v + 32768) / 65536) * 16))]++;
  }
  const N = 1024;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const start = Math.max(0, n - N);
  for (let i = 0; i < N; i++) {
    const w = 0.5 * (1 - Math.cos(2 * Math.PI * i / (N - 1)));
    re[i] = (left[start + i] || 0) * w;
  }
  const mag = fftMag(re, im);
  let best = 1, bestMag = 0, high = 0, all = 0, centNum = 0;
  for (let i = 1; i < mag.length; i++) {
    all += mag[i];
    centNum += i * mag[i];
    if (i * sampleRate / N >= 4000) high += mag[i];
    if (mag[i] > bestMag) { bestMag = mag[i]; best = i; }
  }
  return {
    samples: n,
    mean: sum / n,
    rms: Math.sqrt(sumSq / n),
    peak, min, max,
    zero_cross_hz: (zc / 2) * sampleRate / n,
    hist,
    dominant_hz: best * sampleRate / N,
    spectral_centroid_hz: all ? (centNum / all) * sampleRate / N : 0,
    highband_frac_ge_4k: all ? high / all : 0,
  };
}

if (isMain) {
  const wasmPath = process.argv[2] || "build/blood10do.wasm";
  const romPath = process.argv[3] || "";
  const frames = Number(process.argv[4] || 90);
  const bytes = fs.readFileSync(wasmPath);
  const compiled = await WebAssembly.compile(bytes);
  const instance = await WebAssembly.instantiate(compiled, {});
  const e = instance.exports;
  if (e.__wasm_call_ctors) e.__wasm_call_ctors();
  if ((e.snes_init() >>> 0) !== 0) throw new Error("snes_init failed");

  function loadRom(rom) {
    const ptr = e.blood_alloc(rom.length, 1) >>> 0;
    new Uint8Array(e.memory.buffer, ptr, rom.length).set(rom);
    const rc = e.snes_load_rom(ptr, rom.length) >>> 0;
    e.blood_free(ptr, rom.length);
    return rc;
  }

  function readLeft() {
    const ap = e.snes_audio_ptr() >>> 0;
    const al = e.snes_audio_len() >>> 0;
    const pcm = new Int16Array(e.memory.buffer, ap, al >> 1);
    const left = [];
    let nonzero = 0;
    for (let i = 0; i < pcm.length; i += 2) {
      left.push(pcm[i]);
      if (pcm[i]) nonzero++;
    }
    return { left, nonzero, samples: left.length };
  }

  const rom = romPath ? new Uint8Array(fs.readFileSync(romPath)) : makeSquareRom();
  const label = romPath ? path.basename(romPath) : "square-tone";
  if (loadRom(rom) !== 0) {
    console.error("load failed", label);
    process.exit(1);
  }
  const all = [];
  const perFrame = [];
  for (let f = 0; f < frames; f++) {
    e.snes_run_frame();
    const cur = readLeft();
    all.push(...cur.left);
    if (f < 4 || f === frames - 1) {
      perFrame.push({ f, samples: cur.samples, nonzero: cur.nonzero, first: cur.left[0], last: cur.left[cur.left.length - 1] });
    }
  }
  const stats = analyze(all);
  console.log(JSON.stringify({ label, load: 0, frames, perFrame, ...stats }, null, 2));
}
