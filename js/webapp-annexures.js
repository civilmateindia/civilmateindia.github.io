/* CivilMate — Unified Official PWD Annexures Engine (Declarative CM_ANNEXURES) */
(function (global) {
  'use strict';

  const _esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const _escJs = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\r|\n/g, ' ');
  const _f2 = n => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const _f3 = n => (Number(n) || 0).toFixed(3);
  const _steelFac = u => {
    if (typeof global.steelUnitFactor === 'function') return global.steelUnitFactor(u);
    const s = String(u || '').toLowerCase().trim();
    if (s === 'mt' || s.includes('tonne') || s === 't' || s === 'm.t.' || s === 'm.t') return 0.001;
    if (s.includes('qtl') || s.includes('quintal')) return 0.01;
    return 1;
  };
  const _steelLbl = u => {
    if (typeof global.steelUnitLabel === 'function') return global.steelUnitLabel(u);
    const f = _steelFac(u);
    return f === 0.001 ? 'MT' : (f === 0.01 ? 'Qtl' : 'kg');
  };

  let activeAnxFilter = 'all';
  const anxPkgSelected = new Set(['bbs', 'electrical', 'earthwork', 'footings', 'pipe', 'struct', 'schedules', 'road']);

  // Theme-adaptive inline SVG bar shape diagrams (use currentColor so Dark/Warm/Light/Print all render crisply)
  function getBbsShapeSvg(roleOrShape) {
    const s = String(roleOrShape || '').toLowerCase();
    let inner = '';
    if (/spiral|helical/.test(s)) {
      inner = '<ellipse cx="28" cy="7" rx="14" ry="2.6"/><ellipse cx="28" cy="13" rx="14" ry="2.6"/><ellipse cx="28" cy="19" rx="14" ry="2.6"/>';
    } else if (/circ|ring/.test(s)) {
      inner = '<circle cx="28" cy="13" r="9"/><path d="M22 6l4 4M34 6l-4 4" stroke-width="1.4"/>';
    } else if (/4-?leg|multi|6-?leg|8-?leg|3-?leg|5-?leg/.test(s)) {
      inner = '<rect x="6" y="4" width="44" height="18" rx="2.5"/><rect x="19" y="5.5" width="18" height="15" rx="1.8" stroke-dasharray="2.2 1.6"/>';
    } else if (/stirrup|tie|link|square|diamond|triang|trapez|octag/.test(s)) {
      inner = '<rect x="11" y="4" width="34" height="18" rx="2.5"/><path d="M14 7l5 5M17 4l5 5" stroke-width="1.4"/>';
    } else if (/u-?bar|hairpin|open/.test(s)) {
      inner = '<path d="M12 5v14a2.5 2.5 0 0 0 2.5 2.5h27A2.5 2.5 0 0 0 44 19V5"/>';
    } else if (/crank|bent/.test(s)) {
      inner = '<path d="M4 18h11l7-10h12l7 10h11"/>';
    } else if (/l-?bend|l\s*bar|hook|dowel|leg|starter/.test(s)) {
      inner = '<path d="M10 6v12a2 2 0 0 0 2 2h34"/>';
    } else {
      inner = '<path d="M5 13h46"/><circle cx="5" cy="13" r="1.4" fill="currentColor"/><circle cx="51" cy="13" r="1.4" fill="currentColor"/>';
    }
    return `<span class="bbs-shape-svg" title="${_esc(roleOrShape || 'Straight')}"><svg viewBox="0 0 56 26" width="46" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg></span>`;
  }

  function _footingProfileSvg() {
    return `<div class="anx-svg-legend" aria-label="RCC Footing Profiles">
      <div class="anx-svg-chip"><svg viewBox="0 0 54 28" width="46" height="24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="6" y="16" width="42" height="9"/><rect x="21" y="4" width="12" height="12"/></svg><span>Flat (Box)</span></div>
      <div class="anx-svg-chip"><svg viewBox="0 0 54 28" width="46" height="24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 25V17L21 10H33L48 17V25Z"/><rect x="21" y="3" width="12" height="7"/></svg><span>Sloped (Trapezoidal)</span></div>
      <div class="anx-svg-chip"><svg viewBox="0 0 54 28" width="46" height="24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="5" y="19" width="44" height="6"/><rect x="13" y="12" width="28" height="7"/><rect x="21" y="4" width="12" height="8"/></svg><span>Stepped</span></div>
    </div>`;
  }

  function _normalizeScopeObj(p, sc) {
    if (sc && sc.kind) return sc;
    const key = typeof sc === 'string' ? sc : 'estimate';
    if (typeof global.getReportScopes === 'function') {
      const list = global.getReportScopes(p);
      const hit = list.find(x => x.key === key);
      if (hit) return hit;
    }
    if (key === 'dnit') return { key: 'dnit', label: 'DNIT Abstract', kind: 'dnit' };
    if (key.startsWith('bill_')) {
      const bid = key.slice(5);
      const bills = Array.isArray(p?.bills) && p.bills.length ? p.bills : (p?.bill ? [p.bill] : []);
      const idx = bills.findIndex(b => b && String(b.id || '') === bid);
      const bi = idx >= 0 ? idx : Math.max(0, (parseInt(bid, 10) || 1) - 1);
      const bl = bills[bi] || p?.bill;
      if (bl) return { key, label: bl.title || `R.A. Bill ${bi + 1}`, kind: 'bill', billIdx: bi, billObj: bl };
    }
    if (key.startsWith('var_')) {
      const vid = key.slice(4);
      const vars = Array.isArray(p?.variations) ? p.variations : [];
      const idx = vars.findIndex(v => v && String(v.id || '') === vid);
      const vi = idx >= 0 ? idx : Math.max(0, (parseInt(vid, 10) || 1) - 1);
      const vr = vars[vi];
      if (vr) return { key, label: vr.title || `Variation ${vi + 1}`, kind: 'variation', varIdx: vi, varObj: vr };
    }
    return { key: 'estimate', label: 'Detailed Estimate', kind: 'estimate' };
  }

  function collectScopeItems(p, sc) {
    if (!p) return [];
    const scope = _normalizeScopeObj(p, sc);
    const out = [];
    const estQMap = (typeof global.calcEst === 'function' && p.estimate) ? (global.calcEst(p)?.qMap || null) : null;
    const calcQ = (it) => {
      if (typeof global.itemQty === 'function') return Number(global.itemQty(it, estQMap)) || 0;
      const ms = Array.isArray(it?.meas) ? it.meas : [];
      return ms.reduce((s, m) => s + (Number(m.no ?? 1) || 1) * (Number(m.direct) || 0), 0);
    };
    if (scope.kind === 'dnit') {
      (p.dnit?.items || []).forEach((it, idx) => {
        const q = typeof global.dnitRowQty === 'function' ? Number(global.dnitRowQty(it, estQMap)) || 0 : calcQ(it);
        out.push({ id: it.id || 'dn_' + (idx + 1), sr: idx + 1, code: it.isNs ? (it.code || 'NS') : (it.code || ''), desc: it.desc || '', unit: it.unit || '', qty: q, ref: it });
      });
    } else if (scope.kind === 'variation') {
      (scope.varObj?.items || []).forEach((it, idx) => {
        const q = typeof global.varRowPropQty === 'function' ? Number(global.varRowPropQty(it, estQMap)) || 0 : calcQ(it);
        out.push({ id: it.id || 'vr_' + (idx + 1), sr: idx + 1, code: it.isNs ? (it.code || 'NS') : (it.code || ''), desc: it.desc || '', unit: it.unit || '', qty: q, ref: it });
      });
    } else if (scope.kind === 'bill') {
      (scope.billObj?.items || []).forEach((it, idx) => {
        out.push({ id: it.id || 'bi_' + (idx + 1), sr: idx + 1, code: it.isNs ? (it.code || 'NS') : (it.code || ''), desc: it.desc || '', unit: it.unit || '', qty: calcQ(it), ref: it });
      });
    } else {
      let sr = 1;
      (p.estimate?.components || []).forEach(mc => (mc.subs || []).forEach(sub => (sub.items || []).forEach(it => {
        out.push({ id: it.id || 'it_' + sr, sr: sr++, code: it.isNs ? (it.code || 'NS') : (it.code || ''), desc: it.desc || '', unit: it.unit || '', qty: calcQ(it), ref: it });
      })));
    }
    return out;
  }

  function _rowQtyValue(m, it, p) {
    if (typeof global.rowMeasQty === 'function') {
      const estQMap = (typeof global.calcEst === 'function' && p?.estimate) ? (global.calcEst(p)?.qMap || {}) : {};
      return Number(global.rowMeasQty(m, it?.unitSys || 'metric', estQMap, it?.unit || '')) || 0;
    }
    const no = (m.no === '' || m.no == null) ? 1 : (Number(m.no) || 0);
    const dir = (m.direct === '' || m.direct == null) ? null : Number(m.direct);
    if (dir != null && !isNaN(dir)) return no * dir;
    const l = Number(m.l) || 0, b = Number(m.b) || 0, h = Number(m.h) || 0;
    return no * (l || 1) * (b || 1) * (h || 1);
  }

  function collectToolMeasRows(p, sc, toolId) {
    const items = collectScopeItems(p, sc);
    const mapId = global.mapLegacyToolId;
    const out = [];
    items.forEach(item => {
      (item.ref?.meas || []).forEach(m => {
        const mt = typeof mapId === 'function' ? mapId(m) : (m?.tsMeta?.tool || m?.toolLink?.tool || '');
        if (mt === toolId) {
          out.push({ sr: item.sr, item, m, qty: _rowQtyValue(m, item.ref, p) });
        }
      });
    });
    return out;
  }

  function renderReconStripHtml(recon, openOnclick) {
    const r = recon || {};
    const annexQty = Number(r.annexQty) || 0;
    const boqQty = Number(r.boqQty) || 0;
    const unit = r.unit || '';
    const cnt = Number(r.linkedItemsCount) || 0;
    let status = r.status;
    if (!status) {
      if (cnt === 0) status = 'unlinked';
      else {
        const tol = Math.max(0.01, Math.abs(annexQty) * 0.002);
        status = Math.abs(annexQty - boqQty) <= tol ? 'match' : 'drift';
      }
    }
    const diff = annexQty - boqQty;
    const badgeTxt = status === 'match'
      ? '✓ Reconciled with BOQ'
      : (status === 'drift' ? `⚠ BOQ Variance: ${diff >= 0 ? '+' : ''}${_f3(diff)} ${unit}` : 'Not synced to BOQ yet');
    const actHtml = openOnclick
      ? `<button type="button" class="btn btn-soft btn-sm anx-recon-act" onclick="${openOnclick}">${_esc(r.actionLabel || 'Open Tool')}</button>`
      : '';
    return `<div class="anx-recon-strip is-${_esc(status)}">
      <div class="anx-recon-main">
        <span class="anx-recon-badge">${_esc(badgeTxt)}</span>
        <span class="anx-recon-meta">${_esc(r.label || 'BOQ Check')}: <b>${_f3(annexQty)} ${_esc(unit)}</b> annexure · <b>${_f3(boqQty)} ${_esc(unit)}</b> synced (${cnt} item${cnt === 1 ? '' : 's'})${r.note ? ` · <span class="mu">${_esc(r.note)}</span>` : ''}</span>
      </div>
      ${actHtml}
    </div>`;
  }

  function _getBbsStore(p, sc) {
    if (typeof global.getBbsStoreForKey === 'function') {
      return global.getBbsStoreForKey(p, sc.key)?.store || {};
    }
    if (sc.kind === 'bill' && sc.billObj) return sc.billObj.bbs || {};
    return p?.estimate || {};
  }

  function _hasElectricalStudioData(p, sc) {
    const saved = sc.kind === 'bill'
      ? sc.billObj?.studios?.electrical
      : p?.estimate?.studios?.electrical;
    const rows = saved?.rawState?.rows || saved?.rows || saved?.civilmateItems || [];
    return Array.isArray(rows) && rows.length > 0;
  }

  function _buildBbsAnnexureBody(p, sc) {
    const store = _getBbsStore(p, sc);
    const lsRows = Array.isArray(store.steelLumpsum) ? store.steelLumpsum : [];
    const entries = typeof global.collectProjectBbsEntries === 'function' ? global.collectProjectBbsEntries(p, sc.key) : [];
    const wastePct = (store.bbsStudio?.rows?.length) ? (+store.bbsStudio.wastagePct || 0) : (store.steelIncludeWastage ? 3 : 0);

    // Scope items lookup for Lumpsum concrete sources
    const scopeItems = collectScopeItems(p, sc);
    const resolveLsConc = r => {
      if (r.concItemId) {
        const hit = scopeItems.find(x => x.id === r.concItemId);
        if (hit) return { qty: hit.qty, label: `#${hit.code} — ${hit.desc.slice(0, 36)} (${hit.unit || ''})` };
      }
      return { qty: +r.concQty || 0, label: 'Manual Cum' };
    };

    let lsKg = 0, lsHtml = '';
    if (lsRows.length) {
      const trs = lsRows.map((r, i) => {
        const src = resolveLsConc(r);
        const wt = src.qty * (+r.rateKgPerCum || 0);
        lsKg += wt;
        return `<tr><td class="c">${i + 1}</td><td><b>${_esc(r.member || 'RCC Member')}</b></td><td>${_esc(src.label)}</td><td class="r mono">${_f3(src.qty)}</td><td class="r mono">${r.rateKgPerCum}</td><td class="r mono"><b>${_f2(wt)}</b></td><td class="r mono">${(wt / 100).toFixed(3)}</td><td class="r mono">${(wt / 1000).toFixed(3)}</td></tr>`;
      }).join('');
      lsHtml = `<h4 class="anx-sub-h">Reinforcement Steel Lumpsum Summary (kg / Qtl / MT)</h4>
      <table class="std" style="margin-bottom:14px;">
        <thead><tr><th style="width:36px;">S.No</th><th>Member / Element</th><th>Concrete Source</th><th class="r">Qty (Cum)</th><th class="r">Rate (kg/m³)</th><th class="r">Steel (kg)</th><th class="r">Steel (Qtl)</th><th class="r">Steel (MT)</th></tr></thead>
        <tbody>${trs}<tr class="tot"><td colspan="5">Lumpsum Sub-Total</td><td class="r mono">${_f2(lsKg)} kg</td><td class="r mono">${(lsKg / 100).toFixed(3)} Qtl</td><td class="r mono">${(lsKg / 1000).toFixed(3)} MT</td></tr></tbody>
      </table>`;
    }

    const bbsNetKg = entries.reduce((s, r) => s + (+r.wtKg || 0), 0);
    const bbsGrossKg = bbsNetKg * (1 + (+wastePct || 0) / 100);
    const totalAnnexKg = lsKg + bbsGrossKg;

    // BOQ Reconciliation against all BBS-linked rows in scope
    const bbsRows = [
      ...collectToolMeasRows(p, sc, 'bbs-lumpsum'),
      ...collectToolMeasRows(p, sc, 'bbs-basic'),
      ...collectToolMeasRows(p, sc, 'bbs-studio')
    ];
    const linkedItemsSet = new Set(bbsRows.map(x => x.item.id));
    let boqNormKg = 0;
    bbsRows.forEach(x => {
      const f = _steelFac(x.item.unit);
      boqNormKg += f > 0 ? (x.qty / f) : x.qty;
    });
    const firstUnit = bbsRows[0]?.item?.unit || 'kg';
    const dispFac = _steelFac(firstUnit);
    const dispUnit = _steelLbl(firstUnit);
    const reconHtml = renderReconStripHtml({
      label: 'Steel Total',
      annexQty: totalAnnexKg * dispFac,
      boqQty: boqNormKg * dispFac,
      unit: dispUnit,
      linkedItemsCount: linkedItemsSet.size,
      note: dispFac !== 1 ? `normalized to ${dispUnit}` : (wastePct > 0 ? `incl. ${wastePct}% waste` : ''),
      actionLabel: 'Open Steel & BBS'
    }, `openBbsForScope('${_escJs(sc.key)}')`);

    const detHtml = entries.length
      ? (typeof global.buildFullBbsReportHtml === 'function' ? global.buildFullBbsReportHtml(entries, wastePct) : '')
      : '';

    return reconHtml + lsHtml + detHtml;
  }

  function _buildElectricalAnnexureBody(p, sc) {
    const hasEi = sc.kind === 'estimate' && typeof global.hasEiAnnexureData === 'function' && global.hasEiAnnexureData(p);
    const hasElc = _hasElectricalStudioData(p, sc);

    const elcRows = collectToolMeasRows(p, sc, 'electrical-studio');
    const eiRows = collectToolMeasRows(p, sc, 'ei-matrix');
    const linkedSet = new Set([...elcRows, ...eiRows].map(x => x.item.id));
    const elcItems = hasElc
      ? ((sc.kind === 'bill' ? sc.billObj?.studios?.electrical : p.estimate?.studios?.electrical)?.civilmateItems || []).length
      : 0;
    const eiLinkedCols = hasEi ? (p.estimate?.eiAnnexure?.cols || []).filter(c => c.linkItemId).length : 0;
    const annexCount = linkedSet.size > 0 ? linkedSet.size : (eiLinkedCols + elcItems);
    const boqPts = [...elcRows, ...eiRows].reduce((s, x) => s + x.qty, 0);
    const eiTot = hasEi
      ? (p.estimate.eiAnnexure.matrix || []).reduce((s, loc) => s + (loc.rows || []).reduce((rs, rw) => rs + (p.estimate.eiAnnexure.cols || []).reduce((cs, c) => cs + (+(rw.vals?.[c.id] || 0)), 0), 0), 0)
      : 0;
    const elcBoqSum = elcRows.reduce((s, x) => s + x.qty, 0);
    const reconStatus = linkedSet.size === 0 ? 'unlinked' : (hasEi && eiLinkedCols > 0 && Math.abs(eiTot - eiRows.reduce((s, x) => s + x.qty, 0)) > 0.01 ? 'drift' : 'match');

    const reconHtml = renderReconStripHtml({
      label: 'Electrical & E.I.',
      annexQty: hasEi ? eiTot : elcBoqSum,
      boqQty: hasEi ? eiRows.reduce((s, x) => s + x.qty, 0) : elcBoqSum,
      unit: 'qty',
      linkedItemsCount: linkedSet.size,
      status: reconStatus,
      note: `${hasElc ? 'Studio active' : ''}${hasElc && hasEi ? ' + ' : ''}${hasEi ? 'EI Matrix active' : ''}`
    }, '');

    let studioPart = '';
    if (hasElc && typeof global.buildRegisteredStudioAnnexuresHtml === 'function') {
      studioPart = `<div class="anx-sub-sec"><h4 class="anx-sub-h">B.1 — Electrical &amp; ELV Studio Schedule, Load &amp; Material Take-Off</h4>${global.buildRegisteredStudioAnnexuresHtml(p, sc)}</div>`;
    }
    let eiPart = '';
    if (hasEi && typeof global.buildEiAnnexureHtml === 'function') {
      eiPart = `<div class="anx-sub-sec"><h4 class="anx-sub-h">B.2 — Electrical Installation (E.I.) Fixture Matrix Schedule</h4>${global.buildEiAnnexureHtml(p)}</div>`;
    }
    return reconHtml + studioPart + eiPart;
  }

  function _buildEarthworkBody(p, sc) {
    const rows = collectToolMeasRows(p, sc, 'earth');
    let excTot = 0, bfTot = 0;
    const trs = rows.map((x, idx) => {
      const pm = x.m.tsMeta?.params || x.m.toolLink?.params || {};
      const unit = x.m.tsMeta?.unit || x.m.toolLink?.unit || 'metric';
      const u = unit === 'imperial' ? 'ft' : 'm';
      const modeVal = +(pm.mode ?? 1);
      const isBackfill = modeVal < 0;
      const shape = pm.shape === 'trap' ? 'Trapezoidal (Prismoidal)' : 'Rectangular';
      const dims = pm.shape === 'trap'
        ? `Top ${pm.tLt || 0}×${pm.tWt || 0}, Bot ${pm.tLb || 0}×${pm.tWb || 0}, D=${pm.tD || 0}${u}`
        : `${pm.rL || 0}×${pm.rW || 0}×${pm.rD || 0}${u}`;
      const allow = [pm.ws ? '+0.6m WS' : '', pm.depthAllow ? '+Depth Slope' : ''].filter(Boolean).join(', ') || '—';
      const no = +(x.m.no ?? pm.nos ?? 1);
      const uVol = +(x.m.direct ?? 0);
      if (isBackfill) bfTot += Math.abs(x.qty);
      else excTot += Math.abs(x.qty);
      return `<tr><td class="c">${idx + 1}</td><td><b>#${x.sr} ${_esc(x.item.code)}</b></td><td>${_esc(pm.name || x.m.desc)}</td><td class="c">${isBackfill ? 'Backfill (−)' : 'Excavation (+)'}</td><td>${shape}</td><td class="mono">${_esc(dims)}</td><td>${_esc(allow)}</td><td class="r mono">${_f3(no)}</td><td class="r mono">${_f3(uVol)}</td><td class="r mono"><b>${_f3(x.qty)}</b></td></tr>`;
    }).join('');
    const netVol = excTot - bfTot;
    const boqSum = rows.reduce((s, x) => s + x.qty, 0);
    const reconHtml = renderReconStripHtml({
      label: 'Earthwork Net',
      annexQty: netVol,
      boqQty: boqSum,
      unit: 'cum',
      linkedItemsCount: new Set(rows.map(r => r.item.id)).size,
      note: `Exc: ${_f3(excTot)} • Backfill: ${_f3(bfTot)} cum`,
      actionLabel: 'Open Earthwork Calc'
    }, `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','earth');`);
    return `${reconHtml}
      <table class="std">
        <thead><tr><th style="width:36px;">S.No</th><th style="width:86px;">BOQ Item</th><th>Pit / Trench</th><th class="c">Mode</th><th>Shape</th><th>Input Dimensions</th><th>Allowances</th><th class="r">No.</th><th class="r">Unit Vol (cum)</th><th class="r">Total Vol (cum)</th></tr></thead>
        <tbody>${trs}
          <tr class="sub-tot"><td colspan="9">Excavation Sub-Total (+)</td><td class="r mono">${_f3(excTot)} cum</td></tr>
          ${bfTot > 0 ? `<tr class="sub-tot"><td colspan="9">Backfill / Deduction Sub-Total (−)</td><td class="r mono">−${_f3(bfTot)} cum</td></tr>` : ''}
          <tr class="gt"><td colspan="9">Net Earthwork Volume</td><td class="r mono">${_f3(netVol)} cum</td></tr>
        </tbody>
      </table>`;
  }

  function _buildFootingsBody(p, sc) {
    const rows = collectToolMeasRows(p, sc, 'footing');
    let concTot = 0, shuttTot = 0;
    const trs = rows.map((x, idx) => {
      const pm = x.m.tsMeta?.params || x.m.toolLink?.params || {};
      const desc = String(x.m.desc || '');
      const isShutt = /shutt|formwork/i.test(desc);
      const nos = +(x.m.no ?? pm.nos ?? 1);
      const perFt = +(x.m.direct ?? 0);
      if (isShutt) shuttTot += x.qty;
      else concTot += x.qty;
      const dStr = pm.dims ? Object.entries(pm.dims).slice(0, 4).map(([k, v]) => `${k.replace(/^ft-/, '')}:${v}`).join(', ') : '—';
      const basis = isShutt ? 'Shuttering (sqm)' : 'Concrete (cum)';
      return `<tr><td class="c">${idx + 1}</td><td><b>#${x.sr} ${_esc(x.item.code)}</b></td><td>${_esc(pm.name || desc)}</td><td class="c">${_esc(pm.mat || 'RCC')}</td><td>${_esc((pm.plan || 'rect') + ' / ' + (pm.elev || 'flat'))}</td><td class="mono" style="font-size:10.5px;">${_esc(dStr)}</td><td class="c">${basis}</td><td class="r mono">${_f3(nos)}</td><td class="r mono">${_f3(perFt)}</td><td class="r mono"><b>${_f3(x.qty)}</b></td></tr>`;
    }).join('');
    const reconHtml = renderReconStripHtml({
      label: 'Footings Linked',
      annexQty: concTot + shuttTot,
      boqQty: rows.reduce((s, x) => s + x.qty, 0),
      unit: 'qty',
      linkedItemsCount: new Set(rows.map(r => r.item.id)).size,
      note: `Concrete: ${_f3(concTot)} cum • Shuttering: ${_f3(shuttTot)} sqm`,
      actionLabel: 'Open Footings Calc'
    }, `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','footing');`);
    return `${reconHtml}${_footingProfileSvg()}
      <table class="std">
        <thead><tr><th style="width:36px;">S.No</th><th style="width:86px;">BOQ Item</th><th>Footing Mark</th><th class="c">Mat</th><th>Type (Plan / Elev)</th><th>Key Dims</th><th class="c">Basis</th><th class="r">Nos</th><th class="r">Per Footing</th><th class="r">Total Qty</th></tr></thead>
        <tbody>${trs}
          <tr class="sub-tot"><td colspan="9">Concrete Sub-Total</td><td class="r mono">${_f3(concTot)} cum</td></tr>
          <tr class="sub-tot"><td colspan="9">Shuttering Sub-Total</td><td class="r mono">${_f3(shuttTot)} sqm</td></tr>
        </tbody>
      </table>`;
  }

  function _buildPipeBody(p, sc) {
    const rows = collectToolMeasRows(p, sc, 'pipe');
    let excTot = 0, pccTot = 0, layTot = 0;
    const trs = rows.map((x, idx) => {
      const pm = x.m.tsMeta?.params || x.m.toolLink?.params || {};
      const desc = String(x.m.desc || '');
      const comp = /excav/i.test(desc) ? 'Excavation (cum)' : (/pcc|bed/i.test(desc) ? 'Net PCC Bedding (cum)' : 'Pipe Laying (m)');
      if (comp.startsWith('Excav')) excTot += x.qty;
      else if (comp.startsWith('Net PCC')) pccTot += x.qty;
      else layTot += x.qty;
      const spec = `${pm.type || 'RCC'} Ø${pm.dia || '—'}mm`;
      return `<tr><td class="c">${idx + 1}</td><td><b>#${x.sr} ${_esc(x.item.code)}</b></td><td>${_esc(pm.name || desc)}</td><td class="c mono">${_esc(spec)}</td><td class="r mono">${_esc(pm.len ?? '—')}</td><td class="r mono">${_esc(pm.depth ?? '—')}</td><td class="c">${comp}</td><td class="r mono">${_f3(x.m.no ?? pm.nos ?? 1)}</td><td class="r mono"><b>${_f3(x.qty)}</b></td></tr>`;
    }).join('');
    const reconHtml = renderReconStripHtml({
      label: 'Pipe Trench',
      annexQty: excTot + pccTot + layTot,
      boqQty: rows.reduce((s, x) => s + x.qty, 0),
      unit: 'qty',
      linkedItemsCount: new Set(rows.map(r => r.item.id)).size,
      note: `Exc: ${_f3(excTot)} cum • PCC: ${_f3(pccTot)} cum • Lay: ${_f3(layTot)} m`,
      actionLabel: 'Open Pipe Calc'
    }, `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','pipe');`);
    return `${reconHtml}
      <table class="std">
        <thead><tr><th style="width:36px;">S.No</th><th style="width:86px;">BOQ Item</th><th>Reach / Line</th><th class="c">Pipe Spec</th><th class="r">Length</th><th class="r">Depth</th><th class="c">Component</th><th class="r">Nos</th><th class="r">Total Qty</th></tr></thead>
        <tbody>${trs}
          <tr class="sub-tot"><td colspan="8">Trench Excavation Sub-Total</td><td class="r mono">${_f3(excTot)} cum</td></tr>
          <tr class="sub-tot"><td colspan="8">Net PCC Bedding Sub-Total</td><td class="r mono">${_f3(pccTot)} cum</td></tr>
          <tr class="gt"><td colspan="8">Pipe Supply &amp; Laying Sub-Total</td><td class="r mono">${_f3(layTot)} m</td></tr>
        </tbody>
      </table>`;
  }

  function _buildStructBody(p, sc) {
    const rows = collectToolMeasRows(p, sc, 'struct');
    let totKg = 0;
    const trs = rows.map((x, idx) => {
      const pm = x.m.tsMeta?.params || x.m.toolLink?.params || {};
      const unitFac = _steelFac(x.item.unit);
      const wtKg = unitFac > 0 ? (x.qty / unitFac) : x.qty;
      totKg += wtKg;
      const spec = pm.mode === 'cus'
        ? `${pm.cusType || 'Plate'} (${pm.cusL || 0}×${pm.cusW || 0}, t=${pm.cusT || 0}mm)`
        : `${pm.cat || 'IS:SP:6'} (${pm.profileVal || '—'} kg/m)`;
      const dim = pm.mode === 'cus' ? `ρ=${pm.cusDen || 7850}` : `L=${pm.len || '—'}`;
      return `<tr><td class="c">${idx + 1}</td><td><b>#${x.sr} ${_esc(x.item.code)}</b></td><td>${_esc(pm.name || x.m.desc)}</td><td>${_esc(spec)}</td><td class="c mono">${_esc(dim)}</td><td class="r mono">${_f3(x.m.no ?? pm.nos ?? 1)}</td><td class="r mono"><b>${_f2(wtKg)}</b></td><td class="r mono">${(wtKg / 100).toFixed(3)}</td><td class="r mono">${(wtKg / 1000).toFixed(3)}</td></tr>`;
    }).join('');
    const reconHtml = renderReconStripHtml({
      label: 'Structural Steel',
      annexQty: totKg,
      boqQty: totKg,
      unit: 'kg',
      linkedItemsCount: new Set(rows.map(r => r.item.id)).size,
      note: `${(totKg / 100).toFixed(3)} Qtl • ${(totKg / 1000).toFixed(3)} MT`,
      actionLabel: 'Open Struct. Steel Calc'
    }, `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','struct');`);
    return `${reconHtml}
      <table class="std">
        <thead><tr><th style="width:36px;">S.No</th><th style="width:86px;">BOQ Item</th><th>Member</th><th>Section / Plate Spec</th><th class="c">Dims / Len</th><th class="r">Nos</th><th class="r">Weight (kg)</th><th class="r">Weight (Qtl)</th><th class="r">Weight (MT)</th></tr></thead>
        <tbody>${trs}
          <tr class="gt"><td colspan="6">GRAND TOTAL (IS:SP:6)</td><td class="r mono">${_f2(totKg)} kg</td><td class="r mono">${(totKg / 100).toFixed(3)} Qtl</td><td class="r mono">${(totKg / 1000).toFixed(3)} MT</td></tr>
        </tbody>
      </table>`;
  }

  function _getBldgSchedStoreForAnx(p, sc) {
    if (typeof global.getBldgSchedStore === 'function') return global.getBldgSchedStore(p, sc.key);
    if (sc.kind === 'dnit') return p?.dnit?.bldgSchedules || null;
    if (sc.kind === 'variation') return sc.varObj?.bldgSchedules || null;
    if (sc.kind === 'bill') return sc.billObj?.bldgSchedules || null;
    return p?.estimate?.bldgSchedules || null;
  }

  function _buildSchedulesBody(p, sc) {
    const st = _getBldgSchedStoreForAnx(p, sc);
    if (!st) return '';
    const fCalc = typeof global.computeRoomFinishesTotals === 'function' ? global.computeRoomFinishesTotals(st) : { rows: [], totals: { floorArea: 0, netWall: 0, dadoArea: 0, skirtRmt: 0 } };
    const dCalc = typeof global.computeDwvTotals === 'function' ? global.computeDwvTotals(st) : { rows: [], totals: { frameLen: 0, frameVol: 0, shutterArea: 0, wallDedArea: 0 } };
    const finRows = collectToolMeasRows(p, sc, 'finishes');
    const dwvRows = collectToolMeasRows(p, sc, 'dwv');
    const linkedCount = new Set([...finRows, ...dwvRows].map(x => x.item.id)).size;
    const reconHtml = renderReconStripHtml({
      label: 'Building Schedules',
      annexQty: fCalc.totals.floorArea + fCalc.totals.netWall + dCalc.totals.shutterArea,
      boqQty: [...finRows, ...dwvRows].reduce((s, x) => s + Math.abs(x.qty), 0),
      unit: 'qty',
      linkedItemsCount: linkedCount,
      status: linkedCount > 0 ? 'match' : 'unlinked',
      note: `${fCalc.rows.length} room(s) • ${dCalc.rows.length} opening type(s)`
    }, '');
    const roomHtml = fCalc.rows.length ? `<div class="anx-sub-sec"><h4 class="anx-sub-h">G.1 — Room Finishes Matrix</h4>
      <table class="std"><thead><tr><th>Floor</th><th>Room</th><th class="r">Nos</th><th class="r">L (m)</th><th class="r">W (m)</th><th class="r">H (m)</th><th class="r">Ded. (sqm)</th><th class="r">Floor (sqm)</th><th class="r">Wall Net (sqm)</th><th class="r">Dado (sqm)</th><th class="r">Skirt (rmt)</th></tr></thead>
      <tbody>${fCalc.rows.map(r => `<tr><td>${_esc(r.raw.floor || '')}</td><td><b>${_esc(r.raw.name || '')}</b></td><td class="r mono">${r.nos}</td><td class="r mono">${_f3(r.L)}</td><td class="r mono">${_f3(r.W)}</td><td class="r mono">${_f3(r.H)}</td><td class="r mono">${_f3(r.openDed)}</td><td class="r mono"><b>${_f3(r.floorArea)}</b></td><td class="r mono"><b>${_f3(r.netWall)}</b></td><td class="r mono">${_f3(r.dadoArea)}</td><td class="r mono">${_f3(r.skirtRmt)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="7">Total Room Finishes</td><td class="r mono">${_f3(fCalc.totals.floorArea)}</td><td class="r mono">${_f3(fCalc.totals.netWall)}</td><td class="r mono">${_f3(fCalc.totals.dadoArea)}</td><td class="r mono">${_f3(fCalc.totals.skirtRmt)}</td></tr></tbody></table></div>` : '';
    const openHtml = dCalc.rows.length ? `<div class="anx-sub-sec"><h4 class="anx-sub-h">G.2 — D/W/V Opening Schedule</h4>
      <table class="std"><thead><tr><th>Mark</th><th>Type</th><th>Description</th><th class="r">W (m)</th><th class="r">H (m)</th><th class="r">Nos</th><th class="c">Frame (mm)</th><th class="r">Frame (m)</th><th class="r">Vol (cum)</th><th class="r">Shutter (sqm)</th><th class="r">Wall Ded. (sqm)</th></tr></thead>
      <tbody>${dCalc.rows.map(o => `<tr><td><b>${_esc(o.raw.mark || '')}</b></td><td>${_esc(o.type)}</td><td>${_esc(o.raw.desc || '')}</td><td class="r mono">${_f3(o.W)}</td><td class="r mono">${_f3(o.H)}</td><td class="r mono">${o.nos}</td><td class="c mono">${o.secW}×${o.secT}</td><td class="r mono">${_f3(o.frameLen)}</td><td class="r mono">${_f3(o.frameVol)}</td><td class="r mono"><b>${_f3(o.shutterArea)}</b></td><td class="r mono">${_f3(o.wallDedArea)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="7">Total Openings</td><td class="r mono">${_f3(dCalc.totals.frameLen)} m</td><td class="r mono">${_f3(dCalc.totals.frameVol)} cum</td><td class="r mono">${_f3(dCalc.totals.shutterArea)} sqm</td><td class="r mono">${_f3(dCalc.totals.wallDedArea)} sqm</td></tr></tbody></table></div>` : '';
    return reconHtml + roomHtml + openHtml;
  }

  function _buildRoadBody(p, sc) {
    const rows = collectToolMeasRows(p, sc, 'road');
    let subTot = 0, baseTot = 0, surfTot = 0, edgeTot = 0;
    const trs = rows.map((x, idx) => {
      const pm = x.m.tsMeta?.params || x.m.toolLink?.params || {};
      const desc = String(x.m.desc || '');
      const grp = /excav|box\s*cut|subgrade/i.test(desc) ? 'Subgrade'
        : (/sand|pcc|gsb|wmm/i.test(desc) ? 'Base / Sub-base'
        : (/kerb|edg|shutt/i.test(desc) ? 'Kerb / Edge' : 'Surface'));
      if (grp === 'Subgrade') subTot += x.qty;
      else if (grp === 'Base / Sub-base') baseTot += x.qty;
      else if (grp === 'Kerb / Edge') edgeTot += x.qty;
      else surfTot += x.qty;
      return `<tr><td class="c">${idx + 1}</td><td><b>#${x.sr} ${_esc(x.item.code)}</b></td><td>${_esc(pm.name || desc)}</td><td class="c">${_esc(String(pm.preset || 'ipb').toUpperCase())}</td><td>${grp}</td><td class="r mono">${_esc(pm.len || '—')}×${_esc(pm.w || '—')}</td><td class="r mono">${_f3(x.m.no ?? pm.nos ?? 1)}</td><td class="r mono"><b>${_f3(x.qty)}</b></td></tr>`;
    }).join('');
    const reconHtml = renderReconStripHtml({
      label: 'Road & IPB',
      annexQty: subTot + baseTot + surfTot + edgeTot,
      boqQty: rows.reduce((s, x) => s + x.qty, 0),
      unit: 'qty',
      linkedItemsCount: new Set(rows.map(r => r.item.id)).size,
      note: `Sub: ${_f3(subTot)} • Base: ${_f3(baseTot)} • Surf: ${_f3(surfTot)} • Edge: ${_f3(edgeTot)}`
    }, `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','road');`);
    return `${reconHtml}
      <table class="std">
        <thead><tr><th style="width:36px;">S.No</th><th style="width:86px;">BOQ Item</th><th>Street / Layer</th><th class="c">Preset</th><th>Layer Group</th><th class="r">L×W</th><th class="r">Nos</th><th class="r">Total Qty</th></tr></thead>
        <tbody>${trs}
          <tr class="sub-tot"><td colspan="7">Subgrade / Excavation Sub-Total</td><td class="r mono">${_f3(subTot)}</td></tr>
          <tr class="sub-tot"><td colspan="7">Base / Sub-base Sub-Total</td><td class="r mono">${_f3(baseTot)}</td></tr>
          <tr class="sub-tot"><td colspan="7">Surface / Paving Sub-Total</td><td class="r mono">${_f3(surfTot)}</td></tr>
          ${edgeTot > 0 ? `<tr class="sub-tot"><td colspan="7">Kerb / Side Shuttering Sub-Total</td><td class="r mono">${_f3(edgeTot)}</td></tr>` : ''}
        </tbody>
      </table>`;
  }

  // Declarative registry of all 8 Official CivilMate Engineering Annexures
  const CM_ANNEXURES = Object.freeze([
    {
      id: 'bbs',
      code: 'Annex-A',
      title: 'IS 2502 Bar Bending Schedule & Steel Reinforcement',
      shortTitle: 'Steel & BBS',
      icon: 'grid_on',
      orient: 'landscape',
      toolIds: ['bbs-lumpsum', 'bbs-basic', 'bbs-studio'],
      hasData: (p, sc) => typeof global.hasBbsAnnexureData === 'function' && !!global.hasBbsAnnexureData(p, _normalizeScopeObj(p, sc).key),
      getEditAction: sc => `openBbsForScope('${_escJs(sc.key)}')`,
      editLabel: 'Edit Steel & BBS',
      buildHtml: (p, sc) => _buildBbsAnnexureBody(p, _normalizeScopeObj(p, sc))
    },
    {
      id: 'electrical',
      code: 'Annex-B',
      title: 'Electrical & E.I. Schedule, Fixtures & Material Take-Off',
      shortTitle: 'Electrical & EI',
      icon: 'bolt',
      orient: 'landscape',
      toolIds: ['ei-matrix', 'electrical-studio'],
      hasData: (p, sc) => {
        const s = _normalizeScopeObj(p, sc);
        const hasEi = s.kind === 'estimate' && typeof global.hasEiAnnexureData === 'function' && !!global.hasEiAnnexureData(p);
        return hasEi || _hasElectricalStudioData(p, s);
      },
      getEditAction: sc => `openStudio('electrical','${_escJs(sc.key)}')`,
      editLabel: 'Open Electrical Studio',
      buildHtml: (p, sc) => _buildElectricalAnnexureBody(p, _normalizeScopeObj(p, sc))
    },
    {
      id: 'earthwork',
      code: 'Annex-C',
      title: 'Earthwork Prismoidal & Excavation Calculation Sheet',
      shortTitle: 'Earthwork',
      icon: 'terrain',
      orient: 'landscape',
      toolIds: ['earth'],
      hasData: (p, sc) => collectToolMeasRows(p, sc, 'earth').length > 0,
      getEditAction: sc => `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','earth')`,
      editLabel: 'Open Earthwork Calc',
      buildHtml: (p, sc) => _buildEarthworkBody(p, _normalizeScopeObj(p, sc))
    },
    {
      id: 'footings',
      code: 'Annex-D',
      title: 'RCC Footings Concrete & Shuttering Calculation Sheet',
      shortTitle: 'RCC Footings',
      icon: 'foundation',
      orient: 'landscape',
      toolIds: ['footing'],
      hasData: (p, sc) => collectToolMeasRows(p, sc, 'footing').length > 0,
      getEditAction: sc => `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','footing')`,
      editLabel: 'Open Footings Calc',
      buildHtml: (p, sc) => _buildFootingsBody(p, _normalizeScopeObj(p, sc))
    },
    {
      id: 'pipe',
      code: 'Annex-E',
      title: 'Pipe Trench, PCC Bedding & Laying Calculation Sheet',
      shortTitle: 'Pipe Trench',
      icon: 'water_drop',
      orient: 'landscape',
      toolIds: ['pipe'],
      hasData: (p, sc) => collectToolMeasRows(p, sc, 'pipe').length > 0,
      getEditAction: sc => `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','pipe')`,
      editLabel: 'Open Pipe Calc',
      buildHtml: (p, sc) => _buildPipeBody(p, _normalizeScopeObj(p, sc))
    },
    {
      id: 'struct',
      code: 'Annex-F',
      title: 'Structural Steel Weight Calculation Sheet (IS:SP:6)',
      shortTitle: 'Struct. Steel',
      icon: 'precision_manufacturing',
      orient: 'portrait',
      toolIds: ['struct'],
      hasData: (p, sc) => collectToolMeasRows(p, sc, 'struct').length > 0,
      getEditAction: sc => `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','struct')`,
      editLabel: 'Open Steel Calc',
      buildHtml: (p, sc) => _buildStructBody(p, _normalizeScopeObj(p, sc))
    },
    {
      id: 'schedules',
      code: 'Annex-G',
      title: 'Building Schedules — Room Finishes & D/W/V Opening Schedule',
      shortTitle: 'Schedules',
      icon: 'domain_add',
      orient: 'landscape',
      toolIds: ['finishes', 'dwv'],
      hasData: (p, sc) => {
        const st = _getBldgSchedStoreForAnx(p, _normalizeScopeObj(p, sc));
        return !!((st?.rooms?.length || 0) + (st?.openings?.length || 0));
      },
      getEditAction: sc => `if(typeof openBldgSchedulesModal==='function')openBldgSchedulesModal('${_escJs(sc.key)}','finishes')`,
      editLabel: 'Open Building Schedules',
      buildHtml: (p, sc) => _buildSchedulesBody(p, _normalizeScopeObj(p, sc))
    },
    {
      id: 'road',
      code: 'Annex-H',
      title: 'Road / Pavement Crust & IPB Calculation Sheet',
      shortTitle: 'Road / IPB',
      icon: 'add_road',
      orient: 'landscape',
      toolIds: ['road'],
      hasData: (p, sc) => collectToolMeasRows(p, sc, 'road').length > 0,
      getEditAction: sc => `if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','road')`,
      editLabel: 'Open Road & IPB Calc',
      buildHtml: (p, sc) => _buildRoadBody(p, _normalizeScopeObj(p, sc))
    }
  ]);

  function getAnnexureForTool(toolId) {
    if (!toolId) return null;
    return CM_ANNEXURES.find(a => a.toolIds.includes(toolId)) || null;
  }

  function getAnnexureCodeForTool(toolId) {
    const hit = getAnnexureForTool(toolId);
    return hit ? hit.code : '';
  }

  function hasAnyCalcAnnexureData(p, sc) {
    const s = _normalizeScopeObj(p, sc);
    return CM_ANNEXURES.filter(a => ['earthwork', 'footings', 'pipe', 'struct', 'schedules', 'road'].includes(a.id)).some(a => {
      try { return a.hasData(p, s); } catch (_) { return false; }
    });
  }

  function buildActiveCalcAnnexuresForDoq(p, sc) {
    const s = _normalizeScopeObj(p, sc);
    return CM_ANNEXURES
      .filter(a => ['earthwork', 'footings', 'pipe', 'struct', 'schedules', 'road'].includes(a.id))
      .filter(a => { try { return a.hasData(p, s); } catch (_) { return false; } })
      .map(a => `<section class="cm-page-${a.orient} cm-page-break"><div class="anx-print-banner"><span>${_esc(a.code)}</span><h3>${_esc(a.title)}</h3></div>${a.buildHtml(p, s)}</section>`)
      .join('');
  }

  function _renderQuickLaunchGrid(sc) {
    return `<div class="anx-empty-grid">
      <button type="button" class="anx-empty-card" onclick="openBbsForScope('${_escJs(sc.key)}')">
        <span class="material-icons">grid_on</span>
        <strong>Steel &amp; BBS Studio (Annex-A)</strong>
        <span class="mu">Lumpsum kg/m³, Basic BBS &amp; IS 2502 CAD schedules</span>
      </button>
      <button type="button" class="anx-empty-card" onclick="openStudio('electrical','${_escJs(sc.key)}')">
        <span class="material-icons">bolt</span>
        <strong>Electrical &amp; ELV Studio (Annex-B.1)</strong>
        <span class="mu">Load, DB matrix, HSR Ch.23/38 &amp; MTO indent</span>
      </button>
      <button type="button" class="anx-empty-card" onclick="switchView('estimate');setTimeout(()=>document.getElementById('btnToolEi')?.click(),60);">
        <span class="material-icons">electrical_services</span>
        <strong>EI Fixture Matrix (Annex-B.2)</strong>
        <span class="mu">Room-by-fixture counts linked to Estimate items</span>
      </button>
      <button type="button" class="anx-empty-card" onclick="if(typeof openToolsSuite==='function')openToolsSuite(false,'${_escJs(sc.key)}','earth');">
        <span class="material-icons">construction</span>
        <strong>Civil Calculators (Annex-C to F)</strong>
        <span class="mu">Earthwork, RCC Footings, Pipe Trench &amp; Struct. Steel</span>
      </button>
    </div>`;
  }

  function buildUnifiedAnnexuresHubHtml(p, sc) {
    if (!p) return '';
    const scope = _normalizeScopeObj(p, sc);
    const states = CM_ANNEXURES.map(anx => {
      let active = false;
      try { active = !!anx.hasData(p, scope); } catch (_) { active = false; }
      return { anx, active };
    });
    const activeList = states.filter(x => x.active);
    if (activeAnxFilter !== 'all' && !states.some(x => x.anx.id === activeAnxFilter)) {
      activeAnxFilter = 'all';
    }

    const pills = [
      `<button type="button" class="anx-tab-pill${activeAnxFilter === 'all' ? ' on' : ''}" onclick="window.setActiveAnnexureFilter('all')">All Active <span class="anx-pill-cnt">${activeList.length}</span></button>`,
      ...states.map(({ anx, active }) =>
        `<button type="button" class="anx-tab-pill${activeAnxFilter === anx.id ? ' on' : ''}${active ? '' : ' is-empty'}" onclick="window.setActiveAnnexureFilter('${_escJs(anx.id)}')" title="${_esc(anx.title)}">${_esc(anx.code)}: ${_esc(anx.shortTitle)}${active ? '<span class="anx-pill-dot">●</span>' : ''}</button>`
      )
    ].join('');

    const hubBar = `<div class="anx-hub-bar">
      <div class="anx-tab-pills">${pills}</div>
      <div class="bar" style="gap:6px;">
        <button type="button" class="btn btn-primary btn-sm" ${activeList.length ? '' : 'disabled'} onclick="window.printAnnexuresPackage('${_escJs(scope.key)}')" title="Print selected Annexures with mixed Portrait/Landscape A4 pages"><span class="material-icons" style="font-size:15px;">print</span> Print Package (Mixed A4)</button>
      </div>
    </div>`;

    const visibleStates = activeAnxFilter === 'all'
      ? activeList
      : states.filter(x => x.anx.id === activeAnxFilter && x.active);

    if (!visibleStates.length) {
      const targetMeta = activeAnxFilter === 'all' ? null : CM_ANNEXURES.find(a => a.id === activeAnxFilter);
      const emptyBanner = targetMeta
        ? `<div class="anx-empty-note"><span class="material-icons">description</span><div><strong>${_esc(targetMeta.code)}: ${_esc(targetMeta.title)}</strong><div class="mu">No entries recorded yet for ${_esc(scope.label)}. Launch the linked tool below to populate this official annexure.</div></div><button type="button" class="btn btn-primary btn-sm" onclick="${targetMeta.getEditAction(scope)}">${_esc(targetMeta.editLabel)}</button></div>`
        : `<div class="anx-empty-note"><span class="material-icons">folder_open</span><div><strong>No Engineering Annexures Recorded Yet</strong><div class="mu">Launch any studio or calculator below — CivilMate automatically builds official PWD Annexures (A–F) with BOQ reconciliation and mixed-orientation A4 printing.</div></div></div>`;
      return hubBar + emptyBanner + _renderQuickLaunchGrid(scope);
    }

    const cards = visibleStates.map(({ anx }) => {
      const checked = anxPkgSelected.has(anx.id);
      let bodyHtml = '';
      try { bodyHtml = anx.buildHtml(p, scope); } catch (err) { bodyHtml = `<div class="mu">Unable to render annexure (${_esc(err?.message || 'error')})</div>`; }
      return `<section class="anx-section-card" data-anx-id="${_esc(anx.id)}">
        <div class="anx-card-hdr">
          <div class="anx-card-title">
            <label class="anx-pkg-ck" title="Include in Print Package"><input type="checkbox" ${checked ? 'checked' : ''} onchange="window.toggleAnnexurePkgCheck('${_escJs(anx.id)}',this.checked)"></label>
            <span class="anx-code-pill">${_esc(anx.code)}</span>
            <span class="material-icons" style="font-size:17px;color:var(--primary);">${_esc(anx.icon)}</span>
            <strong>${_esc(anx.title)}</strong>
            <span class="anx-orient-pill">${anx.orient === 'landscape' ? 'Landscape' : 'Portrait'}</span>
          </div>
          <div class="anx-card-actions">
            <button type="button" class="btn btn-soft btn-sm" onclick="${anx.getEditAction(scope)}"><span class="material-icons" style="font-size:14px;">open_in_new</span> ${_esc(anx.editLabel)}</button>
            <button type="button" class="btn btn-ghost btn-sm" onclick="window.printSingleAnnexure('${_escJs(anx.id)}','${_escJs(scope.key)}')"><span class="material-icons" style="font-size:14px;">print</span> Print This</button>
          </div>
        </div>
        <div class="anx-card-body">${bodyHtml}</div>
      </section>`;
    }).join('');

    return hubBar + cards;
  }

  function setActiveAnnexureFilter(anxId) {
    activeAnxFilter = anxId || 'all';
    if (typeof global.renderReportsView === 'function') global.renderReportsView();
  }

  function toggleAnnexurePkgCheck(anxId, checked) {
    if (!anxId) return;
    if (checked) anxPkgSelected.add(anxId);
    else anxPkgSelected.delete(anxId);
  }

  function printSingleAnnexure(anxId, scopeKey) {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    const anx = CM_ANNEXURES.find(a => a.id === anxId);
    if (!p || !anx) return;
    const sc = _normalizeScopeObj(p, scopeKey || 'estimate');
    const html = `<section class="cm-page-${anx.orient}">${anx.buildHtml(p, sc)}</section>`;
    if (typeof global.printDocument === 'function') {
      global.printDocument(`${anx.code}: ${anx.title} — ${sc.label}`, html, anx.orient);
    }
  }

  function printAnnexuresPackage(scopeKey, explicitIds) {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    if (!p) return;
    const sc = _normalizeScopeObj(p, scopeKey || 'estimate');
    const allow = Array.isArray(explicitIds) && explicitIds.length ? new Set(explicitIds) : anxPkgSelected;
    const chosen = CM_ANNEXURES.filter(a => allow.has(a.id) && (() => { try { return a.hasData(p, sc); } catch (_) { return false; } })());
    if (!chosen.length) {
      if (typeof global.toast === 'function') global.toast('Select at least one active Annexure to print');
      return;
    }
    const html = chosen.map((anx, idx) =>
      `<section class="cm-page-${anx.orient}${idx > 0 ? ' cm-page-break' : ''}"><div class="anx-print-banner"><span>${_esc(anx.code)}</span><h3>${_esc(anx.title)}</h3></div>${anx.buildHtml(p, sc)}</section>`
    ).join('');
    if (typeof global.printDocument === 'function') {
      global.printDocument(`${sc.label} — Engineering Annexures Package`, html, chosen[0].orient, { mixedOrient: true });
    }
  }

  global.CM_ANNEXURES = CM_ANNEXURES;
  global.getAnnexureForTool = getAnnexureForTool;
  global.getAnnexureCodeForTool = getAnnexureCodeForTool;
  global.getBbsShapeSvg = getBbsShapeSvg;
  global.collectScopeItems = collectScopeItems;
  global.collectToolMeasRows = collectToolMeasRows;
  global.hasAnyCalcAnnexureData = hasAnyCalcAnnexureData;
  global.buildActiveCalcAnnexuresForDoq = buildActiveCalcAnnexuresForDoq;
  global.buildUnifiedAnnexuresHubHtml = buildUnifiedAnnexuresHubHtml;
  global.setActiveAnnexureFilter = setActiveAnnexureFilter;
  global.toggleAnnexurePkgCheck = toggleAnnexurePkgCheck;
  global.printSingleAnnexure = printSingleAnnexure;
  global.printAnnexuresPackage = printAnnexuresPackage;
})(typeof window !== 'undefined' ? window : globalThis);
