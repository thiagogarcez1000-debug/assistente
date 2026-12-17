// Detector da palavra "Alexa" rodando FORA da tela (Web Worker), para o app não travar.
importScripts('ort/ort.wasm.min.js', 'ww.js', 'fbank.js');
const base = new URL('./', self.location.href).href;
ort.env.wasm.wasmPaths = base + 'ort/';
ort.env.wasm.numThreads = 1;
let det = null, fila = 0, descartes = 0;
// conferência de QUEM fala: usa o MESMO motor do detector (um segundo motor estourava a memória do tablet)
let voz = null;
const carregarVoz = () => voz || (voz = ort.InferenceSession.create(base + 'modelos/voz_campp.onnx', { executionProviders: ['wasm'], enableCpuMemArena: false, enableMemPattern: false }).catch(e => { voz = null; throw e; }));
async function conferir(sig) {
  const s = await carregarVoz(), { feats, nFr } = fbank(sig);
  const ent = new ort.Tensor('float32', feats, [1, nFr, 80]), r = await s.run({ feats: ent }), sai = r[s.outputNames[0]], v = Float32Array.from(sai.data);
  ent.dispose?.(); sai.dispose?.();
  let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}
self.onmessage = async e => {
  const m = e.data;
  if (m.tipo === 'init') {
    try { det = await WakeWord.create(ort, base + 'modelos/' + m.arq, base + 'modelos/'); self.postMessage({ tipo: 'pronto' }); }
    catch (err) { self.postMessage({ tipo: 'erro', msg: String(err && err.message || err) }); }
    return;
  }
  if (m.tipo === 'reset') { try { det?.reset(); } catch {} return; }
  if (m.tipo === 'voz_init') { try { await conferir(new Float32Array(25600).fill(1)); } catch {} return; }
  if (m.tipo === 'emb') {
    try { const v = await conferir(Float32Array.from(new Int16Array(m.buf))); self.postMessage({ tipo: 'emb', id: m.id, emb: v }, [v.buffer]); }
    catch (err) { self.postMessage({ tipo: 'erro_voz', id: m.id, msg: String(err && err.message || err) }); }
    return;
  }
  if (m.tipo === 'audio' && det) {
    if (fila > 30) { descartes++; return; }   // engasgo de até ~2,4 s (a conferência de voz ocupa o motor por ~2 s): guarda e recupera, sem picotar a voz
    fila++;
    const t = performance.now();
    try { const s = await det.push(new Int16Array(m.buf)); self.postMessage({ tipo: 'score', s, ms: performance.now() - t, descartes }); }
    catch {} finally { fila--; }
  }
};
