// Reconhecimento de QUEM está falando (verificação de voz), roda no próprio aparelho.
// Modelo: WeSpeaker CAM++ (VoxCeleb), entrada fbank 80 (estilo Kaldi), saída 512 números.
importScripts('ort/ort.wasm.min.js');
const base = new URL('./', self.location.href).href;
ort.env.wasm.wasmPaths = base + 'ort/';
ort.env.wasm.numThreads = 1;
let sess = null;

function fbank(sig) {                       // sig: Float32Array em escala int16, 16 kHz
  const SR = 16000, FL = 400, FS = 160, NFFT = 512, NM = 80;
  const nFr = sig.length < FL ? 0 : 1 + Math.floor((sig.length - FL) / FS);
  const win = new Float32Array(FL);
  for (let i = 0; i < FL; i++) win[i] = Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FL - 1)), 0.85);
  const mel = f => 1127 * Math.log(1 + f / 700);
  const lo = mel(20), hi = mel(SR / 2), d = (hi - lo) / (NM + 1);
  const bancos = [];
  for (let m = 0; m < NM; m++) {
    const l = lo + m * d, c = lo + (m + 1) * d, r = lo + (m + 2) * d, w = new Float32Array(NFFT / 2);
    for (let k = 0; k < NFFT / 2; k++) {
      const mf = mel(SR * k / NFFT);
      w[k] = mf > l && mf < r ? (mf <= c ? (mf - l) / (c - l) : (r - mf) / (r - c)) : 0;
    }
    bancos.push(w);
  }
  const out = new Float32Array(nFr * NM), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  for (let t = 0; t < nFr; t++) {
    const fr = new Float64Array(FL); let media = 0;
    for (let i = 0; i < FL; i++) { fr[i] = sig[t * FS + i]; media += fr[i]; }
    media /= FL; for (let i = 0; i < FL; i++) fr[i] -= media;
    for (let i = FL - 1; i > 0; i--) fr[i] -= 0.97 * fr[i - 1]; fr[0] -= 0.97 * fr[0];
    re.fill(0); im.fill(0); for (let i = 0; i < FL; i++) re[i] = fr[i] * win[i];
    fft(re, im);
    const pot = new Float64Array(NFFT / 2);
    for (let k = 0; k < NFFT / 2; k++) pot[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < NM; m++) { let s = 0; const w = bancos[m]; for (let k = 0; k < NFFT / 2; k++) s += w[k] * pot[k]; out[t * NM + m] = Math.log(Math.max(s, 1.1920929e-07)); }
  }
  for (let m = 0; m < NM; m++) { let s = 0; for (let t = 0; t < nFr; t++) s += out[t * NM + m]; s /= nFr || 1; for (let t = 0; t < nFr; t++) out[t * NM + m] -= s; }
  return { feats: out, nFr };
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
self.onmessage = async e => {
  const m = e.data;
  try {
    if (!sess) sess = await ort.InferenceSession.create(base + 'modelos/voz_campp.onnx', { executionProviders: ['wasm'] });
    if (m.tipo === 'init') { const { feats, nFr } = fbank(new Float32Array(25600).fill(1)); await sess.run({ feats: new ort.Tensor('float32', feats, [1, nFr, 80]) }); self.postMessage({ tipo: 'pronto' }); return; }
    const sig = Float32Array.from(new Int16Array(m.buf));
    const { feats, nFr } = fbank(sig);
    const r = await sess.run({ feats: new ort.Tensor('float32', feats, [1, nFr, 80]) });
    const v = Float32Array.from(r[sess.outputNames[0]].data);
    let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; for (let i = 0; i < v.length; i++) v[i] /= n;
    self.postMessage({ tipo: 'emb', id: m.id, emb: v }, [v.buffer]);
  } catch (err) { self.postMessage({ tipo: 'erro', id: m.id, msg: String(err && err.message || err) }); }
};
if (typeof module !== 'undefined') module.exports = { fbank };
