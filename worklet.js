class LeleliloSound extends AudioWorkletProcessor {
  constructor() {
    super();
    this.synth = null;
    this.port.onmessage = ({ data }) => {
      try { this.take(data); } catch (e) { this.fail(e); }
    };
  }
  fail(e) {
    this.synth = null;
    this.port.postMessage({ failed: String(e && e.message || e) });
  }
  take({ module, cue, air, voice }) {
    if (module) this.start(module);
    const s = this.synth;
    if (!s) return;
    if (air) {
      new Float32Array(s.memory.buffer, s.wisp_air_at(), s.wisp_air_len()).set(air.subarray(0, s.wisp_air_len()));
      s.wisp_air();
    }
    if (cue) for (let n = 0; n + 3 < cue.length; n += 4) s.wisp_cue(cue[n], cue[n + 1], cue[n + 2], cue[n + 3]);
    if (voice) {
      const { id, samples, rate } = voice;
      const at = s.wisp_voice_room(samples.length), name = s.wisp_voice_name(id.length);
      new Float32Array(s.memory.buffer, at, samples.length).set(samples);
      new Uint8Array(s.memory.buffer, name, id.length).set(Array.from(id, c => c.charCodeAt(0) & 127));
      s.wisp_voice(rate);
    }
  }
  start(module) {
    const s = new WebAssembly.Instance(new WebAssembly.Module(module), {}).exports;
    s.wisp_init(sampleRate);
    const air = new Float32Array(s.wisp_air_len()).fill(0.5);
    new Float32Array(s.memory.buffer, s.wisp_air_at(), air.length).set(air);
    s.wisp_air();
    for (let n = 0; n < 150; n++) { s.wisp_cue(n % 35, 440, 1, 1); s.wisp_render(128); }
    s.wisp_init(sampleRate);
    this.synth = s;
    this.port.postMessage({ ready: true });
  }
  process(_, [out]) {
    const s = this.synth;
    if (!s) return true;
    try {
      const n = s.wisp_render(out[0].length), memory = s.memory.buffer;
      const left = new Float32Array(memory, s.wisp_left(), n), right = new Float32Array(memory, s.wisp_right(), n);
      out[0].set(left);
      if (out[1]) out[1].set(right);
    } catch (e) { this.fail(e); }
    return true;
  }
}
registerProcessor('lelelilo-sound', LeleliloSound);
