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
  const ctx = canvas.getContext("2d", { alpha: false });
  const keys = new Set();

  let wasm = null;
  let memory = null;
  let image = ctx.createImageData(WIDTH, HEIGHT);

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
    let title = "";
    if (wasm.snes_cart_title_ptr && wasm.snes_cart_title_len) {
      const tptr = wasm.snes_cart_title_ptr() >>> 0;
      const tlen = wasm.snes_cart_title_len() >>> 0;
      if (tptr && tlen) {
        title = Array.from(u8View(tptr, tlen)).map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : " ")).join("").trim();
      }
    }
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
        ? ". Running the scanline PPU."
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

  boot().catch((err) => {
    setStatus(String(err && err.message ? err.message : err));
  });
})();
