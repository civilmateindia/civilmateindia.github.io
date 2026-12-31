// ============================================================================
// CIVILMATE SCALABLE ENGINEERING STUDIOS REGISTRY & FULL-CANVAS HOST
// Allows any current or future discipline studio (Steel BBS, Electrical & ELV,
// PHE/Plumbing, Roads, HVAC, Solar PV, etc.) to register cleanly without
// cluttering toolbars or duplicating iframe/sync/storage plumbing.
// ============================================================================
(function () {
  let ACTIVE_STUDIO_ID = 'electrical';
  let ACTIVE_STUDIO_SCOPE = 'estimate';
  let STUDIO_ACTIVE_PAGE = 'boq';
  let STUDIO_FRAME_READY = false;
  let STUDIO_LOADED_SRC = '';

  function resolveStudioScopes(p) {
    if (!p) return [{ key: 'estimate', label: 'Detailed Estimate', kind: 'estimate', billIdx: -1 }];
    if (typeof getBbsScopes === 'function') return getBbsScopes(p);
    const out = [{ key: 'estimate', label: 'Detailed Estimate', kind: 'estimate', billIdx: -1 }];
    const bills = typeof ensureBills === 'function' ? (ensureBills(p), p.bills) : (Array.isArray(p.bills) ? p.bills : (p.bill ? [p.bill] : []));
    bills.forEach((bl, bi) => {
      if (!bl) return;
      if (!bl.id) bl.id = 'b_' + (bi + 1);
      const lbl = bl.title || (bl.billType === 'final' ? 'Final Bill' : `R.A. Bill ${bi + 1}`);
      out.push({ key: 'bill_' + bl.id, label: lbl, kind: 'bill', billIdx: bi, billObj: bl });
    });
    return out;
  }

  function getStudioContainer(p, scopeKey, studioId, create = false) {
    const scopes = resolveStudioScopes(p);
    const sc = scopes.find(s => s.key === scopeKey) || scopes[0];
    if (!sc) return null;
    if (sc.kind === 'bill' && sc.billObj) {
      if (create && !sc.billObj.studios) sc.billObj.studios = {};
      return studioId ? (sc.billObj.studios?.[studioId] || null) : (sc.billObj.studios || null);
    }
    if (create && !p.estimate.studios) p.estimate.studios = {};
    return studioId ? (p.estimate.studios?.[studioId] || null) : (p.estimate.studios || null);
  }

  function setStudioContainer(p, scopeKey, studioId, data) {
    const scopes = resolveStudioScopes(p);
    const sc = scopes.find(s => s.key === scopeKey) || scopes[0];
    if (!sc) return;
    if (sc.kind === 'bill' && sc.billObj) {
      if (!sc.billObj.studios) sc.billObj.studios = {};
      sc.billObj.studios[studioId] = data;
    } else if (p?.estimate) {
      if (!p.estimate.studios) p.estimate.studios = {};
      p.estimate.studios[studioId] = data;
    }
  }

  function getElcItemCount(p, scopeKey) {
    const saved = getStudioContainer(p, scopeKey, 'electrical', false);
    const rows = saved?.rawState?.rows || saved?.rows || [];
    return Array.isArray(rows) ? rows.length : 0;
  }

  function getBbsEntryCount(p, scopeKey) {
    const scopes = resolveStudioScopes(p);
    const sc = scopes.find(s => s.key === scopeKey) || scopes[0];
    const store = (sc?.kind === 'bill' && sc.billObj) ? sc.billObj.bbs : p?.estimate;
    if (!store) return 0;
    const n1 = (store.steelLumpsum || []).length;
    const n2 = (store.steelBasic || []).length;
    const n3 = (store.bbsStudio?.rows || []).length;
    return n1 + n2 + n3;
  }

  function buildElectricalAnnexureHtml(p, sc) {
    const saved = getStudioContainer(p, sc.key, 'electrical', false);
    const rows = saved?.rawState?.rows || saved?.rows || [];
    if (!Array.isArray(rows) || !rows.length) return '';
    const sum = saved.summary || {};
    const mto = Array.isArray(saved.mto) ? saved.mto : [];
    const zones = Array.isArray(saved.zones) ? saved.zones : [];
    const netCost = Number(sum.netCost) || 0;
    const grossCost = Number(sum.grossCost) || netCost;
    const connKw = Number(sum.connectedKw) || 0;
    const demKva = Number(sum.demandKva) || 0;

    return `
      <div style="margin-top:18px;border:1px solid var(--border);border-radius:10px;padding:14px;background:var(--surface);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <div>
            <h3 style="margin:0;color:var(--primary);font-size:14px;display:inline-flex;align-items:center;gap:6px;"><span class="material-icons" style="font-size:17px;">bolt</span> Electrical &amp; ELV Schedule, Load &amp; Material Take-Off — ${esc(sc.label)}</h3>
            <div class="mu" style="font-size:11.5px;margin-top:2px;">Connected Load: <b>${connKw.toFixed(2)} kW</b> • Demand: <b>${demKva.toFixed(2)} kVA</b> • Net BOQ: <b>₹ ${f2(netCost)}</b> • Gross (incl. GST): <b>₹ ${f2(grossCost)}</b></div>
          </div>
          <button type="button" class="btn btn-soft btn-sm" onclick="openStudio('electrical','${escJsAttr(sc.key)}')"><span class="material-icons" style="font-size:14px;">bolt</span> Open Electrical Studio</button>
        </div>
        ${zones.length ? `
          <h4 style="margin:10px 0 6px;font-size:12px;color:var(--text);text-transform:uppercase;letter-spacing:0.4px;">Zone / DB-Wise Load &amp; Cost Matrix</h4>
          <table class="std" style="margin-bottom:12px;">
            <thead><tr><th>Zone / DB Panel</th><th class="r">Items</th><th class="r">Load (kW)</th><th class="r">Conduit/Cable (m)</th><th class="r">Net Cost (₹)</th></tr></thead>
            <tbody>${zones.map(z => `<tr><td><b>${esc(z.zone)}</b></td><td class="r mono">${z.count || 0}</td><td class="r mono">${((Number(z.loadW) || 0) / 1000).toFixed(2)}</td><td class="r mono">${f2(z.runM || 0)}</td><td class="r mono">₹ ${f2(z.amt || 0)}</td></tr>`).join('')}</tbody>
          </table>
        ` : ''}
        ${mto.length ? `
          <h4 style="margin:10px 0 6px;font-size:12px;color:var(--text);text-transform:uppercase;letter-spacing:0.4px;">Material Take-Off (Wire Coils, Conduit Pipes &amp; Cables)</h4>
          <table class="std">
            <thead><tr><th>Material / Specification</th><th>Group</th><th class="r">Net Qty</th><th class="r">Gross (+Wastage)</th><th>Procurement Indent</th></tr></thead>
            <tbody>${mto.map(m => `<tr><td><b>${esc(m.key)}</b></td><td><span class="pill pill-gray">${esc(m.group)}</span></td><td class="r mono">${f2(m.net)} ${esc(m.unit)}</td><td class="r mono"><b>${f2(m.gross)} ${esc(m.unit)}</b></td><td><b>${esc(m.proc)}</b></td></tr>`).join('')}</tbody>
          </table>
        ` : ''}
      </div>`;
  }

  // Declarative Studio Registry — future studios (PHE, Roads, HVAC, Solar) plug in here
  const CM_STUDIOS = [
    {
      id: 'bbs',
      name: 'Steel & BBS Studio',
      shortName: 'Steel & BBS',
      discipline: 'Civil & Structural',
      badge: 'IS 2502',
      icon: 'grid_on',
      description: 'Lumpsum (kg/cum), Basic Member & Stirrup BBS, or Full IS 2502 CAD Studio',
      scopes: ['estimate', 'bill'],
      hostType: 'native',
      open: scopeKey => {
        if (typeof window.openBbsForScope === 'function') window.openBbsForScope(scopeKey || 'estimate');
      },
      getBadgeText: (p, scopeKey) => {
        const n = getBbsEntryCount(p, scopeKey);
        return n > 0 ? `${n} entries` : 'Ready';
      }
    },
    {
      id: 'electrical',
      name: 'Electrical & ELV Studio',
      shortName: 'Electrical Studio',
      discipline: 'Electrical & ELV',
      badge: 'HSR Ch.23 & 38',
      tagline: 'HSR Ch. 23 & Ch. 38 • MTO • IS 732 / 3043 / 2309',
      icon: 'bolt',
      description: 'Full HSR Ch.23/24/38 studio — Building E&M Wizard, 3D Room Estimator, Cables, Earthing & MTO',
      scopes: ['estimate', 'bill'],
      hostType: 'iframe',
      src: 'electrical-studio.html?hostbar=1',
      defaultPage: 'boq',
      subTabs: [
        { id: 'boq', label: 'BOQ & MTO', icon: 'table_chart' },
        { id: 'room', label: 'Room Estimator', icon: 'meeting_room' },
        { id: 'cable', label: 'Cables & Earthing', icon: 'cable' },
        { id: 'calc', label: 'Calculators', icon: 'calculate' },
        { id: 'ref', label: 'IS / HSR Ref', icon: 'menu_book' }
      ],
      getBadgeText: (p, scopeKey) => {
        const n = getElcItemCount(p, scopeKey);
        return n > 0 ? `${n} items` : 'Wizard + BOQ';
      },
      hasAnnexure: (p, sc) => getElcItemCount(p, sc.key) > 0,
      buildAnnexureHtml: buildElectricalAnnexureHtml
    },
    {
      id: 'ei_matrix',
      name: 'EI Fixture Annexure Matrix',
      shortName: 'EI Matrix',
      discipline: 'Electrical & ELV',
      badge: 'Quick Matrix',
      icon: 'electrical_services',
      description: 'Quick room-by-fixture count matrix linked directly to existing Estimate BOQ items',
      scopes: ['estimate'],
      hostType: 'modal',
      open: () => { $('btnToolEi')?.click(); },
      getBadgeText: p => {
        const c = p?.estimate?.eiAnnexure?.cols?.length || 0;
        return c > 0 ? `${c} fixtures` : 'Matrix';
      }
    },
    {
      id: 'bldg_schedules',
      name: 'Building Schedules Workbook',
      shortName: 'Schedules',
      discipline: 'Civil & Structural',
      badge: 'Rooms & D/W/V',
      icon: 'domain_add',
      description: 'Room Finishes Matrix (Floor, Ceiling, Wall, Dado/Skirting) & D/W/V Opening Schedule with auto-deductions',
      scopes: ['estimate', 'bill'],
      hostType: 'modal',
      open: (scopeKey) => { if (typeof window.openBldgSchedulesModal === 'function') window.openBldgSchedulesModal(scopeKey || 'estimate', 'finishes'); },
      getBadgeText: (p, scopeKey) => {
        const st = typeof window.getBldgSchedStore === 'function' ? window.getBldgSchedStore(p, scopeKey) : null;
        const n = (st?.rooms?.length || 0) + (st?.openings?.length || 0);
        return n > 0 ? `${n} rows` : '2 Schedules';
      }
    },
    {
      id: 'eng_suite',
      name: 'Quick Engineering Tools',
      shortName: 'Eng. Tools',
      discipline: 'Civil & Structural',
      badge: '5 Calculators',
      icon: 'construction',
      description: 'Earthwork Prismoidal, RCC Footings, Pipe Trench, Struct. Steel & Road / IPB Crust',
      scopes: ['estimate', 'bill'],
      hostType: 'modal',
      open: (scopeKey) => { if (typeof window.openToolsSuite === 'function') window.openToolsSuite(false, scopeKey || 'estimate'); },
      getBadgeText: () => '5 Tools'
    }
  ];

  window.CM_STUDIOS = CM_STUDIOS;
  window.registerCmStudio = function (def) {
    if (!def || !def.id) return;
    const idx = CM_STUDIOS.findIndex(s => s.id === def.id);
    if (idx >= 0) CM_STUDIOS[idx] = { ...CM_STUDIOS[idx], ...def };
    else CM_STUDIOS.push(def);
  };

  window.getActiveStudioScopeKey = function () { return ACTIVE_STUDIO_SCOPE || 'estimate'; };
  window.getActiveStudioMeta = function () {
    const s = CM_STUDIOS.find(x => x.id === ACTIVE_STUDIO_ID);
    return s ? { id: s.id, name: s.name, shortName: s.shortName, icon: s.icon } : { id: 'studio', name: 'Engineering Studio', shortName: 'Studio', icon: 'architecture' };
  };

  window.buildRegisteredStudioAnnexuresHtml = function (p, sc) {
    if (!p || !sc) return '';
    return CM_STUDIOS.map(s => (typeof s.buildAnnexureHtml === 'function' ? s.buildAnnexureHtml(p, sc) : '')).filter(Boolean).join('');
  };

  function getActiveScopeInfo(p, scopeKey) {
    const scopes = resolveStudioScopes(p);
    return scopes.find(s => s.key === scopeKey) || scopes[0];
  }

  function postInitToStudioFrame() {
    const p = curProj();
    const frame = $('studioHostFrame');
    if (!p || !frame || !frame.contentWindow) return;
    const sc = getActiveScopeInfo(p, ACTIVE_STUDIO_SCOPE);
    const saved = getStudioContainer(p, sc.key, ACTIVE_STUDIO_ID, false);
    const curTheme = document.documentElement.dataset.theme || 'light';
    const payload = {
      type: ACTIVE_STUDIO_ID === 'electrical' ? 'CM_ELC_INIT' : 'CM_STUDIO_INIT',
      studioId: ACTIVE_STUDIO_ID,
      projectId: p.id,
      theme: curTheme,
      scopeKey: sc.key,
      scopeLabel: `${sc.label} — ${p.meta?.work || 'Project'}`,
      page: STUDIO_ACTIVE_PAGE,
      projectMeta: {
        work: p.meta?.work || '',
        dept: p.meta?.dept || '',
        division: p.meta?.division || '',
        loc: p.meta?.loc || '',
        date: p.meta?.date || ''
      },
      elcData: saved || null,
      studioData: saved || null,
      nsLibrary: typeof window.getAllNsItems === 'function' ? window.getAllNsItems() : []
    };
    try {
      const targetOrg = typeof window.cmTargetOrigin === 'function' ? window.cmTargetOrigin() : '*';
      frame.contentWindow.postMessage(payload, targetOrg);
      frame.contentWindow.postMessage({ type: 'CM_STUDIO_INIT', ...payload }, targetOrg);
      frame.contentWindow.postMessage({ type: 'CM_THEME', theme: curTheme }, targetOrg);
    } catch (_) {}
    if ((!window._nsDbCache || !window._nsDbCache.length) && typeof window.fetchCloudNsDb === 'function') {
      window.fetchCloudNsDb(true).then(() => {
        try {
          const targetOrg = typeof window.cmTargetOrigin === 'function' ? window.cmTargetOrigin() : '*';
          frame.contentWindow?.postMessage({ type: 'CM_STUDIO_NS_LIST', nsLibrary: window.getAllNsItems() }, targetOrg);
        } catch (_) {}
      }).catch(() => {});
    }
  }

  function renderStudioSubTabs(def) {
    const wrap = $('studioSubTabs');
    if (!wrap) return;
    const tabs = def?.subTabs || [];
    if (!tabs.length) {
      wrap.style.display = 'none';
      wrap.innerHTML = '';
      return;
    }
    wrap.style.display = 'inline-flex';
    wrap.innerHTML = tabs.map(t => `<button type="button" class="${STUDIO_ACTIVE_PAGE === t.id ? 'on' : ''}" data-studiopage="${esc(t.id)}"><span class="material-icons" style="font-size:14px;vertical-align:-3px;margin-right:3px;">${esc(t.icon || 'tab')}</span>${esc(t.label)}</button>`).join('');
  }

  window.getActiveStudioId = () => ACTIVE_STUDIO_ID;
  window.getActiveStudioScopeKey = () => ACTIVE_STUDIO_SCOPE;
  window.getActiveStudioPage = () => STUDIO_ACTIVE_PAGE;
  window.applyStudioNavState = function (snap) {
    if (!snap) return;
    if (snap.sid) ACTIVE_STUDIO_ID = snap.sid;
    if (snap.ss) ACTIVE_STUDIO_SCOPE = snap.ss;
    if (snap.sp) STUDIO_ACTIVE_PAGE = snap.sp;
    const p = curProj();
    if (p?.estimate) {
      p.estimate.activeStudioId = ACTIVE_STUDIO_ID;
      p.estimate.activeStudioScope = ACTIVE_STUDIO_SCOPE;
    }
  };

  window.renderStudioHostView = function () {
    const p = curProj();
    if (!p) return;
    const def = CM_STUDIOS.find(s => s.id === ACTIVE_STUDIO_ID && s.hostType === 'iframe') || CM_STUDIOS.find(s => s.hostType === 'iframe');
    if (!def) return;
    ACTIVE_STUDIO_ID = def.id;

    const scopes = resolveStudioScopes(p);
    if (!scopes.some(s => s.key === ACTIVE_STUDIO_SCOPE)) ACTIVE_STUDIO_SCOPE = 'estimate';
    const sc = getActiveScopeInfo(p, ACTIVE_STUDIO_SCOPE);

    if ($('studioHdrIcon')) $('studioHdrIcon').textContent = def.icon || 'architecture';
    if ($('studioHdrName')) $('studioHdrName').textContent = def.shortName || def.name;
    if ($('studioTagline')) $('studioTagline').textContent = def.tagline || def.description || '';
    if ($('topIcon')) $('topIcon').textContent = def.icon || 'architecture';
    if ($('topStageLbl')) $('topStageLbl').textContent = def.shortName || def.name;

    const sel = $('studioScopeSel');
    if (sel) {
      sel.innerHTML = scopes.map(s => `<option value="${esc(s.key)}" ${s.key === sc.key ? 'selected' : ''}>${esc(s.label)}</option>`).join('');
    }
    if ($('studioAutoHsrWrap')) $('studioAutoHsrWrap').style.display = sc.kind === 'estimate' ? 'inline-flex' : 'none';
    if ($('btnStudioSyncLbl')) $('btnStudioSyncLbl').textContent = sc.kind === 'bill' ? `Sync to ${sc.label}` : 'Sync to Estimate';
    if ($('studioBackLbl')) $('studioBackLbl').textContent = sc.kind === 'bill' ? sc.label : 'Detailed Estimate';

    renderStudioSubTabs(def);

    const frame = $('studioHostFrame');
    if (frame) {
      if (STUDIO_LOADED_SRC !== def.src) {
        STUDIO_FRAME_READY = false;
        STUDIO_LOADED_SRC = def.src;
        if (typeof window.setIframeSrcNoHistory === 'function') window.setIframeSrcNoHistory(frame, def.src);
        else frame.src = def.src;
      } else if (STUDIO_FRAME_READY) {
        postInitToStudioFrame();
      }
    }
  };

  window.openStudio = function (studioId, scopeKey, pageId) {
    const def = CM_STUDIOS.find(s => s.id === studioId);
    if (!def) return;
    if (def.hostType === 'native' || def.hostType === 'modal') {
      def.open(scopeKey || 'estimate');
      return;
    }
    const p = curProj();
    if (!p) { toast('Open or create a Project Folder first'); return; }
    ACTIVE_STUDIO_ID = def.id;
    ACTIVE_STUDIO_SCOPE = scopeKey || 'estimate';
    STUDIO_ACTIVE_PAGE = pageId || def.defaultPage || (def.subTabs?.[0]?.id || 'boq');
    if (p.estimate) {
      p.estimate.activeStudioId = ACTIVE_STUDIO_ID;
      p.estimate.activeStudioScope = ACTIVE_STUDIO_SCOPE;
    }
    switchView('studio');
  };

  // Render categorized Studios Popover for Estimate or Bill toolbar
  window.renderStudiosPopover = function (menuEl, scopeKind, scopeKey) {
    const p = curProj();
    if (!menuEl || !p) return;
    const list = CM_STUDIOS.filter(s => Array.isArray(s.scopes) && s.scopes.includes(scopeKind));
    const groups = new Map();
    list.forEach(s => {
      const g = s.discipline || 'Engineering Tools';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(s);
    });
    let html = '';
    groups.forEach((items, grpName) => {
      html += `<div class="studio-grp-lbl">${esc(grpName)}</div>`;
      items.forEach(s => {
        const badgeTxt = typeof s.getBadgeText === 'function' ? s.getBadgeText(p, scopeKey) : (s.badge || '');
        html += `<button type="button" class="studio-item" data-openstudio="${esc(s.id)}" data-studioscope="${esc(scopeKey)}">
          <span class="studio-item-icon"><span class="material-icons">${esc(s.icon)}</span></span>
          <span class="studio-item-meta">
            <span class="studio-item-title">${esc(s.name)} <span class="pill pill-gray" style="font-size:10px;padding:1px 6px;margin-left:4px;">${esc(s.badge || '')}</span></span>
            <span class="studio-item-desc">${esc(s.description || '')}</span>
          </span>
          <span class="studio-item-badge">${esc(badgeTxt)}</span>
        </button>`;
      });
    });
    menuEl.innerHTML = html || `<div class="mu" style="padding:10px;">No studios available for this scope.</div>`;
    menuEl.querySelectorAll('[data-openstudio]').forEach(btn => {
      btn.onclick = () => {
        menuEl.classList.remove('open');
        openStudio(btn.dataset.openstudio, btn.dataset.studioscope);
      };
    });
  };

  function toggleStudiosMenu(menuEl, scopeKind, scopeKey, btnEl) {
    if (!menuEl) return;
    const willOpen = !menuEl.classList.contains('open');
    document.querySelectorAll('.studio-menu.open, .attn-menu.open').forEach(m => m.classList.remove('open'));
    if (willOpen) {
      renderStudiosPopover(menuEl, scopeKind, scopeKey);
      menuEl.classList.add('open');
      if (typeof window.positionFloatingMenu === 'function') {
        window.positionFloatingMenu(menuEl, btnEl || menuEl.closest('.studio-wrap')?.querySelector('button'));
      }
    }
  }

  $('btnEstStudios')?.addEventListener('click', e => {
    e.stopPropagation();
    toggleStudiosMenu($('estStudiosMenu'), 'estimate', 'estimate', $('btnEstStudios'));
  });

  $('btnBillStudios')?.addEventListener('click', e => {
    e.stopPropagation();
    const p = curProj();
    if (!p) return;
    if (typeof ensureBills === 'function') ensureBills(p);
    const bl = p.bills?.[p.activeBillIdx || 0] || p.bill;
    const sk = bl?.id ? ('bill_' + bl.id) : 'estimate';
    toggleStudiosMenu($('billStudiosMenu'), 'bill', sk, $('btnBillStudios'));
  });

  document.addEventListener('click', e => {
    if (!e.target.closest('.studio-wrap')) {
      document.querySelectorAll('.studio-menu.open').forEach(m => m.classList.remove('open'));
    }
  });

  // Sub-tabs, Scope Switcher, Sync & Back inside #view-studio
  $('studioSubTabs')?.addEventListener('click', e => {
    const btn = e.target.closest('button[data-studiopage]');
    if (!btn) return;
    STUDIO_ACTIVE_PAGE = btn.dataset.studiopage;
    $('studioSubTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
    if (typeof window.replaceNavHistory === 'function') window.replaceNavHistory();
    const frame = $('studioHostFrame');
    if (frame?.contentWindow) {
      try {
        const targetOrg = typeof window.cmTargetOrigin === 'function' ? window.cmTargetOrigin() : '*';
        frame.contentWindow.postMessage({ type: 'CM_ELC_PAGE', page: STUDIO_ACTIVE_PAGE }, targetOrg);
        frame.contentWindow.postMessage({ type: 'CM_STUDIO_PAGE', page: STUDIO_ACTIVE_PAGE }, targetOrg);
      } catch (_) {}
    }
  });

  $('studioScopeSel')?.addEventListener('change', e => {
    ACTIVE_STUDIO_SCOPE = e.target.value || 'estimate';
    const p = curProj();
    if (p?.estimate) p.estimate.activeStudioScope = ACTIVE_STUDIO_SCOPE;
    renderStudioHostView();
    if (typeof syncSidebarContext === 'function') syncSidebarContext('studio');
    if (typeof window.replaceNavHistory === 'function') window.replaceNavHistory();
  });

  $('btnStudioSync')?.addEventListener('click', () => {
    const frame = $('studioHostFrame');
    if (frame?.contentWindow) {
      try {
        const targetOrg = typeof window.cmTargetOrigin === 'function' ? window.cmTargetOrigin() : '*';
        frame.contentWindow.postMessage({ type: 'CM_ELC_TRIGGER_SYNC' }, targetOrg);
        frame.contentWindow.postMessage({ type: 'CM_STUDIO_TRIGGER_SYNC' }, targetOrg);
      } catch (_) {}
    }
  });

  function navigateBackFromStudio() {
    const p = curProj();
    if (!p) { switchView('projects'); return; }
    const sc = getActiveScopeInfo(p, ACTIVE_STUDIO_SCOPE);
    if (sc.kind === 'bill' && sc.billIdx >= 0) {
      p.activeBillTab = 'bill';
      p.activeBillIdx = sc.billIdx;
      if (p.bills?.[sc.billIdx]) p.bill = p.bills[sc.billIdx];
      switchView('bill');
    } else {
      switchView('estimate');
    }
  }

  $('btnStudioBack')?.addEventListener('click', navigateBackFromStudio);

  // Batch lookup HSR rates from live Supabase HSR 2021 + Amendments catalog
  async function hydrateLiveHsrRates(items) {
    const map = new Map();
    if (!sbClient || !$('studioAutoHsr')?.checked) return map;
    const queries = new Map();
    items.forEach(x => {
      const m = String(x.code || '').trim().match(/^(?:HSR[-_\s]?)?(\d+(?:\.\d+)+)$/i);
      if (m) queries.set(m[1], m[1].split('.')[0]);
    });
    if (!queries.size) return map;
    await Promise.all([...queries.entries()].map(async ([code, chap]) => {
      try {
        const { data } = await sbClient.rpc('search_hsr_public_v2', {
          p_query: code,
          p_chapters: chap ? [chap] : null,
          p_sources: null,
          p_page: 1
        });
        if (Array.isArray(data) && data.length) {
          const exact = data.filter(row => String(row.item_no || '').trim().toLowerCase() === code.toLowerCase());
          const pool = exact.length ? exact : [];
          if (pool.length) {
            if (typeof getSourcePriority === 'function') {
              pool.sort((a, b) => getSourcePriority(b.source) - getSourcePriority(a.source));
            }
            map.set(code.toLowerCase(), pool[0]);
          }
        }
      } catch (_) {}
    }));
    return map;
  }

  function mapIncomingMeasRows(x, scopeKey = 'estimate') {
    const src = Array.isArray(x.children) && x.children.length
      ? x.children
      : [{ desc: x.zone || x.desc, no: 1, l: '', b: '', h: '', direct: +x.qty || 0, deduct: (+x.qty || 0) < 0 }];
    const rowId = String(x.rowId || x.entityId || x.id || '');
    const srcHash = typeof window.computeToolSourceHash === 'function'
      ? window.computeToolSourceHash({ tool: 'electrical-studio', rowId, qty: +x.qty || 0, children: Array.isArray(x.children) ? x.children : [] })
      : '';
    return src.map(ch => {
      const hasLbh = [ch.l, ch.b, ch.h].some(v => String(v ?? '').trim() !== '');
      const hasDir = String(ch.direct ?? '').trim() !== '';
      const isCountOnly = !hasLbh && !hasDir && String(ch.no ?? '').trim() !== '';
      const mRow = {
        desc: ch.desc || ch.description || '',
        no: isCountOnly ? 1 : (ch.no ?? 1),
        l: ch.l ?? ch.length ?? '',
        b: ch.b ?? ch.breadth ?? '',
        h: ch.h ?? ch.depth ?? '',
        direct: isCountOnly ? ch.no : (ch.direct ?? ''),
        deduct: !!ch.deduct,
        elcLinked: true,
        studioId: 'electrical'
      };
      if (typeof window.buildToolLink === 'function') {
        mRow.toolLink = window.buildToolLink({
          tool: 'electrical-studio',
          scopeKey,
          sourceId: rowId,
          sourceLabel: 'Electrical & ELV Studio',
          sourceHash: srcHash
        });
      }
      return mRow;
    });
  }

  async function syncElectricalToScope(p, scopeKey, payload) {
    if (!p || !payload) return;
    setStudioContainer(p, scopeKey, 'electrical', payload);
    const items = Array.isArray(payload.civilmateItems) ? payload.civilmateItems : [];
    const sc = getActiveScopeInfo(p, scopeKey);

    if (!items.length) {
      saveProjectsLocal();
      toast('Saved empty Electrical Studio snapshot (no BOQ items to sync)');
      return;
    }

    if (sc.kind === 'bill' && sc.billObj) {
      const bl = sc.billObj;
      bl.items = Array.isArray(bl.items) ? bl.items : [];
      const activeIds = new Set();
      let updated = 0, added = 0;

      items.forEach(x => {
        const rid = x.rowId || `${x.code}|${x.desc}`;
        activeIds.add(rid);
        const measRows = mapIncomingMeasRows(x);
        const cMatch = String(x.code || '').trim().match(/^(?:HSR[-_\s]?)?(\d+(?:\.\d+)+)$/i);
        const normCode = cMatch ? cMatch[1] : (x.code || 'NS');
        const isNs = !cMatch;

        let existing = bl.items.find(bi => bi.studioSource === 'electrical' && bi.studioRowId === rid);
        if (!existing) {
          existing = bl.items.find(bi => String(bi.code || '').toLowerCase() === normCode.toLowerCase() && String(bi.desc || '').slice(0, 40).toLowerCase() === String(x.desc || '').slice(0, 40).toLowerCase());
        }
        if (existing) {
          const manualMeas = (existing.meas || []).filter(m => !m.elcLinked && m.studioId !== 'electrical');
          existing.meas = [...manualMeas, ...measRows];
          existing.studioSource = 'electrical';
          existing.studioRowId = rid;
          updated++;
        } else {
          const rtVal = +x.rate || 0;
          const rtName = isNs ? 'NS Rate' : 'Through Rate';
          bl.items.push({
            id: 'bi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            code: normCode,
            isNs,
            desc: x.desc || '',
            unit: x.unit || 'Unit',
            dnitQty: 0,
            prevQty: 0,
            rate: rtVal,
            rateType: rtName,
            rates: { [rtName]: rtVal },
            pctPayable: 100,
            component: x.component || 'Electrical Works (Internal & External E.I.)',
            subWork: x.subComponent || 'General Electrical',
            studioSource: 'electrical',
            studioRowId: rid,
            meas: measRows
          });
          added++;
        }
      });

      // Remove items previously created exclusively by Electrical Studio that were deleted in Studio
      bl.items = bl.items.filter(bi => !(bi.studioSource === 'electrical' && !(+bi.dnitQty > 0) && !(bi.prevQty > 0) && !activeIds.has(bi.studioRowId)));
      saveProjectsLocal();
      renderAll();
      toast(`Synced Electrical Studio → ${sc.label} (${added} added, ${updated} updated)`);
      return;
    }

    // Detailed Estimate non-destructive upsert by studioRowId/entityId (preserves it.id, rateLocked rates & manual meas rows)
    const hsrMap = await hydrateLiveHsrRates(items);
    let hsrMatched = 0, added = 0, updated = 0, detached = 0;

    const existingByEntity = new Map();
    const isElcRow = m => !!(m && (m.elcLinked || m.studioId === 'electrical' || (m.toolLink && m.toolLink.tool === 'electrical-studio')));
    (p.estimate.components || []).forEach(mc => {
      (mc.subs || []).forEach(sub => {
        (sub.items || []).forEach(it => {
          if (it.studioSource === 'electrical' && it.studioRowId) {
            existingByEntity.set(String(it.studioRowId), { it, mc, sub });
          }
        });
      });
    });

    const activeIds = new Set();
    items.forEach(x => {
      const entityId = String(x.rowId || x.entityId || x.id || '').trim();
      const mcName = x.component || 'Electrical Works (Internal & External E.I.)';
      const scName = x.subComponent || 'General Electrical';
      let mc = p.estimate.components.find(c => c.name.toLowerCase() === mcName.toLowerCase());
      if (!mc) {
        mc = { id: 'mc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), name: mcName, subs: [], _studioAuto: true };
        p.estimate.components.push(mc);
      }
      let sub = mc.subs.find(s => s.name.toLowerCase() === scName.toLowerCase());
      if (!sub) {
        sub = { id: 'sc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), name: scName, items: [], _studioAuto: true };
        mc.subs.push(sub);
      }

      const hsrMatch = String(x.code || '').trim().match(/^(?:HSR[-_\s]?)?(\d+(?:\.\d+)+)$/i);
      const live = hsrMatch ? hsrMap.get(hsrMatch[1].toLowerCase()) : null;
      let isNs = true, code = x.code || 'NS', source = 'NS Rate', desc = x.desc || '', unit = x.unit || 'Unit';
      let baseRateVal = +x.rate || 0, fac = 1, prm = 0, rateVal = baseRateVal, rtName = 'NS Rate';

      if (live) {
        hsrMatched++;
        isNs = false;
        code = live.item_no || hsrMatch[1];
        source = live.source || 'HSR 2021';
        desc = live.description || desc;
        unit = live.unit || unit;
        baseRateVal = Number(String(live.through_rate || live.rate || baseRateVal).replace(/,/g, '')) || baseRateVal;
        fac = Number(live.factor_instr ?? 1) || 1;
        prm = Number(live.premium_pct ?? 0) || 0;
        rateVal = Math.round(baseRateVal * fac * (1 + prm / 100));
        rtName = 'Through Rate';
      } else if (hsrMatch) {
        isNs = false;
        code = hsrMatch[1];
        source = 'HSR (Studio Rate)';
        rtName = 'Through Rate';
      }

      const incomingMeas = mapIncomingMeasRows(x, scopeKey);
      const itemToolLink = typeof window.buildToolLink === 'function'
        ? window.buildToolLink({ tool: 'electrical-studio', scopeKey, sourceId: entityId, sourceLabel: 'Electrical & ELV Studio' })
        : null;

      if (entityId) activeIds.add(entityId);
      const found = entityId ? existingByEntity.get(entityId) : null;
      if (found) {
        const it = found.it;
        const manualMeas = (it.meas || []).filter(m => !isElcRow(m));
        it.code = code;
        it.source = source;
        it.isNs = isNs;
        it.desc = desc;
        it.unit = unit;
        it.studioSource = 'electrical';
        it.studioRowId = entityId;
        if (itemToolLink) it.toolLink = itemToolLink;
        if (!it.rateLocked) {
          it.rates = { ...(it.rates || {}), [rtName]: baseRateVal };
          it.rateType = rtName;
          it.baseRate = baseRateVal;
          it.factor = fac;
          it.premPct = prm;
          it.rate = rateVal;
        }
        it.meas = manualMeas.concat(incomingMeas);
        updated++;
      } else {
        sub.items.push({
          id: 'it_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          code,
          source,
          isNs,
          desc,
          unit,
          rates: { [rtName]: baseRateVal },
          rateType: rtName,
          baseRate: baseRateVal,
          factor: fac,
          premPct: prm,
          rate: rateVal,
          unitSys: PREFS.deUnit || 'metric',
          studioSource: 'electrical',
          studioRowId: entityId,
          ...(itemToolLink ? { toolLink: itemToolLink } : {}),
          meas: incomingMeas
        });
        added++;
      }
    });

    // Handle orphaned Electrical Studio items without wiping manual rows or breaking refs
    p.estimate.components = (p.estimate.components || []).map(mc => {
      mc.subs = (mc.subs || []).map(sub => {
        const kept = [];
        (sub.items || []).forEach(it => {
          const isOrphan = it.studioSource === 'electrical' && (!it.studioRowId || !activeIds.has(String(it.studioRowId)));
          if (!isOrphan) { kept.push(it); return; }
          const manualMeas = (it.meas || []).filter(m => !isElcRow(m));
          const hasEiRef = !!(p.estimate.eiAnnexure?.cols || []).some(c => c.linkItemId === it.id);
          if (manualMeas.length > 0 || it.rateLocked || hasEiRef) {
            // Detach instead of destroying manual work
            it.meas = manualMeas;
            it.studioSource = '';
            delete it.toolLink;
            detached++;
            kept.push(it);
          } else {
            if (typeof window.cleanupDanglingToolRefs === 'function') window.cleanupDanglingToolRefs(p, [it.id]);
          }
        });
        sub.items = kept;
        return sub;
      }).filter(sub => sub.items.length > 0 || !sub._studioAuto);
      return mc;
    }).filter(mc => mc.subs.length > 0 || !mc._studioAuto);

    saveProjectsLocal();
    renderAll();
    toast(`Synced Electrical Studio → Estimate (${added} added, ${updated} updated${detached ? `, ${detached} detached` : ''}${hsrMatched ? `, ${hsrMatched} live HSR` : ''})!`);
  }

  window.addEventListener('message', ev => {
    const expectedOrigin = window.location.origin;
    if (expectedOrigin && expectedOrigin !== 'null' && ev.origin !== expectedOrigin) return;
    const hostFr = $('studioHostFrame');
    if (!hostFr || !hostFr.contentWindow || ev.source !== hostFr.contentWindow) return;
    const m = ev.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'CM_ELC_READY' || m.type === 'CM_STUDIO_READY') {
      STUDIO_FRAME_READY = true;
      if (ACTIVE_VIEW === 'studio') postInitToStudioFrame();
      return;
    }
    if (m.type === 'CM_STUDIO_PAGE_CHANGED' && m.page) {
      STUDIO_ACTIVE_PAGE = m.page;
      $('studioSubTabs')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.studiopage === m.page));
      if (typeof window.replaceNavHistory === 'function') window.replaceNavHistory();
      return;
    }
    if (m.type === 'CM_ELC_SAVE' || m.type === 'CM_STUDIO_SAVE') {
      const p = m.projectId ? PROJECTS.find(x => x.id === m.projectId) : curProj();
      if (p && m.data) {
        const sk = m.scopeKey || ACTIVE_STUDIO_SCOPE;
        const valid = resolveStudioScopes(p).some(s => s.key === sk);
        if (!valid) return;
        setStudioContainer(p, sk, m.studioId || ACTIVE_STUDIO_ID, m.data);
        saveProjectsLocal();
      }
      return;
    }
    if (m.type === 'CM_ELC_SYNC' || m.type === 'CM_STUDIO_SYNC') {
      const p = m.projectId ? PROJECTS.find(x => x.id === m.projectId) : curProj();
      if (p && m.data) {
        const sk = m.scopeKey || ACTIVE_STUDIO_SCOPE;
        if (!resolveStudioScopes(p).some(s => s.key === sk)) return;
        syncElectricalToScope(p, sk, m.data);
      }
      return;
    }
    if (m.type === 'CM_STUDIO_CREATE_NS') {
      if (typeof window.openNsCreateModal === 'function') {
        window.openNsCreateModal(null, null, {
          category: m.category || 'Electrical',
          unit: m.unit || 'Each',
          description: m.description || ''
        }, createdNs => {
          const frame = $('studioHostFrame');
          if (frame?.contentWindow && createdNs) {
            try {
              const targetOrg = typeof window.cmTargetOrigin === 'function' ? window.cmTargetOrigin() : '*';
              frame.contentWindow.postMessage({
                type: 'CM_STUDIO_NS_CREATED',
                item: createdNs,
                zone: m.zone || '',
                nsLibrary: typeof window.getAllNsItems === 'function' ? window.getAllNsItems() : []
              }, targetOrg);
            } catch (_) {}
          }
        });
      }
      return;
    }
    if (m.type === 'CM_ELC_BACK' || m.type === 'CM_STUDIO_BACK') {
      navigateBackFromStudio();
    }
  });
})();
