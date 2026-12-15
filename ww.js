// Detector de palavra de ativação (port do openWakeWord para o navegador).
// Roda 100% no aparelho com ONNX Runtime Web. Modelos em ./modelos/.
// Uso: const ww = await WakeWord.create(ort, 'modelos/alexa_v0.1.onnx', base);
//      ww.process(int16Array1280) -> score (0..1)
(function (root) {
  const CHUNK = 1280;          // 80 ms a 16 kHz
  const MEL_CTX = 160 * 3;     // contexto extra para o melspectrograma
  const MEL_WIN = 76;          // quadros de mel por embedding
  const FORMAS = {"c0": [1, 32], "c1": [24, 32], "c2": [48, 16], "c3": [48, 16], "c4": [72, 8], "c5": [72, 8], "c6": [96, 4], "c7": [96, 4], "c8": [96, 2], "c9": [96, 2], "c10": [96, 1]};   // [canais, faixas] de cada memória
  const N_EMB = 16;            // embeddings por decisão

  class WakeWord {
    static async create(ort, modelPath, base = 'modelos/', opts = {}) {
      const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', ...opts };
      const [mel, emb, kw] = await Promise.all([
        ort.InferenceSession.create(base + 'melspectrogram.onnx', o),
        ort.InferenceSession.create(base + 'embedding_stream.onnx', o),
        ort.InferenceSession.create(modelPath, o),
      ]);
      return new WakeWord(ort, mel, emb, kw);
    }

    constructor(ort, mel, emb, kw) {
      this.ort = ort; this.mel = mel; this.emb = emb; this.kw = kw;
      this.kwIn = kw.inputNames[0]; this.kwOut = kw.outputNames[0];
      this.reset();
    }

    reset() {
      this.raw = new Float32Array(0);                 // áudio recente (para contexto do mel)
      this.melBuf = [];                               // quadros de mel [32]
      for (let i = 0; i < MEL_WIN; i++) this.melBuf.push(new Float32Array(32).fill(1));
      this.cache = {};                                // memória das convoluções (modelo em fluxo: só calcula o pedaço novo)
      for (const n of this.emb.inputNames.slice(1)) {
        const [c, f] = FORMAS[n]; this.cache[n] = new this.ort.Tensor('float32', new Float32Array(c * 2 * f), [1, c, 2, f]);
      }
      this.aquec = 12;                                // blocos até a memória encher de som real
      this.embBuf = [];                               // embeddings [96]
      this.pending = new Int16Array(0);
      this.busy = Promise.resolve(0);
    }

    // Aceita qualquer tamanho; processa em blocos de 1280. Devolve o maior score do lote.
    push(int16) {
      const junto = new Int16Array(this.pending.length + int16.length);
      junto.set(this.pending); junto.set(int16, this.pending.length);
      const blocos = [];
      let i = 0;
      for (; i + CHUNK <= junto.length; i += CHUNK) blocos.push(junto.slice(i, i + CHUNK));
      this.pending = junto.slice(i);
      if (!blocos.length) return this.busy.then(() => 0);
      this.busy = this.busy.then(async () => {
        let max = 0;
        for (const b of blocos) max = Math.max(max, await this._chunk(b));
        return max;
      });
      return this.busy;
    }

    async _chunk(int16) {
      const T = this.ort.Tensor;
      // buffer de áudio cru (float, mesma escala do int16)
      const f = Float32Array.from(int16);
      const raw = new Float32Array(this.raw.length + f.length);
      raw.set(this.raw); raw.set(f, this.raw.length);
      this.raw = raw.slice(Math.max(0, raw.length - (CHUNK + MEL_CTX)));
      const melIn = this.raw.length >= CHUNK + MEL_CTX ? this.raw : raw;

      // 1) melspectrograma
      const mOut = await this.mel.run({ input: new T('float32', melIn, [1, melIn.length]) });
      const m = mOut[this.mel.outputNames[0]];
      const frames = m.dims[2];
      for (let t = 0; t < frames; t++) {
        const fr = new Float32Array(32);
        for (let k = 0; k < 32; k++) fr[k] = m.data[t * 32 + k] / 10 + 2;
        this.melBuf.push(fr);
      }
      if (this.melBuf.length > 80) this.melBuf.splice(0, this.melBuf.length - 80);

      // 2) embedding em fluxo: só os 8 quadros novos (resultado idêntico ao da janela de 76, bem mais leve)
      if (frames !== 8) return 0;                     // primeiros blocos ainda sem contexto
      const win = new Float32Array(8 * 32);
      for (let t = 0; t < 8; t++) win.set(this.melBuf[this.melBuf.length - 8 + t], t * 32);
      const eOut = await this.emb.run({ [this.emb.inputNames[0]]: new T('float32', win, [1, 8, 32, 1]), ...this.cache });
      for (const n in this.cache) this.cache[n] = eOut['n' + n];
      if (this.aquec > 0) { this.aquec--; return 0; }
      this.embBuf.push(Float32Array.from(eOut[this.emb.outputNames[0]].data));
      if (this.embBuf.length > N_EMB) this.embBuf.shift();
      if (this.embBuf.length < N_EMB) return 0;

      // 3) classificador da palavra
      const x = new Float32Array(N_EMB * 96);
      const e0 = this.embBuf.length - N_EMB;
      for (let t = 0; t < N_EMB; t++) x.set(this.embBuf[e0 + t], t * 96);
      const kOut = await this.kw.run({ [this.kwIn]: new T('float32', x, [1, N_EMB, 96]) });
      return kOut[this.kwOut].data[0];
    }
  }

  root.WakeWord = WakeWord;
  if (typeof module !== 'undefined') module.exports = WakeWord;
})(typeof window !== 'undefined' ? window : globalThis);
