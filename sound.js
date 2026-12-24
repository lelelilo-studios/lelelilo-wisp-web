const version = new URL(import.meta.url).search;
const beside = file => new URL(file + version, import.meta.url).href;
const Context = window.AudioContext || window.webkitAudioContext;
let ctx = null, node = null, out = null, ready = false, none = !Context, held = false, timer = 0;
let lastAir = null;
const waiting = { cues: [], voices: [] };
const now = () => performance.now();
const floats = x => x instanceof Float32Array ? x : ArrayBuffer.isView(x) ? new Float32Array(new Uint8Array(x.buffer, x.byteOffset, x.byteLength).slice().buffer) : new Float32Array(x);
let module = null;
const load = () => module ??= fetch(beside('pkg/synth.wasm')).then(r => { if (!r.ok) throw new Error(`no sound (${r.status})`); return r.arrayBuffer(); });
if (!none) load().catch(() => { module = null; });
const quiet = () => held || document.hidden;
function give(voice) { node.port.postMessage({ voice }, [voice.samples.buffer]); }
function onReady() {
  ready = true;
  if (lastAir) node.port.postMessage({ air: lastAir });
  for (const v of waiting.voices.splice(0)) give(v);
  for (const [at, cue] of waiting.cues.splice(0)) if (now() - at < 400) node.port.postMessage({ cue });
}
async function begin() {
  try {
    const [bytes] = await Promise.all([load(), ctx.audioWorklet.addModule(beside('worklet.js'))]);
    node = new AudioWorkletNode(ctx, 'lelelilo-sound', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    node.onprocessorerror = () => { ready = false; none = true; };
    node.port.onmessage = ({ data }) => { if (data.ready) onReady(); else if (data.failed) { ready = false; none = true; console.warn('sound:', data.failed); } };
    out = ctx.createGain();
    node.connect(out).connect(ctx.destination);
    node.port.postMessage({ module: bytes.slice(0) });
  } catch (e) { none = true; console.warn('sound:', e && e.message || e); }
}
function settle() {
  if (!ctx || none) return;
  clearTimeout(timer);
  const to = quiet() ? 0 : 1;
  if (out) {
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(to, ctx.currentTime, to ? 0.03 : 0.012);
  }
  if (to) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); }
  else timer = setTimeout(() => { if (quiet()) ctx.suspend().catch(() => {}); }, 80);
}
function unlock() {
  if (none) return;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* as the phone likes */ }
  if (!ctx) {
    try { ctx = new Context({ latencyHint: 'interactive' }); } catch { none = true; return; }
    if (!ctx.audioWorklet) { none = true; return; }
    begin();
  }
  settle();
}
window.lelelilo_sound = {
  unlock,
  cue(x) {
    if (none || !ctx || quiet()) return;
    const cue = floats(x);
    if (!ready) { waiting.cues.push([now(), cue]); return; }
    if (ctx.state === 'running') node.port.postMessage({ cue });
  },
  air(x) {
    if (none) return;
    const air = floats(x);
    if (lastAir && lastAir.length === air.length && lastAir.every((v, n) => v === air[n])) return;
    lastAir = air.slice();
    if (ready) node.port.postMessage({ air: lastAir });
  },
  voice(id, x, rate = 48000) {
    if (none) return;
    const voice = { id: String(id), samples: floats(x).slice(), rate };
    if (ready) give(voice); else waiting.voices.push(voice);
  },
  pause(on) { held = !!on; settle(); },
  get state() { return none ? 'none' : ctx ? (ready || ctx.state !== 'running' ? ctx.state : 'loading') : 'locked'; },
};
document.addEventListener('visibilitychange', settle);
addEventListener('pageshow', settle);
for (const type of ['pointerup', 'touchend']) addEventListener(type, () => { if (ctx && !quiet() && ctx.state !== 'running') settle(); }, { passive: true });
