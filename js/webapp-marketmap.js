// CivilMate India — Interactive 25-Region Haryana (+ Hansi, Chandigarh & Delhi) Market Rate Map
// Powered by projected GeoJSON vector boundaries (window.HARYANA_MAP_DATA) and anonymized
// Supabase RPC get_haryana_market_rates() (strictly excludes rates older than 1 year).
(function initHaryanaMarketMap() {
 'use strict';

 const QUICK_PICKS = [
  { code: 'B0029', label: 'Cement OPC-43' },
  { code: 'B0036', label: 'Coarse Sand' },
  { code: 'B0041', label: 'TMT Fe-500D' },
  { code: 'LB032', label: 'Mason' },
  { code: 'LB008', label: 'Beldar' }
 ];

 const DEPTS = [
  'All Departments',
  'Haryana PWD (B&R)',
  'Development and Panchayat, Haryana',
  'PHED Haryana',
  'Irrigation & WRD Haryana',
  'ULB / Municipal',
  'HSVP / HSAMB'
 ];

 const MARKET_UNIT_PRESETS = {
  tonne: { unit: 'Bag 50kg', fac: 20 },
  mt: { unit: 'Bag 50kg', fac: 20 },
  quintal: { unit: 'Kg', fac: 100 },
  cum: { unit: 'Cft', fac: 35.315 },
  sqm: { unit: 'Sqft', fac: 10.764 },
  rmt: { unit: 'Rft', fac: 3.281 }
 };

 const mapInstances = new WeakMap();
 const activeMapRefreshers = new Map();
 window.refreshAllHaryanaMaps = () => {
  activeMapRefreshers.forEach((fn, el) => {
   if (!el?.isConnected) { activeMapRefreshers.delete(el); return; }
   if (el.offsetParent === null) return;
   try { fn(); } catch (_) {}
  });
 };

 function calcMedian(nums) {
  if (!nums.length) return 0;
  const s = nums.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
 }

 function buildLocalFallbackRows(st) {
  const local = typeof window.getLocalRatesList === 'function' ? window.getLocalRatesList() : [];
  if (!Array.isArray(local) || !local.length) return [];
  const targetCode = String(st.resCode || '').replace(/^HSR[\s:-]*/i, '').trim().toUpperCase();
  const maxD = Math.min(365, Math.max(1, parseInt(st.maxDays, 10) || 365));
  const byDist = new Map();
  local.forEach(r => {
   const rc = String(r?.resource_code || '').replace(/^HSR[\s:-]*/i, '').trim().toUpperCase();
   const dist = String(r?.district || '').trim();
   const canon = +r?.canonical_rate || ((+r?.local_rate || 0) * ((+r?.conv_factor > 0) ? +r.conv_factor : 1));
   if (!rc || rc !== targetCode || !dist || canon <= 0) return;
   const fi = typeof window.getRateFreshnessInfo === 'function' ? window.getRateFreshnessInfo(r.rate_date) : { ageDays: 0, marketplaceEligible: true };
   if (!fi.marketplaceEligible || fi.ageDays > maxD) return;
   if (String(st.dept || 'all').toLowerCase() !== 'all' && String(r.dept || '').trim().toLowerCase() !== String(st.dept).trim().toLowerCase()) return;
   if (String(st.area || 'all').toLowerCase() !== 'all' && String(r.area_type || 'rural').toLowerCase() !== String(st.area).toLowerCase()) return;
   const dk = dist.toLowerCase();
   if (!byDist.has(dk)) byDist.set(dk, { district: dist, entries: [] });
   byDist.get(dk).entries.push({ rate: canon, block: String(r.block_tehsil || '').trim() || 'Unspecified', date: String(r.rate_date || '').slice(0, 10), age: fi.ageDays || 0 });
  });
  return [...byDist.values()].map(g => {
   const vals = g.entries.map(x => x.rate);
   const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
   const med = calcMedian(vals);
   const latest = g.entries.reduce((m, x) => (x.date > m ? x.date : m), '');
   const oldestAge = g.entries.reduce((m, x) => Math.max(m, x.age), 0);
   const blkMap = new Map();
   g.entries.forEach(x => {
    if (!blkMap.has(x.block)) blkMap.set(x.block, []);
    blkMap.get(x.block).push(x.rate);
   });
   const blocks_json = [...blkMap.entries()].map(([blk, rs]) => ({
    block: blk,
    avg_rate: +(rs.reduce((a, b) => a + b, 0) / rs.length).toFixed(2),
    count: rs.length
   }));
   return {
    district: g.district,
    avg_rate: +avg.toFixed(2),
    median_rate: +med.toFixed(2),
    min_rate: +Math.min(...vals).toFixed(2),
    max_rate: +Math.max(...vals).toFixed(2),
    sample_count: vals.length,
    latest_rate_date: latest,
    oldest_age_days: oldestAge,
    blocks_json,
    _isLocalOnly: true
   };
  });
 }

 function getColorForRatio(ratio) {
  if (!Number.isFinite(ratio)) return null;
  if (ratio <= 0.90) return '#059669'; // well below HSR
  if (ratio <= 0.98) return '#10b981'; // below HSR
  if (ratio <= 1.05) return '#3b82f6'; // near HSR par
  if (ratio <= 1.18) return '#f59e0b'; // moderately above HSR
  return '#ef4444';                    // significantly above HSR
 }

 function findPresetForUnit(hsrUnit) {
  const u = String(hsrUnit || '').toLowerCase();
  for (const [k, v] of Object.entries(MARKET_UNIT_PRESETS)) {
   if (u.includes(k)) return v;
  }
  return null;
 }

 function formatRateVal(val, hsrUnit, useMarketUnit) {
  const n = +val || 0;
  if (!useMarketUnit) return { num: n, unit: hsrUnit || 'Unit' };
  const pr = findPresetForUnit(hsrUnit);
  if (!pr) return { num: n, unit: hsrUnit || 'Unit' };
  return { num: n / pr.fac, unit: pr.unit };
 }

 window.mountHaryanaMarketMap = async function mountHaryanaMarketMap(containerEl, opts = {}) {
  if (!containerEl) return;
  const geo = window.HARYANA_MAP_DATA;
  if (!geo || !Array.isArray(geo.regions)) {
   containerEl.innerHTML = '<div class="mu c" style="padding:20px;">Map data (js/haryana-map-data.js) not loaded.</div>';
   return;
  }

  let st = mapInstances.get(containerEl);
  const reqCode = String(opts.resCode || opts.defaultCode || '').replace(/^HSR[\s:-]*/i, '').trim().toUpperCase();
  if (!st) {
   st = {
    uid: 'hm_' + Math.random().toString(36).slice(2, 8),
    resCode: reqCode || 'B0029',
    resName: reqCode && reqCode !== 'B0029' ? reqCode : 'Portland Cement (OPC-43 Grade)',
    hsrUnit: reqCode && reqCode !== 'B0029' ? 'Unit' : 'Tonne',
    hsrRate: reqCode && reqCode !== 'B0029' ? 0 : 4941,
    dept: 'all',
    area: 'all',
    maxDays: 365,
    useMarketUnit: false,
    zoom: 1,
    selectedDistrict: '',
    rows: [],
    rowMap: new Map(),
    loading: false,
    errMsg: '',
    source: opts.source || 'localrates'
   };
   mapInstances.set(containerEl, st);
  } else if (reqCode && reqCode !== st.resCode) {
   st.resCode = reqCode;
   st.selectedDistrict = '';
   if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded().catch(() => {});
   const cat = window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP.get(reqCode) : null;
   st.resName = cat?.name || reqCode;
   st.hsrUnit = cat?.unit || 'Unit';
   st.hsrRate = +(cat?.rate || 0);
   const inp = $(`${st.uid}_resInp`);
   if (inp) inp.value = `${st.resCode} — ${st.resName}`;
   $(`${st.uid}`)?.querySelectorAll('[data-hmq]').forEach(b => b.classList.toggle('on', b.dataset.hmq === st.resCode));
  }

  const renderShell = () => {
   const uid = st.uid;
   containerEl.innerHTML = `<div class="hm-wrap" id="${uid}">
    <div class="hm-toolbar">
     <div class="hm-res-pick">
      <div class="fe-ac-wrap" style="min-width:230px;flex:1;">
       <input id="${uid}_resInp" value="${esc(st.resCode)} — ${esc(st.resName)}" placeholder="Search material, labour, or machinery..." autocomplete="off">
       <div id="${uid}_resDrop" class="aor-ac-drop" style="display:none;"></div>
      </div>
      <div class="hm-quick-chips">${QUICK_PICKS.map(q => `<button type="button" class="hm-qchip ${st.resCode === q.code ? 'on' : ''}" data-hmq="${q.code}">${esc(q.label)}</button>`).join('')}</div>
     </div>
     <div class="hm-filters">
      <select id="${uid}_distJump" aria-label="Jump to region" style="width:auto;min-width:146px;">
       <option value="">Jump to Region (25)...</option>
       ${geo.regions.slice().sort((a, b) => a.name.localeCompare(b.name)).map(r => `<option value="${esc(r.name)}" ${st.selectedDistrict === r.name ? 'selected' : ''}>${esc(r.name)}${r.type === 'ut' ? ' (UT)' : ''}</option>`).join('')}
      </select>
      <select id="${uid}_dept" style="width:auto;min-width:165px;">${DEPTS.map((d, i) => `<option value="${i === 0 ? 'all' : esc(d)}" ${(i === 0 ? 'all' : d) === st.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
      <div class="seg-toggle" id="${uid}_area">
       <button type="button" class="${st.area === 'all' ? 'on' : ''}" data-hma="all">All</button>
       <button type="button" class="${st.area === 'rural' ? 'on' : ''}" data-hma="rural">Rural</button>
       <button type="button" class="${st.area === 'urban' ? 'on' : ''}" data-hma="urban">Urban</button>
      </div>
      <select id="${uid}_age" style="width:auto;min-width:136px;">
       <option value="365" ${st.maxDays === 365 ? 'selected' : ''}>Valid ≤ 1 Yr</option>
       <option value="180" ${st.maxDays === 180 ? 'selected' : ''}>Recent ≤ 6 Mo</option>
       <option value="90" ${st.maxDays === 90 ? 'selected' : ''}>Fresh ≤ 3 Mo</option>
      </select>
      <div class="seg-toggle" id="${uid}_unit" title="Toggle HSR base unit vs popular market unit">
       <button type="button" class="${!st.useMarketUnit ? 'on' : ''}" data-hmu="hsr">HSR Unit</button>
       <button type="button" class="${st.useMarketUnit ? 'on' : ''}" data-hmu="mkt">Mkt Unit</button>
      </div>
     </div>
    </div>

    <div class="hm-kpis" id="${uid}_kpis"></div>

    <div class="hm-grid">
     <div class="hm-map-card">
      <div class="hm-map-hdr">
       <div>
        <strong style="font-size:13px;">Haryana + Hansi, Chandigarh &amp; Delhi (25 Regions)</strong>
        <div class="mu" style="font-size:11px;">Hover for quick rate · Click any region for block breakdown</div>
       </div>
       <div class="bar" style="gap:4px;">
        <button type="button" class="btn btn-ghost btn-sm" id="${uid}_zOut" style="padding:2px 8px;" title="Zoom out">−</button>
        <button type="button" class="btn btn-ghost btn-sm" id="${uid}_zRst" style="padding:2px 8px;" title="Reset zoom">100%</button>
        <button type="button" class="btn btn-ghost btn-sm" id="${uid}_zIn" style="padding:2px 8px;" title="Zoom in">+</button>
       </div>
      </div>
      <div class="hm-svg-stage" id="${uid}_stage">
       <svg id="${uid}_svg" viewBox="${geo.viewBox}" class="hm-svg" role="img" aria-label="Haryana 25-Region Market Rate Map">
        <g id="${uid}_zoomG"></g>
       </svg>
       <div class="hm-tooltip" id="${uid}_tip" style="display:none;"></div>
      </div>
      <div class="hm-legend">
       <span><i style="background:#059669;"></i>≤-10% vs HSR</span>
       <span><i style="background:#10b981;"></i>-10% to -2%</span>
       <span><i style="background:#3b82f6;"></i>Near HSR (±5%)</span>
       <span><i style="background:#f59e0b;"></i>+5% to +18%</span>
       <span><i style="background:#ef4444;"></i>&gt;+18% vs HSR</span>
       <span><i class="hm-leg-none"></i>No valid data (≤1y)</span>
       <span><i class="hm-leg-ut"></i>UT / State Boundary (Chandigarh &amp; Delhi)</span>
      </div>
     </div>

     <div class="hm-side-col">
      <div class="hm-detail-card" id="${uid}_detail"></div>
      <div class="hm-tbl-card">
       <div class="hm-tbl-hdr">
        <strong style="font-size:12px;">All 25 Regions — Comparison</strong>
        <span class="mu mono" id="${uid}_tblCnt" style="font-size:11px;">0 active</span>
       </div>
       <div class="hm-tbl-scroll" id="${uid}_tblWrap"></div>
      </div>
     </div>
    </div>
   </div>`;
   bindControls();
  };

  const renderKpis = () => {
   const el = $(`${st.uid}_kpis`); if (!el) return;
   const hsrDisp = formatRateVal(st.hsrRate, st.hsrUnit, st.useMarketUnit);
   const active = st.rows.filter(r => +r.avg_rate > 0);
   const stateAvg = active.length ? active.reduce((s, r) => s + (+r.avg_rate || 0), 0) / active.length : 0;
   const stateDisp = formatRateVal(stateAvg, st.hsrUnit, st.useMarketUnit);
   const totSamples = active.reduce((s, r) => s + (+r.sample_count || 0), 0);
   let lowR = null, highR = null;
   active.forEach(r => {
    if (!lowR || +r.avg_rate < +lowR.avg_rate) lowR = r;
    if (!highR || +r.avg_rate > +highR.avg_rate) highR = r;
   });
   const pill = (lbl, val, cls) => `<div class="hm-kpi"><span class="mu">${lbl}</span><strong class="mono" style="color:${cls};">${val}</strong></div>`;
   el.innerHTML =
    pill(`HSR 2021 Base (${hsrDisp.unit})`, st.hsrRate > 0 ? `₹${f2(hsrDisp.num)}` : '—', 'var(--primary)') +
    pill('Community State Avg', active.length ? `₹${f2(stateDisp.num)}` : 'No data yet', active.length ? 'var(--text)' : 'var(--subtext)') +
    pill('Regions with Data', `${active.length} / 25`, active.length ? 'var(--success)' : 'var(--subtext)') +
    pill('Anonymized Entries', `${totSamples} quote${totSamples === 1 ? '' : 's'}`, 'var(--text)') +
    pill('Lowest / Highest', lowR ? `${lowR.district}: ₹${f2(formatRateVal(lowR.avg_rate, st.hsrUnit, st.useMarketUnit).num)} · ${highR.district}: ₹${f2(formatRateVal(highR.avg_rate, st.hsrUnit, st.useMarketUnit).num)}` : '—', 'var(--warning)');
  };

  const renderSvg = () => {
   const g = $(`${st.uid}_zoomG`); if (!g) return;
   g.style.transform = `scale(${st.zoom})`;
   g.style.transformOrigin = 'center center';

   // Render Haryana districts first, then UT/State regions (Chandigarh & Delhi) on top with outer halo
   // so adjacent Haryana district strokes never cover the distinct UT/State borders.
   const orderedRegions = [
    ...geo.regions.filter(r => r.type !== 'ut'),
    ...geo.regions.filter(r => r.type === 'ut')
   ];
   const paths = orderedRegions.map(reg => {
    const rec = st.rowMap.get(reg.name.toLowerCase());
    const avg = rec ? +rec.avg_rate : 0;
    const ratio = (avg > 0 && st.hsrRate > 0) ? (avg / st.hsrRate) : NaN;
    const fill = rec ? (getColorForRatio(ratio) || '#3b82f6') : '';
    const isSel = st.selectedDistrict && st.selectedDistrict.toLowerCase() === reg.name.toLowerCase();
    const cls = `hm-poly${reg.type === 'ut' ? ' is-ut' : ''}${rec ? ' has-data' : ''}${isSel ? ' is-sel' : ''}`;
    const halo = reg.type === 'ut' ? `<path class="hm-ut-halo" d="${reg.d}" pointer-events="none"></path>` : '';
    return `${halo}<path class="${cls}" data-hmd="${esc(reg.name)}" d="${reg.d}" ${fill ? `style="fill:${fill};"` : ''}></path>`;
   }).join('');

   const labels = geo.regions.map(reg => {
    const rec = st.rowMap.get(reg.name.toLowerCase());
    const shortNm = reg.name === 'Charkhi Dadri' ? 'C. Dadri' : (reg.name === 'Mahendragarh' ? 'M.Garh' : (reg.name === 'Yamunanagar' ? 'Y.Nagar' : (reg.name === 'Kurukshetra' ? 'K.Kshetra' : (reg.name === 'Chandigarh' ? 'CHD' : reg.name))));
    const fs = reg.type === 'ut' ? (reg.name === 'Chandigarh' ? 8.5 : 10) : (reg.name === 'Hansi' ? 9.5 : 10.5);
    const valLbl = rec ? `₹${Math.round(formatRateVal(rec.avg_rate, st.hsrUnit, st.useMarketUnit).num).toLocaleString('en-IN')}` : '';
    return `<g class="hm-lbl-g" pointer-events="none">
     <text x="${reg.cx}" y="${reg.cy - (valLbl ? 3 : 0)}" font-size="${fs}" class="hm-lbl${rec ? ' on-dark' : ''}">${esc(shortNm)}</text>
     ${valLbl ? `<text x="${reg.cx}" y="${reg.cy + 9}" font-size="8.5" class="hm-lbl-val on-dark">${esc(valLbl)}</text>` : ''}
    </g>`;
   }).join('');

   g.innerHTML = paths + labels;
  };

  const renderDetail = () => {
   const el = $(`${st.uid}_detail`); if (!el) return;
   const errBanner = st.errMsg
    ? `<div style="font-size:11.5px;color:var(--warning);background:var(--warning-bg);border:1px solid rgba(251,191,36,0.34);border-radius:7px;padding:6px 9px;margin-bottom:${st.selectedDistrict ? '8px' : '0'};">${esc(st.errMsg)}</div>`
    : '';
   if (!st.selectedDistrict) {
    el.innerHTML = errBanner + `<div class="mu c" style="padding:10px 8px;font-size:12px;">Click any district on the map (or in the table below) to inspect its anonymized average, median, spread, and block/tehsil breakdown.</div>`;
    return;
   }
   const dist = st.selectedDistrict;
   const regMeta = geo.regions.find(r => r.name.toLowerCase() === dist.toLowerCase()) || null;
   const distBadge = regMeta?.type === 'ut'
    ? ` <span class="pill pill-amber" style="font-size:9.5px;padding:1px 6px;vertical-align:middle;">${esc(regMeta.utKind || 'UT / State')}</span>`
    : (dist === 'Hansi' ? ' <span class="pill pill-blue" style="font-size:9.5px;padding:1px 6px;vertical-align:middle;">23rd District</span>' : '');
   const distSubNote = dist === 'Hansi'
    ? '<div class="mu" style="font-size:10.5px;margin-top:2px;">Tehsils: Hansi · Narnaund · Bass · Sub-tehsil: Kheri Jalab</div>'
    : (regMeta?.type === 'ut' ? `<div class="mu" style="font-size:10.5px;margin-top:2px;">${esc(regMeta.utKind || 'Union Territory')} — distinct outer boundary</div>` : '');
   const rec = st.rowMap.get(dist.toLowerCase());
   if (!rec) {
    el.innerHTML = `${errBanner}<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div><strong style="font-size:14px;">${esc(dist)}</strong>${distBadge}${distSubNote}</div>
      <span class="pill pill-gray" style="font-size:10.5px;">No recent quotes (≤${st.maxDays}d)</span>
     </div>
     <div class="mu" style="font-size:12px;margin-top:6px;">Be the first engineer to contribute a fresh rate for <b>${esc(st.resCode)}</b> in <b>${esc(dist)}</b> via <b>My Local Rates</b>!</div>`;
    return;
   }
   const avgD = formatRateVal(rec.avg_rate, st.hsrUnit, st.useMarketUnit);
   const medD = formatRateVal(rec.median_rate, st.hsrUnit, st.useMarketUnit);
   const minD = formatRateVal(rec.min_rate, st.hsrUnit, st.useMarketUnit);
   const maxD = formatRateVal(rec.max_rate, st.hsrUnit, st.useMarketUnit);
   const pct = st.hsrRate > 0 ? (((+rec.avg_rate - st.hsrRate) / st.hsrRate) * 100) : 0;
   const pctCls = pct > 0.1 ? 'pill-amber' : 'pill-green';
   const blocks = Array.isArray(rec.blocks_json) ? rec.blocks_json : [];
   const blkHtml = blocks.length
    ? `<div class="hm-blocks">${blocks.map(b => `<div class="hm-blk-row"><span>${esc(b.block || 'Unspecified')} <span class="mu">(${b.count || 0})</span></span><strong class="mono">₹${f2(formatRateVal(b.avg_rate, st.hsrUnit, st.useMarketUnit).num)}</strong></div>`).join('')}</div>`
    : '';
   el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
     <div>
      <strong style="font-size:15px;">${esc(dist)}</strong>${distBadge}
      ${distSubNote}
      <div class="mu" style="font-size:11px;">${rec.sample_count || 0} contributor(s) · Latest ${esc(String(rec.latest_rate_date || '').slice(0, 10))}</div>
     </div>
     ${st.hsrRate > 0 ? `<span class="pill ${pctCls} mono" style="font-size:11px;font-weight:700;">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% vs HSR</span>` : ''}
    </div>
    <div class="hm-stat-grid">
     <div><span class="mu">Average</span><strong class="mono">₹${f2(avgD.num)}</strong><small class="mu">/${esc(avgD.unit)}</small></div>
     <div><span class="mu">Median</span><strong class="mono">₹${f2(medD.num)}</strong><small class="mu">/${esc(medD.unit)}</small></div>
     <div><span class="mu">Min – Max</span><strong class="mono" style="font-size:11.5px;">₹${Math.round(minD.num)} – ₹${Math.round(maxD.num)}</strong></div>
    </div>
    ${blkHtml}
    <div class="bar" style="gap:6px;margin-top:8px;flex-wrap:wrap;">
     <button type="button" class="btn btn-primary btn-sm" id="${st.uid}_btnCopyLocal">Copy to My Local Rates</button>
     <button type="button" class="btn btn-soft btn-sm" id="${st.uid}_btnApplyProj">Apply to Active Project</button>
    </div>`;
   $(`${st.uid}_btnCopyLocal`)?.addEventListener('click', async () => {
    if (typeof window.upsertLocalRateFromMap !== 'function') { toast('Local Rates library unavailable'); return; }
    await window.upsertLocalRateFromMap({
     code: st.resCode, name: st.resName, hsrUnit: st.hsrUnit, hsrRate: st.hsrRate,
     canonicalRate: +rec.avg_rate, district: dist, rateDate: String(rec.latest_rate_date || '').slice(0, 10)
    });
    toast(`Copied ${dist} avg ₹${f2(+rec.avg_rate)}/${st.hsrUnit} to My Local Rates`);
   });
   $(`${st.uid}_btnApplyProj`)?.addEventListener('click', () => {
    const p = typeof curProj === 'function' ? curProj() : null;
    if (!p?.estimate) { toast('Open a project first'); return; }
    p.estimate.resOverrides = p.estimate.resOverrides || {};
    p.estimate.resOverrides[st.resCode] = {
     ...(p.estimate.resOverrides[st.resCode] || {}),
     localUnit: st.hsrUnit, factor: 1, localRate: +rec.avg_rate,
     rateDate: String(rec.latest_rate_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
     district: dist, gstMode: 'excl', source: 'community', cleared: false, syncedToLib: false
    };
    if (typeof saveProjectsLocal === 'function') saveProjectsLocal();
    if (typeof window.closeDistrictRateMapDrawer === 'function') window.closeDistrictRateMapDrawer();
    toast(`Applied ${dist} community avg to "${p.meta?.work || 'Project'}"`);
   });
  };

  const renderTable = () => {
   const wrap = $(`${st.uid}_tblWrap`); if (!wrap) return;
   const jSel = $(`${st.uid}_distJump`);
   if (jSel && jSel.value !== (st.selectedDistrict || '')) jSel.value = st.selectedDistrict || '';
   const cnt = $(`${st.uid}_tblCnt`);
   const activeCnt = st.rows.filter(r => +r.avg_rate > 0).length;
   if (cnt) cnt.textContent = `${activeCnt} active / 25`;
   const ordered = geo.regions.slice().sort((a, b) => {
    const ra = st.rowMap.get(a.name.toLowerCase());
    const rb = st.rowMap.get(b.name.toLowerCase());
    if (ra && !rb) return -1;
    if (!ra && rb) return 1;
    return a.name.localeCompare(b.name);
   });
   wrap.innerHTML = `<table class="std" style="font-size:11.5px;">
    <thead><tr><th>Region</th><th class="r">Avg Rate</th><th class="r">vs HSR</th><th class="c">n</th></tr></thead>
    <tbody>${ordered.map(reg => {
     const rec = st.rowMap.get(reg.name.toLowerCase());
     const isSel = st.selectedDistrict && st.selectedDistrict.toLowerCase() === reg.name.toLowerCase();
     const disp = rec ? formatRateVal(rec.avg_rate, st.hsrUnit, st.useMarketUnit) : null;
     const pct = (rec && st.hsrRate > 0) ? (((+rec.avg_rate - st.hsrRate) / st.hsrRate) * 100) : null;
     return `<tr class="${isSel ? 'hm-tbl-sel' : ''}" data-hmtd="${esc(reg.name)}" style="cursor:pointer;">
      <td><b>${esc(reg.name)}</b>${reg.type === 'ut' ? ' <span class="pill pill-gray" style="font-size:9px;padding:0 4px;">UT</span>' : (reg.name === 'Hansi' ? ' <span class="pill pill-blue" style="font-size:9px;padding:0 4px;">New</span>' : '')}</td>
      <td class="r mono">${disp ? `₹${f2(disp.num)}` : '<span class="mu">—</span>'}</td>
      <td class="r mono" style="color:${pct === null ? 'var(--subtext)' : (pct > 0.1 ? 'var(--danger)' : 'var(--success)')};font-weight:700;">${pct !== null ? `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%` : '—'}</td>
      <td class="c mono">${rec ? (rec.sample_count || 0) : '0'}</td>
     </tr>`;
    }).join('')}</tbody>
   </table>`;
  };

  const fetchMapData = async () => {
   st.loading = true; st.errMsg = '';
   const localFallback = buildLocalFallbackRows(st);
   if (!sbClient) {
    st.rows = localFallback;
    st.rowMap = new Map(st.rows.map(r => [String(r.district || '').trim().toLowerCase(), r]));
    st.errMsg = localFallback.length
     ? 'Showing your saved local rates (sign in for anonymized community averages).'
     : 'Sign in to view live anonymized Haryana community market rates.';
    if (!st.selectedDistrict && st.rows.length) st.selectedDistrict = st.rows[0].district;
    st.loading = false;
    renderKpis(); renderSvg(); renderDetail(); renderTable(); return;
   }
   try {
    const { data, error } = await sbClient.rpc('get_haryana_market_rates', {
     p_resource_code: st.resCode,
     p_dept: st.dept,
     p_area: st.area,
     p_max_age_days: st.maxDays
    });
    if (error) {
     st.rows = localFallback;
     st.rowMap = new Map(st.rows.map(r => [String(r.district || '').trim().toLowerCase(), r]));
     st.errMsg = localFallback.length
      ? `Showing your ${localFallback.length} saved district(s). Community averages temporarily unavailable.`
      : 'Community district averages are temporarily unavailable. Showing your saved rates if available.';
     if (!st.selectedDistrict && st.rows.length) st.selectedDistrict = st.rows[0].district;
    } else {
     const rpcRows = Array.isArray(data) ? data : [];
     const merged = new Map(rpcRows.map(r => [String(r.district || '').trim().toLowerCase(), r]));
     let localAdded = 0;
     localFallback.forEach(lr => {
      const k = String(lr.district || '').trim().toLowerCase();
      if (!merged.has(k)) { merged.set(k, lr); localAdded++; }
     });
     st.rows = [...merged.values()];
     st.rowMap = merged;
     if (localAdded > 0) st.errMsg = `Including ${localAdded} freshly saved local district(s) alongside community averages.`;
     if (!st.selectedDistrict && st.rows.length) st.selectedDistrict = st.rows[0].district;
    }
   } catch (err) {
    st.rows = localFallback;
    st.rowMap = new Map(st.rows.map(r => [String(r.district || '').trim().toLowerCase(), r]));
    st.errMsg = localFallback.length
     ? `Showing your ${localFallback.length} saved local district(s) (community RPC unreachable).`
     : (err?.message || 'Could not load community rates.');
   }
   st.loading = false;
   renderKpis(); renderSvg(); renderDetail(); renderTable();
  };
  st._refresh = fetchMapData;
  activeMapRefreshers.set(containerEl, fetchMapData);

  const bindControls = () => {
   const uid = st.uid;
   st._ac?.abort();
   st._ac = new AbortController();
   const sig = st._ac.signal;
   const rInp = $(`${uid}_resInp`), rDrop = $(`${uid}_resDrop`);
   const pickRes = r => {
    st.resCode = r.code; st.resName = r.name; st.hsrUnit = r.unit || 'Unit'; st.hsrRate = +r.rate || 0;
    if (rInp) rInp.value = `${r.code} — ${r.name}`;
    if (rDrop) rDrop.style.display = 'none';
    $(`${uid}`).querySelectorAll('[data-hmq]').forEach(b => b.classList.toggle('on', b.dataset.hmq === st.resCode));
    fetchMapData();
   };
   let t = null;
   rInp?.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
     if (!rDrop) return;
     if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
     const hits = typeof window.searchResCatalog === 'function' ? window.searchResCatalog(rInp.value.trim(), 'all') : [];
     rDrop._hits = hits;
     rDrop.innerHTML = hits.length
      ? hits.map((r, i) => `<div class="aor-ac-item" data-hmri="${i}"><div style="min-width:0;flex:1;"><span class="pill pill-blue mono" style="font-size:9.5px;padding:1px 6px;margin-right:6px;">${esc(r.code)}</span><span class="aor-ac-name">${esc(r.name)}</span></div><span class="mu mono" style="font-size:11px;">₹${f2(+r.rate || 0)}/${esc(r.unit || '')}</span></div>`).join('')
      : '<div class="mu" style="padding:8px 10px;font-size:12px;">No matching resources</div>';
     rDrop.style.display = 'block';
    }, 90);
   });
   rDrop?.addEventListener('click', e => {
    const it = e.target.closest('[data-hmri]'); if (!it) return;
    const r = rDrop._hits?.[+it.dataset.hmri]; if (r) pickRes(r);
   });
   document.addEventListener('click', e => { if (rDrop && e.target !== rInp && !rDrop.contains(e.target)) rDrop.style.display = 'none'; }, { signal: sig });

   $(`${uid}`)?.querySelectorAll('[data-hmq]').forEach(b => b.addEventListener('click', async () => {
    const code = b.dataset.hmq;
    if (typeof window.ensureResCatalogLoaded === 'function') await window.ensureResCatalogLoaded();
    const cat = window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP.get(code) : null;
    pickRes(cat || { code, name: b.textContent, unit: 'Unit', rate: 0 });
   }));

   $(`${uid}_distJump`)?.addEventListener('change', e => {
    st.selectedDistrict = e.target.value;
    renderSvg(); renderDetail(); renderTable();
   });
   $(`${uid}_dept`)?.addEventListener('change', e => { st.dept = e.target.value; fetchMapData(); });
   $(`${uid}_age`)?.addEventListener('change', e => { st.maxDays = parseInt(e.target.value, 10) || 365; fetchMapData(); });
   $(`${uid}_area`)?.addEventListener('click', e => {
    const b = e.target.closest('[data-hma]'); if (!b) return;
    st.area = b.dataset.hma;
    $(`${uid}_area`).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    fetchMapData();
   });
   $(`${uid}_unit`)?.addEventListener('click', e => {
    const b = e.target.closest('[data-hmu]'); if (!b) return;
    st.useMarketUnit = b.dataset.hmu === 'mkt';
    $(`${uid}_unit`).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    renderKpis(); renderSvg(); renderDetail(); renderTable();
   });

   // Zoom controls
   const setZ = z => { st.zoom = Math.max(0.85, Math.min(2.4, z)); const g = $(`${uid}_zoomG`); if (g) g.style.transform = `scale(${st.zoom})`; if ($(`${uid}_zRst`)) $(`${uid}_zRst`).textContent = `${Math.round(st.zoom * 100)}%`; };
   $(`${uid}_zIn`)?.addEventListener('click', () => setZ(st.zoom + 0.25));
   $(`${uid}_zOut`)?.addEventListener('click', () => setZ(st.zoom - 0.25));
   $(`${uid}_zRst`)?.addEventListener('click', () => setZ(1));

   // SVG hover tooltip & click selection
   const svg = $(`${uid}_svg`), tip = $(`${uid}_tip`), stage = $(`${uid}_stage`);
   svg?.addEventListener('mousemove', e => {
    const poly = e.target.closest('[data-hmd]');
    if (!poly || !tip || !stage) { if (tip) tip.style.display = 'none'; return; }
    const dist = poly.dataset.hmd;
    const regMeta = geo.regions.find(r => r.name.toLowerCase() === dist.toLowerCase());
    const tipTag = regMeta?.type === 'ut' ? ` <span style="color:#fbbf24;font-size:10px;font-weight:700;">(${esc(regMeta.utKind || 'UT')})</span>` : (dist === 'Hansi' ? ' <span style="color:#93c5fd;font-size:10px;font-weight:600;">(Hansi · Narnaund · Bass · Kheri Jalab)</span>' : '');
    const rec = st.rowMap.get(dist.toLowerCase());
    if (rec) {
     const d = formatRateVal(rec.avg_rate, st.hsrUnit, st.useMarketUnit);
     const m = formatRateVal(rec.median_rate, st.hsrUnit, st.useMarketUnit);
     const pct = st.hsrRate > 0 ? (((+rec.avg_rate - st.hsrRate) / st.hsrRate) * 100) : null;
     tip.innerHTML = `<strong>${esc(dist)}</strong>${tipTag}<div class="mono">Avg: <b>₹${f2(d.num)}</b>/${esc(d.unit)}</div><div class="mono">Median: ₹${f2(m.num)} · n=${rec.sample_count || 0}</div>${pct !== null ? `<div style="font-size:10.5px;">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% vs HSR</div>` : ''}<div style="font-size:10px;opacity:0.8;">Updated ${esc(String(rec.latest_rate_date || '').slice(0, 10))}</div>`;
    } else {
     tip.innerHTML = `<strong>${esc(dist)}</strong>${tipTag}<div style="font-size:11px;opacity:0.8;">No valid quote (≤${st.maxDays}d)</div>`;
    }
    const r = stage.getBoundingClientRect();
    tip.style.display = 'block';
    tip.style.left = `${Math.min(r.width - 185, Math.max(8, e.clientX - r.left + 12))}px`;
    tip.style.top = `${Math.min(r.height - 86, Math.max(8, e.clientY - r.top + 12))}px`;
   });
   svg?.addEventListener('mouseleave', () => { if (tip) tip.style.display = 'none'; });
   svg?.addEventListener('click', e => {
    const poly = e.target.closest('[data-hmd]'); if (!poly) return;
    st.selectedDistrict = poly.dataset.hmd;
    renderSvg(); renderDetail(); renderTable();
   });
   $(`${uid}_tblWrap`)?.addEventListener('click', e => {
    const tr = e.target.closest('[data-hmtd]'); if (!tr) return;
    st.selectedDistrict = tr.dataset.hmtd;
    renderSvg(); renderDetail(); renderTable();
   });
  };

  if (st._shellReady) {
   await fetchMapData();
   return;
  }
  if (typeof window.ensureResCatalogLoaded === 'function') {
   await window.ensureResCatalogLoaded();
   const cat = window.RES_CATALOG_MAP instanceof Map ? window.RES_CATALOG_MAP.get(st.resCode) : null;
   if (cat) { st.resName = cat.name; st.hsrUnit = cat.unit; st.hsrRate = +cat.rate || 0; }
  }
  renderShell();
  st._shellReady = true;
  await fetchMapData();
 };
})();
