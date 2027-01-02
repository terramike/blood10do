class Blood10doAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frames = [];
    this.read = 0;
    this.frac = 0;
    this.muted = false;
    this.volume = 0.8;
    this.port.onmessage = (ev) => {
      const msg = ev.data || {};
      if (msg.type === "pcm" && msg.samples) {
        this.frames.push(msg.samples);
        // Keep about four NTSC frames queued. A longer queue only adds latency.
        while (this.available() - this.read > 534 * 4 && this.frames.length > 1) {
          const dropped = this.frames.shift();
          this.read -= dropped.length >> 1;
          if (this.read < 0) this.read = 0;
        }
      } else if (msg.type === "mute") {
        this.muted = !!msg.value;
      } else if (msg.type === "volume") {
        const v = Number(msg.value);
        this.volume = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : this.volume;
      } else if (msg.type === "reset") {
        this.frames = [];
        this.read = 0;
        this.frac = 0;
      }
    };
  }

  sampleAt(index, channel) {
    let i = index;
    let q = 0;
    while (q < this.frames.length) {
      const buf = this.frames[q];
      const count = buf.length >> 1;
      if (i < count) return buf[(i << 1) + channel] || 0;
      i -= count;
      q += 1;
    }
    return 0;
  }

  available() {
    let n = 0;
    for (let q = 0; q < this.frames.length; q++) n += this.frames[q].length >> 1;
    return n;
  }

  dropConsumed() {
    while (this.frames.length && this.read >= (this.frames[0].length >> 1)) {
      this.read -= this.frames[0].length >> 1;
      this.frames.shift();
    }
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length < 2) return true;
    const left = out[0];
    const right = out[1];
    const step = 32000 / sampleRate;
    const gain = this.muted ? 0 : this.volume;
    for (let i = 0; i < left.length; i++) {
      this.dropConsumed();
      if (this.read + 1 >= this.available()) {
        left[i] = 0;
        right[i] = 0;
        continue;
      }
      const l0 = this.sampleAt(this.read, 0);
      const l1 = this.sampleAt(this.read + 1, 0);
      const r0 = this.sampleAt(this.read, 1);
      const r1 = this.sampleAt(this.read + 1, 1);
      left[i] = ((l0 + (l1 - l0) * this.frac) / 32768) * gain;
      right[i] = ((r0 + (r1 - r0) * this.frac) / 32768) * gain;
      this.frac += step;
      while (this.frac >= 1) {
        this.frac -= 1;
        this.read += 1;
      }
    }
    return true;
  }
}

registerProcessor("blood10do-audio", Blood10doAudioProcessor);
