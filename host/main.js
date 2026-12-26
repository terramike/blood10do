(() => {
  const WIDTH = 256;
  const HEIGHT = 224;
  const BTN = {
    B: 1, Y: 2, SELECT: 4, START: 8,
    UP: 16, DOWN: 32, LEFT: 64, RIGHT: 128,
    A: 256, X: 512, L: 1024, R: 2048,
  };
  const KEYS = {
    KeyZ: BTN.B, KeyX: BTN.A, KeyA: BTN.Y, KeyS: BTN.X,
    KeyQ: BTN.L, KeyW: BTN.R, Enter: BTN.START, ShiftLeft: BTN.SELECT, ShiftRight: BTN.SELECT,
    ArrowUp: BTN.UP, ArrowDown: BTN.DOWN, ArrowLeft: BTN.LEFT, ArrowRight: BTN.RIGHT,
  };
  const ROM_EXT = [".sfc", ".smc", ".fig", ".swc"];

  const canvas = document.getElementById("view");
  const viewport = document.getElementById("viewport");
  const stage = document.getElementById("stage");
  const statusEl = document.getElementById("status");
  const romInput = document.getElementById("rom");
  const srmInput = document.getElementById("srm-load");
  const srmSave = document.getElementById("srm-save");
  const audioUnlock = document.getElementById("audio-unlock");
  const muteBtn = document.getElementById("mute");
  const volumeInput = document.getElementById("volume");
  const pauseBtn = document.getElementById("pause");
  const resetBtn = document.getElementById("reset");
  const fullscreenBtn = document.getElementById("fullscreen");
  const aspectBtn = document.getElementById("aspect");
  const statTitle = document.getElementById("stat-title");
  const statMapper = document.getElementById("stat-mapper");
  const statFps = document.getElementById("stat-fps");
  const statFrames = document.getElementById("stat-frames");
  const statSram = document.getElementById("stat-sram");
  const ctx = canvas.getContext("2d", { alpha: false });
  const keys = new Set();

  let wasm = null;
  let memory = null;
  let image = ctx.createImageData(WIDTH, HEIGHT);
  let audioCtx = null;
  let audioNode = null;
  let romKey = "";
  let lastRom = null;
  let paused = false;
  let muted = false;
  let aspectCrt = false;
  let hostFrames = 0;
  let fpsFrames = 0;
  let fpsStamp = 0;
  let workletObjectUrl = "";

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function refreshMemory() {
    memory = wasm.memory;
  }

  function u8View(ptr, len) {
    refreshMemory();
    return new Uint8Array(memory.buffer, ptr >>> 0, len >>> 0);
  }

  function keyMask() {
    let mask = 0;
    for (const code of keys) {
      mask |= KEYS[code] || 0;
    }
    return mask >>> 0;
  }

  function firstPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    if (!pads) return null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i]) return pads[i];
    }
    return null;
  }

  function padMask() {
    const pad = firstPad();
    if (!pad) return 0;
    let mask = 0;
    const pressed = (i) => pad.buttons[i] && pad.buttons[i].pressed;
    if (pressed(0)) mask |= BTN.B;
    if (pressed(1)) mask |= BTN.A;
    if (pressed(2)) mask |= BTN.Y;
    if (pressed(3)) mask |= BTN.X;
    if (pressed(4)) mask |= BTN.L;
    if (pressed(5)) mask |= BTN.R;
    if (pressed(8)) mask |= BTN.SELECT;
    if (pressed(9)) mask |= BTN.START;
    if (pressed(12) || pad.axes[1] < -0.5) mask |= BTN.UP;
    if (pressed(13) || pad.axes[1] > 0.5) mask |= BTN.DOWN;
    if (pressed(14) || pad.axes[0] < -0.5) mask |= BTN.LEFT;
    if (pressed(15) || pad.axes[0] > 0.5) mask |= BTN.RIGHT;
    return mask >>> 0;
  }

  function sramBytes() {
    if (!wasm || !wasm.snes_sram_len) return new Uint8Array(0);
    const ptr = wasm.snes_sram_ptr() >>> 0;
    const len = wasm.snes_sram_len() >>> 0;
    if (!len) return new Uint8Array(0);
    return new Uint8Array(u8View(ptr, len));
  }

  function titleText() {
    if (!wasm || !wasm.snes_cart_title_ptr || !wasm.snes_cart_title_len) return "";
    const tptr = wasm.snes_cart_title_ptr() >>> 0;
    const tlen = wasm.snes_cart_title_len() >>> 0;
    if (!tptr || !tlen) return "";
    return Array.from(u8View(tptr, tlen)).map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : " ")).join("").trim();
  }

  function mapperName() {
    const mapperId = wasm && wasm.snes_cart_mapper ? wasm.snes_cart_mapper() >>> 0 : 0;
    return mapperId === 1 ? "LoROM" : mapperId === 2 ? "HiROM" : mapperId === 3 ? "ExHiROM" : "—";
  }

  function sramLabel() {
    const len = wasm && wasm.snes_sram_len ? wasm.snes_sram_len() >>> 0 : 0;
    if (!len) return "none";
    const dirty = wasm.snes_sram_dirty && (wasm.snes_sram_dirty() >>> 0) !== 0;
    return dirty ? len + " B dirty" : len + " B clean";
  }

  function refreshStatusBar(fps) {
    if (statTitle) statTitle.textContent = titleText() || (lastRom ? lastRom.name : "none");
    if (statMapper) statMapper.textContent = lastRom ? mapperName() : "—";
    if (statFps) statFps.textContent = String(fps);
    if (statFrames) statFrames.textContent = String(hostFrames);
    if (statSram) statSram.textContent = sramLabel();
  }

  function makeRomKey() {
    const checksum = wasm.snes_cart_checksum ? wasm.snes_cart_checksum() >>> 0 : 0;
    const title = titleText();
    let hash = 2166136261;
    for (let i = 0; i < title.length; i++) {
      hash ^= title.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return "sram:" + checksum.toString(16) + ":" + (hash >>> 0).toString(16);
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("blood10do", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("sram")) db.createObjectStore("sram");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("sram", "readonly");
      const req = tx.objectStore("sram").get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(key, bytes) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("sram", "readwrite");
      tx.objectStore("sram").put(bytes, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function restoreSram() {
    if (!romKey || !wasm.snes_load_sram) return;
    const stored = await idbGet(romKey);
    if (!stored) return;
    const bytes = stored instanceof Uint8Array ? stored : new Uint8Array(stored);
    const ptr = wasm.blood_alloc(bytes.length, 1) >>> 0;
    if (!ptr) return;
    u8View(ptr, bytes.length).set(bytes);
    wasm.snes_load_sram(ptr, bytes.length);
    wasm.blood_free(ptr, bytes.length);
  }

  async function persistSram() {
    if (!romKey || !wasm.snes_sram_dirty || (wasm.snes_sram_dirty() >>> 0) === 0) return;
    const bytes = sramBytes();
    if (!bytes.length) return;
    await idbPut(romKey, bytes);
    if (wasm.snes_sram_clear_dirty) wasm.snes_sram_clear_dirty();
  }

  function decodeB64(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  async function wasmBytes() {
    if (globalThis.BLOOD10DO_WASM_B64) return decodeB64(globalThis.BLOOD10DO_WASM_B64);
    const res = await fetch("blood10do.wasm");
    if (!res.ok) throw new Error("Could not fetch blood10do.wasm from this origin. Run tools/build.sh first.");
    return res.arrayBuffer();
  }

  function workletModuleUrl() {
    if (globalThis.BLOOD10DO_WORKLET_SRC) {
      if (workletObjectUrl) URL.revokeObjectURL(workletObjectUrl);
      const blob = new Blob([globalThis.BLOOD10DO_WORKLET_SRC], { type: "text/javascript" });
      workletObjectUrl = URL.createObjectURL(blob);
      return workletObjectUrl;
    }
    return "audio-worklet.js";
  }

  function pushAudio() {
    if (!audioNode || !wasm) return;
    const ptr = wasm.snes_audio_ptr() >>> 0;
    const len = wasm.snes_audio_len() >>> 0;
    if (!ptr || len < 4) return;
    refreshMemory();
    const pcm = new Int16Array(memory.buffer, ptr, len >> 1);
    audioNode.port.postMessage({ type: "pcm", samples: new Int16Array(pcm) });
  }

  async function unlockAudio() {
    if (!audioCtx) {
      audioCtx = new AudioContext();
      await audioCtx.audioWorklet.addModule(workletModuleUrl());
      audioNode = new AudioWorkletNode(audioCtx, "blood10do-audio", { outputChannelCount: [2] });
      audioNode.connect(audioCtx.destination);
      audioNode.port.postMessage({ type: "volume", value: Number(volumeInput.value) / 100 });
      audioNode.port.postMessage({ type: "mute", value: muted });
    }
    if (audioCtx.state !== "running") await audioCtx.resume();
    audioUnlock.textContent = "Audio on";
  }

  function blit() {
    const ptr = wasm.snes_framebuffer_ptr() >>> 0;
    const len = wasm.snes_framebuffer_len() >>> 0;
    if (!ptr || len < WIDTH * HEIGHT * 4) return;
    const src = u8View(ptr, WIDTH * HEIGHT * 4);
    image.data.set(src);
    ctx.putImageData(image, 0, 0);
  }

  function frame(now) {
    if (!wasm) return;
    if (!fpsStamp) fpsStamp = now;
    if (!paused) {
      wasm.snes_set_input((keyMask() | padMask()) >>> 0);
      wasm.snes_run_frame();
      hostFrames += 1;
      fpsFrames += 1;
      blit();
      pushAudio();
      persistSram().catch(() => {});
    }
    if (now - fpsStamp >= 500) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsStamp));
      fpsFrames = 0;
      fpsStamp = now;
      refreshStatusBar(paused ? 0 : fps);
    }
    requestAnimationFrame(frame);
  }

  async function loadRomBytes(name, bytes) {
    const ptr = wasm.blood_alloc(bytes.length, 1) >>> 0;
    if (!ptr) {
      setStatus("blood_alloc failed for the local ROM bytes.");
      return;
    }
    u8View(ptr, bytes.length).set(bytes);
    const rc = wasm.snes_load_rom(ptr, bytes.length) >>> 0;
    wasm.blood_free(ptr, bytes.length);
    lastRom = { name, bytes: new Uint8Array(bytes) };
    const mapper = mapperName();
    const rawLen = wasm.snes_cart_raw_len ? wasm.snes_cart_raw_len() >>> 0 : bytes.length;
    const romLen = wasm.snes_cart_rom_len ? wasm.snes_cart_rom_len() >>> 0 : bytes.length;
    const stripped = wasm.snes_cart_header_stripped ? (wasm.snes_cart_header_stripped() >>> 0) !== 0 : false;
    const coproc = wasm.snes_cart_coprocessor ? (wasm.snes_cart_coprocessor() >>> 0) !== 0 : false;
    const supported = wasm.snes_cart_supported ? (wasm.snes_cart_supported() >>> 0) !== 0 : false;
    const title = titleText();
    romKey = makeRomKey();
    await restoreSram();
    paused = false;
    pauseBtn.textContent = "Pause";
    const support = coproc ? "coprocessor unsupported in v1" : supported ? "supported mapper" : "header not parsed";
    setStatus(
      "Local ROM held in wasm memory only: " + name +
      ". Title: " + (title || "(none)") +
      ". Mapper: " + mapper +
      ". Raw size: " + rawLen +
      ". ROM size: " + romLen +
      ". SMC header stripped: " + (stripped ? "yes" : "no") +
      ". " + support +
      ". Load code " + rc +
      (supported && rc === 0
        ? ". Running the scanline PPU and SPC700/S-DSP."
        : ". Test canvas stays because this image is not a supported cartridge.")
    );
    refreshStatusBar(0);
  }

  async function loadRom(file) {
    const buf = await file.arrayBuffer();
    await loadRomBytes(file.name, new Uint8Array(buf));
  }

  async function loadSrmBytes(bytes) {
    if (!wasm || !wasm.snes_load_sram) return;
    const ptr = wasm.blood_alloc(bytes.length, 1) >>> 0;
    if (!ptr) {
      setStatus("blood_alloc failed for the local .srm bytes.");
      return;
    }
    u8View(ptr, bytes.length).set(bytes);
    const rc = wasm.snes_load_sram(ptr, bytes.length) >>> 0;
    wasm.blood_free(ptr, bytes.length);
    setStatus(rc === 0 ? "Loaded local .srm into cartridge SRAM." : "This cartridge has no SRAM window.");
    refreshStatusBar(0);
  }

  function fileExt(name) {
    const i = name.lastIndexOf(".");
    return i >= 0 ? name.slice(i).toLowerCase() : "";
  }

  async function handleLocalFile(file) {
    if (!file || !wasm) return;
    const ext = fileExt(file.name);
    if (ext === ".srm") {
      await loadSrmBytes(new Uint8Array(await file.arrayBuffer()));
      return;
    }
    if (ROM_EXT.indexOf(ext) >= 0 || file.type === "application/octet-stream") {
      await loadRom(file);
      return;
    }
    setStatus("Drop a .sfc, .smc, .fig, .swc ROM or a .srm save.");
  }

  async function resetMachine() {
    if (!wasm) return;
    persistSram().catch(() => {});
    if ((wasm.snes_init() >>> 0) !== 0) {
      setStatus("snes_init failed.");
      return;
    }
    if (audioNode) audioNode.port.postMessage({ type: "reset" });
    hostFrames = 0;
    paused = false;
    pauseBtn.textContent = "Pause";
    if (lastRom) {
      await loadRomBytes(lastRom.name, lastRom.bytes);
      setStatus("Reset. Reloaded " + lastRom.name + ".");
    } else {
      romKey = "";
      setStatus("Reset. No ROM loaded. Test canvas stays.");
    }
    canvas.focus();
    refreshStatusBar(0);
  }

  function setPaused(next) {
    paused = next;
    pauseBtn.textContent = paused ? "Resume" : "Pause";
    if (paused) {
      keys.clear();
      wasm.snes_set_input(0);
      setStatus("Paused.");
    } else {
      setStatus("Running.");
      canvas.focus();
    }
  }

  function applyAspect() {
    canvas.classList.toggle("aspect-crt", aspectCrt);
    aspectBtn.dataset.aspect = aspectCrt ? "crt" : "par";
    aspectBtn.textContent = aspectCrt ? "Aspect 4:3" : "Aspect 8:7";
  }

  async function boot() {
    const bytes = await wasmBytes();
    const compiled = await WebAssembly.compile(bytes);
    const imports = WebAssembly.Module.imports(compiled);
    if (imports.length !== 0) {
      setStatus("Refusing to start: wasm module lists " + imports.length + " host import(s).");
      return;
    }
    const instance = await WebAssembly.instantiate(compiled, {});
    wasm = instance.exports;
    if (wasm.__wasm_call_ctors) wasm.__wasm_call_ctors();
    const rc = wasm.snes_init() >>> 0;
    if (rc !== 0) {
      setStatus("snes_init failed.");
      return;
    }
    canvas.focus();
    setStatus("Running. ROM files stay on this machine. Keyboard and Gamepad API feed snes_set_input.");
    refreshStatusBar(0);
    requestAnimationFrame(frame);
  }

  window.addEventListener("keydown", (ev) => {
    if (KEYS[ev.code]) {
      keys.add(ev.code);
      ev.preventDefault();
    }
  });
  window.addEventListener("keyup", (ev) => {
    keys.delete(ev.code);
  });
  window.addEventListener("blur", () => {
    keys.clear();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") keys.clear();
  });
  romInput.addEventListener("change", () => {
    const file = romInput.files && romInput.files[0];
    if (file && wasm) loadRom(file);
  });
  audioUnlock.addEventListener("click", () => {
    unlockAudio().catch((err) => setStatus(String(err && err.message ? err.message : err)));
  });
  canvas.addEventListener("pointerdown", () => {
    unlockAudio().catch(() => {});
  });
  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
    muteBtn.textContent = muted ? "Unmute" : "Mute";
    if (audioNode) audioNode.port.postMessage({ type: "mute", value: muted });
  });
  volumeInput.addEventListener("input", () => {
    if (audioNode) audioNode.port.postMessage({ type: "volume", value: Number(volumeInput.value) / 100 });
  });
  pauseBtn.addEventListener("click", () => {
    if (!wasm) return;
    setPaused(!paused);
  });
  resetBtn.addEventListener("click", () => {
    resetMachine().catch((err) => setStatus(String(err && err.message ? err.message : err)));
  });
  aspectBtn.addEventListener("click", () => {
    aspectCrt = !aspectCrt;
    applyAspect();
  });
  fullscreenBtn.addEventListener("click", () => {
    const target = stage || document.documentElement;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (target.requestFullscreen) {
      target.requestFullscreen().catch(() => {});
    }
  });
  srmSave.addEventListener("click", () => {
    const bytes = sramBytes();
    if (!bytes.length) {
      setStatus("No cartridge SRAM is present to save.");
      return;
    }
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (titleText() || "blood10do") + ".srm";
    a.click();
    URL.revokeObjectURL(url);
    setStatus("Saved local .srm from cartridge SRAM.");
  });
  srmInput.addEventListener("change", async () => {
    const file = srmInput.files && srmInput.files[0];
    if (!file || !wasm) return;
    await loadSrmBytes(new Uint8Array(await file.arrayBuffer()));
  });
  window.addEventListener("pagehide", () => {
    persistSram().catch(() => {});
  });

  function preventDrag(ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  ["dragenter", "dragover"].forEach((type) => {
    viewport.addEventListener(type, (ev) => {
      preventDrag(ev);
      viewport.classList.add("drop-ready");
    });
    document.body.addEventListener(type, preventDrag);
  });
  viewport.addEventListener("dragleave", () => {
    viewport.classList.remove("drop-ready");
  });
  viewport.addEventListener("drop", (ev) => {
    preventDrag(ev);
    viewport.classList.remove("drop-ready");
    const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (file) handleLocalFile(file).catch((err) => setStatus(String(err && err.message ? err.message : err)));
  });
  document.body.addEventListener("drop", (ev) => {
    preventDrag(ev);
    viewport.classList.remove("drop-ready");
    if (viewport.contains(ev.target)) return;
    const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (file) handleLocalFile(file).catch((err) => setStatus(String(err && err.message ? err.message : err)));
  });

  applyAspect();
  boot().catch((err) => {
    setStatus(String(err && err.message ? err.message : err));
  });
})();
