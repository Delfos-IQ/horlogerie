/* ─── ADD / EDIT MODAL ─── */
import { onReady } from '../ready.js';
import { dbCount, dbGet, dbLoad, dbSearch } from '../db.js';
import { FAMILIES, MOMENT_GROUPS, addWatch, cleanFamily, cleanMoments, compressPhoto, getWatch, guessFamily, photoSrc, updateWatch } from '../storage.js';
import { escHtml, showToast, ui } from './core.js';
import { openSheet } from './sheet.js';
import { openDetail, renderHome } from './home-detail.js';
import { importEnabled, importIntoWatchForm, showImportedPreview } from './url-import.js';
import { currencySymbol, t } from '../i18n.js';

export function openAddModal() {
  ui.editingWatchId = null;
  ui.editingPhotoData = null;
  window._pendingDbSpecs = null;
  window._pendingDbPrice = null;
  window._pendingSource  = null;
  window._pendingSourceUrl = null;
  document.getElementById('modal-title-text').textContent = t('Añadir reloj');
  document.getElementById('modal-save-btn').textContent   = t('Guardar');
  document.getElementById('f-brand').value  = '';
  document.getElementById('f-model').value  = '';
  document.getElementById('f-ref').value    = '';
  document.getElementById('f-type').value   = 'automatic';
  document.getElementById('f-type').dataset.touched = '';   // 'automatic' is only the default until the user (or a source) picks
  document.getElementById('f-notes').value  = '';
  setFamilyField(null, true);
  renderMomentsPicker([]);
  setMaintFields({});
  document.getElementById('photo-preview').style.display = 'none';

  // "Rellenar desde un enlace" (visible only when the Worker supports it)
  const urlSec = document.getElementById('url-import-section');
  if (urlSec) urlSec.hidden = !(typeof importEnabled === 'function' && importEnabled());
  const urlStatus = document.getElementById('f-url-status');
  if (urlStatus) urlStatus.textContent = '';

  // Specs preview — hidden until URL import fills it
  const specsSec = document.getElementById('f-specs-section');
  if (specsSec) specsSec.style.display = 'none';
  ['fi-calibre','fi-cristal','fi-diametro','fi-grosor','fi-resistencia','fi-movimiento','fi-asas',
   'fi-reserva','fi-caja','fi-brazalete','fi-esfera','fi-precio'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = '—';
  });

  // DB search
  const dbSec = document.getElementById('db-search-section');
  if (dbSec) dbSec.style.display = 'block';
  const dbInput = document.getElementById('db-search-input');
  if (dbInput) dbInput.value = '';
  const dbRes = document.getElementById('db-search-results');
  if (dbRes) dbRes.style.display = 'none';
  resetDbHint();

  document.getElementById('add-modal').style.display = 'flex';
  formToTop();
  dbLoad();
}

export function resetDbHint() {
  const hint = document.getElementById('db-hint');
  if (hint) hint.innerHTML = `<i class="ti ti-database c-gold" aria-hidden="true"></i> ${t('Catálogo pequeño, de microbrands: {n} modelos de Berny, Pagani Design, San Martin, Seagull, Steeldive y otras. Si el tuyo no está, añádelo abajo a mano.', { n: dbCount() || 36 })}`;
}

/** @param {string} id @param {{ maintenance?: boolean }} [opts] maintenance: open with «Compra y mantenimiento» unfolded */
export function openEditModal(id, opts = {}) {
  const w = getWatch(id);
  if (!w) return;
  ui.editingWatchId   = id;
  ui.editingPhotoData = null;   // a new photo chosen in the modal (the current one stays in IndexedDB)
  window._pendingDbSpecs = null;
  window._pendingDbPrice = null;
  document.getElementById('modal-title-text').textContent = t('Editar reloj');
  document.getElementById('modal-save-btn').textContent   = t('Actualizar');
  document.getElementById('f-brand').value  = w.brand;
  document.getElementById('f-model').value  = w.model;
  document.getElementById('f-ref').value    = w.ref || '';
  document.getElementById('f-type').value   = w.type;
  document.getElementById('f-type').dataset.touched = '1';
  document.getElementById('f-notes').value  = w.notes || '';
  setFamilyField(w.family || null, !w.family);
  if (!w.family) proposeFamily(w.specs);
  renderMomentsPicker(w.moments || []);
  setMaintFields(w);
  const prev = document.getElementById('photo-preview');
  if (photoSrc(id)) { prev.src = photoSrc(id); prev.style.display = 'block'; }
  else { prev.style.display = 'none'; }
  // Hide URL import and DB search when editing — specs already exist
  const urlSec = document.getElementById('url-import-section');
  if (urlSec) urlSec.hidden = true;   // in the detail view: "Rellenar desde un enlace"
  const specsSec = document.getElementById('f-specs-section');
  if (specsSec) specsSec.style.display = 'none';
  const dbSec = document.getElementById('db-search-section');
  if (dbSec) dbSec.style.display = 'none';
  document.getElementById('add-modal').style.display = 'flex';
  formToTop();
  if (opts.maintenance) {
    const det = document.getElementById('f-maint');
    if (det) { det.open = true; setTimeout(() => det.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50); }
  }
}

export function closeAddModal() {
  document.getElementById('add-modal').style.display = 'none';
}
export function closeModalIfOutside(e) {
  if (e.target.id === 'add-modal') closeAddModal();
}

/* ─── Photo upload ─── */
export function openPhotoSheet() {
  document.getElementById('photo-sheet').style.display = 'flex';
}
export function closePhotoSheet() {
  document.getElementById('photo-sheet').style.display = 'none';
}
export function closePhotoSheetIfOutside(e) {
  if (e.target.id === 'photo-sheet') closePhotoSheet();
}
/* The two options are <label for> the file inputs, so the phone opens the camera or the gallery
   itself. On a computer «Hacer una foto» uses the webcam (file inputs ignore capture there). */
const usesWebcam = () => !!navigator.mediaDevices?.getUserMedia &&
  matchMedia('(pointer: fine)').matches && !matchMedia('(any-pointer: coarse)').matches;
function initPhotoSources() {
  for (const id of ['photo-src-camera', 'photo-src-library']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.addEventListener('click', e => {
      if (id === 'photo-src-camera' && usesWebcam()) { e.preventDefault(); closePhotoSheet(); openWebcam(); return; }
      closePhotoSheet();   // the label's default action still opens the picker
    });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
  }
}
initPhotoSources();

function setPhoto(dataUrl) {
  return compressPhoto(dataUrl, 900).then(resized => {
    ui.editingPhotoData = resized;
    const prev = document.getElementById('photo-preview');
    prev.src = resized; prev.style.display = 'block';
  });
}

async function openWebcam() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1600 } }, audio: false });
  } catch {
    showToast(t('No se pudo abrir la cámara. Revisa el permiso de cámara del navegador o elige una foto de la librería.'), 4200);
    return;
  }
  const s = openSheet({
    label: t('Hacer una foto'),
    html: `<div class="modal-title">${t('Hacer una foto')}</div>
      <video class="cam-video" autoplay playsinline muted></video>
      <div class="modal-actions mt-14">
        <button class="modal-btn modal-btn-cancel" data-close>${t('Cancelar')}</button>
        <button class="modal-btn modal-btn-save" id="cam-shot"><i class="ti ti-camera" aria-hidden="true"></i> ${t('Hacer foto')}</button>
      </div>`,
    onClose: () => stream.getTracks().forEach(tr => tr.stop()),
  });
  const video = s.$('.cam-video');
  video.srcObject = stream;
  s.$('#cam-shot').addEventListener('click', () => {
    if (!video.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    setPhoto(c.toDataURL('image/jpeg', 0.92));
    s.close();
  });
}

export function handlePhotoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  // Reset input so same file can be re-selected
  e.target.value = '';
  const reader = new FileReader();
  reader.onload = ev => setPhoto(ev.target.result);
  reader.readAsDataURL(file);
}

/* ─── DB Search ─── */
export function handleDbSearch(query) {
  const resultsEl = document.getElementById('db-search-results');
  if (!query || query.length < 2) { resultsEl.style.display = 'none'; return; }
  const results = dbSearch(query, 6);
  if (!results.length) {
    // Never a silent dead end: say it is not in the (small) catalogue and offer the two other ways in
    const canImport = importEnabled();
    resultsEl.innerHTML = `<div class="db-empty" role="status">
        <div class="db-empty-txt">${t('«{q}» no está en el catálogo. Añádelo a mano o pega su ficha.', { q: escHtml(query.trim()) })}</div>
        <div class="db-empty-actions">
          <button type="button" class="chip-btn" data-db="manual"><i class="ti ti-pencil" aria-hidden="true"></i> ${t('Añadir a mano')}</button>
          ${canImport ? `<button type="button" class="chip-btn" data-db="import"><i class="ti ti-link" aria-hidden="true"></i> ${t('Pegar su ficha')}</button>` : ''}
        </div>
      </div>`;
    resultsEl.style.display = 'block';
    resultsEl.querySelector('[data-db="manual"]')?.addEventListener('click', () => {
      resultsEl.style.display = 'none';
      const brand = document.getElementById('f-brand');
      if (!brand.value.trim()) brand.value = query.trim().split(/\s+/)[0];
      brand.scrollIntoView({ block: 'center', behavior: 'smooth' });
      brand.focus({ preventScroll: true });
    });
    resultsEl.querySelector('[data-db="import"]')?.addEventListener('click', () => { resultsEl.style.display = 'none'; importIntoWatchForm(); });
    return;
  }

  resultsEl.innerHTML = results.map((w, i) => `
    <div class="db-result-item" data-idx="${i}">
      <div class="db-result-main">
        <span class="db-result-brand">${escHtml(w.brand)}</span>
        <span class="db-result-model">${escHtml(w.model)}</span>
      </div>
      <div class="db-result-sub">${w.ref ? escHtml(w.ref)+' · ' : ''}${escHtml(w.specs?.calibre || '')}${w.price?.value ? ' · '+escHtml(w.price.value) : ''}</div>
    </div>`).join('');
  resultsEl.style.display = 'block';

  resultsEl.querySelectorAll('.db-result-item').forEach((el, i) => {
    el.addEventListener('click', () => applyDbResult(results[i]));
  });
}

export function applyDbResult(w) {
  document.getElementById('f-brand').value = w.brand;
  document.getElementById('f-model').value = w.model;
  document.getElementById('f-ref').value   = w.ref || '';
  document.getElementById('f-type').value  = w.type;
  document.getElementById('f-type').dataset.touched = '1';
  updateMaintVisibility();
  proposeFamily(w.specs);
  document.getElementById('db-search-results').style.display = 'none';
  document.getElementById('db-search-input').value = `${w.brand} ${w.model}`;
  const hint = document.getElementById('db-hint');
  if (hint) hint.innerHTML = `<i class="ti ti-check c-ok" aria-hidden="true"></i> <strong>${escHtml(w.brand)} ${escHtml(w.model)}</strong> — ${t('ficha encontrada')}`;
  window._pendingDbSpecs = w.specs;
  window._pendingDbPrice = w.price;
  window._pendingSource  = 'local_db';
  if (typeof showImportedPreview === 'function') showImportedPreview();
  showToast(t('{w} seleccionado', { w: `${w.brand} ${w.model}` }));
}

/* ─── Save watch ─── */
export async function saveWatch() {
  const brand = document.getElementById('f-brand').value.trim();
  const model = document.getElementById('f-model').value.trim();
  const ref   = document.getElementById('f-ref').value.trim();
  const type  = document.getElementById('f-type').value;
  const notes = document.getElementById('f-notes').value.trim();
  const moments = readMomentsPicker();
  const family = cleanFamily(document.getElementById('f-family').value);
  if (!brand) { fieldError('f-brand', t('Introduce la marca')); return; }
  if (!model) { fieldError('f-model', t('Introduce el modelo')); return; }
  const maint = readMaintFields();
  if (maint === null) return;

  const btn = document.getElementById('modal-save-btn');
  btn.disabled = true; btn.textContent = t('Guardando…');

  try {
    if (ui.editingWatchId) {
      // Only send the photo if it changed: updateWatch recompresses whatever it gets
      const changes = { brand, model, ref, type, notes, moments, family, ...maint };
      if (ui.editingPhotoData) changes.photo = ui.editingPhotoData;
      await updateWatch(ui.editingWatchId, changes);
      if (window._pendingDbSpecs) await updateWatch(ui.editingWatchId, pendingSpecChanges(getWatch(ui.editingWatchId)));
      closeAddModal();
      showToast(t('Reloj actualizado'));
      openDetail(ui.editingWatchId);
    } else {
      const newW = await addWatch({ brand, model, ref, type, notes, photo: ui.editingPhotoData });
      if (newW && Object.values(maint).some(v => v !== null)) await updateWatch(newW.id, maint);
      if (newW && moments.length) await updateWatch(newW.id, { moments });
      if (newW && family) await updateWatch(newW.id, { family });
      // No specs chosen: try the local model database automatically
      let autoFilled = false;
      if (!window._pendingDbSpecs && typeof dbGet === 'function') {
        const hit = dbGet(brand, model);
        if (hit?.specs) {
          window._pendingDbSpecs = hit.specs; window._pendingDbPrice = hit.price; window._pendingSource = 'local_db';
          autoFilled = true;
        }
      }
      if (window._pendingDbSpecs && newW) await updateWatch(newW.id, pendingSpecChanges(newW));
      window._pendingDbSpecs = null;
      window._pendingDbPrice = null;
      window._pendingSource = null;
      window._pendingSourceUrl = null;
      closeAddModal();
      showToast(autoFilled ? t('{w} añadido con su ficha técnica', { w: `${brand} ${model}` }) : t('{w} añadido', { w: `${brand} ${model}` }));
      renderHome();
    }
  } finally {
    btn.disabled = false;
    btn.textContent = ui.editingWatchId ? t('Actualizar') : t('Guardar');
  }
}


/* ─── Compra y mantenimiento ─── */
export function tsToDateInput(ts) {
  if (typeof ts !== 'number') return '';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dateInputToTs(v) {
  const [y, m, d] = (v || '').split('-').map(Number);
  return y ? new Date(y, m - 1, d, 12, 0, 0).getTime() : null;
}
export function setMaintFields(w) {
  document.getElementById('f-purchase-price').value = typeof w.purchasePrice === 'number' ? w.purchasePrice : '';
  document.getElementById('f-purchase-date').value  = tsToDateInput(w.purchaseDate);
  document.getElementById('f-last-service').value   = tsToDateInput(w.lastService);
  document.getElementById('f-battery').value        = tsToDateInput(w.batteryChanged);
  const today = tsToDateInput(Date.now());
  ['f-purchase-date', 'f-last-service', 'f-battery'].forEach(id => document.getElementById(id).max = today);
  document.querySelectorAll('.f-cur').forEach(el => { el.textContent = currencySymbol(); });
  document.getElementById('f-current-value').value = typeof w.currentValue === 'number' ? w.currentValue : '';
  document.getElementById('f-serial').value = w.serial || '';
  const details = document.getElementById('f-maint');
  if (details) details.open = !!(w.purchasePrice || w.purchaseDate || w.lastService || w.batteryChanged || w.currentValue || w.serial);
  updateMaintVisibility();
}
/** Battery only matters for quartz; service only for mechanical */
export function updateMaintVisibility() {
  const quartz = document.getElementById('f-type').value === 'quartz';
  document.getElementById('f-battery-field').hidden = !quartz;
  document.getElementById('f-service-field').hidden = quartz;
}
/** Shows what is wrong *where* it is wrong: toast + the field highlighted, scrolled into view and focused
 *  (a toast alone left the field off-screen). Opens the collapsed section the field lives in. */
export function fieldError(id, msg) {
  showToast(msg);
  const el = document.getElementById(id);
  if (!el) return;
  const det = el.closest('details');
  if (det) det.open = true;
  el.classList.add('field-error');
  el.setAttribute('aria-invalid', 'true');
  el.addEventListener('input', () => { el.classList.remove('field-error'); el.removeAttribute('aria-invalid'); }, { once: true });
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.focus({ preventScroll: true });
}
/** The add/edit form always opens at the top (it is reused, so it kept the last scroll position) */
function formToTop() {
  const sh = document.getElementById('modal-sheet');
  if (sh) sh.scrollTop = 0;
  document.querySelectorAll('#add-modal .field-error').forEach(el => { el.classList.remove('field-error'); el.removeAttribute('aria-invalid'); });
}
/** Returns the fields to save, or null (and a toast) if something is wrong */
export function readMaintFields() {
  const raw = document.getElementById('f-purchase-price').value.trim().replace(',', '.');
  const price = raw === '' ? null : Number(raw);
  if (price !== null && (!isFinite(price) || price < 0)) { fieldError('f-purchase-price', t('El precio debe ser un número')); return null; }
  const rawV = document.getElementById('f-current-value').value.trim().replace(',', '.');
  const currentValue = rawV === '' ? null : Number(rawV);
  if (currentValue !== null && (!isFinite(currentValue) || currentValue < 0)) { fieldError('f-current-value', t('El precio debe ser un número')); return null; }
  const out = {
    purchasePrice:  price,
    purchaseDate:   dateInputToTs(document.getElementById('f-purchase-date').value),
    lastService:    dateInputToTs(document.getElementById('f-last-service').value),
    batteryChanged: dateInputToTs(document.getElementById('f-battery').value),
    currentValue,
    serial:         document.getElementById('f-serial').value.trim() || null,
  };
  if (['purchaseDate', 'lastService', 'batteryChanged'].some(k => out[k] !== null && out[k] > Date.now())) {
    const bad = [['purchaseDate', 'f-purchase-date'], ['lastService', 'f-last-service'], ['batteryChanged', 'f-battery']].find(([k]) => out[k] !== null && out[k] > Date.now());
    fieldError(bad[1], t('Las fechas no pueden ser futuras')); return null;
  }
  return out;
}
onReady(() => {
  document.getElementById('f-type')?.addEventListener('change', e => { e.target.dataset.touched = '1'; updateMaintVisibility(); });
});

/** Specs, price and source chosen in the modal (database or link), as watch changes */
export function pendingSpecChanges(w) {
  const changes = { specs: { ...(w?.specs || {}), ...(window._pendingDbSpecs || {}) },
                    _source: window._pendingSource || 'local_db' };
  if (window._pendingDbPrice?.value) changes.price = window._pendingDbPrice;
  if (window._pendingSourceUrl) changes.sourceUrl = window._pendingSourceUrl;
  return changes;
}


/* ─── Momentos: ocasión, ánimo y estación (toggle chips) ─── */
export function renderMomentsPicker(selected) {
  const box = document.getElementById('f-moments');
  if (!box) return;
  const on = new Set(selected);
  box.innerHTML = MOMENT_GROUPS.map(g => `
    <div class="moments-group"><span class="moments-group-label">${t(g.label)}</span>
      ${g.items.map(m => `<button type="button" class="moment-chip" data-moment="${m.id}" aria-pressed="${on.has(m.id)}">
        <i class="ti ${m.icon}" aria-hidden="true"></i>${t(m.label)}</button>`).join('')}
    </div>`).join('');
  box.querySelectorAll('.moment-chip').forEach(b => b.addEventListener('click', () =>
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'))));
}
export function readMomentsPicker() {
  return cleanMoments([...document.querySelectorAll('#f-moments .moment-chip[aria-pressed="true"]')].map(b => b.dataset.moment));
}

/* ─── Familia: fixed list; Rotor proposes one from brand/model, the user decides ─── */
let _familyAuto = true;   // true while the user has not picked one by hand
export function familyOptions(selected) {
  return `<option value="">${t('Sin familia')}</option>` +
    FAMILIES.map(f => `<option value="${f.id}"${f.id === selected ? ' selected' : ''}>${t(f.label)}${f.hint ? ' — ' + t(f.hint) : ''}</option>`).join('');
}
/** @param {string|null} value @param {boolean} auto keep proposing while brand/model change */
export function setFamilyField(value, auto) {
  const sel = document.getElementById('f-family');
  if (!sel) return;
  sel.innerHTML = familyOptions(value);
  sel.value = value || '';
  _familyAuto = auto;
  if (!sel.dataset.bound) {
    sel.dataset.bound = '1';
    sel.addEventListener('change', () => { _familyAuto = false; });
    ['f-brand', 'f-model'].forEach(id => document.getElementById(id)?.addEventListener('input', () => proposeFamily()));
  }
}
/** Propose a family (only if the user has not chosen one) @param {Record<string,string>} [specs] */
export function proposeFamily(specs) {
  const sel = document.getElementById('f-family');
  if (!sel || !_familyAuto) return;
  const g = guessFamily({ brand: document.getElementById('f-brand').value, model: document.getElementById('f-model').value, specs });
  sel.value = g || '';
}
