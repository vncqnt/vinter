// Vinter Terminal (K23): dichte Bildschirme mit vielen kleinen Fenstern, nur PC und iPad.
// Jeder Bildschirm steht im Register BILDSCHIRME. Jedes Fenster lädt für sich; fällt eine
// Quelle aus, zeigt nur dieses Fenster eine Meldung. Daten kommen aus denselben
// Schnittstellen wie in der normalen Vinter-Ansicht.
'use strict';

// ---------- Kleine Helfer ----------
const $ = (s, w = document) => w.querySelector(s);
const f = (x, n = 1) => x == null || isNaN(x) ? '–' : Number(x).toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n });
const vz = (x, n = 1) => x == null || isNaN(x) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + f(Math.abs(x), n);
const kl = (x) => x > 0 ? 'plus' : x < 0 ? 'minus' : '';
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const datum = (d) => d ? new Date(d).toLocaleDateString('de-DE') : '–';
const uhrzeit = (d) => d ? new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–';
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Tooltip: jedes Element mit data-t zeigt beim Darüberfahren seinen Text
const tip = $('#tip');
function zeig(e, t) {
  tip.innerHTML = t; tip.style.display = 'block';
  const x = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 6);
  tip.style.left = x + 'px'; tip.style.top = (e.clientY + 14) + 'px';
}
document.addEventListener('mousemove', (e) => { const t = e.target.closest?.('[data-t]'); if (t) zeig(e, t.dataset.t); });
document.addEventListener('mouseout', (e) => { if (e.target.closest?.('[data-t]')) tip.style.display = 'none'; });

// Abruf: eine Adresse wird je Ladedurchgang nur einmal geholt, auch wenn mehrere Fenster sie brauchen
let abrufe = {};
function holen(url) {
  if (!abrufe[url]) {
    abrufe[url] = fetch(url).then(async (r) => {
      if (r.status === 401) { location.href = '/anmelden'; throw new Error('Bitte anmelden'); }
      const d = await r.json().catch(() => null);
      if (!r.ok || d == null) throw new Error((d && (d.fehler || d.detail)) || 'HTTP ' + r.status);
      if (d.fehler && Object.keys(d).length <= 2) throw new Error(d.fehler);
      return d;
    });
  }
  return abrufe[url];
}

// ---------- Farben ----------
// Veränderung -> getönte Zelle (Farbe steckt in der Zelle, je kräftiger desto größer)
function zellFarbe(x, max) {
  if (x == null || isNaN(x)) return 'transparent';
  const a = Math.min(1, Math.abs(x) / (max || 1));
  return `color-mix(in srgb, ${x >= 0 ? css('--gewinn') : css('--verlust')} ${Math.round(a * 42)}%, transparent)`;
}
// Index 0..100 -> 0 = Rot (extrem tief), 50 = dunkel, 100 = Mint (extrem hoch)
function indexFarbe(v) {
  if (v == null) return 'transparent';
  const s = (v - 50) / 50;
  return `color-mix(in srgb, ${s >= 0 ? css('--gewinn') : css('--verlust')} ${Math.round(Math.abs(s) ** 1.2 * 85)}%, #14181c)`;
}

// ---------- Grafik-Bausteine (SVG, füllen ihr Fenster) ----------
function pfad(werte, b, h, min, max) {
  const w = werte.filter((x) => x != null);
  if (w.length < 2) return '';
  min = min ?? Math.min(...w); max = max ?? Math.max(...w);
  const sp = max - min || 1;
  const p = werte.map((v, i) => v == null ? null : [i / (werte.length - 1) * b, h - 1 - (v - min) / sp * (h - 2)]);
  let d = ''; p.forEach((q, i) => { if (q) d += (d && p[i - 1] ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); });
  return d;
}
function spur(werte, b, h, farbe, min, max) {
  const d = pfad(werte, b, h, min, max);
  return d ? `<path d="${d}" fill="none" stroke="${farbe}" stroke-width="1" vector-effect="non-scaling-stroke"/>` : '';
}
// Linienchart: reihen = [{w, farbe, name}], daten = Beschriftung je Punkt
function linien(svg, reihen, daten, opt = {}) {
  const n = daten.length;
  let a = 0, b = n, zieh = null;
  const zeichne = () => linienZeichnen(svg, reihen.map((r) => ({ ...r, w: r.w.slice(a, b) })), daten.slice(a, b), opt, a > 0 || b < n ? `${esc(daten[a])} – ${esc(daten[b - 1])}` : '');
  zeichne();
  if (n < 20) return;
  svg.style.cursor = 'crosshair';
  svg.onwheel = (e) => {
    e.preventDefault();
    const rect = svg.getBoundingClientRect(), p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const len = b - a, neu = Math.max(10, Math.min(n, Math.round(len * (e.deltaY > 0 ? 1.25 : 0.8))));
    a = Math.max(0, Math.min(n - neu, Math.round(a + p * len - p * neu))); b = a + neu;
    zeichne();
  };
  svg.addEventListener('mousedown', (e) => { if (b - a < n) zieh = { x: e.clientX, a }; });
  addEventListener('mouseup', () => { zieh = null; });
  svg.addEventListener('mousemove', (e) => {
    if (!zieh) return;
    const len = b - a, d = Math.round((zieh.x - e.clientX) / svg.getBoundingClientRect().width * len);
    a = Math.max(0, Math.min(n - len, zieh.a + d)); b = a + len; zeichne();
  });
  svg.ondblclick = () => { a = 0; b = n; zeichne(); };
}
function linienZeichnen(svg, reihen, daten, opt = {}, ausschnitt = '') {
  const B = 300, H = 100;
  svg.setAttribute('viewBox', `0 0 ${B} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
  const alle = reihen.flatMap((r) => r.w.filter((x) => x != null));
  let g = '';
  for (const [j, r] of reihen.entries()) {
    const w = r.w.filter((x) => x != null);
    const min = opt.min ?? Math.min(...(opt.gemeinsam ? alle : w)), max = opt.max ?? Math.max(...(opt.gemeinsam ? alle : w));
    if (j === 0 && min < 0 && max > 0) {
      const y0 = H - 1 - (0 - min) / (max - min) * (H - 2);
      g += `<line x1="0" x2="${B}" y1="${y0}" y2="${y0}" stroke="#2a3036" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>`;
    }
    g += spur(r.w, B, H, r.farbe, min, max);
  }
  svg.innerHTML = g;
  // In der großen Ansicht: Achsen beschriften (Werte links, Daten unten)
  requestAnimationFrame(() => {
    const box = svg.parentElement;
    if (!box || !svg.closest('.gross-ansicht')) return;
    box.querySelectorAll(':scope > .achs').forEach((x) => x.remove());
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    const r = svg.getBoundingClientRect(), rb = box.getBoundingClientRect();
    const einzel = reihen.length === 1 || opt.gemeinsam;
    const w = (opt.gemeinsam ? alle : reihen[0].w).filter((x) => x != null);
    const min = opt.min ?? Math.min(...w), max = opt.max ?? Math.max(...w);
    let html = '';
    if (einzel && isFinite(min) && isFinite(max)) for (const q of [0, .25, .5, .75, 1]) {
      const y = r.top - rb.top + (1 - q) * r.height;
      html += `<span class="achs ay" style="top:${y}px;left:${r.left - rb.left + 3}px">${f(min + (max - min) * q, opt.stellen ?? 2)}</span>`;
    }
    const n = daten.length;
    if (n > 1) for (const q of [0, .25, .5, .75, 1]) {
      const i = Math.round(q * (n - 1));
      html += `<span class="achs ax" style="top:${r.bottom - rb.top - 13}px;left:${r.left - rb.left + q * r.width}px;transform:translateX(${q === 0 ? 2 : q === 1 ? -102 : -50}%)">${esc(daten[i])}</span>`;
    }
    box.insertAdjacentHTML('beforeend', html);
  });
  svg.onmousemove = (e) => {
    const b = svg.getBoundingClientRect(); const n = reihen[0].w.length;
    const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - b.left) / b.width * (n - 1))));
    zeig(e, esc(daten[i]) + ' · ' + reihen.map((r) => (r.name ? r.name + ' ' : '') + f(r.w[i], opt.stellen ?? 2)).join(' · ') + (ausschnitt ? `<br><span style="opacity:.6">Ausschnitt ${ausschnitt} · Doppelklick: alles</span>` : '<br><span style="opacity:.6">Mausrad: zoomen</span>'));
  };
  svg.onmouseleave = () => { tip.style.display = 'none'; };
}
// Kennzahlen-Raster unter dem Fensterkopf: [[Name, Wert-HTML], ...]
const zahlen = (paare) => `<div class="zahlen" style="grid-template-columns:repeat(${paare.length},1fr)">${paare.map(([n, w]) => `<div><span>${n}</span><b>${w}</b></div>`).join('')}</div>`;
const legende = (eintraege) => `<div class="legz">${eintraege.map(([n, farbe]) => `<span><i style="background:${farbe}"></i>${n}</span>`).join('')}</div>`;

// ---------- Kopfleiste ----------
let usSitzung = null;   // laufende US-Sitzung (23/5-Handel), vom Server wegen Feiertagen
async function usSitzungHolen() { try { usSitzung = await (await fetch('/api/live/sitzung')).json(); uhren(); } catch {} }
function uhren() {
  const orte = [['NY', 'America/New_York', 9.5, 16], ['FRA', 'Europe/Berlin', 9, 17.5], ['LDN', 'Europe/London', 8, 16.5], ['TYO', 'Asia/Tokyo', 9, 15]];
  $('#uhren').innerHTML = orte.map(([n, tz, a, z]) => {
    const t = new Date().toLocaleTimeString('de-DE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
    const tag = new Date().toLocaleDateString('en-US', { timeZone: tz, weekday: 'short' });
    const [h, m] = t.split(':').map(Number); const s = h + m / 60;
    const offen = !['Sat', 'Sun'].includes(tag) && s >= a && s < z;
    if (n === 'NY' && usSitzung && !usSitzung.fehler) {
      const sa = usSitzung.art, an = sa !== 'zu' && sa !== 'pause';
      const ab = usSitzung.ab ? new Date(usSitzung.ab * 1000) : null;
      const hin = `US-Aktien (23/5-Handel an NYSE Arca und Nasdaq): ${usSitzung.name}${ab ? `, ${esc(usSitzung.naechste_name)} ab ${ab.toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} Uhr (deine Zeit)` : ''}. New Yorker Zeit: Overnight 21–4, vorbörslich 4–9:30, Kernhandel 9:30–16, nachbörslich 16–20, Pause 20–21; Sonntag 21 Uhr bis Freitag 20 Uhr, Feiertage beachtet.`;
      const kurz = { nacht: 'Nacht', vor: 'Vor', offen: '', nach: 'Nach', pause: 'Pause', zu: '' }[sa];
      return `<span class="n">${n}</span> <span class="mono ${sa === 'offen' ? '' : 'zu'}" data-t="${hin}">${t}</span>${an ? `<i style="width:4px;height:4px;border-radius:50%;background:${sa === 'offen' ? 'var(--gewinn)' : '#d8c06a'};display:inline-block"></i>` : ''}${kurz ? ` <span class="us-phase" data-t="${hin}">${kurz}</span>` : ''}`;
    }
    return `<span class="n">${n}</span> <span class="mono ${offen ? '' : 'zu'}" data-t="${n}: ${offen ? 'Börse offen' : 'Börse zu'} (ohne Feiertage)">${t}</span>${offen ? '<i style="width:4px;height:4px;border-radius:50%;background:var(--gewinn);display:inline-block"></i>' : ''}`;
  }).join('&nbsp;&nbsp;');
}
async function ticker() {
  try {
    const z = (await holen('/api/zinsen')).assets.zeilen;
    const wahl = z.filter((x) => ['^GSPC', '^NDX', '^GDAXI'].includes(x.ticker) || /^VIX|EUR\/USD/.test(x.name)).slice(0, 5);
    $('#ticker').innerHTML = '<i></i>' + wahl.map((x) => `<span class="n">${esc(x.name)}</span><span class="mono ${kl(x['1t'])}">${vz(x['1t'], 2)}%</span>`).join('&nbsp;&nbsp;');
  } catch { $('#ticker').innerHTML = '<span class="n">Kurse nicht erreichbar</span>'; }
}

// ---------- Fenster ----------
// def: {k: Kürzel, titel, s: Breite in Spalten, ziel: Vinter-Seite, html: Grundgerüst, laden: async (el) => meta-Text}
function fensterHtml(def, i) {
  const k = def.ziel ? `<a class="kuerzel" href="/#${def.ziel}" title="Volle Ansicht in Vinter öffnen">${def.k}</a>` : `<span class="kuerzel">${def.k}</span>`;
  return `<section class="fenster s${def.s}" data-i="${i}" data-gruppen="${(def.gruppen || []).join(' ')}"${def.reihe ? ` style="grid-row:span ${def.reihe}"` : ''}>
    <header>${k}<span class="titel">${def.titel}</span><span class="meta"></span>${i === 'gross' ? '' : '<button class="gross-knopf" title="Groß öffnen (am PC: Shift+Klick)" aria-label="Groß öffnen">⤢</button>'}</header>
    <div class="inhalt"><div class="laedt">lädt …</div></div>
  </section>`;
}
async function fensterLaden(def, el) {
  const inhalt = $('.inhalt', el), meta = $('.meta', el);
  try {
    const neu = document.createElement('div');
    neu.className = 'inhalt';
    neu.innerHTML = def.html || '';
    const m = await def.laden(neu);
    inhalt.replaceWith(neu);
    meta.textContent = m || '';
    el.classList.remove('alt');
  } catch (e) {
    // Bisheriger Inhalt bleibt stehen, falls schon einmal geladen; sonst Meldung im Fenster
    if ($('.laedt', el)) inhalt.innerHTML = `<div class="fehlt">Nicht verfügbar: ${esc(e.message || e)}</div>`;
    else { el.classList.add('alt'); meta.textContent = 'veraltet: ' + (e.message || e); }
    console.warn(def.titel, e);
  }
}

// ---------- Zusammenhänge und große Ansicht ----------
// Klick auf ein Fenster: Fenster mit gemeinsamer Gruppe leuchten leicht, der Rest tritt zurück.
// Klick auf ein Element mit data-markt (z. B. eine Marktzeile): derselbe Markt wird in allen Fenstern markiert.
// Shift+Klick: Fenster groß über dem ganzen Bildschirm, Esc schließt.
let wahl = { fenster: null, markt: null };
function zusammenhangZeigen() {
  const alle = [...document.querySelectorAll('#raster .fenster')];
  const g = wahl.fenster ? (wahl.fenster.dataset.gruppen || '').split(' ').filter(Boolean) : [];
  document.body.classList.toggle('mit-wahl', !!wahl.fenster);
  for (const el of alle) {
    const eigen = (el.dataset.gruppen || '').split(' ');
    el.classList.toggle('gewaehlt', el === wahl.fenster);
    el.classList.toggle('verwandt', el !== wahl.fenster && g.some((x) => eigen.includes(x)));
  }
  $('#leiste').classList.toggle('verwandt', g.includes(BILDSCHIRME[aktiv]?.leisteGruppe));
  document.querySelectorAll('.markiert').forEach((x) => x.classList.remove('markiert'));
  if (wahl.markt) document.querySelectorAll(`[data-markt="${wahl.markt}"]`).forEach((x) => x.classList.add('markiert'));
}
function wahlAufheben() { wahl = { fenster: null, markt: null }; zusammenhangZeigen(); }
function grossOeffnen(i) {
  const def = BILDSCHIRME[aktiv].fenster[i];
  grossSchliessen();
  if (def.vollbild) { def.vollbild(); return; }
  if (def.bleibt) {
    // Inhalt mit Zustand (z. B. laufendes Video) wird verschoben statt neu geladen
    const quelle = $(`#raster .fenster[data-i="${i}"]`);
    const hulle = document.createElement('div');
    hulle.className = 'gross-ansicht';
    hulle.innerHTML = fensterHtml(def, 'gross').replace('<span class="meta"></span>', '<span class="meta"></span><button class="zu" title="Schließen (Esc)">Esc ×</button>');
    document.body.appendChild(hulle);
    const ziel = $('.fenster', hulle);
    $('.inhalt', ziel).replaceWith($('.inhalt', quelle));
    $('#raster .fenster[data-i="' + i + '"]').appendChild(Object.assign(document.createElement('div'), { className: 'inhalt platzhalter', innerHTML: '<div class="laedt" style="animation:none">in der großen Ansicht</div>' }));
    hulle.dataset.zurueck = i;
    $('.zu', hulle).onclick = grossSchliessen;
    hulle.onclick = (e) => { if (e.target === hulle) grossSchliessen(); };
    return;
  }
  const hulle = document.createElement('div');
  hulle.className = 'gross-ansicht';
  hulle.innerHTML = fensterHtml(def, 'gross').replace('<span class="meta"></span>', '<span class="meta"></span><button class="zu" title="Schließen (Esc)">Esc ×</button>');
  document.body.appendChild(hulle);
  $('.zu', hulle).onclick = grossSchliessen;
  hulle.onclick = (e) => { if (e.target === hulle) grossSchliessen(); };
  const el = $('.fenster', hulle);
  const d2 = def.gross ? { ...def, laden: def.gross } : def;
  grossNeu = () => fensterLaden(d2, el).then(zusammenhangZeigen);
  grossNeu();
}
let grossNeu = null;
// Klick auf eine Kennzahl der Leiste: eigene Ansicht mit Reitern für alle Kennzahlen des Bildschirms
function ansichtOeffnen(key, an = BILDSCHIRME[aktiv].ansichten || {}, kuerzel = aktiv) {
  if (!an[key]) return;
  grossSchliessen();
  const hulle = document.createElement('div');
  hulle.className = 'gross-ansicht';
  hulle.innerHTML = `<section class="fenster" data-i="ansicht"><header><span class="kuerzel">${esc(kuerzel)}</span>
    <span class="reiter ansicht-reiter">${Object.entries(an).map(([k, a]) => `<button data-k="${k}" class="${k === key ? 'an' : ''}">${a.titel}</button>`).join('')}</span>
    <span class="meta"></span><button class="zu" title="Schließen (Esc)">Esc ×</button></header><div class="inhalt"><div class="laedt">lädt …</div></div></section>`;
  document.body.appendChild(hulle);
  $('.zu', hulle).onclick = grossSchliessen;
  hulle.onclick = (e) => { if (e.target === hulle) grossSchliessen(); };
  $('.ansicht-reiter', hulle).onclick = (e) => { const k = e.target.closest('button')?.dataset.k; if (k) ansichtOeffnen(k, an, kuerzel); };
  const el = $('.fenster', hulle);
  fensterLaden({ titel: an[key].titel, laden: an[key].laden }, el).then(zusammenhangZeigen);
}
function grossSchliessen() {
  const h = document.querySelector('.gross-ansicht');
  if (!h) return;
  if (h.dataset.zurueck != null) {
    const f = $(`#raster .fenster[data-i="${h.dataset.zurueck}"]`);
    if (f) $('.inhalt.platzhalter', f)?.replaceWith($('.inhalt', h));
  }
  h.remove();
}
// Touch-Geräte (iPad): ⤢ im Fensterkopf statt Shift+Klick; langes Drücken auf einen Markt öffnet ihn groß
document.addEventListener('click', (e) => {
  const gk = e.target.closest('.gross-knopf');
  if (!gk) return;
  e.stopPropagation();
  grossMarkt = null;
  grossOeffnen(+gk.closest('.fenster').dataset.i);
}, true);
let langDruck = null, langGeoeffnet = false;
document.addEventListener('touchstart', (e) => {
  clearTimeout(langDruck?.t); langDruck = null;
  if (e.touches.length !== 1) return;
  const fe = e.target.closest('#raster .fenster');
  const m = e.target.closest('[data-markt]');
  if (!fe || !m || e.target.closest('a, button, input')) return;
  const p = e.touches[0];
  langDruck = { x: p.clientX, y: p.clientY, t: setTimeout(() => {
    langDruck = null; langGeoeffnet = true;
    grossMarkt = m.dataset.markt; grossOeffnen(+fe.dataset.i);
  }, 550) };
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  if (!langDruck) return;
  const p = e.touches[0];
  if (Math.hypot(p.clientX - langDruck.x, p.clientY - langDruck.y) > 10) { clearTimeout(langDruck.t); langDruck = null; }
}, { passive: true });
document.addEventListener('touchend', () => { clearTimeout(langDruck?.t); langDruck = null; }, { passive: true });
document.addEventListener('click', (e) => {
  if (langGeoeffnet) { langGeoeffnet = false; e.stopPropagation(); e.preventDefault(); }
}, true);
document.addEventListener('click', (e) => {
  if (e.target.closest('a, button, input, .register')) return;
  const ans = e.target.closest('[data-ansicht]');
  if (ans && ans.closest('.leiste')) { ansichtOeffnen(ans.dataset.ansicht); return; }
  const bp = e.target.closest('[data-brennpunkt]');
  if (bp && bpAnsichten) { ansichtOeffnen(bp.dataset.brennpunkt, bpAnsichten, 'WK'); return; }
  const fe = e.target.closest('.fenster, .leiste');
  if (e.shiftKey && fe?.classList.contains('fenster') && fe.dataset.i !== 'gross') { e.preventDefault(); grossMarkt = e.target.closest('[data-markt]')?.dataset.markt || null; grossOeffnen(+fe.dataset.i); return; }
  const m = e.target.closest('[data-markt]')?.dataset.markt || null;
  if (!fe) { if (!e.target.closest('.gross-ansicht')) wahlAufheben(); return; }
  const fenster = fe.classList.contains('fenster') && fe.dataset.i !== 'gross' ? fe : wahl.fenster;
  if (fenster === wahl.fenster && m === wahl.markt) wahlAufheben();
  else { wahl = { fenster, markt: m }; zusammenhangZeigen(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.target.matches('input')) return;
  const karte = document.querySelector('.wert-karte'); if (karte) { karte.remove(); return; }
  if (document.querySelector('.gross-ansicht')) grossSchliessen(); else wahlAufheben();
});
// Shift gedrückt: Fenster zeigen per Mauszeiger, dass sie groß werden können
addEventListener('keydown', (e) => { if (e.key === 'Shift') document.body.classList.add('shift'); });
addEventListener('keyup', (e) => { if (e.key === 'Shift') document.body.classList.remove('shift'); });
addEventListener('blur', () => document.body.classList.remove('shift'));

// ---------- Bildschirme ----------
const BILDSCHIRME = {};
let aktiv = null, takt = null, eigeneTakte = [];

function registerZeichnen() {
  $('#register').innerHTML = Object.entries(BILDSCHIRME)
    .map(([k, b]) => `<a href="#${k}" class="${k === aktiv ? 'an' : ''}" title="${b.name}">${k}</a>`).join('');
}
async function bildLaden(neuAufbauen) {
  const b = BILDSCHIRME[aktiv];
  abrufe = {};
  ticker();
  if (neuAufbauen) {
    $('#bild-name').textContent = b.name;
    document.title = b.name + ' · Vinter Terminal';
    $('#raster').style.gridTemplateRows = b.reihen;
    $('#raster').style.gridAutoFlow = 'row dense';
    wahl = { fenster: null, markt: null };
    $('#raster').innerHTML = b.fenster.map(fensterHtml).join('');
    $('#leiste').innerHTML = '';
    $('#leiste').style.display = b.leiste ? '' : 'none';
    $('#fuss').innerHTML = (b.quellen || []).map(([q, t]) => `<span><b>${q}</b> ${t}</span>`).join('') + `<span style="margin-left:auto">Klick: Zusammenhänge · Shift+Klick: groß · Esc</span><span id="fuss-stand"></span>`;
  }
  const arbeit = b.fenster.map((def, i) => (neuAufbauen || !def.bleibt) && !$(`#raster .fenster[data-i="${i}"] .platzhalter`) ? fensterLaden(def, $(`#raster .fenster[data-i="${i}"]`)) : null).filter(Boolean);
  if (b.leiste) arbeit.push(b.leiste($('#leiste')).catch((e) => { $('#leiste').innerHTML = `<div class="kz"><div class="fehlt">Kennzahlen nicht verfügbar: ${esc(e.message)}</div></div>`; }));
  await Promise.all(arbeit);
  if (wahl.fenster && !wahl.fenster.isConnected) wahl.fenster = $(`#raster .fenster[data-i="${wahl.fenster.dataset.i}"]`);
  zusammenhangZeigen();
  $('#fuss-stand').textContent = 'Stand ' + uhrzeit(new Date()) + ' · neu alle 5 Min.';
}
function bildWaehlen() {
  const k = location.hash.slice(1).toUpperCase();
  aktiv = BILDSCHIRME[k] ? k : Object.keys(BILDSCHIRME)[0];
  try { localStorage.setItem('terminalBild', aktiv); } catch {}
  registerZeichnen();
  bildLaden(true);
  grossSchliessen();
  clearInterval(takt); eigeneTakte.forEach(clearInterval); eigeneTakte = [];
  takt = setInterval(() => { if (!document.hidden) bildLaden(false); }, 5 * 60 * 1000);
  // Fenster mit eigenem, schnellerem Takt (z. B. Live-Ticker)
  const bl = BILDSCHIRME[aktiv];
  if (bl.leisteTakt) eigeneTakte.push(setInterval(() => {
    if (document.hidden) return;
    for (const u of bl.leisteUrls || []) delete abrufe[u];
    bl.leiste($('#leiste')).catch(() => {});
  }, bl.leisteTakt * 1000));
  BILDSCHIRME[aktiv].fenster.forEach((def, i) => {
    if (def.takt) eigeneTakte.push(setInterval(() => {
      if (document.hidden) return;
      for (const u of def.urls || []) delete abrufe[u];
      const el = $(`#raster .fenster[data-i="${i}"]`);
      if (el && !$('.platzhalter', el)) fensterLaden(def, el).then(zusammenhangZeigen);
    }, def.takt * 1000));
  });
}

// Befehlsfeld: Kürzel eines Bildschirms wechselt dorthin; "/" springt ins Feld
function meldung(t) {
  const m = document.createElement('div'); m.className = 'meldung'; m.textContent = t;
  document.body.appendChild(m); setTimeout(() => m.remove(), 2500);
}
$('#befehl').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); }
  if (e.key !== 'Enter') return;
  const k = e.target.value.trim().toUpperCase();
  e.target.value = ''; e.target.blur();
  if (!k) return;
  if (k === 'FPS') { fpsUmschalten(); return; }
  if (BILDSCHIRME[k]) location.hash = '#' + k;
  else meldung(`„${k}“ kenne ich noch nicht. Bildschirme: ${Object.keys(BILDSCHIRME).join(', ')}`);
});
// Messanzeige (Befehl FPS): Bilder je Sekunde im eingebetteten Chart und auf der Terminal-Seite, längstes Bild
let fpsUhr = null;
function fpsUmschalten() {
  const alt = document.querySelector('.fps-box');
  if (alt) { alt.remove(); clearInterval(fpsUhr); fpsUhr = null; return; }
  const box = document.createElement('div'); box.className = 'fps-box'; document.body.appendChild(box);
  const zaehler = (w) => { const z = { n: 0, max: 0, letzt: 0, aus: false }; const f = (t) => { if (z.aus) return; if (z.letzt) z.max = Math.max(z.max, t - z.letzt); z.letzt = t; z.n++; w.requestAnimationFrame(f); }; w.requestAnimationFrame(f); return z; };
  let seite = zaehler(window), chart = null, chartFenster = null;
  const ua = navigator.userAgent, browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : 'anderer';
  fpsUhr = setInterval(() => {
    const fw = document.querySelector('.ch-vollbild iframe')?.contentWindow;
    if (fw && fw !== chartFenster) { if (chart) chart.aus = true; chartFenster = fw; chart = zaehler(fw); }
    const zeile = (n, z) => z ? `${n} <b>${Math.round(z.n * 2)}</b>/s · längstes ${Math.round(z.max)} ms` : `${n} –`;
    box.innerHTML = `${zeile('Chart', chart)}<br>${zeile('Seite', seite)}<br><span>${browser} · ${innerWidth}×${innerHeight} · Pixel ${devicePixelRatio} · Zoom ${Math.round(outerWidth / innerWidth * 100)} %</span>`;
    for (const z of [chart, seite]) if (z) { z.n = 0; z.max = 0; }
  }, 500);
}

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea')) return;
  if (e.key === '/' || (e.key === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); $('#befehl').focus(); }
});

// =====================================================================
// Bildschirm POSI: Positionierung (COT, Optionen, systematische Fonds)
// =====================================================================
const spek = (m) => m.gruppen.find((g) => g.id === 'lev' || g.id === 'mm') || m.gruppen[0];
const POS_URL = '/api/gg/positionierung';

function gammaFenster(schluessel) {
  return async (el) => {
    const o = (await holen(POS_URL))[schluessel];
    if (!o || !o.strikes) throw new Error('keine Optionsdaten');
    el.innerHTML = zahlen([['Kurs', f(o.kurs, 1)], ['Flip', f(o.flip, 1)], ['Netto', `<span class="${kl(o.gex)}">${vz(o.gex, 2)}</span>`], ['P/C offen', f(o.pcr_oi, 2)]]) + '<svg class="voll"></svg>';
    const svg = $('svg', el); const B = 300, H = 110;
    svg.setAttribute('viewBox', `0 0 ${B} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
    const idx = o.strikes.map((s, i) => i).filter((i) => Math.abs(o.strikes[i] / o.kurs - 1) < .04);
    const gm = Math.max(...idx.map((i) => Math.abs(o.gex_strike[i]))) || 1;
    const xs = (s) => (s - o.strikes[idx[0]]) / (o.strikes[idx.at(-1)] - o.strikes[idx[0]]) * (B - 16) + 8;
    const bw = Math.max(1.2, (B - 16) / idx.length - 1);
    let g = `<line x1="0" x2="${B}" y1="${H / 2}" y2="${H / 2}" stroke="#262c31" vector-effect="non-scaling-stroke"/>`;
    for (const i of idx) {
      const v = o.gex_strike[i]; const hh = Math.abs(v) / gm * (H / 2 - 6);
      g += `<rect x="${xs(o.strikes[i]) - bw / 2}" y="${v >= 0 ? H / 2 - hh : H / 2}" width="${bw}" height="${hh}" fill="${v >= 0 ? css('--gewinn') : css('--verlust')}" opacity=".85" data-t="Strike ${o.strikes[i]} · Gamma ${vz(v, 3)} Mrd. $ je 1 %"/>`;
    }
    g += `<line x1="${xs(o.kurs)}" x2="${xs(o.kurs)}" y1="0" y2="${H}" stroke="${css('--text')}" vector-effect="non-scaling-stroke"/>`;
    g += `<line x1="${xs(o.flip)}" x2="${xs(o.flip)}" y1="0" y2="${H}" stroke="${css('--feld')}" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/>`;
    svg.innerHTML = g;
    return 'Yahoo ' + uhrzeit(o.zeit);
  };
}

// Zeitraum für den ganzen POSI-Bildschirm: [Schlüssel, kurz, lang, Wochen (COT), Handelstage (Modelle)]
const POSI_ZEITEN = [['6m', '6 M.', '6 Monate', 26, 126], ['1j', '1 J.', '1 Jahr', 52, 252], ['3j', '3 J.', '3 Jahre', 156, 756], ['5j', '5 J.', '5 Jahre', 260, 1260], ['10j', '10 J.', '10 Jahre', 521, 2520]];
let posiZeit = (() => { try { return localStorage.getItem('terminalPosiZeit') || '3j'; } catch { return '3j'; } })();
const pz = () => POSI_ZEITEN.find((x) => x[0] === posiZeit) || POSI_ZEITEN[2];
function posiZeitWechseln(k) {
  posiZeit = k;
  try { localStorage.setItem('terminalPosiZeit', k); } catch {}
  cotSpanne = pz()[3]; ctaSpanne = vfdSpanne = pz()[4];
  bildLaden(true);
}
// Höchstens max Spalten: bei langen Zeiträumen jede k-te Woche (die letzte immer dabei)
function verdichtet(n, max) {
  const k = Math.max(1, Math.ceil(n / max)), idx = [];
  for (let i = n - 1; i >= 0; i -= k) idx.unshift(i);
  return idx;
}

BILDSCHIRME.POSI = {
  name: 'Positionierung',
  leisteGruppe: 'cot',
  reihen: '1.35fr 1fr 1fr',
  quellen: [['CFTC', 'Commitments of Traders, wöchentlich'], ['Yahoo', 'Optionen, Kurse'], ['nasdaq.com', 'Zahlen-Termine'], ['Farbe', 'Mint = hoch bzw. steigt, Rot = tief bzw. fällt']],
  async leiste(el) {
    const maerkte = (await holen(POS_URL)).cot.maerkte;
    const ids = ['spx', 'ndx', 'ust10', 'ust2', 'usd', 'vix', 'gold', 'oel'], W = pz()[3];
    el.style.gridTemplateColumns = `minmax(7.5rem, .8fr) repeat(${ids.length}, 1fr)`;
    el.innerHTML = `<div class="kz kz-einfach vol-wahl posi-zeit" data-t="Zeitraum für alle Fenster dieses Bildschirms (Verläufe, Heatmap, Modelle). Der COT-Index selbst misst immer die Lage in den letzten 3 Jahren."><div class="n"><span>Zeitraum</span></div><div class="tasten">${POSI_ZEITEN.map(([k, t]) => `<button data-posi-zeit="${k}" class="${k === posiZeit ? 'an' : ''}">${t}</button>`).join('')}</div><div class="dif">Spur und Fenster: ${pz()[2]}</div></div>` + ids.map((id) => {
      const m = maerkte.find((x) => x.id === id); if (!m) return '';
      const g = spek(m), v = g.index_verlauf, jetzt = g.index, vor4 = v[v.length - 5];
      return `<div class="kz" data-markt="${m.id}" data-t="${esc(m.name)}: COT-Index der ${esc(g.name)} über 3 Jahre (0 = so short wie nie, 100 = so long wie nie)">
        <div class="n"><span>${esc(m.name)}</span><small>${esc(g.name.replace(' (Managed Money)', ''))}</small></div>
        <div class="gross">${jetzt}<small>/100</small></div>
        <svg class="spur" viewBox="0 0 120 30" preserveAspectRatio="none">${spur(v.slice(-W), 120, 30, css('--text'), 0, 100)}<line x1="0" x2="120" y1="15" y2="15" stroke="#262c31" stroke-dasharray="2 2"/></svg>
        <div class="dif">4 W. <span class="${kl(jetzt - vor4)}">${vz(jetzt - vor4, 0)}</span></div>
        <div class="skala"><span>Short</span><div class="bahn"><b style="left:${jetzt}%"></b></div><span>Long</span></div>
      </div>`;
    }).join('');
    el.querySelectorAll('[data-posi-zeit]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); posiZeitWechseln(b.dataset.posiZeit); }; });
  },
  fenster: [
    { k: 'COT', get titel() { return 'Spekulanten, ' + pz()[2]; }, gruppen: ['cot'], s: 6, ziel: 'positionierung', html: '<div class="satz"></div><div class="hm"></div>',
      async laden(el) {
        const cot = (await holen(POS_URL)).cot, maerkte = cot.maerkte;
        const ext = maerkte.map((m) => [m, spek(m).index]).filter(([, i]) => i >= 90 || i <= 10);
        $('.satz', el).innerHTML = ext.length
          ? `Extrem positioniert: ${ext.map(([m, i]) => `<b>${esc(m.name)}</b> <span class="${i >= 90 ? 'plus' : 'minus'}">${i >= 90 ? 'long' : 'short'} (${i})</span>`).join(', ')}. Extreme lösen sich früher oft gegen die Masse auf, verlässlich ist das nicht.`
          : 'Kein Markt extrem positioniert.';
        const W = pz()[3], d = maerkte[0].daten.slice(-W), idx = verdichtet(d.length, 104), mitte = idx[Math.floor(idx.length / 2)];
        let h = `<div class="name kopfz">Markt</div><div class="achse kopfz"><span>${datum(d[idx[0]])}</span><span>${datum(d[mitte])}</span><span>${datum(d[idx.at(-1)])}</span></div><div class="wert kopfz">Index</div><div class="d4 kopfz">4 W.</div>`;
        for (const m of maerkte) {
          const g = spek(m), vv = g.index_verlauf.slice(-W), ddv = m.daten.slice(-W), v = idx.map((i) => vv[i]), dd = idx.map((i) => ddv[i]);
          const d4 = g.index - g.index_verlauf[g.index_verlauf.length - 5];
          h += `<div class="zeile"><div class="name" data-markt="${m.id}">${esc(m.name)}</div><div class="zellen" data-markt="${m.id}" style="grid-template-columns:repeat(${v.length},1fr)">${v.map((x, i) => `<i style="background:${indexFarbe(x)}" data-t="${esc(m.name)} · ${datum(dd[i])} · ${x ?? '–'}"></i>`).join('')}</div>
            <div class="wert" data-markt="${m.id}" style="background:${indexFarbe(g.index)}">${g.index}</div><div class="d4 ${kl(d4)}" data-markt="${m.id}">${vz(d4, 0)}</div></div>`;
        }
        const hm = $('.hm', el); hm.innerHTML = h; hm.style.gridTemplateRows = `20px repeat(${maerkte.length}, 1fr)`;
        return (idx.length < d.length ? `je Spalte ${Math.round(d.length / idx.length)} Wochen · ` : '') + 'CFTC, Stand ' + datum(cot.stand);
      },
      gross: cotGross },
    { k: 'XA', titel: 'Cross-Asset', gruppen: ['markt', 'systematisch'], s: 3, ziel: 'zinsen', html: '<table></table>',
      async laden(el) {
        const zeilen = (await holen('/api/zinsen')).assets.zeilen;
        const sp = ['1t', '1w', '1m', '3m', 'ytd', '1j'];
        const max = Object.fromEntries(sp.map((k) => [k, Math.max(...zeilen.map((z) => Math.abs(z[k] || 0))) * .8]));
        let t = `<thead><tr><th>Wert</th>${['1 T.', '1 W.', '1 M.', '3 M.', 'YTD', '1 J.'].map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>`, gr = '';
        for (const z of zeilen) {
          if (z.klasse !== gr) { gr = z.klasse; t += `<tr class="gruppe"><td colspan="7">${esc(gr)}</td></tr>`; }
          t += `<tr><td>${esc(z.name)}</td>${sp.map((k) => `<td class="z" style="background:${zellFarbe(z[k], max[k])}">${vz(z[k], k === '1t' ? 2 : 1)}</td>`).join('')}</tr>`;
        }
        $('table', el).innerHTML = t + '</tbody>';
        return '%, Farbe je Spalte';
      },
      gross: xaGross },
    { k: 'COT', titel: 'Was nach Extremen geschah', gruppen: ['cot'], s: 3, ziel: 'positionierung', html: '<table></table>',
      async laden(el) {
        const maerkte = (await holen(POS_URL)).cot.maerkte;
        $('table', el).innerHTML = `<thead><tr><th>Markt</th><th>jetzt</th><th data-t="Wie oft der Index über 80 lag">n hoch</th><th data-t="Kursveränderung 13 Wochen danach">Ø</th><th data-t="Wie oft der Index unter 20 lag">n tief</th><th>Ø</th></tr></thead><tbody>` +
          maerkte.map((m) => {
            const g = spek(m), st = g.statistik || {}, h = st.hoch || {}, t = st.tief || {}, al = st.alle || {};
            const c = (x) => x == null ? '' : `style="background:${zellFarbe(x - (al.schnitt || 0), 4)}"`;
            return `<tr data-markt="${m.id}"><td>${esc(m.name)}</td><td class="z" style="background:${indexFarbe(g.index)}">${g.index}</td><td class="z">${h.anzahl ?? '–'}</td><td class="z" ${c(h.schnitt)}>${vz(h.schnitt)}</td><td class="z">${t.anzahl ?? '–'}</td><td class="z" ${c(t.schnitt)}>${vz(t.schnitt)}</td></tr>`;
          }).join('') + `<tr class="gruppe"><td colspan="6">Farbe: besser oder schlechter als der Schnitt aller Wochen</td></tr></tbody>`;
        return 'Kurs 13 Wochen später';
      },
      gross: cotGross },
    { k: 'COT', get titel() { return 'COT-Index je Markt, ' + pz()[2]; }, gruppen: ['cot'], s: 4, ziel: 'positionierung', html: '<div class="sm"></div>',
      async laden(el) {
        const maerkte = (await holen(POS_URL)).cot.maerkte;
        $('.sm', el).innerHTML = maerkte.map((m) => {
          const g = spek(m), v = g.index_verlauf.slice(-pz()[3]);
          const farbe = g.index >= 80 ? css('--gewinn') : g.index <= 20 ? css('--verlust') : css('--text');
          return `<div data-markt="${m.id}"><div class="k"><b>${esc(m.name)}</b><span class="mono" style="color:${farbe}">${g.index}</span></div>
            <svg viewBox="0 0 100 38" preserveAspectRatio="none"><rect x="0" y="0" width="100" height="7.6" fill="${css('--gewinn')}" opacity=".07"/><rect x="0" y="30.4" width="100" height="7.6" fill="${css('--verlust')}" opacity=".08"/>${spur(v, 100, 38, css('--feld'), 0, 100)}</svg></div>`;
        }).join('') + `<div class="legende"><span>Linie: COT-Index der Spekulanten</span><span><span class="plus">■</span> oberes Fünftel = extrem long</span><span><span class="minus">■</span> unteres Fünftel = extrem short</span></div>`;
        return 'Achse 0–100';
      },
      gross: cotGross },
    { k: 'GX', titel: 'Gamma SPY', gruppen: ['optionen'], s: 3, ziel: 'gamma', laden: gammaFenster('optionen'), gross: gammaGross(() => 'SPY', false) },
    { k: 'GX', titel: 'Gamma QQQ', gruppen: ['optionen'], s: 3, ziel: 'gamma', laden: gammaFenster('optionen_qqq'), gross: gammaGross(() => 'QQQ', false) },
    { k: 'PC', titel: 'Put/Call SPY', gruppen: ['optionen'], s: 2, ziel: 'positionierung',
      async laden(el) {
        const o = (await holen(POS_URL)).optionen, v = o.verlauf;
        el.innerHTML = zahlen([['Volumen', f(o.pcr_vol, 2)], ['Offen', f(o.pcr_oi, 2)]]) + legende([['Volumen', css('--text')], ['offen', css('--feld')]]) + '<svg class="voll"></svg>';
        linien($('svg', el), [{ w: v.pcr_vol, farbe: css('--text'), name: 'Vol.' }, { w: v.pcr_oi, farbe: css('--feld'), name: 'offen' }], v.daten.map(datum), { gemeinsam: true });
        return v.daten.length + ' Tage';
      },
      gross: pcGross },
    { k: 'CTA', titel: 'Trendfolger: Aktienquote gegen S&amp;P 500', gruppen: ['systematisch'], s: 4, ziel: 'positionierung',
      async laden(el) {
        const tr = (await holen(POS_URL)).trend;
        el.innerHTML = zahlen([['Quote', `<span class="${kl(tr.aktuell)}">${vz(tr.aktuell, 0)}%</span>`], ['Vorwoche', vz(tr.vor_woche, 0) + '%'], ['SPY', f(tr.kurs, 0)], ['Nächstes Kipp', f(tr.kipp[0]?.kurs, 0)]])
          + legende([['Quote (geschätzt)', css('--feld')], ['SPY', css('--grau')]]) + '<svg class="voll"></svg>';
        const D = -pz()[4];
        linien($('svg', el), [{ w: tr.werte.expo.slice(D), farbe: css('--feld'), name: 'Quote' }, { w: tr.werte.spy.slice(D), farbe: css('--grau'), name: 'SPY' }], tr.daten.slice(D).map(datum), { stellen: 0 });
        return pz()[2] + ', Schätzung';
      },
      gross: ctaGross },
    { k: 'VOL', titel: 'Vola-gesteuerte Fonds', gruppen: ['systematisch', 'optionen'], s: 3, ziel: 'positionierung',
      async laden(el) {
        const vo = (await holen(POS_URL)).vola;
        el.innerHTML = zahlen([['Quote', vo.aktuell + '%'], ['Vormonat', vo.vor_monat + '%'], ['Vola 20 T.', f(vo.vola20)], ['Vola 60 T.', f(vo.vola60)]]) + '<svg class="voll"></svg>';
        const D = -pz()[4];
        linien($('svg', el), [{ w: vo.werte.expo.slice(D), farbe: css('--feld'), name: 'Quote' }], vo.daten.slice(D).map(datum), { stellen: 0 });
        return pz()[2] + ', Ziel 10 %';
      },
      gross: volaFondsGross },
    { k: 'CTA', titel: 'Kipp-Level', gruppen: ['systematisch'], s: 2, ziel: 'positionierung', html: '<table></table>',
      async laden(el) {
        const p = await holen(POS_URL), tr = p.trend, rb = p.rebalancing.perioden;
        $('table', el).innerHTML = `<thead><tr><th>Fenster</th><th>Kurs</th><th>Abst. %</th></tr></thead><tbody>` +
          tr.kipp.map((k) => `<tr data-t="Bei ${f(k.kurs, 0)} dreht das ${k.name}-Signal (${k.richtung})"><td>${k.name}</td><td class="z">${f(k.kurs, 0)}</td><td class="z ${kl(k.abstand)}">${vz(k.abstand)}</td></tr>`).join('') +
          `<tr class="gruppe"><td colspan="3">Rebalancing 60/40</td></tr>` +
          rb.map((r) => `<tr data-t="${esc(r.richtung)} bis ${datum(r.ende)}"><td>${r.name}</td><td colspan="2" class="z" style="background:${zellFarbe(-r.drift, 2)}">Aktien ${r.drift > 0 ? '−' : '+'}</td></tr>`).join('') + '</tbody>';
        return 'SPY';
      },
      gross: ctaGross },
    { k: 'BB', titel: 'Rückkauf-Sperre S&amp;P 500', gruppen: ['markt'], s: 3, ziel: 'positionierung',
      async laden(el) {
        const sr = (await holen(POS_URL)).sperre;
        el.innerHTML = zahlen([['Heute gesperrt', f(sr.aktuell) + '%'], ['vor 30 T.', sr.vorher + '%']]) + '<svg class="voll"></svg>';
        linien($('svg', el), [{ w: sr.anteil, farbe: css('--feld'), name: 'gesperrt %' }], sr.daten.map(datum), { min: 0, max: 100, stellen: 0 });
        return sr.abdeckung + ' Firmen';
      },
      gross: sperreGross },
  ],
};

// =====================================================================
// Bildschirm NWS: News, Livestreams, Reden, Weltlage
// =====================================================================
const NEWS_TYP = {
  zoelle_handel: 'Zölle & Handel', notenbank: 'Notenbank', konjunktur: 'Konjunktur', geopolitik: 'Geopolitik',
  uebernahme: 'Übernahme', insolvenz: 'Insolvenz', prognose: 'Prognose', geschaeftszahlen: 'Zahlen',
  bilanzproblem: 'Bilanzproblem', regulierung: 'Regulierung', schulden: 'Schulden', rechtsstreit: 'Rechtsstreit',
  personalien: 'Personalien', rating: 'Analysten', abschreibung: 'Abschreibung', umbau: 'Umbau', vertrag: 'Vertrag',
  kapitalmassnahme: 'Kapital', finanzierung: 'Finanzierung', mitteilung: 'Mitteilung', boersennotierung: 'Börsengang',
  pflichtmeldung: 'Pflichtmeldung', sonstiges: 'Sonstiges',
};
const GES_URL = '/api/nachrichten/geschichten?stunden=24', LIVE_URL = '/api/nachrichten/live?stunden=12';
const sicher = (u) => /^https?:\/\//.test(u || '') ? u : null;
const zeitKurz = (d) => new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const vorMin = (d) => { const m = Math.round((Date.now() - new Date(d)) / 60000); return m < 60 ? m + ' Min.' : m < 1440 ? Math.round(m / 60) + ' Std.' : Math.round(m / 1440) + ' T.'; };
// Score 0–100 als getönte Zelle: je wichtiger, desto kräftiger
const scoreZelle = (x) => `<td class="z" style="background:color-mix(in srgb, var(--gewinn) ${Math.round(Math.max(0, x - 20) / 80 * 45)}%, transparent)" data-t="Wichtigkeit ${Math.round(x)} von 100">${Math.round(x)}</td>`;
function geschichtenTabelle(liste, leer, breit) {
  if (!liste.length) return `<div class="laedt" style="animation:none">${leer}</div>`;
  return `<table class="liste"><thead><tr><th>Zeit</th><th>Pkt.</th><th>Geschichte</th><th>n</th>${breit ? '<th>Quellen</th><th>zuletzt</th><th style="text-align:left">Länder, Stellen</th>' : ''}</tr></thead><tbody>` + liste.map((g) => {
    const chips = [...(g.positionen || []).map((p) => `<span class="chip mein">${esc(p.ticker)}</span>`), ...(g.ticker || []).filter((t) => !(g.positionen || []).some((p) => p.ticker === t)).slice(0, 3).map((t) => `<span class="chip">${esc(t)}</span>`)].join('');
    const reak = (g.reaktion || [])[0];
    const status = g.bestaetigt ? '' : '<span class="chip warn" data-t="Nur Squawk, noch nicht von einer Originalquelle oder zweiten Quelle bestätigt">unbest.</span>';
    const link = sicher(g.meldungen?.[0]?.link);
    return `<tr data-markt="s${g.id}" class="${g.eil ? 'eil' : ''}" data-t="${esc(NEWS_TYP[g.ereignis] || '')} · zuerst ${zeitKurz(g.erstes)} · ${g.anzahl} Meldungen aus ${(g.quellen || []).length} Quellen${reak ? ` · Marktreaktion ${esc(reak.markt)} ${vz(reak.veraenderung, 2)} % (${f(reak.sigma)} σ)` : ''}">
      <td class="z grau">${zeitKurz(g.erstes)}</td>${scoreZelle(g.score)}
      <td class="txt">${g.eil ? '<i class="led"></i>' : ''}${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(g.titel)}</a>` : esc(g.titel)} <span class="typ">${esc(NEWS_TYP[g.ereignis] || '')}</span>${status}${reak ? `<span class="chip ${kl(reak.veraenderung)}">${esc(reak.markt)} ${vz(reak.veraenderung, 1)}%</span>` : ''}${chips}</td>
      <td class="z grau">${g.anzahl}</td>${breit ? `<td class="z">${(g.quellen || []).length}</td><td class="z grau">${vorMin(g.letztes)}</td><td class="txt grau" style="text-align:left">${esc([...(g.laender || []), ...(g.stellen || [])].slice(0, 5).join(', '))}</td>` : ''}</tr>`;
  }).join('') + '</tbody></table>';
}

// ---------- Brennpunkte: Klick öffnet alle Nachrichten dazu ----------
// Zuordnung von Newsfeed-Geschichten über die Suchbegriffe des Brennpunkts: ein Wort, das nur bei
// diesem Brennpunkt vorkommt (z. B. Hormuz, Houthi, Taiwan), oder zwei seiner Wörter zusammen.
const BP_ALLGEMEIN = new Set(['strait', 'straße', 'sea', 'meer', 'rotes', 'red', 'south', 'north', 'schiffe', 'krieg', 'konflikt', 'rakete', 'canal', 'ships', 'shipping', 'attack', 'military', 'missile', 'strike', 'tension', 'ceasefire', 'peninsula', 'tanker']);
let bpAnsichten = null;
function bpWoerter(p) {
  return [...new Set((p.suchbegriffe || []).join(' ').split(/[\s-]+/).map((w) => w.toLowerCase()).filter((w) => w.length >= 4 && !BP_ALLGEMEIN.has(w)))];
}
function bpRegel(punkte) {
  const zahl = {};
  punkte.forEach((p) => bpWoerter(p).forEach((w) => { zahl[w] = (zahl[w] || 0) + 1; }));
  return (p) => {
    const woerter = bpWoerter(p), eigen = woerter.filter((w) => zahl[w] === 1);
    const re = (w) => new RegExp('(^|[^\\p{L}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
    const ganz = (p.suchbegriffe || []).map((b) => re(b));
    return (g) => {
      const text = [g.titel, ...(g.meldungen || []).slice(0, 5).map((m) => m.titel), ...(g.laender || []), ...(g.stellen || [])].join(' · ');
      if (ganz.some((x) => x.test(text)) || eigen.some((w) => re(w).test(text))) return true;
      return woerter.filter((w) => re(w).test(text)).length >= 2;
    };
  };
}
function bpInhalt(p, passt) {
  return async (el) => {
    const g = await holen(GES_URL);
    const geschichten = (g.alle || []).filter(passt);
    const meld = (p.meldungen || []).slice().sort((a, b) => new Date(b.zeit) - new Date(a.zeit));
    const reak = (p.reaktion || []).map((x) => `<span class="chip ${kl(x.tag)}" data-t="Woche ${vz(x.woche, 1)} %">${esc(x.name)} ${vz(x.tag, 1)}%</span>`).join('');
    const eng = (p.engstellen || []).map((x) => `<span class="chip ${kl(x.veraenderung)}" data-t="Durchfahrten je Tag gegen Vorjahr, Stand ${datum(x.stand)}">${esc(x.name)} ${vz(x.veraenderung, 0)}% Verkehr</span>`).join('');
    el.innerHTML = `<div class="bp-kopf">${p.stufe >= 2 ? '<i class="led rot"></i>' : p.stufe === 1 ? '<i class="led gelb"></i>' : ''}<b>${esc(p.name)}</b> <span class="grau">${esc(p.beschreibung || '')}</span>
        <span class="bp-chips">${reak}${eng}${(p.betroffen || []).map((t) => `<span class="chip mein">${esc(t.ticker || t)}</span>`).join('')}</span></div>
      <div class="bp-teile">
        <div><div class="bp-titel">Im Newsfeed · ${geschichten.length} Geschichten, 24 Std.</div>${geschichtenTabelle(geschichten, 'Keine Geschichte im Newsfeed passt zu den Suchbegriffen.', false)}</div>
        <div><div class="bp-titel">Meldungen zum Brennpunkt · ${p.relevant24} relevant in 24 Std.</div>${meld.length ? `<table class="liste"><thead><tr><th>Zeit</th><th>Quelle</th><th>Meldung</th><th data-t="Ähnlichkeit zum Brennpunkt (Sprachmodell)">Rel.</th></tr></thead><tbody>` +
          meld.map((m) => { const l = sicher(m.link); return `<tr><td class="z grau">${zeitKurz(m.zeit)}</td><td class="grau bp-quelle">${esc(m.quelle || '')}</td><td class="txt">${m.eskalation ? '<i class="led rot" data-t="Eskalations-Meldung"></i>' : ''}${l ? `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(m.titel)}</a>` : esc(m.titel)}${m.weitere ? ` <span class="grau">+${m.weitere}</span>` : ''}</td><td class="z grau">${f(m.relevanz * 100, 0)}</td></tr>`; }).join('') + '</tbody></table>' : '<div class="laedt" style="animation:none">Keine Meldungen.</div>'}</div>
      </div>`;
    return geschichten.length + ' im Newsfeed · ' + meld.length + ' Meldungen';
  };
}

let livestreamWahl = (() => { try { return localStorage.getItem('terminalStream'); } catch { return null; } })();
let tickerFilter = 'alle';
const TICKER_FILTER = [['alle', 'Alle'], ['eil', 'Eil'], ['offiziell', 'Offiziell'], ['firmen', 'Firmen'], ['meine', 'Meine']];
function tickerPasst(m, f0) {
  if (f0 === 'eil') return m.eil || (m.story_score >= 50);
  if (f0 === 'offiziell') return m.stufe === 1;
  if (f0 === 'firmen') return (m.ticker || []).length > 0;
  if (f0 === 'meine') return (m.positionen || []).length > 0;
  return true;
}

BILDSCHIRME.NWS = {
  name: 'News & Live',
  reihen: '1fr 1fr 1fr',
  quellen: [['Newsfeed', 'SEC, Fed, EZB, BLS, Weißes Haus, Pressedienste, Squawk, Telegram'], ['YouTube', 'Livestreams, eingebettet über youtube-nocookie.com'], ['Google News', 'Weltlage']],
  async leiste(el) {
    const [g, l] = await Promise.all([holen(GES_URL), holen('/api/livestreams').catch(() => ({ kanaele: [] }))]);
    const quellen = g.quellen || [];
    const ok = quellen.filter((q) => !q.fehler_serie).length;
    const kacheln = [
      ['markt', 'Markt bewegend', (g.markt || []).length, '24 Std., ab 30 Punkten'],
      ['eil', 'Eilmeldungen', (g.markt || []).filter((x) => x.eil).length, '24 Std.'],
      ['meine', 'Meine Positionen', (g.meine || []).length, 'Geschichten mit eigenen Werten'],
      ['reaktion', 'Mit Marktreaktion', (g.alle || []).filter((x) => (x.reaktion || []).length).length, 'Sprung über 3 σ'],
      ['alle', 'Alle Geschichten', (g.alle || []).length, 'ohne Ausgefiltertes'],
      ['streams', 'Livestreams', (l.kanaele || []).filter((k) => k.live).length + '/' + (l.kanaele || []).length, 'senden gerade'],
      ['quellen', 'Quellen ok', ok + '/' + quellen.length, quellen.length - ok ? (quellen.length - ok) + ' mit Fehlern' : 'alle erreichbar'],
    ];
    el.style.gridTemplateColumns = `repeat(${kacheln.length}, 1fr)`;
    el.innerHTML = kacheln.map(([k, n, w, u]) => `<div class="kz kz-einfach" data-ansicht="${k}" data-t="Klick: ${n} als eigene Ansicht"><div class="n"><span>${n}</span><small>↗</small></div><div class="gross">${w}</div><div class="dif">${u}</div></div>`).join('');
  },
  leisteGruppe: 'geschichten',
  ansichten: {
    markt: { titel: 'Markt bewegend', async laden(el) { const g = await holen(GES_URL); el.innerHTML = geschichtenTabelle(g.markt || [], 'Keine markt-bewegende Geschichte.', true); return (g.markt || []).length + ' Geschichten, 24 Std.'; } },
    eil: { titel: 'Eilmeldungen', async laden(el) { const g = await holen(GES_URL); const l = (g.markt || []).filter((x) => x.eil); el.innerHTML = geschichtenTabelle(l, 'Keine Eilmeldung in 24 Stunden.', true); return l.length + ' Eilmeldungen'; } },
    meine: { titel: 'Meine Positionen', async laden(el) { const g = await holen(GES_URL); el.innerHTML = geschichtenTabelle(g.meine || [], 'Nichts zu eigenen Werten.', true); return (g.meine || []).length + ' Geschichten'; } },
    reaktion: { titel: 'Mit Marktreaktion', async laden(el) { const g = await holen(GES_URL); const l = (g.alle || []).filter((x) => (x.reaktion || []).length); el.innerHTML = geschichtenTabelle(l, 'Keine Geschichte mit Marktreaktion.', true); return l.length + ' Geschichten'; } },
    alle: { titel: 'Alle Geschichten', async laden(el) { const g = await holen(GES_URL); el.innerHTML = geschichtenTabelle(g.alle || [], 'Keine Geschichten.', true); return (g.alle || []).length + ' Geschichten'; } },
    streams: { titel: 'Livestreams', async laden(el) {
      const k = (await holen('/api/livestreams')).kanaele || [];
      el.innerHTML = `<table><thead><tr><th>Sender</th><th>Art</th><th>Status</th><th style="text-align:left">Sendung</th><th></th></tr></thead><tbody>` + k.map((x) => `<tr><td>${x.live ? '<i class="led"></i>' : ''}${esc(x.name)}</td><td class="grau">${esc(x.art)}</td><td class="${x.live ? 'plus' : 'grau'}">${x.live ? 'live' : x.fehler ? 'nicht erreichbar' : 'sendet nicht'}</td><td class="txt" style="text-align:left">${esc(x.titel || '')}</td><td>${x.live ? `<button class="zu" data-stream="${x.id}">ansehen</button> <a class="grau" href="https://www.youtube.com/watch?v=${encodeURIComponent(x.video)}" target="_blank" rel="noopener">YouTube ↗</a>` : ''}</td></tr>`).join('') + '</tbody></table>';
      el.onclick = (e) => { const b = e.target.closest('[data-stream]'); if (!b) return; livestreamWahl = b.dataset.stream; try { localStorage.setItem('terminalStream', livestreamWahl); } catch {} grossSchliessen(); const i = BILDSCHIRME.NWS.fenster.findIndex((f0) => f0.k === 'TV'); fensterLaden(BILDSCHIRME.NWS.fenster[i], $(`#raster .fenster[data-i="${i}"]`)); };
      return k.filter((x) => x.live).length + ' senden gerade';
    } },
    quellen: { titel: 'Quellen', async laden(el) {
      const q = (await holen(GES_URL)).quellen || [];
      el.innerHTML = `<table><thead><tr><th>Quelle</th><th>zuletzt neu</th><th>neu heute</th><th>zuletzt ok</th><th>Fehler in Folge</th><th style="text-align:left">letzter Fehler</th></tr></thead><tbody>` +
        q.map((x) => `<tr><td>${x.fehler_serie ? '<i class="led rot"></i>' : '<i class="led"></i>'}${esc(x.name)}</td><td class="z">${x.letzte_neue ? vorMin(x.letzte_neue) : '–'}</td><td class="z">${x.neue_heute ?? 0}</td><td class="z grau">${x.letzter_ok ? zeitKurz(x.letzter_ok) : '–'}</td><td class="z ${x.fehler_serie ? 'minus' : ''}">${x.fehler_serie || 0}</td><td class="txt grau" style="text-align:left">${esc(x.fehler_text || '')}</td></tr>`).join('') + '</tbody></table>';
      return q.length + ' Quellen';
    } },
  },
  fenster: [
    { k: 'TV', titel: 'Livestream', s: 5, reihe: 2, gruppen: ['reden'], bleibt: true, ziel: 'news',
      html: '<div class="kanaele"></div><div class="player"></div>',
      async laden(el) {
        const d = await holen('/api/livestreams');
        const k = d.kanaele || [];
        const live = k.filter((x) => x.live && x.einbettbar);
        if (!k.find((x) => x.id === livestreamWahl && x.live)) livestreamWahl = live[0]?.id || null;
        const zeichnen = () => {
          $('.kanaele', el).innerHTML = k.map((x) => `<button class="kanal ${x.id === livestreamWahl ? 'an' : ''}" data-id="${x.id}" ${x.live ? '' : 'disabled'} data-t="${esc(x.live ? x.titel : x.name + ': sendet gerade nicht')}">${x.live ? '<i class="led"></i>' : ''}${esc(x.name)}</button>`).join('');
          const w = k.find((x) => x.id === livestreamWahl);
          if (w) $('.kanaele', el).innerHTML += `<a class="extern" href="https://www.youtube.com/watch?v=${encodeURIComponent(w.video)}" target="_blank" rel="noopener" title="Falls der Player hier nicht lädt">auf YouTube ↗</a>`;
          $('.player', el).innerHTML = w
            ? `<button class="start" data-video="${w.video}"><span>▶</span><b>${esc(w.name)}</b><small>${esc(w.titel)}</small><em>Abspielen (lädt den YouTube-Player)</em></button>`
            : '<div class="laedt" style="animation:none">Gerade sendet keiner der Kanäle live.</div>';
        };
        zeichnen();
        el.onclick = (e) => {
          const b = e.target.closest('.kanal');
          if (b && !b.disabled) { livestreamWahl = b.dataset.id; try { localStorage.setItem('terminalStream', livestreamWahl); } catch {} zeichnen(); return; }
          const s0 = e.target.closest('.start');
          if (s0) $('.player', el).innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(s0.dataset.video)}?autoplay=1&rel=0" title="Livestream" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
        };
        return live.length + ' live · Shift+Klick = groß';
      } },
    { k: 'TICK', titel: 'Live-Ticker', s: 4, reihe: 3, gruppen: ['geschichten'], takt: 20, urls: [LIVE_URL], ziel: 'news',
      html: '<div class="filter"></div><div class="ticker-liste"></div>',
      async laden(el) {
        const d = await holen(LIVE_URL);
        const m = d.meldungen || [];
        $('.filter', el).innerHTML = TICKER_FILTER.map(([k, n]) => `<button class="${k === tickerFilter ? 'an' : ''}" data-f="${k}">${n}</button>`).join('');
        const zeichnen = () => {
          const zeilen = m.filter((x) => tickerPasst(x, tickerFilter)).slice(0, 200);
          $('.ticker-liste', el).innerHTML = zeilen.map((x) => {
            const fett = x.eil || x.story_score >= 70;
            const link = sicher(x.link);
            return `<div class="tz ${fett ? 'fett' : ''}" ${x.story ? `data-markt="s${x.story}"` : ''}>
              <span class="z">${zeitKurz(x.zeit)}</span><span class="q stufe${x.stufe}" data-t="${esc(x.quelle)} · Stufe ${x.stufe} (1 = Originalquelle, 2 = Squawk, 3 = Medien)">${esc(x.quelle.replace(/^Google News \((.*)\)$/, '$1').replace('Telegram ', ''))}</span>
              <span class="t">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(x.titel)}</a>` : esc(x.titel)}${(x.positionen || []).map((p) => ` <span class="chip mein">${esc(p.ticker || p)}</span>`).join('')}${x.story_anzahl > 1 ? ` <span class="grau">· ${x.story_anzahl}</span>` : ''}</span></div>`;
          }).join('') || '<div class="laedt" style="animation:none">Keine Meldungen für diesen Filter.</div>';
        };
        zeichnen();
        $('.filter', el).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; tickerFilter = b.dataset.f; $('.filter', el).querySelectorAll('button').forEach((x) => x.classList.toggle('an', x === b)); zeichnen(); };
        return m.length + ' Meldungen, 12 Std. · alle 20 s';
      },
      gross: tickGross },
    { k: 'NEWS', titel: 'Markt bewegend', s: 3, gruppen: ['geschichten'], ziel: 'news',
      async laden(el) { const g = await holen(GES_URL); el.innerHTML = geschichtenTabelle((g.markt || []).slice(0, 40), 'Keine markt-bewegende Geschichte in 24 Stunden.'); return '24 Std., ab 30 Pkt.'; },
      gross: newsGross('markt') },
    { k: 'NEWS', titel: 'Meine Positionen', s: 3, gruppen: ['geschichten'], ziel: 'news',
      async laden(el) { const g = await holen(GES_URL); el.innerHTML = geschichtenTabelle((g.meine || []).slice(0, 40), 'Nichts zu Depot, Watchlist oder Thesen in 24 Stunden.'); return 'Depot, Watchlist, Thesen'; },
      gross: newsGross('meine') },
    { k: 'REDE', titel: 'Reden &amp; Zitate', s: 3, gruppen: ['reden'], ziel: 'news',
      async laden(el) {
        const d = await holen('/api/zitate');
        const a = (d.auftritte || []).filter((x) => x.kategorie !== 'Sonstige').slice(0, 30);
        el.innerHTML = a.length ? `<div class="reden">${a.map((x) => {
          const z = x.zitate.at(-1) || {}; const link = sicher(z.link);
          return `<div class="rede"><div class="k">${x.live ? '<i class="led"></i><b class="plus">Live</b>' : `<span class="grau">${zeitKurz(x.ende || x.start)}</span>`}<b>${esc(x.wer)}</b><span class="typ">${esc(x.kategorie)}</span><span class="grau">${x.zitate.length}</span></div>
            <p>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">„${esc(z.text)}“</a>` : `„${esc(z.text)}“`}</p></div>`;
        }).join('')}</div>` : '<div class="laedt" style="animation:none">Keine Auftritte.</div>';
        return a.filter((x) => x.live).length + ' live';
      },
      gross: redeGross },
    { k: 'WK', titel: 'Brennpunkte', s: 2, gruppen: ['welt', 'geschichten'], ziel: 'weltkarte', html: '<table></table>',
      async laden(el) {
        const p = ((await holen('/api/karte/geopolitik')).punkte || []).slice().sort((a, b) => b.relevant24 - a.relevant24);
        const regel = bpRegel(p);
        bpAnsichten = Object.fromEntries(p.map((x, i) => ['bp' + i, { titel: x.name, laden: bpInhalt(x, regel(x)) }]));
        $('table', el).innerHTML = `<thead><tr><th>Ort</th><th data-t="Relevante Meldungen in 24 Stunden">24 h</th></tr></thead><tbody>` +
          p.map((x, i) => `<tr class="klickbar" data-brennpunkt="bp${i}" data-t="${esc(x.beschreibung)} · Klick: alle Nachrichten dazu"><td>${x.stufe >= 2 ? '<i class="led rot"></i>' : x.stufe === 1 ? '<i class="led gelb"></i>' : ''}${esc(x.name)}</td><td class="z" style="background:${x.stufe >= 2 ? zellFarbe(-1, 1) : x.stufe === 1 ? zellFarbe(-.5, 1) : 'transparent'}">${x.relevant24}</td></tr>`).join('') + '</tbody>';
        return p.filter((x) => x.stufe >= 1).length + ' mit Warnung';
      },
      gross: brennGross },
    { k: 'STATUS', titel: 'Quellen', s: 3, gruppen: ['geschichten'], ziel: 'status', html: '<table></table>',
      async laden(el) {
        const [g, lu] = await Promise.all([holen(GES_URL), holen('/api/nachrichten/luecken').catch(() => ({}))]);
        const q = (g.quellen || []).slice().sort((a, b) => (b.fehler_serie || 0) - (a.fehler_serie || 0) || new Date(b.letzte_neue || 0) - new Date(a.letzte_neue || 0));
        const luecken = [...(lu.markt || []), ...(lu.werte || [])].slice(0, 4);
        $('table', el).innerHTML = `<thead><tr><th>Quelle</th><th>zuletzt neu</th><th>heute</th></tr></thead><tbody>` +
          q.map((x) => `<tr data-t="${esc(x.fehler_text || 'zuletzt abgefragt ' + (x.letzter_versuch ? zeitKurz(x.letzter_versuch) : '–'))}"><td>${x.fehler_serie ? '<i class="led rot"></i>' : ''}${esc(x.name)}</td><td class="z grau">${x.letzte_neue ? vorMin(x.letzte_neue) : '–'}</td><td class="z">${x.neue_heute ?? 0}</td></tr>`).join('') +
          (luecken.length ? `<tr class="gruppe"><td colspan="3">Bewegung ohne erkannten Grund</td></tr>` + luecken.map((x) => `<tr><td>${esc(x.wert || x.index || '')}</td><td class="z grau">${datum(x.datum)}</td><td class="z ${kl(x.veraenderung)}">${vz(x.veraenderung)}%</td></tr>`).join('') : '') + '</tbody>';
        return q.length + ' Quellen';
      },
      gross: quellenGross },
  ],
};

// ---------- Bildschirm VOL: Volatilität, Gamma, nächster Tag ----------
let volTicker = (() => { try { return localStorage.getItem('terminalVol') || 'SPY'; } catch { return 'SPY'; } })();
const volUrl = {
  flaeche: () => '/api/volaflaeche?ticker=' + encodeURIComponent(volTicker),
  gamma: () => '/api/gamma?ticker=' + encodeURIComponent(volTicker) + '&modus=monat',
  schw: () => '/api/schwankung?ticker=' + encodeURIComponent(volTicker),
  morgen: () => '/api/morgen?ticker=' + encodeURIComponent(volTicker),
};
// Farbe für Volatilitäts-Werte: ruhig = gedämpft, hoch = kräftiges Rot
function ivFarbe(v, min, max) {
  if (v == null) return 'transparent';
  const s = Math.max(0, Math.min(1, (v - min) / ((max - min) || 1)));
  return `color-mix(in srgb, ${s >= .5 ? css('--verlust') : css('--feld')} ${Math.round(Math.abs(s - .5) * 2 * 60 + 8)}%, #101418)`;
}
const MON = (m) => m === 100 ? 'ATM' : (m > 100 ? '+' : '−') + Math.abs(m - 100) + '%';

function volWechseln(t) {
  if (!t) return;
  volTicker = t.toUpperCase();
  try { localStorage.setItem('terminalVol', volTicker); } catch {}
  bildLaden(true);
  if (document.querySelector('.gross-ansicht') && grossNeu) grossNeu();
}
// Knopfreihen für die große Ansicht: [[Name, [[Schlüssel, Text], …], aktiver Schlüssel, data-Attribut]]
function knopfLeiste(gruppen) {
  return `<div class="werkzeug">${gruppen.map(([n, wahl, an, attr]) => `<span class="wg"><span class="grau">${n}</span>${wahl.map(([k, t]) => `<button data-${attr}="${esc(k)}" class="${String(k) === String(an) ? 'an' : ''}">${t}</button>`).join('')}</span>`).join('')}</div>`;
}
// Feste Reihenfolge der Wert-Knöpfe: Neue Werte kommen hinten dazu, nichts springt beim Wählen
const VOL_BASIS = ['SPY', 'QQQ', 'IWM', 'DIA'];
let volListe = (() => { try { return JSON.parse(localStorage.getItem('terminalVolListe')) || []; } catch { return []; } })();
function volReihe(extra = []) {
  const neu = [...new Set([...VOL_BASIS, ...volListe, ...extra.filter(Boolean).map((t) => String(t).toUpperCase())])];
  while (neu.length > 12) { const i = neu.findIndex((t) => !VOL_BASIS.includes(t) && t !== volTicker); if (i < 0) break; neu.splice(i, 1); }
  volListe = neu;
  try { localStorage.setItem('terminalVolListe', JSON.stringify(neu)); } catch {}
  return neu;
}
function volWahlGruppe() {
  return ['Wert', volReihe([volTicker]).map((t) => [t, t]), volTicker, 'vol'];
}
// Auswahlmenü für den VOL-Wert: Indizes, eigene US-Werte, zuletzt angesehen, Suche (Ticker oder Name)
function volMenue(knopf, liste, waehlen = volWechseln, nurUs = true) {
  document.querySelector('.wm-menue')?.remove();
  const m = document.createElement('div');
  m.className = 'wm-menue';
  m.setAttribute('role', 'listbox');
  const r = knopf.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - 300) + 'px';
  m.style.top = (r.bottom + 4) + 'px';
  m.innerHTML = '<input class="wm-suche" placeholder="Ticker oder Name …" spellcheck="false" aria-label="Wert suchen"><div class="wm-liste"><div class="wm-leer grau">lädt …</div></div>';
  document.body.appendChild(m);
  const feld = $('.wm-suche', m), box = $('.wm-liste', m);
  feld.focus();
  let depot = [];
  const zeile = (t, n) => `<button class="wm-zeile${t === volTicker ? ' an' : ''}" data-wm="${esc(t)}" role="option"><b>${esc(t)}</b><span>${esc(n || '')}</span></button>`;
  const INDEX = { SPY: 'S&P 500', QQQ: 'Nasdaq 100', IWM: 'Russell 2000', DIA: 'Dow Jones' };
  const grund = () => {
    const eigene = new Set(depot.map(([t]) => t)), zuletzt = liste.filter((t) => !INDEX[t] && !eigene.has(t));
    return `<div class="wm-gruppe">Indizes</div>${Object.entries(INDEX).map(([t, n]) => zeile(t, n)).join('')}` +
    (depot.length ? `<div class="wm-gruppe">Meine US-Werte</div>${depot.map(([t, n]) => zeile(t, n)).join('')}` : '') +
    (zuletzt.length ? `<div class="wm-gruppe">Zuletzt angesehen</div>${zuletzt.map((t) => zeile(t, '')).join('')}` : '');
  };
  box.innerHTML = grund();
  holen('/api/portfolio').then((p) => {
    depot = (p.positionen || []).filter((x) => x.art === 'STOCK' && x.ticker && !x.ticker.includes('.')).map((x) => [x.ticker, x.name]);
    if (m.isConnected && feld.value.trim().length < 2) box.innerHTML = grund();
  }).catch(() => {});
  let uhr = null, nr = 0, enterNachSuche = false;
  feld.oninput = () => {
    const q = feld.value.trim();
    clearTimeout(uhr);
    if (q.length < 2) { box.innerHTML = grund(); return; }
    const ql = q.toLowerCase();
    const lokal = [...Object.entries(INDEX), ...depot].filter(([t, n]) => t.toLowerCase().startsWith(ql) || (n || '').toLowerCase().includes(ql));
    box.innerHTML = lokal.map(([t, n]) => zeile(t, n)).join('') + '<div class="wm-leer wm-sucht grau">sucht …</div>';
    const meine = ++nr;
    uhr = setTimeout(async () => {
      let tr = [];
      try { tr = (await fetch('/api/watchlist/suche?q=' + encodeURIComponent(q)).then((x) => x.json())).treffer || []; } catch {}
      if (meine !== nr) return;
      const schon = new Set(lokal.map(([t]) => t));
      const us = tr.filter((x) => !x.ticker.includes('.') && !schon.has(x.ticker));
      box.innerHTML = lokal.map(([t, n]) => zeile(t, n)).join('') + us.map((x) => zeile(x.ticker, x.name + (x.boerse ? ' · ' + x.boerse : ''))).join('') +
        (lokal.length || us.length ? '' : `<div class="wm-leer grau">Nichts gefunden. Enter übernimmt „${esc(q.toUpperCase())}“.</div>`) +
        '<div class="wm-leer grau">Optionen gibt es nur für US-Werte.</div>';
      if (enterNachSuche) { enterNachSuche = false; const t = box.querySelector('[data-wm]')?.dataset.wm || q; zu(); waehlen(t); }
    }, 250);
  };
  const zu = () => { m.remove(); document.removeEventListener('mousedown', aussen, true); };
  const aussen = (e) => { if (!m.contains(e.target) && e.target !== knopf) zu(); };
  document.addEventListener('mousedown', aussen, true);
  m.onclick = (e) => { const b = e.target.closest('[data-wm]'); if (b) { zu(); waehlen(b.dataset.wm); } };
  m.onkeydown = (e) => {
    const alle = [...m.querySelectorAll('[data-wm]')];
    const i = alle.indexOf(document.activeElement);
    if (e.key === 'Escape') { zu(); knopf.focus(); e.stopPropagation(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); (alle[i + 1] || alle[0])?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (i <= 0 ? feld : alle[i - 1]).focus(); }
    else if (e.key === 'Enter' && e.target === feld) {
      e.preventDefault();
      // Enter: erster Treffer; läuft die Suche noch, wird ihr erster Treffer genommen; ohne Treffer der getippte Ticker
      const q = feld.value.trim();
      if (q.length < 2 || !box.querySelector('.wm-sucht')) {
        const t = alle[0] && q ? alle[0].dataset.wm : q;
        if (t) { zu(); waehlen(t); }
      } else enterNachSuche = true;
    }
  };
}
// Taste W öffnet das Menü auf dem VOL-Bildschirm
document.addEventListener('keydown', (e) => {
  if ((e.key === 'w' || e.key === 'W') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input, textarea, select')) {
    const k = document.querySelector('.vol-wahl .wm-knopf');
    if (k && !document.querySelector('.wm-menue')) { e.preventDefault(); k.click(); }
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('.gross-ansicht [data-vol]');
  if (b) volWechseln(b.dataset.vol);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('.gross-ansicht .vol-eingabe')) volWechseln(e.target.value.trim());
});

// Gamma-Leiter: Strikes im Bereich ±bereich % in Stufen auf höchstens rund zeilen Zeilen
function gammaLeiter(d, bereich, zeilen = 30) {
  const roh = d.zeilen.filter((x) => Math.abs(x.strike / d.kurs - 1) <= bereich / 100);
  if (!roh.length) return '<div class="laedt" style="animation:none">Keine Strikes in diesem Bereich.</div>';
  const spanne = Math.max(...roh.map((x) => x.strike)) - Math.min(...roh.map((x) => x.strike));
  const stufe = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 250].find((w) => spanne / w <= zeilen) || 500;
  const vor = d.vor15?.zeilen || {}, vor60 = d.vor60?.zeilen || {}, eimer = new Map();
  for (const x of roh) {
    const k = Math.round(x.strike / stufe) * stufe;
    const e = eimer.get(k) || { strike: k, call: 0, put: 0, call_oi: 0, put_oi: 0, call_vol: 0, put_vol: 0, dn: null, dn60: null, inhalt: [] };
    e.call += x.call; e.put += x.put; e.call_oi += x.call_oi; e.put_oi += x.put_oi; e.call_vol += x.call_vol || 0; e.put_vol += x.put_vol || 0; e.inhalt.push(x.strike);
    const v = vor[x.strike.toFixed(1)] || vor[String(x.strike)], v6 = vor60[x.strike.toFixed(1)] || vor60[String(x.strike)];
    if (v) e.dn = (e.dn || 0) + (x.call - x.put) - (v[0] - v[1]);
    if (v6) e.dn60 = (e.dn60 || 0) + (x.call - x.put) - (v6[0] - v6[1]);
    eimer.set(k, e);
  }
  const z = [...eimer.values()].sort((a, b) => b.strike - a.strike);
  const m = Math.max(...z.map((x) => Math.max(x.call, x.put))) || 1;
  const naechstZu = (w) => w == null ? null : z.reduce((a, b) => Math.abs(b.strike - w) < Math.abs(a.strike - w) ? b : a, z[0]);
  const ku = naechstZu(d.kurs), cw = naechstZu(d.call_wall), pw = naechstZu(d.put_wall), fl = naechstZu(d.flip);
  const mit60 = zeilen > 30;
  return `<div class="leiter${mit60 ? ' breit' : ''}"><div class="lk"><span>Call-Gamma</span><span>Strike</span><span>Put-Gamma</span><span data-t="Veränderung des Netto-Gammas (Calls minus Puts) in 15 Minuten, Mio. $">15 Min.</span>${mit60 ? '<span data-t="Veränderung in 60 Minuten, Mio. $">1 Std.</span><span data-t="Volumen heute Calls / Puts">Volumen</span>' : ''}</div>` +
    z.map((x) => {
      const marke = [x === cw ? 'CW' : '', x === pw ? 'PW' : '', x === fl ? 'Flip' : ''].filter(Boolean).join(' ');
      return `<div class="lz ${x === ku ? 'kurs' : ''}" data-t="Strike ${f(Math.min(...x.inhalt), 1)}–${f(Math.max(...x.inhalt), 1)} · Call-Gamma ${f(x.call / 1e6, 0)} Mio. $ · Put-Gamma ${f(x.put / 1e6, 0)} Mio. $ · offen ${f(x.call_oi, 0)} Calls / ${f(x.put_oi, 0)} Puts · Volumen ${f(x.call_vol, 0)} / ${f(x.put_vol, 0)}">
        <span class="bal l"><i style="width:${x.call / m * 100}%"></i></span><span class="st">${f(x.strike, stufe % 1 ? 1 : 0)}${marke ? `<em>${marke}</em>` : ''}</span><span class="bal r"><i style="width:${x.put / m * 100}%"></i></span><span class="z ${kl(x.dn)}">${x.dn == null ? '' : vz(x.dn / 1e6, 0)}</span>${mit60 ? `<span class="z ${kl(x.dn60)}">${x.dn60 == null ? '' : vz(x.dn60 / 1e6, 0)}</span><span class="z grau">${f(x.call_vol / 1000, 0)}k / ${f(x.put_vol / 1000, 0)}k</span>` : ''}</div>`;
    }).join('') + '</div>';
}
let gxModus = 'monat', gxBereich = 5;
// Große Gamma-Ansicht (VOL mit Wertwahl, POSI fest für SPY bzw. QQQ)
function gammaGross(tickerVon, mitWahl) {
  return async (el) => {
    const t = tickerVon();
      const d = await holen('/api/gamma?ticker=' + encodeURIComponent(t) + '&modus=' + gxModus);
      if (!d.zeilen?.length) throw new Error('keine Optionsdaten für ' + t);
      const h = d.heute || {};
      el.innerHTML = knopfLeiste([...(mitWahl ? [volWahlGruppe()] : []), ['Verfälle', [['0dte', 'nächster'], ['woche', '1 Woche'], ['monat', '1 Monat'], ['quartal', '3 Monate']], gxModus, 'gx-modus'], ['Bereich', [[2, '±2 %'], [5, '±5 %'], [10, '±10 %'], [15, '±15 %']], gxBereich, 'gx-bereich']]) +
        zahlen([['Kurs', f(d.kurs, 2)], ['Netto-Gamma', `<span class="${kl(d.netto)}">${vz(d.netto / 1e9, 2)} Mrd.</span>`], ['Flip', f(d.flip, 1)], ['Call Wall', f(d.call_wall, 0)], ['Put Wall', f(d.put_wall, 0)],
          ['Call-Vol./OI über Kurs', f(h.call_vol_ueber / (h.call_oi_ueber || 1) * 100, 0) + ' %'], ['Put-Vol./OI unter Kurs', f(h.put_vol_unter / (h.put_oi_unter || 1) * 100, 0) + ' %'], ['Verfälle', d.verfaelle.length], ['Kontrakte', f(d.optionen, 0)]]) +
        `<div class="gx-gross"><div>${gammaLeiter(d, gxBereich, 46)}</div><div class="gx-rechts"><div class="bp-titel">Netto-Gamma, wenn der Kurs woanders stünde (Mrd. $ je 1 %)</div><svg class="voll gx-profil"></svg><div class="vf-achse gx-achse"></div>
          <div class="bp-titel">So liest man es</div><div class="mo-satz grau">Mint links: Gamma aus Calls, Rot rechts: aus Puts (übliche Annahme: Händler long Calls, short Puts). Über dem Flip bremsen Absicherungen Bewegungen, darunter verstärken sie. Call Wall = größtes Call-Gamma, Put Wall = größtes Put-Gamma. Verfälle: ${d.verfaelle.slice(0, 6).map(datum).join(', ')}${d.verfaelle.length > 6 ? ' …' : ''}</div></div></div>`;
      const svg = $('.gx-profil', el), pr = d.profil || [], B = 300, H = 100;
      if (pr.length > 1) {
        const xs = pr.map((p) => p[0]), ys = pr.map((p) => p[1] / 1e9);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), yMax = Math.max(...ys.map(Math.abs)) || 1;
        const X = (v) => (v - x0) / (x1 - x0) * B, Y = (v) => H / 2 - v / yMax * (H / 2 - 4);
        svg.setAttribute('viewBox', `0 0 ${B} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
        const lp = pr.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1] / 1e9).toFixed(1)).join('');
        svg.innerHTML = `<line x1="0" x2="${B}" y1="${H / 2}" y2="${H / 2}" stroke="#2a3036" vector-effect="non-scaling-stroke"/>
          <path d="${lp}L${B} ${H / 2}L0 ${H / 2}Z" fill="${css('--feld')}" opacity=".12"/><path d="${lp}" fill="none" stroke="${css('--text')}" vector-effect="non-scaling-stroke"/>
          <line x1="${X(d.kurs)}" x2="${X(d.kurs)}" y1="0" y2="${H}" stroke="${css('--gewinn')}" vector-effect="non-scaling-stroke"/>
          ${d.flip ? `<line x1="${X(d.flip)}" x2="${X(d.flip)}" y1="0" y2="${H}" stroke="${css('--feld')}" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/>` : ''}`;
        $('.gx-achse', el).innerHTML = [0, .25, .5, .75, 1].map((q) => `<span>${f(x0 + (x1 - x0) * q, 0)}</span>`).join('');
        svg.onmousemove = (e) => { const r = svg.getBoundingClientRect(); const i = Math.max(0, Math.min(pr.length - 1, Math.round((e.clientX - r.left) / r.width * (pr.length - 1)))); zeig(e, `Kurs ${f(pr[i][0], 1)} (${vz((pr[i][0] / d.kurs - 1) * 100, 1)} %) · Netto-Gamma ${vz(pr[i][1] / 1e9, 2)} Mrd. $`); };
        svg.onmouseleave = () => { tip.style.display = 'none'; };
      }
      el.querySelectorAll('[data-gx-modus]').forEach((b) => { b.onclick = () => { gxModus = b.dataset.gxModus; grossNeu(); }; });
      el.querySelectorAll('[data-gx-bereich]').forEach((b) => { b.onclick = () => { gxBereich = +b.dataset.gxBereich; grossNeu(); }; });
      return (d.live ? 'live ' : '') + uhrzeit(d.zeit) + ' · ' + t;
  };
}


// 3D-Fläche auf einer Zeichenfläche: Ziehen dreht, Mausrad zoomt, Darüberfahren zeigt den Punkt
function flaeche3d(canvas, d, vergleich) {
  const T = d.tage.length, M = d.moneyness.length;
  const alle = d.iv.flat().filter((x) => x != null).sort((a, b) => a - b);
  const lo = alle[0], hi = alle.at(-1), fLo = alle[Math.floor(alle.length * .05)], fHi = alle[Math.floor(alle.length * .95)];
  const stufen = [[44, 74, 68], [111, 143, 132], [217, 131, 122]];
  const farbe = (v, dunkel) => {
    const s = Math.max(0, Math.min(1, (v - fLo) / ((fHi - fLo) || 1))) * 2;
    const [a, b] = s <= 1 ? [stufen[0], stufen[1]] : [stufen[1], stufen[2]]; const t = s <= 1 ? s : s - 1;
    return `rgb(${a.map((c, i) => Math.round((c + (b[i] - c) * t) * dunkel)).join(',')})`;
  };
  const lt = d.tage.map((t) => Math.log(t)), lmin = lt[0], lmax = lt.at(-1);
  const pt = (i, j, v) => [(j / (M - 1)) * 2 - 1, ((v - lo) / ((hi - lo) || 1)) * 1.1 - 0.55, ((lt[i] - lmin) / ((lmax - lmin) || 1)) * 2 - 1];
  let gier = -0.65, nick = 0.5, zoom = 1, punkte = [];
  const ctx = canvas.getContext('2d');
  function proj([x, y, z], W, H) {
    const cg = Math.cos(gier), sg = Math.sin(gier), cn = Math.cos(nick), sn = Math.sin(nick);
    const x1 = x * cg - z * sg, z1 = x * sg + z * cg;
    const y2 = y * cn - z1 * sn, z2 = y * sn + z1 * cn;
    const k = Math.min(W, H) * 0.33 * zoom / (1 - z2 * 0.15);   // größeres z2 = näher am Betrachter
    return [W / 2 + x1 * k, H * 0.47 - y2 * k, z2];
  }
  function zeichne() {
    const dpr = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // Achsen-Kasten: hintere Wände und Boden mit Raster, vorne die beschrifteten Achsen
    const linie = (a, b, farbe, breite = 1, strich) => { const p1 = proj(a, W, H), p2 = proj(b, W, H); ctx.strokeStyle = farbe; ctx.lineWidth = breite; ctx.setLineDash(strich || []); ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke(); ctx.setLineDash([]); };
    const fx = proj([-1, 0, 0], W, H)[2] < proj([1, 0, 0], W, H)[2] ? -1 : 1;   // hintere x-Seite
    const fz = proj([0, 0, -1], W, H)[2] < proj([0, 0, 1], W, H)[2] ? -1 : 1;   // hintere z-Seite
    const yv = (v) => ((v - lo) / ((hi - lo) || 1)) * 1.1 - 0.55;
    const zt = (i) => ((lt[i] - lmin) / ((lmax - lmin) || 1)) * 2 - 1;
    const xm = (j) => (j / (M - 1)) * 2 - 1;
    const ivTicks = schritte(lo, hi, 5);
    for (const v of ivTicks) { linie([-1, yv(v), fz], [1, yv(v), fz], '#1d2428'); linie([fx, yv(v), -1], [fx, yv(v), 1], '#1d2428'); }
    for (let j = 0; j < M; j += 2) { linie([xm(j), -0.55, -1], [xm(j), -0.55, 1], '#161c20'); linie([xm(j), -0.55, fz], [xm(j), 0.55, fz], '#161c20'); }
    for (let i = 0; i < T; i++) { linie([-1, -0.55, zt(i)], [1, -0.55, zt(i)], '#161c20'); linie([fx, -0.55, zt(i)], [fx, 0.55, zt(i)], '#161c20'); }
    const ax = '#6d8078';
    linie([-1, -0.55, -fz], [1, -0.55, -fz], ax, 1.5);           // Strike-Achse vorne
    linie([-fx, -0.55, -1], [-fx, -0.55, 1], ax, 1.5);           // Laufzeit-Achse vorne
    linie([fx, -0.55, -fz], [fx, 0.55, -fz], ax, 1.5);           // IV-Achse senkrecht
    const atm = d.moneyness.indexOf(100);
    if (atm >= 0) linie([xm(atm), -0.55, -1], [xm(atm), -0.55, 1], '#8fb0a2', 1, [4, 3]);
    const quads = [];
    for (let i = 0; i < T - 1; i++) for (let j = 0; j < M - 1; j++) {
      const v = [d.iv[i][j], d.iv[i][j + 1], d.iv[i + 1][j + 1], d.iv[i + 1][j]];
      if (v.some((x) => x == null)) continue;
      const ecken = [pt(i, j, v[0]), pt(i, j + 1, v[1]), pt(i + 1, j + 1, v[2]), pt(i + 1, j, v[3])].map((q) => proj(q, W, H));
      const gesch = [d.geschaetzt?.[i]?.[j], d.geschaetzt?.[i + 1]?.[j + 1]].some((g) => g === true);
      quads.push({ ecken, z: ecken.reduce((s, e) => s + e[2], 0) / 4, v: (v[0] + v[1] + v[2] + v[3]) / 4, gesch });
    }
    quads.sort((a, b) => a.z - b.z);   // hinten zuerst malen
    for (const q of quads) {
      ctx.beginPath(); q.ecken.forEach((e, k) => (k ? ctx.lineTo(e[0], e[1]) : ctx.moveTo(e[0], e[1]))); ctx.closePath();
      ctx.fillStyle = farbe(q.v, q.gesch ? 0.55 : 1); ctx.fill();
      ctx.strokeStyle = 'rgba(5,6,7,.45)'; ctx.stroke();
    }
    // Vergleichsfläche als Drahtgitter
    if (vergleich) {
      ctx.strokeStyle = 'rgba(228,231,234,.55)'; ctx.lineWidth = 0.8;
      for (let i = 0; i < T; i++) { ctx.beginPath(); let an = false; for (let j = 0; j < M; j++) { const v = vergleich[i]?.[j]; if (v == null) { an = false; continue; } const p = proj(pt(i, j, v), W, H); an ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); an = true; } ctx.stroke(); }
      for (let j = 0; j < M; j += 2) { ctx.beginPath(); let an = false; for (let i = 0; i < T; i++) { const v = vergleich[i]?.[j]; if (v == null) { an = false; continue; } const p = proj(pt(i, j, v), W, H); an ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); an = true; } ctx.stroke(); }
    }
    // Beschriftung an den vorderen Achsen
    const text = (q, t, farbe = '#b7c9c1', schrift = '11px "Space Mono", monospace') => { const p = proj(q, W, H); ctx.font = schrift; ctx.fillStyle = farbe; const w = ctx.measureText(t).width; ctx.fillText(t, p[0] - w / 2, p[1] + 4); };
    for (let j = 0; j < M; j += 2) text([xm(j), -0.55, -fz * 1.13], MON(d.moneyness[j]));
    for (let i = 0; i < T; i++) if (i % 2 === 0 || i === T - 1) text([-fx * 1.16, -0.55, zt(i)], d.tage[i] + ' T.');
    for (const v of ivTicks) text([fx * 1.12, yv(v), -fz * 1.12], f(v, 0) + ' %');
    const titel = '600 12px Manrope, sans-serif';
    text([0, -0.55, -fz * 1.34], 'Strike in % vom Kurs (ATM = am Geld)', '#e4e7ea', titel);
    text([-fx * 1.5, -0.55, 0], 'Laufzeit (Tage)', '#e4e7ea', titel);
    text([fx * 1.12, 0.74, -fz * 1.12], 'Implizite Vola', '#e4e7ea', titel);
    punkte = [];
    for (let i = 0; i < T; i++) for (let j = 0; j < M; j++) if (d.iv[i][j] != null) { const p = proj(pt(i, j, d.iv[i][j]), W, H); punkte.push({ x: p[0], y: p[1], i, j }); }
  }
  let zieh = null;
  canvas.onmousedown = (e) => { zieh = { x: e.clientX, y: e.clientY, g: gier, n: nick }; };
  addEventListener('mouseup', () => { zieh = null; });
  canvas.onmousemove = (e) => {
    if (zieh) { gier = zieh.g + (e.clientX - zieh.x) * 0.008; nick = Math.max(-0.2, Math.min(1.4, zieh.n + (e.clientY - zieh.y) * 0.006)); zeichne(); tip.style.display = 'none'; return; }
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 400;
    for (const p of punkte) { const dd = (p.x - mx) ** 2 + (p.y - my) ** 2; if (dd < bd) { bd = dd; best = p; } }
    if (!best) { tip.style.display = 'none'; return; }
    const v = d.iv[best.i][best.j], w = vergleich?.[best.i]?.[best.j];
    zeig(e, `${d.tage[best.i]} Tage · Strike ${MON(d.moneyness[best.j])} · IV ${f(v, 1)} %${w != null ? ` · Vergleich ${f(w, 1)} (${vz(v - w, 1)})` : ''}${d.geschaetzt?.[best.i]?.[best.j] === true ? ' · geschätzt' : ''}`);
  };
  canvas.onmouseleave = () => { tip.style.display = 'none'; };
  canvas.onwheel = (e) => { e.preventDefault(); zoom = Math.max(0.5, Math.min(3, zoom * (e.deltaY > 0 ? 0.9 : 1.1))); zeichne(); };
  canvas.ondblclick = () => { gier = -0.65; nick = 0.5; zoom = 1; zeichne(); };
  new ResizeObserver(zeichne).observe(canvas);
  zeichne();
}
let vfModus = '3d', vfVergleich = '';

// Runde Achsenschritte zwischen a und b
function schritte(a, b, n = 5) {
  if (!isFinite(a) || !isFinite(b)) return [];
  if (a === b) return [a];
  const roh = (b - a) / n, mag = 10 ** Math.floor(Math.log10(roh));
  const st = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => (b - a) / k <= n) || 10 * mag;
  const out = []; for (let v = Math.ceil(a / st) * st; v <= b + st * 1e-9; v += st) out.push(+v.toFixed(10));
  return out;
}
// Diagramm mit Achsen in echten Pixeln (für große Ansichten).
// cfg: x/y = [min, max], xName, yName, xFmt, yFmt, xTicks, yTicks, inhalt(X, Y, W, H) → SVG,
// hover(mx, my, x, y, X, Y) → Text, klick(mx, my, x, y, X, Y, e)
function plot(box, cfg) {
  box.classList.add('plot');
  const L = 56, R = 16, O = 10, U = 36, id = 'c' + Math.random().toString(36).slice(2, 8);
  const voll = { x: [...cfg.x], y: [...cfg.y] };
  let vx = [...cfg.x], vy = [...cfg.y], zieh = null, gezogen = false;
  const zoomY = cfg.zoom === 'xy';
  const malen = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (W < 40 || H < 40) return;
    const [x0, x1] = vx, [y0, y1] = vy;
    const X = (v) => L + (v - x0) / ((x1 - x0) || 1) * (W - L - R), Y = (v) => O + (1 - (v - y0) / ((y1 - y0) || 1)) * (H - O - U);
    const gezoomt = vx[0] !== voll.x[0] || vx[1] !== voll.x[1] || vy[0] !== voll.y[0] || vy[1] !== voll.y[1];
    let xt;
    if (cfg.xTicks && !cfg.xInt) xt = cfg.xTicks.filter((v) => v >= x0 - 1e-9 && v <= x1 + 1e-9);
    else { xt = schritte(x0, x1, Math.max(3, Math.floor((W - L) / 90))); if (cfg.xInt) xt = [...new Set(xt.map(Math.round))].filter((v) => v >= Math.ceil(x0) && v <= x1); }
    const yt = cfg.yTicks && !gezoomt ? cfg.yTicks : (cfg.yTicks && !cfg.yTicks.length ? [] : schritte(y0, y1, Math.max(3, Math.floor(H / 55))));
    let g = `<defs><clipPath id="${id}"><rect x="${L}" y="${O}" width="${W - L - R}" height="${H - O - U}"/></clipPath></defs>`;
    g += yt.map((v) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${L - 6}" y="${Y(v) + 3.5}" text-anchor="end" class="at">${(cfg.yFmt || ((q) => f(q, 1)))(v)}</text>`).join('');
    g += xt.map((v) => `<line x1="${X(v)}" x2="${X(v)}" y1="${O}" y2="${H - U}" class="gl"/><text x="${X(v)}" y="${H - U + 14}" text-anchor="middle" class="at">${(cfg.xFmt || ((q) => f(q, 1)))(v)}</text>`).join('');
    g += `<line x1="${L}" x2="${W - R}" y1="${H - U}" y2="${H - U}" class="ax"/><line x1="${L}" x2="${L}" y1="${O}" y2="${H - U}" class="ax"/>`;
    if (cfg.xName) g += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" class="an">${cfg.xName}</text>`;
    if (cfg.yName) g += `<text x="12" y="${(O + H - U) / 2}" text-anchor="middle" class="an" transform="rotate(-90 12 ${(O + H - U) / 2})">${cfg.yName}</text>`;
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}<g clip-path="url(#${id})">${cfg.inhalt(X, Y, W, H)}</g></svg>` +
      `<div class="pl-knoepfe"><button data-z="ein" title="Vergrößern (Mausrad)">+</button><button data-z="aus" title="Verkleinern (Mausrad)">−</button><button data-z="null" title="Alles zeigen (Doppelklick)" ${gezoomt ? '' : 'disabled'}>⟲</button></div>`;
    const svg = box.firstChild;
    const inv = (e) => { const rc = svg.getBoundingClientRect(); const mx = e.clientX - rc.left, my = e.clientY - rc.top; return [mx, my, x0 + (mx - L) / (W - L - R) * (x1 - x0), y0 + (1 - (my - O) / (H - O - U)) * (y1 - y0), X, Y]; };
    const zoomen = (fak, px = 0.5, py = 0.5) => {
      const nx = (vx[1] - vx[0]) * fak, ny = (vy[1] - vy[0]) * fak;
      const cx = vx[0] + px * (vx[1] - vx[0]), cy = vy[0] + py * (vy[1] - vy[0]);
      vx = [cx - px * nx, cx + (1 - px) * nx];
      if (zoomY) vy = [cy - py * ny, cy + (1 - py) * ny];
      // nicht weiter heraus als alles
      const bx = voll.x[1] - voll.x[0];
      if (vx[1] - vx[0] >= bx) vx = [...voll.x];
      else { if (vx[0] < voll.x[0]) vx = [voll.x[0], voll.x[0] + (vx[1] - vx[0])]; if (vx[1] > voll.x[1]) vx = [voll.x[1] - (vx[1] - vx[0]), voll.x[1]]; }
      if (zoomY && vy[1] - vy[0] >= voll.y[1] - voll.y[0]) vy = [...voll.y];
      malen();
    };
    svg.onwheel = (e) => { e.preventDefault(); const [mx, my] = inv(e); zoomen(e.deltaY > 0 ? 1.25 : 0.8, Math.max(0, Math.min(1, (mx - L) / (W - L - R))), Math.max(0, Math.min(1, 1 - (my - O) / (H - O - U)))); };
    svg.onmousedown = (e) => { zieh = { x: e.clientX, y: e.clientY, vx: [...vx], vy: [...vy] }; gezogen = false; };
    svg.ondblclick = () => { vx = [...voll.x]; vy = [...voll.y]; malen(); };
    box.querySelector('.pl-knoepfe').onclick = (e) => { const z = e.target.closest('button')?.dataset.z; if (z === 'ein') zoomen(0.7); else if (z === 'aus') zoomen(1.4); else if (z === 'null') { vx = [...voll.x]; vy = [...voll.y]; malen(); } };
    svg.onmousemove = (e) => {
      if (zieh && (e.buttons & 1)) {
        const dx = e.clientX - zieh.x, dy = e.clientY - zieh.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) gezogen = true;
        if (gezogen && (vx[1] - vx[0] < voll.x[1] - voll.x[0] || vy[1] - vy[0] < voll.y[1] - voll.y[0])) {
          const sx = (zieh.vx[1] - zieh.vx[0]) / (W - L - R), sy = (zieh.vy[1] - zieh.vy[0]) / (H - O - U);
          let a = zieh.vx[0] - dx * sx; a = Math.max(voll.x[0], Math.min(voll.x[1] - (zieh.vx[1] - zieh.vx[0]), a));
          vx = [a, a + (zieh.vx[1] - zieh.vx[0])];
          if (zoomY) { let b = zieh.vy[0] + dy * sy; b = Math.max(voll.y[0], Math.min(voll.y[1] - (zieh.vy[1] - zieh.vy[0]), b)); vy = [b, b + (zieh.vy[1] - zieh.vy[0])]; }
          tip.style.display = 'none'; malen(); return;
        }
      }
      if (cfg.hover) { const t = cfg.hover(...inv(e)); if (t) zeig(e, t); else tip.style.display = 'none'; }
    };
    svg.onmouseleave = () => { tip.style.display = 'none'; };
    svg.onmouseup = () => { zieh = null; };
    if (cfg.klick) svg.onclick = (e) => { if (gezogen) { gezogen = false; return; } cfg.klick(...inv(e), e); };
    svg.style.cursor = cfg.klick ? 'pointer' : 'crosshair';
  };
  new ResizeObserver(malen).observe(box);
}

const normCdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const d = 0.3989423 * Math.exp(-z * z / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const ivrvBereich = { n: 252 };

// ---------- Bausteine für große Ansichten: Zeitreihe und Streudiagramm ----------
const monatKurz = (d) => d ? new Date(d).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' }) : '';
const tagKurz = (d) => d ? new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) : '';
// reihen = [{ w, farbe, name, strich, balken, stellen, einheit }]; opt: min, max, stellen, einheit, yName,
// linienY [[wert, text, farbe]], baender [[von, bis, farbe]], null (Nulllinie), xFmt, dFmt, klick(i, e)
function zeitPlot(box, daten, reihen, opt = {}) {
  const n = daten.length;
  const alle = reihen.flatMap((r) => r.w).filter((v) => v != null && isFinite(v)).concat((opt.linienY || []).map((l) => l[0]));
  if (!alle.length) { box.innerHTML = '<div class="fehlt">keine Daten</div>'; return; }
  let lo = opt.min ?? Math.min(...alle), hi = opt.max ?? Math.max(...alle);
  if (reihen.some((r) => r.balken)) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  const pad = (hi - lo) * 0.06 || 1;
  if (opt.min == null) lo -= pad; if (opt.max == null) hi += pad;
  const st = opt.stellen ?? 1, ein = opt.einheit || '';
  plot(box, { x: [-0.5, n - 0.5], y: [lo, hi], xInt: true, yName: opt.yName,
    yFmt: (v) => f(v, opt.achsStellen ?? (Math.abs(hi - lo) < 4 ? 2 : Math.abs(hi - lo) < 20 ? 1 : 0)) + ein,
    xFmt: (i) => (opt.xFmt || monatKurz)(daten[Math.max(0, Math.min(n - 1, Math.round(i)))]),
    inhalt: (X, Y, W) => {
      let s = '';
      for (const [a, b, farbe] of opt.baender || []) s += `<rect x="0" width="${W}" y="${Y(b)}" height="${Math.abs(Y(a) - Y(b))}" fill="${farbe}" opacity=".08"/>`;
      if (opt.null !== false && lo < 0 && hi > 0) s += `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="#3a434a"/>`;
      const belegt = [];
      for (const [v, t, farbe] of (opt.linienY || []).slice().sort((p, q) => q[0] - p[0])) {
        let ty = Y(v) - 4; while (belegt.some((u) => Math.abs(u - ty) < 12)) ty += 12; belegt.push(ty);
        s += `<line x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="${farbe || css('--feld')}" stroke-dasharray="4 3" opacity=".8"/><text x="${W - 22}" y="${ty}" text-anchor="end" class="at" style="fill:${farbe || css('--feld')}">${t}</text>`;
      }
      for (const r of reihen) {
        if (r.balken) {
          const b = Math.max(1, (X(1) - X(0)) * 0.7);
          s += r.w.map((v, i) => v == null ? '' : `<rect x="${X(i) - b / 2}" width="${b}" y="${Math.min(Y(v), Y(0))}" height="${Math.abs(Y(v) - Y(0))}" fill="${r.farbe || (v >= 0 ? css('--gewinn') : css('--verlust'))}" opacity=".85"/>`).join('');
          continue;
        }
        let p = '', auf = false;
        r.w.forEach((v, i) => { if (v == null || !isFinite(v)) { auf = false; return; } p += (auf ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); auf = true; });
        s += `<path d="${p}" fill="none" stroke="${r.farbe}" stroke-width="${r.breite || 1.5}" ${r.strich ? 'stroke-dasharray="4 3"' : ''}/>`;
      }
      return s;
    },
    hover: (mx, my, x) => {
      const i = Math.round(x); if (i < 0 || i >= n) return '';
      return `${(opt.dFmt || datum)(daten[i])} · ` + reihen.map((r) => `${r.name} <b>${r.w[i] == null ? '–' : (r.vorz ? vz : f)(r.w[i], r.stellen ?? st) + (r.einheit ?? ein)}</b>`).join(' · ');
    },
    klick: opt.klick ? (mx, my, x, y, X, Y, e) => opt.klick(Math.round(x), e) : undefined,
  });
}
// nächster Punkt zur Maus (höchstens 12 px entfernt)
function naechsterPunkt(pts, mx, my, X, Y) {
  let b = null, bd = 144;
  for (const p of pts) { const d = (X(p.x) - mx) ** 2 + (Y(p.y) - my) ** 2; if (d < bd) { bd = d; b = p; } }
  return b;
}
// Streudiagramm mit Regressionslinie; pts = [{ x, y, t, farbe, r }]; gibt Steigung, R² und n zurück
function streuPlot(box, pts, opt = {}) {
  const n = pts.length;
  if (n < 3) { box.innerHTML = '<div class="fehlt">zu wenige Punkte</div>'; return null; }
  const mx0 = pts.reduce((a, p) => a + p.x, 0) / n, my0 = pts.reduce((a, p) => a + p.y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of pts) { sxy += (p.x - mx0) * (p.y - my0); sxx += (p.x - mx0) ** 2; syy += (p.y - my0) ** 2; }
  const b = sxy / (sxx || 1), a = my0 - b * mx0, r2 = sxx && syy ? sxy * sxy / (sxx * syy) : 0;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = opt.xMin ?? Math.min(...xs), x1 = opt.xMax ?? Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const px = (x1 - x0) * 0.04 || 1, py = (y1 - y0) * 0.06 || 1;
  plot(box, { x: [x0 - px, x1 + px], y: [y0 - py, y1 + py], zoom: 'xy', xName: opt.xName, yName: opt.yName, xFmt: opt.xFmt, yFmt: opt.yFmt,
    inhalt: (X, Y, W) => {
      let s = y0 < 0 && y1 > 0 ? `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="#3a434a"/>` : '';
      if (opt.markeX != null) s += `<line x1="${X(opt.markeX)}" x2="${X(opt.markeX)}" y1="0" y2="2000" stroke="${css('--text')}" stroke-dasharray="4 3"/><text x="${X(opt.markeX) + 4}" y="22" class="at" style="fill:${css('--text')}">${opt.markeText || 'heute'}</text>`;
      s += pts.map((p) => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.r || 2.6}" fill="${p.farbe || css('--feld')}" opacity="${p.deck ?? 0.55}"/>`).join('');
      if (!opt.ohneLinie) s += `<line x1="${X(x0)}" x2="${X(x1)}" y1="${Y(a + b * x0)}" y2="${Y(a + b * x1)}" stroke="${css('--gold') || '#d8c06a'}" stroke-width="2"/>`;
      return s;
    },
    hover: (mx, my, x, y, X, Y) => naechsterPunkt(pts, mx, my, X, Y)?.t || '',
    klick: opt.klick ? (mx, my, x, y, X, Y, e) => { const p = naechsterPunkt(pts, mx, my, X, Y); if (p) opt.klick(p, e); } : undefined,
  });
  return { b, a, r2, n };
}
// Platz für Knöpfe der großen Ansichten: data-Attribut → Zustand setzen und neu zeichnen
function knoepfeBinden(el, attr, setzen) {
  el.querySelectorAll(`[data-${attr}]`).forEach((b) => { b.onclick = () => { setzen(b.getAttribute('data-' + attr)); grossNeu(); }; });
}
let grossMarkt = null;   // Markt, auf den beim Öffnen der großen Ansicht geklickt wurde

// ---------- POSI groß ----------
let cotMarkt = 'spx', cotSpanne = pz()[3], cotGruppe = '';
const COT_FARBEN = () => [css('--gewinn'), css('--text'), css('--feld'), '#d8c06a'];
async function cotGross(el) {
  const cot = (await holen(POS_URL)).cot, maerkte = cot.maerkte;
  if (grossMarkt && maerkte.some((x) => x.id === grossMarkt)) cotMarkt = grossMarkt;
  grossMarkt = null;
  const m = maerkte.find((x) => x.id === cotMarkt) || maerkte[0];
  const sp = spek(m), gr = m.gruppen, g0 = gr.find((g) => g.id === cotGruppe) || sp;
  const farbe = Object.fromEntries(gr.map((g, i) => [g.id, g === sp ? css('--gewinn') : COT_FARBEN()[1 + (i % 3)]]));
  const n = Math.min(cotSpanne, m.daten.length), a = m.daten.length - n, daten = m.daten.slice(a);
  const st = sp.statistik || {}, h = st.hoch || {}, al = st.alle || {}, t = st.tief || {};
  const lage = sp.index >= 80 ? 'so long wie selten' : sp.index <= 20 ? 'so short wie selten' : 'im üblichen Bereich';
  const folge = sp.index >= 80 && h.anzahl ? ` Nach Werten über 80 stand der Kurs 13 Wochen später im Schnitt ${vz(h.schnitt)} % (${h.steigt} % gestiegen), über alle Wochen ${vz(al.schnitt)} % (${al.steigt} %).`
    : sp.index <= 20 && t.anzahl ? ` Nach Werten unter 20 stand der Kurs 13 Wochen später im Schnitt ${vz(t.schnitt)} % (${t.steigt} % gestiegen), über alle Wochen ${vz(al.schnitt)} % (${al.steigt} %).` : '';
  el.innerHTML = knopfLeiste([['Markt', maerkte.map((x) => [x.id, esc(x.name)]), m.id, 'cot-m'], ['Zeitraum', POSI_ZEITEN.map((x) => [x[3], x[1]]), cotSpanne, 'cot-z']]) +
    zahlen(gr.map((g) => [esc(g.name), `<span style="color:${farbe[g.id]}">${g.index}</span><small class="grau"> · 1 W. ${vz(g.index - g.index_verlauf.at(-2), 0)}</small>`]).concat([['Stand', datum(cot.stand)]])) +
    `<div class="mo-satz"><b>${esc(m.name)}:</b> ${esc(sp.name)} bei ${sp.index} von 100, ${lage} in 3 Jahren.${folge} Extreme lösen sich oft gegen die Masse auf, verlässlich ist das nicht.</div>
    <div class="g4 cot-gross">
      <div><div class="bp-titel">COT-Index je Gruppe (0 = so short wie nie in 3 Jahren, 100 = so long wie nie)</div><div class="pl a"></div></div>
      <div><div class="bp-titel">Kurs ${esc(m.name)}</div><div class="pl b"></div></div>
      <div><div class="bp-titel">Netto-Positionen in Kontrakten (long minus short)</div><div class="pl c"></div></div>
      <div><div class="bp-titel">Zusammenhang: Index der ${knopfLeiste([['', gr.map((g) => [g.id, esc(g.name)]), g0.id, 'cot-g']]).replace('class="werkzeug"', 'class="werkzeug innen"')} gegen Kurs 13 Wochen später</div><div class="pl d"></div><div class="mo-satz grau cot-r2"></div></div>
    </div>
    <table class="cot-stat"><thead><tr><th>Gruppe</th><th>Index</th><th data-t="Wochen mit Index über 80">n über 80</th><th>Ø 13 W.</th><th>gestiegen</th><th data-t="Wochen mit Index unter 20">n unter 20</th><th>Ø 13 W.</th><th>gestiegen</th><th>alle Wochen Ø</th><th>gestiegen</th></tr></thead><tbody>${gr.map((g) => {
      const s = g.statistik || {}, hh = s.hoch || {}, tt = s.tief || {}, aa = s.alle || {};
      const c = (x) => x == null ? '' : `style="background:${zellFarbe(x - (aa.schnitt || 0), 4)}"`;
      return `<tr><td style="color:${farbe[g.id]}">${esc(g.name)}</td><td class="z" style="background:${indexFarbe(g.index)}">${g.index}</td><td class="z">${hh.anzahl ?? '–'}</td><td class="z" ${c(hh.schnitt)}>${vz(hh.schnitt)} %</td><td class="z">${hh.steigt ?? '–'} %</td><td class="z">${tt.anzahl ?? '–'}</td><td class="z" ${c(tt.schnitt)}>${vz(tt.schnitt)} %</td><td class="z">${tt.steigt ?? '–'} %</td><td class="z">${vz(aa.schnitt)} %</td><td class="z">${aa.steigt ?? '–'} %</td></tr>`;
    }).join('')}</tbody></table>`;
  const df = cotSpanne <= 52 ? tagKurz : monatKurz;
  zeitPlot($('.pl.a', el), daten, gr.map((g) => ({ w: g.index_verlauf.slice(a), farbe: farbe[g.id], name: g.name, stellen: 0 })), { min: 0, max: 100, stellen: 0, xFmt: df, baender: [[80, 100, css('--gewinn')], [0, 20, css('--verlust')]], null: false });
  zeitPlot($('.pl.b', el), daten, [{ w: m.kurs.slice(a), farbe: css('--text'), name: 'Kurs', stellen: 2 }], { xFmt: df });
  zeitPlot($('.pl.c', el), daten, gr.map((g) => ({ w: g.netto.slice(a), farbe: farbe[g.id], name: g.name, stellen: 0 })), { stellen: 0, xFmt: df, achsStellen: 0 });
  // Streu: Index in Woche t gegen Kursveränderung bis t + 13
  const pts = [];
  for (let i = 0; i + 13 < m.kurs.length; i++) {
    const x = g0.index_verlauf[i], k0 = m.kurs[i], k1 = m.kurs[i + 13];
    if (x == null || !k0 || !k1) continue;
    const y = (k1 / k0 - 1) * 100, alt = (m.kurs.length - i) / m.kurs.length;
    pts.push({ x, y, t: `${datum(m.daten[i])} · Index ${x} · 13 Wochen später ${vz(y, 1)} %`, farbe: x >= 80 ? css('--gewinn') : x <= 20 ? css('--verlust') : css('--feld'), deck: 0.25 + 0.5 * (1 - alt) });
  }
  const r = streuPlot($('.pl.d', el), pts, { xMin: 0, xMax: 100, xName: 'COT-Index (0–100)', yName: 'Kurs 13 Wochen später, %', xFmt: (v) => f(v, 0), yFmt: (v) => f(v, 0) + ' %', markeX: g0.index });
  if (r) $('.cot-r2', el).innerHTML = `Gold: Regressionslinie über ${r.n} Wochen (10 Jahre). Je 10 Punkte mehr Index ${vz(r.b * 10, 2)} % Folgerendite, R² ${f(r.r2, 3)}. ${r.r2 < 0.03 ? 'Praktisch kein Zusammenhang: der Index sagt hier allein wenig voraus.' : r.r2 < 0.1 ? 'Schwacher Zusammenhang.' : 'Spürbarer Zusammenhang, aber mit großer Streuung.'} Hellere Punkte = jüngere Wochen.`;
  knoepfeBinden(el, 'cot-m', (v) => { cotMarkt = v; cotGruppe = ''; });
  knoepfeBinden(el, 'cot-z', (v) => { cotSpanne = +v; });
  knoepfeBinden(el, 'cot-g', (v) => { cotGruppe = v; });
  return 'CFTC, Stand ' + datum(cot.stand) + ' · ' + m.daten.length + ' Wochen';
}

let xaSpalte = '1m';
const XA_SP = [['1t', '1 T.'], ['1w', '1 W.'], ['1m', '1 M.'], ['3m', '3 M.'], ['ytd', 'YTD'], ['1j', '1 J.']];
async function xaGross(el) {
  const zeilen = (await holen('/api/zinsen')).assets.zeilen;
  const liste = zeilen.filter((z) => z[xaSpalte] != null).sort((a, b) => b[xaSpalte] - a[xaSpalte]);
  const m = Math.max(...liste.map((z) => Math.abs(z[xaSpalte]))) || 1;
  const max = Object.fromEntries(XA_SP.map(([k]) => [k, Math.max(...zeilen.map((z) => Math.abs(z[k] || 0))) * .8]));
  const name = XA_SP.find(([k]) => k === xaSpalte)[1];
  el.innerHTML = knopfLeiste([['Zeitraum', XA_SP, xaSpalte, 'xa']]) +
    `<div class="mo-satz">Vorne über ${name}: <b>${esc(liste[0]?.name)}</b> <span class="plus">${vz(liste[0]?.[xaSpalte])} %</span>, hinten <b>${esc(liste.at(-1)?.name)}</b> <span class="${kl(liste.at(-1)?.[xaSpalte])}">${vz(liste.at(-1)?.[xaSpalte])} %</span>. Klick auf einen Wert: Kurs und alle Zeiträume.</div>
    <div class="g2 xa-gross"><div><div class="bp-titel">Rangfolge ${name}</div><div class="rang">${liste.map((z) => {
      const v = z[xaSpalte], w = Math.abs(v) / m * 50;
      return `<div class="rz" data-karte="${esc(z.ticker)}" data-name="${esc(z.name)}"><span class="n">${esc(z.name)} <small class="grau">${esc(z.klasse)}</small></span><span class="bahn"><i class="${v >= 0 ? 'p' : 'm'}" style="left:${v >= 0 ? 50 : 50 - w}%;width:${w}%"></i></span><span class="z ${kl(v)}">${vz(v, xaSpalte === '1t' ? 2 : 1)} %</span></div>`;
    }).join('')}</div></div>
    <div><div class="bp-titel">Alle Zeiträume · Klick auf eine Spalte = Rangfolge danach</div><table><thead><tr><th>Wert</th>${XA_SP.map(([k, t]) => `<th class="klickbar ${k === xaSpalte ? 'an' : ''}" data-xa-sp="${k}">${t}</th>`).join('')}</tr></thead><tbody>${zeilen.map((z) =>
      `<tr class="klickbar" data-karte="${esc(z.ticker)}" data-name="${esc(z.name)}"><td>${esc(z.name)}</td>${XA_SP.map(([k]) => `<td class="z" style="background:${zellFarbe(z[k], max[k])}">${vz(z[k], k === '1t' ? 2 : 1)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  knoepfeBinden(el, 'xa', (v) => { xaSpalte = v; });
  knoepfeBinden(el, 'xa-sp', (v) => { xaSpalte = v; });
  el.onclick = (e) => {
    const r = e.target.closest('[data-karte]'); if (!r) return;
    const z = zeilen.find((x) => x.ticker === r.dataset.karte);
    wertKarte(e, z.ticker, z.name, XA_SP.map(([k, t]) => [t, `<span class="${kl(z[k])}">${vz(z[k], 2)} %</span>`]).concat([['Klasse', esc(z.klasse)], ['Stand', datum(z.stand)]]));
  };
  return 'Yahoo, % · ' + zeilen.length + ' Werte';
}

let pcWert = 'optionen';
async function pcGross(el) {
  const p = await holen(POS_URL), o = p[pcWert], v = o.verlauf;
  el.innerHTML = knopfLeiste([['Wert', [['optionen', 'SPY'], ['optionen_qqq', 'QQQ']], pcWert, 'pc']]) +
    zahlen([['Put/Call Volumen', f(o.pcr_vol, 2)], ['Put/Call offen', f(o.pcr_oi, 2)], ['Netto-Gamma', `<span class="${kl(o.gex)}">${vz(o.gex, 2)} Mrd. $</span>`], ['Flip', f(o.flip, 1)], ['Kurs', f(o.kurs, 2)], ['Call Wall', f(o.call_wall, 0)], ['Put Wall', f(o.put_wall, 0)], ['Verlauf', v.daten.length + ' Tage']]) +
    `<div class="mo-satz">Put/Call über 1 = mehr Puts als Calls (Absicherung), unter 0,7 = viele Calls (Zuversicht). ${o.pcr_vol > 1.2 ? 'Heute viel Absicherung im Volumen.' : o.pcr_vol < 0.7 ? 'Heute viele Calls im Volumen.' : 'Heute im üblichen Bereich.'} Der Verlauf wird erst seit dem Start der Aufzeichnung gesammelt.</div>
    <div class="g2 g2-hoch pc-gross"><div><div class="bp-titel">Put/Call-Verhältnis</div><div class="pl a"></div></div><div><div class="bp-titel">Netto-Gamma je Tag (Mrd. $ je 1 %)</div><div class="pl b"></div></div>
    <div><div class="bp-titel">Gamma je Strike heute (±5 %, Mrd. $ je 1 %) · Kurs weiß, Flip gestrichelt</div><div class="pl c"></div></div><div><div class="bp-titel">Tage</div><table><thead><tr><th>Tag</th><th>P/C Vol.</th><th>P/C offen</th><th>Netto-Gamma</th></tr></thead><tbody>${v.daten.map((d, i) => `<tr><td>${datum(d)}</td><td class="z">${f(v.pcr_vol[i], 2)}</td><td class="z">${f(v.pcr_oi[i], 2)}</td><td class="z ${kl(v.gex[i])}">${vz(v.gex[i], 2)}</td></tr>`).reverse().join('')}</tbody></table></div></div>`;
  zeitPlot($('.pl.a', el), v.daten, [{ w: v.pcr_vol, farbe: css('--text'), name: 'Volumen' }, { w: v.pcr_oi, farbe: css('--feld'), name: 'offen' }], { stellen: 2, xFmt: tagKurz, linienY: [[1, '1 = gleich viele', css('--grau')]] });
  zeitPlot($('.pl.b', el), v.daten, [{ w: v.gex, name: 'Netto-Gamma', balken: true, vorz: true, einheit: ' Mrd.' }], { stellen: 2, xFmt: tagKurz });
  const idx = o.strikes.map((s, i) => i).filter((i) => Math.abs(o.strikes[i] / o.kurs - 1) <= 0.05);
  const xs = idx.map((i) => o.strikes[i]), ys = idx.map((i) => o.gex_strike[i]);
  const ym = Math.max(...ys.map(Math.abs)) || 1, bw = Math.max(...xs) - Math.min(...xs);
  plot($('.pl.c', el), { x: [Math.min(...xs) - 1, Math.max(...xs) + 1], y: [-ym * 1.1, ym * 1.1], xName: 'Strike', yFmt: (q) => f(q, 2), xFmt: (q) => f(q, 0),
    inhalt: (X, Y) => { const b = Math.max(1.5, (X(Math.min(...xs) + bw / Math.max(1, xs.length)) - X(Math.min(...xs))) * 0.8);
      return `<line x1="0" x2="4000" y1="${Y(0)}" y2="${Y(0)}" stroke="#3a434a"/>` + xs.map((s, j) => `<rect x="${X(s) - b / 2}" width="${b}" y="${Math.min(Y(ys[j]), Y(0))}" height="${Math.abs(Y(ys[j]) - Y(0))}" fill="${ys[j] >= 0 ? css('--gewinn') : css('--verlust')}" opacity=".85"/>`).join('') +
        `<line x1="${X(o.kurs)}" x2="${X(o.kurs)}" y1="0" y2="4000" stroke="${css('--text')}"/>` + (o.flip ? `<line x1="${X(o.flip)}" x2="${X(o.flip)}" y1="0" y2="4000" stroke="${css('--feld')}" stroke-dasharray="4 3"/>` : ''); },
    hover: (mx, my, x) => { let j = 0; xs.forEach((s, k) => { if (Math.abs(s - x) < Math.abs(xs[j] - x)) j = k; }); return xs.length ? `Strike ${f(xs[j], 1)} (${vz((xs[j] / o.kurs - 1) * 100, 1)} %) · Gamma <b>${vz(ys[j], 3)}</b> Mrd. $` : ''; } });
  knoepfeBinden(el, 'pc', (q) => { pcWert = q; });
  return o.ticker + ' · Yahoo ' + uhrzeit(o.zeit);
}

let ctaSpanne = pz()[4];
async function ctaGross(el) {
  const p = await holen(POS_URL), tr = p.trend, rb = p.rebalancing;
  const n = Math.min(ctaSpanne, tr.daten.length), a = tr.daten.length - n, d = tr.daten.slice(a);
  const naechst = tr.kipp.slice().sort((x, y) => Math.abs(x.abstand) - Math.abs(y.abstand))[0];
  el.innerHTML = knopfLeiste([['Zeitraum', [[63, '3 M.'], ...POSI_ZEITEN.map((x) => [x[4], x[1]])], ctaSpanne, 'cta']]) +
    zahlen([['Quote geschätzt', `<span class="${kl(tr.aktuell)}">${vz(tr.aktuell, 0)} %</span>`], ['Vorwoche', vz(tr.vor_woche, 0) + ' %'], ['SPY', f(tr.kurs, 2)], ['Nächstes Kipp-Level', naechst ? `${f(naechst.kurs, 0)} <small class="grau">${vz(naechst.abstand, 1)} %</small>` : '–'], ...rb.perioden.map((r) => ['Rebalancing ' + r.name, `<span class="${kl(-r.drift)}">${r.drift > 0 ? 'Aktien −' : 'Aktien +'}</span>`])]) +
    `<div class="mo-satz">Trendfolger (CTA) kaufen, wenn Trends über 1, 3, 6 und 12 Monate steigen, und verkaufen, wenn sie fallen. Geschätzt halten sie gerade ${vz(tr.aktuell, 0)} % (Vorwoche ${vz(tr.vor_woche, 0)} %). ${naechst ? `Am nächsten liegt das ${esc(naechst.name)}-Signal: bei SPY ${f(naechst.kurs, 0)} (${vz(naechst.abstand, 1)} %) würde es auf „${esc(naechst.richtung)}“ drehen.` : ''} Eine Schätzung aus Kursen, keine gemeldeten Positionen.</div>
    <div class="g4 cta-gross">
      <div><div class="bp-titel">Geschätzte Aktienquote der Trendfolger (−100 = voll short, +100 = voll long)</div><div class="pl a"></div></div>
      <div><div class="bp-titel">SPY mit den Kipp-Leveln (dort dreht das jeweilige Signal)</div><div class="pl b"></div></div>
      <div><div class="bp-titel">Kipp-Level</div><table><thead><tr><th>Fenster</th><th>Kurs</th><th>Abstand</th><th>Signal</th><th>dreht auf</th></tr></thead><tbody>${tr.kipp.map((k) => `<tr><td>${esc(k.name)}</td><td class="z">${f(k.kurs, 1)}</td><td class="z ${kl(k.abstand)}">${vz(k.abstand, 1)} %</td><td class="z ${kl(k.signal)}">${vz(k.signal, 2)}</td><td class="${k.richtung === 'kaufen' ? 'plus' : 'minus'}">${esc(k.richtung)}</td></tr>`).join('')}
        <tr class="gruppe"><td colspan="5">Rebalancing 60/40 (SPY/AGG)</td></tr>${rb.perioden.map((r) => `<tr><td>${esc(r.name)}</td><td class="z ${kl(r.aktien)}">Aktien ${vz(r.aktien, 1)} %</td><td class="z ${kl(r.anleihen)}">Anl. ${vz(r.anleihen, 1)} %</td><td class="z">${vz(r.drift, 2)} Pp.</td><td>${esc(r.richtung)} bis ${datum(r.ende)}</td></tr>`).join('')}</tbody></table></div>
      <div><div class="bp-titel">Rebalancing 60/40 je Monat: Vorsprung Aktien gegen Anleihen (Pp.) · positiv = Aktien werden verkauft</div><div class="pl c"></div></div>
    </div>`;
  const df = ctaSpanne <= 63 ? tagKurz : monatKurz;
  zeitPlot($('.pl.a', el), d, [{ w: tr.werte.expo.slice(a), farbe: css('--gewinn'), name: 'Quote', stellen: 0, einheit: ' %', vorz: true }], { min: -100, max: 100, xFmt: df, baender: [[60, 100, css('--gewinn')], [-100, -60, css('--verlust')]] });
  zeitPlot($('.pl.b', el), d, [{ w: tr.werte.spy.slice(a), farbe: css('--text'), name: 'SPY', stellen: 2 }], { xFmt: df, linienY: tr.kipp.map((k) => [k.kurs, `${k.name}: ${f(k.kurs, 0)} → ${k.richtung}`, k.richtung === 'kaufen' ? css('--gewinn') : css('--verlust')]) });
  zeitPlot($('.pl.c', el), rb.verlauf.map((r) => r.monat + '-01'), [{ w: rb.verlauf.map((r) => r.drift), name: 'Vorsprung Aktien', balken: true, vorz: true, einheit: ' Pp.', stellen: 2 }], { dFmt: monatKurz });
  knoepfeBinden(el, 'cta', (v) => { ctaSpanne = +v; });
  return 'Schätzung aus SPY-Kursen';
}

let vfdSpanne = pz()[4];
async function volaFondsGross(el) {
  const vo = (await holen(POS_URL)).vola;
  const n = Math.min(vfdSpanne, vo.daten.length), a = vo.daten.length - n, d = vo.daten.slice(a);
  const quote = (s) => Math.min(100, Math.round(10 / s * 100));
  el.innerHTML = knopfLeiste([['Zeitraum', [[63, '3 M.'], ...POSI_ZEITEN.map((x) => [x[4], x[1]])], vfdSpanne, 'vfd']]) +
    zahlen([['Quote geschätzt', vo.aktuell + ' %'], ['Vormonat', vo.vor_monat + ' %'], ['Schwankung 20 T.', f(vo.vola20, 1) + ' %'], ['Schwankung 60 T.', f(vo.vola60, 1) + ' %']]) +
    `<div class="mo-satz">Fonds mit Volatilitätssteuerung zielen auf 10 % Schwankung: Aktienquote ≈ 10 % geteilt durch die gemessene Schwankung (höchstens 100 %). Bei ${f(vo.vola20, 1)} % sind das rund ${quote(vo.vola20)} %. ${vo.aktuell < vo.vor_monat ? `Seit einem Monat haben sie geschätzt ${vo.vor_monat - vo.aktuell} Punkte Aktien verkauft; beruhigt sich der Markt, kaufen sie zurück.` : 'Sie haben im letzten Monat eher zugekauft.'}</div>
    <div class="g2 g2-hoch vfd-gross"><div><div class="bp-titel">Geschätzte Aktienquote (%)</div><div class="pl a"></div></div><div><div class="bp-titel">SPY</div><div class="pl b"></div></div>
    <div><div class="bp-titel">Quote bei anderer Schwankung</div><table><thead><tr><th>Schwankung</th><th>Quote</th><th>gegen heute</th></tr></thead><tbody>${[8, 10, 12, 15, 20, 25, 30, 40, 50].map((s) => `<tr class="${Math.abs(s - vo.vola20) < 2.5 ? 'kurs-zeile' : ''}"><td>${s} %</td><td class="z">${quote(s)} %</td><td class="z ${kl(quote(s) - vo.aktuell)}">${vz(quote(s) - vo.aktuell, 0)} Pkt.</td></tr>`).join('')}</tbody></table></div>
    <div><div class="bp-titel">Wann wird gekauft, wann verkauft?</div><div class="mo-satz grau">Steigt die Schwankung (meist bei fallenden Kursen), müssen diese Fonds verkaufen, das kann Rückgänge verstärken. Fällt sie wieder, kaufen sie mit Verzögerung zurück, oft über mehrere Wochen. Gemessen wird hier mit 20 und 60 Tagen; echte Fonds nutzen eigene Fenster und Grenzen, die Zahlen sind deshalb eine grobe Schätzung.</div></div></div>`;
  const df = vfdSpanne <= 63 ? tagKurz : monatKurz;
  zeitPlot($('.pl.a', el), d, [{ w: vo.werte.expo.slice(a), farbe: css('--feld'), name: 'Quote', stellen: 0, einheit: ' %' }], { min: 0, max: 105, xFmt: df });
  zeitPlot($('.pl.b', el), d, [{ w: vo.werte.spy.slice(a), farbe: css('--text'), name: 'SPY', stellen: 2 }], { xFmt: df });
  knoepfeBinden(el, 'vfd', (v) => { vfdSpanne = +v; });
  return 'Ziel 10 %, Schätzung';
}

async function sperreGross(el) {
  const sr = (await holen(POS_URL)).sperre;
  const max = Math.max(...sr.anteil), iMax = sr.anteil.indexOf(max);
  el.innerHTML = zahlen([['Heute gesperrt', f(sr.aktuell, 1) + ' %'], ['vor 30 Tagen', sr.vorher + ' %'], ['Höchster Stand', `${f(max, 0)} % <small class="grau">${datum(sr.daten[iMax])}</small>`], ['Firmen', sr.abdeckung]]) +
    `<div class="mo-satz">Anteil der S&amp;P-500-Firmen, die gerade keine eigenen Aktien zurückkaufen dürfen (30 Tage vor bis 2 Tage nach ihren Zahlen). In Sperrphasen fehlt ein großer Käufer am Markt, danach kommt er zurück. ${sr.aktuell < 20 ? 'Gerade dürfen fast alle wieder kaufen.' : sr.aktuell > 50 ? 'Gerade ist mehr als die Hälfte gesperrt.' : ''} Termine von nasdaq.com, ${sr.geschaetzt} davon geschätzt.</div>
    <div class="g1 bb-gross" style="grid-template-rows:1fr"><div><div class="bp-titel">Gesperrt in % der Firmen, Tag für Tag</div><div class="pl a"></div></div></div>`;
  zeitPlot($('.pl.a', el), sr.daten, [{ w: sr.anteil, farbe: css('--feld'), name: 'gesperrt', stellen: 1, einheit: ' %' }], { min: 0, max: 100, xFmt: tagKurz, linienY: [[50, 'Hälfte', css('--grau')]] });
  return sr.abdeckung + ' Firmen';
}

// ---------- NWS groß ----------
let nwsStunden = 24, nwsTyp = '';
async function geschichteSuchen(id) {
  for (const u of [GES_URL, '/api/nachrichten/geschichten?stunden=' + nwsStunden, '/api/nachrichten/geschichten?stunden=72']) {
    const d = await holen(u).catch(() => null);
    const g = d && ['alle', 'markt', 'meine', 'ausgefiltert'].flatMap((k) => d[k] || []).find((x) => x.id === id);
    if (g) return g;
  }
  return null;
}
function karteSetzen(k, e) {
  document.body.appendChild(k);
  const b = k.getBoundingClientRect();
  k.style.left = Math.min(innerWidth - b.width - 12, Math.max(12, e.clientX + 14)) + 'px';
  k.style.top = Math.min(innerHeight - b.height - 12, Math.max(40, e.clientY - 60)) + 'px';
}
async function geschichteKarte(e, id) {
  const pos = { clientX: e.clientX, clientY: e.clientY };
  const g = await geschichteSuchen(id);
  document.querySelector('.wert-karte')?.remove();
  const k = document.createElement('div');
  k.className = 'wert-karte gk';
  if (!g) { k.innerHTML = '<header><b>Geschichte</b><button class="zu">×</button></header><div class="mo-satz grau">Nicht mehr im Speicher (älter als 3 Tage oder ausgefiltert).</div>'; karteSetzen(k, pos); $('.zu', k).onclick = () => k.remove(); return; }
  const meld = (g.meldungen || []).slice().sort((a, b) => new Date(a.zeit) - new Date(b.zeit));
  const t0 = new Date(g.erstes);
  const ticker = [...new Set([...(g.positionen || []).map((p) => p.ticker), ...(g.ticker || [])])];
  k.innerHTML = `<header><b>${esc(NEWS_TYP[g.ereignis] || 'Geschichte')}</b><span class="grau">${Math.round(g.score)} Pkt. · ${g.bestaetigt ? 'bestätigt' : 'unbestätigt'} · zuerst ${datum(g.erstes)} ${zeitKurz(g.erstes)}</span><button class="zu" title="Schließen (Esc)">×</button></header>
    <div class="gk-titel">${g.eil ? '<i class="led"></i>' : ''}${esc(g.titel)}</div>
    <div class="gk-chips">${ticker.map((t) => `<button class="chip ${(g.positionen || []).some((p) => p.ticker === t) ? 'mein' : ''}" data-karte="${esc(t)}" title="Wert-Karte">${esc(t)}</button>`).join('')}${[...(g.laender || []), ...(g.stellen || [])].map((x) => `<span class="chip">${esc(x)}</span>`).join('')}${(g.reaktion || []).map((r) => `<span class="chip ${kl(r.veraenderung)}" data-t="${zeitKurz(r.zeit)}, ${r.fenster} Min., ${f(r.sigma, 1)} σ">${esc(r.markt)} ${vz(r.veraenderung, 2)} %</span>`).join('')}</div>
    <div class="bp-titel">Märkte rund um die erste Meldung (% seit 30 Min. davor) · Striche unten = Meldungen</div><div class="pl gk-chart"><div class="laedt">lädt …</div></div>
    <div class="bp-titel">Zeitstrahl · ${g.anzahl} Meldungen aus ${(g.quellen || []).length} Quellen${meld.length < g.anzahl ? `, die ersten ${meld.length}` : ''}</div>
    <div class="gk-zeit">${meld.map((m) => { const l = sicher(m.link); const dm = Math.round((new Date(m.zeit) - t0) / 60000);
      return `<div class="tz"><span class="z">${zeitKurz(m.zeit)}</span><span class="q stufe${m.stufe}" data-t="${esc(m.quelle)} · ${dm <= 0 ? 'erste Meldung' : '+' + (dm < 120 ? dm + ' Min.' : Math.round(dm / 60) + ' Std.') + ' nach der ersten'}">${esc(m.quelle.replace(/^Google News \((.*)\)$/, '$1').replace('Telegram ', ''))}</span><span class="t">${l ? `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(m.titel)}</a>` : esc(m.titel)}</span></div>`; }).join('')}</div>`;
  karteSetzen(k, pos);
  $('.zu', k).onclick = () => k.remove();
  k.onclick = (ev) => { const t = ev.target.closest('[data-karte]'); if (t) wertKarte(ev, t.dataset.karte, '', []); };
  holen('/api/nachrichten/reaktion/' + id).then((r) => {
    const box = $('.gk-chart', k), ms = (r.maerkte || []).filter((m) => (m.punkte || []).length > 1);
    if (!ms.length) { box.innerHTML = '<div class="fehlt">Keine Minutenkurse für diesen Zeitraum (gespeichert sind nur die letzten 1–2 Tage).</div>'; return; }
    const reihen = ms.map((m, i) => ({ name: m.markt, farbe: [css('--gewinn'), css('--text'), css('--feld')][i % 3], p: m.punkte.map(([z, v]) => [(new Date(z) - t0) / 60000, v]) }));
    box.previousElementSibling.innerHTML += ' · ' + reihen.map((r0) => `<span style="color:${r0.farbe}">${esc(r0.name)}</span>`).join(' · ');
    const xs = reihen.flatMap((r0) => r0.p.map((q) => q[0])), ys = reihen.flatMap((r0) => r0.p.map((q) => q[1]));
    const y0 = Math.min(...ys, 0), y1 = Math.max(...ys, 0), py = (y1 - y0) * 0.1 || 0.05;
    const mz = meld.map((m) => (new Date(m.zeit) - t0) / 60000);
    plot(box, { x: [Math.min(...xs), Math.max(...xs)], y: [y0 - py, y1 + py], xName: 'Minuten ab der ersten Meldung', xFmt: (v) => (v > 0 ? '+' : '') + f(v, 0), yFmt: (v) => f(v, 2) + ' %',
      inhalt: (X, Y, W, H) => `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="#3a434a"/><line x1="${X(0)}" x2="${X(0)}" y1="0" y2="${H}" stroke="${css('--text')}" stroke-dasharray="4 3"/>` +
        mz.filter((v) => v >= Math.min(...xs) && v <= Math.max(...xs)).map((v) => `<line x1="${X(v)}" x2="${X(v)}" y1="${H - 42}" y2="${H - 36}" stroke="#d8c06a"/>`).join('') +
        reihen.map((r0) => `<path d="${r0.p.map((q, i) => (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1)).join('')}" fill="none" stroke="${r0.farbe}" stroke-width="1.5"/>`).join(''),
      hover: (mx, my, x) => reihen.map((r0) => { const q = r0.p.reduce((a, b) => Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a, r0.p[0]); return `<span style="color:${r0.farbe}">${esc(r0.name)}</span> <b>${vz(q[1], 2)} %</b>`; }).join(' · ') + ` · ${(x > 0 ? '+' : '') + f(x, 0)} Min.` });
  }).catch(() => { $('.gk-chart', k).innerHTML = '<div class="fehlt">Marktreaktion nicht verfügbar</div>'; });
}
// Klick auf eine Geschichte in einer großen Ansicht öffnet ihre Karte
document.addEventListener('click', (e) => {
  if (e.target.closest('a, button, input')) return;
  const z = e.target.closest('.gross-ansicht [data-markt^="s"]');
  if (z && /^s\d+$/.test(z.dataset.markt)) geschichteKarte(e, +z.dataset.markt.slice(1));
});

function newsGross(bereich) {
  return async (el) => {
    const g = await holen('/api/nachrichten/geschichten?stunden=' + nwsStunden);
    const basis = g[bereich] || [];
    const zahl = {}; basis.forEach((x) => { zahl[x.ereignis] = (zahl[x.ereignis] || 0) + 1; });
    const typen = Object.entries(zahl).sort((a, b) => b[1] - a[1]);
    if (nwsTyp && !zahl[nwsTyp]) nwsTyp = '';
    const liste = nwsTyp ? basis.filter((x) => x.ereignis === nwsTyp) : basis;
    el.innerHTML = knopfLeiste([['Zeitraum', [[6, '6 Std.'], [24, '24 Std.'], [72, '3 Tage']], nwsStunden, 'nws-h'], ['Art', [['', 'alle ' + basis.length], ...typen.map(([k, n]) => [k, esc(NEWS_TYP[k] || k) + ' ' + n])], nwsTyp, 'nws-t']]) +
      `<div class="nws-gross"><div><div class="bp-titel">Jede Geschichte ein Kreis: wann zuerst gesehen, wie wichtig (Größe = Zahl der Meldungen; Rot = Eilmeldung, Gold = Marktreaktion). Klick = Karte</div><div class="pl nws-plot"></div></div>
      <div class="nws-tab">${geschichtenTabelle(liste, 'Keine Geschichten in diesem Zeitraum.', true)}</div></div>`;
    const jetzt = Date.now(), x0 = jetzt - nwsStunden * 3600e3;
    const pts = liste.map((x) => ({ x: Math.max(x0, +new Date(x.erstes)), y: x.score, r: 2.5 + Math.sqrt(x.anzahl) * 1.3, g: x,
      farbe: x.eil ? css('--verlust') : (x.reaktion || []).length ? '#d8c06a' : (x.positionen || []).length ? css('--gewinn') : css('--feld') }));
    const schritt = (nwsStunden <= 6 ? 1 : nwsStunden <= 24 ? 3 : 12) * 3600e3;
    const ticks = []; for (let t = Math.ceil(x0 / schritt) * schritt; t <= jetzt; t += schritt) ticks.push(t);
    plot($('.nws-plot', el), { x: [x0, jetzt + (jetzt - x0) * 0.01], y: [0, 108], xTicks: ticks, yName: 'Wichtigkeit', yFmt: (v) => f(v, 0),
      xFmt: (t) => nwsStunden > 24 ? new Date(t).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : zeitKurz(t),
      inhalt: (X, Y, W) => `<line x1="0" x2="${W}" y1="${Y(30)}" y2="${Y(30)}" stroke="${css('--feld')}" stroke-dasharray="4 3" opacity=".6"/><text x="${W - 22}" y="${Y(30) - 4}" text-anchor="end" class="at">markt-bewegend ab 30</text>` +
        pts.slice().sort((a, b) => b.r - a.r).map((p) => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.r}" fill="${p.farbe}" fill-opacity=".35" stroke="${p.farbe}" stroke-opacity=".9"/>`).join(''),
      hover: (mx, my, x, y, X, Y) => { const p = naechsterPunkt(pts, mx, my, X, Y); return p ? `${zeitKurz(p.g.erstes)} · <b>${Math.round(p.g.score)} Pkt.</b> · ${p.g.anzahl} Meldungen · ${esc(p.g.titel)}` : ''; },
      klick: (mx, my, x, y, X, Y, e) => { const p = naechsterPunkt(pts, mx, my, X, Y); if (p) geschichteKarte(e, p.g.id); } });
    knoepfeBinden(el, 'nws-h', (v) => { nwsStunden = +v; });
    knoepfeBinden(el, 'nws-t', (v) => { nwsTyp = v; });
    return liste.length + ' Geschichten · Klick auf Zeile oder Kreis = Karte';
  };
}

let tickSuche = '', tickQuelle = '', tickSlot = null;
async function tickGross(el) {
  const d = await holen(LIVE_URL), m = d.meldungen || [];
  const qz = {}; m.forEach((x) => { qz[x.quelle] = (qz[x.quelle] || 0) + 1; });
  const qListe = Object.entries(qz).sort((a, b) => b[1] - a[1]).slice(0, 9);
  if (tickQuelle && !qz[tickQuelle]) tickQuelle = '';
  el.innerHTML = knopfLeiste([['Filter', TICKER_FILTER, tickerFilter, 'tf'], ['Quelle', [['', 'alle'], ...qListe.map(([q, n]) => [q, esc(q.replace(/^Google News \((.*)\)$/, '$1').replace('Telegram ', '')) + ' ' + n])], tickQuelle, 'tq']]) +
    `<div class="werkzeug"><input class="tick-suche" placeholder="In Schlagzeilen suchen …" spellcheck="false" value="${esc(tickSuche)}"><span class="grau tick-info"></span></div>
    <div class="bp-titel">Meldungen je 15 Minuten (Rot = Eilmeldungen) · Klick auf einen Balken = nur dieses Zeitfenster</div><div class="pl tick-plot"></div><div class="ticker-liste tick-gross"></div>`;
  const S = 15 * 60000, ende = Math.ceil(Date.now() / S) * S, start = ende - 12 * 3600e3, nS = 48;
  const zeichnen = () => {
    const q = tickSuche.toLowerCase();
    const basis = m.filter((x) => tickerPasst(x, tickerFilter) && (!tickQuelle || x.quelle === tickQuelle) && (!q || x.titel.toLowerCase().includes(q) || (x.ticker || []).some((t) => t.toLowerCase() === q)));
    const zeilen = tickSlot == null ? basis : basis.filter((x) => Math.floor((new Date(x.zeit) - start) / S) === tickSlot);
    const alle = new Array(nS).fill(0), eil = new Array(nS).fill(0);
    basis.forEach((x) => { const i = Math.floor((new Date(x.zeit) - start) / S); if (i >= 0 && i < nS) { alle[i]++; if (x.eil || x.story_score >= 50) eil[i]++; } });
    const box = document.createElement('div'); box.className = 'pl tick-plot'; $('.tick-plot', el).replaceWith(box);
    const ym = Math.max(...alle, 1);
    plot(box, { x: [-0.5, nS - 0.5], y: [0, ym * 1.1], xInt: true, yFmt: (v) => f(v, 0), xFmt: (i) => zeitKurz(start + Math.round(i) * S),
      inhalt: (X, Y) => { const b = (X(1) - X(0)) * 0.8; return alle.map((v, i) => `<rect x="${X(i) - b / 2}" width="${b}" y="${Y(v)}" height="${Y(0) - Y(v)}" fill="${css('--feld')}" opacity="${tickSlot == null || tickSlot === i ? .8 : .25}"/><rect x="${X(i) - b / 2}" width="${b}" y="${Y(eil[i])}" height="${Y(0) - Y(eil[i])}" fill="${css('--verlust')}" opacity="${tickSlot == null || tickSlot === i ? .9 : .3}"/>`).join(''); },
      hover: (mx, my, x) => { const i = Math.round(x); return i >= 0 && i < nS ? `${zeitKurz(start + i * S)}–${zeitKurz(start + (i + 1) * S)} · <b>${alle[i]}</b> Meldungen, davon ${eil[i]} eilig` : ''; },
      klick: (mx, my, x) => { const i = Math.round(x); tickSlot = tickSlot === i ? null : i; zeichnen(); } });
    $('.tick-info', el).innerHTML = `${zeilen.length} von ${m.length} Meldungen` + (tickSlot != null ? ` · ${zeitKurz(start + tickSlot * S)}–${zeitKurz(start + (tickSlot + 1) * S)} <button data-tslot>Zeitfenster aufheben ×</button>` : '');
    $('.tick-gross', el).innerHTML = zeilen.slice(0, 400).map((x) => {
      const link = sicher(x.link);
      return `<div class="tz ${x.eil || x.story_score >= 70 ? 'fett' : ''}" ${x.story ? `data-markt="s${x.story}"` : ''}><span class="z">${zeitKurz(x.zeit)}</span><span class="q stufe${x.stufe}" data-t="${esc(x.quelle)}">${esc(x.quelle.replace(/^Google News \((.*)\)$/, '$1').replace('Telegram ', ''))}</span>
        <span class="t">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(x.titel)}</a>` : esc(x.titel)}${(x.ticker || []).slice(0, 4).map((t) => ` <span class="chip ${(x.positionen || []).some((p) => (p.ticker || p) === t) ? 'mein' : ''}">${esc(t)}</span>`).join('')}${x.story_anzahl > 1 ? ` <span class="grau">· Geschichte mit ${x.story_anzahl} Meldungen, ${Math.round(x.story_score)} Pkt.</span>` : ''}</span></div>`;
    }).join('') || '<div class="laedt" style="animation:none">Keine Meldungen für diese Auswahl.</div>';
    const tb = $('[data-tslot]', el); if (tb) tb.onclick = () => { tickSlot = null; zeichnen(); };
  };
  zeichnen();
  $('.tick-suche', el).oninput = (e) => { tickSuche = e.target.value; tickSlot = null; zeichnen(); };
  knoepfeBinden(el, 'tf', (v) => { tickerFilter = v; });
  knoepfeBinden(el, 'tq', (v) => { tickQuelle = v; tickSlot = null; });
  return m.length + ' Meldungen, 12 Std. · Klick auf Zeile = Geschichte';
}

let redeKat = '';
async function redeGross(el) {
  const d = await holen('/api/zitate'), alle = d.auftritte || [];
  const kz = {}; alle.forEach((x) => { kz[x.kategorie] = (kz[x.kategorie] || 0) + 1; });
  const kats = Object.entries(kz).sort((a, b) => (a[0] === 'Sonstige') - (b[0] === 'Sonstige') || b[1] - a[1]);
  const liste = alle.filter((x) => redeKat ? x.kategorie === redeKat : x.kategorie !== 'Sonstige').sort((a, b) => (b.live - a.live) || new Date(b.ende || b.start) - new Date(a.ende || a.start));
  el.innerHTML = knopfLeiste([['Wer', [['', 'alle außer Sonstige'], ...kats.map(([k, n]) => [k, esc(k) + ' ' + n])], redeKat, 'rk']]) +
    `<div class="reden reden-gross">${liste.map((x) => `<div class="rede"><div class="k">${x.live ? '<i class="led"></i><b class="plus">Live</b>' : `<span class="grau">${datum(x.start)} ${zeitKurz(x.start)}${x.ende ? '–' + zeitKurz(x.ende) : ''}</span>`}<b>${esc(x.wer)}</b><span class="typ">${esc(x.kategorie)}</span>${(x.themen || []).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}${x.tendenz ? `<span class="chip ${x.tendenz === 'falke' ? 'minus' : x.tendenz === 'taube' ? 'plus' : ''}">${esc(x.tendenz)}</span>` : ''}<span class="grau">${x.zitate.length} Zitate</span></div>
      ${x.zitate.slice().reverse().map((z) => { const l = sicher(z.link); return `<p><span class="grau mono">${zeitKurz(z.zeit)}</span> ${l ? `<a href="${esc(l)}" target="_blank" rel="noopener">„${esc(z.text)}“</a>` : `„${esc(z.text)}“`}</p>`; }).join('')}</div>`).join('') || '<div class="laedt" style="animation:none">Keine Auftritte.</div>'}</div>`;
  knoepfeBinden(el, 'rk', (v) => { redeKat = v; });
  return liste.length + ' Auftritte · ' + liste.reduce((a, x) => a + x.zitate.length, 0) + ' Zitate';
}

async function brennGross(el) {
  const p = ((await holen('/api/karte/geopolitik')).punkte || []).slice().sort((a, b) => b.relevant24 - a.relevant24);
  const regel = bpRegel(p);
  bpAnsichten = Object.fromEntries(p.map((x, i) => ['bp' + i, { titel: x.name, laden: bpInhalt(x, regel(x)) }]));
  const m = Math.max(...p.map((x) => x.relevant24), 1);
  el.innerHTML = `<div class="mo-satz">Klick auf einen Brennpunkt: alle Nachrichten dazu, Marktreaktion und Verkehr an den Engstellen. Warnsignal nur bei Eskalations-Meldungen.</div>
    <table class="bp-gross"><thead><tr><th>Brennpunkt</th><th>Meldungen 24 Std.</th><th></th><th style="text-align:left">Marktreaktion (Tag)</th><th style="text-align:left">Engstellen-Verkehr</th><th style="text-align:left">betroffen</th></tr></thead><tbody>${p.map((x, i) =>
      `<tr class="klickbar" data-brennpunkt="bp${i}" data-t="${esc(x.beschreibung || '')}"><td>${x.stufe >= 2 ? '<i class="led rot"></i>' : x.stufe === 1 ? '<i class="led gelb"></i>' : ''}<b>${esc(x.name)}</b></td><td class="z">${x.relevant24}</td><td class="bahn-zelle"><i style="width:${x.relevant24 / m * 100}%;background:${x.stufe >= 2 ? css('--verlust') : x.stufe === 1 ? '#d8c06a' : css('--feld')}"></i></td>
      <td>${(x.reaktion || []).map((r) => `<span class="chip ${kl(r.tag)}">${esc(r.name)} ${vz(r.tag, 1)}%</span>`).join('')}</td><td>${(x.engstellen || []).map((s) => `<span class="chip ${kl(s.veraenderung)}">${esc(s.name)} ${vz(s.veraenderung, 0)}%</span>`).join('')}</td><td>${(x.betroffen || []).map((t) => `<span class="chip mein">${esc(t.ticker || t)}</span>`).join('')}</td></tr>`).join('')}</tbody></table>`;
  return p.filter((x) => x.stufe >= 1).length + ' mit Warnung';
}

async function quellenGross(el) {
  const [g, lu] = await Promise.all([holen(GES_URL), holen('/api/nachrichten/luecken').catch(() => ({}))]);
  const q = (g.quellen || []).slice().sort((a, b) => (b.neue_heute || 0) - (a.neue_heute || 0));
  const m = Math.max(...q.map((x) => x.neue_heute || 0), 1);
  const luecken = [...(lu.markt || []), ...(lu.werte || [])];
  el.innerHTML = `<div class="g2 quellen-gross"><div><div class="bp-titel">Quellen, sortiert nach neuen Meldungen heute</div><table><thead><tr><th>Quelle</th><th>heute</th><th></th><th>zuletzt neu</th><th>zuletzt ok</th><th>Fehler in Folge</th><th style="text-align:left">letzter Fehler</th></tr></thead><tbody>${q.map((x) =>
      `<tr><td>${x.fehler_serie ? '<i class="led rot"></i>' : '<i class="led"></i>'}${esc(x.name)}</td><td class="z">${x.neue_heute ?? 0}</td><td class="bahn-zelle"><i style="width:${(x.neue_heute || 0) / m * 100}%"></i></td><td class="z">${x.letzte_neue ? vorMin(x.letzte_neue) : '–'}</td><td class="z grau">${x.letzter_ok ? zeitKurz(x.letzter_ok) : '–'}</td><td class="z ${x.fehler_serie ? 'minus' : ''}">${x.fehler_serie || 0}</td><td class="txt grau" style="text-align:left">${esc(x.fehler_text || '')}</td></tr>`).join('')}</tbody></table></div>
    <div><div class="bp-titel">Bewegung ohne erkannten Grund (über 2 σ ohne passende Geschichte)</div>${luecken.length ? `<table><thead><tr><th>Wert</th><th>Tag</th><th>Bewegung</th><th>σ</th></tr></thead><tbody>${luecken.map((x) => `<tr><td>${esc(x.wert || x.index || '')}</td><td class="z grau">${datum(x.datum)}</td><td class="z ${kl(x.veraenderung)}">${vz(x.veraenderung)} %</td><td class="z">${f(x.sigma, 1)}</td></tr>`).join('')}</tbody></table>` : '<div class="mo-satz grau">Keine – jede große Bewegung hatte eine passende Geschichte.</div>'}</div></div>`;
  return q.length + ' Quellen';
}


const unruhKarte = (e, q) => wertKarte(e, q.ticker, q.name, [['Schwankung 20 T.', f(q.rv20, 1) + ' %'], ['× normal', f(q.verhaeltnis, 2) + '×'], ['Median 1 Jahr', f(q.median_jahr, 1) + ' %'], ['1 Jahr', f(q.rv252, 1) + ' %'], ['Perzentil 3 J.', f(q.perzentil, 0)], ['ATR', f(q.atr_prozent, 2) + ' %'], ['Anteil im Depot', f(q.gewicht, 1) + ' %'], ['Stufe', esc(q.stufe)]]);
const vrpKarte = (e, q) => wertKarte(e, q.ticker, q.name, [['IV', f(q.iv, 1) + ' %'], ['real. 20 T.', f(q.rv20, 1) + ' %'], ['Prämie', vz(q.praemie, 1) + ' Pkt.'], ['Verhältnis', f(q.verhaeltnis, 2) + '×'], ['Einordnung', esc(q.einordnung)], ['IV-Quelle', esc(q.quelle)], ['Verlauf', q.tage + ' Tage']]);
// Karte mit mehr Infos zu einem Wert (Klick auf Kreis oder Zeile in einer großen Ansicht)
function wertKarte(e, t, name, zeilen = []) {
  document.querySelector('.wert-karte')?.remove();
  const k = document.createElement('div');
  k.className = 'wert-karte';
  k.innerHTML = `<header><b>${esc(t)}</b><span class="grau">${esc(name || '')}</span><button class="zu" title="Schließen">×</button></header>
    <div class="wk-zeilen">${zeilen.map(([n, w]) => `<div><span>${n}</span><b>${w}</b></div>`).join('')}</div>
    <div class="bp-titel">Kurs 6 Monate</div><div class="pl wk-chart"><div class="laedt">lädt …</div></div>
    <div class="wk-knoepfe"><button data-wk="vol">Für VOL wählen</button><a href="/?wert=${encodeURIComponent(t)}&kurz=CH" target="_blank" rel="noopener">Chartanalyse ↗</a><a href="/?wert=${encodeURIComponent(t)}" target="_blank" rel="noopener">Alles zum Wert ↗</a><a href="/?wert=${encodeURIComponent(t)}&kurz=MO" target="_blank" rel="noopener">Nächster Tag ↗</a></div>`;
  document.body.appendChild(k);
  const b = k.getBoundingClientRect();
  k.style.left = Math.min(innerWidth - b.width - 12, Math.max(12, e.clientX + 14)) + 'px';
  k.style.top = Math.min(innerHeight - b.height - 12, Math.max(40, e.clientY - 40)) + 'px';
  $('.zu', k).onclick = () => k.remove();
  $('[data-wk="vol"]', k).onclick = () => { k.remove(); volWechseln(t); };
  holen('/api/chart/kerzen?ticker=' + encodeURIComponent(t) + '&intervall=1d').then((d) => {
    const n = d.c.length, a = Math.max(0, n - 126), c = d.c.slice(a), tt = d.t.slice(a);
    const lo = Math.min(...c), hi = Math.max(...c);
    plot($('.wk-chart', k), { x: [0, c.length - 1], y: [lo - (hi - lo) * .05, hi + (hi - lo) * .05], xInt: true, xFmt: (i) => datum(tt[Math.min(c.length - 1, Math.max(0, i))]).slice(0, 5), yFmt: (v) => f(v, 0),
      inhalt: (X, Y) => `<path d="${c.map((v, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(v)).join('')}" fill="none" stroke="${c.at(-1) >= c[0] ? css('--gewinn') : css('--verlust')}" stroke-width="1.5"/>`,
      hover: (mx, my, x) => { const i = Math.round(x); return c[i] != null ? `${datum(tt[i])}: ${f(c[i], 2)} (${vz((c[i] / c[0] - 1) * 100, 1)} % seit Beginn)` : ''; } });
  }).catch(() => { $('.wk-chart', k).innerHTML = '<div class="fehlt">Kurs nicht verfügbar</div>'; });
}
document.addEventListener('mousedown', (e) => { const k = document.querySelector('.wert-karte'); if (k && !k.contains(e.target) && !e.target.closest('.plot svg, [data-karte]')) k.remove(); });


BILDSCHIRME.VOL = {
  name: 'Volatilität & Gamma',
  reihen: '1.15fr 1fr 1fr',
  leisteGruppe: 'iv',
  quellen: [['Yahoo', 'Optionsketten, Kurse, VIX-Familie'], ['Eigene Aufzeichnung', 'IV-Flächen und Gamma-Stände'], ['Farbe', 'Fläche: Rot = teuer, Mint-Grau = günstig · Gamma: Mint = Calls, Rot = Puts']],
  async leiste(el) {
    const [fl, gx, sw, mo] = await Promise.all([holen(volUrl.flaeche()).catch(() => null), holen(volUrl.gamma()).catch(() => null), holen(volUrl.schw()).catch(() => null), holen(volUrl.morgen()).catch(() => null)]);
    const liste = volReihe([volTicker, ...(volListe.length > VOL_BASIS.length ? [] : ((fl && fl.ticker_liste) || []).slice(0, 6))]);
    const iv = sw?.iv, k = fl?.kennzahlen || {};
    const kacheln = [
      ['ATM-IV 30 T.', iv ? f(iv.atm30, 1) + '%' : (k.atm30 != null ? f(k.atm30, 1) + '%' : '–'), iv ? 'Quelle ' + esc(iv.quelle) : 'aus der Fläche', 'iv'],
      ['IV-Rang 1 J.', iv?.rang ? f(iv.rang.rang, 0) : '–', iv?.rang ? `Perzentil ${f(iv.rang.perzentil, 0)} · ${f(iv.rang.tief, 1)}–${f(iv.rang.hoch, 1)}` : 'zu wenig Historie', 'iv'],
      ['Realisiert 20 T.', sw ? f(sw.rv['20'], 1) + '%' : '–', sw ? `10 T. ${f(sw.rv['10'], 1)} · 1 J. ${f(sw.rv['252'], 1)}` : '', 'rv'],
      ['IV / realisiert', iv ? f(iv.verhaeltnis, 2) + '×' : '–', iv ? (iv.verhaeltnis > 1.3 ? 'Optionen teuer' : iv.verhaeltnis < .9 ? 'Optionen günstig' : 'üblich') : '', 'rv'],
      ['Skew 25 Δ', k.skew25 != null ? f(k.skew25, 1) : '–', 'Puts minus Calls, Punkte', 'iv'],
      ['Morgen ±', mo?.groesse ? f(mo.groesse.prozent, 2) + '%' : '–', mo?.groesse?.hist ? `normal ${f(mo.groesse.hist.median, 2)} %` : (mo?.groesse?.aus_index ? 'aus ' + esc(mo.groesse.aus_index) : ''), 'morgen'],
      ['Netto-Gamma', gx ? `<span class="${kl(gx.netto)}">${vz(gx.netto / 1e9, 1)}</span>` : '–', gx ? (gx.netto >= 0 ? 'Mrd. $ · bremst' : 'Mrd. $ · verstärkt') : '', 'gamma'],
      ['Flip', gx?.flip ? f(gx.flip, 1) : '–', gx?.flip ? `Kurs ${vz((gx.kurs / gx.flip - 1) * 100, 1)} % davon` : '', 'gamma'],
    ];
    el.style.gridTemplateColumns = `minmax(9rem, 1.3fr) repeat(${kacheln.length}, 1fr)`;
    el.innerHTML = `<div class="kz kz-einfach vol-wahl"><div class="n"><span>Wert</span></div><button class="wm-knopf" aria-haspopup="listbox" title="Wert wählen (auch W)">${esc(volTicker)}<span class="wm-pfeil">▾</span></button><div class="dif">${esc(fl?.name || gx?.name || '')}</div></div>` +
      kacheln.map(([n, w, u, g]) => `<div class="kz kz-einfach" data-gruppe="${g}"><div class="n"><span>${n}</span></div><div class="gross">${w}</div><div class="dif">${u}</div></div>`).join('');
    $('.wm-knopf', el).onclick = (e) => volMenue(e.currentTarget, liste);
  },
  fenster: [
    { k: 'VF', titel: 'Volatilitätsfläche: Laufzeit gegen Strike', s: 5, gruppen: ['iv'], ziel: 'vola',
      async laden(el) {
        const d = await holen(volUrl.flaeche());
        if (!d.iv || !d.iv.length) throw new Error('keine Fläche für ' + volTicker);
        const mons = d.moneyness, sp = mons.map((m, j) => j).filter((j) => mons[j] >= 85 && mons[j] <= 115);
        const alle = d.iv.flatMap((z) => sp.map((j) => z[j])).filter((x) => x != null).sort((a, b) => a - b);
        const lo = alle[Math.floor(alle.length * .05)], hi = alle[Math.floor(alle.length * .95)];
        const vortag = d.gestern?.iv;
        el.innerHTML = `<div class="vf" style="grid-template-columns:3.2rem repeat(${sp.length},1fr)"><div class="kopfz"></div>${sp.map((j) => `<div class="kopfz">${MON(mons[j])}</div>`).join('')}` +
          d.iv.map((z, i) => `<div class="kopfz links">${d.tage[i]} T.</div>` + sp.map((j) => {
            const v = z[j], g = d.geschaetzt?.[i]?.[j] ?? d.geschaetzt?.[j];
            const dv = vortag?.[i]?.[j] != null && v != null ? v - vortag[i][j] : null;
            return `<i style="background:${ivFarbe(v, lo, hi)}" class="${g === true ? 'gesch' : ''}" data-t="${d.tage[i]} Tage · Strike ${MON(mons[j])} · IV ${f(v, 1)} %${dv != null ? ` · Vortag ${vz(dv, 1)}` : ''}${g === true ? ' · geschätzt (kaum gehandelt)' : ''}">${f(v, 0)}</i>`;
          }).join('')).join('') + '</div>';
        return (d.live ? 'live ' : 'Schluss ') + (d.abgerufen ? uhrzeit(d.abgerufen) : datum(d.datum));
      },
      async gross(el) {
        const d = await holen(volUrl.flaeche());
        if (!d.iv || !d.iv.length) throw new Error('keine Fläche für ' + volTicker);
        const vgl = [['', 'keiner'], ...[['gestern', 'Vortag'], ['woche', '1 Woche'], ['monat', '1 Monat']].filter(([k]) => d[k]?.iv)];
        if (!vgl.some(([k]) => k === vfVergleich)) vfVergleich = '';
        const ref = vfVergleich ? d[vfVergleich] : null;
        const k = d.kennzahlen || {};
        el.innerHTML = knopfLeiste([volWahlGruppe(), ['Ansicht', [['3d', '3D-Fläche'], ['tabelle', 'Tabelle'], ['smile', 'Smile je Laufzeit'], ['laufzeit', 'Laufzeitstruktur']], vfModus, 'vf-modus'], ['Vergleich', vgl, vfVergleich, 'vf-vgl']]) +
          zahlen([['Kurs', f(d.kurs, 2)], ['ATM-IV 30 T.', f(k.atm30, 1) + ' %'], ['Skew 25 Δ', f(k.skew25, 1)], ['Steigung', f(k.steigung, 2)], ['Stand', (d.live ? 'live ' : 'Schluss ') + (d.abgerufen ? uhrzeit(d.abgerufen) : datum(d.datum))], ['Vergleich', ref ? datum(ref.datum) : '–']]) +
          '<div class="vf-gross"></div>';
        const box = $('.vf-gross', el), mons = d.moneyness;
        if (vfModus === '3d') {
          box.innerHTML = '<canvas class="vf3d"></canvas><div class="vf-hilfe grau">Ziehen: drehen · Mausrad: zoomen · Doppelklick: zurück' + (ref ? ' · helles Gitter = Vergleich ' + datum(ref.datum) : '') + ' · dunkel = geschätzt (kaum gehandelt)</div>';
          flaeche3d($('canvas', box), d, ref?.iv);
        } else if (vfModus === 'tabelle') {
          const alle = d.iv.flat().filter((x) => x != null).sort((a, b) => a - b);
          const lo = alle[Math.floor(alle.length * .05)], hi = alle[Math.floor(alle.length * .95)];
          box.innerHTML = `<div class="vf" style="grid-template-columns:4rem repeat(${mons.length},1fr)"><div class="kopfz"></div>${mons.map((m) => `<div class="kopfz">${MON(m)}</div>`).join('')}` +
            d.iv.map((z, i) => `<div class="kopfz links">${d.tage[i]} T.</div>` + z.map((v, j) => {
              const w = ref?.iv?.[i]?.[j], dv = v != null && w != null ? v - w : null;
              const bg = ref ? zellFarbe(dv == null ? null : -dv, 3) : ivFarbe(v, lo, hi);
              return `<i style="background:${bg}" class="${d.geschaetzt?.[i]?.[j] === true ? 'gesch' : ''}" data-t="${d.tage[i]} Tage · Strike ${MON(mons[j])} · IV ${f(v, 1)} %${w != null ? ` · Vergleich ${f(w, 1)} (${vz(dv, 1)})` : ''}">${ref ? (dv == null ? '' : vz(dv, 1)) : f(v, 1)}</i>`;
            }).join('')).join('') + '</div>' + (ref ? '<div class="vf-hilfe grau">Zahlen = Veränderung in IV-Punkten gegen ' + datum(ref.datum) + ' · Rot = teurer geworden, Mint = günstiger</div>' : '');
        } else {
          const smile = vfModus === 'smile';
          const reihen = smile ? d.iv.map((z, i) => ({ w: z, name: d.tage[i] + ' T.', i })) : mons.map((m, j) => ({ w: d.iv.map((z) => z[j]), name: MON(m), j })).filter((r) => [90, 95, 100, 105, 110].includes(mons[r.j]));
          const achse = smile ? mons.map(MON) : d.tage.map((t) => t + ' T.');
          const alleW = reihen.flatMap((r) => r.w).filter((x) => x != null), lo = Math.min(...alleW), hi = Math.max(...alleW);
          const B = 300, H = 100, n = achse.length, X = (i) => i / (n - 1) * B, Y = (v) => H - 3 - (v - lo) / ((hi - lo) || 1) * (H - 6);
          const gitter = [0, 1 / 3, 2 / 3, 1].map((q) => `<line x1="0" x2="${B}" y1="${Y(lo + (hi - lo) * q)}" y2="${Y(lo + (hi - lo) * q)}" stroke="#161c20" vector-effect="non-scaling-stroke"/>`).join('');
          const farbe = (k, gesamt) => `color-mix(in srgb, ${css('--gewinn')} ${Math.round(100 - k / Math.max(1, gesamt - 1) * 100)}%, ${css('--verlust')})`;
          const ticks = [0, 1 / 3, 2 / 3, 1].map((q) => lo + (hi - lo) * q);
          box.innerHTML = legende(reihen.map((r, k) => [r.name, farbe(k, reihen.length)])) + `<div class="vf-plot">${ticks.map((t) => `<span class="yt" style="top:${(1 - (t - lo) / ((hi - lo) || 1)) * 94 + 3}%">${f(t, 0)} %</span>`).join('')}<svg class="voll vf-linien" viewBox="0 0 ${B} ${H}" preserveAspectRatio="none">${gitter}` +
            reihen.map((r, k) => `<path d="${r.w.map((v, i) => v == null ? '' : (i && r.w[i - 1] != null ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('')}" fill="none" stroke="${farbe(k, reihen.length)}" stroke-width="1.4" vector-effect="non-scaling-stroke"/>`).join('') +
            (smile ? `<line x1="${X(mons.indexOf(100))}" x2="${X(mons.indexOf(100))}" y1="0" y2="${H}" stroke="#2a3036" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>` : '') + '</svg></div>' +
            `<div class="vf-achse">${achse.filter((_, i) => i % (smile ? 2 : 1) === 0).map((t) => `<span>${t}</span>`).join('')}</div><div class="vf-hilfe grau">${smile ? 'Je Laufzeit eine Linie: IV über die Strikes. Links höher = Puts teurer (Absicherung gegen Rückgang).' : 'Je Strike eine Linie: IV über die Laufzeiten. Fallend = kurze Zeit unruhiger als lange (Stress).'} IV ${f(lo, 0)}–${f(hi, 0)} %.</div>`;
          const svg = $('svg', box);
          svg.onmousemove = (e) => { const r = svg.getBoundingClientRect(); const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left) / r.width * (n - 1)))); zeig(e, achse[i] + ' · ' + reihen.map((q) => q.name + ' ' + f(q.w[i], 1)).join(' · ')); };
          svg.onmouseleave = () => { tip.style.display = 'none'; };
        }
        el.querySelectorAll('[data-vf-modus]').forEach((b) => { b.onclick = () => { vfModus = b.dataset.vfModus; grossNeu(); }; });
        el.querySelectorAll('[data-vf-vgl]').forEach((b) => { b.onclick = () => { vfVergleich = b.dataset.vfVgl; grossNeu(); }; });
        return volTicker + ' · ' + d.tage.length + ' Laufzeiten × ' + mons.length + ' Strikes';
      } },
    { k: 'GX', titel: 'Gamma-Leiter: Calls gegen Puts je Strike', s: 4, reihe: 2, gruppen: ['gamma'], ziel: 'gamma',
      async laden(el) {
        const d = await holen(volUrl.gamma());
        if (!d.zeilen?.length) throw new Error('keine Optionsdaten');
        el.innerHTML = zahlen([['Kurs', f(d.kurs, 2)], ['Flip', f(d.flip, 1)], ['Call Wall', f(d.call_wall, 0)], ['Put Wall', f(d.put_wall, 0)]]) + gammaLeiter(d, 4.5);
        return (d.live ? 'live ' : '') + uhrzeit(d.zeit);
      },
      gross: gammaGross(() => volTicker, true),
    },
    { k: 'MO', titel: 'Nächster Handelstag', s: 3, gruppen: ['morgen'], ziel: 'morgen',
      async laden(el) {
        const d = await holen(volUrl.morgen());
        const g = d.groesse || {}, m = d.modell || {};
        const zonen = m.test?.kalibrierung || [];
        el.innerHTML = zahlen([['Eingepreist', '±' + f(g.prozent, 2) + '%'], ['Spanne', `${f(d.kurs * (1 - g.prozent / 100), 1)}–${f(d.kurs * (1 + g.prozent / 100), 1)}`], ['normal', f(g.hist?.median, 2) + '%']]) +
          `<div class="mo-zonen">${zonen.map((z, i) => `<div class="${i === m.zone ? 'an' : ''}" data-t="${esc(z.name)}: eingetreten ${f(z.eingetreten, 1)} % gegen normal ${f(z.basis, 1)} % · Ø Folgetag ${vz(z.schnitt, 2)} % · n ${z.n} · p ${f(z.p_wert, 2)}"><span>${esc(z.name)}</span><b class="${kl(z.eingetreten - z.basis)}">${f(z.eingetreten, 0)}%</b></div>`).join('')}</div>
          <div class="mo-satz">Richtungssignal: <b>${esc(zonen[m.zone]?.name || '–')}</b> · P(steigt) ${f(m.p_hoch, 1)} % (${f(m.spanne?.[0], 0)}–${f(m.spanne?.[1], 0)}) gegen normal ${f(d.richtung?.basis, 1)} %.<br><span class="grau">Modell außerhalb der Stichprobe: Treffer ${f(m.test?.treffer, 1)} % gegen „steigt immer“ ${f(m.test?.immer_hoch, 1)} %, n ${m.test?.n}.</span></div>`;
        return 'für ' + datum(d.naechster_tag);
      },
      async gross(el) {
        const d = await holen(volUrl.morgen());
        const g = d.groesse || {}, m = d.modell || {}, rz = d.richtung || {};
        const sig = (g.prozent || 0) / 0.8;   // eingepreiste Bewegung ≈ 0,8 σ
        el.innerHTML = knopfLeiste([volWahlGruppe()]) + zahlen([['Kurs', f(d.kurs, 2)], ['Eingepreist', '±' + f(g.prozent, 2) + ' %'], ['1 σ', '±' + f(sig, 2) + ' %'], ['68 %-Spanne', `${f(d.kurs * (1 - sig / 100), 1)}–${f(d.kurs * (1 + sig / 100), 1)}`], ['Normaler Tag (3 J.)', f(g.hist?.median, 2) + ' %'], ['Tage größer als eingepreist', f(g.hist?.anteil_groesser, 0) + ' %'], ['P(steigt)', f(m.p_hoch, 1) + ' %'], ['normal', f(rz.basis, 1) + ' %']]) +
          `<div class="g4"><div><div class="bp-titel">Kurs morgen: so verteilt der Optionsmarkt die Möglichkeiten (Normalverteilung, σ aus dem Straddle) · darüberfahren</div><div class="pl pl-glocke"></div></div>
          <div><div class="bp-titel">Richtungssignal: Trefferquote je Zone außerhalb der Stichprobe (${m.test?.von}–heute, n ${m.test?.n})</div><div class="pl pl-zonen"></div></div>
          <div><div class="bp-titel">Einzelfaktoren: Anstiegs-Quote je Stufe gegen normal ${f(rz.basis, 1)} % (heute umrandet)</div><div class="faktoren"></div></div>
          <div><div class="bp-titel">Heute im Vergleich zu allen bisherigen Vorhersagen (Rang ${f(m.perzentil, 0)} %)</div><div class="pl pl-vert"></div></div></div>`;
        const k = d.kurs, s = sig / 100 * k;
        plot($('.pl-glocke', el), { x: [k - 3.2 * s, k + 3.2 * s], y: [0, 1.1], xName: 'Schlusskurs morgen', yName: 'Wahrscheinlichkeit', yTicks: [], xFmt: (v) => f(v, 0),
          inhalt: (X, Y) => {
            const pts = []; for (let q = -3.2; q <= 3.2001; q += 0.05) pts.push([k + q * s, Math.exp(-q * q / 2)]);
            const fl = (a, b) => { const p = pts.filter(([x]) => x >= k + a * s - 1e-9 && x <= k + b * s + 1e-9); return `M${X(p[0][0])} ${Y(0)}` + p.map(([x, y]) => `L${X(x)} ${Y(y)}`).join('') + `L${X(p.at(-1)[0])} ${Y(0)}Z`; };
            return `<path d="${fl(-2, 2)}" fill="${css('--feld')}" opacity=".13"/><path d="${fl(-1, 1)}" fill="${css('--feld')}" opacity=".22"/>` +
              `<path d="${pts.map(([x, y], i) => (i ? 'L' : 'M') + X(x) + ' ' + Y(y)).join('')}" fill="none" stroke="${css('--text')}" stroke-width="1.5"/>` +
              `<line x1="${X(k)}" x2="${X(k)}" y1="${Y(0)}" y2="${Y(1.05)}" stroke="${css('--gewinn')}"/><text x="${X(k) + 4}" y="${Y(1.04)}" class="at" style="fill:var(--gewinn)">heute ${f(k, 1)}</text>` +
              [-1, 1, -2, 2].map((q) => `<text x="${X(k + q * s)}" y="${Y(0.04)}" text-anchor="middle" class="at">${q > 0 ? '+' : '−'}${Math.abs(q)} σ</text>`).join('');
          },
          hover: (mx, my, x) => `Kurs ${f(x, 1)} (${vz((x / k - 1) * 100, 2)} %) · schließt darüber: ${f((1 - normCdf((x - k) / s)) * 100, 0)} % · darunter: ${f(normCdf((x - k) / s) * 100, 0)} %` });
        const zn = m.test?.kalibrierung || [];
        const lo = Math.min(...zn.map((z) => Math.min(z.vorhergesagt, z.eingetreten)), rz.basis) - 3, hi = Math.max(...zn.map((z) => Math.max(z.vorhergesagt, z.eingetreten)), rz.basis) + 3;
        plot($('.pl-zonen', el), { x: [-0.5, zn.length - 0.5], y: [lo, hi], xTicks: [], yName: 'Tage mit Anstieg %', yFmt: (v) => f(v, 0),
          inhalt: (X, Y, W, H) => zn.map((z, i) => `<rect x="${X(i) - 16}" width="14" y="${Y(z.vorhergesagt)}" height="${Y(lo) - Y(z.vorhergesagt)}" fill="${css('--grau')}" opacity=".5"/><rect x="${X(i) + 2}" width="14" y="${Y(z.eingetreten)}" height="${Y(lo) - Y(z.eingetreten)}" fill="${z.eingetreten >= z.basis ? css('--gewinn') : css('--verlust')}" opacity=".85"/>` +
            (i === m.zone ? `<rect x="${X(i) - 30}" y="${Y(hi) + 2}" width="60" height="${Y(lo) - Y(hi) - 2}" fill="none" stroke="${css('--gewinn')}" stroke-dasharray="3 2"/><text x="${X(i)}" y="${Y(hi) + 14}" text-anchor="middle" class="at" style="fill:var(--gewinn)">heute</text>` : '') +
            `<text x="${X(i)}" y="${H - 22}" text-anchor="middle" class="at">${esc(z.name)}</text><text x="${X(i)}" y="${H - 9}" text-anchor="middle" class="at" style="opacity:.6">n ${z.n} · p ${f(z.p_wert, 2)}</text>`).join('') +
            `<line x1="${X(-0.5)}" x2="${X(zn.length - 0.5)}" y1="${Y(rz.basis)}" y2="${Y(rz.basis)}" stroke="${css('--text')}" stroke-dasharray="4 3"/><text x="${X(zn.length - 0.5) - 4}" y="${Y(rz.basis) - 4}" text-anchor="end" class="at">normal ${f(rz.basis, 1)} %</text>`,
          hover: (mx, my, x) => { const z = zn[Math.round(x)]; return z ? `${esc(z.name)} (Rang ${z.rang[0]}–${z.rang[1]} %): vorhergesagt ${f(z.vorhergesagt, 1)} %, eingetreten ${f(z.eingetreten, 1)} % · Ø Folgetag ${vz(z.schnitt, 2)} % · n ${z.n} · p ${f(z.p_wert, 2)}<br><span style="opacity:.6">grau = vorhergesagt, farbig = eingetreten</span>` : ''; } });
        $('.faktoren', el).innerHTML = (rz.zeilen || []).map((z) => `<div class="fk"><div class="fk-n">${z.auffaellig ? '<i class="led"></i>' : ''}${esc(z.name)} <span class="grau">heute: ${esc(z.zustand)} · p ${f(z.p_wert, 2)}</span></div><div class="fk-st">${z.stufen.map((st) => `<div class="${st.heute ? 'an' : ''}" data-t="${esc(st.text)}: steigt in ${f(st.quote, 1)} % der Fälle · Ø ${vz(st.schnitt, 2)} % · n ${st.n}"><span class="nb2"><i style="height:${Math.max(4, Math.min(100, 50 + (st.quote - rz.basis) * 8))}%;background:${st.quote >= rz.basis ? css('--gewinn') : css('--verlust')}"></i></span><small>${esc(st.text.replace(/\s*\(.*\)/, ''))}</small><b>${f(st.quote, 0)} %</b></div>`).join('')}</div></div>`).join('');
        const vt = m.verteilung || { kanten: [], anzahl: [] };
        if (vt.anzahl.length) plot($('.pl-vert', el), { x: [vt.kanten[0], vt.kanten.at(-1)], y: [0, Math.max(...vt.anzahl) * 1.12], xName: 'vorhergesagte Wahrscheinlichkeit für Anstieg %', yName: 'Tage', xFmt: (v) => f(v, 0), yFmt: (v) => f(v, 0),
          inhalt: (X, Y) => vt.anzahl.map((a, i) => `<rect x="${X(vt.kanten[i]) + .5}" width="${Math.max(1, X(vt.kanten[i + 1]) - X(vt.kanten[i]) - 1)}" y="${Y(a)}" height="${Y(0) - Y(a)}" fill="${css('--grau')}" opacity=".55"/>`).join('') +
            `<line x1="${X(m.p_hoch)}" x2="${X(m.p_hoch)}" y1="${Y(0)}" y2="${Y(Math.max(...vt.anzahl))}" stroke="${css('--gewinn')}" stroke-width="2"/><text x="${X(m.p_hoch) + 4}" y="${Y(Math.max(...vt.anzahl)) + 10}" class="at" style="fill:var(--gewinn)">heute ${f(m.p_hoch, 1)} %</text>` +
            `<line x1="${X(rz.basis)}" x2="${X(rz.basis)}" y1="${Y(0)}" y2="${Y(Math.max(...vt.anzahl))}" stroke="${css('--text')}" stroke-dasharray="4 3"/><text x="${X(rz.basis) - 4}" y="${Y(Math.max(...vt.anzahl)) + 26}" text-anchor="end" class="at">normal ${f(rz.basis, 1)} %</text>`,
          hover: (mx, my, x) => { const i = vt.kanten.findIndex((kk, j) => x >= kk && x < vt.kanten[j + 1]); return i >= 0 ? `${f(vt.kanten[i], 1)}–${f(vt.kanten[i + 1], 1)} %: ${vt.anzahl[i]} Tage` : ''; } });
        return volTicker + ' · für ' + datum(d.naechster_tag);
      }
    },
    { k: 'KEGEL', titel: 'Vola-Kegel: heute gegen 3 Jahre', s: 3, gruppen: ['rv'], ziel: 'vola',
      async laden(el) {
        const d = await holen(volUrl.schw());
        const k = d.kegel || [];
        const hi = Math.max(...k.map((x) => Math.max(x.q75 * 1.6, x.jetzt))) || 1;
        el.innerHTML = `<div class="kegel">${k.map((x) => `<div class="kz-z" data-t="${x.fenster} Tage · heute ${f(x.jetzt, 1)} % · Perzentil ${f(x.perzentil, 0)} · Median ${f(x.median, 1)} · Spanne ${f(x.min, 1)}–${f(x.max, 1)}">
          <span class="grau">${x.fenster} T.</span><span class="kb"><i class="sp" style="left:${x.min / hi * 100}%;width:${(Math.min(x.max, hi) - x.min) / hi * 100}%"></i><i class="iq" style="left:${x.q25 / hi * 100}%;width:${(x.q75 - x.q25) / hi * 100}%"></i><i class="md" style="left:${x.median / hi * 100}%"></i><i class="jt ${x.perzentil >= 80 ? 'hoch' : ''}" style="left:${Math.min(x.jetzt, hi) / hi * 100}%"></i></span><span class="z">${f(x.jetzt, 1)}</span><span class="z grau">${f(x.perzentil, 0)}.</span></div>`).join('')}</div>` +
          legende([['heute', css('--text')], ['mittlere Hälfte', css('--feld')], ['Median', css('--grau')]]);
        return 'Perzentil gegen 3 J.';
      },
      async gross(el) {
        const d = await holen(volUrl.schw());
        const k = d.kegel || [];
        el.innerHTML = knopfLeiste([volWahlGruppe()]) + zahlen([['Real. 10 T.', f(d.rv['10'], 1) + ' %'], ['20 T.', f(d.rv['20'], 1) + ' %'], ['60 T.', f(d.rv['60'], 1) + ' %'], ['1 Jahr', f(d.rv['252'], 1) + ' %'], ['Parkinson 20 T.', f(d.parkinson20, 1) + ' %'], ['Yang-Zhang 20 T.', f(d.yang_zhang20, 1) + ' %'], ['ATR 14', f(d.atr, 2) + ' (' + f(d.atr_prozent, 2) + ' %)'], ['IV 30 T.', d.iv ? f(d.iv.atm30, 1) + ' %' : '–']]) +
          `<div class="g2"><div><div class="bp-titel">Vola-Kegel: Spanne der realisierten Schwankung je Zeitfenster über 3 Jahre, heute als Linie${d.iv ? ', IV als Raute' : ''}</div><div class="pl pl-kegel"></div></div>
          <div><div class="bp-titel">Realisierte Schwankung 20 Tage im letzten Jahr${d.iv ? ' gegen IV' : ''} · Mausrad zoomt</div>${legende([['real. 20 T.', css('--text')], ['IV', css('--gewinn')]])}<svg class="voll"></svg></div></div>
          <div class="vf-hilfe grau">Parkinson nutzt Hoch und Tief, Yang-Zhang zusätzlich Eröffnung und Nacht: beide genauer als nur Schlusskurse. Liegt die heutige Linie am oberen Rand des Kegels, ist der Wert so unruhig wie selten in 3 Jahren.</div>`;
        const lx = (t) => Math.log(t), hi = Math.max(...k.map((x) => Math.max(x.max, x.jetzt)));
        plot($('.pl-kegel', el), { x: [lx(k[0].fenster) - .15, lx(k.at(-1).fenster) + .15], y: [0, hi * 1.05], xTicks: k.map((x) => lx(x.fenster)), xFmt: (v) => Math.round(Math.exp(v)) + ' T.', xName: 'Zeitfenster (Handelstage)', yName: 'Schwankung annualisiert %', yFmt: (v) => f(v, 0),
          inhalt: (X, Y) => {
            const band = (a, b) => `M${k.map((x) => X(lx(x.fenster)) + ' ' + Y(x[a])).join('L')}L${k.slice().reverse().map((x) => X(lx(x.fenster)) + ' ' + Y(x[b])).join('L')}Z`;
            const lin = (a) => k.map((x, i) => (i ? 'L' : 'M') + X(lx(x.fenster)) + ' ' + Y(x[a])).join('');
            return `<path d="${band('min', 'max')}" fill="${css('--feld')}" opacity=".08"/><path d="${band('q25', 'q75')}" fill="${css('--feld')}" opacity=".22"/>` +
              `<path d="${lin('median')}" fill="none" stroke="${css('--grau')}" stroke-dasharray="4 3"/><path d="${lin('jetzt')}" fill="none" stroke="${css('--text')}" stroke-width="2"/>` +
              k.map((x) => `<circle cx="${X(lx(x.fenster))}" cy="${Y(x.jetzt)}" r="3.5" fill="${x.perzentil >= 80 ? css('--verlust') : css('--text')}"/>`).join('') +
              (d.iv ? `<path d="M${X(lx(30))} ${Y(d.iv.atm30) - 6}l6 6l-6 6l-6 -6Z" fill="${css('--gewinn')}"/>` : '');
          },
          hover: (mx, my, x) => { const z = k.reduce((a, b) => Math.abs(lx(b.fenster) - x) < Math.abs(lx(a.fenster) - x) ? b : a, k[0]); return `${z.fenster} Tage: heute ${f(z.jetzt, 1)} % (Perzentil ${f(z.perzentil, 0)}) · Median ${f(z.median, 1)} · mittlere Hälfte ${f(z.q25, 1)}–${f(z.q75, 1)} · Spanne ${f(z.min, 1)}–${f(z.max, 1)}`; } });
        const v = d.verlauf;
        linien($('.g2 svg', el), [{ w: v.rv20, farbe: css('--text'), name: 'RV20' }, { w: v.iv || [], farbe: css('--gewinn'), name: 'IV' }], v.daten.map(datum), { gemeinsam: true, stellen: 1 });
        return volTicker + ' · Stand ' + datum(d.stand);
      }
    },
    { k: 'IVRV', titel: 'IV gegen realisiert, 1 Jahr', s: 2, gruppen: ['iv', 'rv'], ziel: 'vola',
      async laden(el) {
        const v = (await holen(volUrl.schw())).verlauf;
        el.innerHTML = legende([['IV', css('--gewinn')], ['real. 20 T.', css('--text')]]) + '<svg class="voll"></svg>';
        linien($('svg', el), [{ w: v.iv || [], farbe: css('--gewinn'), name: 'IV' }, { w: v.rv20, farbe: css('--text'), name: 'RV20' }], v.daten.map(datum), { gemeinsam: true, stellen: 1 });
        return v.daten.length + ' Tage';
      },
      async gross(el) {
        const d = await holen(volUrl.schw()), v = d.verlauf, n0 = v.daten.length, a = Math.max(0, n0 - ivrvBereich.n);
        const daten = v.daten.slice(a), rv = v.rv20.slice(a), iv = (v.iv || []).slice(a);
        const pr = iv.map((x, i) => x != null && rv[i] != null ? x - rv[i] : null), gueltig = pr.filter((x) => x != null);
        el.innerHTML = knopfLeiste([volWahlGruppe(), ['Zeitraum', [[63, '3 M.'], [126, '6 M.'], [252, '1 J.']], ivrvBereich.n, 'ivrv']]) +
          zahlen([['IV heute', f(iv.at(-1), 1) + ' %'], ['real. 20 T.', f(rv.at(-1), 1) + ' %'], ['Prämie heute', `<span class="${kl(-(pr.at(-1)))}">${vz(pr.at(-1), 1)} Pkt.</span>`], ['Ø Prämie', vz(gueltig.reduce((q, x) => q + x, 0) / (gueltig.length || 1), 1) + ' Pkt.'], ['Tage IV über real.', f(gueltig.filter((x) => x > 0).length / (gueltig.length || 1) * 100, 0) + ' %'], ['IV-Quelle', esc(d.iv?.quelle || '–')]]) +
          `<div class="g1"><div><div class="bp-titel">IV (30 Tage) gegen tatsächliche Schwankung der letzten 20 Tage · Mausrad zoomt</div>${legende([['IV', css('--gewinn')], ['real. 20 T.', css('--text')]])}<svg class="voll a"></svg></div>
          <div><div class="bp-titel">Prämie = IV minus realisiert: über 0 (rot) war mehr Bewegung eingepreist, als dann kam</div><div class="pl pl-pr"></div></div></div>`;
        linien($('svg.a', el), [{ w: iv, farbe: css('--gewinn'), name: 'IV' }, { w: rv, farbe: css('--text'), name: 'RV20' }], daten.map(datum), { gemeinsam: true, stellen: 1 });
        const m = Math.max(...gueltig.map(Math.abs)) || 1, n = pr.length;
        plot($('.pl-pr', el), { x: [0, n], y: [-m, m], xInt: true, xFmt: (i) => datum(daten[Math.min(n - 1, Math.max(0, i))]), yName: 'Punkte', yFmt: (q) => vz(q, 0),
          inhalt: (X, Y) => pr.map((q, i) => q == null ? '' : `<rect x="${X(i)}" width="${Math.max(1, X(1) - X(0) - .5)}" y="${Math.min(Y(q), Y(0))}" height="${Math.abs(Y(q) - Y(0))}" fill="${q >= 0 ? css('--verlust') : css('--feld')}" opacity=".8"/>`).join(''),
          hover: (mx, my, x) => { const i = Math.floor(x); return pr[i] != null ? `${datum(daten[i])}: IV ${f(iv[i], 1)} · real. ${f(rv[i], 1)} · Prämie ${vz(pr[i], 1)}` : ''; } });
        el.querySelectorAll('[data-ivrv]').forEach((b) => { b.onclick = () => { ivrvBereich.n = +b.dataset.ivrv; grossNeu(); }; });
        return volTicker;
      }
    },
    { k: 'BAND', titel: 'Eingepreist gegen echt, 60 Tage', s: 3, gruppen: ['morgen', 'rv'], ziel: 'morgen',
      async laden(el) {
        const b = (await holen(volUrl.morgen())).band;
        if (!b?.daten?.length) throw new Error('kein Verlauf');
        const B = 300, H = 100, n = b.daten.length;
        const mx = Math.max(...b.sigma, ...b.bewegung.map(Math.abs)) * 1.05;
        const y = (v) => H / 2 - v / mx * (H / 2 - 2), x = (i) => (i + .5) / n * B;
        let pfadO = '', pfadU = '';
        b.sigma.forEach((s, i) => { pfadO += (i ? 'L' : 'M') + x(i) + ' ' + y(s); pfadU = 'L' + x(i) + ' ' + y(-s) + pfadU; });
        el.innerHTML = zahlen([['im Band', f(b.im_band, 0) + '%'], ['richtig wäre', f(b.erwartet_im_band, 0) + '%'], ['echt / eingepreist', f(b.verhaeltnis, 2) + '×']]) +
          `<svg class="voll" viewBox="0 0 ${B} ${H}" preserveAspectRatio="none"><path d="${pfadO}${pfadU.replace(/^L/, 'L')}Z" fill="${css('--feld')}" opacity=".14"/>` +
          b.bewegung.map((v, i) => `<rect x="${x(i) - B / n * .3}" width="${B / n * .6}" y="${Math.min(y(v), H / 2)}" height="${Math.abs(y(v) - H / 2)}" fill="${Math.abs(v) > b.sigma[i] ? css('--verlust') : css('--grau')}" data-t="${datum(b.daten[i])} · Bewegung ${vz(v, 2)} % · Band ±${f(b.sigma[i], 2)} %"/>`).join('') + '</svg>';
        return esc(b.quelle || '');
      },
      async gross(el) {
        const b = (await holen(volUrl.morgen())).band;
        const z = b.bewegung.map((v, i) => v / b.sigma[i]), n = z.length;
        const ueber2 = z.filter((x) => Math.abs(x) > 2).length;
        const groesste = z.map((q, i) => ({ q, i })).sort((a, c) => Math.abs(c.q) - Math.abs(a.q)).slice(0, 10);
        el.innerHTML = knopfLeiste([volWahlGruppe()]) + zahlen([['Tage', n], ['im ±1 σ-Band', f(b.im_band, 0) + ' %'], ['richtig eingepreist wäre', f(b.erwartet_im_band, 0) + ' %'], ['über 2 σ', `${ueber2} (normal ${f(n * 0.0455, 1)})`], ['echt / eingepreist', f(b.verhaeltnis, 2) + '×'], ['Urteil', b.verhaeltnis < 0.9 ? 'Optionen eher zu teuer' : b.verhaeltnis > 1.1 ? 'Optionen eher zu billig' : 'passend eingepreist']]) +
          `<div class="g2 g2-hoch"><div style="grid-column:1/-1"><div class="bp-titel">Tagesbewegung gegen das am Vortag eingepreiste ±1 σ-Band (${esc(b.quelle)}) · rot = außerhalb</div><div class="pl pl-band"></div></div>
          <div><div class="bp-titel">Verteilung: Bewegung geteilt durch eingepreistes σ, gestrichelt = Normalverteilung</div><div class="pl pl-hist"></div></div>
          <div><div class="bp-titel">Größte Überraschungen</div><table><thead><tr><th>Tag</th><th>Bewegung</th><th>Band</th><th>σ</th></tr></thead><tbody>${groesste.map(({ q, i }) => `<tr><td>${datum(b.daten[i])}</td><td class="z ${kl(b.bewegung[i])}">${vz(b.bewegung[i], 2)} %</td><td class="z grau">±${f(b.sigma[i], 2)}</td><td class="z" style="background:${zellFarbe(-Math.abs(q) + 1, 2)}">${vz(q, 1)}</td></tr>`).join('')}</tbody></table></div></div>`;
        const mx = Math.max(...b.sigma, ...b.bewegung.map(Math.abs)) * 1.05;
        plot($('.pl-band', el), { x: [0, n], y: [-mx, mx], xInt: true, xFmt: (i) => datum(b.daten[Math.min(n - 1, Math.max(0, i))]), yName: 'Bewegung %', yFmt: (q) => vz(q, 1),
          inhalt: (X, Y) => `<path d="M${b.sigma.map((q, i) => X(i + .5) + ' ' + Y(q)).join('L')}L${b.sigma.map((q, i) => [X(i + .5), Y(-q)]).reverse().map((p) => p.join(' ')).join('L')}Z" fill="${css('--feld')}" opacity=".15"/>` +
            b.bewegung.map((v, i) => `<rect x="${X(i + .2)}" width="${Math.max(1, X(.6) - X(0))}" y="${Math.min(Y(v), Y(0))}" height="${Math.abs(Y(v) - Y(0))}" fill="${Math.abs(v) > b.sigma[i] ? css('--verlust') : css('--grau')}"/>`).join(''),
          hover: (m0, m1, x) => { const i = Math.floor(x); return b.daten[i] ? `${datum(b.daten[i])}: Bewegung ${vz(b.bewegung[i], 2)} % · Band ±${f(b.sigma[i], 2)} % · ${vz(z[i], 2)} σ` : ''; } });
        const kanten = []; for (let q = -4; q <= 4.001; q += 0.5) kanten.push(q);
        const anz = kanten.slice(0, -1).map((k0, j) => z.filter((q) => q >= k0 && q < kanten[j + 1]).length);
        const ym = Math.max(...anz, n * 0.2) * 1.1;
        plot($('.pl-hist', el), { x: [-4, 4], y: [0, ym], xName: 'Bewegung in eingepreisten σ', yName: 'Tage', xFmt: (v) => vz(v, 0), yFmt: (v) => f(v, 0),
          inhalt: (X, Y) => anz.map((a, j) => `<rect x="${X(kanten[j]) + 1}" width="${X(kanten[j + 1]) - X(kanten[j]) - 2}" y="${Y(a)}" height="${Y(0) - Y(a)}" fill="${Math.abs(kanten[j] + .25) > 1 ? css('--verlust') : css('--grau')}" opacity=".7"/>`).join('') +
            `<path d="${Array.from({ length: 81 }, (_, i) => -4 + i * 0.1).map((q, i) => (i ? 'L' : 'M') + X(q) + ' ' + Y(n * 0.5 * Math.exp(-q * q / 2) / Math.sqrt(2 * Math.PI))).join('')}" fill="none" stroke="${css('--text')}" stroke-dasharray="4 3"/>`,
          hover: (m0, m1, x) => { const j = kanten.findIndex((k0, jj) => x >= k0 && x < kanten[jj + 1]); return j >= 0 ? `${vz(kanten[j], 1)} bis ${vz(kanten[j + 1], 1)} σ: ${anz[j]} Tage (normal ${f(n * (normCdf(kanten[j + 1]) - normCdf(kanten[j])), 1)})` : ''; } });
        return volTicker + ' · ' + n + ' Tage';
      }
    },
    { k: 'TERM', titel: 'ATM-IV, Skew und Steigung im Verlauf', s: 3, gruppen: ['iv'], ziel: 'vola',
      async laden(el) {
        const d = await holen(volUrl.flaeche());
        const v = [...(d.verlauf || [])];
        if (v.length < 2) throw new Error('noch zu wenig gespeicherte Tage');
        el.innerHTML = '<div class="sm sm3"></div>';
        const reihen = [['ATM-IV 30 T.', 'atm30', css('--gewinn')], ['Skew 25 Δ', 'skew25', css('--verlust')], ['Steigung', 'steigung', css('--text')]];
        $('.sm', el).innerHTML = reihen.map(([n, k]) => `<div><div class="k"><span>${n}</span><b>${f(v.at(-1)[k], 2)}</b></div><svg></svg></div>`).join('');
        $('.sm', el).querySelectorAll('svg').forEach((s, i) => linien(s, [{ w: v.map((x) => x[reihen[i][1]]), farbe: reihen[i][2] }], v.map((x) => datum(x.datum))));
        return v.length + ' Tage gespeichert';
      },
      async gross(el) {
        const d = await holen(volUrl.flaeche());
        const v = d.verlauf || [], tv = d.tagesverlauf || [], e = d.einordnung || {};
        const reihen = [['ATM-IV 30 Tage', 'atm30', css('--gewinn'), 'Wie teuer Optionen am Geld sind'], ['Skew 25 Δ', 'skew25', css('--verlust'), 'Puts minus Calls gleicher Entfernung: höher = mehr Angst vor Rückgang'], ['Steigung', 'steigung', css('--text'), 'Lange minus kurze Laufzeit: unter 0 = Stress']];
        el.innerHTML = knopfLeiste([volWahlGruppe()]) +
          `<div class="g3">${reihen.map(([n, k, c, t]) => `<div><div class="bp-titel">${n} · heute ${f(v.at(-1)?.[k], 2)} · <span class="${e[k]?.stufe === 'normal' ? '' : 'minus'}">${esc(e[k]?.stufe || '')}</span></div><div class="vf-hilfe grau">${t}. ${esc(e[k]?.text || '')}</div><svg class="voll" data-k="${k}"></svg></div>`).join('')}</div>
          <div class="g2"><div><div class="bp-titel">Heute im Tagesverlauf (Aufnahmen alle 30 Min. im US-Handel)</div><table><thead><tr><th>Zeit</th><th>Kurs</th><th>ATM-IV</th><th>Skew</th><th>Steigung</th></tr></thead><tbody>${tv.map((x) => `<tr><td>${uhrzeit(x.zeit)}</td><td class="z">${f(x.kurs, 2)}</td><td class="z">${f(x.atm30, 2)}</td><td class="z">${f(x.skew25, 2)}</td><td class="z">${f(x.steigung, 2)}</td></tr>`).join('') || '<tr><td colspan="5" class="grau">noch keine Aufnahme heute</td></tr>'}</tbody></table></div>
          <div><div class="bp-titel">Termine, die in der Fläche eingepreist sind</div><table><tbody>${(d.termine || []).map((t) => `<tr><td>${datum(t.datum)}</td><td class="z grau">in ${t.tage} T.</td><td class="txt">${esc(t.name)}</td></tr>`).join('') || '<tr><td class="grau">keine</td></tr>'}</tbody></table></div></div>`;
        el.querySelectorAll('svg[data-k]').forEach((svg) => { const k = svg.dataset.k, r0 = reihen.find((q) => q[1] === k); linien(svg, [{ w: v.map((x) => x[k]), farbe: r0[2], name: r0[0] }], v.map((x) => datum(x.datum))); });
        return volTicker + ' · ' + v.length + ' Tage gespeichert';
      }
    },
    { k: 'UNRUH', titel: 'Unruhige Positionen im Depot', s: 4, gruppen: ['rv'], ziel: 'vola',
      async laden(el) {
        const p = ((await holen('/api/schwankung/depot')).positionen || []).slice().sort((a, b) => (b.verhaeltnis || 0) - (a.verhaeltnis || 0));
        el.innerHTML = `<table><thead><tr><th>Wert</th><th data-t="Schwankung 20 Tage, annualisiert">20 T.</th><th data-t="gegen eigenen Median des letzten Jahres">× normal</th><th>Perz.</th><th>ATR</th><th style="width:30%">60 Tage</th></tr></thead><tbody>` +
          p.map((x) => `<tr class="klickbar" data-vol-wert="${esc(x.ticker)}" data-t="${esc(x.name)} · Klick: als Wert oben wählen"><td>${x.stufe === 'unruhig' ? '<i class="led rot"></i>' : ''}${esc(x.ticker)}</td><td class="z">${f(x.rv20, 0)}</td><td class="z" style="background:${zellFarbe(-(x.verhaeltnis - 1), 1.5)}">${f(x.verhaeltnis, 2)}</td><td class="z grau">${f(x.perzentil, 0)}</td><td class="z grau">${f(x.atr_prozent, 1)}%</td><td><svg class="mini" viewBox="0 0 100 14" preserveAspectRatio="none">${spur(x.verlauf || [], 100, 14, x.stufe === 'unruhig' ? css('--verlust') : css('--grau'))}</svg></td></tr>`).join('') + '</tbody></table>';
        el.ondblclick = (e) => { const t = e.target.closest('[data-vol-wert]')?.dataset.volWert; if (t) { volTicker = t; try { localStorage.setItem('terminalVol', t); } catch {} bildLaden(true); } };
        return p.filter((x) => x.stufe === 'unruhig').length + ' unruhig · Doppelklick wählt';
      },
      async gross(el) {
        const p = ((await holen('/api/schwankung/depot')).positionen || []).filter((x) => x.verhaeltnis != null);
        const sortiert = p.slice().sort((a, b) => b.verhaeltnis - a.verhaeltnis);
        el.innerHTML = zahlen([['Positionen', p.length], ['unruhig', p.filter((x) => x.stufe === 'unruhig').length], ['ruhig', p.filter((x) => x.stufe === 'ruhig').length], ['Ø × normal (nach Gewicht)', f(p.reduce((q, x) => q + x.verhaeltnis * (x.gewicht || 0), 0) / (p.reduce((q, x) => q + (x.gewicht || 0), 0) || 1), 2)]]) +
          `<div class="g2"><div><div class="bp-titel">Schwankung heute gegen das eigene Normal (x) und gegen 3 Jahre (y) · Größe = Anteil im Depot · Klick: mehr Infos · Mausrad/Knöpfe: zoomen · Ziehen: verschieben</div><div class="pl pl-st"></div></div>
          <div><div class="bp-titel">20-Tage-Schwankung der letzten 60 Tage, gleiche Achse für alle</div><div class="sm unr">${sortiert.map((x) => `<div data-t="${esc(x.name)} · ${f(x.rv20, 0)} % · ${f(x.verhaeltnis, 2)}× normal"><div class="k"><span>${esc(x.ticker)}</span><b class="${x.stufe === 'unruhig' ? 'minus' : ''}">${f(x.verhaeltnis, 1)}×</b></div><svg></svg></div>`).join('')}</div></div></div>`;
        const xm = Math.max(...p.map((x) => x.verhaeltnis)) * 1.1, gm = Math.max(...p.map((x) => x.gewicht || 0)) || 1;
        const rad = (x) => 4 + Math.sqrt((x.gewicht || 0) / gm) * 12;
        const treffer = (mx, my, X, Y) => p.find((z) => Math.hypot(X(z.verhaeltnis) - mx, Y(z.perzentil) - my) < rad(z) + 3);
        plot($('.pl-st', el), { x: [0, Math.max(2, xm)], y: [0, 110], yTicks: [0, 25, 50, 75, 100], xName: 'Schwankung 20 T. im Verhältnis zum eigenen Median des letzten Jahres', yName: 'Perzentil gegen 3 Jahre', xFmt: (v) => f(v, 1) + '×', yFmt: (v) => f(v, 0),
          inhalt: (X, Y) => `<rect x="${X(1.5)}" y="${Y(100)}" width="${X(Math.max(2, xm)) - X(1.5)}" height="${Y(0) - Y(100)}" fill="${css('--verlust')}" opacity=".06"/><line x1="${X(1)}" x2="${X(1)}" y1="${Y(0)}" y2="${Y(100)}" stroke="${css('--grau')}" stroke-dasharray="4 3"/><text x="${X(1.5) + 4}" y="${Y(107)}" class="at" style="fill:var(--verlust)">unruhig ab 1,5×</text><text x="${X(1) + 4}" y="${Y(3)}" class="at">normal</text>` +
            p.map((x) => `<circle cx="${X(x.verhaeltnis)}" cy="${Y(x.perzentil)}" r="${rad(x)}" fill="${x.stufe === 'unruhig' ? css('--verlust') : x.stufe === 'ruhig' ? css('--feld') : css('--grau')}" opacity=".55" stroke="${css('--text')}" stroke-opacity=".3"/><text x="${X(x.verhaeltnis)}" y="${Y(x.perzentil) - rad(x) - 3}" text-anchor="middle" class="at" style="fill:var(--text)">${esc(x.ticker)}</text>`).join(''),
          hover: (mx, my, x, y, X, Y) => { const q = treffer(mx, my, X, Y); return q ? `${esc(q.name)} (${esc(q.ticker)}): ${f(q.rv20, 0)} % · ${f(q.verhaeltnis, 2)}× normal (Median ${f(q.median_jahr, 0)} %) · Perzentil ${f(q.perzentil, 0)} · Anteil ${f(q.gewicht, 1)} % · ATR ${f(q.atr_prozent, 1)} %<br><span style="opacity:.6">Klick: mehr Infos</span>` : ''; },
          zoom: 'xy',
          klick: (mx, my, x, y, X, Y, e) => { const q = treffer(mx, my, X, Y); if (q) unruhKarte(e, q); } });
        el.querySelectorAll('.sm.unr > div').forEach((div, i) => { div.dataset.karte = 1; div.style.cursor = 'pointer'; div.onclick = (e) => unruhKarte(e, sortiert[i]); });
        const alle = p.flatMap((x) => x.verlauf || []).filter((x) => x != null), mn = Math.min(...alle), mx2 = Math.max(...alle);
        el.querySelectorAll('.sm.unr svg').forEach((svg, i) => { const x = sortiert[i]; svg.setAttribute('viewBox', '0 0 100 40'); svg.setAttribute('preserveAspectRatio', 'none'); svg.innerHTML = spur(x.verlauf || [], 100, 40, x.stufe === 'unruhig' ? css('--verlust') : css('--text'), mn, mx2); });
        return 'Depot';
      }
    },
    { k: 'VRP', titel: 'Risikoprämie: IV minus realisiert', s: 3, gruppen: ['iv', 'rv'], ziel: 'vola',
      async laden(el) {
        const w = ((await holen('/api/vrp')).werte || []).slice().sort((a, b) => b.verhaeltnis - a.verhaeltnis);
        const m = Math.max(...w.map((x) => Math.abs(x.praemie))) || 1;
        el.innerHTML = `<table><thead><tr><th>Wert</th><th>IV</th><th>RV</th><th style="width:38%">Prämie</th><th>×</th></tr></thead><tbody>` +
          w.map((x) => `<tr data-t="${esc(x.name)} · ${esc(x.einordnung)} · Quelle ${esc(x.quelle)}"><td>${esc(x.ticker)}</td><td class="z">${f(x.iv, 0)}</td><td class="z grau">${f(x.rv20, 0)}</td><td><span class="nb"><i style="${x.praemie >= 0 ? 'left:50%' : 'right:50%'};width:${Math.abs(x.praemie) / m * 50}%;background:${x.praemie >= 0 ? css('--verlust') : css('--feld')}"></i></span></td><td class="z ${x.verhaeltnis >= 1.3 ? 'minus' : x.verhaeltnis < .9 ? 'plus' : ''}">${f(x.verhaeltnis, 2)}</td></tr>`).join('') + '</tbody></table>';
        return 'teuer ab 1,3×';
      },
      async gross(el) {
        const w = (await holen('/api/vrp')).werte || [];
        const hi = Math.max(...w.map((x) => Math.max(x.iv, x.rv20))) * 1.1;
        el.innerHTML = `<div class="g2"><div><div class="bp-titel">IV gegen realisierte Schwankung je Wert · über 1,3× = Optionen teuer, unter 0,9× = günstig · Klick: mehr Infos · Mausrad/Knöpfe: zoomen</div><div class="pl pl-vrp"></div></div>
          <div><div class="bp-titel">Alle Werte (Klick: mehr Infos)</div><table><thead><tr><th>Wert</th><th>IV</th><th>real. 20 T.</th><th>Prämie</th><th>×</th><th>Einordnung</th><th style="width:22%">Verlauf Prämie</th></tr></thead><tbody>${w.slice().sort((a, b) => b.verhaeltnis - a.verhaeltnis).map((x) => `<tr class="klickbar" data-karte="1" data-vol-wert="${esc(x.ticker)}" data-t="${esc(x.name)} · Quelle ${esc(x.quelle)} · Klick: mehr Infos"><td>${esc(x.ticker)}</td><td class="z">${f(x.iv, 1)}</td><td class="z grau">${f(x.rv20, 1)}</td><td class="z ${kl(-x.praemie)}">${vz(x.praemie, 1)}</td><td class="z" style="background:${zellFarbe(-(x.verhaeltnis - 1), .6)}">${f(x.verhaeltnis, 2)}</td><td class="grau">${esc(x.einordnung)}</td><td><svg class="mini" viewBox="0 0 100 14" preserveAspectRatio="none">${spur(x.verlauf?.praemie || [], 100, 14, css('--text'))}</svg></td></tr>`).join('')}</tbody></table></div></div>`;
        const treffer = (mx, my, X, Y) => w.find((z) => Math.hypot(X(z.rv20) - mx, Y(z.iv) - my) < 10);
        plot($('.pl-vrp', el), { x: [0, hi], y: [0, hi], xName: 'Realisierte Schwankung 20 Tage %', yName: 'Implizite Vola (≈ 30 Tage) %', xFmt: (v) => f(v, 0), yFmt: (v) => f(v, 0),
          inhalt: (X, Y) => [[1, '1×', css('--grau')], [1.3, '1,3×', css('--verlust')], [0.9, '0,9×', css('--gewinn')]].map(([q, t, c]) => `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(Math.min(hi, hi / q))}" y2="${Y(Math.min(hi, hi * q))}" stroke="${c}" stroke-dasharray="4 3"/><text x="${X(Math.min(hi, hi / q)) - 4}" y="${Y(Math.min(hi, hi * q)) + 12}" text-anchor="end" class="at" style="fill:${c}">${t}</text>`).join('') +
            w.map((x) => `<circle cx="${X(x.rv20)}" cy="${Y(x.iv)}" r="6" fill="${x.verhaeltnis >= 1.3 ? css('--verlust') : x.verhaeltnis < .9 ? css('--gewinn') : css('--grau')}" opacity=".75"/><text x="${X(x.rv20) + 9}" y="${Y(x.iv) + 4}" class="at" style="fill:var(--text)">${esc(x.ticker)}</text>`).join(''),
          hover: (mx, my, x, y, X, Y) => { const q = treffer(mx, my, X, Y); return q ? `${esc(q.name)}: IV ${f(q.iv, 1)} · real. ${f(q.rv20, 1)} · ${f(q.verhaeltnis, 2)}× · ${esc(q.einordnung)}<br><span style="opacity:.6">Klick: mehr Infos</span>` : ''; },
          zoom: 'xy',
          klick: (mx, my, x, y, X, Y, e) => { const q = treffer(mx, my, X, Y); if (q) vrpKarte(e, q); } });
        el.onclick = (e) => { const t = e.target.closest('[data-vol-wert]')?.dataset.volWert; const q = w.find((z) => z.ticker === t); if (q) vrpKarte(e, q); };
        return w.length + ' Werte';
      }
    },
    { k: 'REG', titel: 'Markt-Regime', s: 2, gruppen: ['gamma', 'iv'], ziel: 'regime',
      async laden(el) {
        const r = await holen('/api/regime');
        el.innerHTML = `<div class="reg-kopf"><b class="${kl(r.punkte)}">${vz(r.punkte, 0)}</b><span>${esc(r.regime)}</span></div><table>` +
          r.messungen.map((x) => `<tr data-t="${esc(x.text || '')} · Stand ${datum(x.stand)}"><td>${esc(x.name)}</td><td class="z grau">${esc(x.anzeige)}</td><td class="z" style="background:${zellFarbe(x.punkte, 1)}">${vz(x.punkte * 100, 0)}</td></tr>`).join('') + '</table>';
        return 'ab ±' + r.grenze;
      },
      async gross(el) {
        const r = await holen('/api/regime'), v = r.verlauf;
        const namen = Object.fromEntries(r.messungen.map((m) => [m.id, m.name]));
        el.innerHTML = zahlen([['Gesamt', `<span class="${kl(r.punkte)}">${vz(r.punkte, 0)}</span>`], ['Regime', esc(r.regime)], ['Grenze', '±' + r.grenze], ['Messungen', r.teile]]) +
          `<div class="g1"><div><div class="bp-titel">Regime-Punkte über 2 Jahre (−100 = Risk-off, +100 = Risk-on, ab ±${r.grenze} eindeutig) · Mausrad zoomt</div><svg class="voll a"></svg></div>
          <div class="g2"><div><div class="bp-titel">Die fünf Messungen (je −100 bis +100)</div><div class="sm reg5">${Object.keys(v.teile).map((k) => `<div><div class="k"><span>${esc(namen[k] || k)}</span><b>${vz((v.teile[k].filter((x) => x != null).at(-1) ?? 0) * 100, 0)}</b></div><svg data-k="${k}"></svg></div>`).join('')}</div></div>
          <div><div class="bp-titel">Heute</div><table><thead><tr><th>Messung</th><th>Wert</th><th>Punkte</th><th style="text-align:left">Bedeutung</th></tr></thead><tbody>${r.messungen.map((m) => `<tr><td>${esc(m.name)}</td><td class="z grau">${esc(m.anzeige)}</td><td class="z" style="background:${zellFarbe(m.punkte, 1)}">${vz(m.punkte * 100, 0)}</td><td class="txt grau" style="text-align:left">${esc(m.text || '')}</td></tr>`).join('')}</tbody></table></div></div></div>`;
        linien($('svg.a', el), [{ w: v.gesamt, farbe: css('--text'), name: 'Gesamt' }], v.daten.map(datum), { min: -100, max: 100, stellen: 0 });
        el.querySelectorAll('.reg5 svg').forEach((svg) => linien(svg, [{ w: v.teile[svg.dataset.k].map((x) => x == null ? null : x * 100), farbe: css('--feld') }], v.daten.map(datum), { min: -100, max: 100, stellen: 0 }));
        return 'Stand ' + datum(v.daten.at(-1));
      }
    },
  ],
};

// ---------- Bildschirm CH: Chartanalyse eines Werts mit News und Leveln ----------
let chTicker = (() => { try { return localStorage.getItem('terminalChart') || 'MU'; } catch { return 'MU'; } })();
let chListe = (() => { try { return JSON.parse(localStorage.getItem('terminalChartListe')) || []; } catch { return []; } })();
let chSpanne = 126, chEin = { sma50: true, sma200: true, zonen: true, news: true, zahlen: true }, chMarke = null, chDatum = null, chNeuZeichnen = null;
const chUrl = {
  analyse: () => '/api/chart/analyse?ticker=' + encodeURIComponent(chTicker),
  news: () => '/api/chart/news?ticker=' + encodeURIComponent(chTicker),
  zahlen: () => '/api/chart/earnings?ticker=' + encodeURIComponent(chTicker),
  erwartet: () => '/api/erwartet?ticker=' + encodeURIComponent(chTicker),
};
function chReihe(extra = []) {
  const neu = [...new Set([...chListe, ...extra.filter(Boolean).map((t) => String(t).toUpperCase())])];
  while (neu.length > 12) { const i = neu.findIndex((t) => t !== chTicker); if (i < 0) break; neu.splice(i, 1); }
  chListe = neu;
  try { localStorage.setItem('terminalChartListe', JSON.stringify(neu)); } catch {}
  return neu;
}
function chWechseln(t) {
  if (!t) return;
  chTicker = t.trim().toUpperCase(); chMarke = null; chDatum = null;
  try { localStorage.setItem('terminalChart', chTicker); } catch {}
  bildLaden(true);
  if (document.querySelector('.gross-ansicht') && grossNeu) grossNeu();
}
document.addEventListener('click', (e) => { const b = e.target.closest('.gross-ansicht [data-ch]'); if (b) chWechseln(b.dataset.ch); });

// Alle News eines Werts: Geschichten aus dem Newsfeed (3 Tage) plus Yahoo-Schlagzeilen (etwa 1–2 Wochen)
async function chNews() {
  const [g, y] = await Promise.all([holen('/api/nachrichten/geschichten?stunden=72').catch(() => ({})), holen(chUrl.news()).catch(() => ({ meldungen: [] }))]);
  const basis = chTicker.split('.')[0];
  const feed = (g.alle || []).filter((s) => (s.ticker || []).some((t) => t === chTicker || t === basis) || (s.positionen || []).some((p) => p.ticker === chTicker))
    .map((s) => ({ zeit: s.erstes, titel: s.titel, quelle: 'Newsfeed · ' + (s.quellen || []).length + ' Quellen', link: sicher(s.meldungen?.find((m) => m.link)?.link), story: s.id, score: s.score, typ: NEWS_TYP[s.ereignis] || '', eil: s.eil, reaktion: (s.reaktion || [])[0] }));
  const gesehen = new Set(feed.map((x) => x.titel.toLowerCase().slice(0, 50)));
  const yahoo = (y.meldungen || []).filter((m) => !gesehen.has(m.titel.toLowerCase().slice(0, 50))).map((m) => ({ ...m, link: sicher(m.link) }));
  return { liste: [...feed, ...yahoo].sort((a, b) => new Date(b.zeit) - new Date(a.zeit)), feed: feed.length, yahoo: yahoo.length, fehler: y.fehler };
}

let chNewsNeu = null;
// Chart-Fenster: die echte Vinter-Chartanalyse in einem eingebetteten Rahmen. Der Rahmen hängt direkt am Seitenkörper
// und liegt genau über dem Platz im CH-Fenster; Vollbild vergrößert ihn nur (nichts wird neu geladen).
const chVb = { bereit: false, ticker: null, gross: false, platz: null };
function chVollbildRahmen() {
  let h = document.querySelector('.ch-vollbild');
  if (h) return h;
  h = document.createElement('div');
  h.className = 'ch-vollbild';
  chVb.bereit = false; chVb.ticker = chTicker;
  h.innerHTML = `<iframe src="/?wert=${encodeURIComponent(chTicker)}&kurz=CH&vollbild=1#chartanalyse" title="Chartanalyse"></iframe>`;
  document.body.appendChild(h);
  return h;
}
function chAnSenden(nachricht) {
  const f = $('.ch-vollbild iframe');
  if (f && chVb.bereit) f.contentWindow.postMessage({ vinter: 'terminal', ...nachricht }, location.origin);
}
function chVollbildSenden() {
  if (!chVb.bereit || chVb.ticker === chTicker) return;
  chVb.ticker = chTicker;
  chAnSenden({ art: 'wert', ticker: chTicker });
}
// Kursmarke (Fenster LV) und Datum (News, Zahlen) im eingebetteten Chart zeigen
function chMarkenSenden() {
  chAnSenden({ art: 'linie', preis: chMarke?.preis ?? null, name: chMarke?.name || '' });
  if (chDatum) chAnSenden({ art: 'tag', datum: chDatum });
}
chNeuZeichnen = chMarkenSenden;
function chAnheften() {
  const h = document.querySelector('.ch-vollbild'); if (!h) return;
  const p = chVb.platz;
  const klein = !chVb.gross && aktiv === 'CH' && p && p.isConnected && !document.querySelector('.gross-ansicht');
  h.classList.toggle('klein', !!klein);
  if (!klein) { h.dataset.lage = ''; return; }
  // nur schreiben, wenn sich die Lage wirklich ändert: sonst rechnet der eingebettete Chart ständig neu
  const r = p.getBoundingClientRect(), lage = [r.top, r.left, r.width, r.height].map(Math.round);
  if (h.dataset.lage === lage.join('|')) return;
  h.dataset.lage = lage.join('|');
  h.style.top = lage[0] + 'px'; h.style.left = lage[1] + 'px'; h.style.width = lage[2] + 'px'; h.style.height = lage[3] + 'px';
}
setInterval(chAnheften, 250);
addEventListener('resize', chAnheften);
function chVollbild() {
  grossSchliessen();
  const h = chVollbildRahmen();
  chVb.gross = true;
  h.classList.add('offen');
  chAnSenden({ art: 'gross', an: true });
  chVollbildSenden();
  $('iframe', h).focus();
}
function chVollbildZu() {
  const h = document.querySelector('.ch-vollbild.offen'); if (!h) return;
  chVb.gross = false;
  h.classList.remove('offen');
  chAnSenden({ art: 'gross', an: false });
  chAnheften();
}
addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data?.vinter) return;
  const d = e.data;
  if (d.vinter === 'gross-an') { chVb.gross = true; chVollbildRahmen().classList.add('offen'); }
  if (d.vinter === 'gross-aus') chVollbildZu();
  if (d.vinter === 'wert' && d.ticker) {
    const t = String(d.ticker).toUpperCase(); chVb.ticker = t;
    if (t !== chTicker) { chReihe([t]); chWechseln(t); }
  }
  if (d.vinter === 'vollbild-bereit') {
    chVb.bereit = true; if (d.ticker) chVb.ticker = String(d.ticker).toUpperCase();
    chVollbildSenden(); chMarkenSenden();
    if (chVb.gross) chAnSenden({ art: 'gross', an: true });
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && chVb.gross) chVollbildZu(); });
function knoepfeBindenLokal(el, attr, tun) { el.querySelectorAll(`[data-${attr}]`).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); tun(b.getAttribute('data-' + attr)); }; }); }

// Level-Leiter: alles, was als Kursmarke zählt, nach Preis sortiert mit Abstand zum Kurs
async function chLevel(el, gross) {
  const a = await holen(chUrl.analyse());
  if (a.fehler) throw new Error(a.fehler);
  const k = a.kurs, m = a.momentum || {}, t = a.trend || {};
  const z = [];
  for (const q of a.zonen || []) z.push({ preis: q.mitte, name: q.rolle === 'widerstand' ? 'Widerstand' : q.rolle === 'unterstuetzung' ? 'Unterstützung' : 'Zone (Kurs darin)', art: q.rolle, info: `${f(q.unten, 2)}–${f(q.oben, 2)} · Stärke ${f(q.score, 0)}${q.volumenknoten ? ' · Volumenknoten' : ''}${q.beruehrungen ? ` · ${q.beruehrungen} Berührungen` : ''}`, score: q.score });
  for (const q of a.referenzen || []) z.push({ preis: q.preis, name: q.name, art: 'ref', info: q.name });
  for (const q of a.stops || []) z.push({ preis: q.preis, name: `Stop ${q.faktor}× ATR`, art: 'stop', info: q.basis });
  if (t.sma50) z.push({ preis: t.sma50, name: 'SMA 50', art: 'sma', info: `Abstand ${vz(t.abstand50, 1)} %` });
  if (t.sma200) z.push({ preis: t.sma200, name: 'SMA 200', art: 'sma', info: `Steigung ${vz(t.steigung200, 1)} %` });
  if (m.hoch52) z.push({ preis: m.hoch52, name: '52-W.-Hoch', art: 'ref', info: '' });
  if (m.tief52) z.push({ preis: m.tief52, name: '52-W.-Tief', art: 'ref', info: '' });
  const bereich = gross ? Infinity : 0.3;
  const liste = z.filter((x) => Math.abs(x.preis / k - 1) <= bereich).sort((x, y) => y.preis - x.preis);
  const kursI = liste.findIndex((x) => x.preis < k);
  const zeile = (x) => { const ab = (x.preis / k - 1) * 100;
    return `<tr class="klickbar lv-${x.art}" data-preis="${x.preis}" data-name="${esc(x.name)}" data-t="${esc(x.info)} · Klick: im Chart markieren"><td>${esc(x.name)}</td><td class="z">${f(x.preis, 2)}</td><td class="z ${kl(ab)}">${vz(ab, 1)} %</td><td class="z grau" data-t="Abstand in Tages-ATR">${f(Math.abs(ab) / (m.atr_prozent || 1), 1)}</td><td class="bahn-zelle">${x.score ? `<i style="width:${x.score}%;background:${x.art === 'widerstand' ? css('--verlust') : css('--gewinn')}"></i>` : ''}</td></tr>`; };
  el.innerHTML = `<div class="mo-satz">${esc(a.struktur?.text || '')}. ${esc(t.regime || '')}. Nächste Unterstützung ${a.naechste_unterstuetzung ? f(a.naechste_unterstuetzung.mitte, 2) + ` (${vz((a.naechste_unterstuetzung.mitte / k - 1) * 100, 1)} %)` : '–'}, nächster Widerstand ${a.naechster_widerstand ? f(a.naechster_widerstand.mitte, 2) + ` (${vz((a.naechster_widerstand.mitte / k - 1) * 100, 1)} %)` : '–'}.</div>
    <table class="lv"><thead><tr><th>Marke</th><th>Kurs</th><th>Abstand</th><th data-t="Wie viele normale Tagesbewegungen (ATR) entfernt">ATR</th><th>Stärke</th></tr></thead><tbody>` +
    liste.map((x, i) => (i === kursI ? `<tr class="kurs-zeile"><td><b>Kurs</b></td><td class="z"><b>${f(k, 2)}</b></td><td colspan="3" class="grau">${datum(a.stand)} · ATR ${f(m.atr_prozent, 1)} %</td></tr>` : '') + zeile(x)).join('') +
    (kursI < 0 ? `<tr class="kurs-zeile"><td><b>Kurs</b></td><td class="z"><b>${f(k, 2)}</b></td><td colspan="3"></td></tr>` : '') + '</tbody></table>' +
    (gross ? `<div class="bp-titel">Was zuletzt passiert ist</div>${(a.ereignisse || []).map((e) => `<div class="mo-satz"><span class="grau mono">${datum(e.datum)}</span> ${esc(e.text)}</div>`).join('') || '<div class="mo-satz grau">Keine Brüche oder Kreuze in den letzten Tagen.</div>'}` : '');
  el.onclick = (e) => { const r = e.target.closest('tr[data-preis]'); if (!r) return; chMarke = chMarke?.preis === +r.dataset.preis ? null : { preis: +r.dataset.preis, name: r.dataset.name }; el.querySelectorAll('tr[data-preis]').forEach((x) => x.classList.toggle('markiert', chMarke && +x.dataset.preis === chMarke.preis)); chNeuZeichnen?.(); };
  return gross ? 'alle Marken' : '±30 % um den Kurs · Klick = im Chart';
}

// Erwartete Bewegung laut Optionen, dazu der nächste Zahlentermin
async function chErwartet(el, gross) {
  const [e, za, a] = await Promise.all([holen(chUrl.erwartet()).catch(() => ({})), holen(chUrl.zahlen()).catch(() => ({ termine: [] })), holen(chUrl.analyse()).catch(() => ({}))]);
  const naechster = (za.termine || []).find((t) => t.zukunft);
  const alt = (za.termine || []).filter((t) => !t.zukunft && t.reaktion != null).slice(-8);
  const schnitt = alt.length ? alt.reduce((s, t) => s + Math.abs(t.reaktion), 0) / alt.length : null;
  if (e.fehler || !e.kurve) {
    const atr = a.momentum?.atr_prozent;
    el.innerHTML = `<div class="mo-satz grau">${esc(e.fehler || 'Keine Optionsdaten.')} Ersatz: normale Tagesbewegung (ATR 14) ${atr ? '±' + f(atr, 2) + ' %' : '–'}.</div>` +
      (naechster ? `<div class="mo-satz">Nächste Zahlen <b>${datum(naechster.datum)}</b>${schnitt ? `, früher im Schnitt ±${f(schnitt, 1)} % am Tag danach` : ''}.</div>` : '');
    return 'ohne Optionen';
  }
  const mo = e.morgen || {}, mon = e.monat || {}, k = e.kurs;
  const zahlenVerfall = naechster ? e.kurve.find((x) => x.verfall >= naechster.datum) : null;
  el.innerHTML = zahlen([['Morgen ±', f(mo.prozent, 2) + ' %'], ['Spanne', `${f(k * (1 - mo.prozent / 100), 1)}–${f(k * (1 + mo.prozent / 100), 1)}`], ['30 Tage ±', f(mon.prozent, 1) + ' %'], ['Zahlen', naechster ? tagKurz(naechster.datum) : '–']]) +
    `<div class="mo-satz">Eingepreist bis morgen ±${f(mo.prozent, 2)} %, ein normaler Tag der letzten 3 Jahre war ±${f(mo.hist?.median, 2)} % (Median) – ${mo.prozent > (mo.hist?.median || 0) * 1.3 ? 'Optionen erwarten mehr Bewegung als üblich' : mo.prozent < (mo.hist?.median || 0) * 0.8 ? 'Optionen erwarten weniger als üblich' : 'etwa üblich'}.${zahlenVerfall ? ` Bis nach den Zahlen am ${datum(naechster.datum)} eingepreist ±${f(zahlenVerfall.prozent, 1)} %${schnitt ? `, früher bewegte sich der Kurs am Termin im Schnitt ±${f(schnitt, 1)} %` : ''}.` : ''}</div>
    <div class="bp-titel">Eingepreiste Bewegung je Verfall (±%) · ${naechster ? 'Gold = nach den Zahlen' : ''}</div><div class="pl er-kurve"></div>`;
  const kv = e.kurve, ym = Math.max(...kv.map((x) => x.prozent)) * 1.12;
  plot($('.er-kurve', el), { x: [0, Math.max(...kv.map((x) => x.kalendertage)) + 2], y: [0, ym], xName: gross ? 'Kalendertage bis zum Verfall' : '', yFmt: (q) => f(q, 0) + ' %', xFmt: (q) => f(q, 0),
    inhalt: (X, Y) => { const b = 7; return kv.map((x) => `<rect x="${X(x.kalendertage) - b / 2}" width="${b}" y="${Y(x.prozent)}" height="${Y(0) - Y(x.prozent)}" fill="${naechster && x.verfall >= naechster.datum ? '#d8c06a' : css('--feld')}" opacity=".85"/>`).join('') +
      `<path d="${kv.map((x, i) => (i ? 'L' : 'M') + X(x.kalendertage) + ' ' + Y(mo.prozent * Math.sqrt(x.tage))).join('')}" fill="none" stroke="${css('--grau')}" stroke-dasharray="3 3"/>`; },
    hover: (mx, my, x) => { const q = kv.reduce((p, r) => Math.abs(r.kalendertage - x) < Math.abs(p.kalendertage - x) ? r : p, kv[0]); return `Verfall ${datum(q.verfall)} (${q.tage} Handelstage) · <b>±${f(q.prozent, 2)} %</b> = ${f(k * (1 - q.prozent / 100), 1)}–${f(k * (1 + q.prozent / 100), 1)} · je Tag ${f(q.je_tag, 2)} %`; } });
  return 'Optionen Yahoo · Strich = ohne Ereignis hochgerechnet';
}

async function chZahlen(el) {
  const za = await holen(chUrl.zahlen());
  const alt = (za.termine || []).filter((t) => !t.zukunft && t.eps_ist != null).slice(-12);
  const naechster = (za.termine || []).find((t) => t.zukunft);
  if (!alt.length) { el.innerHTML = '<div class="mo-satz grau">Keine Quartalszahlen (ETF, Index oder keine Daten bei Yahoo).</div>'; return '–'; }
  const mit = alt.filter((t) => t.reaktion != null);
  const beat = mit.filter((t) => t.ueberraschung > 0), miss = mit.filter((t) => t.ueberraschung <= 0);
  const avg = (x) => x.length ? x.reduce((s, t) => s + t.reaktion, 0) / x.length : null;
  el.innerHTML = `<div class="mo-satz">${naechster ? `Nächste Zahlen <b>${datum(naechster.datum)}</b>${naechster.eps_erwartet != null ? `, erwartet EPS ${f(naechster.eps_erwartet, 2)}` : ''}. ` : ''}Nach übertroffener Erwartung im Schnitt ${vz(avg(beat), 1)} % (n = ${beat.length}), sonst ${vz(avg(miss), 1)} % (n = ${miss.length}).</div>
    <div class="bp-titel">Kursreaktion (Balken) und Überraschung beim Gewinn je Aktie (Punkt)</div><div class="pl za-plot"></div>`;
  const ys = mit.flatMap((t) => [t.reaktion, Math.max(-60, Math.min(60, t.ueberraschung))]), ym = Math.max(...ys.map(Math.abs), 1) * 1.1;
  plot($('.za-plot', el), { x: [-0.5, alt.length - 0.5], y: [-ym, ym], xInt: true, xFmt: (i) => monatKurz(alt[Math.max(0, Math.min(alt.length - 1, Math.round(i)))]?.datum), yFmt: (q) => f(q, 0) + ' %',
    inhalt: (X, Y, W) => `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="#3a434a"/>` + alt.map((t, i) => (t.reaktion == null ? '' : `<rect x="${X(i) - 6}" width="12" y="${Math.min(Y(t.reaktion), Y(0))}" height="${Math.abs(Y(t.reaktion) - Y(0))}" fill="${t.reaktion >= 0 ? css('--gewinn') : css('--verlust')}" opacity=".75"/>`) +
      `<circle cx="${X(i)}" cy="${Y(Math.max(-60, Math.min(60, t.ueberraschung)))}" r="3.5" fill="#d8c06a"/>`).join(''),
    hover: (mx, my, x) => { const t = alt[Math.round(x)]; return t ? `${datum(t.datum)}${t.sitzung ? ' ' + esc(t.sitzung) : ''} · EPS ${f(t.eps_ist, 2)} gegen ${f(t.eps_erwartet, 2)} (<b>${vz(t.ueberraschung, 1)} %</b>) · Kurs ${vz(t.reaktion, 1)} %` : ''; },
    klick: (mx, my, x) => { const t = alt[Math.round(x)]; if (t) { chDatum = t.datum; chNeuZeichnen?.(); } } });
  return 'Yahoo · Klick = im Chart';
}

async function chNewsFenster(el, gross) {
  const nw = await chNews();
  let filter = '';
  const zeichnen = (tag) => {
    const liste = nw.liste.filter((m) => (!filter || (filter === 'feed' ? m.story : !m.story)) && (!tag || String(m.zeit).slice(0, 10) === tag));
    el.innerHTML = knopfLeiste([['Quelle', [['', 'alle ' + nw.liste.length], ['feed', 'Newsfeed ' + nw.feed], ['yahoo', 'Yahoo ' + nw.yahoo]], filter, 'chn']]).replace('class="werkzeug"', 'class="werkzeug knapp"') +
      (tag ? `<div class="mo-satz">Nur ${datum(tag)} <button class="zu" data-alle>alle zeigen ×</button></div>` : '') +
      (liste.length ? `<table class="liste ch-news"><thead><tr><th>Zeit</th><th>Quelle</th><th>Schlagzeile</th>${gross ? '<th>Art</th>' : ''}</tr></thead><tbody>${liste.slice(0, gross ? 300 : 80).map((m) =>
        `<tr ${m.story ? `data-markt="s${m.story}"` : ''} data-datum="${String(m.zeit).slice(0, 10)}" class="${m.eil ? 'eil' : ''} ${chDatum === String(m.zeit).slice(0, 10) ? 'markiert' : ''}" data-t="${m.story ? `Newsfeed: ${Math.round(m.score)} Pkt. · Klick: Geschichte und Datum im Chart` : 'Yahoo · Klick: Datum im Chart'}">
          <td class="z grau">${tagKurz(m.zeit)} ${zeitKurz(m.zeit)}</td><td class="grau bp-quelle">${esc(m.quelle)}</td>
          <td class="txt">${m.eil ? '<i class="led"></i>' : ''}${m.link ? `<a href="${esc(m.link)}" target="_blank" rel="noopener">${esc(m.titel)}</a>` : esc(m.titel)}${m.typ ? ` <span class="typ">${esc(m.typ)}</span>` : ''}${m.reaktion ? ` <span class="chip ${kl(m.reaktion.veraenderung)}">${esc(m.reaktion.markt)} ${vz(m.reaktion.veraenderung, 1)}%</span>` : ''}</td>${gross ? `<td class="z">${m.score ? Math.round(m.score) : ''}</td>` : ''}</tr>`).join('')}</tbody></table>`
        : `<div class="mo-satz grau">Keine Meldungen${tag ? ' an diesem Tag' : ''}${nw.fehler ? ' · ' + esc(nw.fehler) : ''}.</div>`);
    knoepfeBindenLokal(el, 'chn', (q) => { filter = q; zeichnen(tag); });
    const b = $('[data-alle]', el); if (b) b.onclick = (e) => { e.stopPropagation(); chDatum = null; zeichnen(); chNeuZeichnen?.(); };
  };
  chNewsNeu = (tag) => zeichnen(tag);
  zeichnen();
  el.onclick = (e) => {
    if (e.target.closest('a, button')) return;
    const r = e.target.closest('tr[data-datum]'); if (!r) return;
    chDatum = r.dataset.datum; el.querySelectorAll('tr.markiert').forEach((x) => x.classList.remove('markiert')); r.classList.add('markiert'); chNeuZeichnen?.();
    if (r.dataset.markt && !e.target.closest('.gross-ansicht')) geschichteKarte(e, +r.dataset.markt.slice(1));
  };
  return `${nw.feed} aus dem Newsfeed (3 Tage) · ${nw.yahoo} Yahoo`;
}

BILDSCHIRME.CH = {
  name: 'Chartanalyse',
  reihen: '1fr 1fr 1fr',
  leisteGruppe: 'chart',
  quellen: [['Yahoo', 'Tageskurse, Schlagzeilen, Optionen, Quartalszahlen'], ['Newsfeed', 'Geschichten mit diesem Ticker, 3 Tage'], ['Zonen', 'aus Swing-Punkten und Volumen, beschreibend, kein Signal']],
  async leiste(el) {
    const [a, liste] = await Promise.all([holen(chUrl.analyse()), holen('/api/chart/liste').catch(() => ({}))]);
    const depot = (liste.depot || []).map((x) => x.ticker);
    const tasten = chReihe([...(chListe.length ? [] : depot.slice(0, 8)), chTicker]);
    const m = a.momentum || {}, p = m.performance || {}, t = a.trend || {};
    const name = (liste.depot || []).concat(liste.watchlist || []).find((x) => x.ticker === chTicker)?.name || '';
    const kacheln = a.fehler ? [['Fehler', '–', esc(a.fehler)]] : [
      ['Kurs', f(a.kurs, 2), `${esc(name)} · ${datum(a.stand)}`],
      ['1 Monat', `<span class="${kl(p['1M'])}">${vz(p['1M'], 1)}%</span>`, `3 M. ${vz(p['3M'], 1)} %`],
      ['12 Monate', `<span class="${kl(p['12M'])}">${vz(p['12M'], 1)}%</span>`, `6 M. ${vz(p['6M'], 1)} %`],
      ['vom 52-W.-Hoch', `${vz(m.abstand_hoch52, 1)}%`, `Hoch ${f(m.hoch52, 1)}`],
      ['RSI 14', f(m.rsi, 0), m.rsi > 70 ? 'heiß gelaufen' : m.rsi < 30 ? 'überverkauft' : 'neutral'],
      ['ATR 14', f(m.atr_prozent, 1) + '%', 'normale Tagesbewegung'],
      ['Rel. Volumen', f(m.rvol, 2) + '×', 'gegen 20 Tage'],
      ['Trend', esc((t.regime || '').split(' ')[0]), `200er ${vz(t.abstand200, 1)} %, ${esc(t.steigung || '')}`],
    ];
    el.style.gridTemplateColumns = `minmax(11rem, 1.5fr) repeat(${kacheln.length}, 1fr)`;
    el.innerHTML = `<div class="kz kz-einfach vol-wahl"><div class="n"><span>Wert</span></div><div class="tasten">${tasten.map((x) => `<button data-chw="${esc(x)}" class="${x === chTicker ? 'an' : ''}">${esc(x)}</button>`).join('')}</div>
      <input class="vol-eingabe ch-eingabe" placeholder="Ticker …" spellcheck="false" aria-label="Anderer Wert"></div>` +
      kacheln.map(([n, w, u]) => `<div class="kz kz-einfach"><div class="n"><span>${n}</span></div><div class="gross">${w}</div><div class="dif">${u}</div></div>`).join('');
    el.querySelectorAll('[data-chw]').forEach((b) => { b.onclick = () => chWechseln(b.dataset.chw); });
    $('.ch-eingabe', el).onkeydown = (e) => { if (e.key === 'Enter') chWechseln(e.target.value); };
  },
  fenster: [
    { k: 'CH', titel: 'Chart', s: 8, reihe: 2, gruppen: ['chart', 'news'], ziel: 'chartanalyse', bleibt: true, vollbild: () => chVollbild(),
      laden(el) {
        el.innerHTML = '<div class="ch-platz"></div>';
        chVb.platz = $('.ch-platz', el);
        chVollbildRahmen(); chVollbildSenden(); chAnheften();
        return `${chTicker} · derselbe Chart wie in der Chartanalyse · ⤢ im Chart = Vollbild`;
      } },
    { k: 'LV', titel: 'Kursmarken: Zonen, Linien, Stops', s: 4, gruppen: ['chart'], ziel: 'chartanalyse', laden: (el) => chLevel(el, false), gross: (el) => chLevel(el, true) },
    { k: 'EM', titel: 'Erwartete Bewegung laut Optionen', s: 4, gruppen: ['optionen'], ziel: 'morgen', laden: (el) => chErwartet(el, false), gross: (el) => chErwartet(el, true) },
    { k: 'NEWS', titel: 'News zu diesem Wert', s: 8, gruppen: ['news'], ziel: 'news', laden: (el) => chNewsFenster(el, false), gross: (el) => chNewsFenster(el, true) },
    { k: 'ERN', titel: 'Quartalszahlen und Kursreaktion', s: 4, gruppen: ['optionen', 'news'], ziel: 'earnings-moves', laden: chZahlen },
  ],
};

// ---------- CH: ausfahrbare Seitenleiste mit Depot und Positionen ----------
// Liegt am Seitenkörper und wird über die rechten 4 Spalten des Rasters gelegt; eingefahren bleibt nur der Pfeil.
const chSeite = { offen: localStorage.getItem('terminalSeite') === '1', zeitraum: localStorage.getItem('terminalSeiteZeit') || '3m', geladen: 0 };
function chSeiteBauen() {
  let s = document.querySelector('.ch-seite');
  if (s) return s;
  s = document.createElement('div');
  s.className = 'ch-seite';
  s.innerHTML = `<button class="ch-seite-pfeil" aria-label="Depot ein- oder ausfahren"></button><div class="ch-seite-inhalt"><div class="laedt">Depot lädt …</div></div>`;
  document.body.appendChild(s);
  $('.ch-seite-pfeil', s).onclick = () => chSeiteUmschalten();
  s.addEventListener('click', (e) => {
    const z = e.target.closest('[data-zr]');
    if (z) { chSeite.zeitraum = z.dataset.zr; try { localStorage.setItem('terminalSeiteZeit', chSeite.zeitraum); } catch {} chSeiteLaden(true); return; }
    const p = e.target.closest('[data-pos]');
    if (p) { chReihe([p.dataset.pos]); chWechseln(p.dataset.pos); }
  });
  return s;
}
function chSeiteUmschalten(an = !chSeite.offen) {
  chSeite.offen = an;
  try { localStorage.setItem('terminalSeite', an ? '1' : '0'); } catch {}
  chSeiteAnheften();
  if (an) chSeiteLaden();
}
function chSeiteAnheften() {
  const s = chSeiteBauen(), r = $('#raster');
  const sichtbar = aktiv === 'CH' && r && !document.querySelector('.gross-ansicht') && !chVb.gross;
  s.classList.toggle('da', !!sichtbar);
  s.classList.toggle('offen', chSeite.offen);
  const pf = $('.ch-seite-pfeil', s), zeichen = chSeite.offen ? '›' : '‹';
  if (pf.textContent !== zeichen) { pf.textContent = zeichen; pf.title = chSeite.offen ? 'Depot einfahren' : 'Depot und Positionen ausfahren'; }
  if (!sichtbar) return;
  s.querySelectorAll('.sp-zeile').forEach((z) => z.classList.toggle('an', z.dataset.pos === chTicker));
  const b = r.getBoundingClientRect(), breite = Math.round(b.width / 3);
  const stil = `${Math.round(b.top)}|${Math.round(b.right)}|${breite}|${Math.round(b.height)}`;
  if (s.dataset.lage === stil) return;
  s.dataset.lage = stil;
  s.style.top = Math.round(b.top) + 'px';
  s.style.right = Math.round(innerWidth - b.right) + 'px';
  s.style.width = breite + 'px';
  s.style.height = Math.round(b.height) + 'px';
}
const CH_ZEITRAEUME = [['1m', '1 M.', 31], ['3m', '3 M.', 92], ['ytd', 'Lfd. J.', 0], ['1j', '1 J.', 366], ['alles', 'Alles', 1e5]];
async function chSeiteLaden(sofort) {
  if (!chSeite.offen) return;
  if (!sofort && Date.now() - chSeite.geladen < 60000) return;
  chSeite.geladen = Date.now();
  const box = $('.ch-seite-inhalt', chSeiteBauen());
  try {
    const [pf, per, ver, sp] = await Promise.all([
      holen('/api/portfolio'), holen('/api/perioden'), holen('/api/verlauf'), holen('/api/sparklines').catch(() => ({})),
    ]);
    const pos = (pf.positionen || []).filter((p) => p.wert_eur > 0).sort((a, b) => b.wert_eur - a.wert_eur);
    const summe = pos.reduce((x, p) => x + p.wert_eur, 0);
    const einstand = pos.reduce((x, p) => x + (p.einstand_gesamt || 0), 0);
    const tag = per.zeitraeume?.tag || {};
    const heute = {}; (tag.positionen || []).forEach((p) => { heute[p.isin] = p; });
    // Depot-Verlauf im gewählten Zeitraum (wert = Index ab 100, zeitgewichtet)
    const punkte = ver.punkte || [];
    const [zk, , tage] = CH_ZEITRAEUME.find((z) => z[0] === chSeite.zeitraum) || CH_ZEITRAEUME[1];
    let ab = '';
    if (zk === 'ytd') ab = (ver.stand || punkte.at(-1)?.datum || '').slice(0, 4) + '-01-01';
    else if (punkte.length) { const d = new Date(punkte.at(-1).datum); d.setDate(d.getDate() - tage); ab = d.toISOString().slice(0, 10); }
    const aus = punkte.filter((p) => p.datum >= ab);
    const reihe = aus.map((p) => p.wert);
    const veraend = reihe.length > 1 ? (reihe.at(-1) / reihe[0] - 1) * 100 : null;
    const farbe = (x) => x >= 0 ? css('--gewinn') : css('--verlust');
    const zeilen = pos.map((p) => {
      const h = heute[p.isin], w = sp[p.ticker] || [];
      const d = pfad(w, 64, 18);
      return `<div class="sp-zeile" data-pos="${esc(p.ticker || '')}" ${p.ticker ? '' : 'aria-disabled="true"'} data-t="${esc(p.name)} · ${f(p.stueck, 3)} Stück · Einstand ${f(p.einstand_stueck, 2)} € · ${f(p.wert_eur / summe * 100, 1)} % des Depots">
        <div class="sp-name"><b>${esc(p.ticker || '–')}</b><span>${esc(p.name)}</span></div>
        <svg class="sp-spur" viewBox="0 0 64 18" preserveAspectRatio="none">${d ? `<path d="${d}" fill="none" stroke="${w.length > 1 ? farbe(w.at(-1) - w[0]) : 'var(--grau)'}" stroke-width="1" vector-effect="non-scaling-stroke"/>` : ''}</svg>
        <div class="sp-wert">${f(p.wert_eur, 0)} €<span class="${kl(h?.gv_prozent)}">${vz(h?.gv_prozent, 1)} %</span></div>
        <div class="sp-gesamt ${kl(p.gv_prozent)}">${vz(p.gv_prozent, 1)} %<span>${vz(p.gv_eur, 0)} €</span></div>
      </div>`;
    }).join('');
    box.innerHTML = `
      <div class="sp-kopf">
        <div class="sp-titel">Depot</div>
        <div class="sp-gross">${f(summe, 0)} €</div>
        <div class="sp-unter"><span class="${kl(tag.gv_eur)}">heute ${vz(tag.gv_eur, 0)} € (${vz(tag.gv_prozent, 2)} %)</span>
          <span class="${kl(summe - einstand)}">gesamt ${vz(summe - einstand, 0)} € (${vz(einstand ? (summe / einstand - 1) * 100 : null, 1)} %)</span></div>
      </div>
      <div class="sp-zr">${CH_ZEITRAEUME.map(([k, n]) => `<button data-zr="${k}" class="${k === zk ? 'an' : ''}">${n}</button>`).join('')}
        <span class="${kl(veraend)}">${vz(veraend, 1)} %</span></div>
      <svg class="sp-chart" viewBox="0 0 300 70" preserveAspectRatio="none">
        ${reihe.length > 1 ? `<path d="${pfad(reihe, 300, 70)}L300 70L0 70Z" fill="${farbe(veraend)}" opacity=".08"/>${spur(reihe, 300, 70, farbe(veraend))}` : ''}
      </svg>
      <div class="sp-achse"><span>${datum(aus[0]?.datum)}</span><span>zeitgewichtet, ohne Ein- und Auszahlungen</span><span>${datum(aus.at(-1)?.datum)}</span></div>
      <div class="sp-liste-kopf"><span>Position</span><span>30 T.</span><span>Wert · heute</span><span>seit Kauf</span></div>
      <div class="sp-liste">${zeilen || '<div class="fehlt">Keine Positionen</div>'}</div>
      <div class="sp-fuss">Klick auf eine Position öffnet sie im Chart · Stand ${esc(pf.abgerufen || '')}</div>`;
    box.querySelectorAll('.sp-zeile').forEach((z) => z.classList.toggle('an', z.dataset.pos === chTicker));
  } catch (e) {
    box.innerHTML = `<div class="fehlt">Depot nicht verfügbar: ${esc(e.message)}</div>`;
  }
}
setInterval(() => { chSeiteAnheften(); if (aktiv === 'CH' && !document.hidden) chSeiteLaden(); }, 250);
// Nähe: am rechten Bildschirmrand (eingefahren) bzw. an der Kante der Leiste (ausgefahren) wird der Pfeil groß
document.addEventListener('mousemove', (e) => {
  const s = document.querySelector('.ch-seite.da'); if (!s) return;
  const b = s.getBoundingClientRect();
  const imBand = e.clientY >= b.top && e.clientY <= b.bottom;
  const nah = imBand && (chSeite.offen ? Math.abs(e.clientX - b.left) < 48 : e.clientX > innerWidth - 56);
  if (nah !== s.classList.contains('nah')) s.classList.toggle('nah', nah);
}, { passive: true });
document.addEventListener('mouseleave', () => document.querySelector('.ch-seite.nah')?.classList.remove('nah'));
addEventListener('resize', chSeiteAnheften);

// =====================================================================
// Bildschirm MKT: Markt heute (Treiber, Sektoren, Themen, Aktivität, Breite, Welt, Termine)
// =====================================================================
const MKT_ZEITEN = [['tag', 'Tag'], ['woche', 'Woche'], ['monat', 'Monat'], ['ytd', 'YTD']];
const MKT_INDIZES = [['sp500', 'S&P 500'], ['ndx', 'Nasdaq 100'], ['dax', 'DAX']];
const merk = (k, std) => { try { return localStorage.getItem(k) || std; } catch { return std; } };
let mktZeit = merk('terminalMktZeit', 'tag'), mktIndex = merk('terminalMktIndex', 'sp500'), mktThema = merk('terminalMktThema', '');
const mktZeitName = () => (MKT_ZEITEN.find((z) => z[0] === mktZeit) || MKT_ZEITEN[0])[1];
// Farbskala je Zeitraum: an einem Tag sind 3 % viel, im Jahr erst 30 %
const MKT_SKALA = { tag: 3, woche: 6, monat: 10, ytd: 30, jahr: 30 };
const mktZelle = (x, k = mktZeit) => `<td class="z${k === mktZeit ? ' mkt-an' : ''}" style="background:${zellFarbe(x, MKT_SKALA[k])}">${vz(x, k === 'tag' ? 2 : 1)}</td>`;
// Fenster des aktiven Bildschirms mit diesen Kürzeln neu zeichnen (Daten kommen aus dem Zwischenspeicher)
function fensterNeu(kuerzel) {
  BILDSCHIRME[aktiv].fenster.forEach((def, i) => {
    if (!kuerzel.includes(def.k)) return;
    const el = $(`#raster .fenster[data-i="${i}"]`);
    if (!el) return;
    $('.titel', el).innerHTML = def.titel;
    fensterLaden(def, el).then(zusammenhangZeigen);
  });
  if (grossNeu && document.querySelector('.gross-ansicht')) grossNeu();
}
function mktZeitWechseln(k) {
  mktZeit = k; try { localStorage.setItem('terminalMktZeit', k); } catch {}
  document.querySelectorAll('[data-mkt-zeit]').forEach((b) => b.classList.toggle('an', b.dataset.mktZeit === k));
  fensterNeu(['SEK', 'THM', 'WLT']);
}
function mktIndexWechseln(id) {
  mktIndex = id; try { localStorage.setItem('terminalMktIndex', id); } catch {}
  fensterNeu(['WHY', 'BEI']);
}
async function mktBewegung() {
  const d = await holen('/api/bewegung');
  const ix = d.indizes.find((x) => x.id === mktIndex) || d.indizes[0];
  if (!ix) throw new Error('noch keine Rechnung');
  return { d, ix };
}
const indexKnoepfe = () => `<span class="mkt-tasten">${MKT_INDIZES.map(([id, n]) => `<button data-mkt-index="${id}" class="${id === mktIndex ? 'an' : ''}">${n}</button>`).join('')}</span>`;
const knoepfeIndex = (el) => el.querySelectorAll('[data-mkt-index]').forEach((b) => { b.onclick = () => mktIndexWechseln(b.dataset.mktIndex); });
// Waagerechte Balken um eine Nulllinie: zeilen = [{ name, wert, text, markt, t }]
function balkenListe(zeilen, einheit = '', stellen = 1) {
  const max = Math.max(...zeilen.map((z) => Math.abs(z.wert || 0))) || 1;
  return `<div class="mkt-balken">${zeilen.map((z) => {
    const b = Math.abs(z.wert || 0) / max * 50;
    return `<div class="mb-zeile"${z.markt ? ` data-markt="${esc(z.markt)}"` : ''}${z.t ? ` data-t="${esc(z.t)}"` : ''}><span class="mb-n">${esc(z.name)}</span>
      <span class="mb-bahn"><i class="${z.wert >= 0 ? 'plus' : 'minus'}" style="${z.wert >= 0 ? `left:50%;width:${b}%` : `left:${50 - b}%;width:${b}%`}"></i></span>
      <span class="mb-w ${kl(z.wert)}">${vz(z.wert, stellen)}${einheit}</span>${z.text != null ? `<span class="mb-x grau">${z.text}</span>` : ''}</div>`;
  }).join('')}</div>`;
}
// Veränderung eines Landes im gewählten Zeitraum; "Monat" gibt es dort nicht fertig, deshalb aus dem Verlauf
function landWert(l, k = mktZeit) {
  if (k === 'monat') { const v = (l.verlauf || []).filter((x) => x != null); return v.length > 22 ? (v.at(-1) / v.at(-22) - 1) * 100 : null; }
  return l[k];
}

// ---------- Große Ansichten ----------
async function whyGross(el) {
  const { d, ix } = await mktBewegung(), i = ix.index || {};
  el.innerHTML = `<div class="mkt-kopf">${indexKnoepfe()}<b>${esc(ix.name)}</b> <span class="mono">${f(i.wert, 0)}</span> <span class="mono ${kl(i.prozent)}">${vz(i.prozent, 2)} %</span> <span class="grau">(${vz(i.punkte, 0)} Pkt., ${vz(i.sigma, 1)} σ, über Nacht ${vz(i.overnight, 2)} %, im Handel ${vz(i.intraday, 2)} %)</span></div>
    <div class="satz mkt-fazit"><b>${esc(ix.fazit?.kategorie || '')}</b> ${esc((ix.fazit?.satz || '').replace(/^[^:]+:\s*/, ''))}</div>
    <div class="g2"><div><div class="bp-titel">Gründe nach Gewicht</div>${(ix.gruende || []).map((g) => `<div class="mkt-grund"><div><b>${esc(g.titel)}</b><span class="mkt-gew"><i style="width:${Math.round((g.gewicht || 0) * 100)}%"></i></span></div><div class="grau">${esc(g.text || '')}</div>${(g.belege || []).map((b) => { const l = sicher(b.link); return `<div class="mkt-beleg">${l ? `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(b.titel || b.text || '')}</a>` : esc(b.titel || b.text || '')}</div>`; }).join('')}</div>`).join('')}
        <div class="bp-titel">Was es nicht war</div><div class="mkt-grund grau">${esc(ix.nicht || '–')}</div>
        <div class="bp-titel">Mögliche Verstärker</div>${(ix.signale || []).map((s) => `<div class="mkt-grund"><b>${esc(s.titel)}</b><div class="grau">${esc(s.text || '')}</div></div>`).join('') || '<div class="mkt-grund grau">keine</div>'}</div>
      <div><div class="bp-titel">Makro heute (σ = gemessen an den letzten Wochen)</div>${balkenListe((d.chips || []).map((c) => ({ name: c.name, wert: c.sigma, text: c.art === 'bp' ? vz(c.aenderung, 0) + ' Bp.' : vz(c.aenderung, 2) + ' %', t: c.ungewoehnlich ? 'ungewöhnlich stark' : 'im üblichen Rahmen' })), ' σ')}
        <div class="bp-titel">Schlagzeilen zu den größten Treibern</div>${(ix.news || []).map((n) => `<div class="mkt-grund" data-markt="${esc(n.ticker)}"><b>${esc(n.ticker)}</b> <span class="grau">${vz(n.punkte, 1)} Pkt.</span>${(n.meldungen || []).slice(0, 2).map((m) => { const l = sicher(m.link); return `<div class="mkt-beleg">${l ? `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(m.titel)}</a>` : esc(m.titel)}</div>`; }).join('')}</div>`).join('') || '<div class="mkt-grund grau">keine</div>'}</div></div>`;
  knoepfeIndex(el);
  return ix.status === 'live' ? 'live, alle 30 Min.' : 'Abschluss ' + datum(ix.handelstag);
}
async function beiGross(el) {
  const { ix } = await mktBewegung(), b = ix.beitraege || {};
  const bz = (x) => ({ name: x.ticker, wert: x.punkte, text: vz(x.prozent, 1) + ' %', markt: x.ticker, t: `${x.name} · ${x.sektor || ''} · Gewicht ${f(x.gewicht, 2)} %` });
  el.innerHTML = `<div class="mkt-kopf">${indexKnoepfe()}<b>${esc(ix.name)}</b> <span class="grau">Summe der Beiträge ${vz(b.summe, 1)} Pkt. gegen tatsächlich ${vz(b.ist, 1)} Pkt. (Abweichung ${f(b.abweichung, 1)} %) · ${b.n} von ${b.n_gesamt} Werten · Gewichte geschätzt aus dem Börsenwert</span></div>
    <div class="g3 mkt-g3"><div><div class="bp-titel">Einzelwerte (Punkte)</div>${balkenListe([...(b.oben || []).map(bz), { name: 'Rest', wert: b.rest, text: '' }, ...(b.unten || []).slice().reverse().map(bz)], '', 1)}</div>
      <div><div class="bp-titel">Sektoren (Punkte, Anteil am Index)</div>${balkenListe((ix.sektoren || []).map((s) => ({ name: s.name, wert: s.punkte, text: vz(s.prozent, 1) + ' % · ' + f(s.anteil, 0) + ' %', markt: 'sek-' + s.name })), '', 1)}</div>
      <div><div class="bp-titel">Themen (Punkte)</div>${balkenListe((ix.themen || []).map((s) => ({ name: s.name, wert: s.punkte, text: vz(s.prozent, 1) + ' %', markt: 'thm-' + s.name })), '', 1)}</div></div>`;
  knoepfeIndex(el);
  return 'Gewicht × Rendite';
}
async function thmGross(el) {
  const d = await holen('/api/themen'), th = d.themen;
  const t = th.find((x) => x.name === mktThema) || th.slice().sort((a, b) => (b.schnitt[mktZeit] ?? -99) - (a.schnitt[mktZeit] ?? -99))[0];
  const werte = t.werte.filter((w) => w[mktZeit] != null).sort((a, b) => b[mktZeit] - a[mktZeit]);
  const ref = (d.vergleich || []).map((v) => `<span class="chip">${esc(v.name)} ${vz(v[mktZeit], 1)} %</span>`).join('');
  el.innerHTML = `<div class="mkt-kopf"><span class="mkt-tasten">${MKT_ZEITEN.map(([k, n]) => `<button data-mkt-zeit="${k}" class="${k === mktZeit ? 'an' : ''}">${n}</button>`).join('')}</span>
      <select class="mkt-wahl">${th.map((x) => `<option ${x === t ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <span class="grau">Schnitt <span class="${kl(t.schnitt[mktZeit])}">${vz(t.schnitt[mktZeit], 1)} %</span> · ${werte.length} Werte</span>${ref}</div>
    <div class="g2"><div><div class="bp-titel">${esc(t.name)}: jede Aktie, ${mktZeitName()} (Klick: Kurs-Karte)</div>${balkenListe(werte.map((w) => ({ name: w.ticker, wert: w[mktZeit], text: esc(w.name), markt: w.ticker })), ' %', 1)}</div>
      <div><div class="bp-titel">Alle Themen, ${mktZeitName()}</div>${balkenListe(th.slice().sort((a, b) => (b.schnitt[mktZeit] ?? -99) - (a.schnitt[mktZeit] ?? -99)).map((x) => ({ name: x.name, wert: x.schnitt[mktZeit], markt: 'thm-' + x.name })), ' %', 1)}</div></div>`;
  el.querySelectorAll('[data-mkt-zeit]').forEach((b) => { b.onclick = () => mktZeitWechseln(b.dataset.mktZeit); });
  $('.mkt-wahl', el).onchange = (e) => { mktThema = e.target.value; try { localStorage.setItem('terminalMktThema', mktThema); } catch {} grossNeu(); };
  el.querySelectorAll('.g2 > div:first-child .mb-zeile').forEach((z) => { z.ondblclick = z.onclick = (e) => { const w = werte.find((x) => x.ticker === z.dataset.markt); if (w) wertKarte(e, w.ticker, w.name, MKT_ZEITEN.map(([k, n]) => [n, `<span class="${kl(w[k])}">${vz(w[k], 1)} %</span>`])); }; });
  return 'Yahoo, gleichgewichtet';
}
async function uaGross(el) {
  const d = await holen('/api/aktivitaet');
  el.innerHTML = zahlen([['Werte geprüft', d.anzahl], ['Tag', datum(d.tag)], ['Anteil des Tages', d.laufend ? f(d.anteil_tag * 100, 0) + ' %' : 'Schluss'], ['Score ab 50', d.werte.filter((x) => x.score >= 50).length]]) +
    `<div class="g2"><div><div class="bp-titel">Volumen gegen üblich (log) und Bewegung in ATR · Größe = Score · Klick: Kurs-Karte</div><div class="pl"></div></div>
    <div><div class="bp-titel">Die ${d.werte.length} auffälligsten</div><table><thead><tr><th>Wert</th><th>Score</th><th>Vol. ×</th><th>Bew. %</th><th>in ATR</th><th style="text-align:left">Sektor</th></tr></thead><tbody>${d.werte.map((x) => `<tr data-markt="${esc(x.ticker)}" data-t="${esc(x.name)}"><td>${esc(x.ticker)}</td><td class="z" style="background:color-mix(in srgb, var(--gewinn) ${Math.round(x.score / 100 * 45)}%, transparent)">${f(x.score, 0)}</td><td class="z">${f(x.rvol, 1)}</td><td class="z ${kl(x.bewegung)}">${vz(x.bewegung, 1)}</td><td class="z">${f(x.bewegung_atr, 1)}</td><td class="txt grau" style="text-align:left">${esc(x.sektor || '')}</td></tr>`).join('')}</tbody></table></div></div>`;
  const karte = (x, e) => wertKarte(e, x.ticker, x.name, [['Score', f(x.score, 0)], ['Volumen', f(x.rvol, 1) + '× üblich'], ['Bewegung', `<span class="${kl(x.bewegung)}">${vz(x.bewegung, 1)} %</span>`], ['in ATR', f(x.bewegung_atr, 1)]]);
  streuPlot($('.pl', el), d.werte.filter((x) => x.rvol > 0).map((x) => ({ x: Math.log2(x.rvol), y: x.bewegung_atr * Math.sign(x.bewegung || 1), r: 2 + x.score / 20, farbe: x.bewegung >= 0 ? css('--gewinn') : css('--verlust'), t: `${esc(x.ticker)} · ${esc(x.name)}<br>Volumen ${f(x.rvol, 1)}× · ${vz(x.bewegung, 1)} % (${f(x.bewegung_atr, 1)} ATR) · Score ${f(x.score, 0)}`, w: x })),
    { ohneLinie: true, xName: 'Volumen gegen üblich (×, log)', yName: 'Bewegung in ATR', xFmt: (v) => f(2 ** v, 1) + '×', yFmt: (v) => vz(v, 1), klick: (p, e) => karte(p.w, e) });
  el.querySelectorAll('tbody tr').forEach((z) => { z.ondblclick = (e) => karte(d.werte.find((x) => x.ticker === z.dataset.markt), e); });
  return 'kein Richtungssignal';
}
async function brGross(el) {
  const s = await holen('/api/gg/signale'), b = s.breite, k = s.korrelation, w = b.werte;
  el.innerHTML = zahlen([['Über 200-T.', f(b.ueber200, 0) + ' %'], ['Über 50-T.', f(b.ueber50, 0) + ' %'], ['Gestiegen/gefallen', `${b.ad_auf}/${b.ad_ab}`], ['A/D 10 T.', f(b.ad_10, 2)], ['Netto-Hochs', vz(b.netto_hochs, 1) + ' %'], ['Korrelation 20 T.', f(k.k20, 2)]]) +
    `<div class="g2 g2-hoch"><div><div class="bp-titel">Anteil über 50- und 200-Tage-Linie (%) mit S&amp;P 500</div><div class="pl a"></div></div><div><div class="bp-titel">Advance/Decline-Linie gegen S&amp;P 500${b.ad_divergenz ? ' · <span class="minus">' + esc(b.ad_divergenz) + '</span>' : ''}</div><div class="pl b"></div></div>
    <div><div class="bp-titel">Neue Hochs minus Tiefs (% der Werte)</div><div class="pl c"></div></div><div><div class="bp-titel">Korrelation 20/60 Tage (hoch = alles bewegt sich gleich)</div><div class="pl d"></div></div></div>`;
  const norm = (r) => { const v = r.filter((x) => x != null); const lo = Math.min(...v), hi = Math.max(...v); return r.map((x) => x == null ? null : (x - lo) / (hi - lo || 1) * 100); };
  zeitPlot($('.a', el), b.daten, [{ w: w.ueber200, farbe: css('--text'), name: 'über 200' }, { w: w.ueber50, farbe: css('--feld'), name: 'über 50' }, { w: norm(w.spx), farbe: css('--grau'), name: 'S&P (skaliert)', strich: true }], { min: 0, max: 100, einheit: ' %', stellen: 0, baender: [[0, 20, css('--verlust')], [80, 100, css('--gewinn')]] });
  zeitPlot($('.b', el), b.daten, [{ w: norm(w.ad_linie), farbe: css('--text'), name: 'A/D (skaliert)' }, { w: norm(w.spx), farbe: css('--grau'), name: 'S&P (skaliert)', strich: true }], { min: 0, max: 100, stellen: 0, achsStellen: 0 });
  zeitPlot($('.c', el), b.daten, [{ w: w.netto_hochs, balken: true, name: 'Netto-Hochs' }], { einheit: ' %', stellen: 1 });
  zeitPlot($('.d', el), k.daten, [{ w: k.werte.k20, farbe: css('--text'), name: '20 T.' }, { w: k.werte.k60, farbe: css('--feld'), name: '60 T.' }], { stellen: 2 });
  return 'S&P 500 Mitglieder, Stand ' + datum(b.daten.at(-1));
}
async function wltGross(el) {
  const l = (await holen('/api/karte/maerkte')).laender;
  const sp = [['tag', 'Tag'], ['woche', 'Woche'], ['monat', 'Monat'], ['ytd', 'YTD'], ['jahr', '1 J.']];
  const sortiert = l.slice().sort((a, b) => (landWert(b) ?? -99) - (landWert(a) ?? -99));
  el.innerHTML = `<div class="g2"><div><div class="bp-titel">Leitindex je Land · sortiert nach ${mktZeitName()}</div><table><thead><tr><th>Land</th><th style="text-align:left">Index</th>${sp.map(([, n]) => `<th>${n}</th>`).join('')}<th>vom Hoch</th><th>Vola</th><th>Börse</th></tr></thead><tbody>${sortiert.map((x) => `<tr data-markt="land-${esc(x.land)}"><td>${esc(x.name)}</td><td class="txt grau" style="text-align:left">${esc(x.index)}</td>${sp.map(([k]) => mktZelle(landWert(x, k), k)).join('')}<td class="z grau">${vz(x.vom_hoch, 1)}</td><td class="z grau">${f(x.vola, 0)}</td><td class="z">${x.offen ? '<i class="led"></i>offen' : '<span class="grau">zu</span>'}</td></tr>`).join('')}</tbody></table></div>
    <div><div class="bp-titel">Verlauf etwa 3 Monate, gleiche Achse je Feld (Start = 0 %)</div><div class="sm mkt-welt">${sortiert.map((x) => { const v = (x.verlauf || []).filter((q) => q != null); const r = v.map((q) => (q / v[0] - 1) * 100); return `<div data-markt="land-${esc(x.land)}" data-t="${esc(x.name)} · ${esc(x.index)} · ${vz(r.at(-1), 1)} %"><div class="k"><span>${esc(x.name)}</span><b class="${kl(r.at(-1))}">${vz(r.at(-1), 1)}</b></div><svg viewBox="0 0 100 30" preserveAspectRatio="none">${spur(r, 100, 30, r.at(-1) >= 0 ? css('--gewinn') : css('--verlust'), -25, 25)}<line x1="0" x2="100" y1="15" y2="15" stroke="#262c31" stroke-dasharray="2 2"/></svg></div>`; }).join('')}</div></div></div>`;
  return l.length + ' Länder, Yahoo';
}

BILDSCHIRME.MKT = {
  name: 'Markt heute',
  reihen: '1.1fr 1fr 1fr',
  leisteGruppe: 'makro',
  quellen: [['Yahoo', 'Kurse, Sektor- und Themenwerte, 15 Min. verzögert'], ['Eigene Rechnung', 'Markttreiber alle 30 Min., Breite, Aktivität'], ['nasdaq.com', 'Zahlen-Termine'], ['BLS/Fed', 'Makro-Ergebnisse']],
  async leiste(el) {
    const [s, b] = await Promise.all([holen('/api/session'), holen('/api/bewegung').catch(() => ({}))]);
    const chips = ['^VIX', '^TNX', 'DX-Y.NYB', 'CL=F', 'GC=F', 'BTC-USD'].map((t) => (b.chips || []).find((c) => c.ticker === t)).filter(Boolean);
    el.style.gridTemplateColumns = `minmax(7.5rem, .8fr) repeat(${s.karten.length + chips.length}, 1fr)`;
    el.innerHTML = `<div class="kz kz-einfach vol-wahl" data-t="Zeitraum für Sektoren, Themen und Welt"><div class="n"><span>Zeitraum</span></div><div class="tasten">${MKT_ZEITEN.map(([k, n]) => `<button data-mkt-zeit="${k}" class="${k === mktZeit ? 'an' : ''}">${n}</button>`).join('')}</div><div class="dif">Sektoren, Themen, Welt</div></div>` +
      s.karten.map((k) => `<div class="kz" data-markt="${esc(k.ticker)}" data-t="${esc(k.name)} (${esc(k.ticker)}): ${esc(k.satz)} · Eröffnungslücke ${vz(k.luecke, 2)} %">
        <div class="n"><span>${esc(k.name)}</span><small>${esc(k.ticker)}</small></div>
        <div class="gross ${kl(k.tag)}">${vz(k.tag, 2)}<small>%</small></div>
        <svg class="spur" viewBox="0 0 120 30" preserveAspectRatio="none">${spur(k.verlauf || [], 120, 30, k.tag >= 0 ? css('--gewinn') : css('--verlust'))}</svg>
        <div class="dif">seit Eröffnung <span class="${kl(k.seit_eroeffnung)}">${vz(k.seit_eroeffnung, 2)}</span></div>
        <div class="skala"><span>${f(k.tief, 0)}</span><div class="bahn"><b style="left:${(k.lage * 100).toFixed(0)}%"></b></div><span>${f(k.hoch, 0)}</span></div></div>`).join('') +
      chips.map((c) => `<div class="kz" data-t="${esc(c.name)}: ${c.ungewoehnlich ? 'ungewöhnlich stark' : 'im üblichen Rahmen'} (${vz(c.sigma, 1)} σ) · Stand ${datum(c.stand)}">
        <div class="n"><span>${esc(c.name)}</span><small>${vz(c.sigma, 1)} σ</small></div>
        <div class="gross">${f(c.wert, c.wert > 1000 ? 0 : 2)}</div><div></div>
        <div class="dif ${kl(c.aenderung)}">${c.art === 'bp' ? vz(c.aenderung, 0) + ' Bp.' : vz(c.aenderung, 2) + ' %'}</div>
        <div class="skala"><span>−3σ</span><div class="bahn"><b style="left:${Math.max(0, Math.min(100, 50 + (c.sigma || 0) / 3 * 50))}%"></b></div><span>+3σ</span></div></div>`).join('');
    el.querySelectorAll('[data-mkt-zeit]').forEach((bt) => { bt.onclick = (e) => { e.stopPropagation(); mktZeitWechseln(bt.dataset.mktZeit); }; });
  },
  fenster: [
    { k: 'WHY', titel: 'Warum bewegt sich der Markt?', gruppen: ['treiber', 'makro'], s: 5, ziel: 'bewegung',
      async laden(el) {
        const { ix } = await mktBewegung(), i = ix.index || {};
        el.innerHTML = `<div class="mkt-kopf">${indexKnoepfe()}<span class="mono ${kl(i.prozent)}">${vz(i.prozent, 2)} %</span><span class="grau mono">${vz(i.sigma, 1)} σ</span><span class="grau">${esc(ix.fazit?.kategorie || '')}</span></div>
          <div class="mkt-gruende">${(ix.gruende || []).map((g) => `<div class="mkt-grund" data-t="${esc(g.text || '')}"><div><b>${esc(g.titel)}</b><span class="mkt-gew"><i style="width:${Math.round((g.gewicht || 0) * 100)}%"></i></span></div><div class="grau">${esc(g.text || '')}</div></div>`).join('') || '<div class="mkt-grund grau">Noch keine Gründe berechnet.</div>'}
          ${ix.nicht ? `<div class="mkt-grund grau"><b class="grau">Nicht:</b> ${esc(ix.nicht)}</div>` : ''}</div>`;
        knoepfeIndex(el);
        return ix.status === 'live' ? 'live · ' + uhrzeit((await holen('/api/bewegung')).aktualisiert) : 'Abschluss ' + datum(ix.handelstag);
      },
      gross: whyGross },
    { k: 'BEI', titel: 'Wer hat den Index bewegt?', gruppen: ['treiber', 'einzel'], s: 3, ziel: 'bewegung',
      async laden(el) {
        const { ix } = await mktBewegung(), b = ix.beitraege || {};
        const bz = (x) => ({ name: x.ticker, wert: x.punkte, text: vz(x.prozent, 1) + '%', markt: x.ticker, t: `${x.name} · ${vz(x.prozent, 2)} % · Gewicht ${f(x.gewicht, 2)} %` });
        el.innerHTML = balkenListe([...(b.oben || []).map(bz), ...(b.unten || []).slice().reverse().map(bz)], '', 1) +
          `<div class="mkt-fuss grau">Summe ${vz(b.summe, 0)} gegen ${vz(b.ist, 0)} Pkt.${b.hinweis ? ' · <span class="minus">weicht ab</span>' : ''} · Breite ${ix.breite?.steigend ?? '–'}↑ ${ix.breite?.fallend ?? '–'}↓</div>`;
        return esc(ix.name) + ', Punkte';
      },
      gross: beiGross },
    { k: 'SEK', get titel() { return 'Sektoren, ' + mktZeitName(); }, gruppen: ['sektoren'], s: 4, ziel: 'sektoren', html: '<table></table>',
      async laden(el) {
        const d = await holen('/api/sektoren');
        const zeilen = (l) => l.slice().sort((a, b) => (b[mktZeit] ?? -99) - (a[mktZeit] ?? -99)).map((x) => `<tr data-markt="sek-${esc(x.name)}" data-t="${esc(x.ticker)}"><td>${esc(x.name)} <span class="grau mono">${esc(x.ticker)}</span></td>${MKT_ZEITEN.map(([k]) => mktZelle(x[k], k)).join('')}</tr>`).join('');
        $('table', el).innerHTML = `<thead><tr><th>Sektor</th>${MKT_ZEITEN.map(([k, n]) => `<th class="${k === mktZeit ? 'mkt-an' : ''}">${n}</th>`).join('')}</tr></thead><tbody>${zeilen(d.sektoren)}<tr class="gruppe"><td colspan="5">Branchen</td></tr>${zeilen(d.branchen || [])}</tbody>`;
        return 'SPDR-ETFs, %';
      } },
    { k: 'THM', get titel() { return 'Themen, ' + mktZeitName(); }, gruppen: ['themen'], s: 4, ziel: 'themen', html: '<table></table>',
      async laden(el) {
        const d = await holen('/api/themen');
        const th = d.themen.slice().sort((a, b) => (b.schnitt[mktZeit] ?? -99) - (a.schnitt[mktZeit] ?? -99));
        $('table', el).innerHTML = `<thead><tr><th>Thema</th>${MKT_ZEITEN.map(([k, n]) => `<th class="${k === mktZeit ? 'mkt-an' : ''}">${n}</th>`).join('')}<th>bester</th><th>schwächster</th></tr></thead><tbody>` + th.map((t) => {
          const w = t.werte.filter((x) => x[mktZeit] != null).sort((a, b) => b[mktZeit] - a[mktZeit]);
          return `<tr data-markt="thm-${esc(t.name)}"><td>${esc(t.name)}</td>${MKT_ZEITEN.map(([k]) => mktZelle(t.schnitt[k], k)).join('')}<td class="z plus" data-t="${esc(w[0]?.name || '')}">${esc(w[0]?.ticker || '')}</td><td class="z minus" data-t="${esc(w.at(-1)?.name || '')}">${esc(w.at(-1)?.ticker || '')}</td></tr>`;
        }).join('') + `<tr class="gruppe"><td colspan="7">${(d.vergleich || []).map((v) => `${esc(v.name)} ${vz(v[mktZeit], 1)} %`).join(' · ')}</td></tr></tbody>`;
        el.querySelectorAll('tr[data-markt^="thm-"]').forEach((z) => { z.ondblclick = () => { mktThema = z.dataset.markt.slice(4); grossOeffnen(BILDSCHIRME.MKT.fenster.findIndex((x) => x.k === 'THM')); }; });
        return 'gleichgewichtet · Doppelklick: Aktien';
      },
      gross: thmGross },
    { k: 'UA', titel: 'Ungewöhnliche Aktivität', gruppen: ['einzel'], s: 4, ziel: 'tafel', html: '<table></table>',
      async laden(el) {
        const d = await holen('/api/aktivitaet');
        $('table', el).innerHTML = `<thead><tr><th>Wert</th><th>Score</th><th data-t="Volumen gegen den Median der letzten 20 Tage, zur Uhrzeit angepasst">Vol. ×</th><th>Bew. %</th><th data-t="Bewegung geteilt durch die durchschnittliche Tagesspanne (ATR 14)">ATR</th></tr></thead><tbody>` +
          d.werte.map((x) => `<tr data-markt="${esc(x.ticker)}" data-t="${esc(x.name)} · ${esc(x.sektor || '')} · Doppelklick: Kurs-Karte"><td>${esc(x.ticker)} <span class="grau">${esc((x.name || '').slice(0, 18))}</span></td><td class="z" style="background:color-mix(in srgb, var(--gewinn) ${Math.round(x.score / 100 * 45)}%, transparent)">${f(x.score, 0)}</td><td class="z">${f(x.rvol, 1)}</td><td class="z ${kl(x.bewegung)}">${vz(x.bewegung, 1)}</td><td class="z grau">${f(x.bewegung_atr, 1)}</td></tr>`).join('') + '</tbody>';
        el.querySelectorAll('tbody tr').forEach((z) => { z.ondblclick = (e) => { const x = d.werte.find((q) => q.ticker === z.dataset.markt); wertKarte(e, x.ticker, x.name, [['Score', f(x.score, 0)], ['Volumen', f(x.rvol, 1) + '×'], ['Bewegung', `<span class="${kl(x.bewegung)}">${vz(x.bewegung, 1)} %</span>`], ['in ATR', f(x.bewegung_atr, 1)]]); }; });
        return d.anzahl + ' Werte' + (d.laufend ? ` · ${f(d.anteil_tag * 100, 0)} % des Tages` : '');
      },
      gross: uaGross },
    { k: 'BR', titel: 'Marktbreite S&amp;P 500', gruppen: ['breite', 'treiber'], s: 4, ziel: 'signale',
      async laden(el) {
        const b = (await holen('/api/gg/signale')).breite, w = b.werte;
        el.innerHTML = zahlen([['Über 200-T.', f(b.ueber200, 0) + '%'], ['Über 50-T.', f(b.ueber50, 0) + '%'], ['Heute ↑/↓', `${b.ad_auf}/${b.ad_ab}`], ['Netto-Hochs', vz(b.netto_hochs, 1) + '%']]) +
          legende([['über 200-T.', css('--text')], ['über 50-T.', css('--feld')]]) + '<svg class="voll"></svg>';
        linien($('svg', el), [{ w: w.ueber200, farbe: css('--text'), name: '200' }, { w: w.ueber50, farbe: css('--feld'), name: '50' }], b.daten.map(datum), { min: 0, max: 100, stellen: 0 });
        return b.ad_divergenz ? 'Divergenz!' : '1 Jahr';
      },
      gross: brGross },
    { k: 'WLT', get titel() { return 'Welt, ' + mktZeitName(); }, gruppen: ['welt'], s: 3, ziel: 'weltkarte', html: '<table></table>',
      async laden(el) {
        const l = (await holen('/api/karte/maerkte')).laender;
        const regionen = [...new Set(l.map((x) => x.weltregion))];
        $('table', el).innerHTML = `<thead><tr><th>Land</th><th class="mkt-an">${mktZeitName()}</th><th>YTD</th></tr></thead><tbody>` + regionen.map((r) => `<tr class="gruppe"><td colspan="3">${esc(r)}</td></tr>` +
          l.filter((x) => x.weltregion === r).sort((a, b) => (landWert(b) ?? -99) - (landWert(a) ?? -99)).map((x) => `<tr data-markt="land-${esc(x.land)}" data-t="${esc(x.index)} ${f(x.wert, 0)} · ${x.offen ? 'offen' : 'zu'}${x.wechsel ? `, ${esc(x.wechsel.art)} in ${x.wechsel.minuten} Min.` : ''} · Ortszeit ${esc(x.ortszeit)}"><td>${x.offen ? '<i class="led"></i>' : ''}${esc(x.name)}</td>${mktZelle(landWert(x))}${mktZelle(x.ytd, 'ytd')}</tr>`).join('')).join('') + '</tbody>';
        return 'Leitindizes, ● offen';
      },
      gross: wltGross },
    { k: 'TRM', titel: 'Termine: heute und als Nächstes', gruppen: ['termine', 'treiber'], s: 3, ziel: 'kalender',
      async laden(el) {
        const [b, m, e] = await Promise.all([holen('/api/bewegung').catch(() => ({})), holen('/api/makro').catch(() => ({})), holen('/api/earnings/markt').catch(() => ({}))]);
        const ix = (b.indizes || []).find((x) => x.id === 'sp500') || {}, heute = new Date().toISOString().slice(0, 10);
        const tag = (d) => d === heute ? 'heute' : new Date(d + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
        const makro = (m.termine || []).filter((x) => x.datum >= heute).slice(0, 6);
        const ern = (e.termine || []).filter((x) => x.datum >= heute).sort((a, c) => a.datum.localeCompare(c.datum) || (c.boersenwert ?? 0) - (a.boersenwert ?? 0)).slice(0, 8);
        const heuteZ = ix.termine?.earnings || [];
        el.innerHTML = `<table class="liste"><tbody>
          ${heuteZ.length ? `<tr class="gruppe"><td colspan="3">Zahlen gemeldet (S&amp;P 500)</td></tr>` + heuteZ.map((x) => `<tr data-markt="${esc(x.ticker)}" data-t="${esc(x.name)} · EPS ${f(x.ist, 2)} gegen ${f(x.erwartet, 2)} · Umsatz ${vz(x.umsatz_ueberraschung, 1)} %"><td class="z grau">${esc(x.zeit || '')}</td><td class="txt"><b>${esc(x.ticker)}</b> EPS <span class="${kl(x.ueberraschung)}">${vz(x.ueberraschung, 1)} %</span></td><td class="z ${kl(x.prozent)}">${vz(x.prozent, 1)}%</td></tr>`).join('') : ''}
          <tr class="gruppe"><td colspan="3">Makro</td></tr>${makro.map((x) => `<tr data-t="${esc(x.tatsaechlich ? 'Ergebnis: ' + x.tatsaechlich : x.erwartung ? 'Erwartung: ' + x.erwartung : 'Wichtigkeit ' + (x.wichtigkeit || ''))}"><td class="z grau">${tag(x.datum)} ${esc(x.uhrzeit || '')}</td><td class="txt">${x.wichtigkeit === 'hoch' ? '<i class="led"></i>' : ''}${esc(x.name)}</td><td class="z grau">${esc(x.tatsaechlich ? '✓' : '')}</td></tr>`).join('') || '<tr><td colspan="3" class="grau">nichts eingetragen</td></tr>'}
          <tr class="gruppe"><td colspan="3">Zahlen großer Firmen</td></tr>${ern.map((x) => `<tr data-markt="${esc(x.ticker)}" data-t="${esc(x.name)} · Börsenwert ${f((x.boersenwert || 0) / 1e9, 0)} Mrd. $${x.eps != null ? ' · EPS erwartet ' + f(x.eps, 2) : ''}"><td class="z grau">${tag(x.datum)}</td><td class="txt">${x.eigen ? '<span class="chip mein">mein</span> ' : ''}<b>${esc(x.ticker)}</b> <span class="grau">${esc((x.name || '').replace(/,? Inc\.?|,? Corp(oration)?\.?|,? Ltd\.?| Limited/g, ''))}</span></td><td class="z grau">${esc(x.sitzung || '')}</td></tr>`).join('') || '<tr><td colspan="3" class="grau">keine in den nächsten Tagen</td></tr>'}
        </tbody></table>`;
        return 'ab 20 Mrd. $';
      } },
  ],
};
// Cross-Asset und Markt-Regime gibt es schon auf POSI bzw. VOL: hier dieselben Fenster
{
  const xa = BILDSCHIRME.POSI.fenster.find((x) => x.k === 'XA'), reg = BILDSCHIRME.VOL.fenster.find((x) => x.k === 'REG');
  BILDSCHIRME.MKT.fenster.splice(6, 0, { ...xa, s: 4, gruppen: ['makro'] });
  if (reg) BILDSCHIRME.MKT.fenster.push({ ...reg, s: 2, gruppen: ['breite', 'makro'] });
  // MKT als ersten Bildschirm im Register
  const alt = { ...BILDSCHIRME }; for (const k of Object.keys(BILDSCHIRME)) delete BILDSCHIRME[k];
  Object.assign(BILDSCHIRME, { MKT: alt.MKT }, Object.fromEntries(Object.entries(alt).filter(([k]) => k !== 'MKT')));
}

// =====================================================================
// Bildschirme LIVE und FLOW (K24): Live-Daten in die Tiefe
// LIVE = ein Wert im Minutentakt (alle 5 s neu), FLOW = Innenleben des ganzen Markts (S&P 500 jede Minute) und
// echter Bitcoin-Orderflow. Delta bei Aktien = Schätzung aus der Minutenkerze, bei Bitcoin echt.
// =====================================================================
let liveTicker = merk('terminalLive', 'SPY');
let liveListe = (() => { try { return JSON.parse(localStorage.getItem('terminalLiveListe')) || ['SPY', 'QQQ', 'IWM']; } catch { return ['SPY', 'QQQ', 'IWM']; } })();
let liveFenster = merk('terminalLiveFenster', 'tag');   // Chart: ganzer Tag oder letzte 60 Minuten
let liveMarke = null;                                    // im Chart hervorgehobene Minute (Unix-Sekunden)
let flowBei = merk('terminalFlowBei', '15');
const liveUrl = () => '/api/live/fokus?ticker=' + encodeURIComponent(liveTicker);
// Vergleichswerte für „gegen den Markt“: S&P 500 und Nasdaq 100, bei Index-ETFs die jeweils anderen
const liveBezuege = () => liveTicker === 'SPY' ? ['QQQ', 'IWM'] : liveTicker === 'QQQ' ? ['SPY', 'IWM'] : ['SPY', 'QQQ'];
const MARKT_URL = '/api/live/markt', KRYPTO_URL = '/api/live/krypto';
function liveWechseln(t) {
  t = String(t || '').toUpperCase().trim(); if (!t) return;
  liveTicker = t; liveMarke = null;
  liveListe = [t, ...liveListe.filter((x) => x !== t)].slice(0, 10);
  try { localStorage.setItem('terminalLive', t); localStorage.setItem('terminalLiveListe', JSON.stringify(liveListe)); } catch {}
  grossSchliessen(); bildLaden(true);
}
// Minute des Tages in New York → Uhrzeit hier
function nyVersatz() {
  const jetzt = new Date();
  const ny = new Date(jetzt.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const hier = new Date(jetzt.toLocaleString('en-US'));
  return Math.round((hier - ny) / 60000);
}
const nyZeit = (m) => { const x = ((m + nyVersatz()) % 1440 + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
const mio = (x) => x == null ? '–' : Math.abs(x) >= 1e9 ? f(x / 1e9, 2) + ' Mrd.' : Math.abs(x) >= 1e6 ? f(x / 1e6, 1) + ' Mio.' : Math.abs(x) >= 1e3 ? f(x / 1e3, 0) + ' Tsd.' : f(x, 0);
const mioV = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + mio(Math.abs(x));
const sigZelle = (s) => s == null ? '<td class="z grau">–</td>' : `<td class="z" style="background:${zellFarbe(s, 4)}">${vz(s, 1)}σ</td>`;

// Was gerade passiert, in kurzen Sätzen (feste Regeln, keine Vorhersage)
function liveLage(d) {
  const k = d.kerzen || [], p = d.preis, aus = [];
  // 23/5-Handel: was außerhalb des Kernhandels passiert
  const ext = [];
  if (d.kurs_aus && d.kurs_aus !== 'offen' && p) {
    const bez = d.schluss || d.vortag, nm = d.kurs_aus_name || '';
    if (bez) ext.push([`${nm}: ${vz((p / bez - 1) * 100, 2)} % gegen ${d.schluss ? 'den heutigen Schluss' : 'den letzten Schluss'} (${f(bez, 2)})`, Math.sign(p - bez)]);
  }
  if (ext.length && !d.erw_volumen) ext.push(['außerhalb des Kernhandels liefert Yahoo nur Kurse, kein Volumen (Delta und „üblich“ nur 9:30–16:00)', 0]);
  if (d.nacht?.n) ext.push([`Overnight (21–4 Uhr NY): Spanne ${f(d.nacht.tief, 2)}–${f(d.nacht.hoch, 2)}, Volumen ${mio(d.nacht.volumen)}`, 0]);
  if (d.vorboerse?.hoch && !k.length) ext.push([`vorbörslich: Spanne ${f(d.vorboerse.tief, 2)}–${f(d.vorboerse.hoch, 2)}`, 0]);
  if (!k.length) return ext.length ? ext.concat([[`Kernhandel noch nicht begonnen (jetzt: ${d.sitzung_name || '–'})`, 0]]) : [[`Noch kein Handel in diesem Handelstag (jetzt: ${d.sitzung_name || '–'})`, 0]];
  aus.push(...ext);
  if (d.vwap) {
    let seit = null; const ueber = p >= d.vwap;
    for (let i = k.length - 1; i >= 0; i--) { if ((k[i].c >= k[i].vwap) !== ueber) break; seit = k[i]; }
    aus.push([`${ueber ? 'über' : 'unter'} dem VWAP${seit ? ' seit ' + uhrzeit(seit.t * 1000) : ''} (${vz(d.abstand_vwap_sd, 1)} σ)`, ueber ? 1 : -1]);
  }
  const er = d.eroeffnung;
  if (er.fertig && er.hoch) {
    const raus = k.find((x) => x.m >= 600 && (x.c > er.hoch || x.c < er.tief));
    aus.push(p > er.hoch ? [`Eröffnungsspanne nach oben verlassen${raus ? ' um ' + uhrzeit(raus.t * 1000) : ''}`, 1] : p < er.tief ? [`Eröffnungsspanne nach unten verlassen${raus ? ' um ' + uhrzeit(raus.t * 1000) : ''}`, -1] : [`innerhalb der Eröffnungsspanne ${f(er.tief, 2)}–${f(er.hoch, 2)}`, 0]);
  } else aus.push(['Eröffnungsspanne (30 Min.) läuft noch', 0]);
  if (d.profil?.poc) aus.push([p > d.profil.vah ? 'über der Value Area (Preis über dem meisten Handel)' : p < d.profil.val ? 'unter der Value Area' : 'in der Value Area (dort lief 70 % des Volumens)', p > d.profil.vah ? 1 : p < d.profil.val ? -1 : 0]);
  if (d.vortag) aus.push([p >= d.vortag ? 'über dem Vortagesschluss' : 'unter dem Vortagesschluss', p >= d.vortag ? 1 : -1]);
  const dq = d.volumen ? d.delta / d.volumen * 100 : null;
  if (dq != null) aus.push([`Delta heute ${vz(dq, 0)} % des Volumens: ${Math.abs(dq) < 5 ? 'ausgeglichen' : dq > 0 ? 'Käufer bestimmen' : 'Verkäufer bestimmen'}`, Math.abs(dq) < 5 ? 0 : Math.sign(dq)]);
  if (d.volumen_15) { const q = d.delta_15 / d.volumen_15 * 100; const pr = k.length > 15 ? (p / k[k.length - 16].c - 1) * 100 : null;
    if (pr != null && Math.abs(q) > 10 && Math.sign(q) !== Math.sign(pr) && Math.abs(pr) > 0.05) aus.push([`Divergenz 15 Min.: Kurs ${vz(pr, 2)} %, Delta ${vz(q, 0)} %`, 0, true]); }
  if (d.rvol_tag) aus.push([`Volumen ${f(d.rvol_tag, 2)}× üblich bis jetzt`, 0]);
  return aus;
}

// Live-Chart: 1-Minuten-Kerzen, VWAP mit 1/2-σ-Bändern, Vortag, Eröffnungsspanne, POC/Value Area, Volumen nach Delta,
// kumuliertes Delta. Feste Zeitachse 9:30–16:00 (oder letzte 60 Minuten), damit nichts springt.
function liveChart(box, d, gross) {
  const W = box.clientWidth, H = box.clientHeight;
  if (W < 60 || H < 60) return;
  // Kernhandel (9:30–16:00), 23 Std. (Overnight ab 21:00 bis Nachbörse 20:00) oder letzte 60 Minuten über alle Sitzungen
  const kern = d.kerzen || [];
  const alleK = [...(d.erweitert || []).map((x) => ({ ...x, ext: true })), ...kern.map((x) => ({ ...x, s: 'offen' }))].sort((p, q) => p.t - q.t);
  let modus = liveFenster === 'tag' && !kern.length ? 'erw' : liveFenster;
  let k, P, m0, m1, zeitText, ticks;
  if (modus === 'tag') { k = kern; P = (x) => x.m; m0 = 570; m1 = 960; zeitText = nyZeit; ticks = (p) => p % 30 === 0; }
  else if (modus === 'erw') { k = alleK; P = (x) => (x.m - 1260 + 1440) % 1440; m0 = 0; m1 = 1380; zeitText = (p) => nyZeit((p + 1260) % 1440); ticks = (p) => p % (W < 700 ? 180 : 120) === 0; }
  else {
    const t0 = alleK.length ? alleK.at(-1).t - 59 * 60 : 0;
    k = alleK.filter((x) => x.t >= t0); P = (x) => Math.round((x.t - t0) / 60); m0 = 0; m1 = 60;
    zeitText = (p) => uhrzeit((t0 + p * 60) * 1000); ticks = (p) => (Math.round(t0 / 60) + p) % 10 === 0;
  }
  if (!k.length) { box.innerHTML = `<div class="laedt" style="animation:none">Noch kein Handel in diesem Handelstag${d.sitzung_name ? ' (jetzt: ' + esc(d.sitzung_name) + ')' : ''}.</div>`; return; }
  const kv = k.filter((x) => x.vwap != null);
  const L = 6, R = 58, O = 6, hP = Math.round(H * (gross ? 0.62 : 0.6)), hV = Math.round(H * 0.17), hD = H - hP - hV - 18;
  const lv = [[d.vortag, 'Vortag', css('--grau')], [d.eroeffnung.fertig ? d.eroeffnung.hoch : null, 'ER hoch', '#d8c06a'], [d.eroeffnung.fertig ? d.eroeffnung.tief : null, 'ER tief', '#d8c06a'], [d.profil?.poc, 'POC', css('--feld')]];
  // Ganzer Tag: Bänder und nahe Marken gehören in den Ausschnitt; letzte 60 Minuten: nur Kerzen und VWAP, damit nichts gestaucht wird
  const eng = modus === '60';
  const preise = k.flatMap((x) => [x.h, x.l]).concat(eng ? kv.map((x) => x.vwap) : kv.flatMap((x) => [x.vwap + 2 * x.sd, x.vwap - 2 * x.sd]));
  let lo = Math.min(...preise), hi = Math.max(...preise);
  if (!eng) for (const [v] of lv) if (v && v > lo - (hi - lo) * .3 && v < hi + (hi - lo) * .3) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const pad = (hi - lo) * .04 || 1; lo -= pad; hi += pad;
  const X = (m) => L + (m - m0 + .5) / (m1 - m0) * (W - L - R), Y = (p) => O + (1 - (p - lo) / (hi - lo)) * (hP - O);
  const XK = (x) => X(P(x));
  const bw = Math.max(1, (W - L - R) / (m1 - m0) * .7);
  let s = '';
  // Sitzungen im 23-Std.-Chart als ruhige Flächen mit Namen
  if (modus === 'erw') for (const [a, z, n, hell] of [[0, 420, 'Overnight', .035], [420, 750, 'vorbörslich', .018], [750, 1140, 'Kernhandel', 0], [1140, 1380, 'nachbörslich', .018]]) {
    if (hell) s += `<rect x="${X(a) - .5}" width="${X(z) - X(a)}" y="${O}" height="${H - O - 14}" fill="#ffffff" opacity="${hell}"/>`;
    s += `<text x="${X(a) + 4}" y="${O + 10}" class="at" style="fill:#7d8a90;font-size:9.5px">${n}</text>`;
  }
  for (const v of schritte(lo, hi, Math.max(3, Math.floor(hP / 45)))) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#141a1e"/><text x="${W - R + 4}" y="${Y(v) + 3}" class="at">${f(v, v > 999 ? 0 : 2)}</text>`;
  for (let m = m0; m <= m1; m++) if (ticks(m)) s += `<line x1="${X(m) - .5}" x2="${X(m) - .5}" y1="${O}" y2="${H - 14}" stroke="#141a1e"/><text x="${X(m)}" y="${H - 3}" text-anchor="middle" class="at">${zeitText(m)}</text>`;
  const clip = 'lv' + Math.random().toString(36).slice(2, 7);
  s += `<defs><clipPath id="${clip}"><rect x="0" y="${O}" width="${W - R}" height="${hP - O}"/></clipPath></defs><g clip-path="url(#${clip})">`;
  // Value Area als Fläche, VWAP-Bänder (nur Kernhandel)
  if (d.profil?.vah) s += `<rect x="${modus === 'erw' ? X(750) : L}" width="${modus === 'erw' ? X(1140) - X(750) : W - L - R}" y="${Y(d.profil.vah)}" height="${Math.max(0, Y(d.profil.val) - Y(d.profil.vah))}" fill="${css('--feld')}" opacity=".05"/>`;
  if (kv.length) {
    const band = (a) => kv.map((x, i) => (i ? 'L' : 'M') + XK(x).toFixed(1) + ' ' + Y(x.vwap + a * x.sd).toFixed(1)).join('');
    const flaeche = (a) => band(a) + kv.slice().reverse().map((x) => 'L' + XK(x).toFixed(1) + ' ' + Y(x.vwap - a * x.sd).toFixed(1)).join('') + 'Z';
    s += `<path d="${flaeche(2)}" fill="#7fb8ff" opacity=".04"/><path d="${flaeche(1)}" fill="#7fb8ff" opacity=".06"/><path d="${band(0)}" fill="none" stroke="#7fb8ff" stroke-width="1.3"/>`;
  }
  for (const [v, t, farbe] of lv) if (v && v >= lo && v <= hi) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${farbe}" stroke-dasharray="4 3" opacity=".7"/><text x="${W - R - 3}" y="${Y(v) - 3}" text-anchor="end" class="at" style="fill:${farbe}">${t} ${f(v, 2)}</text>`;
  // Kerzen (außerhalb des Kernhandels blasser)
  for (const x of k) {
    const farbe = x.c >= x.o ? css('--gewinn') : css('--verlust');
    s += `<g${x.ext ? ' opacity=".55"' : ''}><line x1="${XK(x)}" x2="${XK(x)}" y1="${Y(x.h)}" y2="${Y(x.l)}" stroke="${farbe}"/><rect x="${XK(x) - bw / 2}" width="${bw}" y="${Y(Math.max(x.o, x.c))}" height="${Math.max(1, Math.abs(Y(x.o) - Y(x.c)))}" fill="${farbe}"/></g>`;
  }
  // Ausreißer-Minuten markieren
  for (const a of d.ausreisser || []) if (P(a) >= m0 && P(a) <= m1) s += `<circle cx="${XK(a)}" cy="${Y(a.h) - 6}" r="2.5" fill="#d8c06a" data-t="Minute ${uhrzeit(a.t * 1000)}: Volumen ${f(a.rvol, 1)}× üblich"/>`;
  if (liveMarke) { const x = k.find((q) => q.t === liveMarke); if (x) s += `<rect x="${XK(x) - bw}" width="${bw * 2}" y="${O}" height="${H - O - 14}" fill="none" stroke="${css('--text')}" stroke-dasharray="2 2"/>`; }
  s += '</g>';
  const p = d.preis;
  if (p && p >= lo && p <= hi) s += `<line x1="${L}" x2="${W - R}" y1="${Y(p)}" y2="${Y(p)}" stroke="${css('--text')}" stroke-width=".6" opacity=".5"/><rect x="${W - R}" y="${Y(p) - 7}" width="${R}" height="14" fill="${css('--text')}"/><text x="${W - R + 4}" y="${Y(p) + 3.5}" class="at" style="fill:#000">${f(p, p > 999 ? 1 : 2)}</text>`;
  // Volumen: Höhe = Volumen, Farbe = Anteil Käufer/Verkäufer; Linie = üblich zur Uhrzeit
  const y0V = hP + 4, vs = (kv.length ? kv : k).map((x) => Math.max(x.v, x.ueblich || 0)).sort((p, q) => p - q), vmax = Math.max(1, (vs[Math.floor(vs.length * .95)] || 1) * 1.25);   // Eröffnungsminute würde sonst alles plattdrücken
  s += `<text x="${L + 2}" y="${y0V + 9}" class="at">Volumen · Linie = üblich</text>`;
  for (const x of k) {
    if (x.ext && (!d.erw_volumen || x.m === 960)) continue;   // Yahoo meldet außerhalb des Kernhandels meist kein Volumen
    const h = Math.min(1, x.v / vmax) * (hV - 4), anteil = x.v ? x.delta / x.v : 0;
    s += `<rect x="${XK(x) - bw / 2}" width="${bw}" y="${y0V + hV - h}" height="${h}" fill="${anteil >= 0 ? css('--gewinn') : css('--verlust')}" opacity="${0.25 + Math.abs(anteil) * .65}"/>`;
  }
  s += `<path d="${kv.filter((x) => x.ueblich).map((x, i) => (i ? 'L' : 'M') + XK(x).toFixed(1) + ' ' + (y0V + hV - Math.min(1, x.ueblich / vmax) * (hV - 4)).toFixed(1)).join('')}" fill="none" stroke="${css('--grau')}" stroke-width=".8"/>`;
  // Kumuliertes Delta
  const y0D = hP + hV + 6, cd = kv.length ? kv.map((x) => x.cum_delta) : [0], dlo = Math.min(0, ...cd), dhi = Math.max(0, ...cd);
  const YD = (v) => y0D + (1 - (v - dlo) / ((dhi - dlo) || 1)) * (hD - 4);
  s += `<line x1="${L}" x2="${W - R}" y1="${YD(0)}" y2="${YD(0)}" stroke="#2a3036"/><text x="${L + 2}" y="${y0D + 9}" class="at">kumuliertes Delta (Schätzung) ${mioV(cd.at(-1))}</text>`;
  s += `<path d="${kv.map((x, i) => (i ? 'L' : 'M') + XK(x).toFixed(1) + ' ' + YD(x.cum_delta).toFixed(1)).join('')}" fill="none" stroke="${cd.at(-1) >= 0 ? css('--gewinn') : css('--verlust')}" stroke-width="1.2"/>`;
  box.innerHTML = `<svg width="${W}" height="${H}" class="live-svg">${s}<line class="fk" x1="0" x2="0" y1="${O}" y2="${H - 14}" stroke="${css('--grau')}" stroke-width=".6" style="display:none"/></svg>`;
  const svg = box.firstChild, fk = $('.fk', svg);
  svg.onmousemove = (e) => {
    const r = svg.getBoundingClientRect(), m = Math.round(m0 - .5 + (e.clientX - r.left - L) / (W - L - R) * (m1 - m0));
    const x = k.find((q) => P(q) === m); if (!x) { tip.style.display = 'none'; fk.style.display = 'none'; return; }
    fk.setAttribute('x1', X(m)); fk.setAttribute('x2', X(m)); fk.style.display = '';
    zeig(e, `<b>${uhrzeit(x.t * 1000)}</b>${x.ext ? ' · ' + esc({ nacht: 'Overnight', vor: 'vorbörslich', nach: 'nachbörslich' }[x.s] || '') : ''} · O ${f(x.o, 2)} H ${f(x.h, 2)} T ${f(x.l, 2)} S ${f(x.c, 2)}<br>Volumen ${mio(x.v)}${x.rvol != null ? ` (${f(x.rvol, 1)}× üblich)` : ''} · Delta ${mioV(x.delta)}${x.cum_delta != null ? ' · kumuliert ' + mioV(x.cum_delta) : ''}${x.vwap != null ? `<br>VWAP ${f(x.vwap, 2)} · Kurs ${vz((x.c - x.vwap) / (x.sd || 1), 1)} σ vom VWAP` : ''}`);
  };
  svg.onmouseleave = () => { tip.style.display = 'none'; fk.style.display = 'none'; };
}

// Kompaktes Zeit-Diagramm in echten Pixeln für kleine Fenster: mehrere Felder untereinander mit
// gemeinsamer Zeitachse, Werte rechts an der Achse, Bezugslinien mit Beschriftung, Schild mit dem
// letzten Wert, Fadenkreuz mit Tooltip. Reihen: { w, farbe, breite, strich, art: 'linie'|'balken'|'flaeche',
// farbeFn(v,i), ende: true|Text }. Feld: { reihen, h, titel, fmt, null, sym, min, max, ref: [{ y, text, farbe }] }.
function kurve(box, cfg) {
  box.classList.add('pl');
  const malen = () => {
    const W = box.clientWidth, H = box.clientHeight; if (W < 60 || H < 40) return;
    const n = cfg.n, L = 4, R = cfg.rechts ?? 50, U = cfg.zeit ? 15 : 3, O = 3, LU = 7;
    const felder = cfg.felder, summe = felder.reduce((a, p) => a + (p.h || 1), 0);
    const innen = H - O - U - LU * (felder.length - 1);
    const X = (i) => L + (n > 1 ? i / (n - 1) : .5) * (W - L - R), bw = Math.max(1, (W - L - R) / Math.max(1, n));
    const id = 'k' + Math.random().toString(36).slice(2, 8);
    let y0 = O, g = '', defs = '', schilder = [];
    felder.forEach((p, fi) => {
      const ph = innen * (p.h || 1) / summe, alle = [];
      for (const r of p.reihen) for (const v of r.w) if (v != null && isFinite(v)) alle.push(v);
      for (const rf of p.ref || []) if (rf.mit) alle.push(rf.y);
      let lo = p.min ?? (alle.length ? Math.min(...alle) : 0), hi = p.max ?? (alle.length ? Math.max(...alle) : 1);
      if (p.null || p.reihen.some((r) => r.art === 'balken' || r.art === 'flaeche')) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      if (p.sym) { const m = Math.max(Math.abs(lo), Math.abs(hi)); lo = -m; hi = m; }
      if (!(hi > lo)) { hi = lo + 1; lo -= 1; }
      const pad = (hi - lo) * .07; if (p.min == null) lo -= pad; if (p.max == null) hi += pad;
      const Y = (v) => y0 + (1 - (v - lo) / (hi - lo)) * ph, fmt = p.fmt || ((q) => f(q, 1));
      defs += `<clipPath id="${id}${fi}"><rect x="${L}" y="${y0}" width="${W - L - R}" height="${ph}"/></clipPath>`;
      const yt = schritte(lo, hi, Math.max(2, Math.min(5, Math.floor(ph / 26))));
      g += yt.map((v) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${W - R + 5}" y="${Y(v) + 3.5}" class="at">${fmt(v)}</text>`).join('');
      if (lo < 0 && hi > 0) g += `<line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="#3a454b"/>`;
      g += `<g clip-path="url(#${id}${fi})">`;
      for (const rf of p.ref || []) if (rf.y > lo && rf.y < hi) g += `<line x1="${L}" x2="${W - R}" y1="${Y(rf.y)}" y2="${Y(rf.y)}" stroke="${rf.farbe || '#d8c06a'}" stroke-dasharray="3 3" opacity=".7"/>${rf.text ? `<text x="${L + 3}" y="${Y(rf.y) - 3}" class="at" style="fill:${rf.farbe || '#d8c06a'};font-size:9.5px">${rf.text}</text>` : ''}`;
      for (const r of p.reihen) {
        const farbe = r.farbe || css('--text');
        if (r.art === 'balken') {
          r.w.forEach((v, i) => { if (v == null) return; const a = Y(Math.max(0, v)), b = Y(Math.min(0, v)); g += `<rect x="${X(i) - bw / 2 + .5}" width="${Math.max(.8, bw - 1)}" y="${a}" height="${Math.max(.8, b - a)}" fill="${r.farbeFn ? r.farbeFn(v, i) : v >= 0 ? css('--gewinn') : css('--verlust')}" ${r.deck ? `opacity="${r.deck(v, i)}"` : ''}/>`; });
          continue;
        }
        const d = r.w.map((v, i) => v == null ? '' : `${i && r.w[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
        if (r.art === 'flaeche') {
          const erst = r.w.findIndex((v) => v != null), letzt = r.w.length - 1 - [...r.w].reverse().findIndex((v) => v != null);
          const zu = `${d}L${X(letzt)} ${Y(0)}L${X(erst)} ${Y(0)}Z`, y00 = Y(0);
          defs += `<clipPath id="${id}${fi}o"><rect x="0" y="0" width="${W}" height="${y00}"/></clipPath><clipPath id="${id}${fi}u"><rect x="0" y="${y00}" width="${W}" height="${H}"/></clipPath>`;
          g += `<path d="${zu}" fill="${css('--gewinn')}" opacity=".22" clip-path="url(#${id}${fi}o)"/><path d="${zu}" fill="${css('--verlust')}" opacity=".22" clip-path="url(#${id}${fi}u)"/>`;
          g += `<path d="${d}" fill="none" stroke="${css('--gewinn')}" stroke-width="1.2" clip-path="url(#${id}${fi}o)"/><path d="${d}" fill="none" stroke="${css('--verlust')}" stroke-width="1.2" clip-path="url(#${id}${fi}u)"/>`;
        } else g += `<path d="${d}" fill="none" stroke="${farbe}" stroke-width="${r.breite || 1.2}" ${r.strich ? 'stroke-dasharray="4 3"' : ''}/>`;
        if (r.ende) {
          const li = r.w.length - 1 - [...r.w].reverse().findIndex((v) => v != null), v = r.w[li];
          if (v != null) { const fb = r.art === 'flaeche' ? (v >= 0 ? css('--gewinn') : css('--verlust')) : farbe; g += `<circle cx="${X(li)}" cy="${Y(v)}" r="2.2" fill="${fb}"/>`; schilder.push({ y: Y(v), text: r.ende === true ? fmt(v) : r.ende, farbe: fb, lo: y0, hi: y0 + ph }); }
        }
      }
      g += '</g>';
      if (p.titel) g += `<text x="${L + 3}" y="${y0 + 10}" class="an" style="font-size:10px">${p.titel}</text>`;
      y0 += ph + LU;
    });
    // Schilder mit dem letzten Wert rechts an der Achse (überlappende auseinanderschieben)
    schilder.sort((a, b) => a.y - b.y).forEach((s, i, a) => { if (i && s.y - a[i - 1].y < 13) s.y = a[i - 1].y + 13; s.y = Math.max(s.lo + 6, Math.min(s.hi - 6, s.y)); });
    g += schilder.map((s) => `<rect x="${W - R + 1}" y="${s.y - 6.5}" width="${R - 2}" height="13" rx="2" fill="${s.farbe}"/><text x="${W - R + 4}" y="${s.y + 3.5}" class="at" style="fill:#0a0c0e;font-weight:600;stroke:none">${s.text}</text>`).join('');
    // Zeitachse: runde Uhrzeiten, mindestens 55 px Abstand
    if (cfg.zeit) {
      const mpi = cfg.minProIndex || 1, schritt = [5, 10, 15, 30, 60, 120, 240].find((s) => s / mpi * bw >= 55) || 240;
      let letzt = -1e9;
      for (let i = 0; i < n; i++) {
        const z = cfg.zeit(i), [hh, mm] = (z || '').split(':').map(Number);
        if (!isFinite(hh) || (hh * 60 + mm) % schritt || X(i) - letzt < 50) continue;
        g += `<line x1="${X(i)}" x2="${X(i)}" y1="${O}" y2="${H - U}" class="gl"/><text x="${X(i)}" y="${H - 3}" text-anchor="middle" class="at">${z}</text>`; letzt = X(i);
      }
    }
    for (const mk of cfg.marken || []) if (mk.i >= 0 && mk.i < n) g += `<line x1="${X(mk.i)}" x2="${X(mk.i)}" y1="${O}" y2="${H - U}" stroke="${mk.farbe || '#d8c06a'}" stroke-dasharray="2 2"/>${mk.text ? `<text x="${X(mk.i) + 3}" y="${O + 9}" class="at" style="fill:${mk.farbe || '#d8c06a'};font-size:9.5px">${mk.text}</text>` : ''}`;
    box.innerHTML = `<svg width="${W}" height="${H}" style="display:block"><defs>${defs}</defs>${g}<line class="kv-fk" y1="${O}" y2="${H - U}" stroke="#7d8a90" stroke-dasharray="2 2" style="display:none"/></svg>`;
    const svg = box.firstChild, fk = svg.lastChild;
    svg.onmousemove = (e) => {
      const rc = svg.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - rc.left - L) / ((W - L - R) || 1) * (n - 1))));
      fk.setAttribute('x1', X(i)); fk.setAttribute('x2', X(i)); fk.style.display = '';
      if (cfg.tipp) zeig(e, cfg.tipp(i));
    };
    svg.onmouseleave = () => { fk.style.display = 'none'; tip.style.display = 'none'; };
    if (cfg.klick) svg.onclick = (e) => { const rc = svg.getBoundingClientRect(); cfg.klick(Math.max(0, Math.min(n - 1, Math.round((e.clientX - rc.left - L) / ((W - L - R) || 1) * (n - 1))))); };
  };
  box._ro?.disconnect(); box._ro = new ResizeObserver(() => malen()); box._ro.observe(box);
  requestAnimationFrame(malen);
}
const kurz = (x) => x == null ? '–' : Math.abs(x) >= 1e9 ? f(x / 1e9, 1) + 'B' : Math.abs(x) >= 1e6 ? f(x / 1e6, 1) + 'M' : Math.abs(x) >= 1e3 ? f(x / 1e3, 0) + 'k' : f(x, 0);

// Druck: Kurs gegen VWAP, Delta je Minute und Volumen gegen üblich, letzte 45 Minuten auf einer Zeitachse
function liveDruck(el, d) {
  const k = (d.kerzen || []).slice(-46, -1);   // die laufende Minute ist noch nicht fertig
  const t = d.tempo || {};
  const dq = (a, b) => b ? vz(a / b * 100, 0) + ' %' : '–';
  el.innerHTML = zahlen([['Delta 15 Min.', `<span class="${kl(d.delta_15)}">${dq(d.delta_15, d.volumen_15)}</span>`], ['Delta Tag', `<span class="${kl(d.delta)}">${dq(d.delta, d.volumen)}</span>`], ['Vol. × Tag', f(d.rvol_tag, 2)]]) +
    `<table class="live-tempo"><thead><tr><th>Tempo</th><th>1 Min.</th><th>5 Min.</th><th>15 Min.</th></tr></thead><tbody><tr><td class="grau">Bewegung</td>${['1', '5', '15'].map((n) => `<td class="z ${kl(t[n]?.prozent)}">${t[n] ? vz(t[n].prozent, 2) + '%' : '–'}</td>`).join('')}</tr><tr><td class="grau" data-t="Bewegung geteilt durch die übliche Schwankung desselben Zeitraums (aus den letzten Handelstagen). Ab ±3 σ ungewöhnlich schnell.">in σ</td>${['1', '5', '15'].map((n) => sigZelle(t[n]?.sigma)).join('')}</tr></tbody></table>` +
    `<div class="pl live-druck"></div>`;
  if (k.length < 3) return;
  const rv = k.map((x) => x.rvol), rmax = Math.min(10, Math.max(4.5, ...rv.filter((v) => v != null)) * 1.05);
  const nk = (d.waehrung === 'USD' || !d.waehrung) && d.preis < 1000 ? 2 : 1;
  kurve($('.live-druck', el), {
    n: k.length, zeit: (i) => uhrzeit(k[i].t * 1000),
    felder: [
      { titel: 'Kurs und VWAP', h: 1.3, fmt: (v) => f(v, nk), reihen: [{ w: k.map((x) => x.vwap), farbe: '#7fb8ff', strich: true, breite: 1 }, { w: k.map((x) => x.c), farbe: css('--text'), ende: true }] },
      { titel: 'Delta je Minute (Käufer +, Verkäufer −)', h: 1, sym: true, fmt: kurz, reihen: [{ w: k.map((x) => x.delta), art: 'balken', deck: (v, i) => k[i].v ? Math.min(1, .35 + Math.abs(v) / k[i].v * 2) : .5 }] },
      { titel: 'Volumen gegen üblich', h: 1, min: 0, max: rmax, fmt: (v) => f(v, 0) + '×', ref: [{ y: 1, text: 'üblich', farbe: '#7d8a90' }, { y: 4, text: '4×', farbe: '#d8c06a' }],
        reihen: [{ w: rv.map((v) => v == null ? null : Math.min(v, rmax)), art: 'balken', farbeFn: (v) => v >= 4 ? '#d8c06a' : v >= 2 ? '#a89a5c' : v >= 1 ? css('--feld') : '#3a454b' }] },
    ],
    tipp: (i) => { const x = k[i]; return `<b>${uhrzeit(x.t * 1000)}</b> · Kurs ${f(x.c, 2)} (VWAP ${f(x.vwap, 2)})<br>Delta ${mioV(x.delta)} von ${mio(x.v)} (${vz(x.v ? x.delta / x.v * 100 : 0, 0)} %)<br>Volumen ${f(x.rvol, 1)}× üblich (${mio(x.v)} statt ${mio(x.ueblich)})`; },
    klick: (i) => { liveMarke = k[i].t; fensterNeu(['LV']); },
  });
}

BILDSCHIRME.LIVE = {
  name: 'Live: ein Wert in die Tiefe',
  reihen: '1fr 1fr 1fr',
  leisteGruppe: 'fokus',
  leisteTakt: 5,
  get leisteUrls() { return [liveUrl(), MARKT_URL]; },
  quellen: [['Yahoo', '1-Minuten-Kerzen, wenige Sekunden alt, alle 5 s'], ['Delta', 'Schätzung aus jeder Minutenkerze (kein Orderbuch)'], ['Üblich', 'Median derselben Minute der letzten 5 Handelstage']],
  async leiste(el) {
    const d = await holen(liveUrl());
    const m = await holen(MARKT_URL).catch(() => null);
    const frisch = d.alter != null && d.alter < 90;
    const lage = d.eroeffnung?.fertig && d.eroeffnung.hoch ? Math.max(0, Math.min(100, (d.preis - d.eroeffnung.tief) / ((d.eroeffnung.hoch - d.eroeffnung.tief) || 1) * 100)) : null;
    const dq = d.volumen ? d.delta / d.volumen * 100 : null, dq15 = d.volumen_15 ? d.delta_15 / d.volumen_15 * 100 : null;
    const zelle = (n, wert, unten, t, skala) => `<div class="kz kz-einfach"${t ? ` data-t="${esc(t)}"` : ''}><div class="n"><span>${n}</span></div><div class="gross">${wert}</div><div class="dif">${unten || ''}</div>${skala || ''}</div>`;
    const sk = (pos, a, b) => pos == null ? '' : `<div class="skala"><span>${a}</span><div class="bahn"><b style="left:${Math.max(0, Math.min(100, pos))}%"></b></div><span>${b}</span></div>`;
    el.style.gridTemplateColumns = 'minmax(8rem, 1fr) minmax(9rem, 1.2fr) repeat(7, 1fr)';
    el.innerHTML = `<div class="kz kz-einfach vol-wahl"><div class="n"><span>Wert</span><small>Taste W</small></div><button class="wm-knopf" aria-haspopup="listbox">${esc(liveTicker)}<span class="wm-pfeil">▾</span></button><div class="dif">${esc(d.name || '')}</div></div>` +
      `<div class="kz kz-einfach" data-t="${esc(d.quelle || '')}"><div class="n"><span>${frisch ? '<i class="led"></i>' : ''}Kurs ${esc(d.waehrung || '')}</span><small>${d.kurs_aus && d.kurs_aus !== 'offen' ? esc(d.kurs_aus_name) + ' · ' : ''}${d.alter ?? '–'} s alt</small></div><div class="gross">${f(d.preis, d.preis > 999 ? 1 : 2)}</div><div class="dif"><span class="${kl(d.veraenderung)}">${vz(d.veraenderung, 2)} %</span>${d.schluss && d.kurs_aus !== 'offen' ? ` · seit Schluss <span class="${kl(d.preis - d.schluss)}">${vz((d.preis / d.schluss - 1) * 100, 2)} %</span>` : ` · Vortag ${f(d.vortag, 2)}`}</div></div>` +
      zelle('gegen VWAP', `<span class="${kl(d.abstand_vwap_sd)}">${vz(d.abstand_vwap_sd, 1)}σ</span>`, 'VWAP ' + f(d.vwap, 2), 'Abstand zum volumengewichteten Durchschnittspreis des Tages in Standardabweichungen. Über +2 σ bzw. unter −2 σ ist weit gelaufen.', sk(50 + (d.abstand_vwap_sd || 0) * 16.7, '−3σ', '+3σ')) +
      zelle('Delta Tag', `<span class="${kl(dq)}">${vz(dq, 0)}<small>%</small></span>`, mioV(d.delta) + ' Stück', 'Geschätzter Überhang der Käufer (+) bzw. Verkäufer (−) in % des Volumens. Schätzung aus jeder Minutenkerze.', sk(50 + (dq || 0) * 2, 'Verk.', 'Käufer')) +
      zelle('Delta 15 Min.', `<span class="${kl(dq15)}">${vz(dq15, 0)}<small>%</small></span>`, mioV(d.delta_15) + ' Stück', 'Wie Delta Tag, nur die letzten 15 Minuten. Läuft es gegen den Kurs, steht unten bei „Lage“ eine Divergenz.', sk(50 + (dq15 || 0) * 1.5, 'Verk.', 'Käufer')) +
      zelle('Volumen', `${f(d.rvol_tag, 2)}<small>×</small>`, 'gegen üblich bis jetzt', 'Volumen seit Eröffnung gegen den Median derselben Minuten der letzten 5 Handelstage.', sk(Math.log2(d.rvol_tag || 1) * 25 + 50, '0,25×', '4×')) +
      zelle('Tempo 5 Min.', `<span class="${kl(d.tempo?.['5']?.sigma)}">${vz(d.tempo?.['5']?.sigma, 1)}σ</span>`, d.tempo?.['5'] ? vz(d.tempo['5'].prozent, 2) + ' %' : '', 'Bewegung der letzten 5 Minuten geteilt durch die übliche 5-Minuten-Schwankung. Ab ±3 σ ungewöhnlich schnell.', sk(50 + (d.tempo?.['5']?.sigma || 0) * 12.5, '−4σ', '+4σ')) +
      zelle('Eröffnungsspanne', lage == null ? '–' : d.preis > d.eroeffnung.hoch ? '<span class="plus">darüber</span>' : d.preis < d.eroeffnung.tief ? '<span class="minus">darunter</span>' : f(lage, 0) + '<small>%</small>', d.eroeffnung?.fertig ? `${f(d.eroeffnung.tief, 2)} – ${f(d.eroeffnung.hoch, 2)}` : 'läuft noch', 'Lage des Kurses in der Spanne der ersten 30 Minuten (0 % = Tief, 100 % = Hoch, darüber/darunter = ausgebrochen).', sk(lage == null ? null : Math.max(0, Math.min(100, lage)), 'tief', 'hoch')) +
      (m && !m.fehler ? zelle('S&amp;P 500 innen', `<span class="plus">${m.oben.at(-1)}</span>/<span class="minus">${m.unten.at(-1)}</span>`, `Minuten-TICK ${vz(m.tick.at(-1), 0)}`, 'Wie viele S&P-500-Werte über bzw. unter ihrem Vortagesschluss stehen; Minuten-TICK = Werte, die in der letzten Minute stiegen, minus die, die fielen.', sk(m.oben.at(-1) / m.n * 100, 'alle ↓', 'alle ↑')) : zelle('S&amp;P 500 innen', '–', 'lädt'));
    $('.wm-knopf', el).onclick = (e) => { e.stopPropagation(); volMenue(e.currentTarget, liveListe, liveWechseln); };
  },
  fenster: [
    { k: 'LV', get titel() { return `${esc(liveTicker)} live · 1-Minuten-Kerzen`; }, s: 7, reihe: 2, gruppen: ['fokus'], takt: 5, get urls() { return [liveUrl()]; }, ziel: 'chartanalyse',
      html: '<div class="live-kopf"><span class="mkt-tasten"><button data-lf="tag" data-t="9:30–16:00 New York">Kernhandel</button><button data-lf="erw" data-t="ganzer Handelstag im 23/5-Handel: Overnight ab 21:00 (Vorabend), vorbörslich ab 4:00, Kernhandel, nachbörslich bis 20:00 (New York)">23 Std.</button><button data-lf="60">Letzte 60 Min.</button></span><span class="grau live-leg"><i style="background:#7fb8ff"></i>VWAP ±1/2σ <i style="background:#d8c06a"></i>Eröffnungsspanne · ● Volumen ≥ 4× <i style="background:var(--feld)"></i>POC, Value Area</span></div><div class="pl live-chart"></div>',
      async laden(el) {
        const d = await holen(liveUrl());
        el.querySelectorAll('[data-lf]').forEach((b) => { b.classList.toggle('an', b.dataset.lf === liveFenster); b.onclick = () => { liveFenster = b.dataset.lf; try { localStorage.setItem('terminalLiveFenster', liveFenster); } catch {} fensterNeu(['LV']); }; });
        const box = $('.live-chart', el);
        requestAnimationFrame(() => liveChart(box, d));
        new ResizeObserver(() => liveChart(box, d)).observe(box);
        return `${d.kerzen.length} Min. · ${d.alter ?? '–'} s alt`;
      } },
    { k: 'VP', titel: 'Volumenprofil heute', s: 2, reihe: 2, gruppen: ['fokus'], takt: 15, get urls() { return [liveUrl()]; },
      async laden(el) {
        const d = await holen(liveUrl()), p = d.profil;
        if (!p?.preise) throw new Error('noch kein Handel');
        const mx = Math.max(...p.volumen);
        el.innerHTML = zahlen([['POC', f(p.poc, 2)], ['VA', `${f(p.val, 1)}–${f(p.vah, 1)}`]]) + `<div class="live-profil">${p.preise.map((pr, i) => ({ pr, v: p.volumen[i] })).reverse().map(({ pr, v }) => {
          const inVa = pr >= p.val && pr <= p.vah, hier = Math.abs(pr - d.preis) <= (p.preise[1] - p.preise[0]) / 2;
          return `<div class="${hier ? 'hier' : ''}" data-t="${f(pr, 2)}: ${mio(v)} Stück${Math.abs(pr - p.poc) < 1e-6 ? ' · POC' : ''}"><span>${f(pr, pr > 999 ? 0 : 2)}</span><i style="width:${v / mx * 100}%;background:${Math.abs(pr - p.poc) < 1e-6 ? '#d8c06a' : inVa ? css('--feld') : '#3a454b'}"></i></div>`;
        }).join('')}</div>`;
        return 'Kurs markiert';
      } },
    { k: 'DR', titel: 'Druck und Tempo', s: 3, reihe: 2, gruppen: ['fokus'], takt: 5, get urls() { return [liveUrl()]; },
      async laden(el) {
        const d = await holen(liveUrl());
        liveDruck(el, d);
        return 'letzte 45 Min. · Klick: im Chart';
      } },
    { k: 'TP', titel: 'Minuten-Tape', s: 3, gruppen: ['fokus'], takt: 5, get urls() { return [liveUrl()]; }, html: '<table class="live-tape"></table>',
      async laden(el) {
        const d = await holen(liveUrl());
        const alleK = [...(d.erweitert || []).map((x) => ({ ...x, ext: true })), ...(d.kerzen || [])].sort((p, q) => p.t - q.t), k = alleK.slice(-40).reverse();
        $('table', el).innerHTML = `<thead><tr><th>Zeit</th><th>Schluss</th><th>Δ</th><th>Volumen</th><th>×</th><th>Delta</th></tr></thead><tbody>` + k.map((x, i) => {
          const vor = alleK[alleK.length - 1 - i - 1], dp = vor ? (x.c / vor.c - 1) * 100 : null, laufend = i === 0 && d.sitzung !== 'zu' && d.sitzung !== 'pause';
          return `<tr data-minute="${x.t}" class="${x.rvol >= 4 ? 'live-gross' : ''}${laufend ? ' grau' : ''}" data-t="${laufend ? 'Minute läuft noch' : x.ext ? { nacht: 'Overnight', vor: 'vorbörslich', nach: 'nachbörslich' }[x.s] || '' : `VWAP ${f(x.vwap, 2)}`}"><td class="z grau">${uhrzeit(x.t * 1000)}${x.ext ? '<sup class="us-phase"> ' + ({ nacht: 'ON', vor: 'V', nach: 'N' }[x.s] || '') + '</sup>' : ''}</td><td class="z">${f(x.c, 2)}</td><td class="z ${kl(dp)}">${vz(dp, 2)}</td><td class="z${x.ext && !x.v ? ' grau' : ''}">${x.ext && !x.v ? '–' : mio(x.v)}</td><td class="z" style="background:${x.rvol >= 2 ? `color-mix(in srgb, #d8c06a ${Math.min(45, Math.round(Math.log2(x.rvol) * 15))}%, transparent)` : 'transparent'}">${f(x.rvol, 1)}</td><td class="z" style="background:${zellFarbe(x.v ? x.delta / x.v : 0, 1)}">${x.ext && !x.v ? '<span class="grau">–</span>' : mioV(x.delta)}</td></tr>`;
        }).join('') + '</tbody>';
        el.querySelectorAll('tr[data-minute]').forEach((z) => { z.onclick = () => { liveMarke = +z.dataset.minute; fensterNeu(['LV']); }; });
        return 'Klick: im Chart zeigen';
      } },
    { k: 'AM', titel: 'Auffällige Minuten heute', s: 3, gruppen: ['fokus'], takt: 15, get urls() { return [liveUrl()]; }, html: '<table></table>',
      async laden(el) {
        const d = await holen(liveUrl()), a = (d.ausreisser || []).slice().sort((p, q) => q.t - p.t);
        $('table', el).innerHTML = a.length ? `<thead><tr><th>Zeit</th><th>×üblich</th><th>Kurs</th><th>Richtung</th><th>danach</th></tr></thead><tbody>` + a.map((x) => {
          const dp = (d.preis / x.c - 1) * 100, rt = x.v ? x.delta / x.v : 0;
          return `<tr data-minute="${x.t}" data-t="Volumen ${mio(x.v)} statt ${mio(x.ueblich)} · Delta ${mioV(x.delta)}"><td class="z grau">${uhrzeit(x.t * 1000)}</td><td class="z" style="background:color-mix(in srgb, #d8c06a ${Math.min(45, Math.round(Math.log2(x.rvol) * 12))}%, transparent)">${f(x.rvol, 1)}</td><td class="z">${f(x.c, 2)}</td><td class="z ${rt > .2 ? 'plus' : rt < -.2 ? 'minus' : 'grau'}">${rt > .2 ? 'Käufer' : rt < -.2 ? 'Verkäufer' : 'gemischt'}</td><td class="z ${kl(dp)}">${vz(dp, 2)}%</td></tr>`;
        }).join('') + '</tbody>' : '<tbody><tr><td class="grau">Heute noch keine Minute mit 4-fachem Volumen.</td></tr></tbody>';
        el.querySelectorAll('tr[data-minute]').forEach((z) => { z.onclick = () => { liveMarke = +z.dataset.minute; fensterNeu(['LV']); }; });
        return '„danach“ = Kurs jetzt';
      } },
    { k: 'GM', get titel() { return `${esc(liveTicker)} gegen den Markt`; }, s: 3, gruppen: ['fokus', 'markt'], takt: 15,
      get urls() { return [liveUrl(), ...liveBezuege().map((t) => '/api/live/fokus?ticker=' + t)]; },
      html: '<div class="satz mehrz gm-satz"></div><div class="pl gm-chart"></div>',
      async laden(el) {
        const bz = liveBezuege();
        const [d, ...bd] = await Promise.all([holen(liveUrl()), ...bz.map((t) => holen('/api/live/fokus?ticker=' + t).catch(() => null))]);
        const k = d.kerzen || []; if (k.length < 3) throw new Error('noch kein Handel heute');
        const pr = (x, vor) => (x / vor - 1) * 100;
        const reihe = (q) => { if (!q?.kerzen?.length) return null; const m = new Map(q.kerzen.map((x) => [x.t, x.c])); let l = null; return k.map((x) => { const c = m.get(x.t); if (c != null) l = c; return l == null ? null : pr(l, q.vortag); }); };
        const eigen = k.map((x) => pr(x.c, d.vortag)), b0 = reihe(bd[0]), b1 = reihe(bd[1]);
        if (!b0) throw new Error(bz[0] + ' gerade nicht lesbar');
        const vor = eigen.map((v, i) => b0[i] == null ? null : v - b0[i]);
        // Beta heute aus 5-Minuten-Renditen (ab 12 Abschnitten), Rest = eigenständige Bewegung
        let beta = null; const ra = [], rb = [];
        for (let i = 5; i < k.length; i += 5) if (b0[i] != null && b0[i - 5] != null) { ra.push(eigen[i] - eigen[i - 5]); rb.push(b0[i] - b0[i - 5]); }
        if (ra.length >= 12) { const ma = ra.reduce((p, q) => p + q, 0) / ra.length, mb = rb.reduce((p, q) => p + q, 0) / rb.length; let c = 0, v = 0; ra.forEach((x, i) => { c += (x - ma) * (rb[i] - mb); v += (rb[i] - mb) ** 2; }); beta = v ? c / v : null; }
        const e = eigen.at(-1), m0 = b0.at(-1), v0 = vor.at(-1), rest = beta == null ? null : e - beta * m0;
        const nb = (t) => t === 'SPY' ? 'S&amp;P 500' : t === 'QQQ' ? 'Nasdaq 100' : t === 'IWM' ? 'Russell 2000' : esc(t);
        $('.gm-satz', el).innerHTML = liveTicker === bz[0] ? '' : `<b>${esc(liveTicker)} ${vz(e, 2)} %</b>, ${nb(bz[0])} ${vz(m0, 2)} %: <span class="${kl(v0)}">${vz(v0, 2)} Pp.</span> ${v0 >= 0 ? 'besser' : 'schwächer'}.` +
          (beta != null ? ` Beta heute ${f(beta, 2)}${Math.abs(beta) > .2 ? `: der Markt erklärt ${vz(beta * m0, 2)} %, eigenständig <span class="${kl(rest)}">${vz(rest, 2)} %</span>` : ''}.` : '');
        const nk = Math.max(...[...eigen, ...b0].filter((v) => v != null).map(Math.abs)) < 1 ? 2 : 1;
        kurve($('.gm-chart', el), {
          n: k.length, zeit: (i) => uhrzeit(k[i].t * 1000),
          felder: [
            { titel: 'seit Vortagesschluss, %', h: 1.6, null: true, fmt: (v) => vz(v, nk), reihen: [
              ...(b1 ? [{ w: b1, farbe: '#8a7fd0', strich: true, breite: 1, ende: esc(bz[1]) }] : []),
              { w: b0, farbe: '#7fb8ff', breite: 1.1, ende: esc(bz[0]) }, { w: eigen, farbe: css('--text'), breite: 1.5, ende: true }] },
            { titel: `Vorsprung gegen ${esc(bz[0])} in Pp.`, h: 1, fmt: (v) => vz(v, nk), reihen: [{ w: vor, art: 'flaeche', ende: true }] },
          ],
          tipp: (i) => `<b>${uhrzeit(k[i].t * 1000)}</b> · ${esc(liveTicker)} ${vz(eigen[i], 2)} % · ${esc(bz[0])} ${vz(b0[i], 2)} %${b1 ? ` · ${esc(bz[1])} ${vz(b1[i], 2)} %` : ''}<br>Vorsprung ${vz(vor[i], 2)} Pp.`,
          klick: (i) => { liveMarke = k[i].t; fensterNeu(['LV']); },
        });
        return beta != null ? `Beta heute ${f(beta, 2)}` : 'Klick: Minute im Chart';
      } },
    { k: 'LG', titel: 'Lage und Sprünge im S&amp;P 500', s: 3, gruppen: ['fokus', 'markt'], takt: 15, get urls() { return [liveUrl(), MARKT_URL, '/api/nachrichten/live?stunden=12']; },
      html: '<div class="bp-titel">Lage (feste Regeln, keine Vorhersage)</div><div class="live-lage"></div><div class="bp-titel">Sprünge im S&amp;P 500 (über 4 σ in 5 Min.) mit News</div><table class="liste lg-sp"></table>',
      async laden(el) {
        const d = await holen(liveUrl());
        $('.live-lage', el).innerHTML = liveLage(d).map(([t, r, warn]) => `<div class="${warn ? 'warn' : ''}"><i class="${r > 0 ? 'plus' : r < 0 ? 'minus' : ''}"></i>${esc(t)}</div>`).join('');
        // Sprünge im S&P 500
        const [m, n] = await Promise.all([holen(MARKT_URL).catch(() => null), holen('/api/nachrichten/live?stunden=12').catch(() => ({ meldungen: [] }))]);
        const sp = (m?.spruenge || []).slice().reverse().slice(0, 12);
        const heute = new Date(); const tsVon = (min) => { const t = new Date(heute); t.setHours(0, min + nyVersatz(), 0, 0); return t.getTime(); };
        $('.lg-sp', el).innerHTML = sp.length ? '<tbody>' + sp.map((x) => {
          const t0 = tsVon(x.minute), passt = (n.meldungen || []).filter((q) => (q.ticker || []).includes(x.ticker) && Math.abs(new Date(q.zeit) - t0) < 30 * 60e3);
          const l = sicher(passt[0]?.link);
          return `<tr data-markt="${esc(x.ticker)}" data-t="Doppelklick: als Wert"><td class="z grau">${nyZeit(x.minute)}</td><td><b class="mono">${esc(x.ticker)}</b></td><td class="z ${kl(x.prozent)}">${vz(x.prozent, 2)}%</td><td class="z grau">${vz(x.sigma, 0)}σ</td><td class="txt">${passt.length ? (l ? `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(passt[0].titel)}</a>` : esc(passt[0].titel)) : '<span class="grau">keine Meldung</span>'}</td></tr>`;
        }).join('') + '</tbody>' : '<tbody><tr><td colspan="4" class="grau">Heute noch kein Sprung über 4 σ. Stärkste Bewegungen der letzten 15 Min.:</td></tr>' + (m?.beweger || []).slice(0, 8).map((x) => `<tr data-markt="${esc(x.ticker)}" data-t="Doppelklick: als Wert"><td><b class="mono">${esc(x.ticker)}</b></td><td class="z ${kl(x.m15)}">${vz(x.m15, 2)}%</td><td class="z grau">heute ${vz(x.tag, 1)}%</td><td class="txt grau">${esc(x.sektor || '')}</td></tr>`).join('') + '</tbody>';
        el.querySelectorAll('tr[data-markt]').forEach((z) => { z.ondblclick = () => liveWechseln(z.dataset.markt); });
        return 'Doppelklick: Sprung als Wert';
      } },
  ],
};

// ---------- FLOW: Innenleben des Markts ----------
const flowZeit = (m) => nyZeit(m.minuten.at(-1));

BILDSCHIRME.FLOW = {
  name: 'Flow: Innenleben des Markts',
  reihen: '1fr 1fr 1fr',
  leisteGruppe: 'breite',
  leisteTakt: 15,
  leisteUrls: [MARKT_URL, KRYPTO_URL],
  quellen: [['Yahoo', 'alle S&P-500-Werte, 1-Minuten-Kurse, jede Minute'], ['Binance', 'Bitcoin: jeder Trade mit Käufer-/Verkäuferseite, Orderbuch, Futures'], ['Gewichte', 'Börsenwert, Näherung']],
  async leiste(el) {
    const [m, k] = await Promise.all([holen(MARKT_URL), holen(KRYPTO_URL).catch(() => null)]);
    if (m.fehler) throw new Error(m.fehler);
    const n = m.minuten.length, t10 = m.tick.slice(-10), tick10 = t10.reduce((a, b) => a + b, 0) / (t10.length || 1);
    const h15 = m.neu_hoch.slice(-15).reduce((a, b) => a + b, 0), l15 = m.neu_tief.slice(-15).reduce((a, b) => a + b, 0);
    const zelle = (n0, wert, unten, t, pos, a, b) => `<div class="kz kz-einfach" data-t="${esc(t)}"><div class="n"><span>${n0}</span></div><div class="gross">${wert}</div><div class="dif">${unten}</div>${pos == null ? '' : `<div class="skala"><span>${a}</span><div class="bahn"><b style="left:${Math.max(0, Math.min(100, pos))}%"></b></div><span>${b}</span></div>`}</div>`;
    let btc = '';
    if (k && !k.fehler && k.minuten?.length) {
      const l60 = k.minuten.slice(-60), net = l60.reduce((a, x) => a + x.kauf - x.verkauf, 0), ges = l60.reduce((a, x) => a + x.kauf + x.verkauf, 0);
      const ub = k.buch?.baender?.['0.5']?.ungleich;
      btc = zelle('BTC Delta 60 Min.', `<span class="${kl(net)}">${vz(net / ges * 100, 0)}<small>%</small></span>`, mioV(net) + ' $', 'Echter Überhang aggressiver Käufer (+) bzw. Verkäufer (−) in der letzten Stunde, in % des gehandelten Werts (Binance Spot).', 50 + net / ges * 200, 'Verk.', 'Käufer') +
        zelle('BTC Orderbuch ±0,5 %', `<span class="${kl(ub)}">${vz(ub, 0)}<small>%</small></span>`, `Kurs ${f(k.letzter?.preis || k.minuten.at(-1).c, 0)} $`, 'Ungleichgewicht der offenen Kauf- und Verkaufsaufträge bis 0,5 % um die Mitte. Kann sich in Sekunden ändern (Aufträge werden oft zurückgezogen).', 50 + (ub || 0) / 2, 'Verk.', 'Käufer');
    }
    el.style.gridTemplateColumns = `repeat(${btc ? 9 : 7}, 1fr)`;
    el.innerHTML =
      zelle('S&amp;P 500 jetzt', `<span class="${kl(m.index_tag)}">${vz(m.index_tag, 2)}<small>%</small></span>`, `15 Min. ${vz(m.index_15, 2)} % · Stand ${flowZeit(m)}`, 'Aus allen Mitgliedern mit Börsenwert-Gewicht gerechnet.', null) +
      zelle('Steigend / fallend', `<span class="plus">${m.oben.at(-1)}</span>/<span class="minus">${m.unten.at(-1)}</span>`, `von ${m.n} · vor 30 Min. ${m.oben.at(-31) ?? '–'}/${m.unten.at(-31) ?? '–'}`, 'Werte über bzw. unter ihrem Vortagesschluss.', m.oben.at(-1) / m.n * 100, 'alle ↓', 'alle ↑') +
      zelle('Minuten-TICK', `<span class="${kl(m.tick.at(-1))}">${vz(m.tick.at(-1), 0)}</span>`, `Ø 10 Min. ${vz(tick10, 0)}`, 'Werte, die in der letzten Minute stiegen, minus Werte, die fielen (wie NYSE TICK, aber je Minute statt je Trade). Über +250 bzw. unter −250 = breiter Kauf- bzw. Verkaufsschub.', 50 + m.tick.at(-1) / 10, '−500', '+500') +
      zelle('Neue Tageshochs/-tiefs', `<span class="plus">${h15}</span>/<span class="minus">${l15}</span>`, 'letzte 15 Min.', 'Wie oft ein Wert in den letzten 15 Minuten ein neues Tageshoch bzw. -tief machte.', h15 + l15 ? h15 / (h15 + l15) * 100 : 50, 'Tiefs', 'Hochs') +
      zelle('Über Eröffnung', `${f(m.ueber_eroeffnung.at(-1), 0)}<small>%</small>`, 'der Werte', 'Anteil der Werte über ihrem Eröffnungskurs: Wird im Handel gekauft oder verkauft, unabhängig von der Lücke über Nacht?', m.ueber_eroeffnung.at(-1), '0 %', '100 %') +
      zelle('Gleichlauf 15 Min.', m.gleichlauf == null ? '–' : `${m.gleichlauf}<small>%</small>`, m.gleichlauf >= 75 ? 'alles läuft gleich: Makro' : m.gleichlauf <= 55 ? 'jeder für sich' : 'gemischt', 'Anteil der Werte, die in den letzten 15 Minuten in Richtung des Index liefen. Hoch = Makro-getrieben (Zinsen, News), niedrig = Einzelwerte.', m.gleichlauf, '50 %', '100 %') +
      zelle('Sektoren', `<span class="plus">${esc(m.sektoren[0]?.name || '')}</span>`, `schwächster: <span class="minus">${esc(m.sektoren.at(-1)?.name || '')}</span>`, 'Stärkster und schwächster Sektor heute.', null) + btc;
  },
  fenster: [
    { k: 'BRT', titel: 'Breite über den Tag: trägt der Markt den Index?', s: 6, gruppen: ['breite'], takt: 30, urls: [MARKT_URL],
      html: '<div class="satz mehrz brt-satz"></div><div class="pl brt-chart"></div>',
      async laden(el) {
        const m = await holen(MARKT_URL), n = m.minuten.length;
        const sp = m.sp500 ? m.sp500.verlauf.map((v) => v == null ? null : (v / m.sp500.vortag - 1) * 100) : m.minuten.map(() => null);
        const netto = m.oben.map((o, i) => o - m.unten[i]);
        // Bestätigt die Breite den Index? Vergleich der letzten 30 Minuten und Lage zum Tageshoch/-tief
        const j = Math.max(0, n - 31), dS = (sp.at(-1) ?? 0) - (sp[j] ?? 0), dB = netto.at(-1) - netto[j];
        const spw = sp.filter((v) => v != null), spHoch = Math.max(...spw), spTief = Math.min(...spw), nHoch = Math.max(...netto), nTief = Math.min(...netto);
        const amHoch = sp.at(-1) >= spHoch - (spHoch - spTief) * .1, amTief = sp.at(-1) <= spTief + (spHoch - spTief) * .1;
        let satz;
        if (amHoch && netto.at(-1) < nHoch - m.n * .12) satz = `<b class="warn">S&amp;P 500 nahe am Tageshoch, die Breite nicht</b> (${vz(netto.at(-1), 0)} gegen ${vz(nHoch, 0)} am besten Punkt): wenige große Werte tragen den Anstieg.`;
        else if (amTief && netto.at(-1) > nTief + m.n * .12) satz = `<b class="warn">S&amp;P 500 nahe am Tagestief, die Breite nicht</b> (${vz(netto.at(-1), 0)} gegen ${vz(nTief, 0)}): der Verkauf ist schmal, die meisten Werte halten.`;
        else if (Math.abs(dS) > .1 && Math.sign(dS) !== Math.sign(dB) && Math.abs(dB) > m.n * .05) satz = `<b class="warn">Divergenz 30 Min.:</b> Index ${vz(dS, 2)} %, aber Breite ${vz(dB, 0)} Werte.`;
        else satz = `Breite ${Math.abs(dB) < m.n * .03 ? 'ruhig' : dB > 0 ? 'wird besser' : 'wird schlechter'} (30 Min. ${vz(dB, 0)} Werte, Index ${vz(dS, 2)} %)${Math.sign(dS) === Math.sign(dB) || Math.abs(dS) <= .1 ? ', bestätigt den Index' : ''}.`;
        // Tag als Ganzes: Index und Mehrheit der Werte in verschiedene Richtungen = die Schwergewichte entscheiden
        const iT = sp.at(-1), nT = netto.at(-1);
        if (iT != null && Math.abs(iT) > .3 && Math.sign(iT) !== Math.sign(nT) && Math.abs(nT) > m.n * .05)
          satz = `<b class="warn">Index ${vz(iT, 2)} %, aber ${iT < 0 ? m.oben.at(-1) + ' von ' + m.n + ' Werten steigen' : m.unten.at(-1) + ' von ' + m.n + ' Werten fallen'}:</b> wenige Schwergewichte ${iT < 0 ? 'ziehen den Index nach unten' : 'tragen den Index'}, der breite Markt sieht anders aus. ` + satz;
        $('.brt-satz', el).innerHTML = satz;
        kurve($('.brt-chart', el), {
          n, zeit: (i) => nyZeit(m.minuten[i]),
          felder: [
            { titel: 'S&amp;P 500 seit Vortag, %', h: 1.3, null: true, fmt: (v) => vz(v, 1), reihen: [{ w: sp, farbe: '#7fb8ff', ende: true }] },
            { titel: `steigend minus fallend (von ${m.n})`, h: 1.3, fmt: (v) => vz(v, 0), reihen: [{ w: netto, art: 'flaeche', ende: true }] },
            { titel: 'über Eröffnung, % der Werte', h: .8, min: 0, max: 100, fmt: (v) => f(v, 0), ref: [{ y: 50, text: '', farbe: '#7d8a90' }], reihen: [{ w: m.ueber_eroeffnung, farbe: css('--feld'), ende: true }] },
          ],
          tipp: (i) => `<b>${nyZeit(m.minuten[i])}</b> · S&amp;P ${vz(sp[i], 2)} %<br>steigend ${m.oben[i]} · fallend ${m.unten[i]} (netto ${vz(netto[i], 0)})<br>über Eröffnung ${f(m.ueber_eroeffnung[i], 0)} %`,
        });
        return 'Stand ' + flowZeit(m);
      } },
    { k: 'TCK', titel: 'Minuten-TICK', s: 3, gruppen: ['breite'], takt: 30, urls: [MARKT_URL],
      async laden(el) {
        const m = await holen(MARKT_URL), t = m.tick.slice(-120), mm = m.minuten.slice(-120);
        const ext = t.filter((x) => x >= 250).length, exu = t.filter((x) => x <= -250).length;
        const gl = t.map((_, i) => { const a = t.slice(Math.max(0, i - 9), i + 1); return a.reduce((p, q) => p + q, 0) / a.length; });
        el.innerHTML = zahlen([['jetzt', `<span class="${kl(t.at(-1))}">${vz(t.at(-1), 0)}</span>`], ['Ø 10 Min.', `<span class="${kl(gl.at(-1))}">${vz(gl.at(-1), 0)}</span>`], ['Schübe ↑/↓', `<span class="plus">${ext}</span>/<span class="minus">${exu}</span>`]]) + '<div class="pl tck-chart"></div>';
        const mx = Math.max(320, ...t.map(Math.abs)) * 1.05;
        kurve($('.tck-chart', el), {
          n: t.length, zeit: (i) => nyZeit(mm[i]),
          felder: [{ min: -mx, max: mx, fmt: (v) => vz(v, 0), ref: [{ y: 250, text: '+250', farbe: '#d8c06a' }, { y: -250, text: '−250', farbe: '#d8c06a' }],
            reihen: [{ w: t, art: 'balken', deck: (v) => Math.abs(v) >= 250 ? 1 : .45 }, { w: gl, farbe: '#d8c06a', breite: 1.4, ende: true }] }],
          tipp: (i) => `<b>${nyZeit(mm[i])}</b> · TICK ${vz(t[i], 0)} · Ø 10 Min. ${vz(gl[i], 0)}`,
        });
        return 'letzte 2 Std., Gold = Ø 10 Min.';
      } },
    { k: 'HL', titel: 'Neue Tageshochs gegen -tiefs', s: 3, gruppen: ['breite'], takt: 30, urls: [MARKT_URL],
      async laden(el) {
        const m = await holen(MARKT_URL), n = m.minuten.length;
        let a = 0, b = 0; const kh = m.neu_hoch.map((x) => (a += x)), kt = m.neu_tief.map((x) => (b += x));
        const net15 = m.neu_hoch.map((_, i) => { let s0 = 0; for (let j = Math.max(0, i - 14); j <= i; j++) s0 += m.neu_hoch[j] - m.neu_tief[j]; return s0; });
        el.innerHTML = zahlen([['Hochs heute', `<span class="plus">${kh.at(-1)}</span>`], ['Tiefs heute', `<span class="minus">${kt.at(-1)}</span>`], ['15 Min.', `<span class="${kl(net15.at(-1))}">${vz(net15.at(-1), 0)}</span>`]]) + '<div class="pl hl-chart"></div>';
        kurve($('.hl-chart', el), {
          n, zeit: (i) => nyZeit(m.minuten[i]),
          felder: [
            { titel: 'aufsummiert', h: 1.2, min: 0, fmt: (v) => f(v, 0), reihen: [{ w: kt, farbe: css('--verlust'), ende: true }, { w: kh, farbe: css('--gewinn'), ende: true }] },
            { titel: 'Hochs minus Tiefs, je 15 Min.', h: 1, fmt: (v) => vz(v, 0), reihen: [{ w: net15, art: 'flaeche', ende: true }] },
          ],
          tipp: (i) => `<b>${nyZeit(m.minuten[i])}</b> · neue Hochs bis hier ${kh[i]} · Tiefs ${kt[i]}<br>letzte 15 Min.: ${vz(net15[i], 0)}`,
        });
        return 'ab 10:00 NY';
      } },
    { k: 'BEI', get titel() { return flowBei === '15' ? 'Wer bewegt den S&amp;P gerade? (15 Min.)' : 'Wer bewegt den S&amp;P heute?'; }, s: 4, gruppen: ['einzel'], takt: 30, urls: [MARKT_URL],
      async laden(el) {
        const m = await holen(MARKT_URL), b = flowBei === '15' ? m.beitraege_15 : m.beitraege_tag;
        el.innerHTML = `<div class="live-kopf"><span class="mkt-tasten"><button data-fb="15" class="${flowBei === '15' ? 'an' : ''}">15 Min.</button><button data-fb="tag" class="${flowBei === 'tag' ? 'an' : ''}">Heute</button></span><span class="grau">Index ${vz(flowBei === '15' ? m.index_15 : m.index_tag, 2)} %</span></div>` +
          balkenListe([...b.oben, ...b.unten.slice().reverse()].map((x) => ({ name: x.ticker, wert: x.bp, text: vz(x.prozent, 2) + '%', markt: x.ticker, t: `${x.ticker}: ${vz(x.bp, 2)} Basispunkte des Index, Aktie ${vz(x.prozent, 2)} %` })), '', 1);
        el.querySelectorAll('[data-fb]').forEach((bt) => { bt.onclick = () => { flowBei = bt.dataset.fb; try { localStorage.setItem('terminalFlowBei', flowBei); } catch {} fensterNeu(['BEI']); }; });
        el.querySelectorAll('.mb-zeile').forEach((z) => { z.ondblclick = () => { liveWechseln(z.dataset.markt); location.hash = '#LIVE'; }; });
        return 'Balken in Basispunkten des Index';
      } },
    { k: 'SEK', titel: 'Sektoren live', s: 4, gruppen: ['sektoren'], takt: 30, urls: [MARKT_URL], html: '<table></table>',
      async laden(el) {
        const m = await holen(MARKT_URL);
        $('table', el).innerHTML = `<thead><tr><th>Sektor</th><th>heute</th><th>15 Min.</th><th>steigend</th><th style="width:30%"></th></tr></thead><tbody>` + m.sektoren.map((s) =>
          `<tr data-t="${s.n} Werte · ${f(s.gewicht, 1)} % des Index"><td>${esc(s.name)}</td><td class="z" style="background:${zellFarbe(s.tag, 2)}">${vz(s.tag, 2)}</td><td class="z" style="background:${zellFarbe(s.m15, .4)}">${vz(s.m15, 2)}</td><td class="z">${s.anteil_auf}%</td><td><div class="live-anteil"><i style="width:${s.anteil_auf}%"></i></div></td></tr>`).join('') + '</tbody>';
        return 'Breite je Sektor';
      } },
    { k: 'BEW', titel: 'Bewegt sich jetzt (15 Min.)', s: 4, gruppen: ['einzel'], takt: 30, urls: [MARKT_URL], html: '<table></table>',
      async laden(el) {
        const m = await holen(MARKT_URL);
        $('table', el).innerHTML = `<thead><tr><th>Wert</th><th>15 Min.</th><th>5 Min.</th><th>heute</th><th style="text-align:left">Sektor</th></tr></thead><tbody>` + m.beweger.map((x) =>
          `<tr data-markt="${esc(x.ticker)}" data-t="Doppelklick: in LIVE ansehen"><td class="mono">${esc(x.ticker)}</td><td class="z" style="background:${zellFarbe(x.m15, 2)}">${vz(x.m15, 2)}</td><td class="z ${kl(x.m5)}">${vz(x.m5, 2)}</td><td class="z ${kl(x.tag)}">${vz(x.tag, 1)}</td><td class="txt grau" style="text-align:left">${esc(x.sektor || '')}</td></tr>`).join('') + '</tbody>';
        el.querySelectorAll('tr[data-markt]').forEach((z) => { z.ondblclick = () => { liveWechseln(z.dataset.markt); location.hash = '#LIVE'; }; });
        return 'Doppelklick: LIVE';
      } },
    { k: 'BTC', titel: 'Bitcoin: echter Orderflow', s: 6, gruppen: ['krypto'], takt: 5, urls: [KRYPTO_URL],
      async laden(el) {
        const k = await holen(KRYPTO_URL);
        if (!k.minuten?.length) throw new Error(k.fehler || 'keine Daten');
        const mi = k.minuten, n = mi.length;
        let c = 0; const cvd = mi.map((x) => (c += x.kauf - x.verkauf));
        const l15 = mi.slice(-15), d15 = l15.reduce((a, x) => a + x.kauf - x.verkauf, 0), v15 = l15.reduce((a, x) => a + x.kauf + x.verkauf, 0);
        const p0 = mi[0].c, p = k.letzter?.preis || mi.at(-1).c;
        const a30 = mi.at(-31)?.c, dc30 = cvd.at(-1) - (cvd.at(-31) ?? 0);
        const div = a30 && Math.sign(p - a30) !== Math.sign(dc30) && Math.abs(p / a30 - 1) > .002;
        el.innerHTML = zahlen([['Kurs', `${f(p, 0)} $ ${k.verbunden ? '<i class="led"></i>' : ''}`], ['4 Std.', `<span class="${kl(p - p0)}">${vz((p / p0 - 1) * 100, 2)} %</span>`], ['Delta 15 Min.', `<span class="${kl(d15)}">${vz(d15 / v15 * 100, 0)} %</span>`], ['CVD 4 Std.', `<span class="${kl(cvd.at(-1))}">${mioV(cvd.at(-1))} $</span>`]]) +
          `<div class="satz mehrz">${div ? `<b class="warn">Divergenz 30 Min.:</b> Kurs ${vz((p / a30 - 1) * 100, 2)} %, aber Delta ${mioV(dc30)} $. Der Kurs läuft gegen den aggressiven Fluss.` : `30 Min.: Kurs ${vz(a30 ? (p / a30 - 1) * 100 : null, 2)} %, Delta ${mioV(dc30)} $${a30 && Math.sign(p - a30) === Math.sign(dc30) ? ', der Fluss bestätigt die Richtung' : ''}.`}</div>` +
          '<div class="pl btc-chart"></div>' +
          `<div class="bp-titel">Große Trades ab 250.000 $ (live, seit Verbindung)</div><div class="live-gross-liste">${(k.gross || []).slice(0, 12).map((g) => `<span class="chip ${g.seite === 'kauf' ? 'plus' : 'minus'}" data-t="${uhrzeit(g.t)} · ${f(g.preis, 0)} $">${g.seite === 'kauf' ? 'K' : 'V'} ${mio(g.wert)}</span>`).join('') || '<span class="grau">noch keine</span>'}</div>`;
        // große Trades als Marken im Kurs-Feld
        const idx = new Map(mi.map((x, i) => [Math.floor(x.t / 60), i]));
        kurve($('.btc-chart', el), {
          n, zeit: (i) => uhrzeit(mi[i].t * 1000),
          felder: [
            { titel: 'Kurs, $', h: 1.4, fmt: (v) => f(v, 0), reihen: [{ w: mi.map((x) => x.c), farbe: css('--text'), ende: true }] },
            { titel: 'kumuliertes Delta (echt), $', h: 1, fmt: kurz, reihen: [{ w: cvd, art: 'flaeche', ende: kurz(cvd.at(-1)) }] },
            { titel: 'Delta je Minute', h: .7, sym: true, fmt: kurz, reihen: [{ w: mi.map((x) => x.kauf - x.verkauf), art: 'balken' }] },
          ],
          marken: (k.gross || []).slice(0, 8).map((g) => ({ i: idx.get(Math.floor(g.t / 60000)) ?? -1, farbe: g.seite === 'kauf' ? css('--gewinn') : css('--verlust') })),
          tipp: (i) => `<b>${uhrzeit(mi[i].t * 1000)}</b> · ${f(mi[i].c, 0)} $<br>Kauf ${mio(mi[i].kauf)} · Verkauf ${mio(mi[i].verkauf)} · Delta ${mioV(mi[i].kauf - mi[i].verkauf)} $<br>kumuliert ${mioV(cvd[i])} $`,
        });
        return 'Binance Spot BTC/USDT, je Minute';
      } },
    { k: 'OB', titel: 'Bitcoin-Orderbuch', s: 3, gruppen: ['krypto'], takt: 5, urls: [KRYPTO_URL],
      async laden(el) {
        const b = (await holen(KRYPTO_URL)).buch;
        if (!b || b.fehler) throw new Error(b?.fehler || 'kein Orderbuch');
        el.innerHTML = `<table><thead><tr><th>Band</th><th>Kauf</th><th>Verkauf</th><th>Ungleich</th></tr></thead><tbody>${Object.entries(b.baender).map(([pr, x]) => `<tr><td>±${f(+pr, pr < .2 ? 1 : 2)} %</td><td class="z">${mio(x.kauf)}</td><td class="z">${mio(x.verkauf)}</td><td class="z" style="background:${zellFarbe(x.ungleich, 50)}">${vz(x.ungleich, 0)}%</td></tr>`).join('')}</tbody></table>` +
          '<svg class="voll"></svg>' + `<div class="bp-titel">Größte Aufträge ±2 % (Wände)</div><table><tbody>${b.waende.slice(0, 5).map((w) => `<tr><td class="z ${w.seite === 'kauf' ? 'plus' : 'minus'}">${f(w.preis, 0)}</td><td class="z">${mio(w.wert)} $</td><td class="z grau">${vz(w.abstand, 2)}%</td></tr>`).join('')}</tbody></table>`;
        const svg = $('svg', el), B = 300, H = 100; svg.setAttribute('viewBox', `0 0 ${B} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
        const ka = b.tiefe.kauf, ve = b.tiefe.verkauf, lo = b.mitte * .99, hi = b.mitte * 1.01, mx = Math.max(ka.at(-1)?.[1] || 1, ve.at(-1)?.[1] || 1);
        const X = (p) => (p - lo) / (hi - lo) * B, Y = (v) => H - v / mx * (H - 4);
        const treppe = (pts) => pts.map(([p, v], i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(v).toFixed(1)).join('');
        svg.innerHTML = `<path d="${treppe(ka)}L${X(ka.at(-1)?.[0] || lo)} ${H}L${X(b.mitte)} ${H}Z" fill="${css('--gewinn')}" opacity=".25"/><path d="${treppe(ka)}" fill="none" stroke="${css('--gewinn')}" vector-effect="non-scaling-stroke"/><path d="${treppe(ve)}L${X(ve.at(-1)?.[0] || hi)} ${H}L${X(b.mitte)} ${H}Z" fill="${css('--verlust')}" opacity=".25"/><path d="${treppe(ve)}" fill="none" stroke="${css('--verlust')}" vector-effect="non-scaling-stroke"/><line x1="${B / 2}" x2="${B / 2}" y1="0" y2="${H}" stroke="${css('--grau')}" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>`;
        return `Spread ${f(b.spread, 2)} $ · Tiefe ±1 %`;
      } },
    { k: 'FUT', titel: 'Bitcoin-Futures: Positionierung', s: 3, gruppen: ['krypto'], takt: 60, urls: [KRYPTO_URL],
      async laden(el) {
        const fu = (await holen(KRYPTO_URL)).futures;
        if (!fu) throw new Error('keine Futures-Daten');
        const oi = fu.oi.wert, ls = fu.longshort.anteil_long, tk = fu.taker.verhaeltnis;
        const oiCh = oi.length > 12 ? (oi.at(-1) / oi.at(-13) - 1) * 100 : null, oi24 = oi.length ? (oi.at(-1) / oi[0] - 1) * 100 : null;
        el.innerHTML = zahlen([['Funding', `<span class="${kl(-(fu.funding || 0))}">${f(fu.funding, 4)} %</span>`], ['Open Int. 1 Std.', `<span class="${kl(oiCh)}">${vz(oiCh, 1)} %</span>`], ['Long-Konten', f(ls.at(-1), 0) + ' %'], ['Taker K/V', f(tk.at(-1), 2)]]) +
          '<div class="bp-titel">Open Interest 24 Std. (' + vz(oi24, 1) + ' %)</div><div class="pl fut-oi"></div><div class="bp-titel">Taker Kauf/Verkauf je 5 Min. (über 1 = Käufer aggressiver)</div><div class="pl fut-tk"></div>' +
          `<div class="satz">${oiCh > 1 ? 'Neue Positionen kommen dazu' : oiCh < -1 ? 'Positionen werden aufgelöst' : 'Open Interest ruhig'}${fu.funding > 0.03 ? ', Longs zahlen hohe Gebühren (überhitzt)' : fu.funding < 0 ? ', Shorts zahlen (Pessimismus)' : ''}.</div>`;
        kurve($('.fut-oi', el), { n: oi.length, minProIndex: (fu.oi.t.length > 1 ? (fu.oi.t.at(-1) - fu.oi.t[0]) / 60000 / (fu.oi.t.length - 1) : 60), zeit: (i) => uhrzeit(fu.oi.t[i]), rechts: 46,
          felder: [{ fmt: kurz, reihen: [{ w: oi, farbe: css('--feld'), ende: true }] }], tipp: (i) => `${uhrzeit(fu.oi.t[i])}: ${mio(oi[i])} $` });
        kurve($('.fut-tk', el), { n: tk.length, minProIndex: 5, zeit: (i) => uhrzeit(fu.taker.t[i]), rechts: 46,
          felder: [{ sym: true, fmt: (v) => f(v + 1, 2), reihen: [{ w: tk.map((x) => x - 1), art: 'balken' }] }],
          tipp: (i) => `${uhrzeit(fu.taker.t[i])}: Kauf/Verkauf ${f(tk[i], 2)}` });
        return 'Binance USDT-Futures';
      } },
  ],
};
// LIVE und FLOW gleich hinter MKT im Register
{
  const alt = { ...BILDSCHIRME }; for (const k of Object.keys(BILDSCHIRME)) delete BILDSCHIRME[k];
  const reihe = ['MKT', 'LIVE', 'FLOW']; Object.assign(BILDSCHIRME, Object.fromEntries(reihe.map((k) => [k, alt[k]])), Object.fromEntries(Object.entries(alt).filter(([k]) => !reihe.includes(k))));
}

// ---------- Start ----------
uhren(); setInterval(uhren, 30000); usSitzungHolen(); setInterval(usSitzungHolen, 60000);
if (!location.hash) { try { const l = localStorage.getItem('terminalBild'); if (l && BILDSCHIRME[l]) history.replaceState(null, '', '#' + l); } catch {} }
addEventListener('hashchange', bildWaehlen);
bildWaehlen();
