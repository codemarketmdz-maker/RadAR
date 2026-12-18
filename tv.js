/* RadAR · modo TV. RadAR. Se activa SOLO al abrir  https://…/Clima/tv/  (o con ?tv=1 al final de la dirección normal).
   - Botones grandes con teclas F1 a F10 (también teclas 1-9 y 0), táctil, mouse, flechas y OK del control remoto.
   - Selector de los 18 departamentos de Mendoza: acerca el mapa y muestra hoy + 3 días.
   No cambia nada de la web normal: usa los mismos botones y capas que ya existen. */
(function () {
  'use strict';

  /* nombre, latitud, longitud, zoom (centros aproximados de cada departamento) */
  const DEPS = [
    ['Mendoza, Capital', -32.8908, -68.8272, 12], ['Godoy Cruz', -32.9270, -68.8450, 12], ['Guaymallén', -32.8900, -68.7600, 11],
    ['Las Heras', -32.8530, -68.8280, 11], ['Lavalle', -32.7170, -68.5830, 10], ['Luján de Cuyo', -33.0330, -68.8830, 11],
    ['Maipú', -32.9830, -68.7830, 11], ['San Martín', -33.0830, -68.4670, 11], ['Junín', -33.1500, -68.4830, 12],
    ['Rivadavia', -33.1900, -68.4670, 11], ['Santa Rosa', -33.2500, -68.1500, 10], ['La Paz', -33.4600, -67.5500, 10],
    ['San Carlos', -33.7670, -69.0500, 10], ['Tunuyán', -33.5670, -69.0170, 10], ['Tupungato', -33.3670, -69.1500, 10],
    ['San Rafael', -34.6170, -68.3330, 9], ['General Alvear', -34.9670, -67.7000, 9], ['Malargüe', -35.4670, -69.5830, 8], ['Todo el país', -32.8908, -68.8272, 4]
  ];
  const $ = id => document.getElementById(id);
  const safe = (fn, d) => { try { return fn(); } catch (e) { return d; } };
  const LSget = k => safe(() => localStorage.getItem('radar_' + k));
  const LSset = (k, v) => safe(() => localStorage.setItem('radar_' + k, v));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  document.documentElement.classList.add('tv');
  document.body.classList.add('tv');

  /* ---------- botones F1 a F10 ---------- */
  const chip = k => { const b = document.querySelector('.mx-dock .mx-chip[data-k="' + k + '"]'); if (b) b.click(); };
  const chipOn = k => () => { const b = document.querySelector('.mx-dock .mx-chip[data-k="' + k + '"]'); return !!(b && b.classList.contains('on')); };
  /* F1: satélite GOES. Cada toque pasa a la siguiente vista: topes de nubes (infrarrojo) → visible (foto real, de día) → las dos → apagado */
  /* Visible (banda 2): en GIBS esta capa es de 1 km y usa la grilla de zoom 7, no la 6 de la web normal (por eso no mostraba nada).
     Si aun así no carga, prueba la otra grilla (hasta 2 veces). Y se hace más opaca para que se vea sobre el mapa claro. */
  let visLvl = 7, visOk = 0, visBad = 0, visFlips = 0;
  function visApply() {
    safe(() => { visL.options.maxNativeZoom = visLvl; visL.setUrl(VIS_URL.replace(/Level\d+/, 'Level' + visLvl)); });
  }
  safe(() => {
    visL.setOpacity(.8); visApply();
    visL.on('tileload', () => { visOk++; });
    visL.on('tileerror', () => {
      visBad++;
      if (visBad >= 8 && visOk === 0 && visFlips < 2) { visFlips++; visLvl = visLvl === 7 ? 6 : 7; visBad = 0; visApply(); }
    });
  });

  /* Satélite en color real (GeoColor, NASA GIBS GOES-East): de día color verdadero, de noche infrarrojo */
  let geoOn = false, geoL = null, geoLvl = 7, geoOk = 0, geoErr = 0;
  const geoUrl = () => 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_GeoColor/default/default/GoogleMapsCompatible_Level' + geoLvl + '/{z}/{y}/{x}.png?t={b}';
  const geoBucket = () => Math.floor(Date.now() / 600000);
  function geoMake() {
    if (geoL) { try { map.removeLayer(geoL); } catch (e) {} }
    geoOk = geoErr = 0;
    geoL = L.tileLayer(geoUrl(), { b: geoBucket(), opacity: .9, maxNativeZoom: geoLvl, maxZoom: 18, zIndex: 5, attribution: 'NASA GIBS / GOES GeoColor' });
    geoL.on('tileload', () => { geoOk++; });
    geoL.on('tileerror', () => {   // si la matriz de zoom no es la correcta, prueba la otra (6 ↔ 7)
      geoErr++;
      if (geoErr === 6 && geoOk === 0 && geoOn) { geoLvl = geoLvl === 7 ? 6 : 7; geoMake(); geoL.addTo(map); }
    });
  }
  function geoSet(on) {
    geoOn = on;
    if (on) { geoMake(); geoL.addTo(map); } else if (geoL) { map.removeLayer(geoL); }
  }
  setInterval(() => { if (geoOn && geoL) { geoL.options.b = geoBucket(); geoL.redraw(); } }, 600000);
  /* F1: satélite. Cada toque pasa a la vista siguiente:
     topes IR → visible → IR+visible → color real (GeoColor) → apagado */
  const satState = () => geoOn ? 4 : safe(() => (irOn ? 1 : 0) + (visibleOn ? 2 : 0), 0);   // 0 nada · 1 IR · 2 visible · 3 las dos · 4 color real
  const radarOpen = () => { const m = $('rdModal'); return !!(m && m.classList.contains('active')); };
  const BTNS = [
    ['F1', '🌤️', 'Visible', () => { const v = $('visible'); if (v) v.click(); }, () => safe(() => visibleOn)],
    ['F2', '☁️', 'Infrarrojo', () => { const c = $('clouds'); if (c) c.click(); }, () => safe(() => irOn)],
    ['F3', '🌧️', 'Lluvia', () => chip('rain'), chipOn('rain')],
    ['F4', '⚡', 'Rayos', () => chip('rayos'), chipOn('rayos')],
    ['F5', '💨', 'Viento', () => chip('wind'), chipOn('wind')],
    ['F6', '🌡️', 'Temp.', () => chip('temp'), chipOn('temp')],
    ['U', '☀️', 'UV', () => chip('uv'), chipOn('uv')],
    ['F7', '〰️', 'Isobaras', () => isoToggle(), () => isoOn],
    ['F8', '🧭', 'Rumbo', () => chip('dir'), chipOn('dir')],
    ['F9', '⚠️', 'Alertas SMN', () => avisos(), () => avOn],
    ['F10', '🛰️', 'Radares', () => allRadars(), () => radOn],
    ['R', '🏆', 'Ranking', () => rankToggle(), () => rkOn],
    ['F', '⛶', 'Pantalla', () => { safe(() => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }); }, () => !!document.fullscreenElement]
  ];

  /* ---------- Básica / Pro ---------- Sin plan confirmado se muestra la Básica. */
  const isPro = () => window.CM_TIER === 'pro';
  let rkOn = false;
  const BASIC_BTNS = ['F1', 'F2', 'F5', 'F8', 'F'];
  const basicDeps = () => ['Mendoza, Capital', 'Todo el país'].concat((window.CM_CFG && window.CM_CFG.basicDeps) || ['Godoy Cruz', 'Guaymallén', 'Las Heras']);
  const okBtn = k => isPro() || BASIC_BTNS.includes(k);
  const okDep = i => isPro() || basicDeps().includes(DEPS[i][0]);

  let root, listEl, deptEl, selBtn, fcEl, barEl, idx = 0, token = 0, fcTimer = 0, rayTimer = 0, lastFc = null;

  /* Relieve siempre de fondo: base sombreada + sombras multiplicadas por encima del satélite */
  let relL = null, cloudOp = Number(LSget('tv_nubes')) || 70, radOn = false, isoOn = false, isoG = null, isoT = 0;
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  const note = t => { const n = $('tvNote'); if (n) n.textContent = t; };
  function pane(name, z, blend) { let p = map.getPane(name); if (!p) { p = map.createPane(name); p.style.zIndex = z; p.style.pointerEvents = 'none'; if (blend) p.style.mixBlendMode = blend; } return name; }
  const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';
  const esri = n => ESRI + n + '/MapServer/tile/{z}/{y}/{x}';
  const BASES = [
    ['topo', 'Topografía y fondo marino', GIBS + 'BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg', 8],
    ['rel', 'Relieve', esri('World_Shaded_Relief'), 13],
    ['fis', 'Físico', esri('World_Physical_Map'), 8],
    ['ter', 'Terreno y suelo', esri('World_Topo_Map'), 18],
    ['sat', 'Satélite del suelo', esri('World_Imagery'), 18],
    ['oce', 'Océanos', esri('Ocean/World_Ocean_Base'), 13],
    ['curv', 'Curvas de nivel', 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 17],
    ['calle', 'Calles', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', 19]
  ];
  let baseK = LSget('tv_capa') || 'topo', baseL = null, seaL = null, shadeL = null, nameL = null, hdL = null;
  const flag = { sea: LSget('tv_sea') !== '0', shade: LSget('tv_shade') !== '0', name: LSget('tv_name') !== '0' };
  function layersApply() {
    const k = isPro() ? baseK : 'fis', b = BASES.find(x => x[0] === k) || BASES[0];
    if (baseL) map.removeLayer(baseL);
    baseL = L.tileLayer(b[2], { pane: pane('tvFondo', 100), maxNativeZoom: b[3], maxZoom: 18, attribution: b[1] + ': NASA, Esri, OpenStreetMap, OpenTopoMap' }).addTo(map);
    if (hdL) map.removeLayer(hdL);
    hdL = b[0] === 'topo' || b[0] === 'fis' ? L.tileLayer(esri('World_Imagery'), { pane: 'tvFondo', minZoom: 8, maxZoom: 18, zIndex: 2 }).addTo(map) : null;
    [[seaL, isPro() && flag.sea], [shadeL, isPro() && flag.shade], [nameL, flag.name]].forEach(([l, on]) => { if (on) l.addTo(map); else map.removeLayer(l); });
  }
  /* temperatura del agua (NASA MUR): se publica con atraso, por eso pide de hace 2 días y, si falla, retrocede */
  function seaMake() {
    let back = 2, bad = 0, ok = 0;
    const url = () => GIBS + 'GHRSST_L4_MUR_Sea_Surface_Temperature/default/' + new Date(Date.now() - back * 864e5).toISOString().slice(0, 10) + '/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png';
    const l = L.tileLayer(url(), { pane: pane('tvMar', 150), maxNativeZoom: 7, maxZoom: 18, opacity: .8, attribution: 'Temperatura del mar: NASA GHRSST MUR' });
    l.on('tileload', () => ok++);
    l.on('tileerror', () => { if (!ok && ++bad > 5 && back < 6) { back++; bad = 0; l.setUrl(url()); } });
    return l;
  }
  function relief() {
    const osm = []; map.eachLayer(l => { if (l._url && /openstreetmap\.org/.test(l._url) && l !== baseL) osm.push(l); }); osm.forEach(l => map.removeLayer(l));
    const dup = []; map.eachLayer(l => { if (l._url && /Boundaries_and_Places|only_labels/.test(l._url) && l !== nameL) dup.push(l); }); dup.forEach(l => map.removeLayer(l));
    if (shadeL) return;
    seaL = seaMake();
    shadeL = L.tileLayer(esri('Elevation/World_Hillshade'), { pane: pane('tvSombra', 250, 'multiply'), opacity: .45, maxNativeZoom: 15, maxZoom: 18 });
    nameL = L.tileLayer(esri('Reference/World_Boundaries_and_Places'), { pane: pane('tvLbl', 450), maxNativeZoom: 13, maxZoom: 18 });
    layersApply(); layersCtl();
  }
  function layersCtl() {
    const w = $('mapWrap') || document.body, p = document.createElement('div'), btn = document.createElement('button');
    p.id = 'tvCapas'; p.hidden = true;
    btn.type = 'button'; btn.id = 'tvCapasBtn'; btn.textContent = '🗺️'; btn.title = 'Capas del mapa (C)'; btn.setAttribute('aria-label', btn.title);
    const draw = () => {
      const pro = isPro();
      p.innerHTML = BASES.filter(b => pro || b[0] === 'fis').map(b => '<button type="button" data-b="' + b[0] + '" aria-pressed="' + (b[0] === (pro ? baseK : 'fis')) + '">' + b[1] + '</button>').join('') + '<hr>' +
        [['sea', 'Temperatura del agua'], ['shade', 'Sombras de relieve'], ['name', 'Nombres y límites']].filter(f => pro || f[0] === 'name').map(f => '<button type="button" data-f="' + f[0] + '" aria-pressed="' + flag[f[0]] + '">' + f[1] + '</button>').join('');
    };
    p.onclick = e => {
      const t = e.target.closest('button'); if (!t) return;
      const { b, f } = t.dataset;
      if (b) { if (isPro()) { baseK = b; LSset('tv_capa', b); } } else { flag[f] = !flag[f]; LSset('tv_' + f, flag[f] ? '1' : '0'); }
      layersApply(); draw(); p.querySelector(b ? '[data-b="' + b + '"]' : '[data-f="' + f + '"]').focus();
    };
    btn.onclick = () => { p.hidden = !p.hidden; if (!p.hidden) { draw(); p.querySelector('button').focus(); } };
    w.appendChild(p);
    window.addEventListener('cm-tier', () => { p.hidden = true; });
    const z = document.querySelector('.mx-zoom'); if (z) z.prepend(btn); else { btn.className = 'suelto'; w.appendChild(btn); }
  }
  /* infrarrojo sin fondo gris: el suelo despejado queda transparente y solo se ven las nubes */
  let irHecho = false;
  /* misma limpieza para la capa fija y para cada cuadro de la animación */
  window.irLimpiarCapa = function (L0) {
    L0.createTile = function (coords, done) {
      const c = document.createElement('canvas'), im = new Image(); c.width = c.height = 256;
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        const x = c.getContext('2d'); x.drawImage(im, 0, 0, 256, 256);
        const d = x.getImageData(0, 0, 256, 256), p = d.data;
        for (let i = 0; i < p.length; i += 4) {
          if (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) < 20) p[i + 3] *= Math.max(0, Math.min(.75, (p[i] - 135) / 120));
        }
        x.putImageData(d, 0, 0); done(null, c);
      };
      im.onerror = () => done(new Error('sin imagen'), c);
      im.src = this.getTileUrl(coords);
      return c;
    };
    return L0;
  };
  function irClaro() {
    if (irHecho) return; irHecho = true;
    window.irLimpiarCapa(irL);
    irL.redraw();
  }
  function cloudApply() {
    safe(irClaro);
    const v = cloudOp / 100;
    safe(() => visL.setOpacity(v)); safe(() => irL.setOpacity(v)); safe(() => geoL && geoL.setOpacity(v));
    const s = $('tvOp'), t = $('tvOpV'); if (s) s.value = cloudOp; if (t) t.textContent = cloudOp + '%';
  }
  function cloudStep(d) { cloudOp = Math.max(10, Math.min(100, cloudOp + d)); LSset('tv_nubes', cloudOp); cloudApply(); }
  function baseCtl() {
    const w = $('mapWrap') || document.body, d = document.createElement('div'); d.id = 'tvBase';
    d.innerHTML = '<div class="tv-op"><span>Nubes <b id="tvOpV"></b></span><input type="range" id="tvOp" min="10" max="100" step="5" aria-label="Opacidad de las nubes" title="Opacidad de las nubes ( [ y ] )"></div><small id="tvNote" aria-live="polite"></small>';
    w.appendChild(d);
    $('tvOp').oninput = e => { cloudOp = Number(e.target.value); LSset('tv_nubes', cloudOp); cloudApply(); };
    relief(); cloudApply();
  }
  let anim = null, animI = 0, animT = 0, animR = 0;
  const animStop = () => { clearInterval(animT); animT = 0; const b = $('tvPlay'); if (b) b.textContent = '▶'; };
  function animShow(i) { if (!anim) return; animI = (i + anim.n) % anim.n; anim.show(animI); $('tvSl').value = animI; $('tvHora').textContent = anim.label(animI); }
  function animPlay() { if (animT) return animStop(); $('tvPlay').textContent = '⏸'; animT = setInterval(() => animShow(animI + 1), 700); }
  async function radLoad() {
    const a = await window.rdTodos(true);
    if (!radOn) return;
    if (!a) { note('No pude traer los radares.'); return; }
    let bar = $('tvAnim');
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'tvAnim';
      bar.innerHTML = '<button type="button" id="tvPrev" aria-label="Imagen anterior">⏮</button><button type="button" id="tvPlay" aria-label="Animar radar">▶</button><button type="button" id="tvNext" aria-label="Imagen siguiente">⏭</button><input type="range" id="tvSl" min="0" aria-label="Hora del radar"><span id="tvHora"></span>';
      ($('mapWrap') || document.body).appendChild(bar);
      $('tvPrev').onclick = () => { animStop(); animShow(animI - 1); };
      $('tvNext').onclick = () => { animStop(); animShow(animI + 1); };
      $('tvPlay').onclick = animPlay;
      $('tvSl').oninput = e => { animStop(); animShow(+e.target.value); };
    }
    anim = a; bar.hidden = false; $('tvSl').max = a.n - 1; note(''); animShow(a.n - 1);
  }
  function allRadars() {
    if (typeof window.rdTodos !== 'function') return;
    radOn = !radOn; clearInterval(animR); animStop();
    if (radOn) { note('Cargando radares…'); radLoad(); animR = setInterval(() => { if (!animT) radLoad(); }, 300000); }
    else { window.rdTodos(false); anim = null; note(''); const b = $('tvAnim'); if (b) b.hidden = true; }
  }
  /* Avisos oficiales del SMN: zonas pintadas en el mapa + lista */
  let avOn = false, avT = 0;
  /* nombre aproximado de las provincias que toca un aviso (por polígono) */
  const PROV = [['Jujuy', -23.3, -65.8], ['Salta', -24.8, -65.4], ['Formosa', -24.9, -59.9], ['Chaco', -26.4, -60.9], ['Misiones', -27, -54.7], ['Corrientes', -28.7, -57.8], ['Tucumán', -26.9, -65.3], ['Catamarca', -27.5, -66.6], ['Santiago del Estero', -27.8, -63.3], ['Santa Fe', -30.9, -60.9], ['La Rioja', -29.7, -66.9], ['Córdoba', -32, -63.8], ['Entre Ríos', -32.1, -59.2], ['San Juan', -30.9, -68.5], ['San Luis', -33.7, -66], ['Mendoza', -34.6, -68.5], ['Buenos Aires', -36.6, -60], ['La Pampa', -37.1, -65.5], ['Neuquén', -38.9, -70], ['Río Negro', -40.5, -67.5], ['Chubut', -43.8, -68.5], ['Santa Cruz', -48.8, -70], ['Tierra del Fuego', -54.1, -67.6]];
  function zonas(a) {
    if (a.area && !/^Área indicada/.test(a.area)) return a.area;
    const dentro = (p, y, x) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { if ((p[i][0] > y) !== (p[j][0] > y) && x < (p[j][1] - p[i][1]) * (y - p[i][0]) / (p[j][0] - p[i][0]) + p[i][1]) r = !r; } return r; };
    const out = new Set();
    (a.polys || []).forEach(p => {
      PROV.forEach(v => { if (dentro(p, v[1], v[2])) out.add(v[0]); });
      if (!out.size) { const cy = p.reduce((s2, q) => s2 + q[0], 0) / p.length, cx = p.reduce((s2, q) => s2 + q[1], 0) / p.length; out.add(PROV.slice().sort((m, n) => Math.hypot(m[1] - cy, m[2] - cx) - Math.hypot(n[1] - cy, n[2] - cx))[0][0]); }
    });
    return [...out].join(', ');
  }
  async function avisosLoad() {
    const p = $('tvAvisos'), data = await window.mxSmn(true);
    if (!avOn) return;
    const hasta = a => a.expires && !isNaN(new Date(a.expires)) ? ' · hasta ' + new Date(a.expires).toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
    const fh = t => t ? new Date(t).toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Mendoza' }).replace(',', '') : '';
    const por = {}, vistos = new Set();
    data.forEach(a => {
      const v = window.mxSev(a), k = [a.title, v.n, a.onset, a.expires, String(a.desc).slice(0, 60)].join('|');
      if (vistos.has(k)) return; vistos.add(k);
      (zonas(a) || 'Zona en el mapa').split(', ').forEach(z => (por[z] = por[z] || []).push({ a, v }));
    });
    const niv = v => ({ Amarillo: 1, Naranja: 2, Rojo: 3 }[v.n]);
    const prov = Object.keys(por).sort((m, n) => Math.max(...por[n].map(x => niv(x.v))) - Math.max(...por[m].map(x => niv(x.v))) || m.localeCompare(n));
    p.innerHTML = '<b>Avisos oficiales del SMN</b>' + (data.error ? '<p>No pude consultar el SMN. Esto no significa que no haya alertas.</p>' : !data.length ? '<p>La fuente que lee esta app no trae avisos ahora. <b>Puede haber alertas amarillas, naranjas o rojas vigentes.</b></p><p><a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener" style="color:#ffd27a">Ver alertas en smn.gob.ar</a></p>' :
      prov.map(z => '<div class="av-p"><div class="av-z">📍 ' + esc(z) + '</div>' + por[z].sort((m, n) => niv(n.v) - niv(m.v) || (m.a.expires || 0) - (n.a.expires || 0)).map(({ a, v }) =>
        '<div class="av-i" style="border-color:' + v.c + '"><b style="color:' + v.c + '">' + esc(a.title || a.event) + ' · ' + v.n + '</b><br><small>' + (a.onset ? 'Desde ' + esc(fh(a.onset)) + ' h<br>' : '') + 'Hasta ' + esc(fh(a.expires)) + ' h</small>' +
        (a.desc ? '<br><span class="av-d">' + esc(String(a.desc).replace(/^El [áa]rea ser[áa] afectada por /i, '').slice(0, 170)) + (String(a.desc).length > 200 ? '…' : '') + '</span>' : '') + '</div>').join('') + '</div>').join(''));
    window.mxSet('smn', true);
  }
  function avisos() {
    if (!window.mxSmn) return;
    avOn = !avOn; clearInterval(avT);
    let p = $('tvAvisos');
    if (!p) { p = document.createElement('div'); p.id = 'tvAvisos'; ($('mapWrap') || document.body).appendChild(p); }
    p.hidden = !avOn;
    if (avOn) { p.textContent = 'Consultando el SMN…'; avisosLoad(); avT = setInterval(avisosLoad, 360000); }
    else window.mxSet('smn', false);
  }

  /* ---------- Ranking: mínima y máxima de Mendoza Capital (convención de las 9 y las 21 h) + comparación del mes ---------- */
  const TZ = 'America/Argentina/Mendoza', MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const addD = (k, n) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10) + n)).toISOString().slice(0, 10);
  const fdm = k => k.slice(8, 10) + '/' + k.slice(5, 7);
  const f1 = v => v == null ? '–' : (Math.round(v * 10) / 10).toString().replace('.', ',') + '°';
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  function convExt(H, day) {   // mínima: 21 h de ayer a 9 h de hoy · máxima: 9 h a 21 h
    const lo = addD(day, -1) + 'T21:00', m9 = day + 'T09:00', m21 = day + 'T21:00', mn = [], mx = [];
    H.time.forEach((t, i) => { const v = H.temperature_2m[i]; if (v == null) return; if (t >= lo && t <= m9) mn.push(v); if (t >= m9 && t <= m21) mx.push(v); });
    return { min: mn.length ? Math.min.apply(null, mn) : null, max: mx.length ? Math.max.apply(null, mx) : null };
  }
  async function climMes(mes, lat, lon) {
    const key = 'tw_clim2_' + mes + '_' + lat + '_' + lon;
    try { const c = JSON.parse(localStorage.getItem(key)); if (c && c.n) return c; } catch (e) { }
    const j = await jget('https://archive-api.open-meteo.com/v1/archive?latitude=' + lat + '&longitude=' + lon + '&start_date=1991-01-01&end_date=2020-12-31&daily=temperature_2m_max,temperature_2m_min&timezone=' + encodeURIComponent(TZ), 30000);
    const mx = [], mn = []; let rMx = [-99, ''], rMn = [99, ''];
    j.daily.time.forEach((t, i) => {
      if (+t.slice(5, 7) !== mes) return; const a = j.daily.temperature_2m_max[i], b = j.daily.temperature_2m_min[i];
      if (a != null) { mx.push(a); if (a > rMx[0]) rMx = [a, t.slice(0, 4)]; } if (b != null) { mn.push(b); if (b < rMn[0]) rMn = [b, t.slice(0, 4)]; }
    });
    const c = { n: mx.length, mx: avg(mx), mn: avg(mn), rMx, rMn };
    try { localStorage.setItem(key, JSON.stringify(c)); } catch (e) { }
    return c;
  }
  async function rankLoad() {
    const p = $('tvRank'); if (!p) return; const d = DEPS[0];
    p.innerHTML = '<b>🏆 Ranking · ' + esc(d[0]) + '</b><button id="tvRankX" aria-label="Cerrar">✕</button><p>Consultando los registros…</p>';
    $('tvRankX').onclick = () => rankToggle();
    try {
      const now = new Date().toLocaleString('sv-SE', { timeZone: TZ }), hoy = now.slice(0, 10), hh = +now.slice(11, 13), mes = +hoy.slice(5, 7);
      const [j, cl] = await Promise.all([
        jget('https://api.open-meteo.com/v1/forecast?latitude=' + d[1] + '&longitude=' + d[2] + '&hourly=temperature_2m&past_days=32&forecast_days=1&timezone=' + encodeURIComponent(TZ), 15000),
        climMes(mes, d[1], d[2]).catch(() => null)]);
      if (!rkOn) return;
      const H = j.hourly, dias = [];
      for (let k = hoy.slice(0, 8) + '01'; k < hoy; k = addD(k, 1)) { const e = convExt(H, k); if (e.min != null && e.max != null) dias.push(Object.assign({ k }, e)); }
      const t = convExt(H, hoy), mM = avg(dias.map(x => x.max)), mm = avg(dias.map(x => x.min));
      const dif = (a, b) => a == null || b == null ? '' : ' <i class="' + (a - b >= 0 ? 'cal' : 'fri') + '">' + (a - b >= 0 ? '+' : '−') + f1(Math.abs(a - b)).replace('°', '') + '°</i>';
      const parcial = hh < 21 ? ' <small>(en curso: hasta las 21 h incluye el pronóstico)</small>' : '';
      const rk = (arr, key, desc) => arr.slice().sort((a, b) => desc ? b[key] - a[key] : a[key] - b[key]).slice(0, 3).map((x, i) => (i + 1) + '. ' + fdm(x.k) + ' ' + f1(x[key])).join(' · ');
      const todayPos = dias.length ? (dias.filter(x => x.max > (t.max == null ? 99 : t.max)).length + 1) : null;
      let h = '<b>🏆 Ranking · ' + esc(d[0]) + '</b><button id="tvRankX" aria-label="Cerrar">✕</button>' +
        '<div class="rk-h">Hoy ' + fdm(hoy) + '</div><div class="rk-g"><div><small>Mínima (21 h de ayer a 9 h)</small><strong class="fri">' + f1(t.min) + '</strong></div><div><small>Máxima (9 h a 21 h)</small><strong class="cal">' + f1(t.max) + '</strong></div></div>' + parcial +
        '<div class="rk-h">Comparación de ' + MESES[mes - 1] + '</div><table><tr><th></th><th>Mín</th><th>Máx</th></tr>' +
        '<tr><td>Este mes (hasta ayer)</td><td>' + f1(mm) + '</td><td>' + f1(mM) + '</td></tr>' +
        (cl ? '<tr><td>Normal 1991–2020</td><td>' + f1(cl.mn) + '</td><td>' + f1(cl.mx) + '</td></tr><tr><td>Diferencia este mes</td><td>' + (dif(mm, cl.mn) || '–') + '</td><td>' + (dif(mM, cl.mx) || '–') + '</td></tr><tr><td>Hoy vs normal</td><td>' + (dif(t.min, cl.mn) || '–') + '</td><td>' + (dif(t.max, cl.mx) || '–') + '</td></tr>' +
          '<tr><td>Récord del mes (modelo)</td><td>' + f1(cl.rMn[0]) + ' <small>' + cl.rMn[1] + '</small></td><td>' + f1(cl.rMx[0]) + ' <small>' + cl.rMx[1] + '</small></td></tr>' : '') + '</table>' +
        (cl ? '' : '<p><small>No pude traer el promedio histórico ahora.</small></p>') +
        (dias.length ? '<div class="rk-h">Ranking del mes</div><div class="rk-l">🔥 Más cálidos: ' + rk(dias, 'max', true) + '</div><div class="rk-l">❄️ Más fríos: ' + rk(dias, 'min', false) + '</div>' +
          (todayPos ? '<div class="rk-l">Hoy está N.º ' + todayPos + ' de ' + (dias.length + 1) + ' días por temperatura máxima.</div>' : '') : '') +
        '<div class="rk-h">Últimos días</div><table><tr><th>Día</th><th>Mín</th><th>Máx</th></tr>' + (function () { const o = []; for (let q = 1; q <= 7; q++) { const k = addD(hoy, -q), e = convExt(H, k); o.push('<tr><td>' + fdm(k) + '</td><td>' + f1(e.min) + '</td><td>' + f1(e.max) + '</td></tr>'); } return o.join(''); })() + '</table>' +
        '<p class="rk-n">Valores horarios de modelo (Open-Meteo) para el punto de la ciudad, con la convención del SMN: mínima a las 9 h, máxima a las 21 h. Son estimaciones; las mínimas y máximas de la estación pueden variar unos grados. Normal y récord: reanálisis ERA5 1991–2020, no son registros oficiales.</p>';
      p.innerHTML = h; $('tvRankX').onclick = () => rankToggle();
    } catch (e) { if (rkOn) { p.innerHTML = '<b>🏆 Ranking</b><button id="tvRankX">✕</button><p>No pude traer los datos ahora. Probá de nuevo en un minuto.</p>'; $('tvRankX').onclick = () => rankToggle(); } }
  }
  function rankToggle() {
    rkOn = !rkOn; let p = $('tvRank');
    if (!p) { p = document.createElement('div'); p.id = 'tvRank'; ($('mapWrap') || document.body).appendChild(p); }
    p.hidden = !rkOn; if (rkOn) rankLoad(); setTimeout(syncOn, 50);
  }
  /* contorno de Argentina bien marcado (Natural Earth, incluye Malvinas) */
  function borde() {
    fetch('data/argentina.json').then(r => r.json()).then(j => {
      const p = pane('tvBorde', 430), rend = L.svg({ pane: p });
      [['#000', 5], ['#fff', 2.2]].forEach(([color, weight]) => L.geoJSON(j, { renderer: rend, interactive: false, style: { color, weight, fill: false } }).addTo(map));
    }).catch(() => {});
  }
  /* Isobaras estilo mapa sinóptico: presión de modelo (Open-Meteo) en grilla de 5°, suavizada a 1° */
  const cub = (a, b, c, d, t) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const COL = [[985, 12, 80, 150], [1000, 20, 135, 155], [1010, 130, 185, 180], [1016, 190, 185, 165], [1022, 180, 140, 90], [1032, 150, 80, 50]];
  function color(v) {
    let i = 1; while (i < COL.length - 1 && v > COL[i][0]) i++;
    const a = COL[i - 1], b = COL[i], t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0])));
    return [1, 2, 3].map(k => a[k] + t * (b[k] - a[k]));
  }
  async function isoLoad() {
    const S = 5, LA = -65, LO = -120, NY = 13, NX = 21, P = [];
    for (let i = 0; i < NY; i++) for (let j = 0; j < NX; j++) P.push([LA + i * S, LO + j * S]);
    try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?current=pressure_msl&latitude=' + P.map(p => p[0]) + '&longitude=' + P.map(p => p[1]));
      if (!r.ok) throw 0;
      const v = (await r.json()).map(x => x.current.pressure_msl);
      if (!isoOn) return;
      isoG.clearLayers();
      const cl = (n, m) => Math.max(0, Math.min(m - 1, n)), at = (i, j) => v[cl(i, NY) * NX + cl(j, NX)];
      const H = (NY - 1) * S + 1, W = (NX - 1) * S + 1, G = [];
      for (let y = 0; y < H; y++) {
        const i = Math.floor(y / S), ty = y / S - i; G.push([]);
        for (let x = 0; x < W; x++) {
          const j = Math.floor(x / S), tx = x / S - j, col = [-1, 0, 1, 2].map(d => cub(at(i + d, j - 1), at(i + d, j), at(i + d, j + 1), at(i + d, j + 2), tx));
          G[y].push(cub(col[0], col[1], col[2], col[3], ty));
        }
      }
      const rend = L.svg({ pane: pane('tvIso', 420) }), tag = (ll, cls, html) => L.marker(ll, { interactive: false, icon: L.divIcon({ className: cls, html, iconSize: [40, cls.indexOf('tv-iso') === 0 ? 18 : 40] }) }).addTo(isoG);
      const flat = G.flat();
      for (let h = Math.ceil(Math.min(...flat) / 2) * 2; h <= Math.max(...flat); h += 2) {
        const seg = [];
        for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
          const c = [[y, x], [y, x + 1], [y + 1, x + 1], [y + 1, x]], cut = [];
          for (let e = 0; e < 4; e++) {
            const p = c[e], q = c[(e + 1) % 4], m = G[p[0]][p[1]], n = G[q[0]][q[1]];
            if ((m < h) !== (n < h)) { const t = (h - m) / (n - m); cut.push([LA + p[0] + t * (q[0] - p[0]), LO + p[1] + t * (q[1] - p[1])]); }
          }
          for (let k = 0; k + 1 < cut.length; k += 2) seg.push([cut[k], cut[k + 1]]);
        }
        if (!seg.length) continue;
        const ISO_C = '#fff';   // líneas blancas; solo las letras A (azul) y B (rojo) llevan color
        L.polyline(seg, { renderer: rend, color: ISO_C, weight: 1.4, opacity: .9, interactive: false }).addTo(isoG);
        const placed = [];
        seg.forEach(s2 => { const m = s2[0]; if (placed.length < 3 && placed.every(q => Math.hypot(q[0] - m[0], q[1] - m[1]) > 25) && Math.abs(m[0] + 35) < 22) { placed.push(m); tag(m, 'tv-iso ' + (h >= 1013 ? 'ia' : 'ib'), h); } });
      }
      /* centros: A = alta, B = baja */
      const R6 = 8;
      for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
        const c = G[y][x]; let hi = true, lw = true;
        for (let a = -R6; a <= R6 && (hi || lw); a++) for (let b = -R6; b <= R6; b++) {
          const n = G[y + a] && G[y + a][x + b]; if (n == null || (!a && !b)) continue;
          if (n >= c) hi = false; if (n <= c) lw = false;
        }
        if (hi || lw) tag([LA + y, LO + x], 'tv-ab ' + (hi ? 'ia' : 'ib'), '<b>' + (hi ? 'A' : 'B') + '</b>' + Math.round(c));
      }
      note('Isobaras en hPa (modelo Open-Meteo)');
    } catch (e) { note('No pude traer la presión.'); }
  }
  function isoToggle() {
    isoOn = !isoOn; clearInterval(isoT);
    if (!isoG) isoG = L.layerGroup();
    if (isoOn) { isoG.addTo(map); note('Cargando isobaras…'); isoLoad(); isoT = setInterval(isoLoad, 1800000); }
    else { map.removeLayer(isoG); note(''); }
  }

  function build() {
    const wrap = $('mapWrap') || document.body;
    root = document.createElement('div'); root.id = 'tv';
    root.innerHTML =
      '<div class="tv-top"><div class="tv-dept" id="tvDept"><button type="button" class="tv-dsel" id="tvSel" aria-haspopup="listbox" aria-expanded="false"><span>📍</span><span class="nm">Departamento</span><span class="hint">▾ cambiar (D)</span></button>' +
      '<div class="tv-list" id="tvList" role="listbox" aria-label="Departamentos de Mendoza"></div><div class="tv-note">Al elegir uno, el mapa se acerca a ese departamento</div></div>' +
      '<div class="tv-fc" id="tvFc" aria-live="polite"></div><button type="button" class="tv-ft" id="tvFt"></button></div><div class="tv-bar" id="tvBar" role="toolbar" aria-label="Capas y funciones"></div>';
    wrap.appendChild(root);
    safe(baseCtl);
    deptEl = $('tvDept'); selBtn = $('tvSel'); listEl = $('tvList'); fcEl = $('tvFc'); barEl = $('tvBar');
    DEPS.forEach((d, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.i = i; b.setAttribute('role', 'option'); b.textContent = d[0]; b.onclick = () => choose(i); listEl.appendChild(b); });
    BTNS.forEach(([k, ic, tx, fn]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tv-btn'; b.dataset.k = k;
      b.setAttribute('aria-label', (k === 'F10' ? 'Pantalla completa' : tx) + ' (tecla ' + k + ')');
      b.innerHTML = '<span class="e">' + ic + '</span><span class="l">' + esc(tx) + '</span><span class="k">' + k + '</span>';
      b.onclick = () => { fn(); setTimeout(syncOn, 120); }; barEl.appendChild(b);
    });
    selBtn.onclick = () => toggleList();
    $('tvFt').onclick = () => setFc(fcEl.classList.contains('off'));
    setFc(true);   // las tarjetas aparecen solas al abrir
    const pick = e => { const c = e.target.closest('.tv-d'); if (!c || !lastJ) return; selDay = selDay === +c.dataset.d ? null : +c.dataset.d; showHours(); };
    fcEl.addEventListener('click', pick);
    fcEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } });
  }

  function setFc(show) {
    fcEl.classList.toggle('off', !show); LSset('tv_fc', show ? '1' : '0');
    const t = $('tvFt'); t.textContent = show ? '✕' : '📅 Pronóstico'; t.title = show ? 'Cerrar el pronóstico (P)' : 'Mostrar el pronóstico (P)'; t.setAttribute('aria-label', t.title);
  }
  function syncOn() {
    barEl.querySelectorAll('.tv-btn').forEach((b, i) => { const f = BTNS[i][4]; b.classList.toggle('on', !!(f && safe(f, false))); });
  }

  /* Aplica el plan: oculta lo que no corresponde y apaga lo Pro que haya quedado encendido */
  function applyTier() {
    const pro = isPro();
    BTNS.forEach((b, i) => { barEl.children[i].hidden = !okBtn(b[0]); });
    barEl.style.gridTemplateColumns = 'repeat(' + BTNS.filter(b => okBtn(b[0])).length + ',4.9rem)';
    listEl.querySelectorAll('button').forEach(b => { b.hidden = !okDep(+b.dataset.i); });
    fcEl.classList.toggle('basic', !pro);
    if (!pro) {
      const S = safe(() => window.__mxState().S, {});
      ['rain', 'rayos', 'temp', 'smn', 'uv'].forEach(k => { if (S[k]) safe(() => window.mxSet(k, false)); });
      safe(() => { if (radarOn) $('radar').click(); });
      if (chipOn('stn')()) chip('stn');
      if (isoOn) isoToggle();
      if (avOn) avisos();
      if (radOn) allRadars();
      if (geoOn) { geoSet(false); cloudApply(); }
    }
    if (shadeL) layersApply();
    selDay = null;
    if (!okDep(idx)) choose(DEPS.length - 1, true); else if (lastJ) loadForecast();
    syncOn();
  }

  /* ---------- selector de departamentos ---------- */
  const listOpen = () => deptEl.classList.contains('open');
  function toggleList(force) {
    const open = force == null ? !listOpen() : force;
    deptEl.classList.toggle('open', open); selBtn.setAttribute('aria-expanded', String(open));
    if (open) { const cur = listEl.querySelector('[data-i="' + idx + '"]'); if (cur) cur.focus(); }
    else if (document.activeElement && listEl.contains(document.activeElement)) selBtn.focus();
  }
  function markSel() {
    listEl.querySelectorAll('button').forEach(b => { const on = +b.dataset.i === idx; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); });
    selBtn.querySelector('.nm').textContent = DEPS[idx][0];
  }
  function choose(i, keepList) {
    const n = DEPS.length, step = i < idx ? -1 : 1;
    let next = (i + n) % n;
    while (!okDep(next)) next = (next + step + n) % n;     // en Básica se saltean los departamentos Pro
    i = idx = next; LSset('tv_dept', String(idx)); markSel();
    const d = DEPS[idx];
    safe(() => { located = true; });                       // que el GPS no vuelva a mover el mapa
    safe(() => i === DEPS.length - 1 ? map.fitBounds([[-55.1, -73.6], [-21.8, -53.6]]) : map.setView([d[1], d[2]], d[3], { animate: true }));
    selDay = null;
    if (!keepList) toggleList(false);
    loadForecast();
  }

  /* ---------- pronóstico: hoy + 3 días ---------- */
  /* Condición según lo que realmente se espera: lluvia medida (mm), nubosidad y si es de día o de noche.
     El código "llovizna" del modelo aparece por cualquier gota en el día, por eso no se usa solo. */
  const CC_FROM_CODE = c => c === 0 ? 5 : c === 1 ? 25 : c === 2 ? 55 : c === 3 ? 90 : 60;
  const CLOUD = (cc, day) => cc < 15 ? (day ? ['☀️', 'Despejado'] : ['🌙', 'Despejado']) : cc < 40 ? (day ? ['🌤️', 'Poco nublado'] : ['🌙', 'Poco nublado']) :
    cc < 70 ? (day ? ['⛅', 'Parcialmente nublado'] : ['☁️', 'Parcialmente nublado']) : ['☁️', 'Nublado'];
  function cond(code, pr, prob, cc, day) {
    pr = pr || 0; if (cc == null) cc = CC_FROM_CODE(code);
    if (code === 45 || code === 48) return ['🌫️', 'Niebla'];
    if (code >= 95 && (pr >= 0.3 || (prob || 0) >= 50)) return ['⛈️', 'Tormenta'];
    if (((code >= 71 && code <= 77) || code === 85 || code === 86) && pr >= 0.2) return ['🌨️', 'Nieve'];
    if (pr >= 2.5) return ['🌧️', 'Lluvia'];
    if (pr >= 0.5) return [day ? '🌦️' : '🌧️', 'Lluvia débil'];
    if (pr >= 0.2) return [day ? '🌦️' : '🌧️', 'Gotas aisladas'];
    return CLOUD(cc, day);
  }
  function dayCond(j, key) {
    const h = j.hourly; let sum = 0, rainH = 0, thunder = false, ccS = 0, ccN = 0;
    h.time.forEach((t, i) => {
      if (t.slice(0, 10) !== key) return; const pr = h.precipitation[i] || 0, hr = +t.slice(11, 13);
      sum += pr; if (pr >= 0.5) rainH++;
      if (h.weather_code[i] >= 95 && (pr >= 0.3 || (h.precipitation_probability[i] || 0) >= 50)) thunder = true;
      if (hr >= 8 && hr <= 20 && h.cloud_cover[i] != null) { ccS += h.cloud_cover[i]; ccN++; }
    });
    if (thunder) return ['⛈️', 'Tormentas'];
    if (sum >= 10) return ['🌧️', 'Lluvia'];
    if (sum >= 3) return ['🌦️', 'Lluvias'];
    if (sum >= 0.8 && rainH >= 1) return ['🌦️', 'Chaparrones aislados'];
    return CLOUD(ccN ? ccS / ccN : 50, true);
  }
  const DIR8 = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const dirTxt = deg => deg == null ? '' : DIR8[Math.round((((deg % 360) + 360) % 360) / 45) % 8] + ' ';
  const DOW = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
  const R = v => v == null ? '–' : Math.round(v);
  const cache = {};
  async function jget(url, ms) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 9000);
    try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
  }
  function card(j, i, nowC) {
    const dd = j.daily, t = dd.time[i], dt = new Date(t + 'T12:00:00'), hoy = i === 0;
    let w;
    if (hoy && nowC) {
      const hh = j.hourly, k = hh.time.indexOf(String(nowC.time).slice(0, 13) + ':00');
      w = cond(nowC.weather_code, nowC.precipitation, k >= 0 ? hh.precipitation_probability[k] : null, nowC.cloud_cover, nowC.is_day === 1);
    } else w = dayCond(j, t);
    const lbl = hoy ? 'Hoy · ' + DOW[dt.getDay()].toLowerCase() + ' ' + dt.getDate() : DOW[dt.getDay()] + ' ' + dt.getDate();
    const wind = R(dd.wind_speed_10m_max[i]), gust = R(dd.wind_gusts_10m_max[i]), pp = dd.precipitation_probability_max[i], mm = dd.precipitation_sum[i];
    const hum = hoy && nowC && nowC.relative_humidity_2m != null ? nowC.relative_humidity_2m : (dd.relative_humidity_2m_mean || [])[i], pres = hoy && nowC && nowC.pressure_msl != null ? nowC.pressure_msl : (dd.pressure_msl_mean || [])[i];
    const strong = (dd.wind_gusts_10m_max[i] || 0) >= 55 ? ' · viento fuerte' : '';
    const nowWind = hoy && nowC && nowC.wind_speed_10m != null ? '<span id="tvWd">' + dirTxt(nowC.wind_direction_10m) + R(nowC.wind_speed_10m) + ' km/h (ráf. ' + R(nowC.wind_gusts_10m) + ')</span>' : wind + (hoy ? ' (ráf. ' + gust + ')' : '') + ' km/h';
    return '<div class="tv-d' + (hoy ? ' hoy' : '') + '" role="button" tabindex="0" data-d="' + i + '"><div class="q">' + esc(lbl) + (hoy && nowC ? ' · ahora <span id="tvNowT">' + R(nowC.temperature_2m) + '°</span>' : '') + '</div>' +
      '<div class="r"><span class="ic"' + (hoy ? ' id="tvIc"' : '') + '>' + w[0] + '</span><span class="tm"><small>' + R(dd.temperature_2m_min[i]) + '° /</small> ' + R(dd.temperature_2m_max[i]) + '°</span></div>' +
      '<div class="ds"><b' + (hoy ? ' id="tvCond"' : '') + '>' + esc(w[1]) + '</b>' + esc(strong) + '</div>' + (hoy ? '<div class="src" id="tvSrc">según el modelo</div>' : '') +
      '<div class="ds hp">💦 ' + (hum == null ? '–' : R(hum) + '%') + ' · 🧭 ' + (pres == null ? '–' : R(pres) + ' hPa') + '</div>' +
      '<div class="ds">💧' + (pp == null ? '–' : pp + '%') + (mm >= 1 ? ' ' + R(mm) + 'mm' : '') + ' 💨' + nowWind + '</div>' +
      (hoy ? '<div id="tvRay" class="ds"></div><div id="tvAl"></div>' : '') + '<div class="vh">🕒 Ver por horas</div></div>';
  }
  /* clima por hora del día elegido: cada 2 horas (hoy, desde la hora actual) */
  let selDay = null, lastJ = null;
  function showHours() {
    const old = fcEl.querySelector('.tv-hr'); if (old) old.remove();
    fcEl.querySelectorAll('.tv-d').forEach(c => { const on = +c.dataset.d === selDay; c.classList.toggle('sel', on); c.setAttribute('aria-expanded', String(on)); });
    if (selDay != null) fcEl.insertAdjacentHTML('beforeend', hourly(lastJ, selDay));
  }
  function hourly(j, d) {
    const h = j.hourly, date = j.daily.time[d], cur = d === 0 && j.current ? String(j.current.time).slice(0, 13) : '';
    let out = '';
    for (let i = 0; i < h.time.length; i++) {
      if (h.time[i].slice(0, 10) !== date || h.time[i].slice(0, 13) < cur || +h.time[i].slice(11, 13) % 2) continue;
      const day = h.is_day[i] === 1, w = cond(h.weather_code[i], h.precipitation[i], h.precipitation_probability[i], h.cloud_cover[i], day), p = h.precipitation_probability[i];
      out += '<div class="tv-h ' + (day ? 'dia' : 'noche') + '" title="' + esc(w[1]) + '"><div class="hr">' + h.time[i].slice(11, 13) + ' h</div><div class="ic">' + w[0] + '</div><div class="tt">' + R(h.temperature_2m[i]) + '°</div><div class="pp">' + (p >= 20 ? '💧' + p + '%' : '&nbsp;') + '</div></div>';
    }
    return '<div class="tv-hr" aria-label="Clima por hora">' + out + '</div>';
  }
  async function loadForecast() {
    const my = ++token, d = DEPS[idx]; clearTimeout(fcTimer);
    const c = cache[idx];
    if (c && Date.now() - c.at < 10 * 60e3) { paint(c.j, my); return; }
    fcEl.innerHTML = '<div class="tv-msg">Cargando el pronóstico de ' + esc(d[0]) + '…</div>';
    try {
      const j = await jget('https://api.open-meteo.com/v1/forecast?latitude=' + d[1] + '&longitude=' + d[2] +
        '&current=temperature_2m,weather_code,precipitation,cloud_cover,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m,relative_humidity_2m,pressure_msl&hourly=temperature_2m,weather_code,precipitation,precipitation_probability,cloud_cover,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,relative_humidity_2m_mean,pressure_msl_mean' +
        '&timezone=America%2FArgentina%2FMendoza&forecast_days=4&wind_speed_unit=kmh', 10000);
      if (!j || !j.daily || !j.daily.time) throw new Error('sin datos');
      cache[idx] = { at: Date.now(), j }; if (my === token) paint(j, my);
    } catch (e) {
      if (my !== token) return;
      fcEl.innerHTML = '<div class="tv-msg">No pude traer el pronóstico de ' + esc(d[0]) + ' ahora. Reintento en un minuto.</div>';
      fcTimer = setTimeout(loadForecast, 60e3);
    }
  }
  function paint(j, my) {
    fcEl.innerHTML = (isPro() ? [0, 1, 2, 3] : [0]).map(i => j.daily.time[i] != null ? card(j, i, j.current) : '').join('') + (idx === DEPS.length - 1 ? '<div class="tv-ref">Pronóstico de Mendoza, Capital</div>' : '');
    lastJ = j; showHours();
    fcTimer = setTimeout(loadForecast, 15 * 60e3);
    extras(my); refreshNow(my, j);
  }
  /* "Ahora" con lo que realmente se mide: rayos detectados > aeropuerto más cercano (METAR) > modelo */
  async function refreshNow(my, j) {
    const d = DEPS[idx], c = j.current || {}, day = c.is_day === 1;
    let cnd = null, src = 'según el modelo', temp = c.temperature_2m, wind = c.wind_speed_10m, gust = c.wind_gusts_10m, wdir = c.wind_direction_10m;
    try {
      const O = window.__obs, list = await window.fetchMetars(false), per = {};
      (list || []).forEach(o => { if (!per[o.id] || o.time > per[o.id].time) per[o.id] = o; });
      let best = null;
      Object.keys(per).forEach(k => {
        const o = per[k], st = O.STATIONS.find(s => s.id === o.id); if (!st) return;
        const km = O.distKm(d[1], d[2], st.lat, st.lon), age = (Date.now() - o.time) / 60e3;
        if (km <= 60 && age <= 100 && (!best || km < best.km)) best = { o, st, km, age };
      });
      if (best) {
        const o = best.o, w = o.wx || [], real = w.filter(k => !/VC/.test(k));
        const ts = real.some(k => /TS/.test(k)), vcts = w.some(k => /VCTS/.test(k)), ra = real.some(k => /RA|DZ|SH/.test(k)), gr = real.some(k => /GR/.test(k));
        const cc = o.cavok ? 5 : o.cover ? [5, 15, 40, 70, 95][o.cover] : 5;
        cnd = gr ? ['🧊', 'Granizo'] : ts ? ['⛈️', 'Tormenta eléctrica'] : vcts ? ['🌩️', 'Tormenta eléctrica cerca'] : ra ? [day ? '🌦️' : '🌧️', 'Lluvia'] : CLOUD(cc, day);
        src = 'medido en el ' + best.st.name.replace('Aeropuerto', 'aeropuerto') + ' · hace ' + Math.round(best.age) + ' min';
        if (best.km <= 40) {
          if (o.temp != null) temp = o.temp;
          if (o.wspd != null) { wind = o.wspd * 1.852; gust = o.gust != null ? o.gust * 1.852 : wind; wdir = o.wdir; }
        }
      }
    } catch (e) { }
    try {
      const feed = await window.fetchRayos(60000);
      if (feed) {
        const s = window.lightningSummary(feed, d[1], d[2], Date.now(), 25), s50 = window.lightningSummary(feed, d[1], d[2], Date.now(), 50);
        if (s.n10 >= 1) { cnd = ['⛈️', 'Tormenta eléctrica']; src = 'rayos detectados a menos de 25 km (' + s.n10 + ' en 10 min)'; }
        else if (s50.n10 >= 5 && !(cnd && /Tormenta/.test(cnd[1]))) { cnd = ['🌩️', 'Tormentas eléctricas cerca']; src = 'rayos detectados a ' + (s50.nearKm != null ? s50.nearKm : '<50') + ' km'; }
      }
    } catch (e) { }
    if (my !== token) return;
    if (cnd) { if ($('tvIc')) $('tvIc').textContent = cnd[0]; if ($('tvCond')) $('tvCond').textContent = cnd[1]; }
    if ($('tvSrc')) $('tvSrc').textContent = src;
    if ($('tvNowT') && temp != null) $('tvNowT').textContent = R(temp) + '°';
    if ($('tvWd') && wind != null) $('tvWd').textContent = dirTxt(wdir) + R(wind) + ' km/h (ráf. ' + R(gust != null ? gust : wind) + ')';
  }
  /* rayos cercanos y avisos oficiales del SMN para el departamento elegido */
  async function extras(my) {
    const d = DEPS[idx], ray = $('tvRay'), al = $('tvAl');
    if (ray) {
      try {
        const feed = await window.fetchRayos(60000);
        if (my !== token || !$('tvRay')) return;
        if (!feed) $('tvRay').textContent = '⚡ Rayos: sin datos';
        else {
          const age = feed.t ? Math.round((Date.now() - feed.t) / 60e3) : null, s = window.lightningSummary(feed, d[1], d[2], Date.now(), 50);
          $('tvRay').textContent = '⚡ ' + (age != null && age > 15 ? 'Rayos (datos de hace ' + age + ' min): ' : '') + (s.n10 ? s.n10 + ' en 10 min a menos de 50 km' + (s.nearKm != null ? ' · más cercano a ' + s.nearKm + ' km' : '') : 'sin rayos cerca (50 km)');
        }
      } catch (e) { if ($('tvRay')) $('tvRay').textContent = ''; }
    }
    if (al) {
      try {
        const pts = [[0, 0], [.12, 0], [-.12, 0], [0, .12], [0, -.12]], seen = {};
        const rs = await Promise.all(pts.map(p => window.fetchOfficialAlertsForPoint({ name: d[0], lat: d[1] + p[0], lon: d[2] + p[1] }).catch(() => [])));
        const a = []; rs.forEach(r => (r || []).forEach(x => { if (!seen[x.key]) { seen[x.key] = 1; a.push(x); } }));
        if (my !== token || !$('tvAl')) return;
        const down = /no disponible/i.test(String(window.officialAlertsStatus || ''));
        $('tvAl').innerHTML = down ? '<div class="ds">⚠️ No pude consultar los avisos del SMN ahora</div>' : a && a.length ? a.slice(0, 2).map(x => '<div class="al' + (x.level >= 3 ? ' l3' : '') + '">⚠️ ' + esc(x.title) + '</div>').join('') : '<div class="ok">ℹ️ Alertas: consultá smn.gob.ar/alertas</div>';
      } catch (e) { }
    }
    clearTimeout(rayTimer); rayTimer = setTimeout(() => { if (my === token) extras(my); }, 3 * 60e3);
  }

  /* ---------- teclado, flechas y control remoto ---------- */
  const typing = t => t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (t && t.isContentEditable);
  const modalOpen = () => !!document.querySelector('.mx-sheet.show, .modal-bg.active');
  function closeTop() {
    if (rkOn) { rankToggle(); return true; }
    if (listOpen()) { toggleList(false); return true; }
    const sh = document.querySelector('.mx-sheet.show');
    if (sh && window.__mx && window.__mx.sheet) { window.__mx.sheet.close(); return true; }
    const m = document.querySelector('.modal-bg.active .close-btn');
    if (m) { m.click(); return true; }
    return false;
  }
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  function move(dir) {
    const els = [...document.querySelectorAll(listOpen() ? '#tvList button' : '#tvSel, #tvFt, #tvFc .tv-d, #tvBar .tv-btn, #tvCapasBtn, #tvCapas button, #tvAnim button')].filter(vis);
    if (!els.length) return;
    let a = document.activeElement;
    if (!els.includes(a)) { (listOpen() ? (listEl.querySelector('.sel') || els[0]) : els.find(e => e.dataset.k === 'F1') || els[0]).focus(); return; }
    const r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let best = null, bs = 1e9;
    els.forEach(e => {
      if (e === a) return; const q = e.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy; let p, s;
      if (dir === 'ArrowLeft') { if (dx > -4) return; p = -dx; s = Math.abs(dy); } else if (dir === 'ArrowRight') { if (dx < 4) return; p = dx; s = Math.abs(dy); }
      else if (dir === 'ArrowUp') { if (dy > -4) return; p = -dy; s = Math.abs(dx); } else { if (dy < 4) return; p = dy; s = Math.abs(dx); }
      const sc = p + s * 2; if (sc < bs) { bs = sc; best = e; }
    });
    if (best) best.focus(); else if (!listOpen() && (dir === 'ArrowLeft' || dir === 'ArrowRight') && a.id === 'tvSel') choose(idx + (dir === 'ArrowRight' ? 1 : -1), true);
  }
  function run(k) { const i = BTNS.findIndex(b => b[0] === k); if (i < 0 || !okBtn(k)) return; const b = barEl.children[i]; b.classList.add('on'); BTNS[i][3](); setTimeout(syncOn, 150); }
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || typing(e.target)) return;
    const k = e.key;
    if (/^F([1-9]|10)$/.test(k)) { e.preventDefault(); e.stopPropagation(); run(k); return; }
    if (!modalOpen() || k === 'Escape') {
      if (/^[1-9]$/.test(k) && !listOpen()) { e.preventDefault(); run('F' + k); return; }
      if (k === '0' && !listOpen()) { e.preventDefault(); run('F10'); return; }
    }
    if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') { if (closeTop()) { e.preventDefault(); e.stopPropagation(); } return; }
    if (k === 'p' || k === 'P') { if (!modalOpen()) { e.preventDefault(); setFc(fcEl.classList.contains('off')); } return; }
    if (k === 'v' || k === 'V') { if (!modalOpen()) { const b = $('visible'); if (b) { e.preventDefault(); b.click(); setTimeout(syncOn, 120); } } return; }
    if (k === 'i' || k === 'I') { if (!modalOpen()) { const b = $('clouds'); if (b) { e.preventDefault(); b.click(); setTimeout(syncOn, 120); } } return; }
    if (/^c$/i.test(k)) { if (!modalOpen()) { e.preventDefault(); const c = $('tvCapasBtn'); if (c) c.click(); } return; }
    if (/^r$/i.test(k)) { if (!modalOpen()) { e.preventDefault(); run('R'); } return; }
    if (/^u$/i.test(k)) { if (!modalOpen()) { e.preventDefault(); run('U'); } return; }
    if (/^f$/i.test(k)) { if (!modalOpen()) { e.preventDefault(); run(k.toUpperCase()); } return; }
    if (k === '[' || k === ']') { if (!modalOpen()) { e.preventDefault(); cloudStep(k === '[' ? -10 : 10); } return; }
    if (k === 'g' || k === 'G') { if (!modalOpen() && isPro()) { e.preventDefault(); geoSet(!geoOn); cloudApply(); setTimeout(syncOn, 120); } return; }
    if (k === 'd' || k === 'D') { if (!modalOpen()) { e.preventDefault(); toggleList(); } return; }
    if (k === '+' || k === '=') { safe(() => map.zoomIn()); return; }
    if (k === '-' || k === '_') { safe(() => map.zoomOut()); return; }
    if (/^Arrow(Left|Right|Up|Down)$/.test(k) && !modalOpen()) { e.preventDefault(); e.stopPropagation(); move(k); }
  }, true);

  function brand() {
    safe(() => { const bn = document.querySelector('#appHead .bn'); if (bn) bn.innerHTML = 'TIEMPO <b>web</b>'; });
    safe(() => { const i = document.querySelector('#appHead .hIcon'); if (i) i.src = 'tiempo-icon.png'; });
    safe(() => { document.title = 'TIEMPO web'; document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"]').forEach(l => { l.href = 'tiempo-icon.png'; l.removeAttribute('sizes'); l.type = 'image/png'; }); });
  }
  /* Los círculos de "tormenta" del modelo (amarillo, rojo y violeta) son estimaciones en puntos de referencia, no nubes reales:
     en la TV no se dibujan. Lo que se ve en el mapa es lo observado: radar SMN, rayos, satélite y estaciones. */
  const MODEL_COLORS = ['#f9a825', '#c62828', '#7b1fa2'];
  function tipCells() {
    safe(() => {
      if (typeof overlay === 'undefined' || !overlay.eachLayer) return;
      const drop = [];
      overlay.eachLayer(l => { if (l.options && l.getRadius && MODEL_COLORS.includes(String(l.options.color || '').toLowerCase())) drop.push(l); });
      drop.forEach(l => overlay.removeLayer(l));
    });
  }
  function init() {
    if ($('tv')) return;
    setInterval(tipCells, 700);
    brand();
    build();
    safe(borde);
    safe(() => map.keyboard.disable());                      // las flechas mueven el foco, no el mapa
    idx = DEPS.length - 1;   // al abrir: todo el país
    /* el satélite tiene borde (limbo) al este y al sur: se limita el mapa para no mostrarlo */
    const SAT = L.latLngBounds([[-72, -122], [8, -22]]);
    const limites = () => safe(() => { map.setMaxBounds(SAT); map.options.maxBoundsViscosity = 1; map.setMinZoom(Math.max(3, map.getBoundsZoom(SAT, true))); });
    limites(); window.addEventListener('resize', () => setTimeout(limites, 200));
    markSel(); choose(idx, true);
    window.addEventListener('cm-tier', applyTier); applyTier();
    // el mapa se mide de nuevo cuando cambia el tamaño del lugar donde está (sin esto queda una franja sin mapa abajo)
    const fix = () => { safe(() => map.invalidateSize({ animate: false })); limites(); };
    [150, 700, 1600, 3500].forEach(t => setTimeout(fix, t)); window.addEventListener('resize', fix);
    safe(() => { const w = $('mapWrap'); if (w && window.ResizeObserver) new ResizeObserver(fix).observe(w); });
    setInterval(syncOn, 800);
    setTimeout(() => { if (chipOn('stn')()) chip('stn'); relief(); cloudApply(); }, 1800);
    if (window.hideSplash) window.hideSplash(); else { const sp = $('splash'); if (sp) sp.remove(); }
  }
  if (document.readyState === 'complete') setTimeout(init, 300); else window.addEventListener('load', () => setTimeout(init, 300));
})();
