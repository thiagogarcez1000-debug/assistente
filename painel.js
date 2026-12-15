// Painel de instrumentos digital do modo carro (estilo esportivo), controlado pela Alexa por voz.
// Dados: GPS do tablet (velocidade, rumo, altitude, viagem), acelerômetro (força G), bateria,
// e, se houver um adaptador OBD2 Bluetooth (BLE) no carro, rotação, temperatura, combustível e tensão.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const LSget = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const LSset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  const TEMAS = {
    sport: { a: '#ff2d3d', b: '#ff8a00', c: '#ffd166', fundo: '#07080b', linha: '#1d1f27', nome: 'Sport' },
    eco: { a: '#19d48c', b: '#3fd2ff', c: '#b6ffde', fundo: '#060c0b', linha: '#16261f', nome: 'Eco' },
    noite: { a: '#3a7bff', b: '#7aa7ff', c: '#c9d8ff', fundo: '#020306', linha: '#10141f', nome: 'Noite' },
  };
  const cfgP = Object.assign({ tema: 'sport', limite: 0, maxVel: 220 }, LSget('as_painel', {}));
  const salvar = () => LSset('as_painel', cfgP);

  // ---------------------------------------------------------------- estilo
  const css = document.createElement('style');
  css.textContent = `
#painel{position:fixed;inset:0;z-index:4;display:none;background:var(--pf);color:#f2f4f8;font-family:Rajdhani,Inter,sans-serif;
  grid-template-rows:auto minmax(0,1fr) auto auto;gap:10px;padding:14px 18px 12px;user-select:none}
body.painel #painel{display:grid}
body.painel #app{visibility:hidden}
body.painel #musica{left:18px;bottom:14px;width:210px;z-index:5;border-color:var(--pl)}
#painel .pTopo{display:flex;align-items:center;justify-content:space-between;gap:14px}
#painel .pHora{font-size:46px;font-weight:700;line-height:1;letter-spacing:1px}
#painel .pData{font-size:15px;color:#8b93a3;text-transform:uppercase;letter-spacing:2px}
#painel .pChips{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
#painel .chip{font:600 14px Rajdhani,sans-serif;letter-spacing:1.5px;text-transform:uppercase;padding:5px 12px;border-radius:999px;border:1px solid var(--pl);color:#8b93a3}
#painel .chip.ok{color:#e9fff4;border-color:var(--pa);box-shadow:inset 0 0 0 1px var(--pa)}
#painel .pBtns{display:flex;gap:8px}
#painel .pBtns button{background:#11131a;border:1px solid var(--pl);color:#cfd5df;border-radius:12px;padding:10px 16px;font:600 16px Rajdhani,sans-serif;letter-spacing:1px;text-transform:uppercase}
#painel .pMeio{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.9fr) minmax(0,1.25fr);align-items:center;gap:10px;min-height:0}
#painel canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#painel .pGau{position:relative;height:100%;min-height:0;display:flex;align-items:center;justify-content:center}
#painel .pCentro{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;min-height:0}
#painel .pRumo{font-size:64px;font-weight:700;line-height:.9;color:var(--pc)}
#painel .pSub{font-size:16px;color:#8b93a3;letter-spacing:2px;text-transform:uppercase}
#painel .pAlexa{width:100%;border:1px solid var(--pl);border-radius:18px;padding:12px 14px;background:linear-gradient(180deg,#0e1016,#090a0e);cursor:pointer}
#painel .pEstado{font-size:22px;font-weight:700;letter-spacing:1px}
#painel .pLeg{font:500 17px/1.3 Inter,sans-serif;color:#c9cfda;min-height:44px;max-height:66px;overflow:hidden;margin-top:4px}
#painel .pMic{height:6px;border-radius:3px;background:#15171f;overflow:hidden;margin-top:8px}
#painel .pMic i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--pb),var(--pa));transition:width .1s linear}
#painel .pTiles{display:grid;grid-template-columns:210px repeat(6,minmax(0,1fr));gap:10px}
#painel .tile{border:1px solid var(--pl);border-radius:14px;padding:8px 12px;background:#0b0c11;min-height:72px}
#painel .tile b{display:block;font-size:30px;font-weight:700;line-height:1.05}
#painel .tile span{font-size:13px;color:#8b93a3;letter-spacing:1.5px;text-transform:uppercase}
#painel .tile small{font-size:15px;color:#8b93a3;margin-left:3px}
#painel .pMus{display:flex;align-items:flex-end;color:#8b93a3;font-size:13px;letter-spacing:1.5px;text-transform:uppercase}
#painel .pRodape{display:flex;justify-content:space-between;gap:12px;font:500 16px Inter,sans-serif;color:#8b93a3;padding-left:220px}
#painel .pRodape b{color:#f2f4f8}
#painel.alerta .pGau.vel{animation:pisca .5s steps(2) infinite}
@keyframes pisca{50%{filter:drop-shadow(0 0 18px var(--pa)) brightness(1.3)}}
@media (max-height:620px){#painel .pHora{font-size:34px}#painel .tile b{font-size:24px}#painel .pRumo{font-size:44px}}
`;
  document.head.append(css);

  // ---------------------------------------------------------------- tela
  const el = document.createElement('div');
  el.id = 'painel';
  el.innerHTML = `
<div class="pTopo">
  <div><div class="pHora" id="pHora">--:--</div><div class="pData" id="pData"></div></div>
  <div class="pChips"><span class="chip" id="pcGps">GPS</span><span class="chip" id="pcObd">OBD</span><span class="chip" id="pcNet">Alexa</span><span class="chip" id="pcTema">Sport</span></div>
  <div class="pBtns"><button id="pbTema">Tema</button><button id="pbObd">OBD</button><button id="pbZera">Zerar</button><button id="pbSair">Sair</button></div>
</div>
<div class="pMeio">
  <div class="pGau vel"><canvas id="pcVel" width="520" height="440"></canvas></div>
  <div class="pCentro">
    <div><div class="pRumo" id="pRumo">--</div><div class="pSub" id="pAlt">rumo · altitude</div></div>
    <div class="pAlexa" id="pAlexa"><div class="pEstado" id="pEstado">Alexa</div><div class="pLeg" id="pLeg">Diga “Alexa” ou toque aqui para falar</div><div class="pMic"><i id="pMic"></i></div></div>
    <div class="pSub" id="pExtra"></div>
  </div>
  <div class="pGau"><canvas id="pcDir" width="520" height="440"></canvas></div>
</div>
<div class="pTiles">
  <div class="tile pMus"><span>música</span></div>
  <div class="tile"><span>viagem</span><b id="tKm">0,0<small>km</small></b></div>
  <div class="tile"><span>tempo</span><b id="tTempo">0:00</b></div>
  <div class="tile"><span>média</span><b id="tMed">0<small>km/h</small></b></div>
  <div class="tile"><span>máxima</span><b id="tMax">0<small>km/h</small></b></div>
  <div class="tile"><span id="tAl">bateria</span><b id="tA">--</b></div>
  <div class="tile"><span id="tBl">temp. externa</span><b id="tB">--</b></div>
</div>
<div class="pRodape"><div id="pTocando"></div><div id="pProx"></div></div>`;
  document.body.append(el);

  // ---------------------------------------------------------------- dados
  const D = { kmh: 0, kmhVis: 0, rumo: null, alt: null, acc: null, gpsOk: false, gx: 0, gy: 0, gVis: 0, bat: null, carregando: null,
              rpm: null, rpmVis: 0, temp: null, comb: null, volt: null, obdVel: null };
  const viagem = Object.assign({ km: 0, seg: 0, max: 0, inicio: Date.now() }, LSget('as_viagem', {}));
  let ultPos = null, ultT = 0, gpsId = null, aberto = false;

  const dist = (a, b) => { const R = 6371, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

  function ligarGps() {
    if (gpsId != null || !navigator.geolocation) return;
    gpsId = navigator.geolocation.watchPosition(p => {
      const c = p.coords, agora = p.timestamp || Date.now(), pos = { lat: c.latitude, lon: c.longitude };
      D.acc = c.accuracy; D.gpsOk = c.accuracy < 60;
      let v = c.speed != null && !isNaN(c.speed) ? c.speed * 3.6 : null;
      if (ultPos && ultT) {
        const km = dist(ultPos, pos), h = (agora - ultT) / 3600000;
        if (v == null && h > 0) v = km / h;
        if (D.gpsOk && (v ?? 0) > 3 && km < 1) viagem.km += km;
      }
      if (v != null && D.obdVel == null) D.kmh = v < 2 ? 0 : v;
      if (c.heading != null && !isNaN(c.heading) && D.kmh > 4) D.rumo = c.heading;
      if (c.altitude != null) D.alt = c.altitude;
      ultPos = pos; ultT = agora;
    }, () => { D.gpsOk = false; }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  }
  function desligarGps() { if (gpsId != null) navigator.geolocation.clearWatch(gpsId); gpsId = null; ultPos = null; }

  // força G (acelerômetro, sem a gravidade)
  window.addEventListener('devicemotion', e => {
    if (!aberto) return; const a = e.acceleration; if (!a || a.x == null) return;
    D.gx = D.gx * 0.85 + (a.x / 9.81) * 0.15; D.gy = D.gy * 0.85 + (a.y / 9.81) * 0.15;
  });
  navigator.getBattery?.().then(b => { const at = () => { D.bat = Math.round(b.level * 100); D.carregando = b.charging; }; at(); b.onlevelchange = b.onchargingchange = at; });

  // contagem da viagem (tempo em movimento e máxima)
  setInterval(() => {
    const v = D.obdVel ?? D.kmh;
    if (v > 3) viagem.seg += 1;
    viagem.max = Math.max(viagem.max, Math.round(v));
    LSset('as_viagem', viagem);
    // alerta de velocidade
    const passou = cfgP.limite > 0 && v > cfgP.limite;
    el.classList.toggle('alerta', passou && aberto);
    if (passou && aberto && Date.now() - (window.__ultAlerta || 0) > 8000) { window.__ultAlerta = Date.now(); window.bipPainel?.(); }
  }, 1000);

  // ---------------------------------------------------------------- OBD2 Bluetooth (ELM327 BLE)
  const OBD = { tx: null, rx: null, buf: '', esperando: null, ligado: false, nome: '' };
  const SERVICOS = [0xfff0, 0xffe0, 0x18f0, 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'];
  async function obdConectar(dev) {
    if (!navigator.bluetooth) throw new Error('Bluetooth Web não disponível neste navegador.');
    dev = dev || await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICOS });
    const gatt = await dev.gatt.connect(); OBD.tx = OBD.rx = null;
    for (const s of await gatt.getPrimaryServices()) for (const c of await s.getCharacteristics()) {
      if (!OBD.rx && (c.properties.notify || c.properties.indicate)) OBD.rx = c;
      if (!OBD.tx && (c.properties.write || c.properties.writeWithoutResponse)) OBD.tx = c;
    }
    if (!OBD.rx || !OBD.tx) throw new Error('Esse aparelho não parece um adaptador OBD2.');
    await OBD.rx.startNotifications();
    OBD.rx.addEventListener('characteristicvaluechanged', e => {
      OBD.buf += new TextDecoder().decode(e.target.value);
      if (OBD.buf.includes('>')) { const r = OBD.buf.split('>')[0]; OBD.buf = ''; const f = OBD.esperando; OBD.esperando = null; f?.(r); }
    });
    dev.addEventListener('gattserverdisconnected', () => { OBD.ligado = false; D.rpm = D.temp = D.comb = D.volt = D.obdVel = null; });
    OBD.nome = dev.name || 'OBD2'; LSset('as_obd', OBD.nome);
    for (const c of ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATSP0']) await obdCmd(c, 2500);
    OBD.ligado = true; obdLaco();
    return OBD.nome;
  }
  function obdCmd(c, ms = 1200) {
    return new Promise(ok => {
      OBD.esperando = ok; OBD.buf = '';
      const b = new TextEncoder().encode(c + '\r');
      (OBD.tx.properties.writeWithoutResponse ? OBD.tx.writeValueWithoutResponse(b) : OBD.tx.writeValue(b)).catch(() => ok(''));
      setTimeout(() => { if (OBD.esperando === ok) { OBD.esperando = null; ok(''); } }, ms);
    });
  }
  const bytes = (r, pid) => { const h = r.replace(/[^0-9A-F]/gi, '').toUpperCase(); const i = h.indexOf('41' + pid); return i < 0 ? null : (h.slice(i + 4).match(/../g) || []).map(x => parseInt(x, 16)); };
  async function obdLaco() {
    let n = 0;
    while (OBD.ligado) {
      try {
        let b = bytes(await obdCmd('010C'), '0C'); if (b && b.length >= 2) D.rpm = (b[0] * 256 + b[1]) / 4;
        b = bytes(await obdCmd('010D'), '0D'); if (b) { D.obdVel = b[0]; D.kmh = b[0]; }
        if (n % 10 === 0) {
          b = bytes(await obdCmd('0105'), '05'); if (b) D.temp = b[0] - 40;
          b = bytes(await obdCmd('012F'), '2F'); if (b) D.comb = Math.round(b[0] * 100 / 255);
          const v = (await obdCmd('ATRV')).match(/(\d+(\.\d+)?)\s*V/i); if (v) D.volt = +v[1];
        }
      } catch {}
      n++; await new Promise(r => setTimeout(r, aberto ? 120 : 1500));
    }
  }
  async function obdReconectar() {
    try { const ds = await navigator.bluetooth?.getDevices?.(); const d = ds?.find(x => x.name === LSget('as_obd', '')); if (d) await obdConectar(d); } catch {}
  }

  // ---------------------------------------------------------------- desenho dos mostradores
  const cv1 = $('#pcVel'), cv2 = $('#pcDir'), g1 = cv1.getContext('2d'), g2 = cv2.getContext('2d');
  const tema = () => TEMAS[cfgP.tema] || TEMAS.sport;
  function aplicarTema() {
    const t = tema(); el.style.setProperty('--pa', t.a); el.style.setProperty('--pb', t.b); el.style.setProperty('--pc', t.c);
    el.style.setProperty('--pf', `radial-gradient(90% 80% at 50% 45%,#12141b 0,${t.fundo} 70%)`); el.style.setProperty('--pl', t.linha);
    document.body.style.setProperty('--pl', t.linha); $('#pcTema').textContent = t.nome; $('#pcTema').classList.add('ok');
  }
  const A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
  function mostrador(g, val, max, opt) {
    const W = g.canvas.width, H = g.canvas.height, cx = W / 2, cy = H * 0.53, r = Math.min(W * 0.46, H * 0.47), t = tema();
    g.clearRect(0, 0, W, H); g.lineCap = 'butt';
    // trilho de segmentos (estilo LED)
    const N = 60, frac = Math.max(0, Math.min(1, val / max));
    for (let i = 0; i < N; i++) {
      const a = A0 + (A1 - A0) * (i + 0.15) / N, b = A0 + (A1 - A0) * (i + 0.85) / N, on = i / N < frac;
      const f = i / N, vermelho = opt.verm != null && f >= opt.verm;
      g.beginPath(); g.arc(cx, cy, r, a, b); g.lineWidth = r * 0.12;
      g.strokeStyle = on ? (vermelho ? '#ff2d3d' : f > 0.66 ? t.a : f > 0.33 ? t.b : t.c) : (vermelho ? '#3a1216' : '#1a1c24');
      g.stroke();
    }
    // marcações e números
    g.fillStyle = '#8b93a3'; g.font = `600 ${Math.round(r * 0.11)}px Rajdhani,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 0; k <= opt.div; k++) {
      const a = A0 + (A1 - A0) * k / opt.div, x = cx + Math.cos(a) * r * 0.74, y = cy + Math.sin(a) * r * 0.74;
      g.fillText(opt.rot(k), x, y);
    }
    // ponteiro
    const ap = A0 + (A1 - A0) * frac;
    g.strokeStyle = t.a; g.lineWidth = 4; g.lineCap = 'round'; g.shadowColor = t.a; g.shadowBlur = 14;
    g.beginPath(); g.moveTo(cx + Math.cos(ap) * r * 0.3, cy + Math.sin(ap) * r * 0.3); g.lineTo(cx + Math.cos(ap) * r * 0.9, cy + Math.sin(ap) * r * 0.9); g.stroke();
    g.shadowBlur = 0;
    // valor digital
    g.fillStyle = '#f5f7fb'; g.font = `700 ${Math.round(r * 0.5)}px Rajdhani,sans-serif`; g.fillText(opt.txt, cx, cy - r * 0.02);
    g.fillStyle = t.c; g.font = `600 ${Math.round(r * 0.12)}px Rajdhani,sans-serif`; g.fillText(opt.un, cx, cy + r * 0.32);
    if (opt.rodape) { g.fillStyle = '#8b93a3'; g.font = `600 ${Math.round(r * 0.1)}px Rajdhani,sans-serif`; g.fillText(opt.rodape, cx, cy + r * 0.62); }
  }
  function forcaG(g) {
    const W = g.canvas.width, H = g.canvas.height, cx = W / 2, cy = H * 0.5, r = Math.min(W, H) * 0.34, t = tema();
    g.clearRect(0, 0, W, H);
    g.strokeStyle = '#1f222b'; g.lineWidth = 2;
    for (const k of [1, 0.66, 0.33]) { g.beginPath(); g.arc(cx, cy, r * k, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
    g.fillStyle = '#8b93a3'; g.font = `600 ${Math.round(r * 0.1)}px Rajdhani,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.textAlign = 'left'; g.fillText('0,5', cx + r * 0.66 + 4, cy - 12); g.fillText('1 G', cx + r + 6, cy - 12); g.textAlign = 'center';
    const x = Math.max(-1, Math.min(1, D.gx)), y = Math.max(-1, Math.min(1, D.gy));
    g.fillStyle = t.a; g.shadowColor = t.a; g.shadowBlur = 18;
    g.beginPath(); g.arc(cx + x * r, cy - y * r, r * 0.08, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    D.gVis = D.gVis * 0.7 + Math.hypot(x, y) * 0.3;
    g.fillStyle = '#f5f7fb'; g.font = `700 ${Math.round(r * 0.3)}px Rajdhani,sans-serif`; g.fillText(D.gVis.toFixed(2).replace('.', ','), cx, cy + r * 1.22);
    g.fillStyle = t.c; g.font = `600 ${Math.round(r * 0.11)}px Rajdhani,sans-serif`; g.fillText('FORÇA G', cx, cy - r * 1.2);
  }

  const RUMOS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  const p2 = n => String(n).padStart(2, '0');
  let quadro = 0;
  function desenhar() {
    if (!aberto) return;
    quadro++;
    for (const c of [cv1, cv2]) { const w = c.clientWidth, h = c.clientHeight; if (w > 50 && h > 50 && (c.width !== w || c.height !== h)) { c.width = w; c.height = h; } }
    const v = D.obdVel ?? D.kmh;
    D.kmhVis += (v - D.kmhVis) * 0.35;
    mostrador(g1, D.kmhVis, cfgP.maxVel, { div: cfgP.maxVel / 20, rot: k => String(k * 20), txt: String(Math.round(D.kmhVis)), un: 'KM/H',
      rodape: cfgP.limite ? `LIMITE ${cfgP.limite}` : (D.gpsOk ? '' : 'PROCURANDO GPS') });
    if (D.rpm != null) { D.rpmVis += (D.rpm - D.rpmVis) * 0.4; mostrador(g2, D.rpmVis / 1000, 8, { div: 8, rot: k => String(k), txt: (D.rpmVis / 1000).toFixed(1).replace('.', ','), un: 'RPM ×1000', verm: 0.8 }); }
    else forcaG(g2);
    if (quadro % 3 === 0) textos();
    const parado = v < 1 && Math.abs(D.kmhVis - v) < 0.5;
    setTimeout(() => requestAnimationFrame(desenhar), parado ? 250 : 80);
  }
  function textos() {
    const d = new Date();
    $('#pHora').textContent = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    $('#pData').textContent = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'short' });
    $('#pRumo').textContent = D.rumo == null ? '--' : RUMOS[Math.round(D.rumo / 45) % 8];
    $('#pAlt').textContent = `${D.alt == null ? '--' : Math.round(D.alt) + ' m'} · gps ${D.acc == null ? '--' : '±' + Math.round(D.acc) + ' m'}`;
    $('#pcGps').classList.toggle('ok', D.gpsOk); $('#pcObd').classList.toggle('ok', OBD.ligado);
    $('#pcObd').textContent = OBD.ligado ? 'OBD ' + OBD.nome : 'OBD';
    const con = $('#conexao'); $('#pcNet').classList.toggle('ok', !!con && con.classList.contains('ok'));
    $('#pEstado').textContent = ($('#estado')?.textContent || 'Alexa');
    const leg = $('#legenda')?.innerText.trim(); if (leg) $('#pLeg').textContent = leg.split('\n').slice(-2).join(' ');
    $('#pMic').style.width = Math.min(100, (window.__dbg?.nivel || 0) * 140) + '%';
    const km = viagem.km, h = viagem.seg / 3600;
    $('#tKm').innerHTML = `${km.toFixed(1).replace('.', ',')}<small>km</small>`;
    $('#tTempo').textContent = `${Math.floor(viagem.seg / 3600)}:${p2(Math.floor(viagem.seg / 60) % 60)}`;
    $('#tMed').innerHTML = `${h > 0.01 ? Math.round(km / h) : 0}<small>km/h</small>`;
    $('#tMax').innerHTML = `${viagem.max}<small>km/h</small>`;
    if (OBD.ligado) {
      $('#tAl').textContent = 'combustível'; $('#tA').innerHTML = D.comb == null ? '--' : `${D.comb}<small>%</small>`;
      $('#tBl').textContent = 'motor · bateria'; $('#tB').innerHTML = `${D.temp == null ? '--' : D.temp + '°'}<small>${D.volt == null ? '' : ' ' + D.volt.toFixed(1) + 'V'}</small>`;
    } else {
      $('#tAl').textContent = 'bateria tablet'; $('#tA').innerHTML = D.bat == null ? '--' : `${D.bat}<small>%${D.carregando ? ' ⚡' : ''}</small>`;
      $('#tBl').textContent = 'temp. externa'; $('#tB').textContent = $('#climaT')?.textContent || '--';
    }
    const mus = $('#musica')?.classList.contains('on') ? $('#musTit')?.textContent : '';
    $('#pTocando').innerHTML = mus ? `Tocando: <b>${mus.replace(/[<>&]/g, '')}</b>` : '';
    const prox = document.querySelector('#agendaUl li'); $('#pProx').textContent = prox ? prox.innerText.replace(/\s+/g, ' ').slice(0, 60) : '';
  }

  // ---------------------------------------------------------------- abrir / fechar / comandos
  function abrir() {
    if (aberto) return; aberto = true;
    document.body.classList.add('painel'); aplicarTema(); ligarGps();
    if (!OBD.ligado) obdReconectar();
    requestAnimationFrame(desenhar);
  }
  function fechar() { aberto = false; document.body.classList.remove('painel'); desligarGps(); el.classList.remove('alerta'); }
  function zerar() { Object.assign(viagem, { km: 0, seg: 0, max: 0, inicio: Date.now() }); LSset('as_viagem', viagem); }
  function setTema(t) { if (TEMAS[t]) { cfgP.tema = t; salvar(); aplicarTema(); } }
  function proxTema() { const k = Object.keys(TEMAS); setTema(k[(k.indexOf(cfgP.tema) + 1) % k.length]); }

  $('#pbTema').onclick = proxTema;
  $('#pbZera').onclick = () => { if (confirm('Zerar a viagem?')) zerar(); };
  $('#pbSair').onclick = () => window.__sairCarro ? window.__sairCarro() : fechar();
  $('#pbObd').onclick = async () => {
    try { const n = await obdConectar(); $('#pLeg').textContent = 'OBD conectado: ' + n; }
    catch (e) { $('#pLeg').textContent = 'OBD: ' + (e.message || e); }
  };
  $('#pAlexa').onclick = () => window.__falar?.();

  function status() {
    const v = Math.round(D.obdVel ?? D.kmh), h = viagem.seg / 3600, p = [];
    p.push(`velocidade ${v} km/h${D.gpsOk || OBD.ligado ? '' : ' (GPS ainda sem sinal bom)'}`);
    p.push(`viagem ${viagem.km.toFixed(1)} km em ${Math.round(viagem.seg / 60)} min, média ${h > 0.01 ? Math.round(viagem.km / h) : 0} km/h, máxima ${viagem.max} km/h`);
    if (D.rumo != null) p.push(`rumo ${RUMOS[Math.round(D.rumo / 45) % 8]}`);
    if (D.alt != null) p.push(`altitude ${Math.round(D.alt)} m`);
    if (OBD.ligado) p.push(`rotação ${D.rpm == null ? '?' : Math.round(D.rpm)} rpm, motor ${D.temp ?? '?'} °C, combustível ${D.comb ?? '?'}%, bateria do carro ${D.volt ?? '?'} V`);
    else p.push('sem OBD conectado (rotação, combustível e temperatura do motor precisam de um adaptador OBD2 Bluetooth)');
    if (D.bat != null) p.push(`bateria do tablet ${D.bat}%`);
    if (cfgP.limite) p.push(`alerta de velocidade em ${cfgP.limite} km/h`);
    p.push(`tema ${tema().nome}`);
    return p.join('; ') + '.';
  }
  function comando(acao, valor) {
    const a = String(acao || '').toLowerCase();
    if (a === 'abrir') { abrir(); return 'Painel aberto.'; }
    if (a === 'fechar') { fechar(); return 'Painel fechado.'; }
    if (a.startsWith('tema')) { const t = a.split('_')[1] || ''; if (TEMAS[t]) setTema(t); else proxTema(); return `Tema ${tema().nome}.`; }
    if (a === 'zerar_viagem') { zerar(); return 'Viagem zerada.'; }
    if (a === 'limite') { cfgP.limite = Math.max(0, Math.round(+valor || 0)); salvar(); return cfgP.limite ? `Aviso acima de ${cfgP.limite} km/h.` : 'Alerta de velocidade desligado.'; }
    if (a === 'conectar_obd') { if (OBD.ligado) return 'O OBD já está conectado.'; obdReconectar(); return 'Tentando reconectar o OBD salvo. Se for a primeira vez, o usuário precisa tocar no botão OBD do painel com o carro parado.'; }
    return status();
  }
  window.Painel = { _teste(o) { Object.assign(D, o); }, abrir, fechar, comando, status, get aberto() { return aberto; } };
})();
