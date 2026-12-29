// ============================================================================
// CivilMate Community Marketplace
// Share, Preview, Review, Endorse, Rank & Flexibly Import:
//   1) Full Projects (RCE + Detailed Estimate)
//   2) Rough Cost Estimates (PAR)
//   3) Detailed Estimates (HSR / NS)
//   4) Local MCD/LCD Resource Rate Packs
//   5) Analysed Rates (AR / DAR Sheets)
//   6) Non-Schedule (NS) Rate Packs / Libraries
// ============================================================================

const MP_VISIBLE_TYPES = new Set(['project', 'rce', 'estimate']);
const MP_TYPES = {
 project:  { label: 'Full Project (RCE + DE)', short: 'Full Project', icon: 'folder_copy',  pill: 'pill-blue' },
 rce:      { label: 'Rough Cost (PAR)',         short: 'RCE (PAR)',    icon: 'domain',       pill: 'pill-green' },
 estimate: { label: 'Detailed Estimate',        short: 'Estimate',     icon: 'calculate',    pill: 'pill-blue' },
 mcd_lcd:  { label: 'Local Market Rates',       short: 'Market Rates', icon: 'inventory_2',  pill: 'pill-amber' },
 ar:       { label: 'Analysed Rates (AR)',      short: 'Analysed AR',  icon: 'analytics',    pill: 'pill-amber' },
 ns:       { label: 'NS Rate Pack',             short: 'NS Rates',     icon: 'playlist_add_check', pill: 'pill-gray' }
};

const MP_CATEGORIES = [
 'Building Works',
 'Roads & Paving',
 'Water Supply & P.H.',
 'Drainage & Sewerage',
 'Electrical Installation (E.I.)',
 'Boundary Wall & Site Dev.',
 'Pond / Village Infra',
 'Maintenance & Repairs',
 'General Market Rates'
];

const HARYANA_DISTRICTS = [
 'All Haryana', 'Ambala', 'Bhiwani', 'Chandigarh', 'Charkhi Dadri', 'Delhi', 'Faridabad', 'Fatehabad',
 'Gurugram', 'Hansi', 'Hisar', 'Jhajjar', 'Jind', 'Kaithal', 'Karnal', 'Kurukshetra',
 'Mahendragarh', 'Nuh', 'Palwal', 'Panchkula', 'Panipat', 'Rewari', 'Rohtak',
 'Sirsa', 'Sonipat', 'Yamunanagar'
];

const MP_PEER_THRESHOLD = 3;
const MP_SPAM_AUTOFLAG = 5;

let mpItemsCache = [];
let mpMyApprovals = new Set();
let mpMyReports = new Set();
let mpCloudAvailable = true;
let mpActiveSubView = 'explore';
let mpActiveTypeFilter = 'all';
let mpAuthorFilter = '';
let mpPreviewItem = null;
let mpPreviewReviews = [];
let mpSelectedStars = 5;
let admMpCache = [];
let admMpFilter = 'all';

const mpLocalCacheKey = () => 'cm_mp_community_cache_v1';
function loadMpLocalCache() {
 try {
  const arr = JSON.parse(localStorage.getItem(mpLocalCacheKey()) || '[]');
  return Array.isArray(arr) ? arr : [];
 } catch (_) { return []; }
}
function saveMpLocalCache(list) {
 try { localStorage.setItem(mpLocalCacheKey(), JSON.stringify((list || []).slice(0, 120))); } catch (_) {}
}

function calcMpScore(it) {
 if (!it) return 0;
 return (Number(it.imports_count) || 0) * 2
  + (Number(it.approvals_count) || 0) * 5
  + (it.admin_verified ? 25 : 0)
  + Math.round((Number(it.avg_rating) || 0) * 10);
}

function populateMpStaticSelects() {
 const setOpts = (id, opts) => {
  const el = $(id);
  if (!el || el.dataset.mpPop === '1') return;
  const prev = el.value;
  el.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  if (prev && opts.some(([v]) => v === prev)) el.value = prev;
  el.dataset.mpPop = '1';
  if (typeof upgradeSearchableSelect === 'function') upgradeSearchableSelect(el);
  if (typeof syncSearchableSelect === 'function') syncSearchableSelect(el);
 };
 setOpts('mpCatFilter', [['all', 'All Categories'], ...MP_CATEGORIES.map(c => [c, c])]);
 setOpts('mpDistFilter', [['all', 'All Districts'], ...HARYANA_DISTRICTS.map(d => [d, d])]);
 setOpts('mpPubCat', MP_CATEGORIES.map(c => [c, c]));
 setOpts('mpPubDist', HARYANA_DISTRICTS.map(d => [d, d]));
 ['mpTrustFilter', 'mpSortSel', 'mpLbTypeFilter'].forEach(id => {
  const el = $(id);
  if (!el) return;
  if (typeof upgradeSearchableSelect === 'function') upgradeSearchableSelect(el);
  if (typeof syncSearchableSelect === 'function') syncSearchableSelect(el);
 });
}

function mpTrustBadgesHtml(it, compact = false) {
 const badges = [];
 if (it.admin_verified) {
  badges.push(`<span class="mp-badge-verified" title="Officially Verified by CivilMate Team"><span class="material-icons" style="font-size:12px;">verified</span>${compact ? 'Verified' : 'Verified by CivilMate'}</span>`);
 }
 const app = Number(it.approvals_count) || 0;
 if (app >= MP_PEER_THRESHOLD) {
  badges.push(`<span class="mp-badge-peer" title="Endorsed by ${app} engineers"><span class="material-icons" style="font-size:12px;">thumb_up</span>Peer Approved (${app})</span>`);
 }
 if (it.status === 'flagged' || (Number(it.spam_reports_count) || 0) >= MP_SPAM_AUTOFLAG) {
  badges.push(`<span class="mp-badge-flagged" title="${Number(it.spam_reports_count) || 0} report(s)"><span class="material-icons" style="font-size:12px;">warning</span>Flagged</span>`);
 }
 return badges.join(' ');
}

function mpFreshProjectId() {
 return 'proj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}
function mpCloneEstimateComponents(comps, keepQuantities = true) {
 return JSON.parse(JSON.stringify(comps || [])).map((mc, mi) => ({
  id: 'mc_' + Date.now() + '_' + mi + '_' + Math.random().toString(36).slice(2, 5),
  name: mc.name || 'Main Component',
  subs: (mc.subs || []).map((sc, si) => ({
   id: 'sc_' + Date.now() + '_' + mi + '_' + si + '_' + Math.random().toString(36).slice(2, 5),
   name: sc.name || 'Sub-Component',
   items: (sc.items || []).map((it, ii) => ({
    ...it,
    id: 'it_' + Date.now() + '_' + mi + '_' + si + '_' + ii + '_' + Math.random().toString(36).slice(2, 5),
    meas: keepQuantities ? JSON.parse(JSON.stringify(it.meas || [])) : []
   }))
  }))
 }));
}

function mpSanitizeProjectPayload(p, scope) {
 const m = p?.meta || {};
 const cleanMeta = {
  work: m.work || 'Shared Work',
  loc: m.loc || '',
  tehsil: m.tehsil || '',
  district: m.district || '',
  dept: m.dept || 'Haryana PWD (B&R)',
  area: m.area || 'rural',
  date: m.date || new Date().toISOString().slice(0, 10)
 };
 const rceClone = JSON.parse(JSON.stringify(p?.rce || {
  ext: { storeys: 1, fire: '0', height: 3.6, depth: 1.2, sbc: 0, raft: false, pile: false, sulph: false, heavy: false, phBase: 'base' },
  items: [],
  charges: typeof defRceCharges === 'function' ? defRceCharges() : []
 }));
 const estClone = {
  hsrCharges: JSON.parse(JSON.stringify(p?.estimate?.hsrCharges || (typeof defDeHsrCharges === 'function' ? defDeHsrCharges() : []))),
  nsCharges: JSON.parse(JSON.stringify(p?.estimate?.nsCharges || (typeof defDeNsCharges === 'function' ? defDeNsCharges() : []))),
  components: mpCloneEstimateComponents(p?.estimate?.components || [], true),
  eiMatrix: JSON.parse(JSON.stringify(p?.estimate?.eiMatrix || null)),
  resOverrides: JSON.parse(JSON.stringify(p?.estimate?.resOverrides || {})),
  unitDivisor: JSON.parse(JSON.stringify(p?.estimate?.unitDivisor || { qty: '', unit: 'sqm', desc: '' }))
 };
 if (scope === 'rce') return { meta: cleanMeta, rce: rceClone };
 if (scope === 'estimate') return { meta: cleanMeta, estimate: estClone };
 return { meta: cleanMeta, rce: rceClone, estimate: estClone };
}

function mpCollectAnalysedNsItems() {
 const map = new Map();
 const scan = x => {
  if (!x || !x.analysis || !Array.isArray(x.analysis.rows) || !x.analysis.rows.length) return;
  const code = String(x.item_no || x.code || '').trim() || 'AR';
  const k = code.toUpperCase() + '|' + String(x.description || x.desc || '').slice(0, 40).toLowerCase();
  if (!map.has(k)) {
   map.set(k, {
    code,
    category: x.category || 'Analysed Rate',
    desc: x.description || x.desc || '',
    unit: x.unit || 'Cum',
    rate: +(x.rate || x.analysis.finalRate || 0),
    source: x.source || 'DAR Builder',
    district: x.district || '',
    block: x.block || '',
    brand: x.brand || '',
    analysis: JSON.parse(JSON.stringify(x.analysis))
   });
  }
 };
 (typeof getLocalNsLib === 'function' ? getLocalNsLib() : []).forEach(scan);
 (PROJECTS || []).forEach(p => {
  (p.estimate?.components || []).forEach(mc => (mc.subs || []).forEach(sc => (sc.items || []).forEach(it => {
   if (it.analysis && Array.isArray(it.analysis.rows) && it.analysis.rows.length) scan(it);
  })));
 });
 return [...map.values()];
}

function buildMpPayload(type, sourceVal) {
 if (type === 'project' || type === 'rce' || type === 'estimate') {
  const proj = (PROJECTS || []).find(p => p.id === sourceVal) || (typeof curProj === 'function' ? curProj() : null);
  if (!proj) return null;
  return mpSanitizeProjectPayload(proj, type);
 }
 if (type === 'mcd_lcd') {
  if (sourceVal === '__active__') {
   const cp = typeof curProj === 'function' ? curProj() : null;
   const ov = cp?.estimate?.resOverrides || {};
   return { libraryName: (cp?.meta?.district || cp?.meta?.work || 'Local Market') + ' Local Market Rates', overrides: JSON.parse(JSON.stringify(ov)) };
  }
  const libs = typeof getResOverrideLibs === 'function' ? getResOverrideLibs() : {};
  if (!libs[sourceVal]) return null;
  return { libraryName: sourceVal, overrides: JSON.parse(JSON.stringify(libs[sourceVal])) };
 }
 if (type === 'ar') {
  const allAr = mpCollectAnalysedNsItems();
  if (!allAr.length) return null;
  if (sourceVal === '__all__') return { items: allAr };
  const idx = parseInt(sourceVal, 10);
  return allAr[idx] ? { items: [allAr[idx]] } : null;
 }
 if (type === 'ns') {
  if (sourceVal === '__personal_ns__') {
   const arr = (typeof getLocalNsLib === 'function' ? getLocalNsLib() : []).map(x => ({
    code: x.item_no || 'NS',
    category: x.category || 'NS',
    desc: x.description || '',
    unit: x.unit || 'Unit',
    rate: +x.rate || 0,
    source: x.source || 'Personal NS',
    district: x.district || '',
    block: x.block || '',
    brand: x.brand || '',
    analysis: x.analysis || null
   }));
   return arr.length ? { libraryName: 'Personal NS Pack', items: arr } : null;
  }
  const libs = typeof getRateLibraries === 'function' ? getRateLibraries() : {};
  const arr = libs[sourceVal] || [];
  return arr.length ? { libraryName: sourceVal, items: JSON.parse(JSON.stringify(arr)) } : null;
 }
 return null;
}

function computeMpPreviewStats(type, payload) {
 if (!payload) return { itemCount: 0, compCount: 0, subCount: 0, rceTotal: 0, estTotal: 0, sampleCodes: [] };
 const codes = [];
 let rceTotal = 0, estTotal = 0, itemCount = 0, compCount = 0, subCount = 0;
 if (payload.rce && (type === 'project' || type === 'rce')) {
  try {
   const r = calcRce({ rce: payload.rce, meta: payload.meta || {} });
   rceTotal = Math.round(r.grand || 0);
  } catch (_) {}
  itemCount += (payload.rce.items || []).length;
  (payload.rce.items || []).slice(0, 6).forEach(x => { if (x.d || x.cat) codes.push(String(x.d || x.cat).slice(0, 24)); });
 }
 if (payload.estimate && (type === 'project' || type === 'estimate')) {
  const comps = payload.estimate.components || [];
  compCount = comps.length;
  comps.forEach(mc => {
   subCount += (mc.subs || []).length;
   (mc.subs || []).forEach(sc => (sc.items || []).forEach(it => {
    itemCount++;
    if (codes.length < 12 && it.code) codes.push(String(it.code));
   }));
  });
  try {
   const e = calcEst({ estimate: payload.estimate, meta: payload.meta || {} });
   estTotal = Math.round(e.grand || 0);
  } catch (_) {}
 }
 if (type === 'mcd_lcd') {
  const ov = payload.overrides || {};
  const keys = Object.keys(ov);
  itemCount = keys.length;
  keys.slice(0, 12).forEach(k => codes.push(k));
 }
 if (type === 'ar' || type === 'ns') {
  const arr = Array.isArray(payload.items) ? payload.items : [];
  itemCount = arr.length;
  arr.slice(0, 12).forEach(x => { if (x.code) codes.push(String(x.code)); });
 }
 return { itemCount, compCount, subCount, rceTotal, estTotal, sampleCodes: [...new Set(codes)] };
}

function mpSyncPublishSourcePicker() {
 const type = $('mpPubType')?.value || 'project';
 const sel = $('mpPubSource');
 if (!sel) return;
 const opts = [];
 if (type === 'project' || type === 'rce' || type === 'estimate') {
  const cpId = typeof curProj === 'function' ? curProj()?.id : '';
  (PROJECTS || []).forEach(p => {
   const rCnt = (p.rce?.items || []).length;
   let eCnt = 0; (p.estimate?.components || []).forEach(m => (m.subs || []).forEach(s => eCnt += (s.items || []).length));
   if (type === 'rce' && !rCnt) return;
   if (type === 'estimate' && !eCnt) return;
   if (type === 'project' && !rCnt && !eCnt) return;
   opts.push([p.id, `${p.meta?.work || 'Untitled Work'} (RCE: ${rCnt}, DE: ${eCnt})`, p.id === cpId]);
  });
 } else if (type === 'mcd_lcd') {
  const libs = typeof getResOverrideLibs === 'function' ? getResOverrideLibs() : {};
  Object.entries(libs).forEach(([k, v]) => {
   const cnt = Object.keys(v || {}).length;
   if (cnt) opts.push([k, `${k} (${cnt} resources)`, false]);
  });
  const cp = typeof curProj === 'function' ? curProj() : null;
  const curCnt = Object.keys(cp?.estimate?.resOverrides || {}).length;
  if (curCnt) opts.push(['__active__', `Active Project Overrides (${curCnt} resources)`, !opts.length]);
 } else if (type === 'ar') {
  const ars = mpCollectAnalysedNsItems();
  if (ars.length > 1) opts.push(['__all__', `All Analysed Rates (${ars.length} DAR sheets)`, true]);
  ars.forEach((a, i) => opts.push([String(i), `${a.code} — ${a.desc.slice(0, 48)} (₹${f2(a.rate)})`, ars.length === 1 && i === 0]));
 } else if (type === 'ns') {
  const libs = typeof getRateLibraries === 'function' ? getRateLibraries() : {};
  Object.entries(libs).forEach(([k, arr]) => {
   if ((arr || []).length) opts.push([k, `Library: ${k} (${arr.length} items)`, false]);
  });
  const pNs = typeof getLocalNsLib === 'function' ? getLocalNsLib() : [];
  if (pNs.length) opts.push(['__personal_ns__', `My Saved NS Library (${pNs.length} items)`, !opts.length]);
 }
 sel.innerHTML = opts.length
  ? opts.map(([v, l, isSel]) => `<option value="${esc(v)}" ${isSel ? 'selected' : ''}>${esc(l)}</option>`).join('')
  : '<option value="">No eligible data found in workspace</option>';
 mpSyncPublishPreviewSummary();
}

function mpSyncPublishPreviewSummary() {
 const type = $('mpPubType')?.value || 'project';
 const src = $('mpPubSource')?.value || '';
 const payload = src ? buildMpPayload(type, src) : null;
 const stats = computeMpPreviewStats(type, payload);
 const box = $('mpPubSummaryPill');
 if (!box) return;
 if (!payload || !stats.itemCount) {
  box.innerHTML = 'No items available in the selected source yet. Add items in your workspace before sharing.';
  return;
 }
 const parts = [`<b>${stats.itemCount}</b> item(s)`];
 if (stats.compCount) parts.push(`<b>${stats.compCount}</b> component(s) / <b>${stats.subCount}</b> sub-component(s)`);
 if (stats.rceTotal) parts.push(`RCE Total: <b>₹${f2(stats.rceTotal)}</b>`);
 if (stats.estTotal) parts.push(`Est Total: <b>₹${f2(stats.estTotal)}</b>`);
 box.innerHTML = `Ready to Share (${MP_TYPES[type]?.label || type}): ` + parts.join(' • ');
 if ($('mpPubTitle') && !$('mpPubTitle').value.trim()) {
  if (payload.meta?.work) $('mpPubTitle').value = payload.meta.work;
  else if (payload.libraryName) $('mpPubTitle').value = payload.libraryName;
  else if (type === 'ar' && payload.items?.length === 1) $('mpPubTitle').value = `${payload.items[0].code} — ${payload.items[0].desc.slice(0, 60)}`;
 }
 if (payload.meta?.district && $('mpPubDist') && HARYANA_DISTRICTS.includes(payload.meta.district)) {
  $('mpPubDist').value = payload.meta.district;
 }
 if (payload.meta?.area && $('mpPubArea')) $('mpPubArea').value = payload.meta.area;
}

window.openMpPublishModal = (presetType = '') => {
 populateMpStaticSelects();
 if (presetType && $('mpPubType')) $('mpPubType').value = presetType;
 if ($('mpPubTitle')) $('mpPubTitle').value = '';
 if ($('mpPubDesc')) $('mpPubDesc').value = '';
 if ($('mpPubTags')) $('mpPubTags').value = '';
 if (PREFS.district && $('mpPubDist') && HARYANA_DISTRICTS.includes(PREFS.district)) $('mpPubDist').value = PREFS.district;
 if (PREFS.area && $('mpPubArea')) $('mpPubArea').value = PREFS.area;
 mpSyncPublishSourcePicker();
 $('mpPublishModal')?.classList.add('open');
};

function mpFilteredExploreItems() {
 const q = ($('mpSearchInput')?.value || '').trim().toLowerCase();
 const cat = $('mpCatFilter')?.value || 'all';
 const dist = $('mpDistFilter')?.value || 'all';
 const trust = $('mpTrustFilter')?.value || 'all';
 const sort = $('mpSortSel')?.value || 'top';

 const list = (mpItemsCache || []).filter(it => {
  if (it.status && it.status !== 'active') return false;
  if (!MP_VISIBLE_TYPES.has(it.item_type)) return false;
  if (mpActiveTypeFilter !== 'all' && it.item_type !== mpActiveTypeFilter) return false;
  if (cat !== 'all' && it.category !== cat) return false;
  if (dist !== 'all' && it.district !== dist) return false;
  if (mpAuthorFilter && String(it.user_id || it.author_name || '') !== mpAuthorFilter) return false;
  const app = Number(it.approvals_count) || 0;
  if (trust === 'verified' && !it.admin_verified) return false;
  if (trust === 'peer' && app < MP_PEER_THRESHOLD) return false;
  if (trust === 'trusted' && !it.admin_verified && app < MP_PEER_THRESHOLD) return false;
  if (q) {
   const hay = [
    it.title, it.description, it.category, it.district, it.block_tehsil,
    it.author_name, it.author_dept, ...(it.tags || []), ...(it.preview_stats?.sampleCodes || [])
   ].filter(Boolean).join(' ').toLowerCase();
   if (!hay.includes(q)) return false;
  }
  return true;
 });

 list.sort((a, b) => {
  if (sort === 'imports') return (b.imports_count || 0) - (a.imports_count || 0);
  if (sort === 'rating') return (b.avg_rating || 0) - (a.avg_rating || 0) || (b.reviews_count || 0) - (a.reviews_count || 0);
  if (sort === 'approvals') return (b.approvals_count || 0) - (a.approvals_count || 0);
  if (sort === 'newest') return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  return calcMpScore(b) - calcMpScore(a);
 });
 return list;
}

function renderMarketplaceExplore() {
 const items = mpFilteredExploreItems();
 const activeCount = (mpItemsCache || []).filter(x => (!x.status || x.status === 'active') && MP_VISIBLE_TYPES.has(x.item_type)).length;
 if ($('mpTotalCountPill')) {
  $('mpTotalCountPill').textContent = `${activeCount}`;
  $('mpTotalCountPill').title = `${activeCount} listing${activeCount === 1 ? '' : 's'}`;
 }

 const afb = $('mpAuthorFilterBanner');
 if (afb) {
  if (mpAuthorFilter) {
   afb.style.display = 'flex';
   afb.innerHTML = `<div class="bar" style="padding:6px 12px;background:var(--primary-soft);border:1px solid var(--primary-border);border-radius:8px;width:100%;justify-content:space-between;">
    <span style="font-size:12px;color:var(--primary);">Showing listings contributed by <b>${esc(mpAuthorFilter)}</b></span>
    <button type="button" class="btn btn-ghost btn-sm" onclick="mpAuthorFilter='';renderMarketplaceExplore();">Clear Filter</button>
   </div>`;
  } else {
   afb.style.display = 'none';
   afb.innerHTML = '';
  }
 }

 const grid = $('mpCardsGrid');
 if (!grid) return;
 if (!items.length) {
  grid.innerHTML = `<div style="grid-column:1/-1;">${renderEmptyState({
   icon: 'storefront',
   title: activeCount ? 'No Matching Marketplace Listings' : 'Community Marketplace Is Ready',
   subtitle: activeCount ? 'Try clearing search filters or choosing All Types.' : 'Be the first Haryana PWD engineer to share a clean Project, Rough Cost (PAR), or Detailed Estimate!',
   ctaLabel: 'Share / Publish First Item',
   ctaOnclick: 'openMpPublishModal()'
  })}</div>`;
  return;
 }

 grid.innerHTML = items.map(it => {
  const tp = MP_TYPES[it.item_type] || MP_TYPES.ns;
  const st = it.preview_stats || {};
  const valStr = st.estTotal ? `Est ₹${fmtCompactRs(st.estTotal).replace('₹', '')}` : (st.rceTotal ? `RCE ₹${fmtCompactRs(st.rceTotal).replace('₹', '')}` : `${st.itemCount || 0} items`);
  const tagsHtml = (it.tags || []).slice(0, 3).map(t => `<span class="pill pill-gray" style="font-size:10px;padding:1px 6px;">#${esc(t)}</span>`).join('');
  return `<div class="mp-card">
   <div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
     <span class="pill ${tp.pill}" style="font-size:10.5px;display:inline-flex;align-items:center;gap:3px;"><span class="material-icons" style="font-size:12px;">${tp.icon}</span>${esc(tp.short)}</span>
     <div style="display:flex;gap:4px;flex-wrap:wrap;">${mpTrustBadgesHtml(it, true)}</div>
    </div>
    <div class="mp-card-title" onclick="openMpPreview('${esc(it.id)}')">${esc(it.title)}</div>
    <div class="mu" style="font-size:11.5px;margin-top:4px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(it.description || it.category || '')}</div>
    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:7px;">
     <span class="pill pill-gray" style="font-size:10px;">${esc(it.category || 'General')}</span>
     ${it.district && it.district !== 'All Haryana' ? `<span class="pill pill-gray" style="font-size:10px;">${esc(it.district)}</span>` : ''}
     <span class="pill pill-blue" style="font-size:10px;">${esc(valStr)} • ${st.itemCount || 0} items</span>
     ${tagsHtml}
    </div>
   </div>
   <div style="padding-top:8px;border-top:1px solid #f1f5f9;">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:7px;">
     <span class="mu" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">by <b>${esc(it.author_name || 'Engineer')}</b>${it.author_dept ? ` • ${esc(it.author_dept)}` : ''}</span>
     <span class="mu" style="font-size:10.5px;">${it.created_at ? fmtDMY(String(it.created_at).slice(0, 10)) : ''}</span>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
     <div class="mp-stats-strip">
      <span title="Imports"><span class="material-icons" style="font-size:13px;vertical-align:-2px;">download</span> ${it.imports_count || 0}</span>
      <span title="Peer Engineer Approvals"><span class="material-icons" style="font-size:13px;vertical-align:-2px;color:var(--success);">thumb_up</span> ${it.approvals_count || 0}</span>
      <span title="Average Rating"><span class="material-icons" style="font-size:13px;vertical-align:-2px;color:#f59e0b;">star</span> ${Number(it.avg_rating || 0).toFixed(1)} (${it.reviews_count || 0})</span>
     </div>
     <button type="button" class="btn btn-primary btn-sm" onclick="openMpPreview('${esc(it.id)}')">Preview &amp; Import</button>
    </div>
   </div>
  </div>`;
 }).join('');
}

function renderMpLeaderboard() {
 const typeFilter = $('mpLbTypeFilter')?.value || 'all';
 const active = (mpItemsCache || []).filter(it => (!it.status || it.status === 'active') && MP_VISIBLE_TYPES.has(it.item_type) && (typeFilter === 'all' || it.item_type === typeFilter));

 const contribMap = new Map();
 active.forEach(it => {
  const key = it.user_id || it.author_name || 'Engineer';
  if (!contribMap.has(key)) {
   contribMap.set(key, {
    key,
    name: it.author_name || 'Engineer',
    dept: it.author_dept || '',
    listings: 0,
    imports: 0,
    approvals: 0,
    verified: 0,
    ratingSum: 0,
    ratedCount: 0,
    score: 0
   });
  }
  const c = contribMap.get(key);
  c.listings++;
  c.imports += Number(it.imports_count) || 0;
  c.approvals += Number(it.approvals_count) || 0;
  if (it.admin_verified) c.verified++;
  if (Number(it.reviews_count) > 0) {
   c.ratingSum += Number(it.avg_rating) || 0;
   c.ratedCount++;
  }
  c.score += calcMpScore(it);
 });
 const contributors = [...contribMap.values()].sort((a, b) => b.score - a.score || b.imports - a.imports);
 if (typeFilter === 'all') syncUserLeaderboardRank(contributors);

 const podium = $('mpPodiumWrap');
 if (podium) {
  const top3 = contributors.slice(0, 3);
  podium.innerHTML = top3.length ? top3.map((c, idx) => {
   const rCls = idx === 0 ? 'r1' : (idx === 1 ? 'r2' : 'r3');
   const avgR = c.ratedCount ? (c.ratingSum / c.ratedCount).toFixed(1) : '—';
   return `<div class="mp-podium-card ${rCls}" style="cursor:pointer;" onclick="mpFilterByAuthor('${escJsAttr(c.key)}')">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
     <span class="mp-rank-badge">#${idx + 1}</span>
     <span class="pill pill-blue" style="font-family:'Roboto Mono',monospace;">Score ${c.score}</span>
    </div>
    <div style="font-weight:700;font-size:14.5px;color:var(--text);">${esc(c.name)}</div>
    <div class="mu" style="font-size:11.5px;margin-bottom:8px;">${esc(c.dept || 'CivilMate Contributor')}</div>
    <div class="mp-stats-strip">
     <span>${c.listings} shares</span>
     <span>${c.imports} imports</span>
     <span>${c.approvals} approvals</span>
     <span>★ ${avgR}</span>
    </div>
   </div>`;
  }).join('') : '<div class="mu" style="padding:12px;">No ranked contributors for this filter yet.</div>';
 }

 if ($('mpContribTableWrap')) {
  $('mpContribTableWrap').innerHTML = contributors.length
   ? `<table class="std"><thead><tr><th style="width:42px;">Rank</th><th>Engineer</th><th class="r">Shares</th><th class="r">Imports</th><th class="r">Verified</th><th class="r">Score</th></tr></thead><tbody>${contributors.map((c, idx) => `<tr style="cursor:pointer;" onclick="mpFilterByAuthor('${escJsAttr(c.key)}')">
     <td class="c mono"><b>#${idx + 1}</b></td>
     <td><div style="font-weight:700;">${esc(c.name)}</div>${c.dept ? `<div class="mu" style="font-size:10.5px;">${esc(c.dept)}</div>` : ''}</td>
     <td class="r mono">${c.listings}</td>
     <td class="r mono">${c.imports}</td>
     <td class="r mono">${c.verified}</td>
     <td class="r mono" style="color:var(--primary);font-weight:700;">${c.score}</td>
    </tr>`).join('')}</tbody></table>`
   : '<div class="mu" style="padding:14px;">No contributors yet.</div>';
 }

 const topAssets = [...active].sort((a, b) => calcMpScore(b) - calcMpScore(a)).slice(0, 15);
 if ($('mpTopAssetsWrap')) {
  $('mpTopAssetsWrap').innerHTML = topAssets.length
   ? `<table class="std"><thead><tr><th style="width:42px;">#</th><th>Listing &amp; Badges</th><th class="r">Imports</th><th class="r">Rating</th><th class="r">Score</th></tr></thead><tbody>${topAssets.map((it, idx) => `<tr style="cursor:pointer;" onclick="openMpPreview('${esc(it.id)}')">
     <td class="c mono"><b>${idx + 1}</b></td>
     <td><div style="font-weight:700;font-size:12.5px;">${esc(it.title)}</div><div style="margin-top:2px;display:flex;gap:4px;flex-wrap:wrap;"><span class="pill ${MP_TYPES[it.item_type]?.pill || 'pill-gray'}" style="font-size:9.5px;padding:0 5px;">${esc(MP_TYPES[it.item_type]?.short || it.item_type)}</span>${mpTrustBadgesHtml(it, true)}</div></td>
     <td class="r mono">${it.imports_count || 0}</td>
     <td class="r mono">★ ${Number(it.avg_rating || 0).toFixed(1)}</td>
     <td class="r mono" style="color:var(--primary);font-weight:700;">${calcMpScore(it)}</td>
    </tr>`).join('')}</tbody></table>`
   : '<div class="mu" style="padding:14px;">No listings yet.</div>';
 }
}

window.mpFilterByAuthor = key => {
 mpAuthorFilter = key || '';
 setMpSubView('explore');
};

function renderMpMine() {
 const wrap = $('mpMyListWrap');
 if (!wrap) return;
 const uid = sbSession?.user?.id || '';
 const email = (sbSession?.user?.email || '').toLowerCase();
 const mine = (mpItemsCache || []).filter(it => uid && it.user_id === uid);
 if (!mine.length) {
  wrap.innerHTML = renderEmptyState({
   icon: 'campaign',
   title: 'You Have Not Published Anything Yet',
   subtitle: 'Share your RCE, Detailed Estimate, Local Market Rates, Analysed Rates, or NS Rate Pack to help fellow Haryana engineers and earn Leaderboard reputation.',
   ctaLabel: 'Publish Your First Asset',
   ctaOnclick: 'openMpPublishModal()'
  });
  return;
 }
 wrap.innerHTML = `<table class="std"><thead><tr><th>Title</th><th>Type</th><th>District</th><th class="r">Imports</th><th class="r">Approvals</th><th class="r">Rating</th><th>Status</th><th class="r">Actions</th></tr></thead><tbody>${mine.map(it => {
  const tp = MP_TYPES[it.item_type] || MP_TYPES.ns;
  return `<tr>
   <td><b style="cursor:pointer;color:var(--primary);" onclick="openMpPreview('${esc(it.id)}')">${esc(it.title)}</b><div style="margin-top:2px;">${mpTrustBadgesHtml(it, true)}</div></td>
   <td><span class="pill ${tp.pill}">${esc(tp.short)}</span></td>
   <td>${esc(it.district || 'All Haryana')}</td>
   <td class="r mono">${it.imports_count || 0}</td>
   <td class="r mono">${it.approvals_count || 0}</td>
   <td class="r mono">★ ${Number(it.avg_rating || 0).toFixed(1)} (${it.reviews_count || 0})</td>
   <td><span class="pill ${it.status === 'active' ? 'pill-green' : 'pill-amber'}">${esc(it.status || 'active')}</span></td>
   <td class="r" style="white-space:nowrap;">
    <button type="button" class="btn btn-soft btn-sm" onclick="downloadMpPack('${esc(it.id)}')" title="Download .cmpack.json"><span class="material-icons" style="font-size:14px;">download</span></button>
    <button type="button" class="btn btn-danger btn-sm" onclick="deleteMyMpItem('${esc(it.id)}')" title="Unpublish / Delete">×</button>
   </td>
  </tr>`;
 }).join('')}</tbody></table>`;
}

function setMpSubView(mode, skipHistory = false) {
 mpActiveSubView = mode || 'explore';
 $('mpSubNav')?.querySelectorAll('button').forEach(b => {
  const on = b.dataset.mpview === mpActiveSubView;
  b.classList.toggle('on', on);
  b.setAttribute('aria-selected', on ? 'true' : 'false');
 });
 if ($('mp-pane-explore')) $('mp-pane-explore').style.display = mpActiveSubView === 'explore' ? 'block' : 'none';
 if ($('mp-pane-docs')) $('mp-pane-docs').style.display = mpActiveSubView === 'docs' ? 'block' : 'none';
 if ($('mp-pane-leaderboard')) $('mp-pane-leaderboard').style.display = mpActiveSubView === 'leaderboard' ? 'block' : 'none';
 if ($('mp-pane-mine')) $('mp-pane-mine').style.display = mpActiveSubView === 'mine' ? 'block' : 'none';
 const topActs = document.querySelector('#view-marketplace .cm-tabs-actions');
 if (topActs) topActs.style.display = mpActiveSubView === 'docs' ? 'none' : 'flex';
 if (mpActiveSubView === 'explore') renderMarketplaceExplore();
 else if (mpActiveSubView === 'docs') { if (typeof loadDocsHub === 'function') loadDocsHub(); }
 else if (mpActiveSubView === 'leaderboard') renderMpLeaderboard();
 else if (mpActiveSubView === 'mine') renderMpMine();
 if (!skipHistory && typeof window.replaceNavHistory === 'function') window.replaceNavHistory();
}
window.getMpSubView = () => mpActiveSubView;
window.setMpSubView = setMpSubView;

function renderMpPreviewContents(it) {
 const t = it.item_type, pl = it.payload || {};
 const blocks = [];
 if ((t === 'project' || t === 'rce') && pl.rce) {
  const rRows = (pl.rce.items || []).map((ri, i) => `<tr><td class="c">${i + 1}</td><td>${esc(ri.d || ri.cat || 'RCE Item')}</td><td>${esc(ri.u || 'sqm')}</td><td class="r mono">${f2(ri.q || 0)}</td><td class="r mono">₹${f2(ri.r || 0)}</td></tr>`).join('');
  blocks.push(`<div style="padding:8px 10px;background:#eef4ff;font-weight:700;font-size:12px;color:#1e3a8a;border-bottom:1px solid var(--border);">Rough Cost Estimate (PAR) • ${(pl.rce.items || []).length} item(s)</div>
   <table class="std"><thead><tr><th style="width:40px;">#</th><th>Building / Site Item</th><th style="width:65px;">Unit</th><th class="r" style="width:86px;">Qty / Area</th><th class="r" style="width:92px;">Rate</th></tr></thead><tbody>${rRows || '<tr><td colspan="5" class="c mu">No RCE items</td></tr>'}</tbody></table>`);
 }
 if ((t === 'project' || t === 'estimate') && pl.estimate) {
  const rows = []; let sr = 1;
  (pl.estimate.components || []).forEach(mc => {
   rows.push(`<tr class="bill-mc-row"><td colspan="6"><span class="material-icons" style="font-size:14px;vertical-align:-2px;margin-right:4px;">layers</span>${esc(mc.name)}</td></tr>`);
   (mc.subs || []).forEach(sc => {
    rows.push(`<tr class="bill-sc-row"><td colspan="6"><span class="material-icons" style="font-size:13px;vertical-align:-2px;margin-right:4px;">subdirectory_arrow_right</span>${esc(sc.name)}</td></tr>`);
    (sc.items || []).forEach(ei => {
     const q = itemQty(ei, null);
     rows.push(`<tr><td class="c">${sr++}</td><td><span class="pill ${ei.isNs ? 'pill-amber' : 'pill-blue'}" style="font-size:10px;">${esc(ei.code || 'NS')}</span></td><td>${esc(ei.desc || '')}</td><td>${esc(ei.unit || 'Unit')}</td><td class="r mono">${f3(q)}</td><td class="r mono">₹${f2(calcFinalRate(ei))}</td></tr>`);
    });
   });
  });
  blocks.push(`<div style="padding:8px 10px;background:#eff6ff;font-weight:700;font-size:12px;color:#1e3a8a;border-bottom:1px solid var(--border);">Detailed Estimate (HSR / NS Hierarchy)</div>
   <table class="std"><thead><tr><th style="width:40px;">#</th><th style="width:82px;">Code</th><th>Description</th><th style="width:58px;">Unit</th><th class="r" style="width:82px;">Qty</th><th class="r" style="width:88px;">Final Rate</th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="6" class="c mu">No estimate items</td></tr>'}</tbody></table>`);
 }
 if (t === 'mcd_lcd') {
  const entries = Object.entries(pl.overrides || {});
  blocks.push(`<table class="std"><thead><tr><th>Resource ID / Code</th><th>Local Unit</th><th class="r">Conv. Factor</th><th class="r">Local Market Rate (₹)</th></tr></thead><tbody>${entries.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v.localUnit || '—')}</td><td class="r mono">${esc(v.factor || '1')}</td><td class="r mono"><b>${v.localRate !== '' && v.localRate != null ? '₹' + f2(v.localRate) : '—'}</b></td></tr>`).join('') || '<tr><td colspan="4" class="c mu">No resource overrides</td></tr>'}</tbody></table>`);
 }
 if (t === 'ar' || t === 'ns') {
  const arr = Array.isArray(pl.items) ? pl.items : [];
  blocks.push(`<table class="std"><thead><tr><th style="width:40px;">#</th><th style="width:86px;">Code</th><th>Description</th><th style="width:62px;">Unit</th><th class="r" style="width:92px;">Rate (₹)</th></tr></thead><tbody>${arr.map((ns, i) => {
   const arInfo = ns.analysis?.rows?.length ? `<div class="mu" style="font-size:10.5px;margin-top:3px;">DAR (${ns.analysis.rows.length} inputs): Direct W=₹${f2(ns.analysis.W || 0)} • Water ${ns.analysis.waterPct || 0}% • CPOH ${ns.analysis.ohPct || 0}% • Cess ${ns.analysis.cessPct || 0}% • GST ${ns.analysis.gstPct || 0}%</div>` : '';
   return `<tr><td class="c">${i + 1}</td><td><span class="pill pill-amber" style="font-size:10px;">${esc(ns.code || 'NS')}</span></td><td><div>${esc(ns.desc || ns.description || '')}</div>${arInfo}</td><td>${esc(ns.unit || 'Unit')}</td><td class="r mono"><b>₹${f2(ns.rate || 0)}</b></td></tr>`;
  }).join('') || '<tr><td colspan="5" class="c mu">No items</td></tr>'}</tbody></table>`);
 }
 return blocks.join('') || '<div class="mu" style="padding:14px;">No preview data.</div>';
}

function getMpImportModeDefs(item) {
 const hasActive = !!(typeof curProj === 'function' && curProj());
 const t = item.item_type;
 if (t === 'project') {
  const m = [{ id: 'new_project', title: 'Import as New Project Folder (Recommended)', desc: 'Creates a fresh isolated project containing both RCE & Detailed Estimate.' }];
  if (hasActive) {
   m.push({ id: 'only_rce_replace', title: 'Import Only Rough Cost (PAR) into Active Project', desc: 'Replaces your active project RCE while keeping your active Detailed Estimate.' });
   m.push({ id: 'add_main_comp', title: 'Add Detailed Estimate as New Main Component(s) in Active Project', desc: 'Appends the shared components cleanly into your active project Detailed Estimate.' });
  }
  return m;
 }
 if (t === 'rce') {
  const m = [{ id: 'new_project', title: 'Create New Project with This Rough Cost (PAR)', desc: 'Starts a new project folder pre-loaded with this RCE.' }];
  if (hasActive) {
   m.push({ id: 'only_rce_replace', title: 'Replace Active Project Rough Cost (PAR)', desc: 'Overwrites the active project RCE items & conditions.' });
   m.push({ id: 'only_rce_append', title: 'Append RCE Items to Active Project', desc: 'Keeps your existing RCE items and appends the imported ones.' });
  }
  return m;
 }
 if (t === 'estimate') {
  const m = [{ id: 'new_project', title: 'Create New Project with This Detailed Estimate', desc: 'Starts a new project folder loaded with all components & items.' }];
  if (hasActive) {
   m.push({ id: 'add_main_comp', title: 'Add as New Main Component(s) in Active Estimate', desc: 'Appends each Main Component to your current Detailed Estimate.' });
   m.push({ id: 'add_sub_comp', title: 'Add as Sub-Component(s) Under Selected Main Component', desc: 'Places imported items as sub-component(s) inside an existing Main Component.' });
   m.push({ id: 'replace_est', title: 'Replace Active Project Detailed Estimate', desc: 'Replaces components & charges in your active project Detailed Estimate.' });
  }
  return m;
 }
 if (t === 'mcd_lcd') {
  const m = [{ id: 'save_res_lib', title: 'Save to My Resource Rate Libraries', desc: 'Saves under Rate Libraries so you can apply it to any estimate Resources Abstract.' }];
  if (hasActive) m.unshift({ id: 'apply_res_active', title: 'Apply Directly to Active Project & Save Library (Recommended)', desc: 'Updates active project market resource rates + saves a reusable library copy.' });
  return m;
 }
 const m = [{ id: 'save_ns_lib', title: 'Save to My NS Library & Rate Libraries (Recommended)', desc: 'Adds these analysed/NS items to your personal library for quick search in any estimate.' }];
 if (hasActive) m.push({ id: 'add_ns_to_est', title: 'Import Directly into Selected Active Estimate Sub-Component', desc: 'Saves to your library AND inserts items straight into your active Detailed Estimate.' });
 return m;
}

function mpSyncImportTargetControls() {
 const mode = document.querySelector('input[name="mpImportMode"]:checked')?.value || 'new_project';
 const wrap = $('mpPrevImportTargetWrap');
 if (!wrap) return;
 const cp = typeof curProj === 'function' ? curProj() : null;
 const showKeepQty = ['new_project', 'replace_est', 'add_main_comp', 'add_sub_comp'].includes(mode)
  && (mpPreviewItem?.item_type === 'project' || mpPreviewItem?.item_type === 'estimate');
 const needMcPick = (mode === 'add_sub_comp') && cp;
 const needScPick = (mode === 'add_ns_to_est') && cp;

 if (!showKeepQty && !needMcPick && !needScPick) {
  wrap.style.display = 'none';
  wrap.innerHTML = '';
  return;
 }
 wrap.style.display = 'flex';
 const parts = [];
 if (needMcPick) {
  const mcs = cp.estimate?.components || [];
  parts.push(`<label class="fld" style="flex:1;min-width:220px;margin:0;">Target Main Component<select id="mpTargetMcSel" data-native="1">${mcs.length ? mcs.map((m, i) => `<option value="${i}">${esc(m.name)}</option>`).join('') : '<option value="-1">Create 1.0 Imported Component</option>'}</select></label>`);
 }
 if (needScPick) {
  const opts = [];
  (cp.estimate?.components || []).forEach((mc, mi) => (mc.subs || []).forEach((sc, si) => opts.push(`<option value="${mi},${si}">${esc(mc.name)} › ${esc(sc.name)}</option>`)));
  parts.push(`<label class="fld" style="flex:1;min-width:240px;margin:0;">Target Estimate Section<select id="mpTargetScSel" data-native="1">${opts.length ? opts.join('') : '<option value="-1">Create Imported Sub-Component</option>'}</select></label>`);
 }
 if (showKeepQty) {
  parts.push(`<label class="ck" style="margin:0;"><input type="checkbox" id="mpKeepQtyCk" checked> Keep quantities &amp; measurements (uncheck to import as blank template)</label>`);
 }
 wrap.innerHTML = parts.join('');
}

window.openMpPreview = async (idOrObj) => {
 const item = typeof idOrObj === 'string' ? (mpItemsCache || []).find(x => x.id === idOrObj) : idOrObj;
 if (!item) return;
 mpPreviewItem = item;
 const tp = MP_TYPES[item.item_type] || MP_TYPES.ns;
 if ($('mpPrevTitle')) $('mpPrevTitle').textContent = item.title || 'Marketplace Listing';
 if ($('mpPrevBadges')) {
  $('mpPrevBadges').innerHTML = `<span class="pill ${tp.pill}">${esc(tp.label)}</span>`
   + (item.category ? `<span class="pill pill-gray">${esc(item.category)}</span>` : '')
   + (item.district ? `<span class="pill pill-gray">${esc(item.district)}</span>` : '')
   + mpTrustBadgesHtml(item, false);
 }
 if ($('mpPrevMetaLine')) {
  $('mpPrevMetaLine').textContent = `Shared by ${item.author_name || 'Engineer'}${item.author_dept ? ' (' + item.author_dept + ')' : ''} • ${item.created_at ? fmtDMY(String(item.created_at).slice(0, 10)) : 'Offline Pack'}`;
 }
 if ($('mpPrevStatsStrip')) {
  $('mpPrevStatsStrip').innerHTML = `<span><span class="material-icons" style="font-size:14px;vertical-align:-2px;">download</span> ${item.imports_count || 0} imports</span>`
   + `<span><span class="material-icons" style="font-size:14px;vertical-align:-2px;color:var(--success);">thumb_up</span> ${item.approvals_count || 0} approvals</span>`
   + `<span><span class="material-icons" style="font-size:14px;vertical-align:-2px;color:#f59e0b;">star</span> ${Number(item.avg_rating || 0).toFixed(1)} (${item.reviews_count || 0})</span>`;
 }
 if ($('mpPrevRevCnt')) $('mpPrevRevCnt').textContent = item.reviews_count || 0;
 if ($('mpPrevApproveLbl')) $('mpPrevApproveLbl').textContent = mpMyApprovals.has(item.id) ? `Approved (${item.approvals_count || 0})` : `Approve (${item.approvals_count || 0})`;
 if ($('mpPrevDescBox')) $('mpPrevDescBox').textContent = item.description || 'No additional engineering notes provided.';
 if ($('mpPrevContentBox')) $('mpPrevContentBox').innerHTML = renderMpPreviewContents(item);

 const modes = getMpImportModeDefs(item);
 if ($('mpPrevImportModes')) {
  $('mpPrevImportModes').innerHTML = modes.map((md, i) => `<label class="mp-import-opt"><input type="radio" name="mpImportMode" value="${md.id}" ${i === 0 ? 'checked' : ''} style="margin-top:2px;"><div style="flex:1;"><div style="font-weight:700;font-size:12.5px;color:#0f172a;">${esc(md.title)}</div><div class="mu" style="font-size:11.5px;">${esc(md.desc)}</div></div></label>`).join('');
  $('mpPrevImportModes').querySelectorAll('input[name="mpImportMode"]').forEach(r => r.onchange = mpSyncImportTargetControls);
 }
 mpSyncImportTargetControls();

 $('mpPrevTabs')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mpptab === 'contents'));
 if ($('mpPrevPaneContents')) $('mpPrevPaneContents').style.display = 'block';
 if ($('mpPrevPaneReviews')) $('mpPrevPaneReviews').style.display = 'none';
 $('mpPreviewModal')?.classList.add('open');

 loadMpReviews(item.id);
};

async function loadMpReviews(itemId) {
 const box = $('mpPrevReviewsBox');
 if (!box) return;
 let revs = [];
 if (sbClient && !String(itemId).startsWith('local_')) {
  try {
   const { data } = await sbClient.from('marketplace_reviews').select('*').eq('item_id', itemId).order('updated_at', { ascending: false }).limit(50);
   if (Array.isArray(data)) revs = data;
  } catch (_) {}
 }
 mpPreviewReviews = revs;
 box.innerHTML = revs.length ? revs.map(r => `<div style="border:1px solid var(--border);border-radius:9px;padding:10px 12px;background:#fff;">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
   <strong style="font-size:12.5px;">${esc(r.author_name || 'Engineer')}</strong>
   <span style="color:#f59e0b;font-weight:700;font-size:12px;">${'★'.repeat(Math.max(1, Math.min(5, +r.rating || 5)))}${'☆'.repeat(5 - Math.max(1, Math.min(5, +r.rating || 5)))}</span>
  </div>
  ${r.comment ? `<div style="font-size:12px;color:#334155;line-height:1.4;">${esc(r.comment)}</div>` : '<div class="mu" style="font-size:11px;">Rated without comment</div>'}
 </div>`).join('') : '<div class="mu" style="padding:12px;text-align:center;">No reviews yet. Be the first engineer to rate this item!</div>';
}

function executeMpImport(item, mode, opts = {}) {
 if (!item || !item.payload) return { ok: false, msg: 'Invalid package data' };
 const pl = item.payload, keepQty = opts.keepQuantities !== false;
 const t = item.item_type;
 const cp = typeof curProj === 'function' ? curProj() : null;
 let navView = 'projects';

 if (mode === 'new_project') {
  const srcM = pl.meta || {};
  const np = {
   id: mpFreshProjectId(),
   meta: {
    work: srcM.work || item.title || 'Imported Project',
    loc: srcM.loc || '',
    tehsil: item.block_tehsil || srcM.tehsil || '',
    district: item.district || srcM.district || PREFS.district || '',
    dept: srcM.dept || PREFS.dept || 'Haryana PWD (B&R)',
    circle: PREFS.circle || '',
    division: PREFS.division || '',
    subdiv: PREFS.subdiv || '',
    office: PREFS.office || '',
    area: item.area_type || srcM.area || PREFS.area || 'rural',
    date: new Date().toISOString().slice(0, 10)
   },
   rce: pl.rce ? JSON.parse(JSON.stringify(pl.rce)) : { ext: { storeys: 1, fire: '0', height: 3.6, depth: 1.2, sbc: 0, raft: false, pile: false, sulph: false, heavy: false, phBase: 'base' }, items: [], charges: defRceCharges() },
   estimate: pl.estimate ? {
    hsrCharges: JSON.parse(JSON.stringify(pl.estimate.hsrCharges || defDeHsrCharges())),
    nsCharges: JSON.parse(JSON.stringify(pl.estimate.nsCharges || defDeNsCharges())),
    components: mpCloneEstimateComponents(pl.estimate.components || [], keepQty),
    eiMatrix: JSON.parse(JSON.stringify(pl.estimate.eiMatrix || null)),
    resOverrides: JSON.parse(JSON.stringify(pl.estimate.resOverrides || {})),
    unitDivisor: JSON.parse(JSON.stringify(pl.estimate.unitDivisor || { qty: '', unit: 'sqm', desc: '' }))
   } : { hsrCharges: defDeHsrCharges(), nsCharges: defDeNsCharges(), components: [] },
   dnit: defDnitState(),
   variations: [],
   activeVarIdx: 0,
   bill: defBillState(),
   activeBillTab: 'dnit'
  };
  PROJECTS.unshift(np);
  ACTIVE_ID = np.id;
  navView = t === 'rce' ? 'rce' : 'estimate';
 } else if (mode === 'only_rce_replace' && cp && pl.rce) {
  cp.rce = JSON.parse(JSON.stringify(pl.rce));
  navView = 'rce';
 } else if (mode === 'only_rce_append' && cp && pl.rce) {
  cp.rce = cp.rce || { items: [], charges: defRceCharges() };
  cp.rce.items = [...(cp.rce.items || []), ...JSON.parse(JSON.stringify(pl.rce.items || []))];
  navView = 'rce';
 } else if (mode === 'replace_est' && cp && pl.estimate) {
  cp.estimate.hsrCharges = JSON.parse(JSON.stringify(pl.estimate.hsrCharges || cp.estimate.hsrCharges || defDeHsrCharges()));
  cp.estimate.nsCharges = JSON.parse(JSON.stringify(pl.estimate.nsCharges || cp.estimate.nsCharges || defDeNsCharges()));
  cp.estimate.components = mpCloneEstimateComponents(pl.estimate.components || [], keepQty);
  navView = 'estimate';
 } else if (mode === 'add_main_comp' && cp && pl.estimate) {
  const newComps = mpCloneEstimateComponents(pl.estimate.components || [], keepQty);
  cp.estimate.components = [...(cp.estimate.components || []), ...newComps];
  navView = 'estimate';
 } else if (mode === 'add_sub_comp' && cp && pl.estimate) {
  const newComps = mpCloneEstimateComponents(pl.estimate.components || [], keepQty);
  let targetMc = cp.estimate.components?.[opts.mcIdx >= 0 ? opts.mcIdx : 0];
  if (!targetMc) {
   targetMc = { id: 'mc_' + Date.now(), name: item.title || '1.0 Imported Component', subs: [] };
   cp.estimate.components.push(targetMc);
  }
  newComps.forEach(mc => (mc.subs || []).forEach(sc => targetMc.subs.push(sc)));
  navView = 'estimate';
 } else if (mode === 'save_res_lib' || mode === 'apply_res_active') {
  const libNameRaw = String(pl.libraryName || item.title || 'Marketplace Local Market Rates');
  const libName = (libNameRaw === '__proto__' || libNameRaw === 'constructor' || libNameRaw === 'prototype') ? 'Imported Local Market Rates' : libNameRaw;
  const ov = deepSanitizeJson(pl.overrides || {});
  const libs = typeof getResOverrideLibs === 'function' ? getResOverrideLibs() : {};
  libs[libName] = ov;
  if (typeof saveResOverrideLibs === 'function') saveResOverrideLibs(libs);
  if (mode === 'apply_res_active' && cp) {
   cp.estimate.resOverrides = { ...(cp.estimate.resOverrides || {}), ...ov };
   navView = 'reports';
  }
 } else if (mode === 'save_ns_lib' || mode === 'add_ns_to_est') {
  const arr = Array.isArray(pl.items) ? pl.items : [];
  const libNameRaw = String(pl.libraryName || item.title || 'Marketplace NS Pack');
  const libName = (libNameRaw === '__proto__' || libNameRaw === 'constructor' || libNameRaw === 'prototype') ? 'Imported NS Pack' : libNameRaw;
  const rLibs = typeof getRateLibraries === 'function' ? getRateLibraries() : {};
  rLibs[libName] = arr.map(x => ({ code: x.code || 'NS', desc: x.desc || x.description || '', unit: x.unit || 'Unit', rate: +x.rate || 0 }));
  if (typeof saveRateLibraries === 'function') saveRateLibraries(rLibs);
  arr.forEach(x => {
   if (typeof saveLocalNsLib === 'function') {
    saveLocalNsLib({
     item_no: x.code || getNextNsCode('personal'),
     category: x.category || item.category || libName,
     description: x.desc || x.description || '',
     unit: x.unit || 'Unit',
     rate: +x.rate || 0,
     date: new Date().toISOString().slice(0, 10),
     source: libName,
     district: item.district || x.district || '',
     block: item.block_tehsil || x.block || '',
     brand: x.brand || '',
     scope: 'personal',
     isNs: true,
     analysis: x.analysis ? JSON.parse(JSON.stringify(x.analysis)) : null
    });
   }
  });
  if (mode === 'add_ns_to_est' && cp) {
   let scTarget = null;
   if (opts.scLoc && opts.scLoc.includes(',')) {
    const [mi, si] = opts.scLoc.split(',').map(Number);
    scTarget = cp.estimate.components?.[mi]?.subs?.[si] || null;
   }
   if (!scTarget) {
    if (!cp.estimate.components.length) cp.estimate.components.push({ id: 'mc_' + Date.now(), name: '1.0 Imported Works', subs: [] });
    if (!cp.estimate.components[0].subs.length) cp.estimate.components[0].subs.push({ id: 'sc_' + Date.now(), name: libName, items: [] });
    scTarget = cp.estimate.components[0].subs[0];
   }
   arr.forEach((x, idx) => {
    scTarget.items.push({
     id: 'it_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
     code: x.code || 'NS',
     source: libName,
     isNs: true,
     desc: x.desc || x.description || '',
     unit: x.unit || 'Unit',
     rates: { 'NS Rate': +x.rate || 0 },
     rateType: 'NS Rate',
     baseRate: +x.rate || 0,
     factor: 1,
     premPct: 0,
     rate: +x.rate || 0,
     unitSys: PREFS.deUnit || 'metric',
     meas: [],
     analysis: x.analysis ? JSON.parse(JSON.stringify(x.analysis)) : null
    });
   });
   navView = 'estimate';
  }
 } else {
  return { ok: false, msg: 'Select an active project before using this import mode' };
 }

 if (typeof saveProjectsLocal === 'function') saveProjectsLocal();
 if (typeof renderAll === 'function') renderAll();
 return { ok: true, navView };
}

async function recordMpImport(itemId, mode) {
 const item = (mpItemsCache || []).find(x => x.id === itemId);
 if (item) item.imports_count = (Number(item.imports_count) || 0) + 1;
 saveMpLocalCache(mpItemsCache);
 if (sbClient && sbSession?.user && !String(itemId).startsWith('local_')) {
  try {
   const { data, error } = await sbClient.rpc('mp_record_import', { p_item_id: itemId, p_mode: mode });
   if (!error && data?.imports_count != null && item) item.imports_count = data.imports_count;
  } catch (_) {}
 }
}

window.toggleMpApproval = async (itemId) => {
 const item = (mpItemsCache || []).find(x => x.id === itemId);
 if (!item) return;
 if (sbClient && sbSession?.user && !String(itemId).startsWith('local_')) {
  try {
   const { data, error } = await sbClient.rpc('mp_toggle_approval', { p_item_id: itemId });
   if (!error && data) {
    if (data.approved) mpMyApprovals.add(itemId); else mpMyApprovals.delete(itemId);
    item.approvals_count = Number(data.approvals_count) || 0;
    openMpPreview(item);
    setMpSubView(mpActiveSubView, true);
    toast(data.approved ? 'Approved & endorsed this item!' : 'Removed approval');
    return;
   }
  } catch (_) {}
 }
 if (mpMyApprovals.has(itemId)) {
  mpMyApprovals.delete(itemId);
  item.approvals_count = Math.max(0, (item.approvals_count || 0) - 1);
 } else {
  mpMyApprovals.add(itemId);
  item.approvals_count = (item.approvals_count || 0) + 1;
 }
 saveMpLocalCache(mpItemsCache);
 openMpPreview(item);
 setMpSubView(mpActiveSubView, true);
 if (typeof window.syncUserLeaderboardRankFromItems === 'function') window.syncUserLeaderboardRankFromItems(mpItemsCache);
};

window.downloadMpPack = (idOrObj) => {
 const it = typeof idOrObj === 'string' ? (mpItemsCache || []).find(x => x.id === idOrObj) : idOrObj;
 if (!it) return;
 const pack = {
  cmpack_version: 2,
  item_type: it.item_type,
  title: it.title,
  category: it.category,
  district: it.district,
  block_tehsil: it.block_tehsil || '',
  area_type: it.area_type || 'rural',
  description: it.description || '',
  tags: it.tags || [],
  author_name: it.author_name || 'CivilMate Engineer',
  payload: it.payload,
  preview_stats: it.preview_stats || computeMpPreviewStats(it.item_type, it.payload)
 };
 const a = document.createElement('a');
 a.href = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }));
 a.download = (it.title || 'civilmate_pack').replace(/[^a-z0-9_-]+/gi, '_') + '.cmpack.json';
 a.click();
 toast('Downloaded shareable .cmpack.json file!');
};

window.deleteMyMpItem = async (id) => {
 if (!confirm('Remove this listing from CivilMate Marketplace?')) return;
 if (sbClient && sbSession?.user && !String(id).startsWith('local_')) {
  try { await sbClient.from('marketplace_items').delete().eq('id', id); } catch (_) {}
 }
 mpItemsCache = mpItemsCache.filter(x => x.id !== id);
 saveMpLocalCache(mpItemsCache);
 renderMpMine();
 renderMarketplaceExplore();
 toast('Removed listing from Marketplace');
};

window.loadMarketplaceView = async () => {
 populateMpStaticSelects();
 const notice = $('mpCloudNotice');
 if (sbClient && sbSession?.user) {
  try {
   const [{ data: rows, error }, { data: apps }, { data: reps }] = await Promise.all([
    sbClient.from('marketplace_items').select('id,user_id,author_name,author_dept,author_district,item_type,category,title,description,tags,district,block_tehsil,area_type,payload,preview_stats,imports_count,approvals_count,reviews_count,avg_rating,spam_reports_count,admin_verified,admin_verified_by,admin_verified_at,status,created_at,updated_at').order('created_at', { ascending: false }).limit(200),
    sbClient.from('marketplace_approvals').select('item_id').eq('user_id', sbSession.user.id),
    sbClient.from('marketplace_reports').select('item_id').eq('user_id', sbSession.user.id)
   ]);
   if (error) throw error;
   mpCloudAvailable = true;
   mpItemsCache = Array.isArray(rows) ? rows : [];
   saveMpLocalCache(mpItemsCache);
   mpMyApprovals = new Set((apps || []).map(x => x.item_id));
   mpMyReports = new Set((reps || []).map(x => x.item_id));
   if (notice) notice.style.display = 'none';
  } catch (err) {
   mpCloudAvailable = false;
   mpItemsCache = loadMpLocalCache();
   if (notice) {
    const isAdmin = typeof ADMIN_EMAILS !== 'undefined' && ADMIN_EMAILS.includes((sbSession?.user?.email || '').toLowerCase());
    notice.style.display = 'block';
    notice.innerHTML = `<div style="padding:9px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:9px;font-size:12px;color:#92400e;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
     <span><b>Local Marketplace Mode:</b> Cloud Marketplace tables not yet initialized (${esc(err.message || 'run SQL schema')}). You can still share/import via <code>.cmpack.json</code> files!</span>
     ${isAdmin ? '<button type="button" class="btn btn-soft btn-sm" onclick="copyMarketplaceSql()">Copy Supabase SQL</button>' : ''}
    </div>`;
   }
  }
 } else {
  mpItemsCache = loadMpLocalCache();
 }
 setMpSubView(mpActiveSubView, true);
 if (typeof window.syncUserLeaderboardRankFromItems === 'function') window.syncUserLeaderboardRankFromItems(mpItemsCache);
};

// Admin Console Marketplace Moderation + SQL Setup Copy
window.copyMarketplaceSql = async () => {
 try {
  const res = await fetch('archive/sql/supabase_marketplace.sql');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const sql = await res.text();
  await navigator.clipboard?.writeText(sql);
  toast('Copied supabase_marketplace.sql! Paste & Run in Supabase SQL Editor.');
 } catch (_) {
  toast('Open archive/sql/supabase_marketplace.sql from repo and run in Supabase SQL Editor.');
 }
};

let admMpReportsMap = {};
window.getAdmMpCache = () => admMpCache || [];
window.renderAdmMarketplace = () => {
 const wrap = $('admMpTableWrap');
 if (!wrap) return;
 const q = ($('admMpSearch')?.value || '').trim().toLowerCase();
 const typeF = $('admMpTypeFilter')?.value || 'all';
 const sortF = $('admMpSort')?.value || 'reports';
 const all = admMpCache || [];
 const flaggedCnt = all.filter(it => it.status === 'flagged' || (it.spam_reports_count || 0) > 0).length;
 const verCnt = all.filter(it => !!it.admin_verified).length;
 const pendCnt = all.filter(it => !it.admin_verified && it.status !== 'hidden').length;
 const totImports = all.reduce((s, it) => s + (Number(it.imports_count) || 0), 0);
 if ($('admMpSummary')) {
  $('admMpSummary').innerHTML =
   `<span class="adm-mini-stat">Total <strong>${all.length}</strong></span>` +
   `<span class="adm-mini-stat">Verified <strong style="color:var(--success);">${verCnt}</strong></span>` +
   `<span class="adm-mini-stat">Pending <strong style="color:var(--warning);">${pendCnt}</strong></span>` +
   `<span class="adm-mini-stat">Flagged <strong style="color:${flaggedCnt ? 'var(--danger)' : 'inherit'};">${flaggedCnt}</strong></span>` +
   `<span class="adm-mini-stat">Imports <strong style="color:var(--primary);">${totImports}</strong></span>`;
 }
 const rows = all.filter(it => {
  if (admMpFilter === 'flagged' && !(it.status === 'flagged' || (it.spam_reports_count || 0) > 0)) return false;
  if (admMpFilter === 'unverified' && !(!it.admin_verified && it.status !== 'hidden')) return false;
  if (admMpFilter === 'verified' && !it.admin_verified) return false;
  if (typeF !== 'all' && it.item_type !== typeF) return false;
  if (q && !`${it.title || ''} ${it.author_name || ''} ${it.user_email || ''} ${it.category || ''}`.toLowerCase().includes(q)) return false;
  return true;
 }).sort((a, b) => {
  if (sortF === 'imports') return (b.imports_count || 0) - (a.imports_count || 0);
  if (sortF === 'newest') return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  return (b.spam_reports_count || 0) - (a.spam_reports_count || 0) || new Date(b.created_at || 0) - new Date(a.created_at || 0);
 });
 if ($('admMpCountLbl')) $('admMpCountLbl').textContent = `Showing ${rows.length} of ${all.length} listing(s)`;
 wrap.innerHTML = rows.length ? rows.map(it => {
  const tp = MP_TYPES[it.item_type] || MP_TYPES.ns;
  const isFlagged = it.status === 'flagged' || (it.spam_reports_count || 0) > 0;
  const reps = admMpReportsMap[String(it.id)] || [];
  const repHtml = isFlagged ? `<div class="adm-doc-rep-box"><strong>${it.spam_reports_count || reps.length} report(s)</strong>${reps.length ? ' — ' + reps.slice(0, 3).map(r => `${esc(r.reason || 'Reported')}${r.details ? ` (${esc(String(r.details).slice(0, 60))})` : ''}`).join(' · ') : ' — flagged for moderation review'}</div>` : '';
  const dtStr = it.created_at ? fmtDMY(String(it.created_at).slice(0, 10)) : '—';
  const authorKey = escJsAttr(it.user_id || it.user_email || '');
  return `<div class="adm-mp-card ${isFlagged ? 'is-flagged' : ''}">
   <div class="adm-mp-top">
    <div style="min-width:240px;flex:1;">
     <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
      <span class="pill ${tp.pill}" style="font-size:10px;">${esc(tp.short)}</span>
      <strong style="font-size:13.2px;color:var(--text);">${esc(it.title)}</strong>
      ${mpTrustBadgesHtml(it, false)}
      ${it.status === 'hidden' ? '<span class="pill pill-gray" style="font-size:9.5px;">Hidden</span>' : ''}
     </div>
     <div class="mu" style="font-size:11.4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <span>by <button type="button" class="adm-user-btn" onclick="window.openAdmUserInspector?.('${authorKey}')"><b>${esc(it.author_name || it.user_email || 'Engineer')}</b></button></span>
      <span>• ${esc(dtStr)}</span>
      <span>• Imports: <b>${it.imports_count || 0}</b></span>
      <span>• Approvals: <b>${it.approvals_count || 0}</b></span>
      <span>• ★ ${Number(it.avg_rating || 0).toFixed(1)}</span>
      <span>• Reports: <b style="color:${(it.spam_reports_count || 0) > 0 ? 'var(--danger)' : 'inherit'};">${it.spam_reports_count || 0}</b></span>
     </div>
     ${repHtml}
    </div>
    <div class="bar" style="gap:6px;flex-wrap:wrap;">
     <button type="button" class="btn btn-ghost btn-sm" onclick="openMpPreview('${esc(it.id)}')" title="Inspect full listing preview"><span class="material-icons" style="font-size:14px;">visibility</span> Preview</button>
     <button type="button" class="btn ${it.admin_verified ? 'btn-ghost' : 'btn-primary'} btn-sm" onclick="admToggleMpVerify('${esc(it.id)}',${!it.admin_verified})">${it.admin_verified ? 'Unverify' : 'Verify'}</button>
     ${it.status !== 'active' ? `<button type="button" class="btn btn-soft btn-sm" onclick="admSetMpStatus('${esc(it.id)}','active')">Restore</button>` : `<button type="button" class="btn btn-soft btn-sm" onclick="admSetMpStatus('${esc(it.id)}','hidden')">Hide</button>`}
     <button type="button" class="btn btn-danger btn-sm" onclick="admDeleteMpItem('${esc(it.id)}')">Delete</button>
    </div>
   </div>
  </div>`;
 }).join('') : '<div class="mu" style="padding:14px;">No Marketplace listings match this filter.</div>';
};

window.loadAdmMarketplace = async () => {
 if (!sbClient || !sbSession?.user || (typeof window.isCurrentUserAdmin === 'function' && !window.isCurrentUserAdmin())) return;
 try {
  const [itRes, repRes] = await Promise.all([
   sbClient.from('marketplace_items').select('*').order('spam_reports_count', { ascending: false }).order('created_at', { ascending: false }).limit(200),
   sbClient.from('marketplace_reports').select('item_id,reason,details,created_at').order('created_at', { ascending: false }).limit(300).then(r => r, () => ({ data: [] }))
  ]);
  admMpReportsMap = {};
  (repRes?.data || []).forEach(r => {
   const k = String(r.item_id || '');
   if (!k) return;
   if (!admMpReportsMap[k]) admMpReportsMap[k] = [];
   admMpReportsMap[k].push(r);
  });
  if (!itRes.error && Array.isArray(itRes.data)) {
   admMpCache = itRes.data;
   renderAdmMarketplace();
   if (typeof window.renderAdmOverview === 'function') window.renderAdmOverview();
  }
 } catch (_) {}
};

window.admToggleMpVerify = async (id, nextVal) => {
 if (!sbClient || (typeof window.isCurrentUserAdmin === 'function' && !window.isCurrentUserAdmin())) return;
 const email = sbSession?.user?.email || 'Admin';
 const { error } = await sbClient.from('marketplace_items').update({
  admin_verified: !!nextVal,
  admin_verified_by: nextVal ? email : '',
  admin_verified_at: nextVal ? new Date().toISOString() : null
 }).eq('id', id);
 if (error) { toast('Update failed: ' + error.message); return; }
 toast(nextVal ? 'Verified by CivilMate!' : 'Verification removed');
 loadAdmMarketplace();
 loadMarketplaceView();
};

window.admSetMpStatus = async (id, st) => {
 if (!sbClient || (typeof window.isCurrentUserAdmin === 'function' && !window.isCurrentUserAdmin())) return;
 const upd = st === 'active' ? { status: 'active', spam_reports_count: 0 } : { status: st };
 const { error } = await sbClient.from('marketplace_items').update(upd).eq('id', id);
 if (error) { toast('Status update failed: ' + error.message); return; }
 toast('Marketplace item status set to ' + st);
 loadAdmMarketplace();
 loadMarketplaceView();
};

window.admDeleteMpItem = async (id) => {
 if (!sbClient || (typeof window.isCurrentUserAdmin === 'function' && !window.isCurrentUserAdmin()) || !confirm('Permanently delete this Marketplace listing?')) return;
 const { error } = await sbClient.from('marketplace_items').delete().eq('id', id);
 if (error) { toast('Delete failed: ' + error.message); return; }
 toast('Deleted Marketplace listing');
 loadAdmMarketplace();
 loadMarketplaceView();
};

// Event Bindings
$('btnMpOpenPublish')?.addEventListener('click', () => openMpPublishModal());
$('mpPubType')?.addEventListener('change', () => { if ($('mpPubTitle')) $('mpPubTitle').value = ''; mpSyncPublishSourcePicker(); });
$('mpPubSource')?.addEventListener('change', () => { if ($('mpPubTitle')) $('mpPubTitle').value = ''; mpSyncPublishPreviewSummary(); });
$('mpSubNav')?.addEventListener('click', e => { const b = e.target.closest('[data-mpview]'); if (b) setMpSubView(b.dataset.mpview); });
$('mpTypeChips')?.addEventListener('click', e => {
 const b = e.target.closest('[data-mptype]'); if (!b) return;
 mpActiveTypeFilter = b.dataset.mptype;
 $('mpTypeChips').querySelectorAll('.mp-chip').forEach(x => x.classList.toggle('on', x === b));
 renderMarketplaceExplore();
});
['mpSearchInput', 'mpCatFilter', 'mpDistFilter', 'mpTrustFilter', 'mpSortSel'].forEach(id => {
 $(id)?.addEventListener(id === 'mpSearchInput' ? 'input' : 'change', renderMarketplaceExplore);
});
$('mpLbTypeFilter')?.addEventListener('change', renderMpLeaderboard);

$('btnMpDownloadPack')?.addEventListener('click', () => {
 const type = $('mpPubType')?.value || 'project', src = $('mpPubSource')?.value || '';
 const payload = src ? buildMpPayload(type, src) : null;
 if (!payload) { toast('Select valid workspace data first'); return; }
 const title = $('mpPubTitle')?.value.trim() || payload.meta?.work || payload.libraryName || 'CivilMate Pack';
 downloadMpPack({
  item_type: type,
  title,
  category: $('mpPubCat')?.value || MP_CATEGORIES[0],
  district: $('mpPubDist')?.value || 'All Haryana',
  block_tehsil: $('mpPubBlock')?.value.trim() || '',
  area_type: $('mpPubArea')?.value || 'rural',
  description: $('mpPubDesc')?.value.trim() || '',
  tags: ($('mpPubTags')?.value || '').split(',').map(x => x.trim()).filter(Boolean),
  author_name: ((PREFS.firstName || '') + ' ' + (PREFS.lastName || '')).trim() || 'CivilMate Engineer',
  payload
 });
});

$('btnMpPublishCloud')?.addEventListener('click', async () => {
 const type = $('mpPubType')?.value || 'project', src = $('mpPubSource')?.value || '';
 const payload = src ? buildMpPayload(type, src) : null;
 if (!payload) { toast('Select valid workspace data to publish'); return; }
 const title = $('mpPubTitle')?.value.trim() || payload.meta?.work || payload.libraryName || '';
 if (!title) { toast('Enter a listing title'); return; }
 const stats = computeMpPreviewStats(type, payload);
 const tags = ($('mpPubTags')?.value || '').split(',').map(x => x.trim()).filter(Boolean);
 const authorName = ((PREFS.firstName || '') + ' ' + (PREFS.lastName || '')).trim() || sbSession?.user?.user_metadata?.full_name || 'CivilMate Engineer';
 const row = {
  user_id: sbSession?.user?.id || 'local_user',
  user_email: '',
  author_name: authorName,
  author_dept: PREFS.dept || '',
  author_district: PREFS.district || '',
  item_type: type,
  category: $('mpPubCat')?.value || MP_CATEGORIES[0],
  title,
  description: $('mpPubDesc')?.value.trim() || '',
  tags,
  district: $('mpPubDist')?.value || 'All Haryana',
  block_tehsil: $('mpPubBlock')?.value.trim() || '',
  area_type: $('mpPubArea')?.value || 'rural',
  payload,
  preview_stats: stats
 };
 if (sbClient && sbSession?.user) {
  try {
   const { data, error } = await sbClient.from('marketplace_items').insert([row]).select().single();
   if (!error && data) {
    mpItemsCache.unshift(data);
    saveMpLocalCache(mpItemsCache);
    $('mpPublishModal')?.classList.remove('open');
    setMpSubView('explore');
    toast(`Published "${title}" to CivilMate Marketplace!`);
    return;
   }
  } catch (_) {}
 }
 const localRow = {
  ...row,
  id: 'local_' + Date.now(),
  imports_count: 0,
  approvals_count: 0,
  reviews_count: 0,
  avg_rating: 0,
  spam_reports_count: 0,
  admin_verified: false,
  status: 'active',
  created_at: new Date().toISOString()
 };
 mpItemsCache.unshift(localRow);
 saveMpLocalCache(mpItemsCache);
 $('mpPublishModal')?.classList.remove('open');
 setMpSubView('explore');
 downloadMpPack(localRow);
 toast('Saved locally & downloaded .cmpack.json (run supabase_marketplace.sql to enable Cloud Marketplace sync).');
});

$('mpImportFile')?.addEventListener('change', e => {
 const f = e.target.files?.[0];
 e.target.value = '';
 if (!f) return;
 const r = new FileReader();
 r.onload = () => {
  try {
   const raw = deepSanitizeJson(JSON.parse(r.result));
   let itemObj = null;
   if (raw && raw.cmpack_version && raw.payload) {
    itemObj = {
     id: 'local_file_' + Date.now(),
     item_type: raw.item_type || 'ns',
     title: raw.title || f.name.replace(/\.(cmpack|cmlib|json)+$/gi, ''),
     category: raw.category || 'General Market Rates',
     district: raw.district || 'All Haryana',
     block_tehsil: raw.block_tehsil || '',
     area_type: raw.area_type || 'rural',
     description: raw.description || '',
     tags: raw.tags || [],
     author_name: raw.author_name || 'Imported File',
     payload: raw.payload,
     preview_stats: raw.preview_stats || computeMpPreviewStats(raw.item_type || 'ns', raw.payload),
     imports_count: 0,
     approvals_count: 0,
     reviews_count: 0,
     avg_rating: 0
    };
   } else {
    const arr = Array.isArray(raw?.items) ? raw.items : (Array.isArray(raw) ? raw : []);
    if (!arr.length) { toast('No items found in uploaded JSON pack'); return; }
    const ttl = raw?.title || f.name.replace(/\.(cmpack|cmlib|json)+$/gi, '');
    const payload = { libraryName: ttl, items: arr };
    itemObj = {
     id: 'local_file_' + Date.now(),
     item_type: 'ns',
     title: ttl,
     category: raw?.category || 'General Market Rates',
     district: 'All Haryana',
     description: raw?.desc || 'Imported JSON Rate Pack',
     author_name: raw?.author || 'File Import',
     payload,
     preview_stats: computeMpPreviewStats('ns', payload),
     imports_count: 0,
     approvals_count: 0,
     reviews_count: 0,
     avg_rating: 0
    };
   }
   openMpPreview(itemObj);
  } catch (_) {
   toast('Invalid .cmpack.json / .cmlib.json file');
  }
 };
 r.readAsText(f);
});

$('mpPrevTabs')?.addEventListener('click', e => {
 const b = e.target.closest('[data-mpptab]'); if (!b) return;
 $('mpPrevTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
 $('mpPrevPaneContents').style.display = b.dataset.mpptab === 'contents' ? 'block' : 'none';
 $('mpPrevPaneReviews').style.display = b.dataset.mpptab === 'reviews' ? 'block' : 'none';
});
$('btnMpPrevApprove')?.addEventListener('click', () => { if (mpPreviewItem) toggleMpApproval(mpPreviewItem.id); });
$('btnMpPrevDownload')?.addEventListener('click', () => { if (mpPreviewItem) downloadMpPack(mpPreviewItem); });
$('btnMpPrevReport')?.addEventListener('click', () => {
 if (!mpPreviewItem) return;
 if ($('mpRepDetails')) $('mpRepDetails').value = '';
 $('mpReportModal')?.classList.add('open');
});
$('btnMpConfirmImport')?.addEventListener('click', async () => {
 if (!mpPreviewItem) return;
 const mode = document.querySelector('input[name="mpImportMode"]:checked')?.value || 'new_project';
 const keepQuantities = $('mpKeepQtyCk') ? $('mpKeepQtyCk').checked : true;
 const mcIdx = $('mpTargetMcSel') ? parseInt($('mpTargetMcSel').value, 10) : 0;
 const scLoc = $('mpTargetScSel') ? $('mpTargetScSel').value : '';
 const res = executeMpImport(mpPreviewItem, mode, { keepQuantities, mcIdx, scLoc });
 if (!res.ok) { toast(res.msg || 'Import failed'); return; }
 await recordMpImport(mpPreviewItem.id, mode);
 $('mpPreviewModal')?.classList.remove('open');
 setMpSubView(mpActiveSubView, true);
 if (res.navView && res.navView !== 'projects' && typeof switchView === 'function') switchView(res.navView);
 toast(`Imported "${mpPreviewItem.title}"!`);
});

$('mpStarPicker')?.addEventListener('click', e => {
 const b = e.target.closest('[data-star]'); if (!b) return;
 mpSelectedStars = parseInt(b.dataset.star, 10) || 5;
 $('mpStarPicker').querySelectorAll('.mp-star-btn').forEach(x => x.classList.toggle('on', parseInt(x.dataset.star, 10) <= mpSelectedStars));
});
$('btnMpSubmitReview')?.addEventListener('click', async () => {
 if (!mpPreviewItem) return;
 const comment = $('mpRevComment')?.value.trim() || '';
 const authorName = ((PREFS.firstName || '') + ' ' + (PREFS.lastName || '')).trim() || (sbSession?.user?.email || 'Engineer');
 if (sbClient && sbSession?.user && !String(mpPreviewItem.id).startsWith('local_')) {
  try {
   const { data, error } = await sbClient.rpc('mp_submit_review', {
    p_item_id: mpPreviewItem.id,
    p_rating: mpSelectedStars,
    p_comment: comment,
    p_author_name: authorName
   });
   if (!error && data) {
    mpPreviewItem.reviews_count = data.reviews_count;
    mpPreviewItem.avg_rating = data.avg_rating;
    if ($('mpRevComment')) $('mpRevComment').value = '';
    openMpPreview(mpPreviewItem);
    $('mpPrevTabs')?.querySelector('[data-mpptab="reviews"]')?.click();
    setMpSubView(mpActiveSubView, true);
    toast('Review submitted!');
    return;
   }
  } catch (_) {}
 }
 toast('Sign in to Cloud Marketplace to submit persistent reviews');
});

$('btnMpSubmitReport')?.addEventListener('click', async () => {
 if (!mpPreviewItem) return;
 const reason = $('mpRepReason')?.value || 'Spam / Irrelevant';
 const details = $('mpRepDetails')?.value.trim() || '';
 if (sbClient && sbSession?.user && !String(mpPreviewItem.id).startsWith('local_')) {
  try {
   const { data, error } = await sbClient.rpc('mp_report_spam', {
    p_item_id: mpPreviewItem.id,
    p_reason: reason,
    p_details: details
   });
   if (!error && data) {
    mpMyReports.add(mpPreviewItem.id);
    mpPreviewItem.spam_reports_count = data.spam_reports_count;
    mpPreviewItem.status = data.status;
    $('mpReportModal')?.classList.remove('open');
    $('mpPreviewModal')?.classList.remove('open');
    loadMarketplaceView();
    toast(data.status === 'flagged' ? 'Report submitted — listing auto-flagged for Admin review.' : 'Report submitted to CivilMate Admin.');
    return;
   }
  } catch (_) {}
 }
 $('mpReportModal')?.classList.remove('open');
 toast('Report recorded.');
});

$('admMpFilterToggle')?.addEventListener('click', e => {
 const b = e.target.closest('[data-ampf]'); if (!b) return;
 admMpFilter = b.dataset.ampf;
 $('admMpFilterToggle').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
 renderAdmMarketplace();
});
$('btnAdmCopyMpSql')?.addEventListener('click', () => copyMarketplaceSql());
$('admMpSearch')?.addEventListener('input', () => renderAdmMarketplace());
$('admMpTypeFilter')?.addEventListener('change', () => renderAdmMarketplace());
$('admMpSort')?.addEventListener('change', () => renderAdmMarketplace());

// Top-3 Community Leaderboard Metallic Ring Sync (Gold #1 / Silver #2 / Bronze #3)
window.USER_LEADERBOARD_RANK = null;
function syncUserLeaderboardRank(contributors) {
 const uid = sbSession?.user?.id || '';
 const email = (sbSession?.user?.email || '').toLowerCase();
 if (!uid && !email) { window.USER_LEADERBOARD_RANK = null; window.applyProfileRankRing?.(); return; }
 const idx = (contributors || []).findIndex(c => (uid && c.key === uid));
 if (idx >= 0 && idx < 3) {
  const tiers = ['gold', 'silver', 'bronze'];
  window.USER_LEADERBOARD_RANK = { rank: idx + 1, tier: tiers[idx], score: contributors[idx].score };
 } else {
  window.USER_LEADERBOARD_RANK = null;
 }
 window.applyProfileRankRing?.();
}
window.syncUserLeaderboardRankFromItems = items => {
 const active = (items || []).filter(it => (!it.status || it.status === 'active') && MP_VISIBLE_TYPES.has(it.item_type));
 const contribMap = new Map();
 active.forEach(it => {
  const key = it.user_id || it.author_name || 'Engineer';
  if (!contribMap.has(key)) contribMap.set(key, { key, imports: 0, score: 0 });
  const c = contribMap.get(key);
  c.imports += Number(it.imports_count) || 0;
  c.score += calcMpScore(it);
 });
 const sorted = [...contribMap.values()].sort((a, b) => b.score - a.score || b.imports - a.imports);
 syncUserLeaderboardRank(sorted);
};
let _lbRankFetched = false;
window.refreshMyLeaderboardRank = async force => {
 if (!sbClient || !sbSession?.user) return;
 if (_lbRankFetched && !force) { window.applyProfileRankRing?.(); return; }
 _lbRankFetched = true;
 try {
  const { data, error } = await sbClient
   .from('marketplace_items')
   .select('user_id,author_name,item_type,status,imports_count,approvals_count,admin_verified,avg_rating,reviews_count')
   .eq('status', 'active')
   .limit(500);
  if (!error && Array.isArray(data)) {
   window.syncUserLeaderboardRankFromItems(data);
  }
 } catch (_) {}
};
