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

  const canvas = document.getElementById("view");
  const statusEl = document.getElementById("status");
  const romInput = document.getElementById("rom");
  const srmInput = document.getElementById("srm-load");
  const srmSave = document.getElementById("srm-save");
  const audioUnlock = document.getElementById("audio-unlock");
  const muteInput = document.getElementById("mute");
  const volumeInput = document.getElementById("volume");
  const ctx = canvas.getContext("2d", { alpha: false });
  const keys = new Set();

  let wasm = null;
  let memory = null;
  let image = ctx.createImageData(WIDTH, HEIGHT);
  let audioCtx = null;
  let audioNode = null;
  let romKey = "";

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
      await audioCtx.audioWorklet.addModule("audio-worklet.js");
      audioNode = new AudioWorkletNode(audioCtx, "blood10do-audio", { outputChannelCount: [2] });
      audioNode.connect(audioCtx.destination);
      audioNode.port.postMessage({ type: "volume", value: Number(volumeInput.value) / 100 });
      audioNode.port.postMessage({ type: "mute", value: muteInput.checked });
    }
    if (audioCtx.state !== "running") await audioCtx.resume();
  }

  function blit() {
    const ptr = wasm.snes_framebuffer_ptr() >>> 0;
    const len = wasm.snes_framebuffer_len() >>> 0;
    if (!ptr || len < WIDTH * HEIGHT * 4) return;
    const src = u8View(ptr, WIDTH * HEIGHT * 4);
    image.data.set(src);
    ctx.putImageData(image, 0, 0);
  }

  function frame() {
    if (!wasm) return;
    wasm.snes_set_input((keyMask() | padMask()) >>> 0);
    wasm.snes_run_frame();
    blit();
    pushAudio();
    persistSram().catch(() => {});
    requestAnimationFrame(frame);
  }

  async function loadRom(file) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const ptr = wasm.blood_alloc(bytes.length, 1) >>> 0;
    if (!ptr) {
      setStatus("blood_alloc failed for the local ROM bytes.");
      return;
    }
    u8View(ptr, bytes.length).set(bytes);
    const rc = wasm.snes_load_rom(ptr, bytes.length) >>> 0;
    wasm.blood_free(ptr, bytes.length);
    const mapperId = wasm.snes_cart_mapper ? wasm.snes_cart_mapper() >>> 0 : 0;
    const mapper = mapperId === 1 ? "LoROM" : mapperId === 2 ? "HiROM" : mapperId === 3 ? "ExHiROM" : "unknown";
    const rawLen = wasm.snes_cart_raw_len ? wasm.snes_cart_raw_len() >>> 0 : bytes.length;
    const romLen = wasm.snes_cart_rom_len ? wasm.snes_cart_rom_len() >>> 0 : bytes.length;
    const stripped = wasm.snes_cart_header_stripped ? (wasm.snes_cart_header_stripped() >>> 0) !== 0 : false;
    const coproc = wasm.snes_cart_coprocessor ? (wasm.snes_cart_coprocessor() >>> 0) !== 0 : false;
    const supported = wasm.snes_cart_supported ? (wasm.snes_cart_supported() >>> 0) !== 0 : false;
    const title = titleText();
    romKey = makeRomKey();
    await restoreSram();
    const support = coproc ? "coprocessor unsupported in v1" : supported ? "supported mapper" : "header not parsed";
    setStatus(
      "Local ROM held in wasm memory only: " + file.name +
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
  }

  async function boot() {
    const res = await fetch("blood10do.wasm");
    if (!res.ok) {
      setStatus("Could not fetch blood10do.wasm from this origin. Run tools/build.sh first.");
      return;
    }
    const bytes = await res.arrayBuffer();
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
  muteInput.addEventListener("change", () => {
    if (audioNode) audioNode.port.postMessage({ type: "mute", value: muteInput.checked });
  });
  volumeInput.addEventListener("input", () => {
    if (audioNode) audioNode.port.postMessage({ type: "volume", value: Number(volumeInput.value) / 100 });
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
  });
  srmInput.addEventListener("change", async () => {
    const file = srmInput.files && srmInput.files[0];
    if (!file || !wasm || !wasm.snes_load_sram) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ptr = wasm.blood_alloc(bytes.length, 1) >>> 0;
    if (!ptr) {
      setStatus("blood_alloc failed for the local .srm bytes.");
      return;
    }
    u8View(ptr, bytes.length).set(bytes);
    const rc = wasm.snes_load_sram(ptr, bytes.length) >>> 0;
    wasm.blood_free(ptr, bytes.length);
    setStatus(rc === 0 ? "Loaded local .srm into cartridge SRAM." : "This cartridge has no SRAM window.");
  });
  window.addEventListener("pagehide", () => {
    persistSram().catch(() => {});
  });

  boot().catch((err) => {
    setStatus(String(err && err.message ? err.message : err));
  });
})();
