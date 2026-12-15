/* RadAR · licencias: prueba de 5 días y planes Básica / Pro por clave de API (la valida el Worker). */
(function (g) {
  'use strict';
  const C = g.CM_CFG || {}, $ = id => document.getElementById(id), NAMES = { basic: 'Básica', pro: 'Pro' };
  const get = () => { try { return JSON.parse(localStorage.getItem('radar_status')); } catch (e) { return null; } };
  let st = null;
  function current() {
    if (!C.proxy) return { state: 'setup', tier: 'pro' };
    const s = get();
    // sin conexión con el Worker se respeta el último estado hasta 24 h
    if (s && Date.now() - s.at < 864e5 && (s.state === 'expired' || s.expiry > s.now + Date.now() - s.at)) return s;
    return { state: s ? 'expired' : 'wait', tier: 'basic' };
  }
  function paint() {
    const was = g.CM_TIER; st = current();
    g.CM_TIER = st.state !== 'expired' && st.tier === 'pro' ? 'pro' : 'basic';
    if (was !== g.CM_TIER) g.dispatchEvent(new Event('cm-tier'));
    const days = st.expiry ? Math.max(0, Math.ceil((st.expiry - Date.now()) / 864e5)) : 0;
    const txt = st.state === 'licensed' ? NAMES[st.tier].toUpperCase() + ' · ' + days + ' d' : st.state === 'trial' ? 'PRUEBA · ' + days + ' d' : st.state === 'expired' ? 'VENCIDA' : st.state === 'setup' ? 'SIN SERVIDOR' : '…';
    const tag = $('licTag'); tag.style.display = 'inline-flex'; tag.textContent = txt; tag.className = 'lic-tag ' + (st.state === 'licensed' ? 'pro' : st.state === 'expired' ? 'bad' : 'warn');
    const locked = st.state === 'expired';
    $('licStatus').textContent = locked ? 'Terminó tu prueba o tu clave. Elegí Básica o Pro.' : st.state === 'trial' ? 'Prueba gratis sin límites: ' + days + ' día(s) restantes.' : st.state === 'licensed' ? 'Plan ' + NAMES[st.tier] + ' activo, vence el ' + new Date(st.expiry).toLocaleDateString('es-AR') : st.state === 'setup' ? 'Falta poner la URL del Worker en config.js.' : 'Verificando…';
    $('licClose').style.display = locked ? 'none' : '';
    if (locked) $('licModal').classList.add('active');
  }
  function plans() {
    const box = $('licPlans'); box.innerHTML = '';
    ['basic', 'pro'].forEach(t => {
      const L = (C.limits || {})[t] || {}, d = document.createElement('div'); d.className = 'lp';
      d.innerHTML = '<div class="lpt"><b></b><small></small></div><div class="lpb"><button class="btn">💬 Pedir</button></div>';
      d.querySelector('b').textContent = NAMES[t] + ((C.prices || {})[t] ? ' · ' + C.prices[t] : '');
      d.querySelector('small').textContent = t === 'pro' ? 'Todo: los 18 departamentos, todas las capas, lluvia, rayos, temperatura, isobaras, alertas SMN, radares y pronóstico de 4 días' : 'Todo el país y 4 departamentos · mapa físico · visible, infrarrojo, viento y rumbo · clima de hoy, también por horas';
      d.querySelector('button').onclick = () => g.open((C.mpLinks || {})[t] || 'https://wa.me/' + C.waNumber + '?text=' + encodeURIComponent('Hola, quiero la licencia ' + NAMES[t] + ' de TIEMPO web'), '_blank');
      box.appendChild(d);
    });
  }
  const sync = () => C.proxy ? g.radarStatus().catch(() => { }).then(paint) : paint();
  g.openLicense = () => { plans(); paint(); $('licModal').classList.add('active'); };
  g.addEventListener('load', () => {
    $('licTag').onclick = g.openLicense; if ($('licBtn')) $('licBtn').onclick = g.openLicense;
    $('licClose').onclick = () => $('licModal').classList.remove('active');
    $('licPaste').onclick = () => navigator.clipboard.readText().then(t => { $('licKey').value = t.trim(); }).catch(() => { });
    $('licGo').onclick = async () => {
      const m = $('licMsg'); m.textContent = 'Verificando…';
      try {
        const s = await g.radarStatus($('licKey').value.trim());
        m.textContent = s.state === 'licensed' ? '✅ Activada' : s.keyError || 'Clave no válida';
        if (s.state === 'licensed') { $('licKey').value = ''; paint(); setTimeout(() => $('licModal').classList.remove('active'), 1200); }
      } catch (e) { m.textContent = 'No pude conectar con el servidor.'; }
    };
    plans(); paint(); sync(); setInterval(sync, 3 * 3600e3); setInterval(paint, 60000);
  });
})(window);
