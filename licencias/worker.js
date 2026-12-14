/* RadAR · Worker propio (licencias por API key, datos y radar). Independiente de cualquier otra página.
   KV: binding LIC (namespace nuevo). Secrets: ADMIN_KEY, SECRET (texto largo al azar). Variable: ALLOWED_ORIGIN. */
const TRIAL_DAYS = 5, DAY = 864e5, KEEP = 400 * 86400, SESSION = 6 * 3600e3;
const PLANS = { basic: { perDay: 500, maxDevices: 1, routes: ['actual', 'dias', 'buscar'] },
  pro: { perDay: 5000, maxDevices: 3, routes: ['actual', 'dias', 'buscar', 'horas', 'radar', 'estaciones'] } };
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const same = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const isKey = k => /^radar_[a-f0-9]{40}$/.test(k || '');
const keyId = async k => (await sha('api|' + k)).slice(0, 32);
const bearer = req => (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
async function hmac(env, s) {
  const k = await crypto.subtle.importKey('raw', enc.encode(env.SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
}
const session = async (env, exp) => { const e = Math.floor(Math.min(exp, Date.now() + SESSION)); return { token: e + '.' + await hmac(env, String(e)), tokenExp: e }; };
async function validSession(env, t) { const [e, s] = String(t).split('.'); return Number(e) > Date.now() && same(s || '', await hmac(env, e)); }

async function status(req, env) {
  let b = {}; try { b = JSON.parse(await req.text()); } catch (e) { }
  if (!/^RADAR-[A-Z0-9]{12}$/.test(b.device || '') || !b.fp || !b.fpl) return { error: 'datos inválidos', code: 400 };
  const now = Date.now();
  let keyError = '';
  if (b.key) {
    const id = isKey(b.key) ? await keyId(b.key) : '', r = id && await env.LIC.get('key:' + id, 'json');
    if (!r) keyError = 'Clave inválida o dada de baja.';
    else if (r.exp <= now) keyError = 'Tu clave está vencida.';
    else if (!r.devices.includes(b.device) && r.devices.length >= r.maxDevices) keyError = 'La clave ya se usa en ' + r.maxDevices + ' equipo(s).';
    else {
      if (!r.devices.includes(b.device)) { r.devices.push(b.device); await env.LIC.put('key:' + id, JSON.stringify(r)); }
      return { state: 'licensed', tier: r.tier, expiry: r.exp, now, ...await session(env, r.exp) };
    }
  }
  // Prueba de 5 días: mismo equipo por ID, huella o IP + huella básica
  const h = async s => (await sha(env.SECRET + '|' + s)).slice(0, 32);
  const ip = req.headers.get('CF-Connecting-IP') || '', ipN = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
  const keys = ['dev:' + b.device, 'fp:' + await h(b.fp), 'ip:' + await h(ipN + '|' + b.fpl)];
  let t = null;
  for (const k of keys) { t = await env.LIC.get(k, 'json'); if (t) break; }
  if (!t) { t = { start: now }; for (const k of keys) await env.LIC.put(k, JSON.stringify(t), { expirationTtl: KEEP }); }
  const end = t.start + TRIAL_DAYS * DAY;
  if (now < end) return { state: 'trial', tier: 'pro', expiry: end, now, keyError, ...await session(env, end) };
  return { state: 'expired', tier: 'basic', expiry: end, now, keyError };
}

async function admin(req, env, path) {
  if (!env.ADMIN_KEY || !same(bearer(req), env.ADMIN_KEY)) return { error: 'no autorizado', code: 401 };
  let b = {}; try { b = JSON.parse(await req.text()); } catch (e) { }
  if (path === '/admin/new') {
    const tier = b.tier === 'pro' ? 'pro' : 'basic', key = 'radar_' + hex(crypto.getRandomValues(new Uint8Array(20)));
    const rec = { name: String(b.name || 'cliente').slice(0, 60), tier, exp: Date.now() + (Number(b.days) || 30) * DAY, maxDevices: Number(b.maxDevices) || PLANS[tier].maxDevices, devices: [] };
    await env.LIC.put('key:' + await keyId(key), JSON.stringify(rec)); return { ok: true, key, ...rec };
  }
  if (path === '/admin/list') {
    const l = await env.LIC.list({ prefix: 'key:', limit: 200 }), out = [];
    for (const k of l.keys) { const v = await env.LIC.get(k.name, 'json'); if (v) out.push({ id: k.name.slice(4), ...v }); }
    return { keys: out };
  }
  const name = 'key:' + String(b.id || '');
  if (path === '/admin/revoke') { await env.LIC.delete(name); return { ok: true }; }
  if (path === '/admin/reset-devices') { const r = await env.LIC.get(name, 'json'); if (!r) return { error: 'no existe', code: 404 }; r.devices = []; await env.LIC.put(name, JSON.stringify(r)); return { ok: true }; }
  return { error: 'ruta desconocida', code: 404 };
}

/* ---------- Proxy de fuentes oficiales (SMN, INPRES, METAR, Contingencias) ----------
   La página no puede leerlas directo (CORS). El Worker las pide desde el servidor de Cloudflare más cercano y devuelve el texto con CORS.
   Solo GET, solo estos sitios, y solo desde ALLOWED_ORIGIN. Los ZIP del SMN se descomprimen acá. */
const PROXY_HOSTS = /^(?:[\w-]+\.)*(?:smn\.gob\.ar|inpres\.gob\.ar|aviationweather\.gov|mendoza\.gov\.ar|tgftp\.ncep\.noaa\.gov|fepedi\.evolus\.com\.ar)$/i;
async function zipFirst(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip');
  let p = dv.getUint32(e + 16, true);
  for (let n = dv.getUint16(e + 10, true); n > 0; n--) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zip');
    const method = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    const st = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = buf.subarray(st, st + cs);
    if (method === 0) return raw;
    const out = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
    return new Uint8Array(await out.arrayBuffer());
  }
  throw new Error('zip vacío');
}
function toText(buf, charset) {
  if (charset) { try { return new TextDecoder(charset).decode(buf); } catch (e) { } }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); }
}
async function proxyFetch(req, cors) {
  let target; try { target = new URL(new URL(req.url).searchParams.get('url')); } catch (e) { return new Response('url inválida', { status: 400, headers: cors }); }
  if (!/^https?:$/.test(target.protocol) || !PROXY_HOSTS.test(target.hostname)) return new Response('host no permitido', { status: 403, headers: cors });
  try {
    const up = await fetch(target.href, { headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36', 'Accept': '*/*' }, cf: { cacheTtl: 60, cacheEverything: true }, redirect: 'follow' });
    const h = { ...cors, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=60' };
    if (!up.ok) return new Response('upstream ' + up.status, { status: up.status === 429 || up.status === 503 ? up.status : 502, headers: h });
    let buf = new Uint8Array(await up.arrayBuffer());
    const ct = up.headers.get('content-type') || '';
    if (/zip/i.test(ct) || /zipopendata/i.test(target.href) || (buf[0] === 0x50 && buf[1] === 0x4b)) buf = await zipFirst(buf);
    return new Response(toText(buf, (ct.match(/charset=([^;\s]+)/i) || [])[1]), { status: 200, headers: h });
  } catch (e) { return new Response('error ' + String(e && e.message || e).slice(0, 60), { status: 502, headers: cors }); }
}

/* ---------- Radares del SMN (lista de imágenes e imágenes) ----------
   La lista de imágenes del SMN (ws1.smn.gob.ar/v1/images/radar/<ID>) pide un token. El SMN confirmó que el uso es público y que no tiene otro token:
   el Worker obtiene el mismo token que su página de radar entrega a cualquier visitante y lo renueva solo cuando vence.
   Si el SMN te da uno propio, guardalo como Secret SMN_TOKEN del Worker y se usa ese. El token nunca va en el código de la página.
   Las respuestas se guardan 2 min (lista) y 5 min (imágenes) en la red de Cloudflare: muchos usuarios no multiplican los pedidos al SMN. */
const RADAR_ID = /^(?:COMP_(?:ARG|CEN|NOR)|RMA\d{1,2}_240|ANG_240|PAR_240|PER_240)$/;
const RADAR_FILE = /^[A-Za-z0-9_]{6,80}\.png$/;
let tokCache = { v: '', until: 0 }, tokWhy = '';
const SMN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
function jwtExp(t) { try { const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return p.exp ? p.exp * 1000 : 0; } catch (e) { return 0; } }
async function smnToken(env, force) {
  if (env.SMN_TOKEN) return env.SMN_TOKEN;
  const now = Date.now();
  if (!force && tokCache.v && now < tokCache.until) return tokCache.v;
  tokWhy = '';
  const r = await fetch('https://www.smn.gob.ar/radar', { headers: { 'User-Agent': SMN_UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'es-AR,es;q=0.9' } });
  if (!r.ok) { tokWhy = 'la página del SMN respondió ' + r.status; return ''; }
  const html = await r.text();
  const m = /setItem\(\s*['"]token['"]\s*,\s*['"]([A-Za-z0-9_\-.]+)['"]/.exec(html) || /(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/.exec(html);
  if (!m) { tokWhy = 'no encontré el token en la página del SMN (' + html.length + ' bytes)'; return ''; }
  const exp = jwtExp(m[1]);
  tokCache = { v: m[1], until: Math.min(exp ? exp - 120e3 : now + 20 * 60e3, now + 6 * 3600e3) };
  return m[1];
}
async function radarRoute(req, env, cors, path) {
  const json = (o, code, ttl) => new Response(JSON.stringify(o), { status: code, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': ttl ? 'public, max-age=' + ttl : 'no-store' } });
  const q = new URL(req.url).searchParams;
  if (path === '/radar/list') {
    const id = q.get('id') || '';
    if (!RADAR_ID.test(id)) return json({ error: 'radar desconocido' }, 400);
    try {
      let tok = await smnToken(env, false);
      if (!tok) return json({ error: 'no pude obtener el acceso del SMN' + (tokWhy ? ' (' + tokWhy + ')' : '') }, 503);
      const ask = t => fetch('https://ws1.smn.gob.ar/v1/images/radar/' + id, { headers: { 'User-Agent': SMN_UA, 'Accept': 'application/json', 'Authorization': 'JWT ' + t }, cf: { cacheTtl: 120, cacheEverything: true } });
      let up = await ask(tok);
      if ((up.status === 401 || up.status === 403) && !env.SMN_TOKEN) { tok = await smnToken(env, true); if (tok) up = await ask(tok); }
      if (!up.ok) return json({ error: 'el SMN respondió ' + up.status }, up.status === 401 || up.status === 403 ? 502 : (up.status === 429 || up.status === 503 ? up.status : 502));
      const j = await up.json();
      return json({ id: j.id || id, product: j.product || '', radar: j.radar || '', list: Array.isArray(j.list) ? j.list.filter(f => RADAR_FILE.test(f)).slice(0, 40) : [] }, 200, 120);
    } catch (e) { return json({ error: 'no pude consultar al SMN' }, 502); }
  }
  if (path === '/radar/img') {
    const f = q.get('f') || '';
    if (!RADAR_FILE.test(f)) return json({ error: 'archivo inválido' }, 400);
    try {
      const up = await fetch('https://estaticos.smn.gob.ar/vmsr/radar/' + f, { headers: { 'User-Agent': SMN_UA, 'Accept': 'image/webp,image/png,image/*;q=0.8' }, cf: { cacheTtl: 300, cacheEverything: true } });
      if (!up.ok) return json({ error: 'el SMN respondió ' + up.status }, up.status === 404 ? 404 : 502);
      return new Response(up.body, { status: 200, headers: { ...cors, 'Content-Type': up.headers.get('content-type') || 'image/png', 'Cache-Control': 'public, max-age=300' } });
    } catch (e) { return json({ error: 'no pude consultar al SMN' }, 502); }
  }
  return json({ error: 'ruta desconocida' }, 404);
}

/* ---------- Disparador confiable (Cron Trigger de Cloudflare) ----------
   El "cron" de GitHub Actions se atrasa horas en repositorios chicos (por eso los rayos llegaban con 197 min de demora).
   Este disparador llama a GitHub cada 5 min para ejecutar los workflows en hora.
   Config: Secret GH_TOKEN (token de GitHub con permiso Actions: Read and write sobre esos repos) y variable DISPATCH, por ejemplo:
   [{"repo":"codemarketmdz-maker/tiempomdz-rayos","workflow":"rayos.yml","ref":"main"},{"repo":"codemarketmdz-maker/Clima","workflow":"datos.yml","ref":"main"}]
   Cada workflow debe tener "on: workflow_dispatch". */
async function dispatchAll(env) {
  let list = []; try { list = JSON.parse(env.DISPATCH || '[]'); } catch (e) { return; }
  if (!env.GH_TOKEN) return;
  await Promise.all(list.slice(0, 5).map(async j => {
    if (!/^[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*$/.test(j.repo || '') || !/^[A-Za-z0-9][\w.-]*\.ya?ml$/.test(j.workflow || '')) return;
    try {
      await fetch('https://api.github.com/repos/' + j.repo + '/actions/workflows/' + j.workflow + '/dispatches', {
        method: 'POST', headers: { 'Authorization': 'Bearer ' + env.GH_TOKEN, 'Accept': 'application/vnd.github+json', 'User-Agent': 'radar-worker', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: j.ref || 'main' })
      });
    } catch (e) { }
  }));
}

/* ---------- Clima normalizado (estilo AccuWeather: actual / horas / días / buscar). Fuente: Open-Meteo. ---------- */
const WMO = { 0: 'Despejado', 1: 'Mayormente despejado', 2: 'Parcialmente nublado', 3: 'Nublado', 45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna débil', 53: 'Llovizna', 55: 'Llovizna fuerte', 56: 'Llovizna helada', 57: 'Llovizna helada fuerte', 61: 'Lluvia débil', 63: 'Lluvia', 65: 'Lluvia fuerte', 66: 'Lluvia helada', 67: 'Lluvia helada fuerte', 71: 'Nevada débil', 73: 'Nevada', 75: 'Nevada fuerte', 77: 'Granizo fino', 80: 'Chubascos débiles', 81: 'Chubascos', 82: 'Chubascos fuertes', 85: 'Chubascos de nieve', 86: 'Chubascos de nieve fuertes', 95: 'Tormenta', 96: 'Tormenta con granizo', 99: 'Tormenta con granizo fuerte' };
async function clima(path, q, out, cors) {
  const OM = 'https://api.open-meteo.com/v1/forecast', C = { cf: { cacheTtl: 600, cacheEverything: true } };
  const J = async u => { const r = await fetch(u, C); if (!r.ok) throw new Error(r.status); return r.json(); };
  try {
    if (path === '/api/v1/buscar') {
      const t = String(q.get('q') || '').trim().slice(0, 60); if (t.length < 2) return out({ error: 'falta q (mínimo 2 letras)' }, 400);
      const j = await J('https://geocoding-api.open-meteo.com/v1/search?count=8&language=es&name=' + encodeURIComponent(t) + (q.get('pais') ? '&countryCode=' + encodeURIComponent(String(q.get('pais')).slice(0, 2)) : ''));
      return out({ resultados: (j.results || []).map(x => ({ nombre: x.name, provincia: x.admin1 || '', pais: x.country || '', lat: x.latitude, lon: x.longitude, altura_m: x.elevation, zona_horaria: x.timezone })) }, 200);
    }
    const lat = Number(q.get('lat')), lon = Number(q.get('lon'));
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || q.get('lat') === null) return out({ error: 'falta lat y lon válidos' }, 400);
    const base = OM + '?timezone=auto&wind_speed_unit=kmh&latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3);
    const w = o => ({ codigo: o, condicion: WMO[o] || 'Sin dato' });
    if (path === '/api/v1/actual') {
      const j = await J(base + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day&daily=uv_index_max,sunrise,sunset&forecast_days=1'), c = j.current;
      return out({ lat: j.latitude, lon: j.longitude, hora_local: c.time, ...w(c.weather_code), es_de_dia: !!c.is_day, temperatura_c: c.temperature_2m, sensacion_c: c.apparent_temperature, humedad_pct: c.relative_humidity_2m, precipitacion_mm: c.precipitation, nubosidad_pct: c.cloud_cover, presion_hpa: c.pressure_msl, viento_kmh: c.wind_speed_10m, viento_dir_grados: c.wind_direction_10m, rachas_kmh: c.wind_gusts_10m, uv_max: j.daily.uv_index_max[0], amanecer: j.daily.sunrise[0], atardecer: j.daily.sunset[0] }, 200);
    }
    if (path === '/api/v1/horas') {
      const n = Math.min(Math.max(Number(q.get('n')) || 24, 1), 72), j = await J(base + '&forecast_hours=' + n + '&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,relative_humidity_2m'), h = j.hourly;
      return out({ lat: j.latitude, lon: j.longitude, horas: h.time.map((t, i) => ({ hora: t, ...w(h.weather_code[i]), temperatura_c: h.temperature_2m[i], sensacion_c: h.apparent_temperature[i], prob_lluvia_pct: h.precipitation_probability[i], precipitacion_mm: h.precipitation[i], viento_kmh: h.wind_speed_10m[i], rachas_kmh: h.wind_gusts_10m[i], humedad_pct: h.relative_humidity_2m[i] })) }, 200);
    }
    const n = Math.min(Math.max(Number(q.get('n')) || 7, 1), 16), j = await J(base + '&forecast_days=' + n + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset'), d = j.daily;
    return out({ lat: j.latitude, lon: j.longitude, dias: d.time.map((t, i) => ({ fecha: t, ...w(d.weather_code[i]), max_c: d.temperature_2m_max[i], min_c: d.temperature_2m_min[i], lluvia_mm: d.precipitation_sum[i], prob_lluvia_pct: d.precipitation_probability_max[i], viento_max_kmh: d.wind_speed_10m_max[i], rachas_max_kmh: d.wind_gusts_10m_max[i], uv_max: d.uv_index_max[i], amanecer: d.sunrise[i], atardecer: d.sunset[i] })) }, 200);
  } catch (e) { return out({ error: 'la fuente de datos no respondió' }, 502); }
}

/* ---------- API pública estilo AccuWeather: ?apikey=... o Authorization: Bearer ---------- */
async function estaciones(cors) {
  const up = await fetch('https://fepedi.evolus.com.ar/estaciones/data.json', { cf: { cacheTtl: 60, cacheEverything: true } });
  return new Response(up.body, { status: up.ok ? 200 : 502, headers: { ...cors, 'Content-Type': 'application/json' } });
}
async function apiRoute(req, env, path) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const out = (o, code) => new Response(JSON.stringify(o), { status: code, headers: { ...cors, 'Content-Type': 'application/json' } });
  const url = new URL(req.url), key = bearer(req) || url.searchParams.get('apikey') || '';
  if (!isKey(key)) return out({ error: 'falta la clave (apikey)' }, 401);
  const id = await keyId(key), r = await env.LIC.get('key:' + id, 'json');
  if (!r) return out({ error: 'clave inválida' }, 401);
  if (r.exp < Date.now()) return out({ error: 'clave vencida' }, 403);
  const route = path.split('/')[3], plan = PLANS[r.tier];
  if (!plan.routes.includes(route)) return out({ error: 'tu plan no incluye esta consulta' }, 403);
  const uk = 'use:' + id + ':' + new Date().toISOString().slice(0, 10), n = Number(await env.LIC.get(uk)) || 0;
  if (n >= plan.perDay) return out({ error: 'tope diario alcanzado' }, 429);
  await env.LIC.put(uk, String(n + 1), { expirationTtl: 172800 });
  if (route === 'radar') return radarRoute(req, env, cors, path.replace('/api/v1', ''));
  if (route === 'estaciones') return estaciones(cors);
  if (route === 'dias' && r.tier === 'basic') url.searchParams.set('n', String(Math.min(Number(url.searchParams.get('n')) || 5, 5)));
  return clima(path, url.searchParams, out, cors);
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(dispatchAll(env)); },
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', allowed = (env.ALLOWED_ORIGIN || '*').split(',').map(s => s.trim());
    const okO = allowed.includes('*') || allowed.includes(origin), path = new URL(req.url).pathname;
    const cors = { 'Access-Control-Allow-Origin': okO ? (origin || '*') : 'null', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    const send = (o, code) => new Response(JSON.stringify(o), { status: code || o.code || 200, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    try {
      if (!env.SECRET || !env.LIC) return send({ error: 'falta configurar SECRET o el KV LIC' }, 500);
      if (path.startsWith('/api/v1/')) return await apiRoute(req, env, path);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (path === '/health') return send({ ok: true, servicio: 'radar-datos', token_smn: env.SMN_TOKEN ? 'propio' : 'automático' });
      if (path.startsWith('/admin/')) return send(await admin(req, env, path));   // protegido por ADMIN_KEY (admin.html puede abrirse local)
      if (!okO) return send({ error: 'origen no permitido' }, 403);
      if (path === '/status' && req.method === 'POST') return send(await status(req, env));
      if (!await validSession(env, bearer(req))) return send({ error: 'licencia requerida' }, 401);
      if (path === '/p') return proxyFetch(req, cors);
      if (path === '/estaciones') return estaciones(cors);
      if (path.startsWith('/radar/')) return radarRoute(req, env, cors, path);
      return send({ error: 'ruta desconocida' }, 404);
    } catch (e) { return send({ error: 'error interno' }, 500); }
  }
};
