/* CivilMate — Unified Tool-Linking Registry & Normalization Layer (Zero-dependency) */
(function (global) {
  'use strict';

  const CM_TOOL_REGISTRY = Object.freeze({
    earth: Object.freeze({
      id: 'earth',
      label: 'Earthwork Calculator',
      shortLabel: 'Earthwork',
      icon: 'terrain',
      color: '#b45309',
      bgLight: '#fef3c7',
      borderLight: '#fcd34d',
      bgDark: 'rgba(245, 158, 11, 0.16)',
      borderDark: 'rgba(251, 191, 36, 0.42)',
      family: 'civil',
      group: 'Quick Engineering Tools'
    }),
    footing: Object.freeze({
      id: 'footing',
      label: 'RCC Footing Calculator',
      shortLabel: 'Footing',
      icon: 'foundation',
      color: '#0369a1',
      bgLight: '#e0f2fe',
      borderLight: '#7dd3fc',
      bgDark: 'rgba(14, 165, 233, 0.16)',
      borderDark: 'rgba(56, 189, 248, 0.42)',
      family: 'civil',
      group: 'Quick Engineering Tools'
    }),
    pipe: Object.freeze({
      id: 'pipe',
      label: 'Pipe Trench & Bedding',
      shortLabel: 'Pipe Trench',
      icon: 'water_drop',
      color: '#0f766e',
      bgLight: '#ccfbf1',
      borderLight: '#5eead4',
      bgDark: 'rgba(20, 184, 166, 0.16)',
      borderDark: 'rgba(45, 212, 191, 0.42)',
      family: 'civil',
      group: 'Quick Engineering Tools'
    }),
    struct: Object.freeze({
      id: 'struct',
      label: 'Structural Steel Calculator',
      shortLabel: 'Struct. Steel',
      icon: 'precision_manufacturing',
      color: '#475569',
      bgLight: '#f1f5f9',
      borderLight: '#cbd5e1',
      bgDark: 'rgba(148, 163, 184, 0.18)',
      borderDark: 'rgba(148, 163, 184, 0.42)',
      family: 'civil',
      group: 'Quick Engineering Tools'
    }),
    'bbs-lumpsum': Object.freeze({
      id: 'bbs-lumpsum',
      label: 'Steel Lumpsum (kg/m³)',
      shortLabel: 'Steel LS',
      icon: 'scale',
      color: '#4338ca',
      bgLight: '#e0e7ff',
      borderLight: '#a5b4fc',
      bgDark: 'rgba(99, 102, 241, 0.18)',
      borderDark: 'rgba(129, 140, 248, 0.45)',
      family: 'steel',
      group: 'Steel & BBS Studio'
    }),
    'bbs-basic': Object.freeze({
      id: 'bbs-basic',
      label: 'Basic BBS & Stirrups',
      shortLabel: 'Basic BBS',
      icon: 'view_list',
      color: '#4f46e5',
      bgLight: '#eef2ff',
      borderLight: '#a5b4fc',
      bgDark: 'rgba(99, 102, 241, 0.20)',
      borderDark: 'rgba(165, 180, 252, 0.45)',
      family: 'steel',
      group: 'Steel & BBS Studio'
    }),
    'bbs-studio': Object.freeze({
      id: 'bbs-studio',
      label: 'BBS CAD Studio (IS 2502)',
      shortLabel: 'BBS Studio',
      icon: 'grid_on',
      color: '#3730a3',
      bgLight: '#e0e7ff',
      borderLight: '#818cf8',
      bgDark: 'rgba(79, 70, 229, 0.22)',
      borderDark: 'rgba(129, 140, 248, 0.48)',
      family: 'steel',
      group: 'Steel & BBS Studio'
    }),
    'ei-matrix': Object.freeze({
      id: 'ei-matrix',
      label: 'EI Fixture Annexure Matrix',
      shortLabel: 'EI Matrix',
      icon: 'electrical_services',
      color: '#a16207',
      bgLight: '#fef9c3',
      borderLight: '#fde047',
      bgDark: 'rgba(234, 179, 8, 0.16)',
      borderDark: 'rgba(250, 204, 21, 0.42)',
      family: 'electrical',
      group: 'Electrical & ELV'
    }),
    'electrical-studio': Object.freeze({
      id: 'electrical-studio',
      label: 'Electrical & ELV Studio',
      shortLabel: 'Elec. Studio',
      icon: 'bolt',
      color: '#0b57d0',
      bgLight: '#dbeafe',
      borderLight: '#93c5fd',
      bgDark: 'rgba(59, 130, 246, 0.18)',
      borderDark: 'rgba(96, 165, 250, 0.45)',
      family: 'electrical',
      group: 'Electrical & ELV'
    }),
    road: Object.freeze({
      id: 'road',
      label: 'Road & IPB Pavement Calc',
      shortLabel: 'Road / IPB',
      icon: 'add_road',
      color: '#9a3412',
      bgLight: '#ffedd5',
      borderLight: '#fdba74',
      bgDark: 'rgba(234, 88, 12, 0.18)',
      borderDark: 'rgba(251, 146, 60, 0.45)',
      family: 'civil',
      group: 'Quick Engineering Tools'
    }),
    finishes: Object.freeze({
      id: 'finishes',
      label: 'Room Finishes Matrix',
      shortLabel: 'Finishes',
      icon: 'format_paint',
      color: '#0e7490',
      bgLight: '#cffafe',
      borderLight: '#67e8f9',
      bgDark: 'rgba(6, 182, 212, 0.18)',
      borderDark: 'rgba(34, 211, 238, 0.45)',
      family: 'civil',
      group: 'Building Schedules'
    }),
    dwv: Object.freeze({
      id: 'dwv',
      label: 'D/W/V Opening Schedule',
      shortLabel: 'D/W/V',
      icon: 'door_front',
      color: '#7e22ce',
      bgLight: '#f3e8ff',
      borderLight: '#d8b4fe',
      bgDark: 'rgba(168, 85, 247, 0.18)',
      borderDark: 'rgba(192, 132, 252, 0.45)',
      family: 'civil',
      group: 'Building Schedules'
    })
  });

  function mapLegacyToolId(m) {
    if (!m || typeof m !== 'object') return '';
    if (m.toolLink && typeof m.toolLink === 'object' && CM_TOOL_REGISTRY[m.toolLink.tool]) {
      return m.toolLink.tool;
    }
    if (m.tsMeta && m.tsMeta.tool) {
      const t = String(m.tsMeta.tool).toLowerCase();
      if (t === 'earth' || t === 'footing' || t === 'pipe' || t === 'struct' || t === 'road') return t;
      if (t === 'lumpsum') return 'bbs-lumpsum';
      if (t === 'bbs') return 'bbs-basic';
    }
    if (m.bldgSched === 'finishes' || m.bldgSched === 'dwv') return m.bldgSched;
    if (m.eiSync || m.eiLinked) return 'ei-matrix';
    if (m.elcLinked || m.studioId === 'electrical') return 'electrical-studio';
    if (m.bbsLinked) {
      const d = String(m.desc || '');
      if (/\[Steel Lumpsum\]/i.test(d)) return 'bbs-lumpsum';
      if (/\[BBS\].*mark/i.test(d)) return 'bbs-studio';
      return 'bbs-basic';
    }
    if (m.studioId && CM_TOOL_REGISTRY[m.studioId]) return m.studioId;
    return '';
  }

  function isToolRow(m) {
    if (!m || typeof m !== 'object') return false;
    return !!(
      (m.toolLink && m.toolLink.tool) ||
      m.tsMeta ||
      m.eiSync ||
      m.eiLinked ||
      m.bbsLinked ||
      m.elcLinked ||
      m.studioId ||
      m.bldgSched
    );
  }

  // Deterministic 32-bit FNV-1a hash (canonical key order for stable sync comparison)
  function stableStringify(val) {
    if (val === null || val === undefined) return '';
    if (typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) return '[' + val.map(stableStringify).join(',') + ']';
    const keys = Object.keys(val).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(val[k])).join(',') + '}';
  }

  function computeToolSourceHash(payload) {
    const str = typeof payload === 'string' ? payload : stableStringify(payload);
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function buildToolLink(opts) {
    const o = opts || {};
    const tool = CM_TOOL_REGISTRY[o.tool] ? o.tool : '';
    if (!tool) return null;
    const params = o.params != null ? o.params : null;
    const link = {
      tool,
      scopeKey: String(o.scopeKey || 'estimate'),
      sourceId: String(o.sourceId || ''),
      sourceLabel: String(o.sourceLabel || CM_TOOL_REGISTRY[tool].shortLabel),
      syncedAt: o.syncedAt || new Date().toISOString()
    };
    if (o.unit) link.unit = String(o.unit);
    if (params && typeof params === 'object') link.params = params;
    link.sourceHash = o.sourceHash
      ? String(o.sourceHash)
      : computeToolSourceHash({ tool, scopeKey: link.scopeKey, sourceId: link.sourceId, unit: link.unit || '', params });
    return link;
  }

  function normalizeToolLink(m, scopeKey) {
    if (!m || typeof m !== 'object') return null;
    const sk = String(scopeKey || (m.toolLink && m.toolLink.scopeKey) || 'estimate');
    if (m.toolLink && typeof m.toolLink === 'object' && CM_TOOL_REGISTRY[m.toolLink.tool]) {
      if (!m.toolLink.scopeKey) m.toolLink.scopeKey = sk;
      if (!m.toolLink.sourceLabel) m.toolLink.sourceLabel = CM_TOOL_REGISTRY[m.toolLink.tool].shortLabel;
      if (!m.toolLink.sourceHash) {
        m.toolLink.sourceHash = computeToolSourceHash({
          tool: m.toolLink.tool,
          scopeKey: m.toolLink.scopeKey,
          sourceId: m.toolLink.sourceId || '',
          unit: m.toolLink.unit || '',
          params: m.toolLink.params || null
        });
      }
      return m.toolLink;
    }
    const tool = mapLegacyToolId(m);
    if (!tool) return null;
    let sourceLabel = CM_TOOL_REGISTRY[tool].shortLabel;
    let sourceId = '';
    let unit = '';
    let params = null;
    if (m.tsMeta && typeof m.tsMeta === 'object') {
      unit = m.tsMeta.unit || '';
      params = m.tsMeta.params ? JSON.parse(JSON.stringify(m.tsMeta.params)) : null;
      sourceLabel = (params && params.name) ? String(params.name) : sourceLabel;
    } else if (m.eiSync || m.eiLinked) {
      const mParen = String(m.desc || '').match(/\(([^()]+)\)\s*$/);
      if (mParen) sourceLabel = mParen[1];
    } else if (m.elcLinked || m.studioId === 'electrical') {
      sourceId = m.studioRowId || '';
      sourceLabel = 'Electrical & ELV Studio';
    } else if (m.bbsLinked) {
      sourceLabel = CM_TOOL_REGISTRY[tool].shortLabel;
    }
    const link = buildToolLink({ tool, scopeKey: sk, sourceId, sourceLabel, unit, params });
    if (link) m.toolLink = link;
    return link;
  }

  function normalizeProjectToolLinks(p) {
    if (!p || typeof p !== 'object') return p;
    const normMeas = (arr, sk) => {
      if (!Array.isArray(arr)) return;
      arr.forEach(m => {
        if (isToolRow(m)) normalizeToolLink(m, sk);
      });
    };
    const normItems = (items, sk) => {
      if (!Array.isArray(items)) return;
      items.forEach(it => {
        if (!it || typeof it !== 'object') return;
        normMeas(it.meas, sk);
        if (!it.toolLink && (it.studioSource === 'electrical' || it.studioId === 'electrical')) {
          it.toolLink = buildToolLink({
            tool: 'electrical-studio',
            scopeKey: sk,
            sourceId: it.studioRowId || it.id || '',
            sourceLabel: 'Electrical & ELV Studio'
          });
        }
      });
    };
    if (p.estimate && Array.isArray(p.estimate.components)) {
      p.estimate.components.forEach(mc => {
        (mc.subs || []).forEach(sc => normItems(sc.items, 'estimate'));
      });
    }
    if (p.dnit && Array.isArray(p.dnit.items)) normItems(p.dnit.items, 'dnit');
    if (Array.isArray(p.variations)) {
      p.variations.forEach((v, vi) => normItems(v && v.items, 'var_' + (v && v.id ? v.id : vi + 1)));
    }
    const bills = Array.isArray(p.bills) && p.bills.length ? p.bills : (p.bill ? [p.bill] : []);
    bills.forEach((bl, bi) => {
      if (!bl || !Array.isArray(bl.items)) return;
      const sk = 'bill_' + (bl.id || (bi + 1));
      normItems(bl.items, sk);
    });
    return p;
  }

  function _escHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function _escJs(s) {
    return String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\r|\n/g, ' ');
  }

  function _resolveScopeBill(p, scopeKey) {
    if (!p || !scopeKey || !String(scopeKey).startsWith('bill_')) return null;
    const bid = String(scopeKey).slice(5);
    const bills = Array.isArray(p.bills) && p.bills.length ? p.bills : (p.bill ? [p.bill] : []);
    return bills.find(bl => bl && String(bl.id || '') === bid) || bills.find((bl, bi) => String(bi + 1) === bid) || null;
  }

  function computeLiveToolHash(p, scopeKey, toolId, sourceId) {
    if (!p || !toolId) return '';
    const sk = String(scopeKey || 'estimate');
    if (toolId === 'earth' || toolId === 'footing' || toolId === 'pipe' || toolId === 'struct' || toolId === 'road') {
      return '';
    }
    if (toolId === 'finishes' || toolId === 'dwv') {
      let store = null;
      if (sk === 'dnit') store = p.dnit && p.dnit.bldgSchedules;
      else if (sk.startsWith('var_')) {
        const vid = sk.slice(4);
        const vars = Array.isArray(p.variations) ? p.variations : [];
        const vr = vars.find(v => v && String(v.id || '') === vid) || vars[(parseInt(vid, 10) || 1) - 1];
        store = vr && vr.bldgSchedules;
      } else if (sk.startsWith('bill_')) {
        const bill = _resolveScopeBill(p, sk);
        store = bill && bill.bldgSchedules;
      } else {
        store = p.estimate && p.estimate.bldgSchedules;
      }
      if (!store) return null;
      return computeToolSourceHash({
        tool: toolId,
        scopeKey: sk,
        slot: String(sourceId || ''),
        unitSys: store.unitSys || 'metric',
        data: toolId === 'finishes' ? (store.rooms || []) : (store.openings || [])
      });
    }
    if (toolId === 'ei-matrix') {
      const ei = p.estimate && p.estimate.eiAnnexure;
      if (!ei || !Array.isArray(ei.cols)) return null;
      const col = ei.cols.find(c => c && String(c.id || '') === String(sourceId || ''));
      if (!col) return null;
      return computeToolSourceHash({
        tool: 'ei-matrix',
        colId: col.id,
        name: col.name,
        vals: (ei.matrix || []).map(loc => (loc.rows || []).map(rw => +(rw.vals && rw.vals[col.id] || 0)))
      });
    }
    if (toolId === 'bbs-lumpsum' || toolId === 'bbs-basic' || toolId === 'bbs-studio') {
      const bill = _resolveScopeBill(p, sk);
      const store = bill ? bill.bbs : p.estimate;
      if (!store) return null;
      if (toolId === 'bbs-lumpsum') {
        return computeToolSourceHash({ tool: 'bbs-lumpsum', scopeKey: sk, rows: store.steelLumpsum || [] });
      }
      if (toolId === 'bbs-basic') {
        return computeToolSourceHash({
          tool: 'bbs-basic',
          scopeKey: sk,
          syncMode: store.steelSyncMode || 'dia',
          incWaste: !!store.steelIncludeWastage,
          rows: store.steelBasic || []
        });
      }
      const bbs = store.bbsStudio || {};
      return computeToolSourceHash({
        tool: 'bbs-studio',
        scopeKey: sk,
        syncMode: bbs.syncMode || store.steelSyncMode || 'dia',
        includeWastage: !!(bbs.includeWastage != null ? bbs.includeWastage : store.steelIncludeWastage),
        wastagePct: +bbs.wastagePct || 0,
        rows: bbs.rows || []
      });
    }
    if (toolId === 'electrical-studio') {
      const bill = _resolveScopeBill(p, sk);
      const saved = bill
        ? (bill.studios && bill.studios.electrical)
        : (p.estimate && p.estimate.studios && p.estimate.studios.electrical);
      if (!saved) return null;
      const list = Array.isArray(saved.civilmateItems)
        ? saved.civilmateItems
        : (Array.isArray(saved.rawState && saved.rawState.rows) ? saved.rawState.rows : (Array.isArray(saved.rows) ? saved.rows : []));
      const hit = list.find(r => r && String(r.rowId || r.entityId || r.id || '') === String(sourceId || ''));
      if (!hit) return null;
      return computeToolSourceHash({
        tool: 'electrical-studio',
        rowId: String(sourceId || ''),
        qty: +hit.qty || 0,
        children: Array.isArray(hit.children) ? hit.children : []
      });
    }
    return '';
  }

  function getItemToolSummary(it, p, scopeKey) {
    if (!it || typeof it !== 'object') return [];
    const byTool = new Map();
    const meas = Array.isArray(it.meas) ? it.meas : [];
    const defaultSk = String(scopeKey || 'estimate');
    meas.forEach(m => {
      if (!isToolRow(m)) return;
      const tool = mapLegacyToolId(m);
      if (!tool || !CM_TOOL_REGISTRY[tool]) return;
      let entry = byTool.get(tool);
      if (!entry) {
        entry = {
          tool,
          meta: CM_TOOL_REGISTRY[tool],
          count: 0,
          rows: [],
          labels: [],
          scopeKey: (m.toolLink && m.toolLink.scopeKey) || defaultSk,
          subtotal: 0,
          outOfSync: false,
          syncReason: ''
        };
        byTool.set(tool, entry);
      }
      entry.count++;
      entry.rows.push(m);
      const no = Number(m.no);
      const dir = Number(m.direct);
      if (!isNaN(dir) && m.direct !== '' && m.direct != null) {
        entry.subtotal += (!isNaN(no) && m.no !== '' && m.no != null ? no : 1) * dir;
      }
      if (m.toolLink && m.toolLink.sourceLabel && !entry.labels.includes(m.toolLink.sourceLabel)) {
        entry.labels.push(m.toolLink.sourceLabel);
      }
    });
    // Also surface item-level electrical-studio link if no measurement rows matched
    if (it.studioSource === 'electrical' && !byTool.has('electrical-studio')) {
      byTool.set('electrical-studio', {
        tool: 'electrical-studio',
        meta: CM_TOOL_REGISTRY['electrical-studio'],
        count: 0,
        rows: [],
        labels: ['Electrical & ELV Studio'],
        scopeKey: (it.toolLink && it.toolLink.scopeKey) || defaultSk,
        subtotal: 0,
        outOfSync: false,
        syncReason: ''
      });
    }

    if (p) {
      byTool.forEach(entry => {
        const tool = entry.tool;
        if (tool === 'earth' || tool === 'footing' || tool === 'pipe' || tool === 'struct' || tool === 'road') {
          entry.outOfSync = false;
          entry.syncReason = 'Inline calculator row';
          return;
        }
        if (tool === 'finishes' || tool === 'dwv') {
          for (const r of entry.rows) {
            if (r.toolLink && r.toolLink.sourceHash) {
              const liveHash = computeLiveToolHash(p, entry.scopeKey, tool, r.toolLink.sourceId || '');
              if (liveHash === null || liveHash !== r.toolLink.sourceHash) {
                entry.outOfSync = true;
                entry.syncReason = 'Building Schedule modified — click to re-sync';
                break;
              }
            }
          }
          return;
        }
        if (tool === 'ei-matrix') {
          const seenSrc = new Set();
          for (const r of entry.rows) {
            const sid = r.toolLink && r.toolLink.sourceId ? String(r.toolLink.sourceId) : '';
            if (!sid || seenSrc.has(sid)) continue;
            seenSrc.add(sid);
            const ei = p.estimate && p.estimate.eiAnnexure;
            const col = ei && Array.isArray(ei.cols) ? ei.cols.find(c => c && String(c.id || '') === sid) : null;
            if (!col || (it.id && col.linkItemId !== it.id)) {
              entry.outOfSync = true;
              entry.syncReason = 'Unlinked or changed in EI Matrix';
              break;
            }
            if (r.toolLink && r.toolLink.sourceHash) {
              const liveHash = computeLiveToolHash(p, entry.scopeKey, tool, sid);
              if (liveHash === null || liveHash !== r.toolLink.sourceHash) {
                entry.outOfSync = true;
                entry.syncReason = 'EI Matrix modified — click to re-sync';
                break;
              }
            }
          }
          return;
        }
        if (tool === 'bbs-lumpsum' || tool === 'bbs-basic' || tool === 'bbs-studio') {
          for (const r of entry.rows) {
            if (r.toolLink && r.toolLink.sourceHash) {
              const liveHash = computeLiveToolHash(p, entry.scopeKey, tool, r.toolLink.sourceId || '');
              if (liveHash && liveHash !== r.toolLink.sourceHash) {
                entry.outOfSync = true;
                entry.syncReason = 'BBS modified — click to re-sync';
                break;
              }
            }
          }
          return;
        }
        if (tool === 'electrical-studio') {
          const seenSrc = new Set();
          for (const r of entry.rows) {
            const sid = r.toolLink && r.toolLink.sourceId ? String(r.toolLink.sourceId) : String(r.studioRowId || '');
            if (!sid || seenSrc.has(sid)) continue;
            seenSrc.add(sid);
            if (r.toolLink && r.toolLink.sourceHash) {
              const liveHash = computeLiveToolHash(p, entry.scopeKey, tool, sid);
              if (liveHash === null || liveHash !== r.toolLink.sourceHash) {
                entry.outOfSync = true;
                entry.syncReason = 'Electrical Studio modified — click to re-sync';
                break;
              }
            }
          }
        }
      });
    }

    return [...byTool.values()];
  }

  function handleToolBadgeClick(tool, scopeKey, kind, mi, si, ii) {
    if (!tool || !CM_TOOL_REGISTRY[tool]) return false;
    if (tool === 'earth' || tool === 'footing' || tool === 'pipe' || tool === 'struct' || tool === 'road') {
      if (typeof global.openMeasModal === 'function') {
        global.openMeasModal(kind || 'est', Number(mi) || 0, Number(si) || 0, Number(ii) || 0);
        return true;
      }
      return false;
    }
    return jumpToToolLink({ tool, scopeKey: scopeKey || 'estimate' });
  }

  function renderItemToolBadgesHtml(it, p, scopeKey, openCtx) {
    const summary = getItemToolSummary(it, p, scopeKey);
    if (!summary.length) return '';
    const ctx = openCtx || { kind: 'est', mi: 0, si: 0, ii: 0 };
    const kind = String(ctx.kind || 'est');
    const mi = Number(ctx.mi) || 0;
    const si = Number(ctx.si) || 0;
    const ii = Number(ctx.ii) || 0;
    const vis = summary.slice(0, 2);
    const extra = summary.length - vis.length;
    const pills = vis.map(s => {
      const m = s.meta;
      const tip = `${m.label} (${s.count} row${s.count === 1 ? '' : 's'}) • ${s.outOfSync ? (s.syncReason || 'Out of sync') : 'Synced — click to open'}`;
      return `<button type="button" class="cm-tool-badge${s.outOfSync ? ' is-oos' : ''}" data-tool="${_escHtml(s.tool)}" onclick="event.stopPropagation();window.handleToolBadgeClick('${_escJs(s.tool)}','${_escJs(s.scopeKey || scopeKey || 'estimate')}','${_escJs(kind)}',${mi},${si},${ii})" title="${_escHtml(tip)}"><span class="material-icons cm-tb-ic">${_escHtml(m.icon)}</span><span class="cm-tb-lbl">${_escHtml(m.shortLabel)}</span>${s.count > 1 ? `<span class="cm-tb-cnt">×${s.count}</span>` : ''}<span class="cm-tb-st" aria-hidden="true">${s.outOfSync ? '↻' : '✓'}</span></button>`;
    });
    if (extra > 0) {
      const moreTip = summary.slice(2).map(s => s.meta.label).join(', ') + ' — click to manage all linked tools';
      pills.push(`<button type="button" class="cm-tool-badge cm-tool-more" onclick="event.stopPropagation();if(typeof openMeasModal==='function')openMeasModal('${_escJs(kind)}',${mi},${si},${ii})" title="${_escHtml(moreTip)}">+${extra}</button>`);
    }
    return `<div class="cm-tool-badges">${pills.join('')}</div>`;
  }

  function unlinkToolRows(it, toolId) {
    if (!it || !Array.isArray(it.meas)) return 0;
    const before = it.meas.length;
    it.meas = it.meas.filter(m => {
      if (!isToolRow(m)) return true;
      if (!toolId) return false;
      return mapLegacyToolId(m) !== toolId;
    });
    return before - it.meas.length;
  }

  function cleanupDanglingToolRefs(p, deletedIds) {
    if (!p || !deletedIds) return 0;
    const idSet = deletedIds instanceof Set
      ? deletedIds
      : new Set(Array.isArray(deletedIds) ? deletedIds : [deletedIds]);
    idSet.delete('');
    idSet.delete(null);
    idSet.delete(undefined);
    if (!idSet.size) return 0;
    let cleaned = 0;

    // 1. EI Annexure Matrix columns
    const ei = p.estimate && p.estimate.eiAnnexure;
    if (ei && Array.isArray(ei.cols)) {
      ei.cols.forEach(c => {
        if (c && c.linkItemId && idSet.has(c.linkItemId)) {
          c.linkItemId = '';
          cleaned++;
        }
      });
    }

    // 2. BBS stores across Estimate & every Bill
    const cleanBbsStore = (store) => {
      if (!store || typeof store !== 'object') return;
      if (store.steelTargetId && idSet.has(store.steelTargetId)) {
        store.steelTargetId = '';
        cleaned++;
      }
      if (store.bbsStudio && store.bbsStudio.targetItemId && idSet.has(store.bbsStudio.targetItemId)) {
        store.bbsStudio.targetItemId = '';
        cleaned++;
      }
      if (Array.isArray(store.steelLumpsum)) {
        store.steelLumpsum.forEach(r => {
          if (r && r.concItemId && idSet.has(r.concItemId)) {
            r.concItemId = '';
            cleaned++;
          }
        });
      }
    };
    cleanBbsStore(p.estimate);
    const bills = Array.isArray(p.bills) && p.bills.length ? p.bills : (p.bill ? [p.bill] : []);
    bills.forEach(bl => {
      if (bl && bl.bbs) cleanBbsStore(bl.bbs);
    });

    // 3. Building Schedules targets across Estimate, DNIT, Variations & Bills
    const cleanSchedStore = (bs) => {
      if (!bs || !bs.targets || typeof bs.targets !== 'object') return;
      Object.keys(bs.targets).forEach(k => {
        if (bs.targets[k] && idSet.has(bs.targets[k])) {
          bs.targets[k] = '';
          cleaned++;
        }
      });
    };
    if (p.estimate && p.estimate.bldgSchedules) cleanSchedStore(p.estimate.bldgSchedules);
    if (p.dnit && p.dnit.bldgSchedules) cleanSchedStore(p.dnit.bldgSchedules);
    if (Array.isArray(p.variations)) p.variations.forEach(v => { if (v && v.bldgSchedules) cleanSchedStore(v.bldgSchedules); });
    bills.forEach(bl => { if (bl && bl.bldgSchedules) cleanSchedStore(bl.bldgSchedules); });

    return cleaned;
  }

  function jumpToToolLink(toolLinkOrRow, targetMeta) {
    const row = toolLinkOrRow && typeof toolLinkOrRow === 'object' ? toolLinkOrRow : null;
    if (!row) return false;
    const tl = row.toolLink || (row.tool ? row : null);
    const tool = (tl && tl.tool) || mapLegacyToolId(row);
    if (!tool || !CM_TOOL_REGISTRY[tool]) return false;
    const scopeKey = (tl && tl.scopeKey) || (targetMeta && targetMeta.scopeKey) || 'estimate';
    const measModal = document.getElementById('measModal');

    if (tool === 'ei-matrix') {
      if (measModal) measModal.classList.remove('open');
      const btn = document.getElementById('btnToolEi');
      if (btn) btn.click();
      return true;
    }
    if (tool === 'electrical-studio') {
      if (measModal) measModal.classList.remove('open');
      if (typeof global.openStudio === 'function') global.openStudio('electrical', scopeKey);
      return true;
    }
    if (tool === 'bbs-lumpsum' || tool === 'bbs-basic' || tool === 'bbs-studio') {
      if (measModal) measModal.classList.remove('open');
      const modeMap = { 'bbs-lumpsum': 'lumpsum', 'bbs-basic': 'basic', 'bbs-studio': 'advanced' };
      if (typeof global.openBbsForScope === 'function') global.openBbsForScope(scopeKey);
      if (typeof global.switchBbsMode === 'function') {
        setTimeout(() => global.switchBbsMode(modeMap[tool]), 40);
      }
      return true;
    }
    if (tool === 'finishes' || tool === 'dwv') {
      if (measModal) measModal.classList.remove('open');
      if (typeof global.openBldgSchedulesModal === 'function') global.openBldgSchedulesModal(scopeKey, tool);
      return true;
    }
    // Quick Engineering Tools (earth, footing, pipe, struct, road)
    if (typeof global.openToolsSuite === 'function') {
      const fromMeas = !!(measModal && measModal.classList.contains('open'));
      global.openToolsSuite(fromMeas, scopeKey, tool);
      const tsMeta = row.tsMeta || (tl && tl.params ? { tool, unit: tl.unit || 'metric', params: tl.params } : null);
      if (tsMeta && typeof global.loadTsMetaToForm === 'function') {
        setTimeout(() => global.loadTsMetaToForm(tsMeta), 60);
      }
      return true;
    }
    return false;
  }

  global.CM_TOOL_REGISTRY = CM_TOOL_REGISTRY;
  global.mapLegacyToolId = mapLegacyToolId;
  global.isToolRow = isToolRow;
  global.computeToolSourceHash = computeToolSourceHash;
  global.computeLiveToolHash = computeLiveToolHash;
  global.buildToolLink = buildToolLink;
  global.normalizeToolLink = normalizeToolLink;
  global.normalizeProjectToolLinks = normalizeProjectToolLinks;
  global.getItemToolSummary = getItemToolSummary;
  global.renderItemToolBadgesHtml = renderItemToolBadgesHtml;
  global.handleToolBadgeClick = handleToolBadgeClick;
  global.unlinkToolRows = unlinkToolRows;
  global.cleanupDanglingToolRefs = cleanupDanglingToolRefs;
  global.jumpToToolLink = jumpToToolLink;
})(typeof window !== 'undefined' ? window : globalThis);
