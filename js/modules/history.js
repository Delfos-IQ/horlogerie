/* ─────────────────── HISTORY ─────────────────── */

import { onReady } from '../ready.js';
import { addWearDays, calendarDaysBetween, dayKey, getWatch, getWatches, photoSrc, removeWearDay, startOfDay, wearIntervals, wearStats, wornDayKeys, familyById } from '../storage.js';
import { dialArt, elapsedSince, escHtml, formatDate, navPush, navReplace, showToast, ui } from './core.js';
import { locale, t } from '../i18n.js';
import { openDetail, openWearSheet } from './home-detail.js';
import { openSheet, showConfirm } from './sheet.js';
import { renderValue } from './care.js';

export let _historyMode   = 'calendar'; // 'calendar' | 'ranking' | 'detail' | 'value'
export let _calMonth      = null;       // Date set to the 1st of the month shown
export let _histYear      = 'all';      // year filter shared by ranking and "por reloj": 'all' | 2026…

/* ── Category inference from brand/model name ── */
export const CATEGORY_RULES = [
  { cat: 'Diver',     icon: 'ti-ripple', color: '#4FC3F7',
    kw: ['sub','dive','diver','submariner','tuna','sea','aqua','ocean','batiscafo','fathom','tudor','steeldive','prospex','marinemaster','seamaster'] },
  { cat: 'Pilot',     icon: 'ti-plane',  color: '#FFB74D',
    kw: ['pilot','aviation','flieger','nav','navigator','air','flyback','field','campo','military','militaire','explorer'] },
  { cat: 'Skeleton',  icon: 'ti-eye',    color: '#CE93D8',
    kw: ['skeleton','skel','tourbillon','open heart','openwork','squelette','transparent','fly-wheel'] },
  { cat: 'Chrono',    icon: 'ti-stopwatch', color: '#EF9A9A',
    kw: ['chrono','cronografo','chronograph','racing','daytona','speedmaster','valjoux','vk63','meca-quartz'] },
  { cat: 'GMT',       icon: 'ti-world', color: '#80CBC4',
    kw: ['gmt','dual time','worldtimer','world time','pepsi','batman'] },
  { cat: 'Dress',     icon: 'ti-tie', color: '#F48FB1',
    kw: ['dress','classic','clásico','elegant','elegante','slim','ultra thin','calatrava','patrimony','portugieser'] },
  { cat: 'Sport',     icon: 'ti-run', color: '#A5D6A7',
    kw: ['sport','speedmaster','navitimer','carrera','daytona','racing','quartz','solar','eco'] },
];

export function inferCategory(w) {
  const fam = familyById(w.family);   // the family the user chose wins
  if (fam) return { cat: fam.id, icon: fam.icon, color: fam.color };
  const text = `${w.brand} ${w.model} ${w.specs?.calibre || ''}`.toLowerCase();
  for (const rule of CATEGORY_RULES) {
    if (rule.kw.some(k => text.includes(k))) return rule;
  }
  return { cat: 'other', icon: 'ti-device-watch', color: '#C9BFAE' };
}

/* ── Mode toggle ── */
export function setHistoryMode(mode, fromUser = false) {
  // Tapping a mode while a watch panel is open leaves the panel
  if (fromUser && history.state?.hw) navReplace({ view: 'history' });
  _historyMode = mode;
  document.getElementById('history-calendar-view').style.display = mode === 'calendar' ? 'block' : 'none';
  document.getElementById('history-ranking-view').style.display  = mode === 'ranking'  ? 'block' : 'none';
  document.getElementById('history-detail-view').style.display   = mode === 'detail'   ? 'block' : 'none';
  document.getElementById('history-value-view').style.display    = mode === 'value'    ? 'block' : 'none';
  ['calendar', 'ranking', 'detail', 'value'].forEach(m =>
    document.getElementById('btn-mode-' + m)?.classList.toggle('active', m === mode));
  if (mode === 'calendar') renderCalendar();
  if (mode === 'ranking')  renderRanking();
  if (mode === 'detail')   renderHistoryDetail();
  if (mode === 'value')    renderValue(document.getElementById('value-body'), id => openDetail(id));
}
/* ── Main renderHistory entry point ── */
export function renderHistory() {
  // Coming back (gesture) from a watch panel: restore the mode we left
  const hm = history.state?.hmode;
  if (hm && !history.state?.hw) _historyMode = hm;
  setHistoryMode(_historyMode);
}

/* ── Shared year filter (ranking and "por reloj") ── */
export function histYears() {
  const ys = new Set([new Date().getFullYear()]);
  getWatches().forEach(w => wornDayKeys(w).forEach(k => ys.add(Number(k.slice(0, 4)))));
  return [...ys].sort((a, b) => b - a);
}
/** Distinct worn days of a watch in the selected period ('all' or a year) */
export function daysIn(w, year = _histYear) {
  const keys = [...wornDayKeys(w)];
  return year === 'all' ? keys.length : keys.filter(k => k.startsWith(year + '-')).length;
}
export function periodLabel(year = _histYear) { return year === 'all' ? t('desde el principio') : t('en {y}', { y: year }); }
const dd = n => n === 1 ? t('1 día') : t('{n} días', { n });
/** «3 h 20 min» · «45 min» */
export function fmtDur(ms) {
  const m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? t('{h} h {m} min', { h, m: r }) : t('{h} h', { h })) : t('{m} min', { m });
}
const hhmm = ts => new Date(ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
export function yearChipsHTML() {
  const ys = histYears();
  if (_histYear !== 'all' && !ys.includes(_histYear)) _histYear = 'all';
  const chip = (v, txt) => `<button class="year-chip${_histYear === v ? ' active' : ''}" data-year="${v}" aria-pressed="${_histYear === v}">${txt}</button>`;
  return `<div class="year-chips" role="group" aria-label="${t('Filtrar por año')}">${chip('all', t('Todo'))}${ys.map(y => chip(y, y)).join('')}</div>`;
}
export function bindYearChips(root, rerender) {
  root.querySelectorAll('.year-chip').forEach(b => b.addEventListener('click', () => {
    _histYear = b.dataset.year === 'all' ? 'all' : Number(b.dataset.year);
    rerender();
  }));
}
export const emptyHistory = () => `<div class="history-empty"><i class="ti ti-clock" aria-hidden="true"></i><br><br>${t('No hay relojes')}</div>`;

/* ── Two habits worth knowing, on top of the ranking (not year-filtered) ── */
export function usageInsightsHTML(ws) {
  const now = Date.now(), cut30 = dayKey(now - 29 * 86400000);
  let used30 = 0; const gaps = [];
  ws.forEach(w => {
    const keys = [...wornDayKeys(w, now)].sort();
    if (keys.length && keys[keys.length - 1] >= cut30) used30++;
    for (let i = 1; i < keys.length; i++) {
      const g = calendarDaysBetween(new Date(keys[i - 1] + 'T12:00').getTime(), new Date(keys[i] + 'T12:00').getTime());
      if (g > 1) gaps.push(g - 1);   // days in the box between two wears
    }
  });
  const inRotation = ws.length;
  const avgGap = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null;
  return `<div class="insights">
    <div class="insight"><b>${used30}<small> ${t('de {n}', { n: inRotation })}</small></b><span>${t('relojes usados en los últimos 30 días')}</span></div>
    <div class="insight"><b>${avgGap === null ? '—' : avgGap}<small>${avgGap === null ? '' : ' ' + (avgGap === 1 ? t('día') : t('días'))}</small></b><span>${t('de media en la caja entre dos usos')}</span></div>
  </div>`;
}

/* ══════════════════════════════════════════════
   RANKING VIEW — top 10 by days worn + the 3 least used
══════════════════════════════════════════════ */
export function renderRanking() {
  const body = document.getElementById('ranking-body');
  if (!body) return;
  const ws = getWatches();
  if (!ws.length) { body.innerHTML = emptyHistory(); return; }

  const data = ws.map(w => ({ w, days: daysIn(w) }))
    .sort((a, b) => b.days - a.days || `${a.w.brand} ${a.w.model}`.localeCompare(`${b.w.brand} ${b.w.model}`));
  const used = data.filter(d => d.days > 0);
  const top  = used.slice(0, 10);
  const max  = top[0]?.days || 1;
  const dayset = new Set();   // distinct days with any watch (two watches the same day count once)
  ws.forEach(w => wornDayKeys(w).forEach(k => { if (_histYear === 'all' || k.startsWith(_histYear + '-')) dayset.add(k); }));
  const total = dayset.size;

  const rows = top.map((d, i) => {
    const pct = Math.max(4, Math.round(d.days / max * 100));
    return `<button class="rk-row" data-wid="${escHtml(d.w.id)}" aria-label="${i + 1}. ${escHtml(d.w.brand)} ${escHtml(d.w.model)}: ${dd(d.days)}">
      <span class="rk-pos${i < 3 ? ' podium' : ''}">${i + 1}</span>
      ${watchChip(d.w, 40)}
      <span class="rk-main">
        <span class="rk-name"><b>${escHtml(d.w.brand)}</b> ${escHtml(d.w.model)}${d.w.wearStart ? ' <span class="cal-live">●</span>' : ''}</span>
        <span class="rk-bar"><span style="width:${pct}%"></span></span>
      </span>
      <span class="rk-val"><b>${d.days}</b>${d.days === 1 ? t('día') : t('días')}</span>
    </button>`;
  }).join('');

  // Least used: watches in rotation outside the top 10, fewest days first
  const topIds = new Set(top.map(d => d.w.id));
  const least = data.filter(d => d.w.rotation !== false && !topIds.has(d.w.id))
    .sort((a, b) => a.days - b.days).slice(0, 3);
  const leastHTML = least.length ? `
    <div class="rk-least">
      <div class="rk-least-title">${t('Menos usados')} ${periodLabel()}</div>
      ${least.map(d => `<button class="rk-least-item" data-wid="${escHtml(d.w.id)}">${watchChip(d.w, 26)}
        <span>${escHtml(d.w.brand)} ${escHtml(d.w.model)}</span><em>${d.days ? `${d.days} d` : t('sin uso')}</em></button>`).join('')}
    </div>` : '';

  // Longest in the box: watches in rotation by days since last worn (never worn first)
  const idle = ws.filter(w => w.rotation !== false && !w.wearStart).map(w => ({ w, st: wearStats(w) }))
    .sort((a, b) => (b.st.daysSinceLast ?? 1e9) - (a.st.daysSinceLast ?? 1e9)).slice(0, 5);
  const idleHTML = idle.length > 1 ? `
    <div class="rk-least">
      <div class="rk-least-title">${t('Más tiempo en la caja')}</div>
      ${idle.map(d => `<button class="rk-least-item" data-wid="${escHtml(d.w.id)}">${watchChip(d.w, 26)}
        <span>${escHtml(d.w.brand)} ${escHtml(d.w.model)}</span><em>${d.st.daysSinceLast === null ? t('sin estrenar')
          : d.st.daysSinceLast === 0 ? t('hoy') : d.st.daysSinceLast === 1 ? t('ayer') : t('{n} días', { n: d.st.daysSinceLast })}</em></button>`).join('')}
    </div>` : '';
  // Hours on the wrist (only real time: put on → taken off), in the chosen period
  const inYear = i => _histYear === 'all' || new Date(i.start).getFullYear() === Number(_histYear);
  const hours = ws.map(w => ({ w, ms: wearIntervals(w).filter(i => i.timed && inYear(i)).reduce((s, i) => s + i.end - i.start, 0) }))
    .filter(d => d.ms > 0).sort((a, b) => b.ms - a.ms).slice(0, 5);
  const hoursHTML = hours.length ? `
    <div class="rk-least">
      <div class="rk-least-title">${t('Tiempo en la muñeca')} ${periodLabel()}</div>
      ${hours.map(d => `<button class="rk-least-item" data-wid="${escHtml(d.w.id)}">${watchChip(d.w, 26)}
        <span>${escHtml(d.w.brand)} ${escHtml(d.w.model)}</span><em class="is-neutral">${fmtDur(d.ms)}</em></button>`).join('')}
      <div class="rk-note">${t('Cuenta desde que te lo pones hasta que te lo quitas o te pones otro.')}</div>
    </div>` : '';

  body.innerHTML = usageInsightsHTML(ws) + yearChipsHTML() + (top.length
    ? `<div class="rk-head">${top.length === 1
        ? t('{d} con reloj {p} · el más usado', { d: dd(total), p: periodLabel() })
        : t('{d} con reloj {p} · los {n} más usados', { d: dd(total), p: periodLabel(), n: top.length })}</div>${rows}`
    : `<div class="history-empty pad-32">${t('Sin usos apuntados {p}.', { p: periodLabel() })}</div>`) + leastHTML + idleHTML + hoursHTML;
  bindYearChips(body, renderRanking);
  body.querySelectorAll('[data-wid]').forEach(b => b.addEventListener('click', () => openHistWatch(b.dataset.wid)));
}

/* ══════════════════════════════════════════════
   POR RELOJ — grid of 4 per row → watch panel
══════════════════════════════════════════════ */
export function openHistWatch(id) {
  // Remember the mode we come from, so "back" returns there
  navReplace({ ...(history.state || {}), view: 'history', hmode: _historyMode });
  navPush({ view: 'history', hw: id });
  setHistoryMode('detail');
}
export function renderHistoryDetail() {
  const body = document.getElementById('history-body');
  if (!body) return;
  const hw = history.state?.hw;
  if (hw && getWatch(hw)) { ui.historySelectedWatch = hw; renderHistoryBody(); return; }
  const ws = getWatches();
  if (!ws.length) { body.innerHTML = emptyHistory(); return; }
  const data = ws.map(w => ({ w, days: daysIn(w) }))
    .sort((a, b) => b.days - a.days || `${a.w.brand} ${a.w.model}`.localeCompare(`${b.w.brand} ${b.w.model}`));
  body.innerHTML = yearChipsHTML() + `<div class="hw-grid">${data.map(({ w, days }) => {
    const img = photoSrc(w.id)
      ? `<img src="${photoSrc(w.id)}" alt="" loading="lazy">`
      : `<span class="hw-ini" style="--chip:${watchColor(w)}">${escHtml(watchInitials(w))}</span>`;
    return `<button class="hw-card${days ? '' : ' unused'}" data-wid="${escHtml(w.id)}" aria-label="${escHtml(w.brand)} ${escHtml(w.model)}: ${dd(days)}">
      <span class="hw-photo">${img}<span class="hw-badge">${days}</span></span>
      <span class="hw-brand">${escHtml(w.brand)}</span>
      <span class="hw-model">${escHtml(w.model)}</span>
    </button>`;
  }).join('')}</div>`;
  bindYearChips(body, renderHistoryDetail);
  body.querySelectorAll('.hw-card').forEach(c => c.addEventListener('click', () => openHistWatch(c.dataset.wid)));
}

export function renderHistoryBody() {
  const w    = getWatch(ui.historySelectedWatch);
  const body = document.getElementById('history-body');
  if (!body || !w) return;
  const year = _histYear;
  const inPeriod = k => year === 'all' || k.startsWith(year + '-');
  const allKeys = [...wornDayKeys(w)];
  const keys = allKeys.filter(inPeriod);
  const st = wearStats(w);

  // Share of the days with any watch logged in the period
  const anyDays = new Set();
  getWatches().forEach(x => wornDayKeys(x).forEach(k => { if (inPeriod(k)) anyDays.add(k); }));
  const share = anyDays.size ? Math.round(keys.length / anyDays.size * 100) : 0;
  const last = st.daysSinceLast === null ? t('Nunca') : st.active ? t('Ahora') : st.daysSinceLast === 0 ? t('Hoy')
             : st.daysSinceLast === 1 ? t('Ayer') : st.daysSinceLast < 60 ? t('Hace {n} d', { n: st.daysSinceLast })
             : st.daysSinceLast < 730 ? t('Hace {n} meses', { n: Math.round(st.daysSinceLast / 30.4) }) : t('Hace {n} años', { n: Math.floor(st.daysSinceLast / 365) });

  // Bars: months of the year, or one bar per year for "Todo"
  let bars;
  if (year === 'all') {
    const ys = [...new Set(allKeys.map(k => Number(k.slice(0, 4))))].sort();
    bars = ys.map(y => ({ label: String(y), n: allKeys.filter(k => k.startsWith(y + '-')).length }));
  } else {
    bars = monthNames().map((m, i) => ({ label: m.slice(0, 1).toUpperCase(),
      n: keys.filter(k => k.slice(5, 7) === String(i + 1).padStart(2, '0')).length, title: m }));
  }
  const bmax = Math.max(1, ...bars.map(b => b.n));
  const barsHTML = bars.length ? `<div class="hw-bars" role="img" aria-label="${year === 'all' ? t('Días de uso por año') : t('Días de uso por mes')}">${bars.map(b =>
    `<div class="hw-bar" title="${escHtml(b.title || b.label)}: ${b.n}"><span class="hw-bar-n">${b.n || ''}</span>
      <span class="hw-bar-fill" style="height:${b.n ? Math.max(6, Math.round(b.n / bmax * 100)) : 0}%"></span>
      <span class="hw-bar-l">${b.label}</span></div>`).join('')}</div>` : '';

  const monthsHTML = intervalsHTML(w, year);

  body.innerHTML = `
    <button class="hw-back" id="hw-back"><i class="ti ti-chevron-left" aria-hidden="true"></i> ${t('Todos los relojes')}</button>
    <div class="hw-head">
      ${watchChip(w, 56)}
      <div><div class="hw-head-brand">${escHtml(w.brand)}</div><div class="hw-head-model">${escHtml(w.model)}</div></div>
      <button class="hw-open" id="hw-open" aria-label="${t('Abrir la ficha del reloj')}"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
    </div>
    ${yearChipsHTML()}
    <div class="hw-stats">
      <div class="spec-card"><div class="spec-label">${t('Días de uso')}</div><div class="spec-value">${keys.length}</div></div>
      <div class="spec-card"><div class="spec-label">${t('De tus días')}</div><div class="spec-value">${share}%</div></div>
      <div class="spec-card"><div class="spec-label">${t('Última vez')}</div><div class="spec-value">${last}</div></div>
      ${st.hoursWorn > 0 ? `<div class="spec-card"><div class="spec-label">${t('En la muñeca')}</div><div class="spec-value">${fmtDur(st.hoursWorn * 3600000)}</div></div>` : ''}
    </div>
    ${barsHTML}
    <button class="chip-btn" id="hist-add"><i class="ti ti-calendar-plus" aria-hidden="true"></i> ${t('Apuntar un uso')}</button>
    ${monthsHTML}`;
  bindYearChips(body, renderHistoryBody);
  body.querySelector('#hw-back').addEventListener('click', () => history.back());
  body.querySelector('#hw-open').addEventListener('click', () => openDetail(w.id));
  body.querySelector('#hist-add').addEventListener('click', () => openWearSheet(w.id));
  body.querySelectorAll('.interval-edit').forEach(b =>
    b.addEventListener('click', () => openWearSheet(w.id, Number(b.dataset.idx))));
}

/* ══════════════════════════════════════════════
   CALENDAR VIEW — one month, what was worn each day
══════════════════════════════════════════════ */
/** Month names in the active language (lower case, as in the middle of a sentence in Spanish) */
export function monthNames() {
  return Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(locale(), { month: 'long' }));
}

/** Uses of a watch in a period ('all' or a year), grouped by month, newest first. Each row can be edited. */
export function intervalsHTML(w, year = 'all') {
  const MONTHS = monthNames();
  const all = wearIntervals(w).filter(i => year === 'all' || new Date(i.start).getFullYear() === year).reverse();
  const byMonth = new Map();
  all.forEach(i => {
    const d = new Date(i.start);
    const m = `${MONTHS[d.getMonth()]}${year === 'all' ? ' ' + d.getFullYear() : ''}`;
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(i);
  });
  if (!all.length) return `<div class="history-empty pad-24"><i class="ti ti-calendar-x" aria-hidden="true"></i><br><br>${t('Sin usos')} ${periodLabel(year)}</div>`;
  return [...byMonth.entries()].map(([month, intervals]) => `
    <div class="month-group">
      <div class="month-label">${month}</div>
      ${intervals.map(i => {
        const days = calendarDaysBetween(i.start, i.end) + 1;
        const dates = i.timed && days === 1 ? `${formatDate(i.start)} · ${hhmm(i.start)}–${i.active ? t('ahora') : hhmm(i.end)}`
          : days === 1 ? formatDate(i.start) : `${formatDate(i.start)} → ${i.active ? t('ahora') : formatDate(i.end)}`;
        const dur = i.active ? elapsedSince(i.start) : i.timed ? fmtDur(i.end - i.start) : dd(days);
        return `<div class="interval-row">
          <div class="interval-dates">${dates}</div>
          <div class="interval-duration">${dur}${i.active ? ' <span class="c-ok">●</span>' : ''}</div>
          ${i.active ? '' : `<button class="interval-edit" data-idx="${i.idx}" aria-label="${t('Editar o borrar este uso')}"><i class="ti ti-pencil" aria-hidden="true"></i></button>`}
        </div>`;
      }).join('')}
    </div>`).join('');
}

/** Map dayKey → [watch, …] for every worn day */
export function wornByDay(ws = getWatches()) {
  const map = new Map();
  ws.forEach(w => wornDayKeys(w).forEach(k => {
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(w);
  }));
  return map;
}
export function watchInitials(w) {
  return (w.brand || '?').trim().slice(0, 1).toUpperCase() + (w.model || '').trim().slice(0, 1).toUpperCase();
}
/* Watches with no family or category would all share one beige: give each its own colour, stable per
   watch (hash of brand + model) and, while the palette lasts, different from the others in the
   collection (a taken slot moves to the next free one, oldest watch first) */
const PH_PALETTE = ['#4A8DB5', '#C0605A', '#3F9E8F', '#D08A2E', '#6E9F3A', '#B5577F', '#7A62B3', '#8C6D4F', '#4A6FA5', '#A8892A'];
let _phCache = { key: '', map: new Map() };
function phHash(w) {
  let h = 0;
  for (const ch of `${w.brand || ''} ${w.model || ''}`.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % PH_PALETTE.length;
}
export function watchColor(w) {
  const cat = inferCategory(w);
  if (cat.cat !== 'other') return cat.color;
  const ws = getWatches().filter(x => inferCategory(x).cat === 'other')
    .sort((a, b) => (a.created || 0) - (b.created || 0) || String(a.id).localeCompare(String(b.id)));
  const key = ws.map(x => `${x.id}:${x.brand}:${x.model}`).join('|');
  if (key !== _phCache.key) {
    const map = new Map(), used = new Set();
    for (const x of ws) {
      let i = phHash(x);
      for (let k = 0; k < PH_PALETTE.length && used.has(i); k++) i = (i + 1) % PH_PALETTE.length;
      used.add(i); if (used.size >= PH_PALETTE.length) used.clear();
      map.set(x.id, PH_PALETTE[i]);
    }
    _phCache = { key, map };
  }
  return _phCache.map.get(w.id) || PH_PALETTE[phHash(w)];
}
/** Big placeholder (collection card, detail) for a watch with no photo: dial + initials in its colour */
export function watchArt(w) {
  return `<span class="ph-art" style="--chip:${watchColor(w)}">${dialArt()}<span class="ph-ini">${escHtml(watchInitials(w))}</span></span>`;
}
export function watchChip(w, size = 26) {
  return photoSrc(w.id)
    ? `<img class="cal-chip" src="${photoSrc(w.id)}" alt="" width="${size}" height="${size}" style="--s:${size}px">`
    : `<span class="cal-chip cal-chip-txt" style="--chip:${watchColor(w)};--s:${size}px">${escHtml(watchInitials(w))}</span>`;
}

export function renderCalendar() {
  const grid = document.getElementById('cal-grid');
  if (!grid) return;
  const now = new Date();
  if (!_calMonth) _calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const y = _calMonth.getFullYear(), m = _calMonth.getMonth();
  const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
  const byDay = wornByDay();
  const todayKey = dayKey(Date.now());

  const MONTHS = monthNames();
  document.getElementById('cal-title').textContent = `${MONTHS[m]} ${y}`;
  const wd = document.querySelector('.cal-weekdays');
  if (wd && wd.dataset.loc !== locale()) {   // Monday first, in the active language
    wd.dataset.loc = locale();
    wd.innerHTML = Array.from({ length: 7 }, (_, i) =>
      `<span>${new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'narrow' }).toUpperCase()}</span>`).join('');
  }
  document.getElementById('cal-next').disabled = (y > now.getFullYear()) || (y === now.getFullYear() && m >= now.getMonth());

  // Summary of the month
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const elapsed = (y === now.getFullYear() && m === now.getMonth()) ? now.getDate() : daysInMonth;
  let logged = 0; const count = new Map();
  for (let d = 1; d <= daysInMonth; d++) {
    const list = byDay.get(prefix + String(d).padStart(2, '0'));
    if (!list) continue;
    logged++;
    list.forEach(w => count.set(w.id, (count.get(w.id) || 0) + 1));
  }
  const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  const topW = top ? getWatch(top[0]) : null;
  document.getElementById('cal-summary').innerHTML = logged
    ? `<div><b>${logged}</b><span>${t('de {n} días con reloj', { n: elapsed })}</span></div>
       <div><b>${count.size}</b><span>${count.size === 1 ? t('reloj distinto') : t('relojes distintos')}</span></div>
       <div><b>${topW ? escHtml(topW.brand) : '—'}</b><span>${t('más usado')}${top ? ` · ${top[1]} d` : ''}</span></div>`
    : `<div class="cal-empty">${t('Sin usos apuntados en {m}. Toca un día para añadir el reloj que llevaste.', { m: MONTHS[m] })}</div>`;

  // Grid (weeks start on Monday)
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  let html = '';
  for (let i = 0; i < lead; i++) html += '<div class="cal-cell cal-pad" aria-hidden="true"></div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const key = prefix + String(d).padStart(2, '0');
    const list = byDay.get(key) || [];
    const future = key > todayKey;
    const label = `${new Date(y, m, d).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}: ${list.length ? list.map(w => `${w.brand} ${w.model}`).join(', ') : t('sin reloj')}`;
    html += `<button class="cal-cell${list.length ? ' worn' : ''}${key === todayKey ? ' today' : ''}" data-day="${key}"
               ${future ? 'disabled' : ''} role="gridcell" aria-label="${escHtml(label)}">
      <span class="cal-num">${d}</span>
      ${list.length ? `<span class="cal-marks">${watchChip(list[0], 24)}${list.length > 1 ? `<span class="cal-more">+${list.length - 1}</span>` : ''}</span>` : ''}
    </button>`;
  }
  grid.innerHTML = html;
  grid.querySelectorAll('.cal-cell[data-day]').forEach(c => c.addEventListener('click', () => openDaySheet(c.dataset.day)));

  // Day-by-day list for the month (newest first)
  const days = [];
  for (let d = daysInMonth; d >= 1; d--) {
    const key = prefix + String(d).padStart(2, '0');
    if (byDay.has(key)) days.push([key, byDay.get(key)]);
  }
  document.getElementById('cal-days').innerHTML = days.map(([key, list]) => {
    const dt = new Date(key + 'T12:00');
    return `<button class="cal-day-row" data-day="${key}">
      <span class="cal-day-date"><b>${dt.getDate()}</b>${dt.toLocaleDateString(locale(), { weekday: 'short' })}</span>
      <span class="cal-day-watches">${list.map(w => `<span class="cal-day-watch">${watchChip(w, 22)}${escHtml(w.brand)} ${escHtml(w.model)}${w.wearStart && key === todayKey ? ` <span class="cal-live">● ${t('ahora')}</span>` : ''}</span>`).join('')}</span>
    </button>`;
  }).join('');
  document.querySelectorAll('#cal-days .cal-day-row').forEach(r => r.addEventListener('click', () => openDaySheet(r.dataset.day)));
}
export function shiftCalendarMonth(delta) {
  const base = _calMonth || new Date();
  _calMonth = new Date(base.getFullYear(), base.getMonth() + delta, 1);
  renderCalendar();
}
onReady(() => {
  document.getElementById('cal-prev')?.addEventListener('click', () => shiftCalendarMonth(-1));
  document.getElementById('cal-next')?.addEventListener('click', () => shiftCalendarMonth(1));
  // Swipe left/right on the grid to change month
  const g = document.getElementById('cal-grid');
  let x0 = null;
  g?.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  g?.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 60) shiftCalendarMonth(dx < 0 ? 1 : -1);
  });
});

/* ── Day sheet: what was worn that day; add or remove watches ── */
export function openDaySheet(key) {
  const dt = new Date(key + 'T12:00');
  const raw = dt.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  const title = raw.charAt(0).toUpperCase() + raw.slice(1);
  const sh = openSheet({ label: title, html: '', onClose: renderCalendar });

  function paint() {
    const worn = (wornByDay().get(key) || []);
    const wornIds = new Set(worn.map(w => w.id));
    const others = getWatches().filter(w => !wornIds.has(w.id));
    sh.setContent(`
        <div class="modal-title">${escHtml(title)}</div>
        <div class="day-section">${worn.length ? t('Llevaste') : t('Ningún reloj apuntado este día')}</div>
        ${worn.map(w => `
          <div class="day-row">
            ${watchChip(w, 34)}
            <span class="day-name"><b>${escHtml(w.brand)}</b> ${escHtml(w.model)}</span>
            <button class="day-btn day-remove" data-remove="${escHtml(w.id)}" aria-label="${escHtml(t('Quitar {w} de este día', { w: `${w.brand} ${w.model}` }))}">
              <i class="ti ti-x" aria-hidden="true"></i></button>
          </div>`).join('')}
        ${others.length ? `<div class="day-section">${t('Añadir un reloj a este día')}</div>
        <div class="day-add">${others.map(w => `
          <button class="day-pick" data-add="${escHtml(w.id)}">${watchChip(w, 28)}<span>${escHtml(w.brand)} ${escHtml(w.model)}</span></button>`).join('')}</div>` : ''}
        <button class="modal-btn modal-btn-cancel sheet-done" data-close>${t('Hecho')}</button>`);
    sh.$$('[data-add]').forEach(b => b.addEventListener('click', () => {
      if (addWearDays(b.dataset.add, dt.getTime())) { showToast(t('Apuntado')); paint(); }
      else showToast(t('No se pueden apuntar días futuros'));
    }));
    sh.$$('[data-remove]').forEach(b => b.addEventListener('click', () => {
      const w = getWatch(b.dataset.remove);
      if (w?.wearStart && startOfDay(w.wearStart) <= startOfDay(dt.getTime())) {
        showToast(t('Lo llevas puesto ahora: quítatelo desde su ficha')); return;
      }
      showConfirm(t('¿Quitar de este día?'), t('El {w} dejará de contar como usado el {d}.', { w: `${w.brand} ${w.model}`, d: raw }), () => {
        const r = removeWearDay(w.id, dt.getTime());
        if (r === 'active') showToast(t('Lo llevas puesto ahora: quítatelo desde su ficha'));
        else { showToast(t('Quitado de este día')); paint(); }
      }, { okLabel: t('Quitar') });
    }));
  }
  paint();
}
