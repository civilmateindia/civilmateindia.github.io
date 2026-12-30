// CivilMate India — Phase 3: <15s User Resource Factor Builder, Local-First Cloud Sync & Community Consensus
// Clean PWD terminology only: Materials · Labour · Plant & Machinery (never exposes internal table names).
(function initUserResourceFactors() {
 'use strict';

 const LS_MAP_BASE = 'cm_user_factors_v1';
 const LS_DIRTY_BASE = 'cm_user_factors_dirty_v1';

 let _ufLoaded = false;
 let _ufMap = new Map();       // upper(item_key) -> { item_key, is_ns, hsr_item_code, description, unit, base_qty, rows, share_community, status, updated_at }
 let _ufDirty = new Set();     // pending upserts/deletes queued while offline
 let _ufCloudMissing = false;
 let _ufMigrated = false;

 const _commCache = new Map(); // upper(hsr_item_code) -> { hsr_item_code, contributor_count, consensus_rows, flag_count, updated_at }
 let _commRpcMissing = false;

 const normCode = c => String(c || '').replace(/^HSR[\s:-]*/i, '').trim().toUpperCase();
 const isHsrCode = c => /^\d+\.\d+(?:\.\d+)*$/.test(normCode(c));
 const isMissingDbErr = err => {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code === '42P01' || code === 'PGRST205' || code === '42883' || code === 'PGRST202' ||
   /does not exist|could not find the (table|function)|schema cache/i.test(msg);
 };
 const normKind = k => {
  const s = String(k || '').trim();
  if (/^hsr/i.test(s)) return 'HSR';
  if (/machin|plant/i.test(s)) return 'Machinery';
  if (/labou?r/i.test(s)) return 'Labour';
  return 'Material';
 };
 const kindFromCode = (code, fallback = 'Material') => {
  const u = normCode(code);
  if (/^PM\d*/i.test(u)) return 'Machinery';
  if (/^(LB|JB)\d*/i.test(u)) return 'Labour';
  return normKind(fallback);
 };
 const lsKey = base => {
  const uid = (typeof sbSession !== 'undefined' && sbSession?.user?.id) ? sbSession.user.id : '';
  return (uid && typeof uKey === 'function') ? uKey(base, uid) : base;
 };

 function saveLocalState() {
  try {
   const obj = {};
   _ufMap.forEach((v, k) => { obj[k] = v; });
   localStorage.setItem(lsKey(LS_MAP_BASE), JSON.stringify(obj));
   localStorage.setItem(lsKey(LS_DIRTY_BASE), JSON.stringify([..._ufDirty]));
  } catch (_) {}
 }

 function loadLocalState() {
  _ufMap.clear();
  _ufDirty.clear();
  try {
   const raw = JSON.parse(localStorage.getItem(lsKey(LS_MAP_BASE)) || '{}');
   if (raw && typeof raw === 'object') {
    Object.entries(raw).forEach(([k, v]) => {
     if (v && typeof v === 'object') _ufMap.set(k.toUpperCase(), v);
    });
   }
   const dr = JSON.parse(localStorage.getItem(lsKey(LS_DIRTY_BASE)) || '[]');
   if (Array.isArray(dr)) dr.forEach(x => { if (x) _ufDirty.add(String(x).toUpperCase()); });
  } catch (_) {}
 }

 function mirrorPrefsFactors() {
  if (typeof PREFS !== 'object' || !PREFS) return;
  PREFS.userResFactors = PREFS.userResFactors || {};
  _ufMap.forEach((rec, k) => {
   if (rec._deleted) { delete PREFS.userResFactors[k]; return; }
   const base = Math.max(1e-6, +rec.base_qty || 1);
   const flat = (Array.isArray(rec.rows) ? rec.rows : []).filter(r => r && normKind(r.kind) !== 'HSR').map((r, i) => ({
    resId: r.code || r.resId || `cust_${k}_${i}`,
    name: r.name || r.code || 'Resource',
    type: normKind(r.kind || r.type),
    unit: r.unit || 'Unit',
    rate: +r.rate || 0,
    factor: +((+r.qty || 0) / base).toFixed(4)
   }));
   if (flat.length) PREFS.userResFactors[k] = flat;
  });
 }

 async function flushDirtyQueue() {
  if (_ufCloudMissing || !navigator.onLine) return;
  if (typeof sbClient === 'undefined' || !sbClient || !sbSession?.user?.id || !_ufDirty.size) return;
  const uid = sbSession.user.id;
  const keys = [..._ufDirty];
  for (const k of keys) {
   const rec = _ufMap.get(k);
   try {
    if (!rec || rec._deleted) {
     const { error } = await sbClient.from('user_resource_factors').delete().eq('user_id', uid).eq('item_key', k);
     if (error) { if (isMissingDbErr(error)) { _ufCloudMissing = true; return; } continue; }
     _ufMap.delete(k);
     _ufDirty.delete(k);
    } else {
     const rows = Array.isArray(rec.rows) ? rec.rows : [];
     const mCnt = rows.filter(r => normKind(r.kind) === 'Material').length;
     const lCnt = rows.filter(r => normKind(r.kind) === 'Labour').length;
     const pCnt = rows.filter(r => normKind(r.kind) === 'Machinery').length;
     const payload = {
      user_id: uid,
      item_key: k,
      is_ns: !!rec.is_ns,
      hsr_item_code: rec.is_ns ? '' : normCode(rec.hsr_item_code || k),
      description: String(rec.description || '').slice(0, 500),
      unit: String(rec.unit || 'Unit').slice(0, 40),
      base_qty: Math.max(0.0001, +rec.base_qty || 1),
      rows,
      mfd_count: mCnt,
      lfd_count: lCnt,
      pmfd_count: pCnt,
      share_community: rec.is_ns ? false : (rec.share_community !== false),
      status: 'active',
      updated_at: rec.updated_at || new Date().toISOString()
     };
     const { error } = await sbClient.from('user_resource_factors').upsert(payload, { onConflict: 'user_id,item_key' });
     if (error) { if (isMissingDbErr(error)) { _ufCloudMissing = true; return; } continue; }
     _ufDirty.delete(k);
    }
   } catch (_) {
    break;
   }
  }
  saveLocalState();
 }

 window.ensureUserFactorsLoaded = async (force = false) => {
  if (_ufLoaded && !force) return _ufMap;
  loadLocalState();
  // One-time migration from legacy PREFS.userResFactors
  if (!_ufMigrated && typeof PREFS === 'object' && PREFS?.userResFactors && typeof PREFS.userResFactors === 'object') {
   _ufMigrated = true;
   Object.entries(PREFS.userResFactors).forEach(([rawK, arr]) => {
    const k = String(rawK || '').trim().toUpperCase();
    if (!k || _ufMap.has(k) || !Array.isArray(arr) || !arr.length) return;
    const isNs = k.startsWith('NS|') || !isHsrCode(k);
    _ufMap.set(k, {
     item_key: k,
     is_ns: isNs,
     hsr_item_code: isNs ? '' : k,
     description: '',
     unit: arr[0]?.unit || 'Unit',
     base_qty: 1,
     rows: arr.map(r => ({
      code: r.resId || r.code || '',
      name: r.name || r.resId || 'Resource',
      kind: normKind(r.type || r.kind),
      unit: r.unit || 'Unit',
      qty: +r.factor || 0,
      rate: +r.rate || 0,
      isCustom: /^CUST_/i.test(String(r.resId || ''))
     })),
     share_community: !isNs,
     status: 'active',
     updated_at: new Date().toISOString()
    });
    _ufDirty.add(k);
   });
   if (_ufDirty.size) saveLocalState();
  }
  if (!_ufCloudMissing && typeof sbClient !== 'undefined' && sbClient && sbSession?.user?.id) {
   try {
    const { data, error } = await sbClient
     .from('user_resource_factors')
     .select('item_key,is_ns,hsr_item_code,description,unit,base_qty,rows,share_community,status,updated_at')
     .eq('user_id', sbSession.user.id)
     .limit(1000);
    if (error) {
     if (isMissingDbErr(error)) _ufCloudMissing = true;
    } else if (Array.isArray(data)) {
     data.forEach(row => {
      const k = String(row.item_key || '').trim().toUpperCase();
      if (!k || _ufDirty.has(k)) return;
      _ufMap.set(k, row);
     });
     saveLocalState();
     mirrorPrefsFactors();
    }
    flushDirtyQueue().catch(() => {});
   } catch (_) {}
  }
  _ufLoaded = true;
  return _ufMap;
 };

 window.getUserSavedFactor = key => {
  const k = String(key || '').trim().toUpperCase();
  if (!k) return null;
  const rec = _ufMap.get(k);
  if (rec && !rec._deleted && Array.isArray(rec.rows) && rec.rows.length) return rec;
  return null;
 };

 window.saveUserFactorRecord = ({ itemKey, isNs = false, hsrItemCode = '', description = '', unit = 'Unit', baseQty = 1, rows = [], shareCommunity = true }) => {
  const k = String(itemKey || '').trim().toUpperCase();
  if (!k) return null;
  const rec = {
   item_key: k,
   is_ns: !!isNs,
   hsr_item_code: isNs ? '' : normCode(hsrItemCode || k),
   description: String(description || ''),
   unit: String(unit || 'Unit'),
   base_qty: Math.max(0.0001, +baseQty || 1),
   rows: Array.isArray(rows) ? rows : [],
   share_community: isNs ? false : !!shareCommunity,
   status: 'active',
   updated_at: new Date().toISOString()
  };
  _ufMap.set(k, rec);
  _ufDirty.add(k);
  saveLocalState();
  mirrorPrefsFactors();
  if (typeof window.persistPrefsLocalAndCloud === 'function') window.persistPrefsLocalAndCloud(700);
  if (typeof scheduleCloudTask === 'function') scheduleCloudTask('cm_uf_sync', () => flushDirtyQueue(), 600);
  else setTimeout(() => flushDirtyQueue().catch(() => {}), 600);
  return rec;
 };

 window.deleteUserFactorRecord = itemKey => {
  const k = String(itemKey || '').trim().toUpperCase();
  if (!k) return;
  _ufMap.set(k, { item_key: k, _deleted: true, updated_at: new Date().toISOString() });
  _ufDirty.add(k);
  if (PREFS?.userResFactors) delete PREFS.userResFactors[k];
  saveLocalState();
  if (typeof window.persistPrefsLocalAndCloud === 'function') window.persistPrefsLocalAndCloud(700);
  if (typeof scheduleCloudTask === 'function') scheduleCloudTask('cm_uf_sync', () => flushDirtyQueue(), 600);
  else setTimeout(() => flushDirtyQueue().catch(() => {}), 600);
 };

 window.resetUserFactorsState = () => {
  _ufLoaded = false;
  _ufMigrated = false;
  _ufMap.clear();
  _ufDirty.clear();
  _commCache.clear();
  _ufCloudMissing = false;
  _commRpcMissing = false;
 };

 window.addEventListener('online', () => {
  if (_ufDirty.size) flushDirtyQueue().catch(() => {});
 });

 // ==================== Community Consensus Client ====================
 window.isCommunityConsensusAutoEligible = entry => {
  return !!(
   entry &&
   (+entry.contributor_count || 0) >= 2 &&
   (+entry.flag_count || 0) < 2 &&
   Array.isArray(entry.consensus_rows) &&
   entry.consensus_rows.length > 0
  );
 };

 window.fetchCommunityHsrFactors = async (codes = [], opts = {}) => {
  const out = new Map();
  if (_commRpcMissing || typeof sbClient === 'undefined' || !sbClient || !sbSession?.user) return out;
  const uniq = [...new Set((Array.isArray(codes) ? codes : []).map(normCode).filter(isHsrCode))];
  const enableCap = !!opts.enableOutlierCap; // Strictly OFF by default!
  const missing = opts.force ? uniq : uniq.filter(c => !_commCache.has(c));
  if (missing.length) {
   try {
    const { data, error } = await sbClient.rpc('get_community_hsr_factors', {
     p_codes: missing,
     p_enable_outlier_cap: enableCap
    });
    if (error) {
     if (isMissingDbErr(error)) _commRpcMissing = true;
    } else {
     // Cache negative results too so repeated opens stay instant
     missing.forEach(c => _commCache.set(c, null));
     (Array.isArray(data) ? data : []).forEach(row => {
      const k = normCode(row.hsr_item_code);
      if (k) _commCache.set(k, row);
     });
    }
   } catch (_) {}
  }
  uniq.forEach(c => {
   const v = _commCache.get(c);
   if (v) out.set(c, v);
  });
  return out;
 };

 window.getCachedCommunityFactor = code => _commCache.get(normCode(code)) || null;

 window.flagCommunityHsrFactor = async (hsrCode, reason = 'Inaccurate factors') => {
  const code = normCode(hsrCode);
  if (!code) return null;
  if (_commRpcMissing || typeof sbClient === 'undefined' || !sbClient || !sbSession?.user) {
   if (typeof toast === 'function') toast('Unable to submit flag while offline.');
   return null;
  }
  try {
   const { data, error } = await sbClient.rpc('flag_community_hsr_factor', { p_hsr_code: code, p_reason: reason });
   if (error) {
    if (isMissingDbErr(error)) _commRpcMissing = true;
    if (typeof toast === 'function') toast('Unable to record flag right now.');
    return null;
   }
   const cur = _commCache.get(code);
   if (cur && data) cur.flag_count = data.flag_count ?? ((+cur.flag_count || 0) + 1);
   if (typeof toast === 'function') {
    toast(data?.auto_paused
     ? `Flagged ${code} — paused for Admin review`
     : `Flag recorded for ${code} — thank you!`);
   }
   return data;
  } catch (_) {
   return null;
  }
 };

 // ==================== <15s 3-Group Quick Factor Builder ====================
 let qfbState = null; // { rKey, profileKey, item, isNs, code, desc, unit, baseQty, itemRate, itemQtyVal, rows, resPool, aorSheetsMap, recipeMap, communityEntry, onSaved, canSaveProject }
 let qfbDropEl = null, qfbDropInp = null, qfbDropOpts = [], qfbDropKbIdx = -1, qfbDropPickFn = null;

 const getCatPool = kind => {
  const target = normKind(kind), seen = new Set(), out = [];
  const push = x => {
   if (!x || !(x.name || x.desc)) return;
   const nm = String(x.name || x.desc).trim();
   const k = kindFromCode(x.id || x.code, x.type || x.kind);
   if (k !== target) return;
   const dk = `${normCode(x.id || x.code)}|${nm.toLowerCase()}`;
   if (seen.has(dk)) return;
   seen.add(dk);
   out.push({ id: normCode(x.id || x.code), name: nm, kind: target, unit: x.unit || 'Unit', rate: +x.rate || 0, custom: !!x.custom });
  };
  if (typeof getCustomResCatalog === 'function') getCustomResCatalog().forEach(push);
  (qfbState?.resPool || []).forEach(push);
  if (window.RES_CATALOG_MAP instanceof Map) window.RES_CATALOG_MAP.forEach(push);
  return out;
 };

 function getQfbDrop() {
  if (!qfbDropEl) {
   qfbDropEl = document.createElement('div');
   qfbDropEl.id = 'qfbAcDrop';
   qfbDropEl.className = 'cres-drop';
   qfbDropEl.style.display = 'none';
   qfbDropEl.setAttribute('role', 'listbox');
   document.body.appendChild(qfbDropEl);
   qfbDropEl.addEventListener('mousedown', e => {
    const b = e.target.closest('[data-qfbopt]');
    if (!b || typeof qfbDropPickFn !== 'function') return;
    e.preventDefault();
    qfbDropPickFn(+b.dataset.qfbopt);
   });
  }
  return qfbDropEl;
 }

 function hideQfbDrop() {
  if (qfbDropEl) qfbDropEl.style.display = 'none';
  qfbDropInp = null; qfbDropOpts = []; qfbDropKbIdx = -1; qfbDropPickFn = null;
 }

 function posQfbDrop(inp) {
  const drop = getQfbDrop();
  const r = inp.getBoundingClientRect();
  const w = Math.max(290, Math.min(480, Math.round(r.width + 60)));
  const left = Math.min(window.innerWidth - w - 8, Math.max(8, Math.round(r.left)));
  const below = window.innerHeight - r.bottom - 10;
  drop.style.width = `${w}px`;
  drop.style.left = `${left}px`;
  if (below < 170 && r.top > below) {
   drop.style.top = 'auto'; drop.style.bottom = `${Math.round(window.innerHeight - r.top + 4)}px`; drop.style.maxHeight = `${Math.max(120, Math.min(250, r.top - 14))}px`;
  } else {
   drop.style.bottom = 'auto'; drop.style.top = `${Math.round(r.bottom + 4)}px`; drop.style.maxHeight = `${Math.max(120, Math.min(250, below))}px`;
  }
 }

 function openResAc(inp, kind, pickCb) {
  const raw = String(inp.value || '').trim();
  const q = raw.toLowerCase();
  const pool = getCatPool(kind);
  const matched = (q ? pool.filter(x => `${x.id} ${x.name} ${x.unit}`.toLowerCase().includes(q)) : pool).slice(0, 35);
  const exact = raw && pool.some(x => x.name.toLowerCase() === q || (x.id && x.id.toLowerCase() === q));
  const opts = [];
  if (raw && !exact) opts.push({ create: true, name: raw, kind, unit: 'Unit', rate: 0 });
  matched.forEach(m => opts.push({ create: false, ...m }));
  qfbDropInp = inp; qfbDropOpts = opts; qfbDropKbIdx = opts.length ? 0 : -1;
  qfbDropPickFn = idx => {
   const o = qfbDropOpts[idx]; if (!o) { hideQfbDrop(); return; }
   hideQfbDrop();
   pickCb(o);
  };
  const drop = getQfbDrop();
  const grpLbl = kind === 'Machinery' ? 'Plant & Machinery' : kind;
  drop.innerHTML = opts.length
   ? opts.map((o, i) => o.create
     ? `<button type="button" class="cres-opt is-create${i === qfbDropKbIdx ? ' is-active' : ''}" data-qfbopt="${i}"><span>+ Create "${esc(o.name)}" under ${esc(grpLbl)}</span><span class="pill pill-green" style="font-size:9px;padding:0 5px;">NEW</span></button>`
     : `<button type="button" class="cres-opt${i === qfbDropKbIdx ? ' is-active' : ''}" data-qfbopt="${i}"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${o.custom ? '<span class="pill pill-amber" style="font-size:8.5px;padding:0 4px;margin-right:4px;">MY</span>' : (o.id ? `<span class="mono" style="font-size:10px;color:var(--primary);margin-right:5px;">${esc(o.id)}</span>` : '')}${esc(o.name)}</span><span class="mu mono" style="font-size:10.5px;white-space:nowrap;">₹${f2(o.rate)}/${esc(o.unit)}</span></button>`
    ).join('')
   : `<div class="mu" style="padding:8px 10px;font-size:11.5px;">Type a name to create a new ${esc(grpLbl)} resource.</div>`;
  posQfbDrop(inp);
  drop.style.display = 'block';
 }

 function openSubHsrAc(inp, pickCb) {
  const q = String(inp.value || '').trim().toLowerCase();
  const items = [];
  const seen = new Set();
  const aorMap = qfbState?.aorSheetsMap;
  if (aorMap instanceof Map) {
   aorMap.forEach((sh, code) => {
    const cu = normCode(code);
    if (!cu || cu === qfbState.code || seen.has(cu)) return;
    const desc = String(sh.description || '');
    if (q && !`${cu} ${desc}`.toLowerCase().includes(q)) return;
    seen.add(cu);
    items.push({ code: cu, name: desc || cu, unit: sh.unit || 'Unit', verified: true });
   });
  }
  const recMap = qfbState?.recipeMap;
  if (recMap instanceof Map && items.length < 30) {
   recMap.forEach((arr, code) => {
    const cu = normCode(code);
    if (!cu || cu === qfbState.code || seen.has(cu) || !arr?.length) return;
    if (q && !cu.toLowerCase().includes(q)) return;
    seen.add(cu);
    items.push({ code: cu, name: `HSR ${cu} (${arr.length} resources)`, unit: 'Unit', verified: false });
   });
  }
  const list = items.slice(0, 28);
  qfbDropInp = inp; qfbDropOpts = list; qfbDropKbIdx = list.length ? 0 : -1;
  qfbDropPickFn = idx => {
   const o = qfbDropOpts[idx]; if (!o) { hideQfbDrop(); return; }
   hideQfbDrop();
   pickCb(o);
  };
  const drop = getQfbDrop();
  drop.innerHTML = list.length
   ? list.map((o, i) => `<button type="button" class="cres-opt${i === qfbDropKbIdx ? ' is-active' : ''}" data-qfbopt="${i}"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><span class="mono" style="font-size:10.5px;color:var(--primary);margin-right:6px;font-weight:700;">${esc(o.code)}</span>${esc(o.name.slice(0, 82))}</span><span class="pill ${o.verified ? 'pill-green' : 'pill-gray'}" style="font-size:9px;padding:0 5px;flex-shrink:0;">${o.verified ? 'Verified' : 'Standard'}</span></button>`).join('')
   : '<div class="mu" style="padding:8px 10px;font-size:11.5px;">No matching analyzed sub-items found.</div>';
  posQfbDrop(inp);
  drop.style.display = 'block';
 }

 function expandRowsForPreview(rows, baseQty) {
  const base = Math.max(1e-6, +baseQty || 1);
  const out = [];
  const aorMap = qfbState?.aorSheetsMap;
  const recMap = qfbState?.recipeMap;
  rows.forEach(r => {
   const k = normKind(r.kind);
   const q = +r.qty || 0;
   if (q <= 0) return;
   if (k === 'HSR') {
    const sc = normCode(r.code);
    const scale = q / base;
    if (aorMap instanceof Map && aorMap.has(sc) && typeof window.resolveAorFactorsTree === 'function') {
     (window.resolveAorFactorsTree(sc, aorMap, scale) || []).forEach(ch => {
      out.push({ code: ch.resId, name: ch.name || ch.resId, kind: kindFromCode(ch.resId, ch.kind), unit: ch.unit || 'Unit', rate: +ch.rate || 0, factor: +ch.factor || 0 });
     });
    } else if (recMap instanceof Map && recMap.has(sc.toLowerCase())) {
     (recMap.get(sc.toLowerCase()) || []).forEach(ch => {
      const cat = window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP.get(normCode(ch.resId)) : null;
      out.push({ code: ch.resId, name: cat?.name || ch.resId, kind: kindFromCode(ch.resId, cat?.kind), unit: cat?.unit || 'Unit', rate: +(cat?.rate || 0), factor: (+ch.factor || 0) * scale });
     });
    }
   } else {
    out.push({ code: r.code || '', name: r.name || r.code || 'Resource', kind: k, unit: r.unit || 'Unit', rate: +r.rate || 0, factor: q / base });
   }
  });
  return out;
 }

 function getSiblingSuggestions() {
  if (!qfbState || qfbState.isNs || !isHsrCode(qfbState.code)) return [];
  const parts = qfbState.code.split('.');
  const pfx = parts.length >= 3 ? parts.slice(0, -1).join('.') + '.' : (parts[0] + '.');
  const seen = new Set();
  const out = [];
  const push = (code, src, rows) => {
   const cu = normCode(code);
   if (!cu || cu === qfbState.code || !cu.startsWith(pfx) || seen.has(cu) || !Array.isArray(rows) || !rows.length) return;
   seen.add(cu);
   out.push({ code: cu, src, count: rows.length, rows });
  };
  _ufMap.forEach((v, k) => { if (!v.is_ns && !v._deleted) push(k, 'My Factors', v.rows); });
  if (qfbState.aorSheetsMap instanceof Map) {
   qfbState.aorSheetsMap.forEach((sh, k) => {
    if (normCode(k).startsWith(pfx) && Array.isArray(sh.rows) && sh.rows.length) push(k, 'Verified', sh.rows);
   });
  }
  return out.slice(0, 4);
 }

 function renderAssistStrip() {
  const strip = $('cresAssistStrip'); if (!strip || !qfbState) return;
  const chips = [];
  // Community draft chip
  const ce = qfbState.communityEntry;
  if (ce && Array.isArray(ce.consensus_rows) && ce.consensus_rows.length) {
   const cnt = +ce.contributor_count || 1;
   chips.push(`<button type="button" class="fe-suggest-chip is-eval" data-qfb-comm="1" title="Load anonymized community factors and tweak">Community (${cnt} ${cnt === 1 ? 'draft' : 'engineers'})</button>`);
  }
  // Sibling suggestions
  getSiblingSuggestions().forEach(s => {
   chips.push(`<button type="button" class="fe-suggest-chip" data-qfb-sib="${esc(s.code)}" title="Clone from ${esc(s.code)} (${esc(s.src)})">Similar ${esc(s.code)}</button>`);
  });
  // Unit-aware Haryana PWD templates
  const u = String(qfbState.unit || '').trim();
  const tpls = (Array.isArray(window.CM_PWD_FACTOR_TEMPLATES) ? window.CM_PWD_FACTOR_TEMPLATES : []).filter(t => !u || t.unitMatch.test(u));
  (tpls.length ? tpls : (window.CM_PWD_FACTOR_TEMPLATES || []).slice(0, 3)).slice(0, 5).forEach(t => {
   chips.push(`<button type="button" class="cres-preset-btn" data-qfb-tpl="${esc(t.id)}" title="Apply ${esc(t.label)} starter recipe">${esc(t.label)}</button>`);
  });
  // Quick Direct / Cost Splits (great for NS items)
  chips.push(`<button type="button" class="cres-preset-btn" data-qfb-split="direct">1.000 Direct</button>`);
  chips.push(`<button type="button" class="cres-preset-btn" data-qfb-split="70_30">70/30 M/L</button>`);
  chips.push(`<button type="button" class="cres-preset-btn" data-qfb-split="60_40">60/40 M/L</button>`);
  strip.innerHTML = `<span class="fe-suggest-lbl">Quick Start:</span>${chips.join('')}`;
 }

 function updateFooterTotals() {
  if (!qfbState) return;
  const flat = expandRowsForPreview(qfbState.rows, qfbState.baseQty);
  let totCost = 0, m = 0, l = 0, p = 0;
  const impactMap = new Map();
  const itemQty = +qfbState.itemQtyVal || 0;
  flat.forEach(r => {
   totCost += r.factor * r.rate;
   if (r.kind === 'Machinery') p++; else if (r.kind === 'Labour') l++; else m++;
   if (itemQty > 0) {
    const key = r.code || r.name;
    const prev = impactMap.get(key) || { name: r.name, unit: r.unit, qty: 0 };
    prev.qty += r.factor * itemQty;
    impactMap.set(key, prev);
   }
  });
  if ($('cresCountsPill')) $('cresCountsPill').textContent = `M:${m} · L:${l} · P:${p}`;
  if ($('cresSumPill')) {
   const cmp = qfbState.itemRate > 0 ? ` (Item ₹${f2(qfbState.itemRate)})` : '';
   $('cresSumPill').textContent = `Cost / ${qfbState.unit}: ₹${f2(totCost)}${cmp}`;
  }
  const impEl = $('cresImpactPreview');
  if (impEl) {
   const top = [...impactMap.values()].filter(x => x.qty > 0).sort((a, b) => b.qty - a.qty).slice(0, 3);
   impEl.textContent = top.length
    ? 'Project impact: ' + top.map(x => `+${f2(x.qty)} ${x.unit} ${x.name.split('(')[0].trim().slice(0, 22)}`).join(' · ')
    : (itemQty > 0 ? 'Add rows to preview project impact.' : 'Live factors divide automatically by Base Qty.');
  }
 }

 function updateRowFactorsInPlace() {
  if (!qfbState) return;
  const base = Math.max(1e-6, +qfbState.baseQty || 1);
  qfbState.rows.forEach((r, idx) => {
   const fEl = document.querySelector(`[data-qfbfac="${idx}"]`);
   if (fEl) {
    const fVal = (+r.qty || 0) / base;
    fEl.textContent = normKind(r.kind) === 'HSR' ? `Exp ×${fVal.toFixed(4)}` : fVal.toFixed(4);
   }
   const aEl = document.querySelector(`[data-qfbamt="${idx}"]`);
   if (aEl) aEl.textContent = `₹${f2(((+r.qty || 0) / base) * (+r.rate || 0))}`;
  });
  updateFooterTotals();
 }

 function renderGroups() {
  const wrap = $('cresGroupsWrap'); if (!wrap || !qfbState) return;
  const base = Math.max(1e-6, +qfbState.baseQty || 1);
  const groups = [
   { kind: 'Material', title: 'Materials', cls: 'is-mat', ph: 'Search or type new material (e.g. Cement, Sand, Brick)...' },
   { kind: 'Labour', title: 'Labour (Skilled & Unskilled)', cls: 'is-lab', ph: 'Search or type new labour (e.g. Mason, Beldar, Painter)...' },
   { kind: 'Machinery', title: 'Plant & Machinery', cls: 'is-mach', ph: 'Search or type new machinery (e.g. Mixer, Vibrator)...' }
  ];
  wrap.innerHTML = groups.map(g => {
   const rowsIdx = qfbState.rows.map((r, i) => ({ r, i })).filter(({ r }) => normKind(r.kind) === g.kind);
   const body = rowsIdx.map(({ r, i }) => {
    const fVal = (+r.qty || 0) / base;
    const amt = fVal * (+r.rate || 0);
    return `<tr data-qfbrow="${i}">
     <td data-lbl="Resource"><div style="font-weight:600;font-size:12px;">${esc(r.name || r.code)}</div>${r.code && !/^CUST_/i.test(r.code) ? `<div class="mu mono" style="font-size:10px;">${esc(r.code)}</div>` : ''}</td>
     <td class="r" data-lbl="Qty"><input type="number" step="any" inputmode="decimal" class="mono no-spin qfb-qty-inp" data-qfbidx="${i}" data-qfbfld="qty" value="${esc(r.qty)}"></td>
     <td class="c mu" data-lbl="Unit" style="font-size:11px;">${esc(r.unit || 'Unit')}</td>
     <td class="r mono" data-lbl="Factor" data-qfbfac="${i}" style="font-weight:700;color:var(--primary);">${fVal.toFixed(4)}</td>
     <td class="r" data-lbl="Rate"><input type="number" step="0.01" inputmode="decimal" class="mono no-spin qfb-rate-inp" data-qfbidx="${i}" data-qfbfld="rate" value="${esc(r.rate || 0)}"></td>
     <td class="r mono" data-lbl="Amt" data-qfbamt="${i}" style="font-size:11.5px;">₹${f2(amt)}</td>
     <td class="c"><button type="button" class="qfb-del-btn" data-qfbdel="${i}" title="Remove row">×</button></td>
    </tr>`;
   }).join('');
   return `<div class="qfb-grp ${g.cls}">
    <div class="qfb-grp-hdr">
     <span>${g.title}</span>
     <span class="pill pill-gray mono" style="font-size:10px;padding:0 6px;">${rowsIdx.length}</span>
    </div>
    <div class="qfb-add-row" data-qfbaddgrp="${g.kind}">
     <input type="text" class="qfb-add-inp" data-qfbsearch="${g.kind}" placeholder="${g.ph}" autocomplete="off">
     <input type="number" step="any" inputmode="decimal" class="mono no-spin qfb-add-qty" data-qfbaddqty="${g.kind}" placeholder="Qty" value="1">
     <input type="text" class="qfb-add-unit" data-qfbaddunit="${g.kind}" placeholder="Unit" value="Unit">
     <button type="button" class="btn btn-soft btn-sm qfb-add-btn" data-qfbaddbtn="${g.kind}">+ Add</button>
    </div>
    ${body ? `<table class="meas-table qfb-tbl"><thead><tr><th>Resource</th><th class="r" style="width:82px;">Qty (Base)</th><th class="c" style="width:66px;">Unit</th><th class="r" style="width:84px;">Factor / 1</th><th class="r" style="width:84px;">Rate (₹)</th><th class="r" style="width:80px;">Amt (₹)</th><th style="width:28px;"></th></tr></thead><tbody>${body}</tbody></table>` : ''}
   </div>`;
  }).join('');

  // Render Sub-Item (HSR) expander rows
  const subRows = qfbState.rows.map((r, i) => ({ r, i })).filter(({ r }) => normKind(r.kind) === 'HSR');
  const subBody = $('cresSubRowsBody');
  if (subBody) {
   subBody.innerHTML = subRows.map(({ r, i }) => {
    const fVal = (+r.qty || 0) / base;
    const ch = expandRowsForPreview([r], base);
    const chHtml = ch.map(c => `<tr class="fe-sub-res-row"><td style="padding-left:18px;"><span class="fe-sub-branch">↳</span>${esc(c.name)}</td><td class="r mu">—</td><td class="c mu">${esc(c.unit)}</td><td class="r mono">${c.factor.toFixed(4)}</td><td class="r mu">—</td><td class="r mono">₹${f2(c.factor * c.rate)}</td><td></td></tr>`).join('');
    return `<tr>
     <td><b class="mono">${esc(r.code)}</b> ${esc(String(r.name || '').slice(0, 62))}</td>
     <td class="r"><input type="number" step="any" inputmode="decimal" class="mono no-spin qfb-qty-inp" data-qfbidx="${i}" data-qfbfld="qty" value="${esc(r.qty)}"></td>
     <td class="c mu">${esc(r.unit || 'Unit')}</td>
     <td class="r mono" data-qfbfac="${i}">Exp ×${fVal.toFixed(4)}</td>
     <td class="r mu">—</td><td class="r mu">—</td>
     <td class="c"><button type="button" class="qfb-del-btn" data-qfbdel="${i}">×</button></td>
    </tr>${chHtml}`;
   }).join('');
  }
  updateFooterTotals();
 }

 function bindModalOnce() {
  if (window._qfbBound) return;
  window._qfbBound = true;

  const pendingPick = {}; // kind -> picked object

  $('cresDescBar')?.addEventListener('click', () => {
   const full = $('cresDescFull'), ic = $('cresDescIc');
   if (!full) return;
   const open = full.style.display !== 'block';
   full.style.display = open ? 'block' : 'none';
   if (ic) ic.textContent = open ? 'expand_less' : 'expand_more';
  });

  $('cresBaseQty')?.addEventListener('input', () => {
   if (!qfbState) return;
   qfbState.baseQty = Math.max(0.0001, parseFloat($('cresBaseQty').value) || 1);
   updateRowFactorsInPlace();
  });

  $('customResModal')?.addEventListener('click', e => {
   const bChip = e.target.closest('[data-cresbase]');
   if (bChip && qfbState) {
    const v = Math.max(1, parseFloat(bChip.dataset.cresbase) || 1);
    qfbState.baseQty = v;
    if ($('cresBaseQty')) $('cresBaseQty').value = v;
    updateRowFactorsInPlace();
    return;
   }
   const tplBtn = e.target.closest('[data-qfb-tpl]');
   if (tplBtn && qfbState) {
    const tpl = (window.CM_PWD_FACTOR_TEMPLATES || []).find(t => t.id === tplBtn.dataset.qfbTpl);
    if (!tpl) return;
    qfbState.baseQty = tpl.baseQty || 1;
    if ($('cresBaseQty')) $('cresBaseQty').value = qfbState.baseQty;
    const cm = window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP : new Map();
    qfbState.rows = tpl.rows.map(r => {
     const cat = cm.get(normCode(r.code));
     return { code: r.code, name: cat?.name || r.name, kind: kindFromCode(r.code, r.kind), unit: cat?.unit || r.unit, qty: +r.qty, rate: +(cat?.rate || 0), isCustom: false };
    });
    renderGroups();
    toast(`Loaded ${tpl.label} starter recipe — tweak & Save!`);
    return;
   }
   const sibBtn = e.target.closest('[data-qfb-sib]');
   if (sibBtn && qfbState) {
    const s = getSiblingSuggestions().find(x => x.code === sibBtn.dataset.qfbSib);
    if (!s) return;
    qfbState.rows = s.rows.map(r => ({ code: normCode(r.code || r.resId), name: r.name || r.code || r.resId, kind: normKind(r.kind || r.type), unit: r.unit || 'Unit', qty: +(r.qty ?? r.factor ?? 0), rate: +r.rate || 0, isCustom: !!r.isCustom }));
    renderGroups();
    toast(`Cloned from ${s.code} — tweak quantities & Save!`);
    return;
   }
   if (e.target.closest('[data-qfb-comm]') && qfbState?.communityEntry?.consensus_rows) {
    qfbState.baseQty = 1;
    if ($('cresBaseQty')) $('cresBaseQty').value = 1;
    qfbState.rows = qfbState.communityEntry.consensus_rows.map(r => ({
     code: normCode(r.code || r.resId), name: r.name || r.code, kind: kindFromCode(r.code, r.kind || r.type),
     unit: r.unit || 'Unit', qty: +(r.factor ?? r.qty ?? 0), rate: +r.rate || 0, isCustom: false
    }));
    renderGroups();
    toast('Loaded community draft — tweak & Save!');
    return;
   }
   const spBtn = e.target.closest('[data-qfb-split]');
   if (spBtn && qfbState) {
    const m = spBtn.dataset.qfbSplit;
    const base = String(qfbState.desc || qfbState.code || 'Item').slice(0, 46);
    const rt = +qfbState.itemRate || 0, u = qfbState.unit || 'Unit';
    qfbState.baseQty = 1;
    if ($('cresBaseQty')) $('cresBaseQty').value = 1;
    if (m === 'direct') qfbState.rows = [{ code: `CUST_${qfbState.rKey}_0`, name: base, kind: 'Material', unit: u, qty: 1, rate: rt, isCustom: true }];
    else if (m === '70_30') qfbState.rows = [
     { code: `CUST_${qfbState.rKey}_M`, name: `${base} (Material)`, kind: 'Material', unit: u, qty: 1, rate: +(rt * 0.7).toFixed(2), isCustom: true },
     { code: `CUST_${qfbState.rKey}_L`, name: `${base} (Labour)`, kind: 'Labour', unit: u, qty: 1, rate: +(rt * 0.3).toFixed(2), isCustom: true }
    ];
    else if (m === '60_40') qfbState.rows = [
     { code: `CUST_${qfbState.rKey}_M`, name: `${base} (Material)`, kind: 'Material', unit: u, qty: 1, rate: +(rt * 0.6).toFixed(2), isCustom: true },
     { code: `CUST_${qfbState.rKey}_L`, name: `${base} (Labour)`, kind: 'Labour', unit: u, qty: 1, rate: +(rt * 0.4).toFixed(2), isCustom: true }
    ];
    renderGroups();
    return;
   }
   const delBtn = e.target.closest('[data-qfbdel]');
   if (delBtn && qfbState) {
    qfbState.rows.splice(+delBtn.dataset.qfbdel, 1);
    renderGroups();
    return;
   }
   const addBtn = e.target.closest('[data-qfbaddbtn]');
   if (addBtn && qfbState) {
    const kind = addBtn.dataset.qfbaddbtn;
    const sInp = document.querySelector(`[data-qfbsearch="${kind}"]`);
    const qInp = document.querySelector(`[data-qfbaddqty="${kind}"]`);
    const uInp = document.querySelector(`[data-qfbaddunit="${kind}"]`);
    const nm = String(sInp?.value || '').trim();
    const qty = Math.max(0.0001, parseFloat(qInp?.value) || 1);
    const unit = String(uInp?.value || 'Unit').trim() || 'Unit';
    let pick = pendingPick[kind];
    if (!pick && nm) {
     const hits = getCatPool(kind).filter(x => `${x.id} ${x.name}`.toLowerCase().includes(nm.toLowerCase()));
     pick = hits[0] || { create: true, name: nm, kind, unit, rate: 0 };
    }
    if (!pick) { sInp?.focus(); return; }
    if (pick.create && typeof saveCustomResToCatalog === 'function') {
     const saved = saveCustomResToCatalog({ name: pick.name, type: kind === 'Machinery' ? 'Plant & Machinery' : kind, unit, rate: +pick.rate || 0 });
     qfbState.rows.push({ code: saved.id, name: saved.name, kind, unit: saved.unit, qty, rate: +saved.rate || 0, isCustom: true });
    } else {
     qfbState.rows.push({ code: pick.id || pick.code || '', name: pick.name, kind, unit: pick.unit || unit, qty, rate: +pick.rate || 0, isCustom: !!pick.custom });
    }
    delete pendingPick[kind];
    renderGroups();
    setTimeout(() => document.querySelector(`[data-qfbsearch="${kind}"]`)?.focus(), 10);
   }
  });

  // Inline live updates (zero focus loss!)
  $('cresGroupsWrap')?.addEventListener('input', e => {
   const sInp = e.target.closest?.('[data-qfbsearch]');
   if (sInp) {
    const kind = sInp.dataset.qfbsearch;
    delete pendingPick[kind];
    openResAc(sInp, kind, o => {
     pendingPick[kind] = o;
     sInp.value = o.name;
     const uEl = document.querySelector(`[data-qfbaddunit="${kind}"]`);
     if (uEl) uEl.value = o.unit || 'Unit';
     document.querySelector(`[data-qfbaddqty="${kind}"]`)?.focus();
     document.querySelector(`[data-qfbaddqty="${kind}"]`)?.select?.();
    });
    return;
   }
   const idx = e.target.dataset?.qfbidx, fld = e.target.dataset?.qfbfld;
   if (idx !== undefined && fld && qfbState?.rows[+idx]) {
    qfbState.rows[+idx][fld] = parseFloat(e.target.value) || 0;
    updateRowFactorsInPlace();
   }
  });
  $('cresGroupsWrap')?.addEventListener('focusin', e => {
   const sInp = e.target.closest?.('[data-qfbsearch]');
   if (sInp) {
    const kind = sInp.dataset.qfbsearch;
    openResAc(sInp, kind, o => {
     pendingPick[kind] = o;
     sInp.value = o.name;
     const uEl = document.querySelector(`[data-qfbaddunit="${kind}"]`);
     if (uEl) uEl.value = o.unit || 'Unit';
     document.querySelector(`[data-qfbaddqty="${kind}"]`)?.focus();
     document.querySelector(`[data-qfbaddqty="${kind}"]`)?.select?.();
    });
   }
  });
  $('cresSubBox')?.addEventListener('input', e => {
   const sInp = e.target.closest?.('#cresSubSearch');
   if (sInp) {
    openSubHsrAc(sInp, o => {
     if (!qfbState) return;
     const q = Math.max(0.0001, parseFloat($('cresSubQty')?.value) || 1);
     qfbState.rows.push({ code: o.code, name: o.name, kind: 'HSR', unit: o.unit || 'Unit', qty: q, rate: 0, isCustom: false });
     sInp.value = '';
     renderGroups();
    });
    return;
   }
   const idx = e.target.dataset?.qfbidx, fld = e.target.dataset?.qfbfld;
   if (idx !== undefined && fld && qfbState?.rows[+idx]) {
    qfbState.rows[+idx][fld] = parseFloat(e.target.value) || 0;
    renderGroups();
   }
  });
  $('cresSubToggleBtn')?.addEventListener('click', () => {
   const box = $('cresSubBox'); if (!box) return;
   const open = box.style.display !== 'block';
   box.style.display = open ? 'block' : 'none';
   if (open) setTimeout(() => $('cresSubSearch')?.focus(), 20);
  });

  // Keyboard navigation for autocomplete dropdown & Enter-to-add
  document.addEventListener('keydown', e => {
   if (qfbDropInp && e.target === qfbDropInp && qfbDropEl?.style.display === 'block') {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
     if (!qfbDropOpts.length) return;
     e.preventDefault();
     qfbDropKbIdx = e.key === 'ArrowDown' ? (qfbDropKbIdx + 1) % qfbDropOpts.length : (qfbDropKbIdx <= 0 ? qfbDropOpts.length - 1 : qfbDropKbIdx - 1);
     qfbDropEl.querySelectorAll('[data-qfbopt]').forEach((b, i) => { b.classList.toggle('is-active', i === qfbDropKbIdx); if (i === qfbDropKbIdx) b.scrollIntoView({ block: 'nearest' }); });
     return;
    }
    if (e.key === 'Enter') {
     if (qfbDropKbIdx >= 0 && qfbDropOpts[qfbDropKbIdx] && typeof qfbDropPickFn === 'function') {
      e.preventDefault();
      qfbDropPickFn(qfbDropKbIdx);
     }
     return;
    }
    if (e.key === 'Escape') { hideQfbDrop(); return; }
   }
   if (e.key === 'Enter' && e.target?.dataset?.qfbaddqty) {
    e.preventDefault();
    const kind = e.target.dataset.qfbaddqty;
    document.querySelector(`[data-qfbaddbtn="${kind}"]`)?.click();
   }
  });
  document.addEventListener('click', e => {
   if (qfbDropEl && qfbDropEl.style.display === 'block' && e.target !== qfbDropInp && !qfbDropEl.contains(e.target)) hideQfbDrop();
  });

  // Clear & Save
  $('btnCresClear')?.addEventListener('click', () => {
   if (!qfbState) return;
   const p = qfbState.canSaveProject && typeof curProj === 'function' ? curProj() : null;
   if (p?.estimate?.customResRecipes) delete p.estimate.customResRecipes[qfbState.rKey];
   window.deleteUserFactorRecord(qfbState.profileKey);
   if (p && typeof saveProjectsLocal === 'function') saveProjectsLocal();
   hideQfbDrop();
   $('customResModal')?.classList.remove('open');
   if (typeof toast === 'function') toast('Removed custom resource breakdown');
   if (typeof qfbState.onSaved === 'function') qfbState.onSaved();
  });

  $('btnCresSave')?.addEventListener('click', () => {
   if (!qfbState) return;
   const validRaw = qfbState.rows.filter(r => String(r.name || r.code || '').trim() && (+r.qty > 0));
   const flat = expandRowsForPreview(validRaw, qfbState.baseQty).map((r, i) => ({
    resId: r.code || `cust_${qfbState.rKey}_${i}`,
    name: r.name || r.code || 'Resource',
    type: r.kind,
    unit: r.unit || 'Unit',
    rate: +r.rate || 0,
    factor: +(+r.factor || 0).toFixed(4)
   }));
   const p = qfbState.canSaveProject && typeof curProj === 'function' ? curProj() : null;
   if (p?.estimate) {
    p.estimate.customResRecipes = p.estimate.customResRecipes || {};
    if (flat.length) p.estimate.customResRecipes[qfbState.rKey] = flat;
    else delete p.estimate.customResRecipes[qfbState.rKey];
    if (typeof saveProjectsLocal === 'function') saveProjectsLocal();
   }
   const saveProfile = !!$('cresSaveToProfile')?.checked;
   const shareComm = !qfbState.isNs && !!$('cresShareComm')?.checked;
   if (saveProfile && qfbState.profileKey) {
    if (validRaw.length) {
     window.saveUserFactorRecord({
      itemKey: qfbState.profileKey,
      isNs: qfbState.isNs,
      hsrItemCode: qfbState.code,
      description: qfbState.desc,
      unit: qfbState.unit,
      baseQty: qfbState.baseQty,
      rows: validRaw,
      shareCommunity: shareComm
     });
    } else {
     window.deleteUserFactorRecord(qfbState.profileKey);
    }
   }
   hideQfbDrop();
   $('customResModal')?.classList.remove('open');
   if (typeof toast === 'function') {
    toast(`Saved ${flat.length} factor(s)${saveProfile ? ' to My Factors' : ''}${shareComm && saveProfile ? ' (shared anonymously)' : ''}!`);
   }
   if (typeof qfbState.onSaved === 'function') qfbState.onSaved();
  });
 }

 window.openQuickFactorBuilder = async opts => {
  bindModalOnce();
  if (typeof window.ensureUserFactorsLoaded === 'function') await window.ensureUserFactorsLoaded(false);
  if (typeof window.ensureResCatalogLoaded === 'function') window.ensureResCatalogLoaded().catch(() => {});
  const it = opts.it || {};
  const isNs = !!it.isNs;
  const code = isNs ? String(it.code || 'NS').trim() : normCode(it.code || it.item_no || 'HSR');
  const rKey = opts.rKey || String(isNs ? ('NS|' + code + '|' + (it.desc || it.description || '').slice(0, 48)) : code).toLowerCase();
  const profileKey = String(isNs ? rKey.toUpperCase() : code).trim().toUpperCase();
  const itRate = +(opts.itemRate ?? (typeof calcFinalRate === 'function' ? calcFinalRate(it) : 0) ?? it.rate ?? 0);
  const p = typeof curProj === 'function' ? curProj() : null;

  const resPool = [];
  if (opts.resMap && typeof opts.resMap.forEach === 'function') {
   opts.resMap.forEach(v => {
    if (!v || !v.name || String(v.id || '').startsWith('cust_') || String(v.id || '').startsWith('dar_')) return;
    resPool.push(v);
   });
  }
  const aorSheetsMap = opts.aorSheetsMap || (typeof window.getAorSheetsMap === 'function' ? window.getAorSheetsMap() : new Map());
  const commEntry = opts.communityEntry || (!isNs ? window.getCachedCommunityFactor(code) : null);

  let startBase = 1, startRows = [];
  const projRec = opts.canSaveProject !== false ? p?.estimate?.customResRecipes?.[rKey] : null;
  const savedUf = window.getUserSavedFactor(profileKey);
  const legacyUf = PREFS?.userResFactors?.[profileKey];

  if (Array.isArray(projRec) && projRec.length) {
   startRows = projRec.map(r => ({ code: r.resId || r.code || '', name: r.name, kind: kindFromCode(r.resId || r.code, r.type), unit: r.unit || 'Unit', qty: +(r.factor ?? r.qty ?? 0), rate: +r.rate || 0, isCustom: /^CUST_/i.test(String(r.resId || '')) }));
  } else if (savedUf?.rows?.length) {
   startBase = Math.max(0.0001, +savedUf.base_qty || 1);
   startRows = savedUf.rows.map(r => ({ ...r, kind: normKind(r.kind || r.type), qty: +(r.qty ?? r.factor ?? 0) }));
  } else if (Array.isArray(legacyUf) && legacyUf.length) {
   startRows = legacyUf.map(r => ({ code: r.resId || '', name: r.name, kind: kindFromCode(r.resId, r.type), unit: r.unit || 'Unit', qty: +r.factor || 0, rate: +r.rate || 0 }));
  } else if (Array.isArray(opts.officialSeed) && opts.officialSeed.length) {
   startRows = opts.officialSeed.map(r => ({ code: r.resId || r.code || '', name: r.name || r.resId, kind: kindFromCode(r.resId || r.code, r.type || r.kind), unit: r.unit || 'Unit', qty: +(r.factor ?? r.qty ?? 0), rate: +r.rate || 0 }));
  } else if (it.analysis?.rows?.length) {
   startBase = Math.max(0.0001, +it.analysis.baseQty || 1);
   startRows = it.analysis.rows.filter(ar => String(ar.kind || '').toLowerCase() !== 'note').map(ar => ({ code: ar.code || '', name: ar.name || ar.desc || 'Resource', kind: kindFromCode(ar.code, ar.kind || ar.cat || ar.type), unit: ar.unit || 'Unit', qty: +(ar.qty || ar.factor || 0), rate: +ar.rate || 0 }));
  }

  qfbState = {
   rKey, profileKey, item: it, isNs, code,
   desc: String(it.desc || it.description || '').trim(),
   unit: String(it.unit || 'Unit').trim(),
   baseQty: startBase,
   itemRate: itRate,
   itemQtyVal: +opts.itemQtyVal || 0,
   rows: startRows,
   resPool,
   aorSheetsMap,
   recipeMap: opts.recipeMap || new Map(),
   communityEntry: commEntry,
   onSaved: opts.onSaved || null,
   canSaveProject: opts.canSaveProject !== false && !!p
  };

  if ($('cresCodePill')) $('cresCodePill').textContent = code;
  if ($('cresUnitPill')) $('cresUnitPill').textContent = `per ${qfbState.unit}`;
  if ($('cresDescPreview')) $('cresDescPreview').textContent = qfbState.desc || code;
  if ($('cresDescFull')) { $('cresDescFull').textContent = qfbState.desc || code; $('cresDescFull').style.display = 'none'; }
  if ($('cresDescIc')) $('cresDescIc').textContent = 'expand_more';
  if ($('cresBaseQty')) $('cresBaseQty').value = qfbState.baseQty;
  if ($('cresSaveToProfile')) $('cresSaveToProfile').checked = true;
  if ($('cresShareWrap')) $('cresShareWrap').style.display = isNs ? 'none' : 'inline-flex';
  if ($('cresShareComm')) $('cresShareComm').checked = !isNs && (savedUf ? savedUf.share_community !== false : true);
  if ($('cresSubBox')) $('cresSubBox').style.display = 'none';
  if ($('btnCresClear')) $('btnCresClear').style.display = (projRec || savedUf || legacyUf) ? '' : 'none';

  renderAssistStrip();
  renderGroups();
  $('customResModal')?.classList.add('open');
  setTimeout(() => document.querySelector('[data-qfbsearch="Material"]')?.focus(), 40);
 };

 // Override legacy modal opener seamlessly
 window.openCustomResModal = (rKey, it, resMap, onSaved, officialSeed = null, extra = {}) => {
  window.openQuickFactorBuilder({
   rKey, it, resMap, onSaved, officialSeed,
   itemQtyVal: extra.itemQtyVal || 0,
   communityEntry: extra.communityEntry || null,
   aorSheetsMap: extra.aorSheetsMap || null,
   recipeMap: extra.recipeMap || null,
   canSaveProject: extra.canSaveProject !== false
  });
 };
})();
