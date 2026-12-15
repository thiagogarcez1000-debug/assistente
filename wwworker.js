// Detector da palavra "Alexa" rodando FORA da tela (Web Worker), para o app não travar.
importScripts('ort/ort.wasm.min.js', 'ww.js');
const base = new URL('./', self.location.href).href;
ort.env.wasm.wasmPaths = base + 'ort/';
ort.env.wasm.numThreads = 1;
let det = null, fila = 0;
self.onmessage = async e => {
  const m = e.data;
  if (m.tipo === 'init') {
    try { det = await WakeWord.create(ort, base + 'modelos/' + m.arq, base + 'modelos/'); self.postMessage({ tipo: 'pronto' }); }
    catch (err) { self.postMessage({ tipo: 'erro', msg: String(err && err.message || err) }); }
    return;
  }
  if (m.tipo === 'audio' && det) {
    if (fila > 3) return;                 // aparelho atrasado: descarta para não acumular atraso
    fila++;
    try { const s = await det.push(new Int16Array(m.buf)); self.postMessage({ tipo: 'score', s }); }
    catch {} finally { fila--; }
  }
};
