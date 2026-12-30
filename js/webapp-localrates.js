// CivilMate India — Local / Market Rates Library (MCD / LCD / PMCD)
// Features:
//  - 25 Regions: 23 Haryana districts (incl. Hansi) + Chandigarh + Delhi
//  - Transfer-safe per-entry location (default auto-fills NEW entries only; saved entries retain their own location)
//  - Pending vs Saved project resources discovery from user's Detailed Estimates & Bills
//  - Unit normalization presets & canonical HSR-unit rate
//  - Freshness engine: Fresh (<=3m), Aging (3-6m), Outdated (6-12m), Expired (>1y -> excluded from Marketplace/Map)
//  - Default-ON anonymous Community Sharing toggle (zero PII)
//  - 2-way sync with project Resources Abstract & Market Rate Justification
(function initLocalRatesLibrary() {
 'use strict';

 const DISTRICTS_25 = [
  'Ambala', 'Bhiwani', 'Chandigarh', 'Charkhi Dadri', 'Delhi', 'Faridabad', 'Fatehabad',
  'Gurugram', 'Hansi', 'Hisar', 'Jhajjar', 'Jind', 'Kaithal', 'Karnal',
  'Kurukshetra', 'Mahendragarh', 'Nuh', 'Palwal', 'Panchkula', 'Panipat',
  'Rewari', 'Rohtak', 'Sirsa', 'Sonipat', 'Yamunanagar'
 ];
 window.HARYANA_23_DISTRICTS = DISTRICTS_25.filter(d => d !== 'Chandigarh' && d !== 'Delhi');
 window.HARYANA_25_REGIONS = DISTRICTS_25;

 const UNIT_PRESETS = [
  { label: 'Bag 50kg ×20', unit: 'Bag 50kg', fac: 20, match: /tonne|mt/i },
  { label: 'Kg ×1000', unit: 'Kg', fac: 1000, match: /tonne|mt/i },
  { label: 'Kg ×100', unit: 'Kg', fac: 100, match: /quintal|qtl/i },
  { label: 'Cft ×35.315', unit: 'Cft', fac: 35.315, match: /cum/i },
  { label: 'Sqft ×10.764', unit: 'Sqft', fac: 10.764, match: /sqm/i },
  { label: 'Rft ×3.281', unit: 'Rft', fac: 3.281, match: /rmt|metre|meter/i },
  { label: '1 No. ×1000', unit: 'No.', fac: 1000, match: /1000/i },
  { label: '1 No. ×100', unit: 'No.', fac: 100, match: /100/i }
 ];

 const DEFAULT_MARKET_UNITS = [
  'Bag 50kg', 'Cum', 'Cft', 'Sqm', 'Sqft', 'Rmt', 'Rft', 'Kg', 'Tonne', 'Quintal',
  'Per day', 'Per hour', 'Litre', 'Each', 'No.', '100 Nos.', '1000 Nos.', 'Set',
  'Pair', 'Box', 'Roll', 'Bundle', 'Trip', 'Tractor Trolley', 'Dumper', 'Brass',
  'Drum', 'Can', 'Sheet', 'Length', 'L.S.'
 ];
 const CUSTOM_UNITS_LS_KEY = 'cm_custom_market_units';

 function loadCustomMarketUnits() {
  const out = [];
  try {
   const ls = JSON.parse(localStorage.getItem(CUSTOM_UNITS_LS_KEY) || '[]');
   if (Array.isArray(ls)) out.push(...ls);
  } catch (_) {}
  if (typeof PREFS === 'object' && PREFS && Array.isArray(PREFS.customMarketUnits)) {
   out.push(...PREFS.customMarketUnits);
  }
  const seen = new Set();
  return out.map(u => String(u || '').trim()).filter(u => {
   if (!u) return false;
   const k = u.toLowerCase();
   if (seen.has(k)) return false;
   seen.add(k); return true;
  });
 }

 function saveCustomMarketUnit(unit) {
  const u = String(unit || '').trim();
  if (!u) return;
  const list = loadCustomMarketUnits();
  if (!list.some(x => x.toLowerCase() === u.toLowerCase()) && !DEFAULT_MARKET_UNITS.some(x => x.toLowerCase() === u.toLowerCase())) {
   list.push(u);
   try { localStorage.setItem(CUSTOM_UNITS_LS_KEY, JSON.stringify(list)); } catch (_) {}
   if (typeof PREFS === 'object' && PREFS) {
    PREFS.customMarketUnits = list;
    if (typeof window.persistPrefsLocalAndCloud === 'function') window.persistPrefsLocalAndCloud();
   }
  }
 }

 function getAllMarketUnits() {
  const seen = new Set();
  const out = [];
  const push = u => {
   const v = String(u || '').trim();
   if (!v) return;
   const k = v.toLowerCase();
   if (seen.has(k)) return;
   seen.add(k); out.push(v);
  };
  DEFAULT_MARKET_UNITS.forEach(push);
  loadCustomMarketUnits().forEach(push);
  lrRows.forEach(r => { push(r.local_unit); push(r.hsr_unit); });
  projResList.forEach(r => push(r.unit));
  return out;
 }

 // Bidirectional dimension unit factor graph (size = canonical base units per 1 unit)
 const UNIT_DIM_GRAPH = {
  // Mass (base: kg)
  'kg': { dim: 'mass', size: 1 }, 'kgs': { dim: 'mass', size: 1 }, 'kilogram': { dim: 'mass', size: 1 },
  'quintal': { dim: 'mass', size: 100 }, 'qtl': { dim: 'mass', size: 100 }, 'qt': { dim: 'mass', size: 100 },
  'tonne': { dim: 'mass', size: 1000 }, 'ton': { dim: 'mass', size: 1000 }, 'mt': { dim: 'mass', size: 1000 }, 'metric tonne': { dim: 'mass', size: 1000 }, 'm.t.': { dim: 'mass', size: 1000 },
  'bag 50kg': { dim: 'mass', size: 50 }, 'per 50 kg bag': { dim: 'mass', size: 50 }, 'bag': { dim: 'mass', size: 50 }, '50kg bag': { dim: 'mass', size: 50 },
  // Volume (base: cum)
  'litre': { dim: 'vol', size: 0.001 }, 'ltr': { dim: 'vol', size: 0.001 }, 'l': { dim: 'vol', size: 0.001 }, 'lit': { dim: 'vol', size: 0.001 },
  'cum': { dim: 'vol', size: 1 }, 'cu.m': { dim: 'vol', size: 1 }, 'cu.m.': { dim: 'vol', size: 1 }, 'm3': { dim: 'vol', size: 1 }, 'cubic metre': { dim: 'vol', size: 1 }, 'cubic meter': { dim: 'vol', size: 1 },
  'cft': { dim: 'vol', size: 0.0283168466 }, 'cu.ft': { dim: 'vol', size: 0.0283168466 }, 'ft3': { dim: 'vol', size: 0.0283168466 },
  'brass': { dim: 'vol', size: 2.83168466 }, '100 cft': { dim: 'vol', size: 2.83168466 },
  // Area (base: sqm)
  'sqm': { dim: 'area', size: 1 }, 'sq.m': { dim: 'area', size: 1 }, 'sq.m.': { dim: 'area', size: 1 }, 'm2': { dim: 'area', size: 1 }, 'sq metre': { dim: 'area', size: 1 }, 'sq meter': { dim: 'area', size: 1 },
  'sqft': { dim: 'area', size: 0.09290304 }, 'sq.ft': { dim: 'area', size: 0.09290304 }, 'ft2': { dim: 'area', size: 0.09290304 },
  '100 sqft': { dim: 'area', size: 9.290304 }, '100 sq.ft': { dim: 'area', size: 9.290304 },
  // Length (base: rmt)
  'rmt': { dim: 'len', size: 1 }, 'metre': { dim: 'len', size: 1 }, 'meter': { dim: 'len', size: 1 }, 'm': { dim: 'len', size: 1 }, 'r.m.': { dim: 'len', size: 1 }, 'rm': { dim: 'len', size: 1 },
  'rft': { dim: 'len', size: 0.3048 }, 'feet': { dim: 'len', size: 0.3048 }, 'ft': { dim: 'len', size: 0.3048 }, 'foot': { dim: 'len', size: 0.3048 },
  // Count (base: 1 no.)
  'no.': { dim: 'cnt', size: 1 }, 'no': { dim: 'cnt', size: 1 }, 'nos.': { dim: 'cnt', size: 1 }, 'nos': { dim: 'cnt', size: 1 }, 'each': { dim: 'cnt', size: 1 }, '1 no.': { dim: 'cnt', size: 1 },
  '10 nos.': { dim: 'cnt', size: 10 }, '10 nos': { dim: 'cnt', size: 10 },
  '100 nos.': { dim: 'cnt', size: 100 }, '100 nos': { dim: 'cnt', size: 100 },
  '1000 nos.': { dim: 'cnt', size: 1000 }, '1000 nos': { dim: 'cnt', size: 1000 }, '1000': { dim: 'cnt', size: 1000 },
  // Time (base: hour)
  'per hour': { dim: 'time', size: 1 }, 'hour': { dim: 'time', size: 1 }, 'hr': { dim: 'time', size: 1 }, 'hrs': { dim: 'time', size: 1 },
  'per day': { dim: 'time', size: 8 }, 'day': { dim: 'time', size: 8 }
 };

 function lookupUnitDim(u) {
  const s = String(u || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  if (UNIT_DIM_GRAPH[s]) return UNIT_DIM_GRAPH[s];
  if (/^per\s+/.test(s) && UNIT_DIM_GRAPH[s.replace(/^per\s+/, '')]) return UNIT_DIM_GRAPH[s.replace(/^per\s+/, '')];
  if (/1000\s*no/i.test(s)) return UNIT_DIM_GRAPH['1000 nos.'];
  if (/100\s*no/i.test(s)) return UNIT_DIM_GRAPH['100 nos.'];
  if (/50\s*kg.*bag|bag.*50\s*kg/i.test(s)) return UNIT_DIM_GRAPH['bag 50kg'];
  if (/100\s*cft/i.test(s)) return UNIT_DIM_GRAPH['100 cft'];
  if (/100\s*sq\.?\s*ft/i.test(s)) return UNIT_DIM_GRAPH['100 sqft'];
  return null;
 }

 function findConvForPickedUnit(pickedUnit, hsrUnit, resourceCode = '') {
  const pu = String(pickedUnit || '').trim().toLowerCase();
  const hu = String(hsrUnit || '').trim().toLowerCase();
  if (!pu || !hu) return null;
  if (pu === hu) return 1;
  const pd = lookupUnitDim(pu);
  const hd = lookupUnitDim(hu);
  if (pd && hd && pd.dim === hd.dim && pd.size > 0) {
   return +(hd.size / pd.size).toFixed(4);
  }
  const map = (typeof PREFS === 'object' && PREFS?.customUnitConvMap && typeof PREFS.customUnitConvMap === 'object') ? PREFS.customUnitConvMap : {};
  const rc = String(resourceCode || '').replace(/^HSR[\s:-]*/i, '').trim().toUpperCase();
  if (rc && map[`${rc}|${pu}`] > 0) return +map[`${rc}|${pu}`];
  if (map[`*|${pu}`] > 0) return +map[`*|${pu}`];
  const hit = UNIT_PRESETS.find(p => p.unit.toLowerCase() === pu && p.match.test(hu));
  return hit ? hit.fac : null;
 }
 window.computeUnitConvFactor = findConvForPickedUnit;

 let activeUnitInput = null;
 let activeUnitKbIdx = -1;
 let activeUnitOpts = [];

 function getUnitComboDrop() {
  let el = document.getElementById('lrUnitComboDrop');
  if (!el) {
   el = document.createElement('div');
   el.id = 'lrUnitComboDrop';
   el.className = 'lr-unit-drop';
   el.style.display = 'none';
   el.setAttribute('role', 'listbox');
   document.body.appendChild(el);
   el.addEventListener('mousedown', e => {
    const btn = e.target.closest('[data-uopt]');
    if (!btn || !activeUnitInput) return;
    e.preventDefault();
    applyUnitComboChoice(btn.dataset.uopt, btn.dataset.ucreate === '1');
   });
  }
  return el;
 }

 function positionUnitComboDrop(inp, drop) {
  const r = inp.getBoundingClientRect();
  const maxH = 240;
  const spaceBelow = window.innerHeight - r.bottom - 10;
  const openAbove = spaceBelow < 160 && r.top > spaceBelow;
  drop.style.minWidth = `${Math.max(165, Math.round(r.width))}px`;
  drop.style.left = `${Math.min(window.innerWidth - Math.max(175, r.width) - 8, Math.max(8, Math.round(r.left)))}px`;
  if (openAbove) {
   drop.style.top = 'auto';
   drop.style.bottom = `${Math.round(window.innerHeight - r.top + 4)}px`;
   drop.style.maxHeight = `${Math.max(110, Math.min(maxH, r.top - 14))}px`;
  } else {
   drop.style.bottom = 'auto';
   drop.style.top = `${Math.round(r.bottom + 4)}px`;
   drop.style.maxHeight = `${Math.max(110, Math.min(maxH, spaceBelow))}px`;
  }
 }

 function hideUnitComboDrop() {
  const el = document.getElementById('lrUnitComboDrop');
  if (el) el.style.display = 'none';
  activeUnitInput = null;
  activeUnitKbIdx = -1;
  activeUnitOpts = [];
 }

 function renderUnitComboDrop(inp) {
  const drop = getUnitComboDrop();
  activeUnitInput = inp;
  const raw = String(inp.value || '').trim();
  const isFiltering = inp.dataset.uFiltering === '1';
  const q = raw.toLowerCase();
  const all = getAllMarketUnits();
  const matched = (isFiltering && q) ? all.filter(u => u.toLowerCase().includes(q)) : all;
  const exact = raw && all.some(u => u.toLowerCase() === q);
  const opts = [];
  if (isFiltering && raw && !exact) opts.push({ val: raw, create: true });
  matched.forEach(u => opts.push({ val: u, create: false }));
  activeUnitOpts = opts;
  const selIdx = opts.findIndex(o => !o.create && o.val.toLowerCase() === q);
  activeUnitKbIdx = (!isFiltering && selIdx >= 0) ? selIdx : (opts.length ? 0 : -1);

  drop.innerHTML = opts.length
   ? opts.map((o, i) => o.create
     ? `<button type="button" class="lr-unit-opt is-create${i === activeUnitKbIdx ? ' is-active' : ''}" data-uopt="${esc(o.val)}" data-ucreate="1">+ Use new unit "${esc(o.val)}"</button>`
     : `<button type="button" class="lr-unit-opt${i === activeUnitKbIdx ? ' is-active' : ''}" data-uopt="${esc(o.val)}" data-ucreate="0"><span>${esc(o.val)}</span>${o.val.toLowerCase() === q ? '<span class="material-icons" style="font-size:14px;">check</span>' : ''}</button>`
    ).join('')
   : '<div class="mu" style="padding:8px 10px;font-size:11.5px;">Type a unit name to create</div>';
  positionUnitComboDrop(inp, drop);
  drop.style.display = 'block';
 }

 function applyUnitComboChoice(val, isCreate) {
  const inp = activeUnitInput;
  if (!inp) return;
  const unit = String(val || '').trim();
  if (!unit) { hideUnitComboDrop(); return; }
  if (isCreate) {
   saveCustomMarketUnit(unit);
   if (typeof toast === 'function') toast(`Added custom unit "${unit}"`);
  }
  inp.value = unit;
  // Bidirectional smart conversion factor assist (always updates when switching between known units)
  const hsrUnit = inp.dataset.hsrUnit || (inp.id === 'lrAddUnit' ? lrPendingRes?.unit : '');
  const resCode = inp.dataset.rescode || inp.dataset.resid || (inp.id === 'lrAddUnit' ? lrPendingRes?.code : '');
  const facId = inp.dataset.facId || (inp.id === 'lrAddUnit' ? 'lrAddConv' : '');
  const facEl = facId ? $(facId) : null;
  if (facEl && hsrUnit) {
   const suggested = findConvForPickedUnit(unit, hsrUnit, resCode);
   if (suggested !== null) facEl.value = suggested;
  }
  if (inp.id === 'lrAddUnit') updateAddSanityHint();
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  hideUnitComboDrop();
 }

 function initUnitComboDelegation() {
  if (window._lrUnitComboBound) return;
  window._lrUnitComboBound = true;
  document.addEventListener('focusin', e => {
   const inp = e.target.closest?.('input[data-unit-combo="1"]');
   if (inp) { inp.dataset.uFiltering = '0'; renderUnitComboDrop(inp); }
  });
  document.addEventListener('click', e => {
   const inp = e.target.closest?.('input[data-unit-combo="1"]');
   if (inp) { inp.dataset.uFiltering = '0'; renderUnitComboDrop(inp); return; }
   const drop = document.getElementById('lrUnitComboDrop');
   if (drop && drop.style.display !== 'none' && !drop.contains(e.target)) hideUnitComboDrop();
  });
  document.addEventListener('input', e => {
   const inp = e.target.closest?.('input[data-unit-combo="1"]');
   if (inp) { inp.dataset.uFiltering = '1'; renderUnitComboDrop(inp); }
  });
  document.addEventListener('keydown', e => {
   if (!activeUnitInput || e.target !== activeUnitInput) return;
   const drop = document.getElementById('lrUnitComboDrop');
   if (!drop || drop.style.display === 'none') return;
   if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!activeUnitOpts.length) return;
    e.preventDefault();
    activeUnitKbIdx = e.key === 'ArrowDown'
     ? (activeUnitKbIdx + 1) % activeUnitOpts.length
     : (activeUnitKbIdx <= 0 ? activeUnitOpts.length - 1 : activeUnitKbIdx - 1);
    const btns = drop.querySelectorAll('[data-uopt]');
    btns.forEach((b, i) => { b.classList.toggle('is-active', i === activeUnitKbIdx); if (i === activeUnitKbIdx) b.scrollIntoView({ block: 'nearest' }); });
   } else if (e.key === 'Enter') {
    if (activeUnitKbIdx >= 0 && activeUnitOpts[activeUnitKbIdx]) {
     e.preventDefault();
     const o = activeUnitOpts[activeUnitKbIdx];
     applyUnitComboChoice(o.val, o.create);
    } else if (activeUnitInput.value.trim()) {
     e.preventDefault();
     applyUnitComboChoice(activeUnitInput.value.trim(), true);
    }
   } else if (e.key === 'Escape') {
    hideUnitComboDrop();
   }
  });
  window.addEventListener('scroll', () => { if (activeUnitInput) { const d = document.getElementById('lrUnitComboDrop'); if (d && d.style.display !== 'none') positionUnitComboDrop(activeUnitInput, d); } }, true);
  window.addEventListener('resize', () => { if (activeUnitInput) { const d = document.getElementById('lrUnitComboDrop'); if (d && d.style.display !== 'none') positionUnitComboDrop(activeUnitInput, d); } });
 }

 let lrRows = [];
 let lrLoaded = false;
 let lrCloudMissing = false;
 let lrSubView = 'mine'; // 'mine' | 'map'
 let lrScope = 'saved';  // 'saved' | 'proj_pending' | 'proj_all'
 let lrCatFilter = 'all';
 let lrFreshFilter = 'all';
 let lrDistFilter = 'all';
 let lrSearchQ = '';
 let lrEditingLoc = false;
 let lrAddExtraOpen = false;
 let lrUserPickedScope = false;
 let lrEditIdx = -1;
 let lrPendingRes = null;
 window._haryanaMapDirty = false;
 let _mapLoadPromise = null;
 let projResList = []; // [{ code, name, category, unit, rate, projCount }]
 let projResLoaded = false;
 let legMapCache = null;
 let legMapLoaded = false;
 const commSummaryCache = new Map(); // key -> { ts, map }
 const COMM_SUMMARY_TTL_MS = 3 * 60 * 1000;

 const todayIso = () => new Date().toISOString().slice(0, 10);
 const lsKey = () => {
  const uid = typeof sbSession !== 'undefined' ? sbSession?.user?.id : '';
  return uid ? `cm_local_rates_v1_${uid}` : 'cm_local_rates_v1';
 };
 const normCode = c => String(c || '').replace(/^HSR[\s:-]*/i, '').trim().toUpperCase();
 const isMissingTableErr = err => {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code === '42P01' || code === 'PGRST205' || /does not exist|could not find the table/i.test(msg);
 };

 window.getRateFreshnessInfo = function getRateFreshnessInfo(rateDateStr) {
  const raw = String(rateDateStr || '').slice(0, 10);
  const dt = raw ? new Date(raw + 'T00:00:00') : new Date(NaN);
  if (Number.isNaN(dt.getTime())) {
   return { tier: 'expired', ageDays: 999, label: 'No Date', pillCls: 'pill-red', marketplaceEligible: false };
  }
  if (dt.getTime() > Date.now() + 86400000) {
   return { tier: 'expired', ageDays: 0, label: 'Future Date', pillCls: 'pill-red', marketplaceEligible: false };
  }
  const ageDays = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 86400000));
  if (ageDays <= 90) return { tier: 'fresh', ageDays, label: 'Fresh', pillCls: 'pill-green', marketplaceEligible: true };
  if (ageDays <= 180) return { tier: 'aging', ageDays, label: `3+ mo (${Math.floor(ageDays / 30)}m)`, pillCls: 'pill-amber', marketplaceEligible: true };
  if (ageDays <= 365) return { tier: 'outdated', ageDays, label: `6+ mo (${Math.floor(ageDays / 30)}m)`, pillCls: 'pill-amber', marketplaceEligible: true };
  return { tier: 'expired', ageDays, label: 'Expired (>1 yr)', pillCls: 'pill-red', marketplaceEligible: false };
 };

 const calcCanonicalRate = r => {
  const fac = +r?.conv_factor > 0 ? +r.conv_factor : 1;
  return Math.round(((+r?.local_rate || 0) * fac) * 100) / 100;
 };

 function getEffectiveLocation() {
  const p = typeof curProj === 'function' ? curProj() : null;
  const pr = typeof PREFS === 'object' && PREFS ? PREFS : {};
  return {
   district: String(p?.meta?.district || pr.district || '').trim(),
   block: String(p?.meta?.tehsil || pr.block || '').trim(),
   dept: String(p?.meta?.dept || pr.dept || 'Haryana PWD (B&R)').trim(),
   area: (p?.meta?.area || pr.area || 'rural') === 'urban' ? 'urban' : 'rural',
   source: (p?.meta?.district && p?.meta?.tehsil) ? 'Active Project' : 'Profile Defaults'
  };
 }

 function saveLocalCache() { try { localStorage.setItem(lsKey(), JSON.stringify(lrRows)); } catch (_) {} }
 function loadLocalCache() {
  try {
   const arr = JSON.parse(localStorage.getItem(lsKey()) || '[]');
   return Array.isArray(arr) ? arr : [];
  } catch (_) { return []; }
 }

 async function loadRatesFromStore(force = false) {
  if (lrLoaded && !force) return lrRows;
  const local = loadLocalCache();
  if (!sbClient || !sbSession?.user) {
   lrRows = local; lrCloudMissing = false; lrLoaded = true; return lrRows;
  }
  try {
   const { data, error } = await sbClient
    .from('user_local_rates')
    .select('*')
    .eq('user_id', sbSession.user.id)
    .order('rate_date', { ascending: false })
    .limit(1000);
   if (error) {
    if (isMissingTableErr(error)) lrCloudMissing = true;
    lrRows = local;
   } else {
    lrCloudMissing = false;
    lrRows = Array.isArray(data) ? data.map(x => ({ ...x, canonical_rate: x.canonical_rate ?? calcCanonicalRate(x) })) : [];
    saveLocalCache();
   }
  } catch (err) {
   if (isMissingTableErr(err)) lrCloudMissing = true;
   lrRows = local;
  }
  lrLoaded = true;
  return lrRows;
 }

 // Cache legacy MFD/LFD Supabase rows once per session; recompute project usage fresh every call
 async function ensureLegacyFactorMap(force = false) {
  if (legMapLoaded && !force && legMapCache) return legMapCache;
  const map = new Map();
  if (sbClient && typeof window.fetchAllSupabaseTableRows === 'function') {
   try {
    const [mRows, lRows] = await Promise.all([
     window.fetchAllSupabaseTableRows('mfd', 1000, 25).catch(() => []),
     window.fetchAllSupabaseTableRows('lfd', 1000, 25).catch(() => [])
    ]);
    const pushLeg = (r, defKind) => {
     const hc = normCode(r?.hsr_item_code || r?.hsr_code);
     const rid = normCode(r?.material_id || r?.machinery_id || r?.labour_id || r?.res_id);
     if (!hc || !rid) return;
     if (!map.has(hc)) map.set(hc, []);
     map.get(hc).push({ resId: rid, kind: /^PM/i.test(rid) ? 'Machinery' : (/^(LB|JB)/i.test(rid) ? 'Labour' : defKind) });
    };
    (mRows || []).forEach(r => pushLeg(r, 'Material'));
    (lRows || []).forEach(r => pushLeg(r, 'Labour'));
   } catch (_) {}
  }
  legMapCache = map;
  legMapLoaded = true;
  return legMapCache;
 }

 function collectProjectHsrCodes(p) {
  const hsrSet = new Set();
  const addIt = it => {
   if (!it || it.isNs) return;
   const c = normCode(it.code || it.itemNo);
   if (c && /^\d+\.\d+/.test(c)) hsrSet.add(c);
  };
  (p?.estimate?.components || []).forEach(mc => (mc?.subs || []).forEach(sc => (sc?.items || []).forEach(addIt)));
  (p?.dnit?.items || []).forEach(addIt);
  (p?.bill?.items || []).forEach(addIt);
  (p?.bills || []).forEach(bl => (bl?.items || []).forEach(addIt));
  (p?.variations || []).forEach(vr => (vr?.items || []).forEach(addIt));
  return hsrSet;
 }

 window.getProjectRequiredResCodes = async function getProjectRequiredResCodes(p) {
  const out = new Set();
  if (!p) return out;
  const aorMap = typeof window.loadAorHsrDb === 'function' ? await window.loadAorHsrDb().catch(() => new Map()) : new Map();
  const legMap = await ensureLegacyFactorMap(false);
  collectProjectHsrCodes(p).forEach(hc => {
   let recs = [];
   if (aorMap instanceof Map && aorMap.has(hc) && typeof window.resolveAorFactorsTree === 'function') {
    recs = window.resolveAorFactorsTree(hc, aorMap) || [];
   }
   if (!recs.length && legMap.has(hc)) recs = legMap.get(hc);
   recs.forEach(rr => {
    const rid = normCode(rr.resId);
    if (rid && !/^LS\d*/i.test(rid)) out.add(rid);
   });
  });
  return out;
 };

 // Discover all Basic Material, Labour & Machinery Resources required across user's Detailed Estimates & Bills
 async function scanProjectRequiredResources(force = false) {
  if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
  const catMap = window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP : new Map();
  const aorMap = typeof window.loadAorHsrDb === 'function' ? await window.loadAorHsrDb().catch(() => new Map()) : new Map();
  const legMap = await ensureLegacyFactorMap(force);

  const usage = new Map();
  const activeProj = typeof curProj === 'function' ? curProj() : null;
  const activePid = activeProj?.id || '';
  const projs = typeof PROJECTS !== 'undefined' && Array.isArray(PROJECTS) ? PROJECTS : [];
  projs.forEach(p => {
   const isActive = !!(activePid && p.id === activePid);
   const hsrSet = collectProjectHsrCodes(p);
   const activeItemQtyMap = new Map();
   if (isActive && Array.isArray(p.estimate?.components)) {
    const eCalc = typeof calcEst === 'function' ? calcEst(p) : null;
    p.estimate.components.forEach(mc => (mc.subs || []).forEach(sc => (sc.items || []).forEach(it => {
     if (it.isNs) return;
     const hc = normCode(it.code);
     const q = typeof itemQty === 'function' ? (+itemQty(it, eCalc?.qMap) || 0) : 0;
     if (hc && q > 0) activeItemQtyMap.set(hc, (activeItemQtyMap.get(hc) || 0) + q);
    })));
   }
   const seenRes = new Set();
   hsrSet.forEach(hc => {
    let recs = [];
    if (aorMap instanceof Map && aorMap.has(hc) && typeof window.resolveAorFactorsTree === 'function') {
     recs = window.resolveAorFactorsTree(hc, aorMap) || [];
    }
    if (!recs.length && legMap.has(hc)) recs = legMap.get(hc);
    const aq = isActive ? (activeItemQtyMap.get(hc) || 0) : 0;
    recs.forEach(rr => {
     const rid = normCode(rr.resId);
     if (!rid || /^LS\d*/i.test(rid)) return;
     const cat = catMap.get(rid);
     if (!usage.has(rid)) {
      usage.set(rid, {
       code: rid,
       name: cat?.name || rr.name || rid,
       category: cat?.kind || rr.kind || (/^PM/i.test(rid) ? 'Machinery' : (/^(LB|JB)/i.test(rid) ? 'Labour' : 'Material')),
       unit: cat?.unit || rr.unit || 'Unit',
       rate: +(cat?.rate ?? rr.rate ?? 0) || 0,
       projCount: 0,
       inActiveProj: false,
       activeImpact: 0
      });
     }
     const entry = usage.get(rid);
     if (isActive) {
      entry.inActiveProj = true;
      const fac = +(rr.factor || 0);
      if (aq > 0 && fac > 0 && entry.rate > 0) entry.activeImpact += aq * fac * entry.rate;
     }
     if (!seenRes.has(rid)) { seenRes.add(rid); entry.projCount++; }
    });
   });
  });

  projResList = [...usage.values()].sort((a, b) => {
   if (a.inActiveProj !== b.inActiveProj) return a.inActiveProj ? -1 : 1;
   if (a.inActiveProj && b.inActiveProj && Math.abs(b.activeImpact - a.activeImpact) >= 1) return b.activeImpact - a.activeImpact;
   return b.projCount - a.projCount || a.category.localeCompare(b.category) || a.code.localeCompare(b.code);
  });
  projResLoaded = true;
  return projResList;
 }

 function matchLocalIdx(rec) {
  return lrRows.findIndex(x =>
   normCode(x.resource_code) === normCode(rec.resource_code) &&
   String(x.district || '').trim().toLowerCase() === String(rec.district || '').trim().toLowerCase() &&
   String(x.block_tehsil || '').trim().toLowerCase() === String(rec.block_tehsil || '').trim().toLowerCase() &&
   String(x.area_type || 'rural') === String(rec.area_type || 'rural')
  );
 }

 async function upsertLocalRateRecord(raw) {
  const loc = getEffectiveLocation();
  const rec = {
   resource_code: normCode(raw.resource_code),
   resource_name: String(raw.resource_name || raw.resource_code || '').trim(),
   category: ['Material', 'Labour', 'Machinery'].includes(raw.category) ? raw.category : 'Material',
   hsr_unit: String(raw.hsr_unit || '').trim(),
   hsr_rate: +raw.hsr_rate || 0,
   local_unit: String(raw.local_unit || raw.hsr_unit || '').trim(),
   conv_factor: +raw.conv_factor > 0 ? +raw.conv_factor : 1,
   local_rate: +raw.local_rate || 0,
   gst_mode: raw.gst_mode === 'incl' ? 'incl' : 'excl',
   district: String(raw.district ?? loc.district).trim(),
   block_tehsil: String(raw.block_tehsil ?? loc.block).trim(),
   dept: String(raw.dept ?? loc.dept).trim() || 'Haryana PWD (B&R)',
   area_type: (raw.area_type ?? loc.area) === 'urban' ? 'urban' : 'rural',
   brand_source: String(raw.brand_source || '').trim(),
   rate_date: String(raw.rate_date || todayIso()).slice(0, 10),
   share_community: true,
   updated_at: new Date().toISOString()
  };
  saveCustomMarketUnit(rec.local_unit);
  if (rec.local_unit && rec.conv_factor > 0 && !lookupUnitDim(rec.local_unit) && typeof PREFS === 'object' && PREFS) {
   PREFS.customUnitConvMap = (PREFS.customUnitConvMap && typeof PREFS.customUnitConvMap === 'object') ? PREFS.customUnitConvMap : {};
   const uKeyLow = rec.local_unit.toLowerCase();
   PREFS.customUnitConvMap[`${rec.resource_code}|${uKeyLow}`] = +rec.conv_factor;
   PREFS.customUnitConvMap[`*|${uKeyLow}`] = +rec.conv_factor;
   if (typeof window.persistPrefsLocalAndCloud === 'function') window.persistPrefsLocalAndCloud();
  }
  rec.canonical_rate = calcCanonicalRate(rec);

  const idx = matchLocalIdx(rec);
  if (idx >= 0) lrRows[idx] = { ...lrRows[idx], ...rec };
  else lrRows.unshift({ id: 'loc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), ...rec });
  saveLocalCache();

  const exId = idx >= 0 && lrRows[idx]?.id && !String(lrRows[idx].id).startsWith('loc_') ? lrRows[idx].id : null;
  if (sbClient && sbSession?.user && !lrCloudMissing) {
   try {
    const dbPayload = { user_id: sbSession.user.id, ...rec };
    delete dbPayload.canonical_rate;
    const isDupErr = e => String(e?.code || '') === '23505' || /duplicate key|unique constraint/i.test(String(e?.message || ''));
    let writeErr = null;
    if (exId) {
     const { error } = await sbClient.from('user_local_rates').update(dbPayload).eq('id', exId).eq('user_id', sbSession.user.id);
     writeErr = error;
    } else {
     const { data, error } = await sbClient.from('user_local_rates').insert(dbPayload).select('id').single();
     if (!error && data?.id) {
      const pos = matchLocalIdx(rec);
      if (pos >= 0) { lrRows[pos].id = data.id; saveLocalCache(); }
     } else if (error && isDupErr(error)) {
      // Fallback: look up matching existing row in Supabase and update it
      const { data: matchRows } = await sbClient
       .from('user_local_rates')
       .select('id,district,block_tehsil,area_type')
       .eq('user_id', sbSession.user.id)
       .ilike('resource_code', rec.resource_code);
      const found = (matchRows || []).find(m =>
       String(m.district || '').trim().toLowerCase() === rec.district.toLowerCase() &&
       String(m.block_tehsil || '').trim().toLowerCase() === rec.block_tehsil.toLowerCase() &&
       String(m.area_type || 'rural') === rec.area_type
      );
      if (found?.id) {
       const { error: updErr } = await sbClient.from('user_local_rates').update(dbPayload).eq('id', found.id).eq('user_id', sbSession.user.id);
       writeErr = updErr;
       if (!updErr) {
        const pos = matchLocalIdx(rec);
        if (pos >= 0) { lrRows[pos].id = found.id; saveLocalCache(); }
       }
      } else {
       writeErr = error;
      }
     } else {
      writeErr = error;
     }
    }
    if (writeErr) {
     if (isMissingTableErr(writeErr)) lrCloudMissing = true;
     else if (typeof toast === 'function') toast(`Cloud save note: ${writeErr.message || 'Saved locally'}`);
    }
   } catch (err) {
    if (typeof toast === 'function') toast(`Cloud save note: ${err?.message || 'Saved locally'}`);
   }
  }
  window._haryanaMapDirty = true;
  if ($('lrMapDrawerBg')?.classList.contains('open') && typeof window.refreshAllHaryanaMaps === 'function') {
   window.refreshAllHaryanaMaps();
  }
  return rec;
 }

 window.upsertLocalRateFromMap = async opts => {
  await loadRatesFromStore();
  return upsertLocalRateRecord({
   resource_code: opts.code,
   resource_name: opts.name,
   category: /^PM/i.test(opts.code) ? 'Machinery' : (/^(LB|JB)/i.test(opts.code) ? 'Labour' : 'Material'),
   hsr_unit: opts.hsrUnit,
   hsr_rate: +opts.hsrRate || 0,
   local_unit: opts.hsrUnit,
   conv_factor: 1,
   local_rate: +opts.canonicalRate || 0,
   district: opts.district,
   block_tehsil: opts.block || '',
   rate_date: opts.rateDate || todayIso()
  });
 };

 async function deleteLocalRateAt(idx) {
  const rec = lrRows[idx]; if (!rec) return;
  lrRows.splice(idx, 1); saveLocalCache();
  if (sbClient && sbSession?.user && !lrCloudMissing && rec.id && !String(rec.id).startsWith('loc_')) {
   try { await sbClient.from('user_local_rates').delete().eq('id', rec.id).eq('user_id', sbSession.user.id); } catch (_) {}
  }
  renderLocalRatesUI();
  window._haryanaMapDirty = true;
  if ($('lrMapDrawerBg')?.classList.contains('open') && typeof window.refreshAllHaryanaMaps === 'function') {
   window.refreshAllHaryanaMaps();
  }
  toast(`Removed ${rec.resource_code} from Local Rates`);
 }

 function populateDistrictSelects() {
  const fill = (id, includeAll, curVal) => {
   const el = $(id); if (!el) return;
   if (el.dataset.lrPop !== '1') {
    const opts = includeAll
     ? [['all', 'All Regions (25)'], ...DISTRICTS_25.map(d => [d, d])]
     : [['', 'Select District / UT...'], ...DISTRICTS_25.map(d => [d, d])];
    el.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    el.dataset.lrPop = '1';
   }
   if (curVal !== undefined) el.value = curVal;
   if (typeof syncSearchableSelect === 'function') syncSearchableSelect(el);
   else el._ssSync?.();
  };
  const loc = getEffectiveLocation();
  fill('lrFixDist', false, loc.district || '');
  fill('lrAddDist', false, $('lrAddDist')?.value || loc.district || '');
  fill('lrDistFilter', true, lrDistFilter || 'all');
 }

 function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
   if ([...document.scripts].some(s => (s.getAttribute('src') || '').endsWith(src))) { resolve(); return; }
   const sc = document.createElement('script');
   sc.src = src;
   sc.async = true;
   sc.onload = () => resolve();
   sc.onerror = () => reject(new Error('Failed to load ' + src));
   document.head.appendChild(sc);
  });
 }
 window.closeDistrictRateMapDrawer = () => {
  const bg = $('lrMapDrawerBg'); if (!bg) return;
  bg.classList.remove('open');
  bg.setAttribute('aria-hidden', 'true');
 };
 window.openDistrictRateMapDrawer = async (opts = {}) => {
  const bg = $('lrMapDrawerBg'), body = $('lrMapDrawerBody');
  if (!bg || !body) return;
  bg.classList.add('open');
  bg.setAttribute('aria-hidden', 'false');
  if (!window.HARYANA_MAP_DATA || typeof window.mountHaryanaMarketMap !== 'function') {
   body.innerHTML = '<div class="mu c" style="padding:36px 14px;"><span class="material-icons tgs-spin" style="font-size:24px;vertical-align:middle;margin-right:6px;">progress_activity</span> Loading District Rate Map...</div>';
   try {
    if (!_mapLoadPromise) {
     _mapLoadPromise = loadScriptOnce('js/haryana-map-data.js').then(() => loadScriptOnce('js/webapp-marketmap.js'));
    }
    await _mapLoadPromise;
   } catch (_) {
    _mapLoadPromise = null;
    body.innerHTML = '<div class="mu c" style="padding:32px;">Unable to load District Rate Map. Check your connection and try again.</div>';
    return;
   }
  }
  await window.mountHaryanaMarketMap(body, { source: opts.source || 'drawer', resCode: opts.resCode || '' });
  window._haryanaMapDirty = false;
 };

 function renderLocationHeader() {
  const loc = getEffectiveLocation();
  const missing = !loc.district || !loc.block;
  const showWarn = missing || lrEditingLoc;
  const warnEl = $('lrLocWarn'), pillEl = $('btnLrEditLoc');
  if (warnEl) warnEl.style.display = showWarn ? 'block' : 'none';
  if ($('btnLrCancelLoc')) $('btnLrCancelLoc').style.display = missing ? 'none' : '';
  if (pillEl) pillEl.classList.toggle('is-warn', missing);
  if ($('lrLocSummary')) {
   $('lrLocSummary').textContent = missing
    ? 'Set Posting'
    : `${loc.district} · ${loc.block}`;
  }
  if (showWarn) {
   if ($('lrFixDist')) { $('lrFixDist').value = loc.district || ''; $('lrFixDist')._ssSync?.(); }
   if ($('lrFixBlock')) $('lrFixBlock').value = loc.block || '';
   if ($('lrFixDept')) $('lrFixDept').value = loc.dept || 'Haryana PWD (B&R)';
   if ($('lrFixArea')) $('lrFixArea').value = loc.area || 'rural';
   if ($('lrLocWarnTitle')) {
    $('lrLocWarnTitle').textContent = missing
     ? 'Set default posting for new entries'
     : 'Update default posting for new entries';
   }
  }
  if ($('lrAddBlock') && !$('lrAddBlock').value && loc.block) $('lrAddBlock').value = loc.block;
  if ($('lrAddDept') && !$('lrAddDept').value && loc.dept) $('lrAddDept').value = loc.dept;
  if ($('lrAddArea')) $('lrAddArea').value = $('lrAddArea').value || loc.area || 'rural';
  if ($('lrCloudNotice')) $('lrCloudNotice').style.display = (lrCloudMissing && window.isCurrentUserAdmin?.()) ? 'flex' : 'none';
  if ($('lrRuleDot')) {
   const cfg = typeof window.getEffectiveRateCapConfig === 'function' ? window.getEffectiveRateCapConfig() : { enabled: false };
   $('lrRuleDot').style.display = cfg?.enabled ? 'inline-block' : 'none';
  }
 }

 function getFreshSavedCodeSet() {
  const s = new Set();
  lrRows.forEach(r => {
   if (window.getRateFreshnessInfo(r.rate_date).marketplaceEligible) s.add(normCode(r.resource_code));
  });
  return s;
 }

 function renderFreshnessStats() {
  let fresh = 0, aging = 0, outdated = 0, expired = 0;
  lrRows.forEach(r => {
   const t = window.getRateFreshnessInfo(r.rate_date).tier;
   if (t === 'fresh') fresh++;
   else if (t === 'aging') aging++;
   else if (t === 'outdated') outdated++;
   else expired++;
  });
  const staleTotal = aging + outdated + expired;
  const agingCombo = aging + outdated;
  const fp = $('lrFreshPills');
  if (fp) {
   fp.style.display = lrScope === 'saved' ? 'inline-flex' : 'none';
   if (lrScope === 'saved') {
    fp.innerHTML = [
     ['all', 'All', lrRows.length, ''],
     ['fresh', 'Fresh', fresh, ''],
     ['aging_combo', 'Aging', agingCombo, 'is-stale'],
     ['expired', 'Expired', expired, 'is-exp']
    ].filter(([k, , n]) => k === 'all' || n > 0 || lrFreshFilter === k).map(([k, lbl, n, cls]) =>
     `<button type="button" class="lr-fpill ${cls}${lrFreshFilter === k ? ' on' : ''}" data-lrfp="${k}">${lbl}${k === 'all' ? '' : ` (${n})`}</button>`
    ).join('');
   }
  }
  const vaBtn = $('btnLrVerifyAll');
  if (vaBtn) {
   vaBtn.style.display = (lrScope === 'saved' && staleTotal > 0) ? 'inline-flex' : 'none';
   vaBtn.innerHTML = `<span class="material-icons" style="font-size:14px;">done_all</span> Verify All Aging (${staleTotal})`;
  }
  const savedFresh = getFreshSavedCodeSet();
  const pendCnt = projResList.filter(x => !savedFresh.has(x.code)).length;
  if ($('lrScopeSavedCnt')) $('lrScopeSavedCnt').textContent = lrRows.length;
  if ($('lrScopePendCnt')) $('lrScopePendCnt').textContent = pendCnt;
  if ($('lrScopeAllCnt')) $('lrScopeAllCnt').textContent = projResList.length;
 }

 function renderPresetChips() {
  const wrap = $('lrPresetChips'); if (!wrap) return;
  const hsrU = lrPendingRes?.unit || '';
  const list = hsrU ? UNIT_PRESETS.filter(p => p.match.test(hsrU)) : UNIT_PRESETS.slice(0, 4);
  const items = list.length ? list : UNIT_PRESETS.slice(0, 4);
  wrap.innerHTML = items.map(p => `<button type="button" class="rl2-conv-chip" data-lrp="${esc(p.unit)}|${p.fac}" title="Set local unit to ${esc(p.unit)} (×${p.fac})">${esc(p.label)}</button>`).join('');
 }

 function updateAddSanityHint() {
  const el = $('lrAddWarn'); if (!el) return;
  if (!lrPendingRes || !(+lrPendingRes.rate > 0)) { el.style.display = 'none'; return; }
  const locR = parseFloat($('lrAddRate')?.value);
  const fac = Math.max(1e-6, parseFloat($('lrAddConv')?.value) || 1);
  if (!Number.isFinite(locR) || locR <= 0) { el.style.display = 'none'; return; }
  const canon = locR * fac;
  const ratio = canon / (+lrPendingRes.rate);
  if (ratio < 0.2 || ratio > 5) {
   el.textContent = `Check unit conversion — ₹${f2(canon)}/${lrPendingRes.unit} differs sharply from HSR ₹${f2(lrPendingRes.rate)}.`;
   el.style.display = 'block';
  } else {
   el.textContent = `Normalized: ₹${f2(canon)} / ${lrPendingRes.unit} (${ratio >= 1 ? '+' : ''}${((ratio - 1) * 100).toFixed(1)}% vs HSR)`;
   el.style.display = 'block';
  }
 }

 function renderPendingProjectTable(wrap) {
  const q = lrSearchQ.trim().toLowerCase();
  const savedFresh = getFreshSavedCodeSet();
  const list = projResList.filter(item => {
   if (lrScope === 'proj_pending' && savedFresh.has(item.code)) return false;
   if (lrCatFilter !== 'all' && item.category !== lrCatFilter) return false;
   if (q && !`${item.code} ${item.name} ${item.unit} ${item.category}`.toLowerCase().includes(q)) return false;
   return true;
  });
  if ($('lrCountLbl')) $('lrCountLbl').textContent = `${list.length} resource${list.length === 1 ? '' : 's'}`;
  if (!list.length) {
   wrap.innerHTML = renderEmptyState({
    icon: lrScope === 'proj_pending' ? 'check_circle' : 'inventory_2',
    title: lrScope === 'proj_pending' ? 'All Project Resources Covered!' : 'No Project Resources Found',
    subtitle: lrScope === 'proj_pending'
     ? 'Every Material, Labour & Machinery resource used in your Detailed Estimates & Bills has a fresh local rate saved.'
     : 'Open or create a Detailed Estimate / Bill with HSR items that have resource breakdowns.'
   });
   return;
  }
  const byCode = new Map();
  lrRows.forEach(r => { if (!byCode.has(normCode(r.resource_code))) byCode.set(normCode(r.resource_code), r); });
  wrap.innerHTML = `<table class="std lr-tbl-cards lr-pend-tbl">
   <thead>
    <tr>
     <th style="width:94px;">Code</th>
     <th style="min-width:210px;">Project Resource</th>
     <th class="c" style="width:66px;">Projects</th>
     <th class="r" style="width:90px;">HSR Rate</th>
     <th style="width:100px;">Market Unit</th>
     <th class="r" style="width:74px;">Conv. ×</th>
     <th class="r" style="width:106px;">Local Rate (₹)</th>
     <th class="c" style="width:94px;">Status / Save</th>
    </tr>
   </thead>
   <tbody>${list.map(item => {
    const ex = byCode.get(item.code);
    const hasFresh = savedFresh.has(item.code);
    const catCls = item.category === 'Labour' ? 'pill-amber' : (item.category === 'Machinery' ? 'pill-gray' : 'pill-green');
    return `<tr>
     <td data-lbl="Code"><div class="mono" style="font-weight:700;font-size:11.5px;">${esc(item.code)}</div><span class="pill ${catCls}" style="font-size:10px;padding:1px 5px;margin-top:2px;">${esc(item.category)}</span></td>
     <td data-lbl="Resource"><div style="font-weight:600;font-size:12px;">${esc(item.name)}${item.inActiveProj ? ' <span class="pill pill-blue" style="font-size:10px;padding:0 5px;margin-left:4px;vertical-align:middle;">Current Project</span>' : ''}</div>${ex ? `<div class="mu" style="font-size:10.5px;">Saved: ${esc(ex.district || '—')} · ₹${f2(+ex.local_rate || 0)}/${esc(ex.local_unit || item.unit)}</div>` : '<div class="mu" style="font-size:10.5px;color:var(--warning);">Pending local rate</div>'}</td>
     <td class="c mono" data-lbl="Projects"><b>${item.projCount}</b></td>
     <td class="r mono" data-lbl="HSR Rate">₹${f2(item.rate)}<div class="mu" style="font-size:10px;">/${esc(item.unit)}</div></td>
     <td data-lbl="Market Unit"><div class="lr-unit-wrap" style="width:108px;"><input id="lrp_u_${esc(item.code)}" data-unit-combo="1" data-hsr-unit="${esc(item.unit)}" data-rescode="${esc(item.code)}" data-fac-id="lrp_f_${esc(item.code)}" autocomplete="off" value="${esc(ex?.local_unit || item.unit)}" style="width:100%;padding:3px 20px 3px 6px;font-size:11.5px;"><span class="material-icons lr-unit-chev" style="font-size:14px !important;" aria-hidden="true">expand_more</span></div></td>
     <td class="r" data-lbl="Conv. ×"><input type="number" step="any" inputmode="decimal" class="mono no-spin" id="lrp_f_${esc(item.code)}" value="${esc(ex?.conv_factor || 1)}" style="width:64px;text-align:right;padding:3px 6px;font-size:11.5px;"></td>
     <td class="r" data-lbl="Local Rate (₹)"><input type="number" step="any" inputmode="decimal" class="mono no-spin" id="lrp_r_${esc(item.code)}" data-lrpcode="${esc(item.code)}" value="${ex ? esc(ex.local_rate) : ''}" placeholder="0.00" style="width:94px;text-align:right;padding:3px 6px;font-size:12px;"></td>
     <td class="c" data-lbl="Action">${hasFresh ? '<span class="pill pill-green" style="font-size:10px;padding:1px 5px;display:block;margin-bottom:2px;">Saved</span>' : ''}<button type="button" class="btn btn-primary btn-sm" style="padding:2px 9px;font-size:11px;" onclick="window._lrSaveProjRow('${escJsAttr(item.code)}')">Save</button></td>
    </tr>`;
   }).join('')}</tbody>
  </table>`;
 }

 function formatAgeChipHtml(r, origIdx, fi) {
  const dt = String(r.rate_date || '').slice(0, 10);
  const ageD = Math.max(0, fi.ageDays || 0);
  const ageTxt = ageD === 0 ? 'Today' : (ageD < 30 ? `${ageD}d` : (ageD < 365 ? `${Math.floor(ageD / 30)}m` : `${(ageD / 365).toFixed(1)}y`));
  if (fi.tier === 'fresh') {
   return `<button type="button" class="lr-age-chip is-fresh" data-lredit="${origIdx}" title="Quoted ${esc(dt)} — click to edit details">${ageTxt}</button>`;
  }
  const cls = fi.tier === 'expired' ? 'is-exp' : 'is-stale';
  return `<button type="button" class="lr-age-chip ${cls}" data-lrverify="${origIdx}" title="Quoted ${esc(dt)} — click to confirm still valid today">${ageTxt} ↻</button>`;
 }

 function renderLocalRatesTable() {
  const wrap = $('lrTableWrap'); if (!wrap) return;
  renderFreshnessStats();
  if (lrScope === 'proj_pending' || lrScope === 'proj_all') {
   renderPendingProjectTable(wrap);
   return;
  }
  const q = lrSearchQ.trim().toLowerCase();
  const filtered = lrRows.map((r, origIdx) => ({ r, origIdx, fi: window.getRateFreshnessInfo(r.rate_date) })).filter(({ r, fi }) => {
   if (lrCatFilter !== 'all' && r.category !== lrCatFilter) return false;
   if (lrFreshFilter === 'aging_combo') { if (fi.tier !== 'aging' && fi.tier !== 'outdated') return false; }
   else if (lrFreshFilter !== 'all' && fi.tier !== lrFreshFilter) return false;
   if (lrDistFilter !== 'all' && String(r.district || '').toLowerCase() !== lrDistFilter.toLowerCase()) return false;
   if (q && !`${r.resource_code} ${r.resource_name} ${r.district} ${r.block_tehsil} ${r.dept} ${r.brand_source}`.toLowerCase().includes(q)) return false;
   return true;
  });
  if ($('lrCountLbl')) $('lrCountLbl').textContent = `${filtered.length} rate${filtered.length === 1 ? '' : 's'}`;
  if (!filtered.length) {
   wrap.innerHTML = renderEmptyState({
    icon: 'price_change',
    title: lrRows.length ? 'No Matching Local Rates' : 'No Local Market Rates Saved Yet',
    subtitle: lrRows.length
     ? 'Try clearing your category, freshness, or region filters.'
     : 'Add a rate above, or switch to Pending to fill Material, Labour & Machinery rates from your projects.'
   });
   return;
  }
  wrap.innerHTML = `<table class="std lr-tbl-cards lr-saved-tbl">
   <thead>
    <tr>
     <th style="width:90px;">Code</th>
     <th style="min-width:210px;">Resource &amp; Posting</th>
     <th class="r" style="width:88px;">HSR Rate</th>
     <th style="width:110px;">Unit / ×</th>
     <th class="r" style="width:104px;">Local Rate (₹)</th>
     <th class="r" style="width:120px;">Normalized / Δ</th>
     <th class="c" style="width:82px;">Age</th>
     <th class="c" style="width:68px;">Edit</th>
    </tr>
   </thead>
   <tbody>${filtered.map(({ r, origIdx, fi }) => {
    const canon = calcCanonicalRate(r);
    const pct = (+r.hsr_rate > 0) ? (((canon - +r.hsr_rate) / +r.hsr_rate) * 100) : 0;
    const varColor = Math.abs(pct) < 0.1 ? 'var(--subtext)' : (pct > 0 ? 'var(--danger)' : 'var(--success)');
    const locMeta = [r.district, r.block_tehsil, r.area_type === 'urban' ? 'Urban' : 'Rural', r.brand_source].filter(Boolean).join(' · ');
    const catCls = r.category === 'Labour' ? 'pill-amber' : (r.category === 'Machinery' ? 'pill-gray' : 'pill-green');
    const rowCls = fi.tier === 'expired' ? 'lr-row-expired' : (fi.tier === 'outdated' ? 'lr-row-outdated' : '');
    return `<tr class="${rowCls}" data-lrrow="${origIdx}">
     <td data-lbl="Code"><div class="mono" style="font-weight:700;font-size:11.5px;">${esc(r.resource_code)}</div><span class="pill ${catCls}" style="font-size:10px;padding:1px 5px;margin-top:2px;">${esc(r.category)}</span></td>
     <td data-lbl="Resource">
      <div style="font-weight:600;font-size:12px;line-height:1.3;">${esc(r.resource_name || r.resource_code)}</div>
      <button type="button" class="lr-meta-btn" data-lredit="${origIdx}" title="Click to edit location, GST, brand &amp; date">${esc(locMeta || 'Location missing — edit')}${r.gst_mode === 'incl' ? ' · <b style="color:var(--warning);">Incl. GST</b>' : ''}</button>
     </td>
     <td class="r mono" data-lbl="HSR Rate" style="white-space:nowrap;">₹${f2(+r.hsr_rate || 0)}<div class="mu" style="font-size:10px;">/${esc(r.hsr_unit || 'Unit')}</div></td>
     <td data-lbl="Unit / ×"><div style="font-size:11.5px;font-weight:600;">${esc(r.local_unit || r.hsr_unit || 'Unit')}</div><div class="mu mono" style="font-size:10px;">×${(+r.conv_factor || 1).toFixed(3)}</div></td>
     <td class="r" data-lbl="Local Rate (₹)"><input type="number" step="any" inputmode="decimal" class="mono no-spin" data-lridx="${origIdx}" data-lrf="local_rate" value="${esc(r.local_rate ?? 0)}" style="width:90px;text-align:right;padding:3px 6px;font-size:12px;"></td>
     <td class="r mono" data-lbl="Normalized" data-lrcell="canon" style="white-space:nowrap;"><b>₹${f2(canon)}</b><div style="font-size:10px;font-weight:700;color:${varColor};">${+r.hsr_rate > 0 ? `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% vs HSR` : '—'}</div></td>
     <td class="c" data-lbl="Age" data-lrcell="fresh">${formatAgeChipHtml(r, origIdx, fi)}</td>
     <td class="c" data-lbl="Edit" style="white-space:nowrap;">
      <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 6px;" title="Edit rate details (posting, GST, brand, unit, date)" data-lredit="${origIdx}"><span class="material-icons" style="font-size:15px;">edit</span></button>
     </td>
    </tr>`;
   }).join('')}</tbody>
  </table>`;
 }

 function openLrRowEditModal(origIdx) {
  const r = lrRows[origIdx]; if (!r) return;
  lrEditIdx = origIdx;
  if ($('lreMetaHdr')) $('lreMetaHdr').innerHTML = `<span class="pill pill-blue mono" style="margin-right:6px;">${esc(r.resource_code)}</span><b>${esc(r.resource_name || r.resource_code)}</b> · HSR ₹${f2(+r.hsr_rate || 0)}/${esc(r.hsr_unit || 'Unit')}`;
  if ($('lreDist') && $('lreDist').dataset.lrPop !== '1') {
   $('lreDist').innerHTML = `<option value="">Select District / UT...</option>` + DISTRICTS_25.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
   $('lreDist').dataset.lrPop = '1';
  }
  if ($('lreUnit')) { $('lreUnit').value = r.local_unit || r.hsr_unit || ''; $('lreUnit').dataset.hsrUnit = r.hsr_unit || ''; $('lreUnit').dataset.rescode = r.resource_code || ''; $('lreUnit').dataset.facId = 'lreConv'; }
  if ($('lreConv')) $('lreConv').value = r.conv_factor || 1;
  if ($('lreRate')) $('lreRate').value = r.local_rate ?? 0;
  if ($('lreDate')) $('lreDate').value = String(r.rate_date || todayIso()).slice(0, 10);
  if ($('lreGst')) $('lreGst').value = r.gst_mode === 'incl' ? 'incl' : 'excl';
  if ($('lreBrand')) $('lreBrand').value = r.brand_source || '';
  if ($('lreDist')) $('lreDist').value = r.district || '';
  if ($('lreBlock')) $('lreBlock').value = r.block_tehsil || '';
  if ($('lreDept')) $('lreDept').value = r.dept || 'Haryana PWD (B&R)';
  if ($('lreArea')) $('lreArea').value = r.area_type === 'urban' ? 'urban' : 'rural';
  $('lrRowEditModal')?.classList.add('open');
 }

 function renderLocalRatesUI() {
  populateDistrictSelects();
  renderLocationHeader();
  if ($('lrScopeToggle')) $('lrScopeToggle').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.lrscope === lrScope));
  renderPresetChips();
  renderLocalRatesTable();
 }

 window._lrSaveProjRow = async code => {
  const item = projResList.find(x => x.code === normCode(code)); if (!item) return;
  const dist = ($('lrAddDist')?.value || getEffectiveLocation().district || '').trim();
  const blk = ($('lrAddBlock')?.value || getEffectiveLocation().block || '').trim();
  if (!dist || !blk) {
   lrEditingLoc = true; renderLocationHeader();
   toast('Set your entry District & Block/Tehsil first'); return;
  }
  const rate = parseFloat($(`lrp_r_${item.code}`)?.value);
  if (!Number.isFinite(rate) || rate <= 0) { toast(`Enter a valid rate for ${item.code}`); $(`lrp_r_${item.code}`)?.focus(); return; }
  await upsertLocalRateRecord({
   resource_code: item.code, resource_name: item.name, category: item.category,
   hsr_unit: item.unit, hsr_rate: item.rate,
   local_unit: ($(`lrp_u_${item.code}`)?.value || item.unit).trim(),
   conv_factor: parseFloat($(`lrp_f_${item.code}`)?.value) || 1,
   local_rate: rate, gst_mode: $('lrAddGst')?.value || 'excl',
   district: dist, block_tehsil: blk,
   dept: ($('lrAddDept')?.value || getEffectiveLocation().dept || 'Haryana PWD (B&R)').trim(),
   area_type: ($('lrAddArea')?.value || getEffectiveLocation().area || 'rural'),
   rate_date: $('lrAddDate')?.value || todayIso()
  });
  renderLocalRatesTable();
  toast(`Saved ${item.code} (${dist} · ${blk})!`);
 };

 window._lrDelete = idx => deleteLocalRateAt(idx);
 window._lrMarkValid = async idx => {
  const r = lrRows[idx]; if (!r) return;
  await upsertLocalRateRecord({ ...r, rate_date: todayIso() });
  renderLocalRatesTable();
  toast(`Marked ${r.resource_code} valid as of today!`);
 };

 window.loadLocalRatesTab = async function loadLocalRatesTab(force = false) {
  if ($('lrAddDate') && !$('lrAddDate').value) $('lrAddDate').value = todayIso();
  if (typeof window.ensureResCatalogLoaded === 'function') window.ensureResCatalogLoaded().catch(() => {});
  await loadRatesFromStore(force);
  renderLocalRatesUI();
  scanProjectRequiredResources(force).then(() => {
   if (!lrUserPickedScope && lrRows.length === 0 && projResList.length > 0 && !lrSearchQ) {
    lrScope = 'proj_pending';
    renderLocalRatesUI();
   } else {
    renderFreshnessStats();
   }
  }).catch(() => {});
 };

 window.getLocalRatesList = () => lrRows;
 window.ensureLocalRatesLoaded = (force = false) => loadRatesFromStore(force);
 window.resetLocalRatesState = () => {
  lrRows = []; lrLoaded = false; lrCloudMissing = false;
  projResList = []; projResLoaded = false;
  legMapCache = null; legMapLoaded = false;
  commSummaryCache.clear();
 };
 window.openLocalRatesSearch = async (q = '') => {
  lrSubView = 'mine';
  lrScope = 'saved';
  lrSearchQ = String(q || '').trim();
  if ($('lrSearchInp')) $('lrSearchInp').value = lrSearchQ;
  await window.loadLocalRatesTab(false);
 };
 window.openLocalRatesPendingTab = async (scope = 'proj_pending') => {
  lrScope = scope;
  lrSubView = 'mine';
  if (typeof switchView === 'function') switchView('hsr');
  const libBtn = document.querySelector('#libDbToggle [data-ldb="local"]');
  if (libBtn) libBtn.click();
  await window.loadLocalRatesTab(false);
  if ($('lrScopeToggle')) $('lrScopeToggle').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.lrscope === lrScope));
  await scanProjectRequiredResources(false);
  renderLocalRatesTable();
 };

 // 6-Tier location-aware matcher (user's own saved rates strictly preferred first):
 //   6   = exact district + block + area + dept
 //   5   = exact district + block + area
 //   4   = exact district + area + dept
 //   3   = exact district + area
 //   2.5 = exact district + dept
 //   2   = exact district
 //   1   = user's other district (fallback)
 window.findBestLocalRate = function findBestLocalRate(code, projMeta = {}, opts = {}) {
  const target = normCode(code);
  if (!target || !lrRows.length) return null;
  const pr = (typeof PREFS === 'object' && PREFS) ? PREFS : {};
  const pDist = String(projMeta?.district || '').trim().toLowerCase();
  const pBlk = String(projMeta?.tehsil || projMeta?.block || '').trim().toLowerCase();
  const pArea = String(projMeta?.area || projMeta?.area_type || pr.area || '').trim().toLowerCase();
  const pDept = String(projMeta?.dept || pr.dept || '').trim().toLowerCase();

  const matches = lrRows.filter(r => normCode(r.resource_code) === target && (+r.local_rate > 0));
  if (!matches.length) return null;

  const eligible = [];
  let expiredBest = null;
  matches.forEach(r => {
   const fi = window.getRateFreshnessInfo(r.rate_date);
   if (!fi.marketplaceEligible && !opts.includeExpired) {
    if (!expiredBest || String(r.rate_date || '') > String(expiredBest.rate_date || '')) expiredBest = r;
    return;
   }
   const rDist = String(r.district || '').trim().toLowerCase();
   const rBlk = String(r.block_tehsil || '').trim().toLowerCase();
   const rArea = String(r.area_type || 'rural').trim().toLowerCase();
   const rDept = String(r.dept || '').trim().toLowerCase();
   let score = 1;
   if (pDist && rDist === pDist) {
    const sameArea = !!(pArea && rArea === pArea);
    const sameDept = !!(pDept && rDept === pDept);
    const sameBlk = !!(pBlk && rBlk === pBlk);
    if (sameBlk && sameArea && sameDept) score = 6;
    else if (sameBlk && sameArea) score = 5;
    else if (sameArea && sameDept) score = 4;
    else if (sameBlk && sameDept) score = 3.5;
    else if (sameArea) score = 3;
    else if (sameDept) score = 2.5;
    else score = 2;
   }
   eligible.push({ rec: r, score, freshness: fi, dt: String(r.rate_date || '') });
  });

  if (!eligible.length) {
   return expiredBest ? { rec: null, score: 0, matchTier: 'expired_only', freshness: window.getRateFreshnessInfo(expiredBest.rate_date), hasExpiredOnly: true, expiredRec: expiredBest } : null;
  }
  eligible.sort((a, b) => b.score - a.score || b.dt.localeCompare(a.dt));
  const top = eligible[0];
  const matchTier = top.score >= 5 ? 'exact_block' : (top.score >= 4 ? 'exact_area_dept' : (top.score >= 2 ? 'exact_district' : 'other_district'));
  return {
   rec: top.rec,
   score: top.score,
   matchTier,
   freshness: top.freshness,
   hasExpiredOnly: false
  };
 };

 // Cached cascading community district summary via Supabase RPC (3-minute TTL)
 // Priority: (dist, area, dept) -> (dist, area, all) -> (dist, all, all) -> (all, all, all)
 window.fetchCommunityDistrictSummary = async function fetchCommunityDistrictSummary(district = '', area = '', dept = '') {
  const distClean = String(district || '').trim();
  const areaClean = String(area || '').trim().toLowerCase();
  const deptClean = String(dept || '').trim();
  const cacheKey = `${distClean.toLowerCase() || 'all'}|${areaClean || 'all'}|${deptClean.toLowerCase() || 'all'}`;
  const now = Date.now();
  const cached = commSummaryCache.get(cacheKey);
  if (cached && (now - cached.ts) < COMM_SUMMARY_TTL_MS) return cached.map;
  if (!sbClient || !sbSession?.user) return new Map();

  const fetchRpc = async (pDist, pDept, pArea) => {
   const k = `__raw_${String(pDist || 'all').toLowerCase()}|${String(pDept || 'all').toLowerCase()}|${String(pArea || 'all').toLowerCase()}`;
   const c = commSummaryCache.get(k);
   if (c && (now - c.ts) < COMM_SUMMARY_TTL_MS) return c.rows;
   try {
    const { data, error } = await sbClient.rpc('get_haryana_district_summary', {
     p_district: pDist || 'all',
     p_dept: pDept || 'all',
     p_area: pArea || 'all',
     p_max_age_days: 365
    });
    if (error || !Array.isArray(data)) return [];
    commSummaryCache.set(k, { ts: now, rows: data });
    return data;
   } catch (_) {
    return [];
   }
  };

  const tiers = [];
  if (distClean && areaClean && deptClean) tiers.push([distClean, deptClean, areaClean, `${distClean} · ${areaClean === 'urban' ? 'Urban' : 'Rural'}`, `${distClean} · ${areaClean === 'urban' ? 'Urban' : 'Rural'} · ${deptClean}`]);
  if (distClean && areaClean) tiers.push([distClean, 'all', areaClean, `${distClean} · ${areaClean === 'urban' ? 'Urban' : 'Rural'}`, `${distClean} · ${areaClean === 'urban' ? 'Urban' : 'Rural'} (All Depts)`]);
  if (distClean) tiers.push([distClean, 'all', 'all', distClean, `${distClean} (All Areas & Depts)`]);
  tiers.push(['all', 'all', 'all', 'Haryana Avg', 'Haryana State Average']);

  const results = await Promise.all(tiers.map(([d, dp, ar]) => fetchRpc(d, dp, ar)));
  const merged = new Map();
  results.forEach((rows, idx) => {
   const [, , , scopeLabel, matchDetail] = tiers[idx];
   (rows || []).forEach(row => {
    const rc = normCode(row?.resource_code);
    if (rc && +row.avg_rate > 0 && !merged.has(rc)) {
     merged.set(rc, { ...row, resource_code: rc, scopeLabel, matchDetail });
    }
   });
  });
  commSummaryCache.set(cacheKey, { ts: now, map: merged });
  return merged;
 };

 window.saveSingleLocalRateFromAbstract = async function saveSingleLocalRateFromAbstract(opts = {}) {
  await loadRatesFromStore();
  if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
  const code = normCode(opts.resource_code || opts.code);
  const cat = (window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP.get(code) : null) || {};
  return upsertLocalRateRecord({
   resource_code: code,
   resource_name: opts.resource_name || cat.name || code,
   category: opts.category || cat.kind || (/^PM/i.test(code) ? 'Machinery' : (/^(LB|JB)/i.test(code) ? 'Labour' : 'Material')),
   hsr_unit: opts.hsr_unit || cat.unit || opts.local_unit || 'Unit',
   hsr_rate: +(opts.hsr_rate ?? cat.rate ?? 0) || 0,
   local_unit: opts.local_unit || cat.unit || 'Unit',
   conv_factor: +opts.conv_factor > 0 ? +opts.conv_factor : 1,
   local_rate: +opts.local_rate || 0,
   gst_mode: opts.gst_mode === 'incl' ? 'incl' : 'excl',
   district: String(opts.district || '').trim(),
   block_tehsil: String(opts.block_tehsil || '').trim(),
   dept: String(opts.dept || 'Haryana PWD (B&R)').trim(),
   area_type: opts.area_type === 'urban' ? 'urban' : 'rural',
   brand_source: String(opts.brand_source || '').trim(),
   rate_date: String(opts.rate_date || todayIso()).slice(0, 10)
  });
 };

 window.applyLocalRatesToProject = async function applyLocalRatesToProject(p, opts = {}) {
  if (!p?.estimate) return { appliedCount: 0, exactDistCount: 0, otherDistCount: 0, skippedExpired: 0 };
  await loadRatesFromStore();
  if (!lrRows.length) return { appliedCount: 0, exactDistCount: 0, otherDistCount: 0, skippedExpired: 0 };
  p.estimate.resOverrides = p.estimate.resOverrides || {};

  let targetCodes = new Set();
  if (opts.allowedCodes) {
   for (const c of opts.allowedCodes) { const nc = normCode(c); if (nc) targetCodes.add(nc); }
  } else {
   targetCodes = await window.getProjectRequiredResCodes(p);
   if (!targetCodes.size) {
    lrRows.forEach(r => { const nc = normCode(r.resource_code); if (nc) targetCodes.add(nc); });
   }
  }

  let appliedCount = 0, exactDistCount = 0, otherDistCount = 0, skippedExpired = 0;
  targetCodes.forEach(code => {
   const m = window.findBestLocalRate(code, p.meta, opts);
   if (!m) return;
   if (m.hasExpiredOnly) { skippedExpired++; return; }
   const r = m.rec;
   if (!r) return;
   p.estimate.resOverrides[code] = {
    ...(p.estimate.resOverrides[code] || {}),
    localUnit: r.local_unit || r.hsr_unit || '',
    factor: +r.conv_factor > 0 ? +r.conv_factor : 1,
    localRate: +r.local_rate || 0,
    rateDate: String(r.rate_date || todayIso()).slice(0, 10),
    gstMode: r.gst_mode || 'excl',
    district: r.district || '',
    block: r.block_tehsil || '',
    source: 'local_lib',
    cleared: false
   };
   appliedCount++;
   if (m.matchTier === 'other_district') otherDistCount++;
   else exactDistCount++;
  });
  return { appliedCount, exactDistCount, otherDistCount, skippedExpired };
 };

 window.syncProjectOverridesToLocalRates = async function syncProjectOverridesToLocalRates(p) {
  if (!p?.estimate?.resOverrides) return { syncedCount: 0, skippedCustom: 0, missingLocation: false };
  await loadRatesFromStore();
  if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
  const catMap = window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP : new Map();
  const loc = {
   district: String(p.meta?.district || (typeof PREFS === 'object' ? PREFS?.district : '') || '').trim(),
   block: String(p.meta?.tehsil || (typeof PREFS === 'object' ? PREFS?.block : '') || '').trim(),
   dept: String(p.meta?.dept || (typeof PREFS === 'object' ? PREFS?.dept : '') || 'Haryana PWD (B&R)').trim(),
   area: (p.meta?.area || (typeof PREFS === 'object' ? PREFS?.area : '') || 'rural') === 'urban' ? 'urban' : 'rural'
  };
  if (!loc.district) {
   return { syncedCount: 0, skippedCustom: 0, missingLocation: true };
  }

  let syncedCount = 0, skippedCustom = 0;
  for (const [codeRaw, ov] of Object.entries(p.estimate.resOverrides)) {
   if (!ov || ov.cleared || ov.source === 'community') continue;
   if (ov.localRate === '' || ov.localRate === undefined || Number.isNaN(+ov.localRate) || +ov.localRate <= 0) continue;
   const code = normCode(codeRaw);
   const isStdRes = catMap.has(code) || /^(B|LB|JB|PM)\d+/i.test(code);
   if (!isStdRes) { skippedCustom++; continue; }
   const cat = catMap.get(code) || {};
   await upsertLocalRateRecord({
    resource_code: code,
    resource_name: cat.name || code,
    category: cat.kind || (/^PM/i.test(code) ? 'Machinery' : (/^(LB|JB)/i.test(code) ? 'Labour' : 'Material')),
    hsr_unit: cat.unit || ov.localUnit || 'Unit',
    hsr_rate: +cat.rate || 0,
    local_unit: ov.localUnit || cat.unit || 'Unit',
    conv_factor: +ov.factor > 0 ? +ov.factor : 1,
    local_rate: +ov.localRate,
    gst_mode: ov.gstMode || 'excl',
    district: ov.district || loc.district,
    block_tehsil: ov.block || loc.block,
    dept: loc.dept,
    area_type: loc.area,
    rate_date: ov.rateDate || todayIso()
   });
   syncedCount++;
  }
  if (syncedCount > 0 && $('lrTableWrap')) renderLocalRatesTable();
  return { syncedCount, skippedCustom, missingLocation: false };
 };

 document.addEventListener('DOMContentLoaded', () => {
  $('btnLrOpenMap')?.addEventListener('click', () => window.openDistrictRateMapDrawer({ source: 'localrates' }));
  $('btnLrMapClose')?.addEventListener('click', () => window.closeDistrictRateMapDrawer());
  $('lrMapDrawerBg')?.addEventListener('click', e => { if (e.target === $('lrMapDrawerBg')) window.closeDistrictRateMapDrawer(); });
  document.addEventListener('keydown', e => {
   if (e.key === 'Escape' && $('lrMapDrawerBg')?.classList.contains('open')) window.closeDistrictRateMapDrawer();
  });
  $('btnLrRateRules')?.addEventListener('click', () => {
   window.openRateRulesModal?.({ onApplied: () => { renderLocationHeader(); renderLocalRatesTable(); } });
  });
  $('btnLrMoreMenu')?.addEventListener('click', e => {
   e.stopPropagation();
   const d = $('lrMoreDrop'); if (!d) return;
   const open = d.style.display !== 'block';
   d.style.display = open ? 'block' : 'none';
   $('btnLrMoreMenu').setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('click', e => {
   const d = $('lrMoreDrop'), b = $('btnLrMoreMenu');
   if (d && d.style.display === 'block' && !d.contains(e.target) && e.target !== b && !b?.contains(e.target)) {
    d.style.display = 'none';
    b?.setAttribute('aria-expanded', 'false');
   }
  });
  $('btnLrAddDetails')?.addEventListener('click', () => {
   lrAddExtraOpen = !lrAddExtraOpen;
   if ($('lrAddExtraRow')) $('lrAddExtraRow').style.display = lrAddExtraOpen ? 'grid' : 'none';
   $('btnLrAddDetails').textContent = lrAddExtraOpen ? '− Hide Details' : '+ Details';
  });
  $('btnLrCancelLoc')?.addEventListener('click', () => { lrEditingLoc = false; renderLocationHeader(); });
  $('lrFreshPills')?.addEventListener('click', e => {
   const b = e.target.closest('[data-lrfp]'); if (!b) return;
   lrFreshFilter = b.dataset.lrfp || 'all';
   renderLocalRatesTable();
  });
  $('btnLrVerifyAll')?.addEventListener('click', async () => {
   const today = todayIso();
   const stale = lrRows.filter(r => window.getRateFreshnessInfo(r.rate_date).tier !== 'fresh');
   if (!stale.length) return;
   for (const r of stale) await upsertLocalRateRecord({ ...r, rate_date: today });
   renderLocalRatesTable();
   toast(`Verified ${stale.length} rate(s) as valid today!`);
  });
  $('btnLreSave')?.addEventListener('click', async () => {
   const r = lrRows[lrEditIdx]; if (!r) return;
   const rate = parseFloat($('lreRate')?.value);
   if (!Number.isFinite(rate) || rate <= 0) { toast('Enter a valid Local Rate (₹ > 0)'); return; }
   const updated = {
    ...r,
    local_unit: ($('lreUnit')?.value || r.hsr_unit || 'Unit').trim(),
    conv_factor: parseFloat($('lreConv')?.value) || 1,
    local_rate: rate,
    rate_date: $('lreDate')?.value || todayIso(),
    gst_mode: $('lreGst')?.value === 'incl' ? 'incl' : 'excl',
    brand_source: ($('lreBrand')?.value || '').trim(),
    district: ($('lreDist')?.value || r.district || '').trim(),
    block_tehsil: ($('lreBlock')?.value || r.block_tehsil || '').trim(),
    dept: ($('lreDept')?.value || r.dept || 'Haryana PWD (B&R)').trim(),
    area_type: $('lreArea')?.value === 'urban' ? 'urban' : 'rural'
   };
   lrRows.splice(lrEditIdx, 1);
   await upsertLocalRateRecord(updated);
   $('lrRowEditModal')?.classList.remove('open');
   renderLocalRatesTable();
   toast(`Updated ${updated.resource_code}`);
  });
  $('btnLreDelete')?.addEventListener('click', () => {
   if (lrEditIdx < 0) return;
   const i = lrEditIdx; lrEditIdx = -1;
   $('lrRowEditModal')?.classList.remove('open');
   deleteLocalRateAt(i);
  });

  $('lrScopeToggle')?.addEventListener('click', async e => {
   const b = e.target.closest('[data-lrscope]'); if (!b) return;
   lrUserPickedScope = true;
   lrScope = b.dataset.lrscope;
   $('lrScopeToggle').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
   if ((lrScope === 'proj_pending' || lrScope === 'proj_all') && !projResLoaded) {
    if ($('lrTableWrap')) $('lrTableWrap').innerHTML = renderSkeletonRows(4, 'list');
    await scanProjectRequiredResources();
   }
   renderLocalRatesTable();
  });

  initUnitComboDelegation();

  $('btnLrEditLoc')?.addEventListener('click', () => { lrEditingLoc = true; renderLocationHeader(); });
  $('btnLrFixLoc')?.addEventListener('click', () => {
   const d = $('lrFixDist')?.value || '';
   const b = ($('lrFixBlock')?.value || '').trim();
   const dp = ($('lrFixDept')?.value || '').trim() || 'Haryana PWD (B&R)';
   const ar = $('lrFixArea')?.value === 'urban' ? 'urban' : 'rural';
   if (!d || !b) { toast('Please select District / UT and enter Block / Tehsil'); return; }
   if (typeof PREFS === 'object' && PREFS) {
    PREFS.district = d; PREFS.block = b; PREFS.dept = dp; PREFS.area = ar;
    if (typeof window.persistPrefsLocalAndCloud === 'function') window.persistPrefsLocalAndCloud();
   }
   // Pre-fill per-entry fields for NEW entries only (never alters already saved rows!)
   if ($('lrAddDist')) { $('lrAddDist').value = d; $('lrAddDist')._ssSync?.(); }
   if ($('lrAddBlock')) $('lrAddBlock').value = b;
   if ($('lrAddDept')) $('lrAddDept').value = dp;
   if ($('lrAddArea')) $('lrAddArea').value = ar;
   lrEditingLoc = false;
   renderLocationHeader();
   toast(`Default set for NEW entries: ${d} · ${b} (existing rates unchanged)`);
  });

  const rInp = $('lrAddResInp'), rDrop = $('lrAddResDrop');
  const pickRes = idx => {
   const r = rDrop?._hits?.[idx]; if (!r) return;
   lrPendingRes = r;
   if (rInp) rInp.value = `${r.code} — ${r.name}`;
   if ($('lrAddHsrMeta')) $('lrAddHsrMeta').textContent = `₹${f2(+r.rate || 0)}/${r.unit || 'Unit'}`;
   if ($('lrAddUnit')) { $('lrAddUnit').value = r.unit || ''; $('lrAddUnit').dataset.hsrUnit = r.unit || ''; $('lrAddUnit').dataset.rescode = r.code || ''; }
   if ($('lrAddConv')) $('lrAddConv').value = '1';
   if (rDrop) rDrop.style.display = 'none';
   renderPresetChips();
   updateAddSanityHint();
   $('lrAddRate')?.focus();
  };
  let rTimer = null;
  rInp?.addEventListener('input', () => {
   lrPendingRes = null; clearTimeout(rTimer);
   rTimer = setTimeout(async () => {
    if (!rDrop) return;
    if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
    const hits = typeof window.searchResCatalog === 'function' ? window.searchResCatalog(rInp.value.trim(), 'all') : [];
    rDrop._hits = hits;
    rDrop.innerHTML = hits.length
     ? hits.map((r, i) => `<div class="aor-ac-item" data-lrr="${i}"><div style="min-width:0;flex:1;"><span class="pill ${r.kind === 'Material' ? 'pill-green' : (r.kind === 'Machinery' ? 'pill-gray' : 'pill-amber')} mono" style="font-size:9.5px;padding:1px 6px;margin-right:6px;">${esc(r.code)}</span><span class="aor-ac-name" style="font-weight:600;">${esc(r.name)}</span></div><span class="mu mono" style="white-space:nowrap;font-size:11px;">₹${f2(+r.rate || 0)}/${esc(r.unit || 'Unit')}</span></div>`).join('')
     : '<div class="mu" style="padding:8px 10px;font-size:12px;">No matching materials, labour, or machinery</div>';
    rDrop.style.display = 'block';
   }, 90);
  });
  rDrop?.addEventListener('click', e => { const it = e.target.closest('[data-lrr]'); if (it) pickRes(+it.dataset.lrr); });
  rInp?.addEventListener('keydown', e => {
   if (!rDrop || rDrop.style.display === 'none') return;
   const items = [...rDrop.querySelectorAll('[data-lrr]')]; if (!items.length) return;
   let cur = items.findIndex(el => el.classList.contains('is-active'));
   if (e.key === 'ArrowDown') { e.preventDefault(); cur = (cur + 1) % items.length; }
   else if (e.key === 'ArrowUp') { e.preventDefault(); cur = cur <= 0 ? items.length - 1 : cur - 1; }
   else if (e.key === 'Enter') { e.preventDefault(); pickRes(cur >= 0 ? cur : 0); return; }
   else if (e.key === 'Escape') { rDrop.style.display = 'none'; return; }
   else return;
   items.forEach((el, i) => { el.classList.toggle('is-active', i === cur); if (i === cur) el.scrollIntoView({ block: 'nearest' }); });
  });
  document.addEventListener('click', e => { if (rDrop && e.target !== rInp && !rDrop.contains(e.target)) rDrop.style.display = 'none'; });

  $('lrPresetChips')?.addEventListener('click', e => {
   const b = e.target.closest('[data-lrp]'); if (!b) return;
   const [u, f] = b.dataset.lrp.split('|');
   if ($('lrAddUnit')) $('lrAddUnit').value = u;
   if ($('lrAddConv')) $('lrAddConv').value = f;
   updateAddSanityHint();
  });
  ['lrAddRate', 'lrAddConv'].forEach(id => $(id)?.addEventListener('input', updateAddSanityHint));
  $('lrAddRate')?.addEventListener('keydown', e => {
   if (e.key === 'Enter') { e.preventDefault(); $('btnLrAddSave')?.click(); }
  });

  $('btnLrAddSave')?.addEventListener('click', async () => {
   if (!lrPendingRes) { toast('Select a material, labour, or machinery resource first'); rInp?.focus(); return; }
   const loc = getEffectiveLocation();
   const dist = ($('lrAddDist')?.value || loc.district || '').trim();
   const blk = ($('lrAddBlock')?.value || loc.block || '').trim();
   if (!dist || !blk) {
    toast('Enter District / UT and Block / Tehsil for this rate entry');
    $('lrAddDist')?.focus(); return;
   }
   const rate = parseFloat($('lrAddRate')?.value);
   if (!Number.isFinite(rate) || rate <= 0) { toast('Enter a valid Local Rate (₹ > 0)'); $('lrAddRate')?.focus(); return; }
   await upsertLocalRateRecord({
    resource_code: lrPendingRes.code, resource_name: lrPendingRes.name, category: lrPendingRes.kind || 'Material',
    hsr_unit: lrPendingRes.unit || 'Unit', hsr_rate: +lrPendingRes.rate || 0,
    local_unit: ($('lrAddUnit')?.value || lrPendingRes.unit || 'Unit').trim(),
    conv_factor: parseFloat($('lrAddConv')?.value) || 1,
    local_rate: rate, gst_mode: $('lrAddGst')?.value || 'excl',
    district: dist, block_tehsil: blk,
    dept: ($('lrAddDept')?.value || loc.dept || 'Haryana PWD (B&R)').trim(),
    area_type: ($('lrAddArea')?.value || loc.area || 'rural'),
    brand_source: ($('lrAddBrand')?.value || '').trim(),
    rate_date: $('lrAddDate')?.value || todayIso()
   });
   lrPendingRes = null;
   if (rInp) rInp.value = '';
   if ($('lrAddRate')) $('lrAddRate').value = '';
   if ($('lrAddBrand')) $('lrAddBrand').value = '';
   if ($('lrAddHsrMeta')) $('lrAddHsrMeta').textContent = 'Pick a resource';
   if ($('lrAddWarn')) $('lrAddWarn').style.display = 'none';
   renderLocalRatesTable();
   toast(`Saved rate for ${dist} · ${blk}!`);
   rInp?.focus();
  });

  $('lrCatToggle')?.addEventListener('click', e => {
   const b = e.target.closest('[data-lrcat]'); if (!b) return;
   lrCatFilter = b.dataset.lrcat;
   $('lrCatToggle').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
   renderLocalRatesTable();
  });
  $('lrFreshFilter')?.addEventListener('change', e => { lrFreshFilter = e.target.value; renderLocalRatesTable(); });
  $('lrDistFilter')?.addEventListener('change', e => { lrDistFilter = e.target.value; renderLocalRatesTable(); });
  $('lrSearchInp')?.addEventListener('input', e => { lrSearchQ = e.target.value; renderLocalRatesTable(); });
  $('btnLrCopySql')?.addEventListener('click', async () => {
   if (!window.isCurrentUserAdmin?.()) return;
   try { const r = await fetch('supabase_local_market_rates.sql'); if (!r.ok) throw new Error('HTTP ' + r.status); await navigator.clipboard.writeText(await r.text()); toast('Copied setup script!'); }
   catch (_) { toast('Setup script copy unavailable'); }
  });
  $('btnLrPullProj')?.addEventListener('click', async () => {
   const p = typeof curProj === 'function' ? curProj() : null;
   if (!p) { toast('Open a project first'); return; }
   const res = await window.syncProjectOverridesToLocalRates(p);
   if (res.missingLocation) {
    lrEditingLoc = true; renderLocationHeader();
    toast('Set District / UT in Project Details or above before pulling rates');
    return;
   }
   renderLocalRatesTable();
   const extra = res.skippedCustom ? ` (${res.skippedCustom} custom/NS skipped)` : '';
   toast(res.syncedCount ? `Pulled ${res.syncedCount} local rate(s) from "${p.meta?.work || 'Project'}"${extra}` : `No local market rate overrides found in "${p.meta?.work || 'Project'}"${extra}`);
  });
  $('btnLrApplyProj')?.addEventListener('click', async () => {
   const p = typeof curProj === 'function' ? curProj() : null;
   if (!p) { toast('Open a project first'); return; }
   const { appliedCount, otherDistCount, skippedExpired } = await window.applyLocalRatesToProject(p);
   if (typeof saveProjectsLocal === 'function') saveProjectsLocal();
   const notes = [];
   if (otherDistCount) notes.push(`${otherDistCount} from other district`);
   if (skippedExpired) notes.push(`${skippedExpired} expired >1y skipped`);
   toast(`Applied ${appliedCount} local rate(s) to "${p.meta?.work || 'Project'}"${notes.length ? ` (${notes.join(', ')})` : ''}`);
  });

  function flashLrCell(el) {
   if (!el) return;
   el.classList.remove('cm-cell-saved');
   void el.offsetWidth;
   el.classList.add('cm-cell-saved');
  }
  function patchLrRowInPlace(origIdx, inputEl) {
   const r = lrRows[origIdx];
   const tr = $('lrTableWrap')?.querySelector(`tr[data-lrrow="${origIdx}"]`);
   if (!r || !tr) { renderLocalRatesTable(); return; }
   const fi = window.getRateFreshnessInfo(r.rate_date);
   const canon = calcCanonicalRate(r);
   const pct = (+r.hsr_rate > 0) ? (((canon - +r.hsr_rate) / +r.hsr_rate) * 100) : 0;
   const varColor = Math.abs(pct) < 0.1 ? 'var(--subtext)' : (pct > 0 ? 'var(--danger)' : 'var(--success)');
   tr.classList.toggle('lr-row-expired', fi.tier === 'expired');
   tr.classList.toggle('lr-row-outdated', fi.tier === 'outdated');
   const cEl = tr.querySelector('[data-lrcell="canon"]');
   if (cEl) cEl.innerHTML = `<b>₹${f2(canon)}</b><div style="font-size:10px;font-weight:700;color:${varColor};">${+r.hsr_rate > 0 ? `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% vs HSR` : '—'}</div>`;
   const dEl = tr.querySelector('[data-lrcell="date"]');
   if (dEl) dEl.value = String(r.rate_date || '').slice(0, 10);
   const fEl = tr.querySelector('[data-lrcell="fresh"]');
   if (fEl) fEl.innerHTML = formatAgeChipHtml(r, origIdx, fi);
   renderFreshnessStats();
   flashLrCell(inputEl);
  }
  $('lrTableWrap')?.addEventListener('click', async e => {
   const edBtn = e.target.closest('[data-lredit]');
   if (edBtn) { openLrRowEditModal(+edBtn.dataset.lredit); return; }
   const vfBtn = e.target.closest('[data-lrverify]');
   if (vfBtn) {
    const idx = +vfBtn.dataset.lrverify;
    const r = lrRows[idx]; if (!r) return;
    const prevDate = r.rate_date;
    await upsertLocalRateRecord({ ...r, rate_date: todayIso() });
    patchLrRowInPlace(idx, vfBtn);
    toast(`Verified ${r.resource_code} valid today`, {
     actionLabel: 'Undo',
     onAction: async () => { await upsertLocalRateRecord({ ...lrRows[idx], rate_date: prevDate }); patchLrRowInPlace(idx); }
    });
   }
  });
  $('lrTableWrap')?.addEventListener('change', async e => {
   const idxStr = e.target.dataset?.lridx, fld = e.target.dataset?.lrf;
   if (idxStr === undefined || !fld) return;
   const origIdx = +idxStr;
   const r = lrRows[origIdx]; if (!r) return;
   const patch = fld === 'local_rate' ? { local_rate: parseFloat(e.target.value) || 0, rate_date: todayIso() } : { [fld]: e.target.value };
   const targetEl = e.target;
   await upsertLocalRateRecord({ ...r, ...patch });
   patchLrRowInPlace(origIdx, targetEl);
  });
  $('lrTableWrap')?.addEventListener('keydown', async e => {
   if (e.key !== 'Enter') return;
   const inp = e.target;
   if (inp?.matches?.('input[data-lrf="local_rate"]')) {
    e.preventDefault();
    const all = [...$('lrTableWrap').querySelectorAll('input[data-lrf="local_rate"]')];
    const ci = all.indexOf(inp);
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    const next = all[e.shiftKey ? ci - 1 : ci + 1];
    if (next) { next.focus(); next.select?.(); }
    return;
   }
   if (inp?.matches?.('input[id^="lrp_r_"]')) {
    e.preventDefault();
    const code = inp.dataset?.lrpcode || inp.id.replace(/^lrp_r_/, '');
    const all = [...$('lrTableWrap').querySelectorAll('input[id^="lrp_r_"]')];
    const ci = all.indexOf(inp);
    const nextEl = all[e.shiftKey ? ci - 1 : ci + 1];
    const nextCode = nextEl ? (nextEl.dataset?.lrpcode || nextEl.id.replace(/^lrp_r_/, '')) : '';
    await window._lrSaveProjRow(code);
    if (nextCode) {
     const focusNext = $(`lrp_r_${nextCode}`);
     if (focusNext) { focusNext.focus(); focusNext.select?.(); }
    }
   }
  });
 });
})();
