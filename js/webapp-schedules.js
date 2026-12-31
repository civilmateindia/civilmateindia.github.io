/* CivilMate — Building Schedules Workbook (Room Finishes Matrix + D/W/V Opening Schedule) */
(function (global) {
  'use strict';

  const FT = 0.3048;
  const _$ = id => global.document ? global.document.getElementById(id) : null;
  const _esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const _escJs = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\r|\n/g, ' ');
  const _f3 = n => (Number(n) || 0).toFixed(3);
  const _r3 = n => Math.round((Number(n) || 0) * 1000) / 1000;

  let activeBsScopeKey = 'estimate';
  let activeBsTab = 'finishes';

  function _resolveScopeObj(p, scopeKey) {
    const key = String(scopeKey || 'estimate');
    if (typeof global.getReportScopes === 'function') {
      const hit = global.getReportScopes(p).find(s => s.key === key);
      if (hit) return hit;
    }
    if (key === 'dnit') return { key: 'dnit', label: 'DNIT Abstract', kind: 'dnit' };
    if (key.startsWith('var_')) {
      const vid = key.slice(4);
      const vars = Array.isArray(p?.variations) ? p.variations : [];
      const vi = vars.findIndex(v => v && String(v.id || '') === vid);
      const idx = vi >= 0 ? vi : Math.max(0, (parseInt(vid, 10) || 1) - 1);
      if (vars[idx]) return { key, label: vars[idx].title || `Variation ${idx + 1}`, kind: 'variation', varIdx: idx, varObj: vars[idx] };
    }
    if (key.startsWith('bill_')) {
      const bid = key.slice(5);
      const bills = Array.isArray(p?.bills) && p.bills.length ? p.bills : (p?.bill ? [p.bill] : []);
      const bi = bills.findIndex(b => b && String(b.id || '') === bid);
      const idx = bi >= 0 ? bi : Math.max(0, (parseInt(bid, 10) || 1) - 1);
      if (bills[idx]) return { key, label: bills[idx].title || `R.A. Bill ${idx + 1}`, kind: 'bill', billIdx: idx, billObj: bills[idx] };
    }
    return { key: 'estimate', label: 'Detailed Estimate', kind: 'estimate' };
  }

  function _defaultStore() {
    return {
      unitSys: 'metric',
      rooms: [],
      openings: [],
      targets: { floor: '', ceiling: '', wall: '', skirt: '', frame: '', shutter: '', wallDed: '' }
    };
  }

  function getBldgSchedStore(p, scopeKey) {
    if (!p) return _defaultStore();
    const sc = _resolveScopeObj(p, scopeKey || activeBsScopeKey);
    let holder = p.estimate;
    if (sc.kind === 'dnit') holder = p.dnit;
    else if (sc.kind === 'variation' && sc.varObj) holder = sc.varObj;
    else if (sc.kind === 'bill' && sc.billObj) holder = sc.billObj;
    if (!holder) return _defaultStore();
    if (!holder.bldgSchedules || typeof holder.bldgSchedules !== 'object') {
      holder.bldgSchedules = _defaultStore();
    }
    const st = holder.bldgSchedules;
    if (!Array.isArray(st.rooms)) st.rooms = [];
    if (!Array.isArray(st.openings)) st.openings = [];
    if (!st.targets || typeof st.targets !== 'object') st.targets = _defaultStore().targets;
    if (st.unitSys !== 'imperial') st.unitSys = 'metric';
    return st;
  }

  // Pure calculation helpers (also directly unit-tested in Node vm)
  function computeRoomFinishesTotals(store) {
    const isImp = store?.unitSys === 'imperial';
    const toM = v => (Number(v) || 0) * (isImp ? FT : 1);
    const toArea = v => (Number(v) || 0) * (isImp ? (FT * FT) : 1);
    let floorTot = 0, ceilingTot = 0, grossWallTot = 0, openDedTot = 0, netWallTot = 0, dadoTot = 0, skirtRmtTot = 0;
    const rows = (store?.rooms || []).map(r => {
      const nos = Math.max(0, Number(r.nos) || 0);
      const L = toM(r.l), W = toM(r.w), H = toM(r.h), dadoH = toM(r.dadoH);
      const openDed = Math.max(0, toArea(r.openDed));
      const perim = 2 * (L + W);
      const floorArea = nos * L * W;
      const ceilingArea = floorArea;
      const grossWall = nos * perim * H;
      const netWall = Math.max(0, grossWall - openDed);
      const dadoArea = nos * perim * dadoH;
      const skirtRmt = nos * perim;
      floorTot += floorArea;
      ceilingTot += ceilingArea;
      grossWallTot += grossWall;
      openDedTot += openDed;
      netWallTot += netWall;
      dadoTot += dadoArea;
      skirtRmtTot += skirtRmt;
      return {
        raw: r,
        nos,
        L: _r3(L),
        W: _r3(W),
        H: _r3(H),
        dadoH: _r3(dadoH),
        openDed: _r3(openDed),
        perim: _r3(perim),
        floorArea: _r3(floorArea),
        ceilingArea: _r3(ceilingArea),
        grossWall: _r3(grossWall),
        netWall: _r3(netWall),
        dadoArea: _r3(dadoArea),
        skirtRmt: _r3(skirtRmt)
      };
    });
    return {
      rows,
      totals: {
        floorArea: _r3(floorTot),
        ceilingArea: _r3(ceilingTot),
        grossWall: _r3(grossWallTot),
        openDed: _r3(openDedTot),
        netWall: _r3(netWallTot),
        dadoArea: _r3(dadoTot),
        skirtRmt: _r3(skirtRmtTot)
      }
    };
  }

  function computeDwvTotals(store) {
    const isImp = store?.unitSys === 'imperial';
    const toM = v => (Number(v) || 0) * (isImp ? FT : 1);
    let frameLenTot = 0, frameVolTot = 0, shutterTot = 0, wallDedTot = 0;
    const rows = (store?.openings || []).map(o => {
      const type = String(o.type || 'Door');
      const isDoor = /door/i.test(type);
      const nos = Math.max(0, Number(o.nos) || 0);
      const W = toM(o.w), H = toM(o.h);
      const secW = Number(o.secW) || 100;
      const secT = Number(o.secT) || 65;
      const deductWall = o.deductWall !== false;
      const frameLen = nos * (isDoor ? (W + 2 * H) : (2 * (W + H)));
      const frameVol = frameLen * (secW / 1000) * (secT / 1000);
      const shutterArea = nos * W * H;
      const wallDedArea = deductWall ? shutterArea : 0;
      frameLenTot += frameLen;
      frameVolTot += frameVol;
      shutterTot += shutterArea;
      wallDedTot += wallDedArea;
      return {
        raw: o,
        type,
        nos,
        W: _r3(W),
        H: _r3(H),
        secW,
        secT,
        deductWall,
        frameLen: _r3(frameLen),
        frameVol: _r3(frameVol),
        shutterArea: _r3(shutterArea),
        wallDedArea: _r3(wallDedArea)
      };
    });
    return {
      rows,
      totals: {
        frameLen: _r3(frameLenTot),
        frameVol: _r3(frameVolTot),
        shutterArea: _r3(shutterTot),
        wallDedArea: _r3(wallDedTot)
      }
    };
  }

  function _collectItemsForScope(p, scopeKey) {
    if (typeof global.collectScopeItems === 'function') return global.collectScopeItems(p, scopeKey);
    const out = [];
    let sr = 1;
    (p?.estimate?.components || []).forEach(mc => (mc.subs || []).forEach(sc => (sc.items || []).forEach(it => {
      out.push({ id: it.id, sr: sr++, code: it.isNs ? 'NS' : (it.code || ''), desc: it.desc || '', unit: it.unit || '', ref: it });
    })));
    return out;
  }

  function _pickOpt(items, regex) {
    const hit = items.find(x => regex.test((x.code || '') + ' ' + (x.desc || '')));
    return hit ? hit.id : '';
  }

  function _populateTargetDropdowns(p, store) {
    const items = _collectItemsForScope(p, activeBsScopeKey);
    const baseOpts = ['<option value="">-- Skip / Unlinked --</option>'].concat(
      items.map(it => `<option value="${_esc(it.id)}">${_esc(`#${it.sr} | ${it.code} — ${it.desc.slice(0, 40)} (${it.unit || ''})`)}</option>`)
    ).join('');
    const t = store.targets || {};
    const specs = [
      ['bsTgtFloor', 'floor', /floor|tile|vitrif|marble|granite|mosaic|kota/i],
      ['bsTgtCeiling', 'ceiling', /ceiling|distemp|obd|putty|emulsion.*ceil|plaster.*ceil/i],
      ['bsTgtWall', 'wall', /plaster|paint|putty|distemp|emulsion|white\s*wash/i],
      ['bsTgtSkirt', 'skirt', /skirt|dado|glazed\s*tile|wall\s*tile/i],
      ['bsTgtFrame', 'frame', /chaukhat|frame|chowkhat|timber|hollow\s*metal|angle\s*iron/i],
      ['bsTgtShutter', 'shutter', /shutter|flush\s*door|panel|glazed|wire\s*gauze|upvc\s*window|alumin/i],
      ['bsTgtWallDed', 'wallDed', /brick\s*work|masonry|block\s*work|aac/i]
    ];
    specs.forEach(([elId, key, rx]) => {
      const sel = _$(elId);
      if (!sel) return;
      sel.innerHTML = baseOpts;
      const cur = t[key] && items.some(x => x.id === t[key]) ? t[key] : _pickOpt(items, rx);
      if (t[key] === undefined || (t[key] && !items.some(x => x.id === t[key]))) t[key] = cur;
      sel.value = t[key] || '';
      sel.onchange = () => {
        store.targets[key] = sel.value || '';
        if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
      };
    });
  }

  function _renderRoomsPane(store) {
    const isImp = store.unitSys === 'imperial';
    const u = isImp ? 'ft' : 'm';
    const ua = isImp ? 'sqft' : 'sqm';
    const calc = computeRoomFinishesTotals(store);
    const dwv = computeDwvTotals(store);
    const hint = _$('bsDwvHintBar');
    if (hint) {
      hint.innerHTML = dwv.rows.length
        ? `<span><span class="material-icons" style="font-size:15px;vertical-align:-3px;color:var(--primary);">door_front</span> D/W/V Opening Schedule has <b>${_f3(dwv.totals.wallDedArea)} sqm</b> total wall opening area (${dwv.rows.length} type${dwv.rows.length === 1 ? '' : 's'}).</span><button type="button" class="btn btn-soft btn-sm" onclick="window.applyDwvOpeningDeductionToRooms()">Apply 2× Deduction Split</button>`
        : `<span class="mu"><span class="material-icons" style="font-size:14px;vertical-align:-3px;">info</span> Add openings in the <b>D/W/V Opening Schedule</b> tab to auto-calculate plaster/paint opening deductions.</span>`;
    }
    const wrap = _$('bsRoomsWrap');
    if (!wrap) return;
    const rowsHtml = calc.rows.map((cr, idx) => {
      const r = cr.raw;
      return `<tr>
        <td><input value="${_esc(r.floor || '')}" data-bsrf="${idx},floor" placeholder="GF"></td>
        <td><input value="${_esc(r.name || '')}" data-bsrf="${idx},name" placeholder="Room / Hall"></td>
        <td><input type="number" min="0" step="1" class="mono" style="text-align:right;" value="${_esc(r.nos ?? 1)}" data-bsrf="${idx},nos"></td>
        <td><input type="number" step="any" class="mono" style="text-align:right;" value="${_esc(r.l ?? '')}" data-bsrf="${idx},l"></td>
        <td><input type="number" step="any" class="mono" style="text-align:right;" value="${_esc(r.w ?? '')}" data-bsrf="${idx},w"></td>
        <td><input type="number" step="any" class="mono" style="text-align:right;" value="${_esc(r.h ?? '')}" data-bsrf="${idx},h"></td>
        <td><input type="number" step="any" class="mono" style="text-align:right;" value="${_esc(r.dadoH ?? '')}" data-bsrf="${idx},dadoH"></td>
        <td><input type="number" step="any" class="mono" style="text-align:right;" value="${_esc(r.openDed ?? '')}" data-bsrf="${idx},openDed"></td>
        <td class="r mono"><b>${_f3(cr.floorArea)}</b></td>
        <td class="r mono"><b>${_f3(cr.netWall)}</b></td>
        <td class="r mono">${_f3(cr.dadoArea)}<div class="mu" style="font-size:9.5px;">${_f3(cr.skirtRmt)} rmt</div></td>
        <td class="c"><button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="window.delBsRoom(${idx})">×</button></td>
      </tr>`;
    }).join('') || `<tr><td colspan="12" class="c mu" style="padding:16px;">No rooms yet. Click <b>+ Add Room</b> or load the <b>Haryana Building Preset</b>.</td></tr>`;

    wrap.innerHTML = `<table class="std est-tbl">
      <thead><tr>
        <th style="width:70px;">Floor</th>
        <th style="min-width:130px;">Room Name</th>
        <th class="r" style="width:52px;">Nos</th>
        <th class="r" style="width:66px;">L (${u})</th>
        <th class="r" style="width:66px;">W (${u})</th>
        <th class="r" style="width:66px;">H (${u})</th>
        <th class="r" style="width:74px;">Dado (${u})</th>
        <th class="r" style="width:82px;">Ded. (${ua})</th>
        <th class="r" style="width:80px;">Floor (sqm)</th>
        <th class="r" style="width:86px;">Wall Net (sqm)</th>
        <th class="r" style="width:84px;">Dado / Skirt</th>
        <th style="width:36px;"></th>
      </tr></thead>
      <tbody>${rowsHtml}</tbody>
      ${calc.rows.length ? `<tfoot><tr class="tot"><td colspan="8">TOTAL ROOM FINISHES (${calc.rows.length} row${calc.rows.length === 1 ? '' : 's'})</td><td class="r mono">${_f3(calc.totals.floorArea)}</td><td class="r mono">${_f3(calc.totals.netWall)}</td><td class="r mono">${_f3(calc.totals.dadoArea)} / ${_f3(calc.totals.skirtRmt)}m</td><td></td></tr></tfoot>` : ''}
    </table>`;
  }

  function _renderDwvPane(store) {
    const isImp = store.unitSys === 'imperial';
    const u = isImp ? 'ft' : 'm';
    const calc = computeDwvTotals(store);
    const wrap = _$('bsOpeningsWrap');
    if (!wrap) return;
    const rowsHtml = calc.rows.map((cr, idx) => {
      const o = cr.raw;
      return `<tr>
        <td><input value="${_esc(o.mark || '')}" data-bsof="${idx},mark" placeholder="D1"></td>
        <td><select data-native="1" data-bsof="${idx},type">
          <option value="Door" ${cr.type === 'Door' ? 'selected' : ''}>Door</option>
          <option value="Window" ${cr.type === 'Window' ? 'selected' : ''}>Window</option>
          <option value="Ventilator" ${cr.type === 'Ventilator' ? 'selected' : ''}>Ventilator</option>
        </select></td>
        <td><input value="${_esc(o.desc || '')}" data-bsof="${idx},desc" placeholder="Flush Door / UPVC Window"></td>
        <td><input type="number" step="any" class="mono" style="text-align:right;" value="${_esc(o.w ?? '')}" data-bsof="${idx},w"></td>
        <td><input type="number" step="any" class="mono" style="text-align:right;" value="${_esc(o.h ?? '')}" data-bsof="${idx},h"></td>
        <td><input type="number" min="0" step="1" class="mono" style="text-align:right;" value="${_esc(o.nos ?? 1)}" data-bsof="${idx},nos"></td>
        <td><div style="display:flex;gap:3px;align-items:center;"><input type="number" step="1" class="mono" style="width:46px;text-align:right;padding:3px;" value="${_esc(o.secW ?? 100)}" data-bsof="${idx},secW" title="Frame Width (mm)"><span>×</span><input type="number" step="1" class="mono" style="width:46px;text-align:right;padding:3px;" value="${_esc(o.secT ?? 65)}" data-bsof="${idx},secT" title="Frame Depth (mm)"></div></td>
        <td class="r mono"><b>${_f3(cr.frameLen)}</b><div class="mu" style="font-size:9.5px;">${_f3(cr.frameVol)} cum</div></td>
        <td class="r mono"><b>${_f3(cr.shutterArea)}</b></td>
        <td class="c"><input type="checkbox" ${cr.deductWall ? 'checked' : ''} data-bsof="${idx},deductWall" title="Deduct from Masonry Wall"></td>
        <td class="c"><button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="window.delBsOpening(${idx})">×</button></td>
      </tr>`;
    }).join('') || `<tr><td colspan="11" class="c mu" style="padding:16px;">No openings yet. Click <b>+ Add Opening</b> or load the <b>Haryana Building Preset</b>.</td></tr>`;

    wrap.innerHTML = `<table class="std est-tbl">
      <thead><tr>
        <th style="width:62px;">Mark</th>
        <th style="width:104px;">Type</th>
        <th style="min-width:150px;">Description</th>
        <th class="r" style="width:66px;">W (${u})</th>
        <th class="r" style="width:66px;">H (${u})</th>
        <th class="r" style="width:52px;">Nos</th>
        <th class="c" style="width:112px;">Frame Sec (mm)</th>
        <th class="r" style="width:82px;">Frame (m)</th>
        <th class="r" style="width:82px;">Shutter (sqm)</th>
        <th class="c" style="width:62px;">Deduct?</th>
        <th style="width:36px;"></th>
      </tr></thead>
      <tbody>${rowsHtml}</tbody>
      ${calc.rows.length ? `<tfoot><tr class="tot"><td colspan="7">TOTAL OPENINGS (${calc.rows.length} type${calc.rows.length === 1 ? '' : 's'})</td><td class="r mono">${_f3(calc.totals.frameLen)} m</td><td class="r mono">${_f3(calc.totals.shutterArea)} sqm</td><td class="r mono" colspan="2">${_f3(calc.totals.wallDedArea)} sqm ded.</td></tr></tfoot>` : ''}
    </table>`;
  }

  function renderBldgSchedulesModal() {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    if (!p) return;
    const sc = _resolveScopeObj(p, activeBsScopeKey);
    const store = getBldgSchedStore(p, sc.key);
    if (_$('bsScopeBadge')) _$('bsScopeBadge').textContent = sc.label;
    _$('bsUnitToggle')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.bsunit === store.unitSys));
    _$('bsModeTabs')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.bstab === activeBsTab));
    if (_$('bs-pane-finishes')) _$('bs-pane-finishes').style.display = activeBsTab === 'finishes' ? 'block' : 'none';
    if (_$('bs-pane-dwv')) _$('bs-pane-dwv').style.display = activeBsTab === 'dwv' ? 'block' : 'none';
    _populateTargetDropdowns(p, store);
    _renderRoomsPane(store);
    _renderDwvPane(store);
  }

  function openBldgSchedulesModal(scopeKey, initialTab) {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    if (!p) { if (typeof global.toast === 'function') global.toast('Open a project first'); return; }
    activeBsScopeKey = scopeKey || 'estimate';
    if (initialTab === 'finishes' || initialTab === 'dwv') activeBsTab = initialTab;
    renderBldgSchedulesModal();
    _$('bldgSchedModal')?.classList.add('open');
  }

  function _clearSchedRowsInScope(items) {
    items.forEach(entry => {
      const it = entry.ref;
      if (!it || !Array.isArray(it.meas)) return;
      it.meas = it.meas.filter(m => !(m && (m.bldgSched || m.toolLink?.tool === 'finishes' || m.toolLink?.tool === 'dwv')));
    });
  }

  function _mkSchedLink(p, scopeKey, toolId, slot, label) {
    const hash = typeof global.computeLiveToolHash === 'function'
      ? global.computeLiveToolHash(p, scopeKey, toolId, slot)
      : '';
    return typeof global.buildToolLink === 'function'
      ? global.buildToolLink({ tool: toolId, scopeKey, sourceId: slot, sourceLabel: label, sourceHash: hash || '' })
      : null;
  }

  function syncBldgSchedulesToScope() {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    if (!p) return;
    const sc = _resolveScopeObj(p, activeBsScopeKey);
    const store = getBldgSchedStore(p, sc.key);
    const items = _collectItemsForScope(p, sc.key);
    const byId = new Map(items.map(x => [x.id, x]));
    const t = store.targets || {};

    _clearSchedRowsInScope(items);
    const fCalc = computeRoomFinishesTotals(store);
    const dCalc = computeDwvTotals(store);
    let syncedRows = 0;

    const pushRow = (itemId, rowObj) => {
      const entry = itemId ? byId.get(itemId) : null;
      if (!entry || !entry.ref) return;
      entry.ref.meas = (entry.ref.meas || []).concat([rowObj]);
      syncedRows++;
    };

    // Room Finishes
    fCalc.rows.forEach(cr => {
      const lbl = `${cr.raw.floor ? cr.raw.floor + ' — ' : ''}${cr.raw.name || 'Room'}`;
      if (t.floor && cr.floorArea > 0) {
        const tl = _mkSchedLink(p, sc.key, 'finishes', 'floor', 'Floor Finish');
        pushRow(t.floor, { desc: `[Finishes] ${lbl} — Flooring`, no: cr.nos || 1, l: _r3(cr.L), b: _r3(cr.W), h: '', direct: '', bldgSched: 'finishes', ...(tl ? { toolLink: tl } : {}) });
      }
      if (t.ceiling && cr.ceilingArea > 0) {
        const tl = _mkSchedLink(p, sc.key, 'finishes', 'ceiling', 'Ceiling Finish');
        pushRow(t.ceiling, { desc: `[Finishes] ${lbl} — Ceiling`, no: cr.nos || 1, l: _r3(cr.L), b: _r3(cr.W), h: '', direct: '', bldgSched: 'finishes', ...(tl ? { toolLink: tl } : {}) });
      }
      if (t.wall && cr.netWall > 0) {
        const tl = _mkSchedLink(p, sc.key, 'finishes', 'wall', 'Wall Finish');
        pushRow(t.wall, { desc: `[Finishes] ${lbl} — Wall Net (ded. ${_f3(cr.openDed)} sqm)`, no: 1, l: '', b: '', h: '', direct: _r3(cr.netWall), bldgSched: 'finishes', ...(tl ? { toolLink: tl } : {}) });
      }
      if (t.skirt && (cr.dadoArea > 0 || cr.skirtRmt > 0)) {
        const skItem = byId.get(t.skirt);
        const isRmt = /\b(rmt|r\.m\.?|m|metre|meter|rft|ft)\b/i.test(String(skItem?.unit || ''));
        const tl = _mkSchedLink(p, sc.key, 'finishes', 'skirt', isRmt ? 'Skirting' : 'Dado');
        if (isRmt) {
          pushRow(t.skirt, { desc: `[Finishes] ${lbl} — Skirting (${_f3(cr.perim)} rmt)`, no: cr.nos || 1, l: _r3(cr.perim), b: '', h: '', direct: '', bldgSched: 'finishes', ...(tl ? { toolLink: tl } : {}) });
        } else if (cr.dadoArea > 0) {
          pushRow(t.skirt, { desc: `[Finishes] ${lbl} — Dado (${_f3(cr.perim)}m × ${_f3(cr.dadoH)}m)`, no: cr.nos || 1, l: _r3(cr.perim), b: _r3(cr.dadoH), h: '', direct: '', bldgSched: 'finishes', ...(tl ? { toolLink: tl } : {}) });
        }
      }
    });

    // D/W/V Openings
    dCalc.rows.forEach(cr => {
      const lbl = `${cr.raw.mark || cr.type}${cr.raw.desc ? ' — ' + cr.raw.desc : ''}`;
      if (t.frame && cr.frameLen > 0) {
        const frItem = byId.get(t.frame);
        const isCum = /cum|m3|m³/i.test(String(frItem?.unit || ''));
        const tl = _mkSchedLink(p, sc.key, 'dwv', 'frame', isCum ? 'Frame Vol' : 'Frame Len');
        if (isCum) {
          pushRow(t.frame, { desc: `[D/W/V] ${lbl} — Frame (${cr.secW}×${cr.secT}mm)`, no: 1, l: '', b: '', h: '', direct: _r3(cr.frameVol), bldgSched: 'dwv', ...(tl ? { toolLink: tl } : {}) });
        } else {
          pushRow(t.frame, { desc: `[D/W/V] ${lbl} — Frame`, no: 1, l: '', b: '', h: '', direct: _r3(cr.frameLen), bldgSched: 'dwv', ...(tl ? { toolLink: tl } : {}) });
        }
      }
      if (t.shutter && cr.shutterArea > 0) {
        const tl = _mkSchedLink(p, sc.key, 'dwv', 'shutter', 'Shutter');
        pushRow(t.shutter, { desc: `[D/W/V] ${lbl} — Shutter`, no: cr.nos || 1, l: _r3(cr.W), b: _r3(cr.H), h: '', direct: '', bldgSched: 'dwv', ...(tl ? { toolLink: tl } : {}) });
      }
      if (t.wallDed && cr.deductWall && cr.wallDedArea > 0) {
        const tl = _mkSchedLink(p, sc.key, 'dwv', 'wallDed', 'Opening Deduction');
        pushRow(t.wallDed, { desc: `DEDUCT [D/W/V] ${lbl} Opening`, no: -Math.abs(cr.nos || 1), l: _r3(cr.W), b: _r3(cr.H), h: '', direct: '', deduct: true, bldgSched: 'dwv', ...(tl ? { toolLink: tl } : {}) });
      }
    });

    // Downstream bill scope sync
    if (sc.kind === 'dnit') {
      items.forEach(x => { if (x.ref.meas?.length && typeof global.itemQty === 'function') x.ref.dnitQty = global.itemQty(x.ref, null); });
    } else if (sc.kind === 'variation') {
      items.forEach(x => { if (x.ref.meas?.length && typeof global.itemQty === 'function') x.ref.propQty = global.itemQty(x.ref, null); });
    } else if (sc.kind === 'bill' && typeof global.maybeAutoSyncDraftVariation === 'function') {
      global.maybeAutoSyncDraftVariation(p, sc.billObj);
    }

    if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
    if (typeof global.renderAll === 'function') global.renderAll();
    _$('bldgSchedModal')?.classList.remove('open');
    if (typeof global.toast === 'function') {
      global.toast(syncedRows ? `Synced ${syncedRows} Building Schedule row(s) to ${sc.label}!` : 'Cleared prior schedule rows — assign BOQ target items to sync.');
    }
  }

  function loadHaryanaBuildingPreset() {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    if (!p) return;
    const store = getBldgSchedStore(p, activeBsScopeKey);
    store.unitSys = 'metric';
    store.rooms = [
      { floor: 'GF', name: 'Main Hall', nos: 1, l: 8.0, w: 6.0, h: 3.6, dadoH: 0.15, openDed: 9.0 },
      { floor: 'GF', name: 'Office Room', nos: 2, l: 4.0, w: 3.6, h: 3.6, dadoH: 0.15, openDed: 5.5 },
      { floor: 'GF', name: 'Toilet', nos: 2, l: 2.1, w: 1.5, h: 3.0, dadoH: 2.1, openDed: 2.2 }
    ];
    store.openings = [
      { mark: 'D1', type: 'Door', desc: 'Flush Door (Main Entry)', w: 1.2, h: 2.1, nos: 1, secW: 120, secT: 70, deductWall: true },
      { mark: 'D2', type: 'Door', desc: 'Internal Flush Door', w: 1.0, h: 2.1, nos: 2, secW: 100, secT: 65, deductWall: true },
      { mark: 'D3', type: 'Door', desc: 'Toilet PVC / FRP Door', w: 0.75, h: 2.1, nos: 2, secW: 75, secT: 60, deductWall: true },
      { mark: 'W1', type: 'Window', desc: 'Aluminium / UPVC Sliding Window', w: 1.5, h: 1.5, nos: 4, secW: 80, secT: 60, deductWall: true },
      { mark: 'V1', type: 'Ventilator', desc: 'Exhaust / Louvered Ventilator', w: 0.6, h: 0.45, nos: 2, secW: 65, secT: 50, deductWall: true }
    ];
    if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
    renderBldgSchedulesModal();
    if (typeof global.toast === 'function') global.toast('Loaded sample Haryana Building Rooms & D/W/V preset');
  }

  function applyDwvOpeningDeductionToRooms() {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    if (!p) return;
    const store = getBldgSchedStore(p, activeBsScopeKey);
    if (!store.rooms.length) return;
    const dCalc = computeDwvTotals(store);
    const totalDed = dCalc.totals.wallDedArea * 2;
    const isImp = store.unitSys === 'imperial';
    const perRoom = totalDed / store.rooms.length;
    const val = isImp ? perRoom / (FT * FT) : perRoom;
    store.rooms.forEach(r => { r.openDed = _r3(val); });
    if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
    renderBldgSchedulesModal();
    if (typeof global.toast === 'function') global.toast(`Applied ${_f3(totalDed)} sqm (both faces) across ${store.rooms.length} room(s)`);
  }

  function bindUiEvents() {
    _$('bsModeTabs')?.addEventListener('click', e => {
      const b = e.target.closest('[data-bstab]');
      if (!b) return;
      activeBsTab = b.dataset.bstab;
      renderBldgSchedulesModal();
    });
    _$('bsUnitToggle')?.addEventListener('click', e => {
      const b = e.target.closest('[data-bsunit]');
      if (!b) return;
      const p = typeof global.curProj === 'function' ? global.curProj() : null;
      if (!p) return;
      const store = getBldgSchedStore(p, activeBsScopeKey);
      store.unitSys = b.dataset.bsunit === 'imperial' ? 'imperial' : 'metric';
      if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
      renderBldgSchedulesModal();
    });
    _$('btnBsAddRoom')?.addEventListener('click', () => {
      const p = typeof global.curProj === 'function' ? global.curProj() : null;
      if (!p) return;
      const store = getBldgSchedStore(p, activeBsScopeKey);
      store.rooms.push({ floor: 'GF', name: `Room ${store.rooms.length + 1}`, nos: 1, l: 4.0, w: 3.5, h: 3.6, dadoH: 0.15, openDed: 0 });
      if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
      renderBldgSchedulesModal();
    });
    _$('btnBsAddOpening')?.addEventListener('click', () => {
      const p = typeof global.curProj === 'function' ? global.curProj() : null;
      if (!p) return;
      const store = getBldgSchedStore(p, activeBsScopeKey);
      store.openings.push({ mark: `D${store.openings.length + 1}`, type: 'Door', desc: '', w: 1.0, h: 2.1, nos: 1, secW: 100, secT: 65, deductWall: true });
      if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
      renderBldgSchedulesModal();
    });
    _$('btnBsPreset')?.addEventListener('click', loadHaryanaBuildingPreset);
    _$('btnBsSync')?.addEventListener('click', syncBldgSchedulesToScope);
    _$('bsRoomsWrap')?.addEventListener('change', e => {
      const k = e.target?.dataset?.bsrf;
      if (!k) return;
      const [idx, field] = k.split(',');
      const p = typeof global.curProj === 'function' ? global.curProj() : null;
      if (!p) return;
      const r = getBldgSchedStore(p, activeBsScopeKey).rooms[+idx];
      if (!r) return;
      r[field] = (field === 'floor' || field === 'name') ? e.target.value : (Number(e.target.value) || 0);
      if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
      renderBldgSchedulesModal();
    });
    _$('bsOpeningsWrap')?.addEventListener('change', e => {
      const k = e.target?.dataset?.bsof;
      if (!k) return;
      const [idx, field] = k.split(',');
      const p = typeof global.curProj === 'function' ? global.curProj() : null;
      if (!p) return;
      const o = getBldgSchedStore(p, activeBsScopeKey).openings[+idx];
      if (!o) return;
      if (field === 'deductWall') o.deductWall = !!e.target.checked;
      else if (field === 'mark' || field === 'type' || field === 'desc') o[field] = e.target.value;
      else o[field] = Number(e.target.value) || 0;
      if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
      renderBldgSchedulesModal();
    });
  }

  global.delBsRoom = idx => {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    if (!p) return;
    getBldgSchedStore(p, activeBsScopeKey).rooms.splice(idx, 1);
    if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
    renderBldgSchedulesModal();
  };
  global.delBsOpening = idx => {
    const p = typeof global.curProj === 'function' ? global.curProj() : null;
    if (!p) return;
    getBldgSchedStore(p, activeBsScopeKey).openings.splice(idx, 1);
    if (typeof global.saveProjectsLocal === 'function') global.saveProjectsLocal();
    renderBldgSchedulesModal();
  };
  global.getBldgSchedStore = getBldgSchedStore;
  global.computeRoomFinishesTotals = computeRoomFinishesTotals;
  global.computeDwvTotals = computeDwvTotals;
  global.openBldgSchedulesModal = openBldgSchedulesModal;
  global.syncBldgSchedulesToScope = syncBldgSchedulesToScope;
  global.applyDwvOpeningDeductionToRooms = applyDwvOpeningDeductionToRooms;

  if (global.document && typeof global.document.addEventListener === 'function') {
    if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', bindUiEvents);
    else bindUiEvents();
  }
})(typeof window !== 'undefined' ? window : globalThis);
