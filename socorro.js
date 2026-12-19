// Gravação de emergência: um toque no botão vermelho (ou "Alexa, grava") filma com a câmera de trás, com som, sem internet.
// Cada 2 segundos vai para a memória do tablet, então nada se perde se o app cair. Só apaga quando o usuário manda.
(() => {
  const $ = s => document.querySelector(s);
  const LSg = (k, p) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? p; } catch { return p; } };
  const LSs = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const dois = n => String(n).padStart(2, '0');
  const dataHora = t => { const d = new Date(t); return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} ${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`; };
  const nomeArq = (t, ext) => { const d = new Date(t); return `ocorrencia_${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}_${dois(d.getHours())}h${dois(d.getMinutes())}m${dois(d.getSeconds())}.${ext}`; };

  // ---------------------------------------------------------------- memória do tablet
  let bancoP = null;
  const banco = () => bancoP ||= new Promise((ok, erro) => {
    const r = indexedDB.open('alexa-ocorrencias', 1);
    r.onupgradeneeded = () => { const b = r.result; b.createObjectStore('grav', { keyPath: 'id' }); b.createObjectStore('partes', { keyPath: ['id', 'n'] }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => { bancoP = null; erro(r.error); };
  });
  const op = async (loja, modo, f) => { const b = await banco(); return new Promise((ok, erro) => { const t = b.transaction(loja, modo), r = f(t.objectStore(loja)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => erro(t.error); }); };
  const guardar = g => op('grav', 'readwrite', s => s.put(g));
  const listar = async () => (await op('grav', 'readonly', s => s.getAll())).sort((a, b) => b.id - a.id);
  const faixa = id => IDBKeyRange.bound([id, 0], [id, 1e9]);
  const montar = async g => new Blob((await op('partes', 'readonly', s => s.getAll(faixa(g.id)))).map(p => p.blob), { type: (g.tipo || 'video/webm').split(';')[0] });
  const apagar = async id => { await op('partes', 'readwrite', s => s.delete(faixa(id))); await op('grav', 'readwrite', s => s.delete(id)); };

  // ---------------------------------------------------------------- caixa-preta: últimos 10 minutos (posição, velocidade e força)
  let caixa = LSg('as_caixa', []), pico = 0, ultVel = 0, ultImpacto = 0, aviso = 0;
  window.addEventListener('devicemotion', e => {
    const a = e.acceleration; if (!a || a.x == null) return;
    const g = Math.hypot(a.x, a.y, a.z || 0) / 9.81; if (g > pico) pico = g;
    if (g >= 2.5 && ultVel >= 8 && Date.now() - ultImpacto > 60000) impacto(g);
  });
  let nAm = 0;
  setInterval(() => {
    const d = window.Painel?.dados?.(); if (!window.Painel?.aberto || !d) { pico = 0; ultVel = 0; return; }
    ultVel = Math.max(d.kmh || 0, (ultVel || 0) - 6);          // vale a velocidade dos últimos segundos
    caixa.push([Date.now(), d.lat ?? null, d.lon ?? null, Math.round(d.kmh || 0), +pico.toFixed(2), d.rumo == null ? null : Math.round(d.rumo)]); pico = 0;
    if (caixa.length > 600) caixa.splice(0, caixa.length - 600);
    if (++nAm % 5 === 0) LSs('as_caixa', caixa);
  }, 1000);
  function impacto(g) {
    ultImpacto = Date.now();
    LSs('as_impactos', [...LSg('as_impactos', []), { em: ultImpacto, g: +g.toFixed(1), kmh: Math.round(ultVel) }].slice(-20));
    if (!atual) gravar(`batida detectada (${g.toFixed(1)} G a ${Math.round(ultVel)} km/h)`, 5 * 60000);
  }

  // ---------------------------------------------------------------- gravar
  let atual = null;
  const TIPOS = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'audio/webm'];
  async function gravar(motivo, limiteMs, camera) {
    if (atual) return 'Já estou gravando.';
    const g = { id: Date.now(), motivo: motivo || 'pedido', fim: 0, partes: 0, caixa: caixa.slice(-600), so_audio: false, camera: camera === 'frontal' ? 'frontal' : 'traseira' };
    atual = { g, rec: null, st: null, fila: Promise.resolve() }; pintar();
    try {
      navigator.storage?.persist?.().catch(() => {});
      let video = null, audio = null;
      try { video = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: camera === 'frontal' ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } }, audio: false })).getVideoTracks()[0]; } catch (e) { g.erroVideo = e.name; }
      const mic = window._mic?.stream?.getAudioTracks?.()[0];
      if (mic && mic.readyState === 'live') audio = mic.clone();
      else { try { audio = (await navigator.mediaDevices.getUserMedia({ audio: true })).getAudioTracks()[0]; } catch (e) { g.erroAudio = e.name; } }
      if (!video && !audio) throw new Error('câmera e microfone não liberados');
      g.so_audio = !video;
      const st = atual.st = new MediaStream([video, audio].filter(Boolean));
      g.tipo = (video ? TIPOS : ['audio/webm']).find(t => MediaRecorder.isTypeSupported(t)) || '';
      const rec = atual.rec = new MediaRecorder(st, { mimeType: g.tipo || undefined, videoBitsPerSecond: 2500000, audioBitsPerSecond: 64000 });
      g.tipo = rec.mimeType || g.tipo;
      const a = atual;
      rec.ondataavailable = e => { if (!e.data.size) return; const n = g.partes++; a.fila = a.fila.then(() => op('partes', 'readwrite', s => s.put({ id: g.id, n, blob: e.data }))).then(() => guardar(g)).catch(er => { g.erro = String(er); if (/quota/i.test(er?.name + er)) parar(); }); };
      rec.onerror = () => parar();
      st.getTracks().forEach(t => t.onended = () => { if (atual === a && st.getTracks().every(x => x.readyState === 'ended')) parar(); });
      await guardar(g); rec.start(2000);
      if (video) { const v = $('#socVideo'); v.srcObject = new MediaStream([video]); v.play().catch(() => {}); }
      navigator.geolocation?.getCurrentPosition(p => { g.lat = p.coords.latitude; g.lon = p.coords.longitude; g.precisao = Math.round(p.coords.accuracy); guardar(g); }, () => {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
      const u = LSg('as_ultpos', null); if (u?.lat) { g.lat = u.lat; g.lon = u.lon; }
      a.limite = setTimeout(parar, limiteMs || 30 * 60000); a.rel = setInterval(pintar, 500); pintar();
      navigator.vibrate?.([200, 100, 200]);
      return video ? 'Gravando vídeo e som agora.' : 'A câmera não liberou, estou gravando só o som.';
    } catch (e) {
      atual?.st?.getTracks().forEach(t => t.stop()); atual = null; pintar(); msg('Não consegui gravar: ' + (e.message || e.name) + '. Use o celular agora.');
      return 'Não consegui gravar: ' + (e.message || e.name) + '. Diga para ele gravar pelo celular agora.';
    }
  }
  async function parar() {
    const a = atual; if (!a) return 'Não estou gravando.';
    if (a.parando) return 'Encerrando.'; a.parando = true; clearTimeout(a.limite); clearInterval(a.rel);
    if (a.rec && a.rec.state !== 'inactive') await new Promise(r => { a.rec.onstop = r; a.rec.stop(); setTimeout(r, 4000); });
    await a.fila; a.st?.getTracks().forEach(t => t.stop()); $('#socVideo').srcObject = null;
    a.g.fim = Date.now(); a.g.caixaDepois = caixa.filter(x => x[0] >= a.g.id).slice(-600); await guardar(a.g).catch(() => {});
    atual = null; pintar();
    baixar(a.g).catch(() => {}); abrirLista();
    return `Gravação salva no tablet, ${duracao(a.g)}. Está na tela e na pasta Downloads.`;
  }
  const duracao = g => { const s = Math.max(0, Math.round(((g.fim || g.id + g.partes * 2000) - g.id) / 1000)); return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`; };

  function relatorio(g) {
    const l = [`REGISTRO DE OCORRÊNCIA - gerado pelo tablet`, `Início da gravação: ${dataHora(g.id)}`, `Fim: ${g.fim ? dataHora(g.fim) : 'interrompida'}  (duração ${duracao(g)})`, `Motivo: ${g.motivo}`,
      g.lat ? `Local (GPS): ${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}${g.precisao ? ` (precisão ${g.precisao} m)` : ''}  https://www.google.com/maps?q=${g.lat},${g.lon}` : 'Local: GPS sem sinal', '',
      'DADOS DO PAINEL (hora; latitude; longitude; km/h pelo GPS; força em G; direção em graus)'];
    for (const x of [...(g.caixa || []), ...(g.caixaDepois || [])]) l.push(`${dataHora(x[0])}; ${x[1] ?? '-'}; ${x[2] ?? '-'}; ${x[3]}; ${x[4]}; ${x[5] ?? '-'}`);
    return new Blob(['\ufeff' + l.join('\r\n')], { type: 'text/plain' });
  }
  const ext = g => /mp4/.test(g.tipo) ? 'mp4' : 'webm';
  function salvarBlob(b, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  async function baixar(g) { salvarBlob(await montar(g), nomeArq(g.id, ext(g))); await new Promise(r => setTimeout(r, 800)); salvarBlob(relatorio(g), nomeArq(g.id, 'txt')); }

  // ---------------------------------------------------------------- tela
  const css = document.createElement('style');
  css.textContent = `
#socBtn{position:fixed;right:10px;top:50%;transform:translateY(-50%);z-index:99998;width:84px;height:84px;border-radius:50%;border:4px solid #fff;background:#d31a1a;color:#fff;font:800 15px/1.05 sans-serif;box-shadow:0 4px 18px #000a;touch-action:manipulation}
#socBtn.on{background:#111;border-color:#ff3b3b;animation:socP 1s infinite alternate}@keyframes socP{to{box-shadow:0 0 0 12px #ff3b3b55}}
#socFaixa{position:fixed;left:0;right:0;top:0;z-index:99998;display:none;background:#b50f0f;color:#fff;font:700 20px sans-serif;padding:8px 14px;text-align:center}
#socFaixa.on{display:block}
#socVideo{position:fixed;right:10px;top:48px;width:168px;border-radius:10px;border:2px solid #ff3b3b;z-index:99997;display:none;background:#000}#socVideo.on{display:block}
#socLista{position:fixed;inset:0;z-index:99999;background:#0b0e12f7;color:#fff;overflow:auto;padding:16px;font:17px/1.4 sans-serif;display:none}#socLista.on{display:block}
#socLista h2{margin:0 0 12px;font-size:24px}#socLista .g{background:#161b21;border-radius:14px;padding:14px;margin:0 0 14px}#socLista video{width:100%;max-height:46vh;background:#000;border-radius:10px;margin:8px 0}
#socLista button{min-height:54px;padding:0 18px;margin:6px 8px 0 0;border:0;border-radius:12px;font:700 17px sans-serif;background:#2a6df4;color:#fff}#socLista button.c{background:#2b333d}#socLista button.x{background:#5a1d1d}`;
  document.head.append(css);
  const html = (t, id) => { const e = document.createElement(t); e.id = id; document.body.append(e); return e; };
  const btn = html('button', 'socBtn'), fx = html('div', 'socFaixa'), vd = html('video', 'socVideo'), li = html('div', 'socLista');
  vd.muted = true; vd.playsInline = true; btn.setAttribute('aria-label', 'Gravar ocorrência');
  let toque = 0;
  btn.onclick = async () => { if (Date.now() - toque < 800) return; toque = Date.now(); if (atual) await parar(); else await gravar('botão'); };
  function pintar() {
    const on = !!atual; btn.className = on ? 'on' : ''; btn.textContent = on ? 'PARAR' : 'GRAVAR';
    fx.classList.toggle('on', on); vd.classList.toggle('on', on && !!atual.rec && !atual.g.so_audio);
    if (on) { const s = Math.round((Date.now() - atual.g.id) / 1000); fx.textContent = atual.rec ? `● GRAVANDO ${atual.g.so_audio ? 'SÓ O SOM ' : ''}${dois(Math.floor(s / 60))}:${dois(s % 60)} · ${dataHora(Date.now())}` : 'Abrindo a câmera…'; }
  }
  function msg(t) { fx.textContent = t; fx.classList.add('on'); clearTimeout(aviso); aviso = setTimeout(() => { if (!atual) fx.classList.remove('on'); }, 12000); }
  async function abrirLista() {
    const gs = await listar().catch(() => []); li.textContent = '';
    const h = document.createElement('h2'); h.textContent = 'Gravações de ocorrência'; li.append(h);
    if (!gs.length) li.append('Nenhuma gravação ainda.');
    for (const g of gs) {
      const d = document.createElement('div'); d.className = 'g'; d.append(`${dataHora(g.id)} · ${duracao(g)} · ${g.motivo}`);
      const b = (t, c, f) => { const x = document.createElement('button'); x.textContent = t; x.className = c; x.onclick = () => f(x); d.append(x); return x; };
      d.append(document.createElement('br'));
      b('Ver', '', async x => { x.remove(); const v = document.createElement('video'); v.controls = true; v.src = URL.createObjectURL(await montar(g)); d.append(v); v.play().catch(() => {}); });
      b('Enviar', '', async () => { const f = [new File([await montar(g)], nomeArq(g.id, ext(g)), { type: g.tipo.split(';')[0] })]; try { if (navigator.canShare?.({ files: f })) await navigator.share({ files: f, title: 'Ocorrência' }); else await baixar(g); } catch (e) { if (e.name !== 'AbortError') baixar(g); } });
      b('Salvar em Downloads', 'c', () => baixar(g));
      let certo = false; b('Apagar', 'x', async x => { if (!certo) { certo = true; x.textContent = 'Apagar mesmo?'; setTimeout(() => { certo = false; x.textContent = 'Apagar'; }, 4000); return; } await apagar(g.id); abrirLista(); });
      li.append(d);
    }
    const f = document.createElement('button'); f.textContent = 'Fechar'; f.className = 'c'; f.onclick = fecharLista; li.append(f); li.classList.add('on'); return gs.length;
  }
  function fecharLista() { li.classList.remove('on'); li.textContent = ''; }
  pintar();
  window.Socorro = { gravar, parar, abrirLista, fecharLista, listar, montar, relatorio, get gravando() { return !!atual; } };
})();
