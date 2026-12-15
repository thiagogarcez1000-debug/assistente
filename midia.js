// Rádio pela internet e "Minhas músicas" guardadas no tablet (tocam sem internet).
// Também liga os botões do rádio do carro / volante (Bluetooth) ao que está tocando.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const LSget = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const LSset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

  const aud = new Audio(); aud.preload = 'none';
  let modo = null, fila = [], idx = 0, url = null, vol = 0.7, baixo = false;
  const aplicarVol = () => { aud.volume = Math.max(0, Math.min(1, baixo ? Math.min(vol, 0.12) : vol)); };

  // ---------------------------------------------------------------- biblioteca local (OPFS)
  let biblio = LSget('as_musicas', []);
  async function pasta() { const r = await navigator.storage.getDirectory(); return r.getDirectoryHandle('musicas', { create: true }); }
  async function importar(arquivos, aviso) {
    try { await navigator.storage.persist?.(); } catch {}
    const dir = await pasta(); let n = 0;
    for (const f of arquivos) {
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i.test(f.name)) continue;
      const rel = f.webkitRelativePath || f.name, partes = rel.split('/');
      const genero = partes.length > 2 ? partes[partes.length - 2] : (partes.length > 1 ? partes[0] : 'geral');
      const nomeArq = (Date.now().toString(36) + '_' + n + '_' + f.name).replace(/[^\w.\-]/g, '_');
      const h = await dir.getFileHandle(nomeArq, { create: true }); const w = await h.createWritable(); await w.write(f); await w.close();
      biblio.push({ t: f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '), g: genero, arq: nomeArq });
      n++; aviso?.(`${n} música(s) copiada(s)…`);
    }
    LSset('as_musicas', biblio);
    return n;
  }
  async function apagarTudo() {
    const r = await navigator.storage.getDirectory(); try { await r.removeEntry('musicas', { recursive: true }); } catch {}
    biblio = []; LSset('as_musicas', biblio);
  }
  function generos() { const c = {}; for (const m of biblio) c[m.g] = (c[m.g] || 0) + 1; return c; }
  async function tocarLocal(pedido) {
    if (!biblio.length) return 'Ainda não há músicas guardadas no tablet. Em Configurações, toque em "Adicionar músicas" com o carro parado.';
    const q = norm(pedido).replace(/\b(minhas|musicas?|as|os|de|do|da|uma|umas|tocar?|coloca|aleatori[ao]s?)\b/g, ' ').trim();
    let l = biblio;
    if (q) { const ps = q.split(' ').filter(x => x.length > 1); const f = biblio.filter(m => { const t = norm(m.t + ' ' + m.g); return ps.every(p => t.includes(p)); }); if (f.length) l = f; else { const f2 = biblio.filter(m => ps.some(p => norm(m.t + ' ' + m.g).includes(p))); if (f2.length) l = f2; } }
    fila = l.map(m => ({ t: m.t, g: m.g, arq: m.arq })).sort(() => Math.random() - 0.5); idx = 0; modo = 'local';
    await tocar();
    return `Tocando ${l === biblio ? 'suas músicas guardadas' : l.length + ' música(s) de "' + pedido + '"'}: ${fila[0].t}.`;
  }

  // ---------------------------------------------------------------- rádio (precisa de internet)
  async function buscarRadios(q) {
    const base = 'https://de1.api.radio-browser.info/json/stations/search?hidebroken=true&order=clickcount&reverse=true&limit=20';
    const e = encodeURIComponent(q);
    for (const u of [`${base}&countrycode=BR&name=${e}`, `${base}&countrycode=BR&tag=${e}`, `${base}&name=${e}`]) {
      try {
        const j = await (await fetch(u)).json();
        const ok = j.filter(s => /^https:/.test(s.url_resolved || '')).map(s => ({ t: s.name.trim(), url: s.url_resolved, g: (s.tags || '').split(',')[0] || 'rádio' }));
        if (ok.length) return ok;
      } catch {}
    }
    return [];
  }
  async function tocarRadio(pedido) {
    const q = String(pedido || '').trim() || LSget('as_ult_radio', 'sertaneja');
    const l = await buscarRadios(q);
    if (!l.length) return `Não achei uma rádio "${q}" que toque aqui (precisa de internet e de transmissão segura).`;
    fila = l; idx = 0; modo = 'radio'; LSset('as_ult_radio', q);
    await tocar();
    return `Tocando a rádio ${fila[idx].t}.`;
  }

  // ---------------------------------------------------------------- tocador
  async function tocar() {
    const it = fila[idx]; if (!it) return;
    window.pararYoutube?.();
    if (url) { URL.revokeObjectURL(url); url = null; }
    if (it.arq) { const h = await (await pasta()).getFileHandle(it.arq); url = URL.createObjectURL(await h.getFile()); aud.src = url; }
    else aud.src = it.url;
    aplicarVol();
    try { await aud.play(); } catch (e) { console.warn('tocar', e); }
    mostrar(it);
  }
  function mostrar(it) {
    const tit = $('#musTit'); if (tit) tit.textContent = (modo === 'radio' ? '📻 ' : '♪ ') + it.t;
    const m = $('#musica'); if (m) { m.classList.add('on', 'aud'); }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: it.t, artist: modo === 'radio' ? 'Rádio' : (it.g || 'Minhas músicas'), album: 'Alexa' });
      navigator.mediaSession.playbackState = 'playing';
    }
  }
  function proxima() { if (!fila.length) return; idx = (idx + 1) % fila.length; tocar(); }
  function anterior() { if (!fila.length) return; idx = (idx - 1 + fila.length) % fila.length; tocar(); }
  function parar() {
    aud.pause(); aud.removeAttribute('src'); aud.load(); modo = null;
    if (url) { URL.revokeObjectURL(url); url = null; }
    $('#musica')?.classList.remove('on', 'aud');
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
  }
  aud.addEventListener('ended', () => { if (modo === 'local') proxima(); });
  aud.addEventListener('error', () => { if (modo === 'radio' && fila.length > 1) setTimeout(proxima, 800); else if (modo === 'local') setTimeout(proxima, 300); });

  // botões do rádio do carro e do volante (via Bluetooth) controlam o que estiver tocando aqui
  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    const h = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
    h('play', () => { if (modo) { aud.play(); ms.playbackState = 'playing'; } else window.retomarYoutube?.(); });
    h('pause', () => { if (modo) { aud.pause(); ms.playbackState = 'paused'; } else window.pausarYoutube?.(); });
    h('nexttrack', () => modo ? proxima() : window.proximaYoutube?.());
    h('previoustrack', () => modo ? anterior() : window.anteriorYoutube?.());
    h('stop', () => parar());
  }

  function controlar(acao) {
    const a = norm(acao);
    if (a.startsWith('paus')) { aud.pause(); return 'Pausado.'; }
    if (a.startsWith('cont') || a.startsWith('volt') && !a.includes('anter')) { aud.play(); return 'Continuando.'; }
    if (a.startsWith('prox') || a.startsWith('pul') || a.startsWith('passa')) { proxima(); return modo === 'radio' ? `Rádio ${fila[idx].t}.` : `Próxima: ${fila[idx].t}.`; }
    if (a.startsWith('anter')) { anterior(); return `Voltando: ${fila[idx].t}.`; }
    parar(); return 'Parado.';
  }

  window.Midia = {
    tocarRadio, tocarLocal, importar, apagarTudo, generos, controlar, parar, proxima,
    ativo: () => !!modo && !aud.paused, modo: () => modo, atual: () => fila[idx]?.t || '',
    abaixar(sim) { baixo = !!sim; aplicarVol(); },
    volume(v) { vol = Math.max(0, Math.min(1, v)); aplicarVol(); },
    total: () => biblio.length,
  };
})();
