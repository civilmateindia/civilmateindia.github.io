// CivilMate India — Admin HSR Resource Factors In-Page Workbench
// Aggregates anonymous unique HSR codes from all users' estimates, bills & marketplace packs,
// checks coverage across hsr_aor_sheets + legacy MFD / LFD / PMFD tables, and lets Admin evaluate
// per-1-unit MFD/LFD/PMFD factors using Ch. 1 & 2 resources, recursive Sub-HSR items,
// sub-item drill-down stack, and HSR family sibling clone suggestions.
(function initHsrFactorsAdmin() {
 let facRowsCache = [];
 let facVisibleCodes = []; // active filtered/sorted order for ← Prev / Next →
 let facFilter = 'pending';
 let facCommMap = new Map(); // code -> { hsr_item_code, contributor_count, consensus_rows, drafts, flag_count }
 let facOutlierCap = false; // Optional IQR filter — strictly OFF by default
 let facSearchQ = '';
 let facSort = 'uses';
 let facUsingFallback = false;
 let facEvalState = null; // { code, desc, unit, baseQty, officialRate, waterPct, gstPct, cpohPct, cessPct, rows: [] }
 let facDraftStack = []; // [{ state, subCode }] for drilling into unevaluated Sub-HSR items
 let pendingQuickRes = null;
 let pendingQuickHsr = null;
 let covCache = null; // { aorMap, legMfd, legLfd, legPmfd }
 let evalSubHsrCatalog = []; // [{ code, desc, unit, mfdCnt, lfdCnt, pmfdCnt, source }]
 const familyCache = new Map(); // prefix -> [{ code, desc, unit }]

 const SQL_SCHEMA_SNIPPET = `-- Run in Supabase SQL Editor (see supabase_hsr_usage_factors.sql in repo)
CREATE TABLE IF NOT EXISTS public.hsr_usage_queue (
  hsr_item_code   TEXT PRIMARY KEY,
  description     TEXT DEFAULT '',
  unit            TEXT DEFAULT '',
  est_count       INT  NOT NULL DEFAULT 0,
  bill_count      INT  NOT NULL DEFAULT 0,
  mp_count        INT  NOT NULL DEFAULT 0,
  total_uses      INT  NOT NULL DEFAULT 0,
  factor_status   TEXT NOT NULL DEFAULT 'pending' CHECK (factor_status IN ('pending', 'evaluated')),
  factor_source   TEXT DEFAULT '',
  mfd_count       INT  NOT NULL DEFAULT 0,
  lfd_count       INT  NOT NULL DEFAULT 0,
  pmfd_count      INT  NOT NULL DEFAULT 0,
  last_scanned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE IF EXISTS public.hsr_aor_sheets ADD COLUMN IF NOT EXISTS pmfd_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.hsr_usage_queue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin full access hsr_usage_queue" ON public.hsr_usage_queue;
CREATE POLICY "Admin full access hsr_usage_queue" ON public.hsr_usage_queue FOR ALL
  USING (lower(coalesce(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com')
  WITH CHECK (lower(coalesce(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com');
-- Note: Full RPC refresh_hsr_usage_queue() is in supabase_hsr_usage_factors.sql`;

 const normCode = c => String(c || '').replace(/^HSR[\s:-]*/i, '').trim().toUpperCase();
 const isSkipCode = c => {
  const s = normCode(c);
  if (!s || /^NS($|[-_\s0-9])/i.test(s) || /^\d+$/.test(s)) return true;
  return false;
 };
 const isHsrCodeLike = c => /^\d+\.\d+(?:\.\d+)*$/.test(normCode(c));
 const isMissingTableErr = err => {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code === '42P01' || code === 'PGRST205' || /does not exist|could not find the table/i.test(msg);
 };
 const srcPri = src => typeof window.getAorSourcePriority === 'function' ? window.getAorSourcePriority(src) : 20210000;
 const getFamilyPrefix = code => {
  const parts = normCode(code).split('.').filter(Boolean);
  if (parts.length >= 3) return parts.slice(0, -1).join('.') + '.';
  if (parts.length === 2) return parts[0] + '.';
  return '';
 };

 async function fetchCoverageMaps(force = false) {
  if (covCache && !force) return covCache;
  const aorMap = (typeof window.loadAorHsrDb === 'function') ? await window.loadAorHsrDb(force) : new Map();
  const legMfd = new Map(), legLfd = new Map(), legPmfd = new Map();
  if (sbClient && typeof window.fetchAllSupabaseTableRows === 'function') {
   try {
    const [mRows, lRows] = await Promise.all([
     window.fetchAllSupabaseTableRows('mfd', 1000, 25).catch(() => []),
     window.fetchAllSupabaseTableRows('lfd', 1000, 25).catch(() => [])
    ]);
    (mRows || []).forEach(r => {
     const k = normCode(r?.hsr_item_code || r?.hsr_code);
     if (k) legMfd.set(k, (legMfd.get(k) || 0) + 1);
    });
    (lRows || []).forEach(r => {
     const k = normCode(r?.hsr_item_code || r?.hsr_code);
     if (!k) return;
     const rid = normCode(r?.labour_id || r?.res_id || r?.machinery_id || '');
     if (/^PM/i.test(rid)) legPmfd.set(k, (legPmfd.get(k) || 0) + 1);
     else legLfd.set(k, (legLfd.get(k) || 0) + 1);
    });
   } catch (_) {}
  }
  covCache = { aorMap: aorMap instanceof Map ? aorMap : new Map(), legMfd, legLfd, legPmfd };
  return covCache;
 }

 function applyCoverageToRow(r, cov) {
  if (!r || !cov) return r;
  const k = normCode(r.hsr_item_code);
  const aor = cov.aorMap?.get(k);
  const aM = +(aor?.mfd_count || 0), aL = +(aor?.lfd_count || 0), aP = +(aor?.pmfd_count || 0);
  if (aor && (aM + aL + aP) > 0) {
   r.factor_status = 'evaluated';
   r.factor_source = 'hsr_aor_sheets';
   r.mfd_count = aM; r.lfd_count = aL; r.pmfd_count = aP;
   return r;
  }
  const lM = cov.legMfd?.get(k) || 0;
  const lL = cov.legLfd?.get(k) || 0;
  const lP = cov.legPmfd?.get(k) || 0;
  if ((lM + lL + lP) > 0) {
   r.factor_status = 'evaluated';
   r.factor_source = 'legacy_mfd_lfd';
   r.mfd_count = lM; r.lfd_count = lL; r.pmfd_count = lP;
   return r;
  }
  return r;
 }

 async function fetchHsrMeta(codeRaw) {
  const code = normCode(codeRaw);
  if (!code || !sbClient) return { desc: '', unit: '', officialRate: 0 };
  let best = null;
  try {
   const { data } = await sbClient.from('HSR_DB').select('*').ilike('Item_No', code).limit(10);
   if (Array.isArray(data) && data.length) {
    const exact = data.filter(r => normCode(r.Item_No || r.item_no) === code);
    const pool = (exact.length ? exact : data).slice().sort((a, b) => srcPri(b.Source || b.source) - srcPri(a.Source || a.source));
    best = pool[0];
   }
  } catch (_) {}
  if (best) {
   return {
    desc: String(best.Item_Description || best.Description || best.description || '').trim(),
    unit: String(best.Unit || best.unit || '').trim(),
    officialRate: +(best.Through_Rate || best.Through || best.through_rate || best.Rate || best.rate || 0) || 0
   };
  }
  if (typeof window.searchHsrItemsQuick === 'function') {
   try {
    const hits = await window.searchHsrItemsQuick(code);
    const exact = hits.find(x => normCode(x.item_no) === code);
    if (exact) {
     return {
      desc: String(exact.description || exact.item_description || '').trim(),
      unit: String(exact.unit || '').trim(),
      officialRate: +(exact.through_rate || exact.rate || 0) || 0
     };
    }
   } catch (_) {}
  }
  return { desc: '', unit: '', officialRate: 0 };
 }

 async function loadEvaluatedSubHsrCatalog(force = false) {
  const cov = await fetchCoverageMaps(force);
  const metaMap = new Map();
  (facRowsCache || []).forEach(r => {
   const k = normCode(r?.hsr_item_code);
   if (k) metaMap.set(k, { desc: r.description || '', unit: r.unit || '' });
  });
  const codes = new Set();
  cov.aorMap.forEach((v, k) => {
   const hasCnt = (+v?.mfd_count || 0) + (+v?.lfd_count || 0) + (+v?.pmfd_count || 0) > 0;
   const hasRows = Array.isArray(v?.rows) && v.rows.length > 0;
   if (k && (hasCnt || hasRows)) codes.add(normCode(k));
  });
  cov.legMfd.forEach((_, k) => codes.add(k));
  cov.legLfd.forEach((_, k) => codes.add(k));
  cov.legPmfd.forEach((_, k) => codes.add(k));

  const out = [...codes].map(code => {
   const aor = cov.aorMap.get(code);
   const aM = +(aor?.mfd_count || 0), aL = +(aor?.lfd_count || 0), aP = +(aor?.pmfd_count || 0);
   const useAor = aor && (aM + aL + aP > 0);
   const m = metaMap.get(code) || {};
   return {
    code,
    desc: String(aor?.description || m.desc || '').trim(),
    unit: String(aor?.unit || m.unit || '').trim(),
    mfdCnt: useAor ? aM : (cov.legMfd.get(code) || 0),
    lfdCnt: useAor ? aL : (cov.legLfd.get(code) || 0),
    pmfdCnt: useAor ? aP : (cov.legPmfd.get(code) || 0),
    source: useAor ? 'AOR' : 'Legacy'
   };
  }).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  evalSubHsrCatalog = out;
  return out;
 }

 function tallyItemList(map, items, field, descHint) {
  (items || []).forEach(it => {
   if (!it || it.isNs) return;
   const raw = it.code || it.itemNo || '';
   if (isSkipCode(raw)) return;
   const code = normCode(raw);
   let rec = map.get(code);
   if (!rec) {
    rec = { hsr_item_code: code, description: '', unit: '', est_count: 0, bill_count: 0, mp_count: 0, total_uses: 0, factor_status: 'pending', factor_source: '', mfd_count: 0, lfd_count: 0, pmfd_count: 0 };
    map.set(code, rec);
   }
   rec[field]++;
   rec.total_uses++;
   if (!rec.description && (it.desc || it.description || descHint)) rec.description = String(it.desc || it.description || descHint || '').trim();
   if (!rec.unit && it.unit) rec.unit = String(it.unit).trim();
  });
 }

 async function buildFallbackUsageRows() {
  const map = new Map();
  (typeof PROJECTS !== 'undefined' ? PROJECTS : []).forEach(p => {
   (p?.estimate?.components || []).forEach(mc => (mc?.subs || []).forEach(sc => tallyItemList(map, sc?.items, 'est_count')));
   tallyItemList(map, p?.dnit?.items, 'bill_count');
   tallyItemList(map, p?.bill?.items, 'bill_count');
   (p?.bills || []).forEach(bl => tallyItemList(map, bl?.items, 'bill_count'));
   (p?.variations || []).forEach(vr => tallyItemList(map, vr?.items, 'bill_count'));
  });
  if (sbClient) {
   try {
    const { data: mps } = await sbClient.from('marketplace_items').select('payload').eq('status', 'active').limit(200);
    (mps || []).forEach(mp => {
     const pl = mp?.payload || {};
     (pl?.estimate?.components || []).forEach(mc => (mc?.subs || []).forEach(sc => tallyItemList(map, sc?.items, 'mp_count')));
    });
   } catch (_) {}
  }
  const cov = await fetchCoverageMaps();
  const rows = [...map.values()].map(r => applyCoverageToRow(r, cov));
  return rows.sort((a, b) => b.total_uses - a.total_uses || a.hsr_item_code.localeCompare(b.hsr_item_code));
 }

 let facChapterFilter = 'all';
 window.getAdmFactorsSummary = () => {
  const total = facRowsCache.length;
  const pendingRows = facRowsCache.filter(r => r.factor_status !== 'evaluated').sort((a, b) => (b.total_uses || 0) - (a.total_uses || 0));
  const pending = pendingRows.length;
  const evaluated = total - pending;
  const pct = total ? Math.round((evaluated / total) * 100) : 0;
  return { total, evaluated, pending, pct, topPending: pendingRows.slice(0, 4) };
 };
 window.ensureAdmFactorsSummary = async () => {
  if (facRowsCache.length) return window.getAdmFactorsSummary();
  if (typeof window.loadAdmFactorsTab === 'function' && sbClient && (!window.isCurrentUserAdmin || window.isCurrentUserAdmin())) {
   try {
    const [{ data, error }, cov] = await Promise.all([
     sbClient.from('hsr_usage_queue').select('*').order('total_uses', { ascending: false }).limit(500),
     typeof fetchCoverageMaps === 'function' ? fetchCoverageMaps() : Promise.resolve(null)
    ]);
    if (!error && Array.isArray(data)) {
     facUsingFallback = false;
     facRowsCache = data.map(r => r.factor_status === 'evaluated' ? r : applyCoverageToRow({ ...r }, cov));
    } else if (isMissingTableErr(error)) {
     facUsingFallback = true;
     facRowsCache = await buildFallbackUsageRows();
    }
   } catch (_) {}
  }
  return window.getAdmFactorsSummary();
 };
 window._setFacChapFilter = ch => {
  facChapterFilter = ch || 'all';
  renderAdmFactorsTable();
 };

 function renderFacStats() {
  const wrap = $('admFacStats'); if (!wrap) return;
  const total = facRowsCache.length;
  const pending = facRowsCache.filter(r => r.factor_status !== 'evaluated').length;
  const evaluated = total - pending;
  const aorCnt = facRowsCache.filter(r => r.factor_status === 'evaluated' && r.factor_source === 'hsr_aor_sheets').length;
  const legCnt = Math.max(0, evaluated - aorCnt);
  const pct = total ? Math.round((evaluated / total) * 100) : 0;
  if ($('admFacHeroCov')) {
   $('admFacHeroCov').innerHTML = `<div class="fac-hero-cov">
    <div class="fac-hero-top">
     <div><strong style="font-size:14px;color:var(--text);">${evaluated} of ${total} Unique HSR Codes Evaluated</strong> <span class="pill pill-green" style="font-size:10px;padding:1px 7px;margin-left:4px;">${pct}% Coverage</span></div>
     <div class="mu mono" style="font-size:11px;">AOR: <b>${aorCnt}</b> · Legacy MFD/LFD: <b>${legCnt}</b> · Pending: <b>${pending}</b></div>
    </div>
    <div class="fac-hero-bar"><div class="fac-hero-fill" style="width:${Math.max(pct, total && evaluated ? 2 : 0)}%;"></div></div>
   </div>`;
  }
  const card = (l, v, c, sub) => `<div class="fac-stat-card" style="border-left-color:${c};"><div class="mu" style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.35px;">${l}</div><div style="display:flex;align-items:baseline;gap:8px;margin-top:2px;"><strong class="mono" style="font-size:20px;color:${c};">${v}</strong>${sub ? `<span class="mu" style="font-size:11px;">${sub}</span>` : ''}</div></div>`;
  wrap.innerHTML =
   card('Unique HSR Codes', total, 'var(--primary)', facUsingFallback ? 'local + marketplace preview' : 'all users') +
   card('Pending Factors', pending, 'var(--warning)', 'need evaluation') +
   card('Evaluated Coverage', evaluated, 'var(--success)', `${pct}% ready`);
  if ($('admFacChapChips')) {
   const chMap = new Map();
   facRowsCache.forEach(r => {
    const ch = String(r.hsr_item_code || '').split('.')[0].trim();
    if (!ch || !/^\d+$/.test(ch)) return;
    if (!chMap.has(ch)) chMap.set(ch, { ch, tot: 0, pend: 0 });
    const e = chMap.get(ch);
    e.tot++;
    if (r.factor_status !== 'evaluated') e.pend++;
   });
   const chips = [...chMap.values()].sort((a, b) => Number(a.ch) - Number(b.ch));
   $('admFacChapChips').innerHTML = chips.length
    ? `<button type="button" class="fac-chap-chip ${facChapterFilter === 'all' ? 'on' : ''}" onclick="window._setFacChapFilter('all')">All (${total})</button>` +
      chips.slice(0, 14).map(c => `<button type="button" class="fac-chap-chip ${facChapterFilter === c.ch ? 'on' : ''}" onclick="window._setFacChapFilter('${escJsAttr(c.ch)}')">Ch.${esc(c.ch)} <span style="opacity:0.75;">(${c.pend}/${c.tot})</span></button>`).join('')
    : '';
  }
  if (typeof window.renderAdmOverview === 'function') window.renderAdmOverview();
 }

 function findEvalSiblingForCode(code, evalByPrefix) {
  const parts = String(code || '').split('.');
  if (parts.length >= 3) {
   const p3 = parts.slice(0, 3).join('.');
   const hit3 = (evalByPrefix.get(p3) || []).find(c => c !== code);
   if (hit3) return hit3;
  }
  if (parts.length >= 2) {
   const p2 = parts.slice(0, 2).join('.');
   const hit2 = (evalByPrefix.get(p2) || []).find(c => c !== code);
   if (hit2) return hit2;
  }
  return '';
 }

 window._openFacAndClone = async (targetCode, srcCode) => {
  await window.openFacEvaluator(targetCode);
  if (srcCode && typeof window._feCloneFrom === 'function') {
   setTimeout(() => window._feCloneFrom(srcCode), 180);
  }
 };

 window._openFacFromCommunity = async codeRaw => {
  const code = normCode(codeRaw);
  const entry = facCommMap.get(code);
  if (!entry || !Array.isArray(entry.consensus_rows) || !entry.consensus_rows.length) {
   toast(`No community draft rows available for ${code}`);
   return;
  }
  if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded().catch(() => {});
  const cm = window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP : new Map();
  const seedRows = entry.consensus_rows.map(r => {
   const rid = normCode(r.code || r.resId);
   const cat = cm.get(rid);
   return {
    code: rid,
    name: cat?.name || r.name || rid,
    kind: cat?.kind || r.kind || r.type || 'Material',
    unit: cat?.unit || r.unit || 'Unit',
    qty: +(r.factor ?? r.qty ?? 0),
    rate: +(cat?.rate ?? r.rate ?? 0)
   };
  });
  await window.openFacEvaluator(code, { seedRows, seedBaseQty: 1 });
  toast(`Pre-filled ${code} from ${entry.contributor_count || 1} anonymous submission(s) — review & Save to promote`);
 };

 function renderAdmFactorsTable() {
  const el = $('admFacTableWrap'); if (!el) return;
  renderFacStats();
  if ($('admFacCommCnt')) $('admFacCommCnt').textContent = String(facCommMap.size);
  if ($('admFacSqlNotice')) $('admFacSqlNotice').style.display = facUsingFallback ? 'flex' : 'none';
  if (facFilter === 'community') {
   const q = facSearchQ.trim().toLowerCase();
   const byCode = new Map(facRowsCache.map(r => [normCode(r.hsr_item_code), r]));
   const list = [...facCommMap.values()].filter(c => {
    if (!q) return true;
    const meta = byCode.get(normCode(c.hsr_item_code));
    return `${c.hsr_item_code} ${meta?.description || ''}`.toLowerCase().includes(q);
   });
   if ($('admFacCountLbl')) $('admFacCountLbl').textContent = `${list.length} draft${list.length === 1 ? '' : 's'}`;
   if (!list.length) {
    el.innerHTML = renderEmptyState({
     icon: 'groups',
     title: 'No Community Drafts Pending',
     subtitle: 'When engineers save shared HSR factors, anonymous median drafts appear here for review & promotion.'
    });
    return;
   }
   el.innerHTML = `<table class="std">
    <thead><tr><th style="width:110px;">HSR Code</th><th>Description</th><th class="c" style="width:120px;">Contributors</th><th class="c" style="width:100px;">Status</th><th class="r" style="width:170px;">Action</th></tr></thead>
    <tbody>${list.map(c => {
     const code = normCode(c.hsr_item_code);
     const meta = byCode.get(code);
     const fCnt = +c.flag_count || 0;
     return `<tr>
      <td><span class="pill pill-blue mono" style="font-size:11px;font-weight:700;">${esc(code)}</span></td>
      <td><div class="fac-desc-clamp">${esc(meta?.description || '—')}</div></td>
      <td class="c mono"><b>${c.contributor_count || 1}</b> engineer${(+c.contributor_count || 1) === 1 ? '' : 's'}</td>
      <td class="c">${fCnt > 0 ? `<span class="pill pill-red">${fCnt} flag${fCnt === 1 ? '' : 's'}</span>` : '<span class="pill pill-amber">Ready</span>'}</td>
      <td class="r"><button type="button" class="btn btn-primary btn-sm" onclick="window._openFacFromCommunity('${escJsAttr(code)}')">Review &amp; Promote</button></td>
     </tr>`;
    }).join('')}</tbody>
   </table>`;
   return;
  }
  const evalByPrefix = new Map();
  facRowsCache.forEach(r => {
   if (r.factor_status !== 'evaluated') return;
   const parts = String(r.hsr_item_code || '').split('.');
   if (parts.length >= 2) {
    const p2 = parts.slice(0, 2).join('.');
    if (!evalByPrefix.has(p2)) evalByPrefix.set(p2, []);
    evalByPrefix.get(p2).push(r.hsr_item_code);
   }
   if (parts.length >= 3) {
    const p3 = parts.slice(0, 3).join('.');
    if (!evalByPrefix.has(p3)) evalByPrefix.set(p3, []);
    evalByPrefix.get(p3).push(r.hsr_item_code);
   }
  });
  const q = facSearchQ.trim().toLowerCase();
  const rows = facRowsCache.filter(r => {
   if (facFilter === 'pending' && r.factor_status === 'evaluated') return false;
   if (facFilter === 'evaluated' && r.factor_status !== 'evaluated') return false;
   if (facChapterFilter !== 'all' && String(r.hsr_item_code || '').split('.')[0].trim() !== facChapterFilter) return false;
   if (q && !`${r.hsr_item_code} ${r.description} ${r.unit}`.toLowerCase().includes(q)) return false;
   return true;
  }).sort((a, b) => {
   if (facSort === 'code') return String(a.hsr_item_code).localeCompare(String(b.hsr_item_code));
   if (facSort === 'recent') return new Date(b.updated_at || b.last_scanned_at || 0) - new Date(a.updated_at || a.last_scanned_at || 0);
   return (b.total_uses || 0) - (a.total_uses || 0) || String(a.hsr_item_code).localeCompare(String(b.hsr_item_code));
  });
  facVisibleCodes = rows.map(r => normCode(r.hsr_item_code));
  if ($('admFacCountLbl')) $('admFacCountLbl').textContent = `${rows.length} item${rows.length === 1 ? '' : 's'}`;
  if (!rows.length) {
   el.innerHTML = renderEmptyState({
    icon: facFilter === 'pending' ? 'check_circle' : 'inventory_2',
    title: facFilter === 'pending' ? 'No Pending HSR Items!' : 'No Matching HSR Codes',
    subtitle: facFilter === 'pending'
     ? 'Every scanned HSR code has evaluated resource factors, or run a fresh scan to pull new items.'
     : 'Try clearing your search filter or clicking Scan All Projects & Marketplace.'
   });
   return;
  }
  el.innerHTML = `<table class="std">
   <thead>
    <tr>
     <th style="width:105px;">HSR Code</th>
     <th style="min-width:220px;">Description</th>
     <th style="width:72px;">Unit</th>
     <th class="c" style="width:142px;">Usage (Est / Bill / MP)</th>
     <th style="width:155px;">Factor Coverage</th>
     <th class="r" style="width:208px;">Action</th>
    </tr>
   </thead>
   <tbody>${rows.map(r => {
    const isEval = r.factor_status === 'evaluated';
    const srcTag = r.factor_source === 'hsr_aor_sheets' ? 'Verified' : (r.factor_source === 'legacy_mfd_lfd' ? 'Standard Factors' : '');
    const covHtml = isEval
     ? `<span class="pill pill-green" style="font-size:10px;padding:2px 7px;">Evaluated${srcTag ? ' · ' + srcTag : ''}</span><div class="mu mono" style="font-size:10px;margin-top:2px;">M:${r.mfd_count || 0} · L:${r.lfd_count || 0} · P:${r.pmfd_count || 0}</div>`
     : `<span class="pill pill-amber" style="font-size:10px;padding:2px 7px;">Pending Factors</span>`;
    const encCode = escJsAttr(r.hsr_item_code);
    const sib = !isEval ? findEvalSiblingForCode(r.hsr_item_code, evalByPrefix) : '';
    const cloneBtn = sib ? `<button type="button" class="btn btn-ghost btn-sm" style="font-size:10.5px;padding:3px 7px;margin-right:4px;" title="Clone factors from evaluated sibling ${esc(sib)}" onclick="window._openFacAndClone('${encCode}','${escJsAttr(sib)}')">Clone ${esc(sib)}</button>` : '';
    return `<tr>
     <td><span class="pill pill-blue mono" style="font-size:11px;font-weight:700;">${esc(r.hsr_item_code)}</span></td>
     <td><div class="fac-desc-clamp" title="${esc(r.description || '')}">${esc(r.description || '—')}</div></td>
     <td class="mu">${esc(r.unit || '—')}</td>
     <td class="c mono" style="white-space:nowrap;"><strong>${r.total_uses || 0}</strong><div class="mu" style="font-size:10px;">E:${r.est_count || 0} · B:${r.bill_count || 0} · M:${r.mp_count || 0}</div></td>
     <td>${covHtml}</td>
     <td class="r" style="white-space:nowrap;">${cloneBtn}<button type="button" class="btn ${isEval ? 'btn-soft' : 'btn-primary'} btn-sm" onclick="openFacEvaluator('${encCode}')">${isEval ? 'Edit Factors' : 'Evaluate'}</button></td>
    </tr>`;
   }).join('')}</tbody>
  </table>`;
 }

 window.loadAdmFactorsTab = async function loadAdmFactorsTab() {
  const el = $('admFacTableWrap');
  if (!el) return;
  if (typeof window.isCurrentUserAdmin === 'function' && !window.isCurrentUserAdmin()) {
   el.innerHTML = '<div class="mu" style="padding:14px;">Admin access required.</div>';
   return;
  }
  showFacQueueView(true);
  el.innerHTML = renderSkeletonRows(4, 'list');
  if (!sbClient) {
   facUsingFallback = true;
   facRowsCache = await buildFallbackUsageRows();
   renderAdmFactorsTable();
   return;
  }
  try {
   const [{ data, error }, cov] = await Promise.all([
    sbClient.from('hsr_usage_queue').select('*').order('total_uses', { ascending: false }).limit(500),
    fetchCoverageMaps()
   ]);
   if (error) {
    if (isMissingTableErr(error)) {
     facUsingFallback = true;
     facRowsCache = await buildFallbackUsageRows();
    } else {
     facUsingFallback = false;
     facRowsCache = [];
     toast('Queue load error: ' + (error.message || 'Check permissions'));
    }
    renderAdmFactorsTable();
    return;
   }
   facUsingFallback = false;
   facRowsCache = (Array.isArray(data) ? data : []).map(r => r.factor_status === 'evaluated' ? r : applyCoverageToRow({ ...r }, cov));
   await loadCommFactorQueue();
   renderAdmFactorsTable();
   loadEvaluatedSubHsrCatalog().catch(() => {});
  } catch (err) {
   if (isMissingTableErr(err)) {
    facUsingFallback = true;
    facRowsCache = await buildFallbackUsageRows();
   } else {
    facUsingFallback = false;
    toast('Queue load error: ' + (err?.message || 'Unexpected error'));
   }
   renderAdmFactorsTable();
  }
 };

 window.runAdmHsrUsageScan = async function runAdmHsrUsageScan() {
  const btn = $('btnAdmFacScan');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="material-icons" style="font-size:15px;">sync</span> Scanning…'; }
  try {
   if (sbClient) {
    const { data, error } = await sbClient.rpc('refresh_hsr_usage_queue');
    if (!error && data) {
     facUsingFallback = false;
     covCache = null;
     toast(`Scanned ${data.total_codes} unique HSR codes (${data.pending_count} pending, ${data.evaluated_count} evaluated)`);
     await window.loadAdmFactorsTab();
     return;
    }
    if (error && !isMissingTableErr(error)) {
     toast('Scan failed: ' + error.message);
     return;
    }
   }
   facUsingFallback = true;
   covCache = null;
   facRowsCache = await buildFallbackUsageRows();
   renderAdmFactorsTable();
   toast(`Preview refreshed: ${facRowsCache.length} unique HSR codes`);
  } finally {
   if (btn) { btn.disabled = false; btn.innerHTML = '<span class="material-icons" style="font-size:15px;">radar</span> Scan All Projects &amp; Marketplace'; }
  }
 };

 window.copyFacSqlSchema = async function copyFacSqlSchema() {
  try {
   const res = await fetch('supabase_hsr_usage_factors.sql');
   const txt = res.ok ? await res.text() : SQL_SCHEMA_SNIPPET;
   await navigator.clipboard.writeText(txt);
   toast('Copied supabase_hsr_usage_factors.sql to clipboard!');
  } catch (_) {
   try { await navigator.clipboard.writeText(SQL_SCHEMA_SNIPPET); toast('Copied SQL schema snippet!'); }
   catch (__) { toast('Open supabase_hsr_usage_factors.sql in repo root to copy'); }
  }
 };

 // ==================== In-Page Factor Workbench Views & Nav ====================
 function showFacQueueView(clearStack = true) {
  if (clearStack) facDraftStack = [];
  if ($('admFacQueueView')) $('admFacQueueView').style.display = 'block';
  if ($('admFacEditorView')) $('admFacEditorView').style.display = 'none';
 }

 function updateEditorNavUi() {
  const code = normCode(facEvalState?.code || '');
  const idx = facVisibleCodes.indexOf(code);
  if ($('feNavPos')) $('feNavPos').textContent = idx >= 0 ? `(${idx + 1} of ${facVisibleCodes.length})` : '';
  if ($('btnFePrev')) $('btnFePrev').disabled = idx <= 0;
  if ($('btnFeNext')) $('btnFeNext').disabled = idx < 0 || idx >= facVisibleCodes.length - 1;
  const hasStack = facDraftStack.length > 0;
  if ($('feStackBanner')) {
   $('feStackBanner').style.display = hasStack ? 'flex' : 'none';
   if (hasStack) {
    const top = facDraftStack[facDraftStack.length - 1];
    if ($('feStackSubCode')) $('feStackSubCode').textContent = code;
    if ($('feStackParentCode')) $('feStackParentCode').textContent = top.state.code;
    if ($('btnFeReturnParent')) $('btnFeReturnParent').textContent = `← Return to ${top.state.code}`;
   }
  }
  if ($('btnFeSaveNext')) {
   if (hasStack) {
    const top = facDraftStack[facDraftStack.length - 1];
    $('btnFeSaveNext').textContent = `Save & Return to ${top.state.code}`;
   } else {
    $('btnFeSaveNext').textContent = 'Save & Next →';
   }
  }
 }

 function showFacEditorView() {
  if ($('admFacQueueView')) $('admFacQueueView').style.display = 'none';
  if ($('admFacEditorView')) $('admFacEditorView').style.display = 'block';
  updateEditorNavUi();
 }

 function navigateFacSibling(delta) {
  const code = normCode(facEvalState?.code || '');
  const idx = facVisibleCodes.indexOf(code);
  if (idx < 0) return;
  const target = facVisibleCodes[idx + delta];
  if (target) window.openFacEvaluator(target);
 }

 // ==================== Factor-Only Calculation & Grouped Render ====================
 function computeFacEvalSummary() {
  if (!facEvalState) return { calc: null, mfd: [], lfd: [], pmfd: [] };
  const fn = window.calcOfficialAor;
  const calc = typeof fn === 'function' ? fn({
   rows: facEvalState.rows,
   baseQty: +facEvalState.baseQty || 1,
   waterPct: +facEvalState.waterPct ?? 0.5,
   gstPct: +facEvalState.gstPct ?? 13.7,
   cpohPct: +facEvalState.cpohPct ?? 12.5,
   cessPct: +facEvalState.cessPct ?? 1.0,
   includeLs: false,
   mode: 'hsr2021',
   roundRupee: true
  }) : { finalRate: 0, mfdRows: [], lfdRows: [], pmfdRows: [] };
  return {
   calc,
   mfd: Array.isArray(calc?.mfdRows) ? calc.mfdRows : [],
   lfd: Array.isArray(calc?.lfdRows) ? calc.lfdRows : [],
   pmfd: Array.isArray(calc?.pmfdRows) ? calc.pmfdRows : []
  };
 }

 const isSubHsrRow = r => {
  const kU = String(r?.kind || '').toUpperCase();
  return kU === 'HSR' || kU === 'HSR-W' || isHsrCodeLike(r?.code);
 };

 function rowFactorDisplay(r) {
  const base = Math.max(1e-9, +facEvalState?.baseQty || 1);
  const f = (+r.qty || 0) / base;
  return isSubHsrRow(r) ? `Expands ×${f.toFixed(4)}` : f.toFixed(4);
 }

 function buildSubChildRowsHtml(parentIdx, r, sheetsMap) {
  const cNorm = normCode(r?.code);
  if (!cNorm || !(sheetsMap instanceof Map) || !sheetsMap.has(cNorm) || typeof window.resolveAorFactorsTree !== 'function') return '';
  const base = Math.max(1e-9, +facEvalState?.baseQty || 1);
  const scale = (+r.qty || 0) / base;
  const children = window.resolveAorFactorsTree(cNorm, sheetsMap, scale) || [];
  if (!children.length) return '';
  const kTag = k => k === 'Machinery' ? 'Mach' : (k === 'Labour' ? 'Lab' : 'Mat');
  return children.map(sf => `<tr class="fe-sub-res-row" data-fesubof="${parentIdx}" data-fesubrid="${esc(sf.resId)}">
   <td class="mono" style="padding-left:18px !important;"><span class="fe-sub-branch">↳</span>${esc(sf.resId)}</td>
   <td>${esc(sf.name || sf.resId)} <span class="mu" style="font-size:10px;">(${kTag(sf.kind)})</span></td>
   <td class="r mu">—</td>
   <td class="mu">${esc(sf.unit || '')}</td>
   <td class="r mono" data-fesubfac="1" style="font-weight:600;">${(+sf.factor || 0).toFixed(4)}</td>
   <td></td>
  </tr>`).join('');
 }

 function updateSubChildFactorsInPlace(parentIdx) {
  const tbody = $('feRowsBody');
  const r = facEvalState?.rows?.[parentIdx];
  if (!tbody || !r || !isSubHsrRow(r)) return;
  const sheetsMap = typeof window.getAorSheetsMap === 'function' ? window.getAorSheetsMap() : new Map();
  const cNorm = normCode(r.code);
  if (!sheetsMap.has(cNorm) || typeof window.resolveAorFactorsTree !== 'function') return;
  const base = Math.max(1e-9, +facEvalState?.baseQty || 1);
  const children = window.resolveAorFactorsTree(cNorm, sheetsMap, (+r.qty || 0) / base) || [];
  const fMap = new Map(children.map(sf => [sf.resId, sf.factor]));
  tbody.querySelectorAll(`[data-fesubof="${parentIdx}"]`).forEach(tr => {
   const rid = tr.dataset.fesubrid;
   const cell = tr.querySelector('[data-fesubfac]');
   if (cell && fMap.has(rid)) cell.textContent = (+fMap.get(rid) || 0).toFixed(4);
  });
 }

 function renderDerivedPanels() {
  if (!facEvalState) return;
  const { mfd, lfd, pmfd } = computeFacEvalSummary();
  if ($('feMfdCnt')) $('feMfdCnt').textContent = mfd.length;
  if ($('feLfdCnt')) $('feLfdCnt').textContent = lfd.length;
  if ($('fePmfdCnt')) $('fePmfdCnt').textContent = pmfd.length;
  if ($('feDerivedTotLbl')) {
   const tot = mfd.length + lfd.length + pmfd.length;
   $('feDerivedTotLbl').textContent = `${tot} factor${tot === 1 ? '' : 's'} (M:${mfd.length} · L:${lfd.length} · P:${pmfd.length})`;
  }
  const facListHtml = (arr, emptyTxt) => arr.length
   ? `<table class="std fe-fac-tbl"><thead><tr><th>Resource</th><th class="r" style="width:82px;">Factor</th></tr></thead><tbody>${arr.map(x => `<tr><td><div class="mono" style="font-weight:700;font-size:11px;">${esc(x.resource_id || x.resId || x.code || '')}</div><div class="mu fe-fac-name" title="${esc(x.name || '')}">${esc(x.name || '')}</div></td><td class="r mono" style="white-space:nowrap;"><b>${(+x.factor || 0).toFixed(4)}</b><div class="mu" style="font-size:10px;">${esc(x.unit || '')}</div></td></tr>`).join('')}</tbody></table>`
   : `<div class="mu c" style="padding:18px 10px;font-size:11.5px;">${emptyTxt}</div>`;
  if ($('feMfdBody')) $('feMfdBody').innerHTML = facListHtml(mfd, 'No Material factors yet.');
  if ($('feLfdBody')) $('feLfdBody').innerHTML = facListHtml(lfd, 'No Labour factors yet.');
  if ($('fePmfdBody')) $('fePmfdBody').innerHTML = facListHtml(pmfd, 'No Machinery factors yet.');
 }

 function renderFacEvalWorksheet() {
  if (!facEvalState) return;
  const body = $('feRowsBody');
  const sheetsMap = typeof window.getAorSheetsMap === 'function' ? window.getAorSheetsMap() : new Map();
  if (body) {
   const buckets = [
    { key: 'mat', title: 'Materials', cls: 'is-mat', items: [] },
    { key: 'lab', title: 'Labour', cls: 'is-lab', items: [] },
    { key: 'mach', title: 'Plant & Machinery', cls: 'is-mach', items: [] },
    { key: 'hsr', title: 'Sub-HSR Items', cls: 'is-hsr', items: [] }
   ];
   facEvalState.rows.forEach((r, idx) => {
    if (isSubHsrRow(r)) buckets[3].items.push({ r, idx });
    else if (r.kind === 'Labour') buckets[1].items.push({ r, idx });
    else if (r.kind === 'Machinery') buckets[2].items.push({ r, idx });
    else buckets[0].items.push({ r, idx });
   });
   const html = buckets.filter(b => b.items.length).map(b => {
    const hdr = `<tr class="fe-grp-hdr ${b.cls}"><td colspan="6">${b.title} (${b.items.length})</td></tr>`;
    const rowsHtml = b.items.map(({ r, idx }) => {
     if (b.key === 'hsr') {
      const cNorm = normCode(r.code);
      const linked = sheetsMap.has(cNorm);
      const badgeHtml = linked
       ? '<span class="pill pill-green" style="font-size:9.5px;padding:1px 6px;">✓ Factors linked</span>'
       : `<span class="pill pill-amber" style="font-size:9.5px;padding:1px 6px;">⚠ Pending factors</span> <button type="button" class="btn btn-soft btn-sm" style="padding:1px 7px;font-size:10px;margin-left:4px;" onclick="window._feDrillSubHsr(${idx})">Evaluate ${esc(cNorm)} →</button>`;
      const childHtml = linked ? buildSubChildRowsHtml(idx, r, sheetsMap) : '';
      return `<tr>
       <td class="mono" style="font-weight:700;font-size:11.5px;">${esc(r.code || '—')}</td>
       <td><input class="aor-cell-inp" value="${esc(r.name || '')}" data-fer="${idx}" data-fef="name" placeholder="Sub-HSR description"><div style="padding:2px 0 0 6px;">${badgeHtml}</div></td>
       <td class="r"><input type="number" step="any" value="${esc(r.qty ?? '')}" data-fer="${idx}" data-fef="qty" style="width:94px;text-align:right;" class="mono no-spin"></td>
       <td><input class="aor-cell-inp" value="${esc(r.unit || '')}" data-fer="${idx}" data-fef="unit" style="width:70px;font-size:11.5px;"></td>
       <td class="r mono" data-fefac="${idx}" style="font-weight:600;font-size:11.5px;white-space:nowrap;">${rowFactorDisplay(r)}</td>
       <td class="c"><button type="button" class="btn btn-danger btn-sm" style="padding:2px 7px;" onclick="window._feDelRow(${idx})">×</button></td>
      </tr>${childHtml}`;
     }
     return `<tr>
      <td class="mono" style="font-weight:700;font-size:11.5px;">${esc(r.code || '—')}</td>
      <td><input class="aor-cell-inp" value="${esc(r.name || '')}" data-fer="${idx}" data-fef="name" placeholder="Description"></td>
      <td class="r"><input type="number" step="any" value="${esc(r.qty ?? '')}" data-fer="${idx}" data-fef="qty" style="width:94px;text-align:right;" class="mono no-spin"></td>
      <td><input class="aor-cell-inp" value="${esc(r.unit || '')}" data-fer="${idx}" data-fef="unit" style="width:70px;font-size:11.5px;"></td>
      <td class="r mono" data-fefac="${idx}" style="font-weight:600;font-size:11.5px;white-space:nowrap;">${rowFactorDisplay(r)}</td>
      <td class="c"><button type="button" class="btn btn-danger btn-sm" style="padding:2px 7px;" onclick="window._feDelRow(${idx})">×</button></td>
     </tr>`;
    }).join('');
    return hdr + rowsHtml;
   }).join('');
   body.innerHTML = html || '<tr><td colspan="6" class="c mu" style="padding:18px;font-size:12px;">No rows yet — start typing in the <b>Resource</b> or <b>Sub-HSR</b> row above, or clone from an evaluated sibling.</td></tr>';
  }
  renderDerivedPanels();
 }

 // ==================== Smart HSR Family & Clone Suggestions ====================
 async function loadFamilyFromHsrDb(prefix) {
  if (!prefix) return [];
  if (familyCache.has(prefix)) return familyCache.get(prefix);
  if (!sbClient) return [];
  let rows = [];
  try {
   const { data } = await sbClient.from('HSR_DB').select('Item_No,Item_Description,Unit,Source').ilike('Item_No', prefix + '%').limit(60);
   rows = Array.isArray(data) ? data : [];
  } catch (_) {}
  if (!rows.length && typeof window.searchHsrItemsQuick === 'function') {
   try {
    const hits = await window.searchHsrItemsQuick(prefix);
    rows = hits.map(x => ({ Item_No: x.item_no, Item_Description: x.description, Unit: x.unit, Source: x.source }));
   } catch (_) {}
  }
  const byCode = new Map();
  rows.forEach(r => {
   const c = normCode(r.Item_No);
   if (!c || !c.startsWith(prefix)) return;
   const pri = srcPri(r.Source);
   const prev = byCode.get(c);
   if (prev && prev._pri > pri) return;
   byCode.set(c, { code: c, desc: String(r.Item_Description || '').trim(), unit: String(r.Unit || '').trim(), _pri: pri });
  });
  const list = [...byCode.values()].map(({ _pri, ...rest }) => rest).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })).slice(0, 18);
  familyCache.set(prefix, list);
  return list;
 }

 async function loadSmartFamilySuggestions(codeRaw) {
  const wrap = $('feSmartSuggestWrap'), cloneRow = $('feCloneRow'), famRow = $('feFamilyRow');
  if (!wrap || !cloneRow || !famRow) return;
  const code = normCode(codeRaw);
  const prefix = getFamilyPrefix(code);
  if (!prefix) { wrap.style.display = 'none'; return; }

  const evalSet = new Set(evalSubHsrCatalog.map(x => x.code));
  const cloneHits = evalSubHsrCatalog.filter(x => x.code !== code && x.code.startsWith(prefix)).slice(0, 5);
  if (cloneHits.length) {
   cloneRow.innerHTML = `<span class="fe-suggest-lbl">Clone from evaluated sibling:</span>` + cloneHits.map(h => `<button type="button" class="fe-suggest-chip is-eval" title="${esc(h.desc || 'Clone factors from ' + h.code)}" onclick="window._feCloneFrom('${escJsAttr(h.code)}')"><span class="mono">${esc(h.code)}</span> <span style="opacity:0.85;">M:${h.mfdCnt} L:${h.lfdCnt} P:${h.pmfdCnt}</span></button>`).join('');
   cloneRow.style.display = 'flex';
  } else {
   cloneRow.style.display = 'none';
  }

  const famList = await loadFamilyFromHsrDb(prefix);
  if (normCode(facEvalState?.code || '') !== code) return; // stale async guard
  if (famList.length > 1) {
   const canCopy = (facEvalState?.rows?.length || 0) > 0;
   famRow.innerHTML = `<span class="fe-suggest-lbl">HSR Family (${esc(prefix)}*):</span>` + famList.map(s => {
    const isCur = s.code === code;
    const isEval = evalSet.has(s.code);
    const cls = isCur ? 'is-cur' : (isEval ? 'is-eval' : 'is-pend');
    const enc = escJsAttr(s.code);
    const copyBtn = (!isCur && !isEval && canCopy) ? `<button type="button" class="fe-copy-mini" title="Copy current rows into ${esc(s.code)}" onclick="event.stopPropagation();window._feCopyToSibling('${enc}')">Copy →</button>` : '';
    return `<span class="fe-suggest-chip ${cls}" title="${esc(s.desc || s.code)}" onclick="window.openFacEvaluator('${enc}')"><span class="mono">${esc(s.code)}</span>${isCur ? '' : (isEval ? ' ✓' : ' ·')}${copyBtn}</span>`;
   }).join('');
   famRow.style.display = 'flex';
  } else {
   famRow.style.display = 'none';
  }
  wrap.style.display = (cloneRow.style.display !== 'none' || famRow.style.display !== 'none') ? 'grid' : 'none';
 }

 // ==================== Row Helpers, Drill-Down Stack & Clone ====================
 window._feDelRow = i => {
  if (!facEvalState) return;
  facEvalState.rows.splice(i, 1);
  renderFacEvalWorksheet();
 };

 window._feDrillSubHsr = rowIdx => {
  if (!facEvalState) return;
  const r = facEvalState.rows[rowIdx];
  if (!r) return;
  const subCode = normCode(r.code);
  if (!subCode) return;
  // Keep official HSR description immutable when stacking
  facEvalState.desc = String(facEvalState.desc || '').trim();
  facEvalState.unit = ($('feUnit')?.value || facEvalState.unit || 'Cum').trim();
  facEvalState.baseQty = +($('feBaseQty')?.value || facEvalState.baseQty || 1) || 1;
  facDraftStack.push({ state: JSON.parse(JSON.stringify(facEvalState)), subCode });
  window.openFacEvaluator(subCode, { keepStack: true });
 };

 function setFeDescValue(txt) {
  const val = String(txt || '');
  const box = $('feDesc');
  if (box) box.textContent = val || 'No official HSR description available.';
  const pv = $('feDescPreview');
  if (pv) {
   pv.textContent = val || 'Official HSR item description';
   pv.classList.toggle('is-empty', !val);
  }
 }
 function toggleFeDesc(forceOpen) {
  const box = $('feDesc'), bar = $('feDescBar'), ic = $('feDescToggleIc');
  if (!box || !bar) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : (box.style.display === 'none');
  box.style.display = open ? 'block' : 'none';
  bar.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (ic) ic.textContent = open ? 'expand_less' : 'expand_more';
 }

 window._feReturnToParent = async () => {
  if (!facDraftStack.length) { showFacQueueView(true); return; }
  const { state, subCode } = facDraftStack.pop();
  facEvalState = state;
  if (subCode && typeof window.linkNestedHsrAor === 'function') {
   await window.linkNestedHsrAor(subCode);
  }
  if ($('feCode')) $('feCode').textContent = facEvalState.code;
  setFeDescValue(facEvalState.desc || '');
  toggleFeDesc(false);
  if ($('feUnit')) $('feUnit').value = facEvalState.unit || 'Cum';
  if ($('feBaseQty')) $('feBaseQty').value = facEvalState.baseQty || 1;
  resetQuickResRow();
  resetQuickHsrRow();
  renderFacEvalWorksheet();
  showFacEditorView();
  loadSmartFamilySuggestions(facEvalState.code);
 };

 window._feCloneFrom = async srcCodeRaw => {
  if (!facEvalState) return;
  const srcCode = normCode(srcCodeRaw);
  if (facEvalState.rows.length && !confirm(`Replace current ${facEvalState.rows.length} row(s) with factors cloned from ${srcCode}?`)) return;
  const det = typeof window.fetchHsrRecipeDetails === 'function' ? await window.fetchHsrRecipeDetails(srcCode) : null;
  if (!det || !Array.isArray(det.rows) || !det.rows.length) { toast(`No saved factors found for ${srcCode}`); return; }
  facEvalState.baseQty = +(det.baseQty || 1) || 1;
  facEvalState.rows = det.rows.map(normalizeRowObj);
  if ($('feBaseQty')) $('feBaseQty').value = facEvalState.baseQty;
  const subCodes = facEvalState.rows.filter(r => isSubHsrRow(r) && r.code).map(r => r.code);
  if (subCodes.length && typeof window.linkNestedHsrAor === 'function') {
   await Promise.all([...new Set(subCodes)].map(sc => window.linkNestedHsrAor(sc)));
  }
  renderFacEvalWorksheet();
  toast(`Cloned ${facEvalState.rows.length} row(s) from ${srcCode} — tweak quantities & Save!`);
 };

 window._feCopyToSibling = async targetCodeRaw => {
  if (!facEvalState || !facEvalState.rows.length) return;
  const clonedRows = JSON.parse(JSON.stringify(facEvalState.rows));
  const clonedBase = +($('feBaseQty')?.value || facEvalState.baseQty || 1) || 1;
  await window.openFacEvaluator(targetCodeRaw, { seedRows: clonedRows, seedBaseQty: clonedBase });
  toast(`Copied ${clonedRows.length} row(s) into ${normCode(targetCodeRaw)} — tweak & Save!`);
 };

 function resetQuickResRow() {
  pendingQuickRes = null;
  if ($('feQuickResInp')) $('feQuickResInp').value = '';
  if ($('feQuickResQty')) $('feQuickResQty').value = '1';
  if ($('feQuickResUnit')) $('feQuickResUnit').textContent = '—';
  if ($('feQuickResDrop')) $('feQuickResDrop').style.display = 'none';
 }

 function resetQuickHsrRow() {
  pendingQuickHsr = null;
  if ($('feQuickHsrInp')) $('feQuickHsrInp').value = '';
  if ($('feQuickHsrQty')) $('feQuickHsrQty').value = '1';
  if ($('feQuickHsrUnit')) $('feQuickHsrUnit').textContent = '—';
  if ($('feQuickHsrDrop')) $('feQuickHsrDrop').style.display = 'none';
 }

 function normalizeRowObj(rw) {
  const code = normCode(rw?.code || rw?.resource_id || rw?.resId || '');
  const kRaw = String(rw?.kind || 'Material').trim();
  const isHsr = /^hsr/i.test(kRaw) || !!rw?.isNestedHsr || isHsrCodeLike(code);
  return {
   code,
   name: String(rw?.name || rw?.desc || code).trim(),
   kind: isHsr ? 'HSR' : (kRaw === 'Labour' || kRaw === 'Machinery' ? kRaw : 'Material'),
   unit: String(rw?.unit || 'Unit').trim(),
   qty: +rw?.qty || 0,
   rate: +rw?.rate || 0,
   isNestedHsr: isHsr
  };
 }

 window.openFacEvaluator = async function openFacEvaluator(codeRaw, opts = {}) {
  const code = normCode(codeRaw);
  if (!code) return;
  if (!opts.keepStack) facDraftStack = [];
  if (typeof window.bindSharedResModals === 'function') window.bindSharedResModals();
  if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
  await loadEvaluatedSubHsrCatalog();

  const cached = facRowsCache.find(r => normCode(r.hsr_item_code) === code) || {};
  const det = typeof window.fetchHsrRecipeDetails === 'function' ? await window.fetchHsrRecipeDetails(code) : null;

  let desc = det?.description || cached.description || '';
  let unit = det?.unit || cached.unit || '';
  let officialRate = +det?.officialRate || 0;

  // Always fetch official HSR_DB Item_Description / Unit when missing
  if (!desc || !unit || !officialRate) {
   const meta = await fetchHsrMeta(code);
   if (!desc && meta.desc) desc = meta.desc;
   if (!unit && meta.unit) unit = meta.unit;
   if (!officialRate && meta.officialRate) officialRate = meta.officialRate;
  }
  if (!unit) unit = 'Cum';

  const rows = Array.isArray(opts.seedRows)
   ? opts.seedRows.map(normalizeRowObj)
   : (Array.isArray(det?.rows) ? det.rows.map(normalizeRowObj) : []);

  facEvalState = {
   code,
   desc,
   unit,
   baseQty: +(opts.seedBaseQty || det?.baseQty || 1) || 1,
   officialRate,
   waterPct: det?.waterPct ?? 0.5,
   gstPct: det?.gstPct ?? 13.7,
   cpohPct: det?.cpohPct ?? 12.5,
   cessPct: det?.cessPct ?? 1.0,
   rows
  };

  const subCodes = rows.filter(r => isSubHsrRow(r) && r.code).map(r => r.code);
  if (subCodes.length && typeof window.linkNestedHsrAor === 'function') {
   await Promise.all([...new Set(subCodes)].map(sc => window.linkNestedHsrAor(sc)));
  }

  if ($('feCode')) $('feCode').textContent = code;
  setFeDescValue(facEvalState.desc);
  toggleFeDesc(false);
  if ($('feUnit')) $('feUnit').value = facEvalState.unit;
  if ($('feBaseQty')) $('feBaseQty').value = facEvalState.baseQty;
  resetQuickResRow();
  resetQuickHsrRow();
  renderFacEvalWorksheet();
  showFacEditorView();
  loadSmartFamilySuggestions(code);
  setTimeout(() => $('feQuickResInp')?.focus(), 50);
 };

 async function addQuickResRow() {
  if (!facEvalState) return;
  if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
  let pick = pendingQuickRes;
  if (!pick) {
   const q = ($('feQuickResInp')?.value || '').trim();
   if (!q) { $('feQuickResInp')?.focus(); return; }
   const hits = typeof window.searchResCatalog === 'function' ? window.searchResCatalog(q, 'all') : [];
   pick = hits.find(h => normCode(h.code) === normCode(q)) || hits[0] || null;
  }
  if (!pick) { toast('Pick a Material, Labour, or Machinery resource from the dropdown (or use Browse)'); $('feQuickResInp')?.focus(); return; }
  const qty = parseFloat($('feQuickResQty')?.value);
  facEvalState.rows.push(normalizeRowObj({
   code: pick.code, name: pick.name, kind: pick.kind || 'Material', unit: pick.unit || 'Unit',
   qty: Number.isFinite(qty) ? qty : 1, rate: +pick.rate || 0
  }));
  resetQuickResRow();
  renderFacEvalWorksheet();
  $('feQuickResInp')?.focus();
 }

 function filterEvalSubHsr(q) {
  const curCode = normCode(facEvalState?.code || '');
  const s = String(q || '').trim().toLowerCase();
  const terms = s ? s.split(/\s+/).filter(Boolean) : [];
  return evalSubHsrCatalog.filter(it => {
   if (it.code === curCode) return false;
   if (!terms.length) return true;
   const hay = `${it.code} ${it.desc} ${it.unit}`.toLowerCase();
   return terms.every(t => hay.includes(t));
  }).slice(0, 30);
 }

 async function addQuickHsrRow() {
  if (!facEvalState) return;
  if (!evalSubHsrCatalog.length) await loadEvaluatedSubHsrCatalog();
  let pick = pendingQuickHsr;
  if (!pick) {
   const q = ($('feQuickHsrInp')?.value || '').trim();
   if (!q) { $('feQuickHsrInp')?.focus(); return; }
   const evHits = filterEvalSubHsr(q);
   pick = evHits.find(h => h.code === normCode(q)) || evHits[0] || null;
   if (!pick && typeof window.searchHsrItemsQuick === 'function') {
    const dbHits = await window.searchHsrItemsQuick(q);
    const m = dbHits.find(h => normCode(h.item_no) === normCode(q)) || dbHits[0];
    if (m) pick = { code: normCode(m.item_no), desc: m.description || '', unit: m.unit || 'Unit', isUneval: true };
   }
  }
  if (!pick) { toast('Pick a Sub-HSR item from the dropdown'); $('feQuickHsrInp')?.focus(); return; }
  const code = normCode(pick.code);
  const qty = parseFloat($('feQuickHsrQty')?.value);
  facEvalState.rows.push(normalizeRowObj({
   code, name: pick.desc || code, kind: 'HSR', unit: pick.unit || 'Unit',
   qty: Number.isFinite(qty) ? qty : 1, rate: 0, isNestedHsr: true
  }));
  resetQuickHsrRow();
  let linked = false;
  if (typeof window.linkNestedHsrAor === 'function') {
   linked = await window.linkNestedHsrAor(code);
  }
  renderFacEvalWorksheet();
  if (!linked) toast(`Added ${code} (pending factors) — click "Evaluate ${code} →" to define it now`);
  $('feQuickHsrInp')?.focus();
 }

 async function saveFacEvalToCloud(opts = {}) {
  if (!facEvalState || !sbClient) { toast('Sign in as Admin to save factors'); return; }
  if (!facEvalState.rows.length) { toast('Add at least one Resource or Sub-HSR row first'); return; }
  const { calc, mfd, lfd, pmfd } = computeFacEvalSummary();
  const nowIso = new Date().toISOString();
  const curCode = facEvalState.code;
  const sheetPayload = {
   hsr_item_code: curCode,
   description: String(facEvalState.desc || '').trim(),
   unit: ($('feUnit')?.value || facEvalState.unit || 'Cum').trim(),
   base_qty: +($('feBaseQty')?.value || facEvalState.baseQty || 1) || 1,
   formula_mode: 'hsr2021',
   water_pct: facEvalState.waterPct ?? 0.5,
   gst_pct: facEvalState.gstPct ?? 13.7,
   cpoh_pct: facEvalState.cpohPct ?? 12.5,
   cess_pct: facEvalState.cessPct ?? 1.0,
   rows: facEvalState.rows,
   mfd_count: mfd.length,
   lfd_count: lfd.length,
   pmfd_count: pmfd.length,
   computed_rate: +(calc?.finalRate || 0),
   official_rate: +facEvalState.officialRate || 0,
   updated_by: (typeof sbSession !== 'undefined' ? sbSession?.user?.email : '') || '',
   updated_at: nowIso
  };
  const btn = opts.andNext ? $('btnFeSaveNext') : $('btnFeSave');
  const prevLbl = btn?.textContent || '';
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  try {
   let { error } = await sbClient.from('hsr_aor_sheets').upsert(sheetPayload, { onConflict: 'hsr_item_code' });
   if (error) {
    const retryPayload = { ...sheetPayload };
    delete retryPayload.pmfd_count;
    const retry = await sbClient.from('hsr_aor_sheets').upsert(retryPayload, { onConflict: 'hsr_item_code' });
    error = retry.error;
   }
   if (error) throw error;

   if (typeof window.getAorSheetsMap === 'function') {
    window.getAorSheetsMap().set(normCode(curCode), { ...sheetPayload, hsr_item_code: normCode(curCode) });
   }

   if (mfd.length || lfd.length || pmfd.length) {
    try {
     const [sM, sL] = await Promise.all([
      sbClient.from('mfd').select('hsr_item_code,material_id,factor').ilike('hsr_item_code', curCode),
      sbClient.from('lfd').select('hsr_item_code,labour_id,factor').ilike('hsr_item_code', curCode)
     ]);
     if (sM.error || sL.error) throw (sM.error || sL.error);
     await Promise.all([
      sbClient.from('mfd').delete().ilike('hsr_item_code', curCode),
      sbClient.from('lfd').delete().ilike('hsr_item_code', curCode)
     ]);
     const labAll = [...lfd, ...pmfd];
     const mRes = mfd.length ? await sbClient.from('mfd').insert(mfd.map(r => ({ hsr_item_code: curCode, material_id: r.resource_id, factor: r.factor }))) : { error: null };
     const lRes = labAll.length ? await sbClient.from('lfd').insert(labAll.map(r => ({ hsr_item_code: curCode, labour_id: r.resource_id, factor: r.factor }))) : { error: null };
     if (mRes.error || lRes.error) {
      await Promise.all([sbClient.from('mfd').delete().ilike('hsr_item_code', curCode), sbClient.from('lfd').delete().ilike('hsr_item_code', curCode)]);
      if ((sM.data || []).length) await sbClient.from('mfd').insert(sM.data);
      if ((sL.data || []).length) await sbClient.from('lfd').insert(sL.data);
     }
    } catch (_) {}
   }

   if (!facUsingFallback) {
    await sbClient.from('hsr_usage_queue').upsert([{
     hsr_item_code: curCode,
     description: sheetPayload.description,
     unit: sheetPayload.unit,
     factor_status: (mfd.length + lfd.length + pmfd.length) > 0 ? 'evaluated' : 'pending',
     factor_source: 'hsr_aor_sheets',
     mfd_count: mfd.length,
     lfd_count: lfd.length,
     pmfd_count: pmfd.length,
     updated_at: nowIso
    }], { onConflict: 'hsr_item_code' });
   }

   covCache = null;
   await loadEvaluatedSubHsrCatalog(true);
   if (facCommMap.has(normCode(curCode)) && sbClient) {
    sbClient.rpc('admin_mark_community_factors_promoted', { p_hsr_code: normCode(curCode) }).then(() => {
     facCommMap.delete(normCode(curCode));
     if ($('admFacCommCnt')) $('admFacCommCnt').textContent = String(facCommMap.size);
    }).catch(() => {});
   }
   toast(`Saved factors for ${curCode} (M:${mfd.length} · L:${lfd.length} · P:${pmfd.length})`);

   if (opts.andNext && facDraftStack.length > 0) {
    await window._feReturnToParent();
    return;
   }
   if (opts.andNext) {
    const idx = facVisibleCodes.indexOf(normCode(curCode));
    const nextCode = idx >= 0 ? facVisibleCodes[idx + 1] : null;
    if (nextCode) {
     await window.openFacEvaluator(nextCode);
     return;
    }
   }
   // Refresh underlying queue cache without kicking out unless not saving in place
   await window.loadAdmFactorsTab();
  } catch (e) {
   toast('Save failed: ' + (e.message || 'Check permissions'));
  } finally {
   if (btn) { btn.disabled = false; btn.textContent = prevLbl; }
   updateEditorNavUi();
  }
 }

 function bindDropKeys(inp, drop, itemSel, onPickIdx) {
  if (!inp || !drop) return;
  inp.addEventListener('keydown', e => {
   if (drop.style.display === 'none') return;
   const items = [...drop.querySelectorAll(itemSel)];
   if (!items.length) return;
   let cur = items.findIndex(el => el.classList.contains('is-active'));
   if (e.key === 'ArrowDown') { e.preventDefault(); cur = (cur + 1) % items.length; }
   else if (e.key === 'ArrowUp') { e.preventDefault(); cur = cur <= 0 ? (items.length - 1) : (cur - 1); }
   else if (e.key === 'Enter') { e.preventDefault(); onPickIdx(cur >= 0 ? cur : 0); return; }
   else if (e.key === 'Escape') { drop.style.display = 'none'; return; }
   else return;
   items.forEach((el, i) => {
    const on = i === cur;
    el.classList.toggle('is-active', on);
    if (on) el.scrollIntoView({ block: 'nearest' });
   });
  });
 }

 async function loadCommFactorQueue() {
  if (!sbClient) return;
  try {
   const { data, error } = await sbClient.rpc('admin_get_community_factor_queue', { p_enable_outlier_cap: !!facOutlierCap });
   if (!error && Array.isArray(data)) {
    facCommMap = new Map(data.map(r => [normCode(r.hsr_item_code), r]));
   }
  } catch (_) {}
  if ($('admFacCommCnt')) $('admFacCommCnt').textContent = String(facCommMap.size);
 }

 // Wire DOM Events once
 document.addEventListener('DOMContentLoaded', () => {
  $('btnAdmFacScan')?.addEventListener('click', window.runAdmHsrUsageScan);
  $('admFacOutlierCap')?.addEventListener('change', async e => {
   facOutlierCap = !!e.target.checked;
   await loadCommFactorQueue();
   if (facFilter === 'community') renderAdmFactorsTable();
  });
  $('btnAdmFacCopySql2')?.addEventListener('click', window.copyFacSqlSchema);
  $('btnAdmFacAddCode')?.addEventListener('click', () => {
   const code = prompt('Enter HSR Item Code to evaluate (e.g. 6.1.8 or 7.21.2):');
   if (code && code.trim()) window.openFacEvaluator(code.trim());
  });
  $('admFacFilterToggle')?.addEventListener('click', e => {
   const b = e.target.closest('[data-facf]'); if (!b) return;
   facFilter = b.dataset.facf;
   $('admFacFilterToggle').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
   renderAdmFactorsTable();
  });
  $('admFacSearch')?.addEventListener('input', e => { facSearchQ = e.target.value; renderAdmFactorsTable(); });
  $('admFacSort')?.addEventListener('change', e => { facSort = e.target.value; renderAdmFactorsTable(); });

  // Collapsible 1-line read-only official HSR description bar
  $('feDescBar')?.addEventListener('click', () => toggleFeDesc());

  // Workbench header buttons
  $('btnFeBackQueue')?.addEventListener('click', () => window.loadAdmFactorsTab());
  $('btnFeReturnParent')?.addEventListener('click', () => window._feReturnToParent());
  $('btnFePrev')?.addEventListener('click', () => navigateFacSibling(-1));
  $('btnFeNext')?.addEventListener('click', () => navigateFacSibling(1));
  $('btnFeSave')?.addEventListener('click', () => saveFacEvalToCloud({ andNext: false }));
  $('btnFeSaveNext')?.addEventListener('click', () => saveFacEvalToCloud({ andNext: true }));

  // Block ArrowUp/ArrowDown and mouse wheel on all numeric Qty inputs inside workbench
  const editorView = $('admFacEditorView');
  editorView?.addEventListener('keydown', e => {
   if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target?.matches('input[type="number"].no-spin')) {
    e.preventDefault();
   }
  });
  editorView?.addEventListener('wheel', e => {
   if (e.target?.matches('input[type="number"].no-spin')) e.preventDefault();
  }, { passive: false });

  // Quick Row 1 — Ready-to-Fill Ch. 1 & 2 Resource
  const qResInp = $('feQuickResInp'), qResDrop = $('feQuickResDrop');
  const selectQuickRes = idx => {
   const r = qResDrop?._hits?.[idx]; if (!r) return;
   pendingQuickRes = r;
   if (qResInp) qResInp.value = `${r.code} — ${r.name}`;
   if ($('feQuickResUnit')) $('feQuickResUnit').textContent = r.unit || 'Unit';
   if (qResDrop) qResDrop.style.display = 'none';
   $('feQuickResQty')?.focus();
   $('feQuickResQty')?.select();
  };
  let resTimer = null;
  const showQuickResHits = async () => {
   if (!qResInp || !qResDrop) return;
   if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
   const q = qResInp.value.trim();
   const hits = typeof window.searchResCatalog === 'function' ? window.searchResCatalog(q, 'all') : [];
   qResDrop._hits = hits;
   if (!hits.length) {
    qResDrop.innerHTML = '<div class="mu" style="padding:8px 10px;font-size:12px;">No matching Ch. 1 &amp; 2 resources</div>';
    qResDrop.style.display = 'block';
    return;
   }
   qResDrop.innerHTML = hits.map((r, i) => {
    const pCls = r.kind === 'Material' ? 'pill-green' : (r.kind === 'Machinery' ? 'pill-gray' : 'pill-amber');
    return `<div class="aor-ac-item" data-qres="${i}"><div style="min-width:0;flex:1;"><span class="pill ${pCls} mono" style="font-size:9.5px;padding:1px 6px;margin-right:6px;">${esc(r.code)}</span><span class="aor-ac-name" style="font-weight:600;">${esc(r.name)}</span></div><span class="mu" style="white-space:nowrap;font-size:11px;">${esc(r.unit || 'Unit')}</span></div>`;
   }).join('');
   qResDrop.style.display = 'block';
  };
  qResInp?.addEventListener('input', () => { pendingQuickRes = null; clearTimeout(resTimer); resTimer = setTimeout(showQuickResHits, 70); });
  qResInp?.addEventListener('focus', () => { if (qResInp.value.trim().length >= 1 && !pendingQuickRes) showQuickResHits(); });
  qResDrop?.addEventListener('click', e => { const it = e.target.closest('[data-qres]'); if (it) selectQuickRes(+it.dataset.qres); });
  bindDropKeys(qResInp, qResDrop, '[data-qres]', selectQuickRes);
  $('feQuickResQty')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addQuickResRow(); } });
  $('btnFeQuickResAdd')?.addEventListener('click', addQuickResRow);
  $('btnFeBrowseRes')?.addEventListener('click', () => {
   if (typeof window.openResPickerModal !== 'function') { toast('Resource catalog unavailable'); return; }
   window.openResPickerModal(items => {
    if (!facEvalState) return;
    items.forEach(it => facEvalState.rows.push(normalizeRowObj({
     code: it.code, name: it.name, kind: it.kind || 'Material', unit: it.unit || 'No.', qty: 1, rate: +it.rate || 0
    })));
    renderFacEvalWorksheet();
   });
  });

  // Quick Row 2 — Evaluated Sub-HSR Items First + Unevaluated HSR_DB Matches Below
  const qHsrInp = $('feQuickHsrInp'), qHsrDrop = $('feQuickHsrDrop');
  const selectQuickHsr = idx => {
   const h = qHsrDrop?._hits?.[idx]; if (!h) return;
   pendingQuickHsr = h;
   if (qHsrInp) qHsrInp.value = `${h.code}${h.desc ? ' — ' + h.desc.slice(0, 68) : ''}`;
   if ($('feQuickHsrUnit')) $('feQuickHsrUnit').textContent = h.unit || 'Unit';
   if (qHsrDrop) qHsrDrop.style.display = 'none';
   $('feQuickHsrQty')?.focus();
   $('feQuickHsrQty')?.select();
  };
  let hsrTimer = null;
  let hsrReqSeq = 0;
  const renderHsrDropHtml = (evHits, dbHits) => {
   const combined = [];
   const parts = [];
   if (evHits.length) {
    evHits.forEach(h => {
     const i = combined.push(h) - 1;
     parts.push(`<div class="aor-ac-item" data-qhsr="${i}">
      <div style="min-width:0;flex:1;">
       <span class="pill pill-blue mono" style="font-size:9.5px;padding:1px 6px;margin-right:6px;">${esc(h.code)}</span>
       <span class="aor-ac-name">${esc(h.desc ? h.desc.slice(0, 72) : 'Evaluated HSR Item')}</span>
      </div>
      <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
       <span class="pill pill-green mono" style="font-size:9.5px;padding:1px 6px;">M:${h.mfdCnt} · L:${h.lfdCnt} · P:${h.pmfdCnt}</span>
       ${h.unit ? `<span class="mu" style="font-size:10.5px;">${esc(h.unit)}</span>` : ''}
      </div>
     </div>`);
    });
   }
   if (dbHits.length) {
    parts.push('<div class="fe-drop-div">Not yet evaluated in MFD / LFD (can drill down after adding)</div>');
    dbHits.forEach(h => {
     const i = combined.push(h) - 1;
     parts.push(`<div class="aor-ac-item" data-qhsr="${i}">
      <div style="min-width:0;flex:1;">
       <span class="pill pill-blue mono" style="font-size:9.5px;padding:1px 6px;margin-right:6px;">${esc(h.code)}</span>
       <span class="aor-ac-name">${esc(h.desc ? h.desc.slice(0, 72) : 'HSR Item')}</span>
      </div>
      <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
       <span class="pill pill-amber" style="font-size:9.5px;padding:1px 6px;">Pending</span>
       ${h.unit ? `<span class="mu" style="font-size:10.5px;">${esc(h.unit)}</span>` : ''}
      </div>
     </div>`);
    });
   }
   qHsrDrop._hits = combined;
   qHsrDrop.innerHTML = parts.length ? parts.join('') : '<div class="mu" style="padding:8px 10px;font-size:12px;">No matching HSR items</div>';
   qHsrDrop.style.display = 'block';
  };
  const showQuickHsrHits = async () => {
   if (!qHsrDrop || !qHsrInp) return;
   const seq = ++hsrReqSeq;
   const q = qHsrInp.value.trim();
   if (!evalSubHsrCatalog.length) await loadEvaluatedSubHsrCatalog();
   const evHits = filterEvalSubHsr(q);
   renderHsrDropHtml(evHits, []);
   if (q.length >= 2 && typeof window.searchHsrItemsQuick === 'function') {
    const curCode = normCode(facEvalState?.code || '');
    const seen = new Set(evHits.map(x => x.code));
    try {
     const raw = await window.searchHsrItemsQuick(q);
     if (seq !== hsrReqSeq) return;
     const dbHits = [];
     (raw || []).forEach(x => {
      const c = normCode(x.item_no);
      if (!c || c === curCode || seen.has(c)) return;
      seen.add(c);
      dbHits.push({ code: c, desc: String(x.description || '').trim(), unit: String(x.unit || '').trim(), isUneval: true });
     });
     if (dbHits.length) renderHsrDropHtml(evHits, dbHits.slice(0, 10));
    } catch (_) {}
   }
  };
  qHsrInp?.addEventListener('input', () => { pendingQuickHsr = null; clearTimeout(hsrTimer); hsrTimer = setTimeout(showQuickHsrHits, 160); });
  qHsrInp?.addEventListener('focus', () => { if (!pendingQuickHsr) showQuickHsrHits(); });
  qHsrDrop?.addEventListener('click', e => { const it = e.target.closest('[data-qhsr]'); if (it) selectQuickHsr(+it.dataset.qhsr); });
  bindDropKeys(qHsrInp, qHsrDrop, '[data-qhsr]', selectQuickHsr);
  $('feQuickHsrQty')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addQuickHsrRow(); } });
  $('btnFeQuickHsrAdd')?.addEventListener('click', addQuickHsrRow);

  document.addEventListener('click', e => {
   if (qResDrop && e.target !== qResInp && !qResDrop.contains(e.target)) qResDrop.style.display = 'none';
   if (qHsrDrop && e.target !== qHsrInp && !qHsrDrop.contains(e.target)) qHsrDrop.style.display = 'none';
  });

  // In-place edits (zero focus loss while typing!)
  let facTypTimer = null;
  $('feRowsBody')?.addEventListener('input', e => {
   const idxStr = e.target.dataset.fer, fld = e.target.dataset.fef;
   if (idxStr === undefined || !facEvalState) return;
   const idx = +idxStr;
   const r = facEvalState.rows[idx]; if (!r) return;
   r[fld] = fld === 'qty' ? (parseFloat(e.target.value) || 0) : e.target.value;
   if (fld === 'qty') {
    const fCell = $('feRowsBody')?.querySelector(`[data-fefac="${idx}"]`);
    if (fCell) fCell.textContent = rowFactorDisplay(r);
    if (isSubHsrRow(r)) updateSubChildFactorsInPlace(idx);
   }
   clearTimeout(facTypTimer);
   facTypTimer = setTimeout(renderDerivedPanels, 80);
  });

  $('feBaseQty')?.addEventListener('input', () => {
   if (!facEvalState) return;
   facEvalState.baseQty = Math.max(1e-9, parseFloat($('feBaseQty')?.value) || 1);
   facEvalState.rows.forEach((r, i) => {
    const fCell = $('feRowsBody')?.querySelector(`[data-fefac="${i}"]`);
    if (fCell) fCell.textContent = rowFactorDisplay(r);
    if (isSubHsrRow(r)) updateSubChildFactorsInPlace(i);
   });
   clearTimeout(facTypTimer);
   facTypTimer = setTimeout(renderDerivedPanels, 80);
  });
 });
})();
