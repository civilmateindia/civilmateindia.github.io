// ============================================================================
// CivilMate India — Official HSR AOR (MFD/LFD Admin), AR/DAR Studio & Rate Library
// Depends on helpers/globals from webapp-core.js (esc, f2, f3, toast, sbClient, etc.)
// ============================================================================
(function () {
 'use strict';

 const r6 = n => Math.round((+n || 0) * 1e6) / 1e6;
 const r2n = n => Math.round((+n || 0) * 100) / 100;
 const normCode = c => String(c || '').trim().toUpperCase();
 const isLsCode = (code, unit) => /^LS\d*/i.test(String(code || '').trim()) || String(unit || '').trim().toUpperCase() === 'LS';

 const UNIT_CONV_PRESETS = [
  { from: 'tonne', label: 'Bag (50 kg) ×20', localUnit: 'Bag 50kg', factor: 20 },
  { from: 'tonne', label: 'Kg ×1000', localUnit: 'Kg', factor: 1000 },
  { from: 'mt', label: 'Kg ×1000', localUnit: 'Kg', factor: 1000 },
  { from: 'cum', label: 'Cft ×35.315', localUnit: 'Cft', factor: 35.315 },
  { from: 'sqm', label: 'Sqft ×10.764', localUnit: 'Sqft', factor: 10.764 },
  { from: 'quintal', label: 'Kg ×100', localUnit: 'Kg', factor: 100 },
  { from: '1000 nos', label: 'Per 1 No. ×1000', localUnit: 'No.', factor: 1000 },
  { from: '100 nos', label: 'Per 1 No. ×100', localUnit: 'No.', factor: 100 },
  { from: 'rmt', label: 'Rft ×3.281', localUnit: 'Rft', factor: 3.281 },
  { from: 'day', label: 'Shift ×1', localUnit: 'Day', factor: 1 }
 ];

 // ==========================================================================
 // 1. OFFICIAL HARYANA PWD AOR 2021 & CPWD DAR ENGINE + MFD/LFD DERIVATION
 // ==========================================================================
 window.calcOfficialAor = function calcOfficialAor(opts = {}) {
  const baseQty = Math.max(1e-9, +opts.baseQty || 1);
  const mode = opts.mode === 'cpwd' ? 'cpwd' : 'hsr2021';
  const exclNested = opts.exclNested !== false;
  const roundRupee = opts.roundRupee !== undefined ? !!opts.roundRupee : (mode === 'hsr2021');
  const includeLs = !!opts.includeLs;
  const skipZero = opts.skipZero !== false;

  const waterPct = opts.waterPct !== undefined ? +opts.waterPct : (mode === 'hsr2021' ? 0.5 : 1.0);
  const gstPct = opts.gstPct !== undefined ? +opts.gstPct : (mode === 'hsr2021' ? 13.7 : 0);
  const cpohPct = opts.cpohPct !== undefined ? +opts.cpohPct : (mode === 'hsr2021' ? 12.5 : 15.0);
  const cessPct = opts.cessPct !== undefined ? +opts.cessPct : 1.0;

  let matSum = 0, machSum = 0, labSum = 0, hsrSum = 0;
  const mfdMap = new Map(), lfdMap = new Map();

  (opts.rows || []).forEach(rw => {
   if (!rw) return;
   const kindRaw = String(rw.kind || 'Material').trim();
   const qty = +rw.qty || 0;
   const rate = +rw.rate || 0;
   const amt = qty * rate;
   const code = normCode(rw.code);
   const kLow = kindRaw.toLowerCase();

   if (kLow === 'hsr') {
    hsrSum += amt;
    return;
   }
   if (kLow === 'machinery') machSum += amt;
   else if (kLow === 'labour') labSum += amt;
   else matSum += amt;

   if (!code) return;
   if (skipZero && qty <= 0) return;
   if (!includeLs && isLsCode(code, rw.unit)) return;

   const factor = r6(qty / baseQty);
   if (factor <= 0) return;

   const isLabMach = kLow === 'labour' || kLow === 'machinery' || /^(LB|PM)\d/i.test(code);
   if (isLabMach) {
    const prev = lfdMap.get(code) || { resource_id: code, name: rw.name || code, unit: rw.unit || '', rate, kind: kLow === 'machinery' ? 'Machinery' : 'Labour', factor: 0 };
    prev.factor = r6(prev.factor + factor);
    lfdMap.set(code, prev);
   } else {
    const prev = mfdMap.get(code) || { resource_id: code, name: rw.name || code, unit: rw.unit || '', rate, kind: 'Material', factor: 0 };
    prev.factor = r6(prev.factor + factor);
    mfdMap.set(code, prev);
   }
  });

  const matUnit = matSum / baseQty;
  const machUnit = machSum / baseQty;
  const labUnit = labSum / baseQty;
  const A = hsrSum / baseQty;
  const W = matUnit + machUnit + labUnit + A;
  const baseAmt = b => (exclNested ? Math.max(0, b - A) : b);

  let X = W, Y = W, Z = W, waterAmt = 0, gstAmt = 0, cpohAmt = 0, cessAmt = 0, rawFinal = W;
  if (mode === 'hsr2021') {
   waterAmt = baseAmt(W) * (waterPct / 100);
   X = W + waterAmt;
   gstAmt = baseAmt(X) * (gstPct / 100);
   Y = X + gstAmt;
   cpohAmt = baseAmt(Y) * (cpohPct / 100);
   Z = Y + cpohAmt;
   cessAmt = baseAmt(Z) * (cessPct / 100);
   rawFinal = Z + cessAmt;
  } else {
   waterAmt = baseAmt(W) * (waterPct / 100);
   X = W + waterAmt;
   cpohAmt = baseAmt(X) * (cpohPct / 100);
   Y = X + cpohAmt;
   cessAmt = baseAmt(Y) * (cessPct / 100);
   Z = Y + cessAmt;
   gstAmt = baseAmt(Z) * (gstPct / 100);
   rawFinal = Z + gstAmt;
  }

  const finalRate = roundRupee ? Math.round(rawFinal) : r2n(rawFinal);
  return {
   mode, baseQty, exclNested, roundRupee,
   matSum, machSum, labSum, hsrSum,
   matUnit, machUnit, labUnit, A, W,
   waterPct, waterAmt, X,
   gstPct, gstAmt,
   cpohPct, cpohAmt,
   cessPct, cessAmt,
   Y, Z, rawFinal, finalRate,
   mfdRows: [...mfdMap.values()],
   lfdRows: [...lfdMap.values()]
  };
 };

 // ==========================================================================
 // 2. OFFICIAL HARYANA PWD AOR PDF TEXT PARSER (Complete AORs 2021 Format)
 // ==========================================================================
 window.parseOfficialAorText = function parseOfficialAorText(rawText, catalogMap) {
  const flat = String(rawText || '').replace(/\r/g, '\n').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const cat = catalogMap instanceof Map ? catalogMap : null;

  function parseSingleBlock(blockText, prefItemNo = '') {
   let itemNo = prefItemNo;
   if (!itemNo) {
    const cm = blockText.match(/(?:^|\s)(\d{1,2}\.\d+(?:\.\d+)*)\b/);
    if (cm) itemNo = cm[1];
   }

   // Detect Base Qty & Unit from "Detail(s) of cost for 10 sqm" / "for 1.00 cum" / "for per bag of 50 kg"
   let baseQty = 1, unit = '';
   const detMatch = blockText.match(/Details?\s+of\s+cost\s+for\s+(per\s+bag\s+of\s+\d+\s*kg|(?:each\s+)?([\d.,]+)\s*([A-Za-z.%]+))/i);
   if (detMatch) {
    if (detMatch[2]) {
     baseQty = parseFloat(detMatch[2].replace(/,/g, '')) || 1;
     unit = (detMatch[3] || '').trim();
    } else {
     baseQty = 1;
     unit = 'Bag';
    }
   }

   // Description before Detail(s) of cost (if pasted with full heading)
   let description = '';
   const detPos = blockText.search(/Details?\s+of\s+cost\s+for/i);
   if (detPos > 0) {
    let head = blockText.slice(0, detPos).replace(/^\s*\d{1,2}\.\d+(?:\.\d+)*\s*/, '').trim();
    head = head.replace(new RegExp(`\\s+${unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '').trim();
    if (head.length >= 6 && !/^(cum|sqm|rmt|each|nos\.?|per)$/i.test(head)) description = head;
   }

   // Official printed rate ("Rate per sqm 57" / "Rate for each 235" / "Say Rs. 3919")
   let officialRate = 0;
   const sayMatch = blockText.match(/(?:Rate\s+(?:per|for)\s+(?:\d+\s+)?[A-Za-z. ]{1,24}|Say\s+Rs\.?)\s+([\d,]+(?:\.\d+)?)/i);
   if (sayMatch) officialRate = parseFloat(sayMatch[1].replace(/,/g, '')) || 0;

   const pctMatch = (re, def) => { const m = blockText.match(re); return m ? (parseFloat(m[1]) || def) : def; };
   const waterPct = pctMatch(/Add\s+Water\s+charges\s+on\s+"?W"?\s+([\d.]+)\s*%/i, pctMatch(/Add\s+([\d.]+)\s*%\s*(?:for\s+)?water/i, 0.5));
   const gstPct = (() => {
    const m = blockText.match(/on\s+account\s+of\s+GST\s+on\s+"?X"?\s+([\d.]+)/i)
     || blockText.match(/(?:Add\s+|@?\s*)([\d.]+)\s*(?:multiplying\s+factor|%)\s*(?:on\s+account\s+of\s+)?GST/i);
    if (!m) return 13.7;
    const v = parseFloat(m[1]);
    return v > 0 && v < 1 ? r2n(v * 100) : (v || 13.7);
   })();
   const cpohPct = pctMatch(/Add\s+CP\s*&?\s*OH\s+on\s+"?Y"?\s+([\d.]+)\s*%/i, pctMatch(/Add\s+([\d.]+)\s*%\s*(?:Contractor|C\.?P\.?|CP\s*&?\s*OH)/i, 12.5));
   const cessPct = pctMatch(/Add\s+Labour\s+Cess\s+on\s+"?Z"?\s+([\d.]+)\s*%/i, pctMatch(/Add\s+([\d.]+)\s*%\s*(?:for\s+)?(?:Labour\s+)?Cess/i, 1.0));

   // Cut off summary cascade ("Add Water charges" / "Rate per") AFTER the "Detail of cost for" header
   const detEnd = detMatch ? (detMatch.index + detMatch[0].length) : 0;
   const sumPos = (() => {
    const tail = blockText.slice(detEnd);
    const m = tail.match(/Add\s+Water\s+charges|\bRate\s+(?:per|for)\b/i);
    return m ? detEnd + m.index : blockText.length;
   })();

   const secAnchors = [];
   const secRe = /\b(MATERIAL|MACHINERY|LABOUR)\b/g;
   let sm;
   while ((sm = secRe.exec(blockText)) !== null) {
    if (sm.index < sumPos) secAnchors.push({ pos: sm.index, sec: sm[1] });
   }
   const sectionAt = pos => {
    let cur = 'Material';
    for (const a of secAnchors) {
     if (a.pos <= pos) cur = a.sec === 'MACHINERY' ? 'Machinery' : (a.sec === 'LABOUR' ? 'Labour' : 'Material');
    }
    return cur;
   };

   const resRe = /\b((?:B|CA|LB|PM|LS)\d{2,5})\b/gi;
   const matches = [];
   let rm;
   while ((rm = resRe.exec(blockText)) !== null) {
    if (rm.index < sumPos) matches.push({ pos: rm.index, end: rm.index + rm[0].length, code: rm[1].toUpperCase() });
   }

   const rows = [];
   for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextPos = i + 1 < matches.length ? matches[i + 1].pos : sumPos;
    let seg = blockText.slice(cur.end, nextPos);
    const cutIdx = (() => {
     const i1 = seg.search(/\b(?:Material|Machinery|Labour)\s+cost\b|\bCost\s+(?:per|for)\b/i);
     const i2 = seg.search(/\b(?:MATERIAL|MACHINERY|LABOUR)\b/);
     if (i1 >= 0 && i2 >= 0) return Math.min(i1, i2);
     return i1 >= 0 ? i1 : i2;
    })();
    if (cutIdx >= 0) seg = seg.slice(0, cutIdx);
    seg = seg.trim();

    let kind = sectionAt(cur.pos);
    if (/^(LB)/i.test(cur.code)) kind = 'Labour';
    else if (/^(PM)/i.test(cur.code) && kind === 'Material') kind = 'Machinery';
    else if (/^(B|CA)/i.test(cur.code)) kind = 'Material';

    const catHit = cat ? cat.get(cur.code) : null;

    // Match explicit column sequence: "<name> <unitToken> <qty> <rate> <amount>"
    const colMatch = seg.match(/^(.+?)\s+(1000\s*Nos\.?|100\s*Nos\.?|per\s+bag|cum|sqm|rmt|kg|tonne|mt|quintal|day|hr|hrs|hour|hours|litre|ltr|nos\.?|no\.?|bag|bags|LS|each|km)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)(?:\s+([\d,]+(?:\.\d+)?))?/i);
    let name = catHit?.name || '', resUnit = catHit?.unit || '', qty = 0, rate = 0;
    if (colMatch) {
     if (!name || name.length < 3) name = colMatch[1].trim();
     resUnit = resUnit || colMatch[2].trim();
     qty = parseFloat(colMatch[3].replace(/,/g, '')) || 0;
     rate = parseFloat(colMatch[4].replace(/,/g, '')) || 0;
    } else {
     const nums = (seg.match(/(?<![A-Za-z0-9.])\d[\d,]*(?:\.\d+)?/g) || []).map(x => parseFloat(x.replace(/,/g, ''))).filter(x => !isNaN(x));
     if (nums.length >= 2) { qty = nums[0]; rate = nums[1]; }
     else if (nums.length === 1) {
      if (/^LS/i.test(cur.code)) { qty = nums[0]; rate = 1; resUnit = resUnit || 'LS'; }
      else { qty = nums[0]; rate = catHit?.rate || 0; }
     }
     if (!name) name = seg.replace(/[\d.,]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || cur.code;
    }

    if (!rate && catHit?.rate) rate = +catHit.rate || 0;
    rows.push({
     kind,
     code: cur.code,
     name: name.replace(/\s+/g, ' ').trim(),
     unit: resUnit || (kind === 'Labour' ? 'day' : (kind === 'Machinery' ? 'hr' : 'Unit')),
     qty,
     rate
    });
   }

   return { itemNo, description, unit, baseQty, officialRate, waterPct, gstPct, cpohPct, cessPct, rows };
  }

  // Detect multiple item blocks cleanly by anchoring on every "Detail(s) of cost for" header and finding its closest preceding HSR code
  const detHdrRe = /Details?\s+of\s+cost\s+for/gi;
  const starts = [];
  let dh;
  while ((dh = detHdrRe.exec(flat)) !== null) {
   const lookbackStart = Math.max(0, dh.index - 220);
   const pre = flat.slice(lookbackStart, dh.index);
   const codes = [...pre.matchAll(/(?:^|\s)([1-9]\d?\.\d+(?:\.\d+)*)(?!\s*%)\b/g)];
   const lastCode = codes.length ? codes[codes.length - 1] : null;
   if (lastCode) {
    starts.push({ pos: lookbackStart + lastCode.index, code: lastCode[1] });
   } else {
    starts.push({ pos: dh.index, code: '' });
   }
  }

  if (starts.length >= 1) {
   const blocks = starts.map((s, idx) => {
    const end = idx + 1 < starts.length ? starts[idx + 1].pos : flat.length;
    return parseSingleBlock(flat.slice(s.pos, end), s.code);
   }).filter(b => b.rows.length > 0);
   if (blocks.length) {
    return { ...blocks[0], allItems: blocks };
   }
  }

  // Fallback for single item snippet pasted without "Detail of cost for" header
  const single = parseSingleBlock(flat, '');
  return { ...single, allItems: single.rows.length ? [single] : [] };
 };

 // ==========================================================================
 // 3. SHARED SUPABASE RESOURCE CATALOG (MCD / LCD) & AOR SHEET HELPERS
 // ==========================================================================
 let RES_CATALOG = [];
 let RES_MAP = new Map();
 let RES_LOADED = false;
 let AOR_SHEETS_CACHE = [];

 async function ensureResCatalogLoaded(force = false) {
  if (RES_LOADED && !force && RES_CATALOG.length) return RES_CATALOG;
  if (!sbClient || !sbSession?.user) return RES_CATALOG;
  try {
   const [mRes, lRes] = await Promise.all([
    sbClient.from('mcd').select('*').limit(1500),
    sbClient.from('lcd').select('*').limit(1500)
   ]);
   const list = [], map = new Map();
   const push = (arr, kindDefault) => {
    (arr || []).forEach(r => {
     const code = normCode(r.Item_No || r.item_no || r.id || '');
     if (!code) return;
     const name = String(r.Item_Description || r.description || r.name || code).trim();
     const unit = String(r.Unit || r.unit || 'Unit').trim();
     const rate = +(r.Rate ?? r.rate ?? 0) || 0;
     const kind = kindDefault === 'Material' ? 'Material' : (/^PM/i.test(code) || /machin|mixer|roller|vibrator|crane|dozer|jcb|truck|pump/i.test(name) ? 'Machinery' : 'Labour');
     const obj = { code, name, unit, rate, kind };
     if (!map.has(code)) { map.set(code, obj); list.push(obj); }
    });
   };
   push(mRes.data, 'Material');
   push(lRes.data, 'Labour');
   RES_CATALOG = list;
   RES_MAP = map;
   RES_LOADED = true;
   window.RES_CATALOG_MAP = map;
  } catch (_) {}
  return RES_CATALOG;
 }

 function searchResCatalog(query, kindFilter = 'all') {
  const q = String(query || '').trim().toLowerCase();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  return RES_CATALOG.filter(r => {
   if (kindFilter === 'Material' && r.kind !== 'Material') return false;
   if (kindFilter === 'Labour' && r.kind === 'Material') return false;
   if (!terms.length) return true;
   const hay = `${r.code} ${r.name} ${r.unit}`.toLowerCase();
   return terms.every(t => hay.includes(t));
  }).slice(0, 30);
 }

 async function searchHsrItemsQuick(q) {
  const txt = String(q || '').trim();
  if (!sbClient || !txt) return [];
  try {
   const chMatch = txt.match(/^(\d{1,2})\./);
   const { data, error } = await sbClient.rpc('search_hsr_public_v2', {
    p_query: txt,
    p_chapters: chMatch ? [chMatch[1]] : null,
    p_sources: null,
    p_page: 1
   });
   if (error || !Array.isArray(data)) return [];
   const seen = new Set();
   return data.filter(x => {
    const k = normCode(x.item_no) + '|' + (x.source || '');
    if (seen.has(k)) return false;
    seen.add(k); return true;
   }).slice(0, 25);
  } catch (_) { return []; }
 }

 async function fetchHsrRecipeDetails(code) {
  const hCode = String(code || '').trim();
  if (!hCode || !sbClient || !sbSession?.user) return null;
  await ensureResCatalogLoaded();
  try {
   const [sheetRes, mfdRes, lfdRes] = await Promise.all([
    sbClient.from('hsr_aor_sheets').select('*').ilike('hsr_item_code', hCode).limit(1),
    sbClient.from('mfd').select('*').ilike('hsr_item_code', hCode).limit(100),
    sbClient.from('lfd').select('*').ilike('hsr_item_code', hCode).limit(100)
   ]);
   const sheet = !sheetRes.error && sheetRes.data && sheetRes.data[0] ? sheetRes.data[0] : null;
   const mfd = mfdRes.data || [];
   const lfd = lfdRes.data || [];

   if (sheet && Array.isArray(sheet.rows) && sheet.rows.length) {
    return {
     fromSheet: true,
     sheet,
     baseQty: +sheet.base_qty || 1,
     unit: sheet.unit || '',
     description: sheet.description || '',
     officialRate: +sheet.official_rate || 0,
     waterPct: +sheet.water_pct ?? 0.5,
     gstPct: +sheet.gst_pct ?? 13.7,
     cpohPct: +sheet.cpoh_pct ?? 12.5,
     cessPct: +sheet.cess_pct ?? 1.0,
     rows: sheet.rows.map(rw => {
      const rc = normCode(rw.code);
      const cat = RES_MAP.get(rc);
      return {
       kind: rw.kind || cat?.kind || 'Material',
       code: rc,
       name: rw.name || cat?.name || rc,
       unit: rw.unit || cat?.unit || 'Unit',
       qty: +rw.qty || 0,
       rate: rw.rate !== undefined ? (+rw.rate || 0) : (cat?.rate || 0),
       hsrRate: cat?.rate ?? (+rw.rate || 0)
      };
     }),
     mfdCount: mfd.length,
     lfdCount: lfd.length
    };
   }

   const rows = [];
   mfd.forEach(r => {
    const rid = normCode(r.material_id || r.res_id || '');
    if (!rid) return;
    const cat = RES_MAP.get(rid);
    rows.push({ kind: 'Material', code: rid, name: cat?.name || rid, unit: cat?.unit || 'Unit', qty: +r.factor || 0, rate: cat?.rate || 0, hsrRate: cat?.rate || 0 });
   });
   lfd.forEach(r => {
    const rid = normCode(r.labour_id || r.res_id || '');
    if (!rid) return;
    const cat = RES_MAP.get(rid);
    rows.push({ kind: cat?.kind === 'Machinery' || /^PM/i.test(rid) ? 'Machinery' : 'Labour', code: rid, name: cat?.name || rid, unit: cat?.unit || 'day', qty: +r.factor || 0, rate: cat?.rate || 0, hsrRate: cat?.rate || 0 });
   });
   return { fromSheet: false, sheet: null, baseQty: 1, unit: '', description: '', officialRate: 0, waterPct: 0.5, gstPct: 13.7, cpohPct: 12.5, cessPct: 1.0, rows, mfdCount: mfd.length, lfdCount: lfd.length };
  } catch (_) { return null; }
 }

 // Shared Autocomplete Dropdown Binder
 function bindResourceSearch(inputId, dropId, kindFilterFn, onPick) {
  const inp = $(inputId), drop = $(dropId);
  if (!inp || !drop || inp._aorBound) return;
  inp._aorBound = true;
  let timer = null;
  const show = () => {
   const kf = typeof kindFilterFn === 'function' ? kindFilterFn() : 'all';
   const hits = searchResCatalog(inp.value, kf);
   if (!hits.length) { drop.style.display = 'none'; return; }
   drop.innerHTML = hits.map((r, i) => `
    <div class="aor-ac-item" data-acidx="${i}">
     <div style="min-width:0; flex:1;">
      <span class="pill ${r.kind === 'Material' ? 'pill-blue' : (r.kind === 'Machinery' ? 'pill-amber' : 'pill-green')}" style="font-size:9.5px; padding:1px 6px; margin-right:5px;">${esc(r.code)}</span>
      <span style="font-weight:600; color:#0f172a;">${esc(r.name)}</span>
     </div>
     <div class="mono" style="white-space:nowrap; color:var(--primary); font-weight:700;">₹${f2(r.rate)} <span class="mu">/${esc(r.unit)}</span></div>
    </div>`).join('');
   drop.style.display = 'block';
   drop._hits = hits;
  };
  inp.addEventListener('input', async () => {
   await ensureResCatalogLoaded();
   clearTimeout(timer);
   timer = setTimeout(show, 80);
  });
  inp.addEventListener('focus', async () => {
   await ensureResCatalogLoaded();
   if (inp.value.trim().length >= 1) show();
  });
  drop.addEventListener('click', e => {
   const it = e.target.closest('[data-acidx]');
   if (!it || !drop._hits) return;
   const r = drop._hits[+it.dataset.acidx];
   if (r) onPick(r);
   drop.style.display = 'none';
   inp.value = '';
  });
  document.addEventListener('click', e => {
   if (e.target !== inp && !drop.contains(e.target)) drop.style.display = 'none';
  });
 }

 // ==========================================================================
 // 4. ADMIN CONSOLE: HSR AOR & MFD / LFD RECIPE STUDIO
 // ==========================================================================
 let admAorState = {
  code: '', desc: '', unit: 'Cum', officialRate: 0, baseQty: 1,
  waterPct: 0.5, gstPct: 13.7, cpohPct: 12.5, cessPct: 1.0,
  includeLs: false, existingMfd: 0, existingLfd: 0,
  rows: []
 };

 function renderAdmAorWorksheet() {
  const body = $('admAorRowsBody');
  if (!body) return;
  body.innerHTML = admAorState.rows.length ? admAorState.rows.map((rw, idx) => {
   const amt = (+rw.qty || 0) * (+rw.rate || 0);
   const lsSkip = !admAorState.includeLs && isLsCode(rw.code, rw.unit);
   return `<tr style="${lsSkip ? 'opacity:0.72;background:#f8fafc;' : ''}">
    <td><select data-aaorf="kind" data-aaori="${idx}" style="padding:2px 4px;font-size:11px;">${['Material', 'Machinery', 'Labour'].map(k => `<option ${rw.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></td>
    <td><input data-aaorf="code" data-aaori="${idx}" value="${esc(rw.code)}" placeholder="B0016" style="padding:2px 5px;font-size:11px;font-weight:700;text-transform:uppercase;"></td>
    <td><input data-aaorf="name" data-aaori="${idx}" value="${esc(rw.name)}" placeholder="Resource name" style="padding:2px 5px;font-size:11.5px;"></td>
    <td><input data-aaorf="unit" data-aaori="${idx}" value="${esc(rw.unit)}" placeholder="Unit" style="padding:2px 5px;font-size:11px;"></td>
    <td class="r"><input type="number" step="0.0001" data-aaorf="qty" data-aaori="${idx}" value="${rw.qty}" style="text-align:right;padding:2px 5px;font-size:11.5px;"></td>
    <td class="r"><input type="number" step="0.01" data-aaorf="rate" data-aaori="${idx}" value="${rw.rate}" style="text-align:right;padding:2px 5px;font-size:11.5px;"></td>
    <td class="r mono"><b>₹${f2(amt)}</b></td>
    <td><button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;" onclick="window._admAorDelRow(${idx})">×</button></td>
   </tr>`;
  }).join('') : '<tr><td colspan="8" class="c mu" style="padding:14px;">Search an HSR Item above, paste Official AOR text, or search MCD/LCD resources to build MFD &amp; LFD factors.</td></tr>';

  const calc = window.calcOfficialAor({
   mode: 'hsr2021', baseQty: admAorState.baseQty,
   waterPct: admAorState.waterPct, gstPct: admAorState.gstPct,
   cpohPct: admAorState.cpohPct, cessPct: admAorState.cessPct,
   includeLs: admAorState.includeLs, roundRupee: true, rows: admAorState.rows
  });

  // Official Rate Verification Banner
  const vb = $('admAorVerifyBar');
  if (vb) {
   const off = +admAorState.officialRate || 0;
   const diff = off > 0 ? (calc.finalRate - off) : 0;
   const matchBadge = off > 0
    ? (Math.abs(diff) <= 1
     ? `<span class="pill pill-green" style="font-weight:700;">✓ Matches Official HSR (Diff ₹${diff >= 0 ? '+' : ''}${diff})</span>`
     : `<span class="pill pill-amber" style="font-weight:700;">⚠ Diff vs Official ₹${f2(off)}: ${diff >= 0 ? '+' : ''}₹${f2(diff)}</span>`)
    : '<span class="pill pill-gray">Enter Official Rate above to verify</span>';

   vb.innerHTML = `<div style="padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:var(--surface-2);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
    <div class="mono" style="font-size:11.5px;line-height:1.55;">
     <span>Mat/Unit: <b>₹${f2(calc.matUnit)}</b> • Mach: <b>₹${f2(calc.machUnit)}</b> • Lab: <b>₹${f2(calc.labUnit)}</b> → <b>W = ₹${f2(calc.W)}</b></span><br>
     <span>+Water (${calc.waterPct}%): ₹${f2(calc.waterAmt)} → X=₹${f2(calc.X)} | +GST (${calc.gstPct}%): ₹${f2(calc.gstAmt)} → Y=₹${f2(calc.Y)} | +CP&amp;OH (${calc.cpohPct}%): ₹${f2(calc.cpohAmt)} → Z=₹${f2(calc.Z)} | +Cess (${calc.cessPct}%): ₹${f2(calc.cessAmt)}</span>
    </div>
    <div style="text-align:right;">
     <div style="font-size:18px;font-weight:800;color:var(--primary);font-family:'Roboto Mono',monospace;">Computed: ₹${f2(calc.finalRate)} <span class="mu" style="font-size:11px;">/ ${esc(admAorState.unit || 'Unit')}</span></div>
     <div style="margin-top:3px;">${matchBadge}</div>
    </div>
   </div>`;
  }

  // MFD & LFD Preview Tables
  if ($('admAorMfdCnt')) $('admAorMfdCnt').textContent = calc.mfdRows.length;
  if ($('admAorLfdCnt')) $('admAorLfdCnt').textContent = calc.lfdRows.length;

  const mkTbl = (arr, idCol) => arr.length
   ? `<table class="std" style="font-size:11px;"><thead><tr><th style="width:74px;">ID</th><th>Resource</th><th style="width:52px;">Unit</th><th class="r" style="width:82px;">Factor / 1</th></tr></thead><tbody>${arr.map(r => `<tr><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td>${esc(r.unit)}</td><td class="r mono" style="color:var(--primary);font-weight:700;">${r.factor}</td></tr>`).join('')}</tbody></table>`
   : `<div class="mu c" style="padding:12px;font-size:11.5px;">No ${idCol} rows derived.</div>`;

  if ($('admAorMfdPreview')) $('admAorMfdPreview').innerHTML = mkTbl(calc.mfdRows, 'MFD');
  if ($('admAorLfdPreview')) $('admAorLfdPreview').innerHTML = mkTbl(calc.lfdRows, 'LFD');
 }

 window._admAorDelRow = idx => { admAorState.rows.splice(idx, 1); renderAdmAorWorksheet(); };

 function syncAdmAorInputsFromState() {
  if ($('admAorItemCode')) $('admAorItemCode').value = admAorState.code;
  if ($('admAorUnit')) $('admAorUnit').value = admAorState.unit;
  if ($('admAorOfficialRate')) $('admAorOfficialRate').value = admAorState.officialRate || '';
  if ($('admAorItemDesc')) $('admAorItemDesc').textContent = admAorState.desc || '';
  if ($('admAorBaseQty')) $('admAorBaseQty').value = admAorState.baseQty;
  if ($('admAorWater')) $('admAorWater').value = admAorState.waterPct;
  if ($('admAorGst')) $('admAorGst').value = admAorState.gstPct;
  if ($('admAorCpoh')) $('admAorCpoh').value = admAorState.cpohPct;
  if ($('admAorCess')) $('admAorCess').value = admAorState.cessPct;
  if ($('admAorIncludeLs')) $('admAorIncludeLs').checked = admAorState.includeLs;
  if ($('admAorHsrRatePill')) {
   $('admAorHsrRatePill').textContent = admAorState.officialRate ? `HSR Official: ₹${f2(admAorState.officialRate)} / ${admAorState.unit || 'Unit'}` : (admAorState.code ? `Code: ${admAorState.code}` : 'No HSR item loaded');
   $('admAorHsrRatePill').className = `pill ${admAorState.officialRate ? 'pill-blue' : 'pill-gray'}`;
  }
  if ($('admAorExistingPill')) {
   $('admAorExistingPill').textContent = `Cloud MFD: ${admAorState.existingMfd} • LFD: ${admAorState.existingLfd}`;
   $('admAorExistingPill').className = `pill ${(admAorState.existingMfd || admAorState.existingLfd) ? 'pill-green' : 'pill-gray'}`;
  }
 }

 async function admLoadHsrCodeForAor(code, itemObj = null) {
  const c = String(code || '').trim();
  if (!c) return;
  await ensureResCatalogLoaded();
  admAorState.code = c;
  if (itemObj) {
   admAorState.desc = itemObj.description || '';
   admAorState.unit = itemObj.unit || 'Unit';
   admAorState.officialRate = +itemObj.through_rate || +itemObj.rate || 0;
  } else {
   const hits = await searchHsrItemsQuick(c);
   const exact = hits.find(x => String(x.item_no).toLowerCase() === c.toLowerCase()) || hits[0];
   if (exact) {
    admAorState.desc = exact.description || '';
    admAorState.unit = exact.unit || 'Unit';
    admAorState.officialRate = +exact.through_rate || +exact.rate || 0;
   }
  }
  const det = await fetchHsrRecipeDetails(c);
  if (det) {
   admAorState.existingMfd = det.mfdCount;
   admAorState.existingLfd = det.lfdCount;
   if (det.rows.length) {
    admAorState.baseQty = det.baseQty || 1;
    admAorState.waterPct = det.waterPct ?? 0.5;
    admAorState.gstPct = det.gstPct ?? 13.7;
    admAorState.cpohPct = det.cpohPct ?? 12.5;
    admAorState.cessPct = det.cessPct ?? 1.0;
    admAorState.rows = det.rows;
    toast(det.fromSheet ? `Loaded saved AOR sheet for ${c}` : `Loaded ${det.rows.length} existing MFD/LFD rows for ${c}`);
   }
  }
  syncAdmAorInputsFromState();
  renderAdmAorWorksheet();
 }

 async function loadSavedAdmAorList() {
  if (!sbClient || !sbSession?.user) return;
  try {
   const { data, error } = await sbClient.from('hsr_aor_sheets').select('hsr_item_code,description,unit,base_qty,mfd_count,lfd_count,computed_rate,official_rate,updated_at').order('updated_at', { ascending: false }).limit(200);
   if (error) {
    if ($('admAorSqlNotice')) {
     $('admAorSqlNotice').style.display = 'block';
     $('admAorSqlNotice').innerHTML = `<div style="padding:8px 12px;border:1px solid #fde68a;background:#fffbeb;border-radius:8px;font-size:12px;color:#92400e;">Optional <code>hsr_aor_sheets</code> table not yet created — MFD &amp; LFD saves still work if RLS allows Admin write, or run <b>Copy SQL Schema</b> in Supabase SQL Editor.</div>`;
    }
    return;
   }
   if ($('admAorSqlNotice')) $('admAorSqlNotice').style.display = 'none';
   AOR_SHEETS_CACHE = data || [];
   if ($('admAorSavedCnt')) $('admAorSavedCnt').textContent = AOR_SHEETS_CACHE.length;
   if ($('admAorSavedDrawer')) {
    $('admAorSavedDrawer').innerHTML = AOR_SHEETS_CACHE.length
     ? AOR_SHEETS_CACHE.map(s => `<div class="aor-ac-item" onclick="window._admPickSavedAor('${esc(s.hsr_item_code).replace(/'/g, "\\'")}')"><div><b>${esc(s.hsr_item_code)}</b> <span class="mu">(${esc(s.unit)}, Base ${s.base_qty})</span> — ${esc((s.description || '').slice(0, 75))}</div><div class="mono" style="white-space:nowrap;">₹${f2(s.computed_rate)} • M:${s.mfd_count}/L:${s.lfd_count}</div></div>`).join('')
     : '<div class="mu c" style="padding:8px;font-size:11.5px;">No saved AOR sheets yet.</div>';
   }
  } catch (_) {}
 }
 window._admPickSavedAor = code => {
  if ($('admAorSavedDrawer')) $('admAorSavedDrawer').style.display = 'none';
  admLoadHsrCodeForAor(code);
 };

 function buildAdmAorSql(code, mfdRows, lfdRows) {
  const escSql = s => String(s || '').replace(/'/g, "''");
  const lines = [
   `DELETE FROM public.mfd WHERE lower(hsr_item_code) = lower('${escSql(code)}');`,
   `DELETE FROM public.lfd WHERE lower(hsr_item_code) = lower('${escSql(code)}');`
  ];
  mfdRows.forEach(r => lines.push(`INSERT INTO public.mfd (hsr_item_code, material_id, factor) VALUES ('${escSql(code)}', '${escSql(r.resource_id)}', ${r.factor});`));
  lfdRows.forEach(r => lines.push(`INSERT INTO public.lfd (hsr_item_code, labour_id, factor) VALUES ('${escSql(code)}', '${escSql(r.resource_id)}', ${r.factor});`));
  return lines.join('\n');
 }

 function bindAdmAorEvents() {
  if (bindAdmAorEvents._done) return;
  bindAdmAorEvents._done = true;

  // HSR autocomplete
  const hInp = $('admAorHsrSearch'), hDrop = $('admAorHsrDrop');
  if (hInp && hDrop) {
   let t = null;
   hInp.addEventListener('input', () => {
    clearTimeout(t);
    const q = hInp.value.trim();
    if (!q) { hDrop.style.display = 'none'; return; }
    t = setTimeout(async () => {
     const hits = await searchHsrItemsQuick(q);
     if (!hits.length) { hDrop.style.display = 'none'; return; }
     hDrop._hits = hits;
     hDrop.innerHTML = hits.map((x, i) => `<div class="aor-ac-item" data-hidx="${i}"><div style="min-width:0;flex:1;"><b>${esc(x.item_no)}</b> <span class="pill pill-gray" style="font-size:9.5px;padding:0 5px;">${esc(x.source || 'HSR')}</span> ${esc(String(x.description || '').slice(0, 90))}</div><div class="mono" style="white-space:nowrap;">₹${f2(x.through_rate || x.rate || 0)}/${esc(x.unit)}</div></div>`).join('');
     hDrop.style.display = 'block';
    }, 220);
   });
   hDrop.addEventListener('click', e => {
    const it = e.target.closest('[data-hidx]');
    if (!it || !hDrop._hits) return;
    const h = hDrop._hits[+it.dataset.hidx];
    hDrop.style.display = 'none'; hInp.value = '';
    if (h) admLoadHsrCodeForAor(h.item_no, h);
   });
   document.addEventListener('click', e => { if (e.target !== hInp && !hDrop.contains(e.target)) hDrop.style.display = 'none'; });
  }

  // Resource picker
  bindResourceSearch('admAorResSearch', 'admAorResDrop', () => 'all', r => {
   admAorState.rows.push({ kind: r.kind, code: r.code, name: r.name, unit: r.unit, qty: 1, rate: r.rate });
   renderAdmAorWorksheet();
  });

  $('admAorRowsBody')?.addEventListener('input', e => {
   const t = e.target; if (t.dataset.aaori === undefined) return;
   const rw = admAorState.rows[+t.dataset.aaori]; if (!rw) return;
   rw[t.dataset.aaorf] = t.type === 'number' ? (+t.value || 0) : t.value;
   renderAdmAorWorksheet();
  });

  [['admAorItemCode', 'code'], ['admAorUnit', 'unit'], ['admAorOfficialRate', 'officialRate'], ['admAorBaseQty', 'baseQty'], ['admAorWater', 'waterPct'], ['admAorGst', 'gstPct'], ['admAorCpoh', 'cpohPct'], ['admAorCess', 'cessPct']].forEach(([id, k]) => {
   $(id)?.addEventListener('input', () => {
    admAorState[k] = $(id).type === 'number' ? (+$(id).value || 0) : $(id).value;
    renderAdmAorWorksheet();
   });
  });
  $('admAorIncludeLs')?.addEventListener('change', e => { admAorState.includeLs = e.target.checked; renderAdmAorWorksheet(); });

  $('btnAdmAorLoadExisting')?.addEventListener('click', () => admLoadHsrCodeForAor($('admAorItemCode')?.value));
  $('btnAdmAorBrowseSaved')?.addEventListener('click', () => {
   const d = $('admAorSavedDrawer'); if (d) d.style.display = d.style.display === 'none' ? 'block' : 'none';
  });
  $('btnAdmAorAddRow')?.addEventListener('click', () => {
   admAorState.rows.push({ kind: 'Material', code: '', name: 'Resource Item', unit: 'Unit', qty: 1, rate: 0 });
   renderAdmAorWorksheet();
  });
  $('btnAdmAorClearRows')?.addEventListener('click', () => { admAorState.rows = []; renderAdmAorWorksheet(); });

  $('btnAdmAorParse')?.addEventListener('click', async () => {
   const raw = $('admAorPaste')?.value || '';
   if (!raw.trim()) { toast('Paste Official AOR text first'); return; }
   await ensureResCatalogLoaded();
   const parsed = window.parseOfficialAorText(raw, RES_MAP);
   if (!parsed.rows.length) { toast('Could not detect B/CA/LB/PM/LS resource rows in pasted text'); return; }
   if (parsed.itemNo && !admAorState.code) admAorState.code = parsed.itemNo;
   if (parsed.description && !admAorState.desc) admAorState.desc = parsed.description;
   if (parsed.unit) admAorState.unit = parsed.unit;
   if (parsed.baseQty) admAorState.baseQty = parsed.baseQty;
   if (parsed.officialRate) admAorState.officialRate = parsed.officialRate;
   admAorState.waterPct = parsed.waterPct;
   admAorState.gstPct = parsed.gstPct;
   admAorState.cpohPct = parsed.cpohPct;
   admAorState.cessPct = parsed.cessPct;
   admAorState.rows = parsed.rows;
   syncAdmAorInputsFromState();
   renderAdmAorWorksheet();
   toast(`Parsed ${parsed.rows.length} rows (Base Qty: ${parsed.baseQty}${parsed.officialRate ? `, Official ₹${parsed.officialRate}` : ''})!`);
  });

  $('btnAdmAorExpand')?.addEventListener('click', async () => {
   const ref = $('admAorRefCode')?.value.trim();
   const mult = +($('admAorRefMult')?.value || 1) || 1;
   if (!ref) { toast('Enter a source HSR code to expand'); return; }
   const det = await fetchHsrRecipeDetails(ref);
   if (!det || !det.rows.length) { toast(`No saved AOR / MFD / LFD rows found for ${ref}`); return; }
   const scale = (admAorState.baseQty || 1) * mult / (det.baseQty || 1);
   det.rows.forEach(r => admAorState.rows.push({ ...r, qty: r6(r.qty * scale) }));
   renderAdmAorWorksheet();
   toast(`Expanded ${det.rows.length} row(s) from ${ref} (×${mult})`);
  });

  $('btnAdmAorCopySql')?.addEventListener('click', () => {
   const code = ($('admAorItemCode')?.value || admAorState.code || '').trim();
   if (!code) { toast('Enter HSR Item Code first'); return; }
   const calc = window.calcOfficialAor({ ...admAorState, mode: 'hsr2021' });
   navigator.clipboard?.writeText(buildAdmAorSql(code, calc.mfdRows, calc.lfdRows));
   toast('Copied SQL INSERT statements for MFD & LFD!');
  });

  $('btnAdmCopyAorSql')?.addEventListener('click', async () => {
   try {
    const res = await fetch('supabase_aor_ratelib.sql');
    const txt = await res.text();
    navigator.clipboard?.writeText(txt);
    toast('Copied supabase_aor_ratelib.sql to clipboard!');
   } catch (_) { toast('Open supabase_aor_ratelib.sql in workspace and run in Supabase SQL Editor.'); }
  });

  $('btnAdmAorSendAr')?.addEventListener('click', () => {
   loadSheetIntoArStudio({
    code: admAorState.code ? `AR-${admAorState.code}` : '',
    desc: admAorState.desc,
    unit: admAorState.unit,
    baseQty: admAorState.baseQty,
    hsrRef: admAorState.code,
    mode: 'hsr2021',
    waterPct: admAorState.waterPct, gstPct: admAorState.gstPct, cpohPct: admAorState.cpohPct, cessPct: admAorState.cessPct,
    rows: JSON.parse(JSON.stringify(admAorState.rows))
   });
   switchView('ar-studio');
  });

  $('btnAdmAorSave')?.addEventListener('click', async () => {
   if (!sbClient || !sbSession?.user) { toast('Sign in as Admin first'); return; }
   const code = ($('admAorItemCode')?.value || admAorState.code || '').trim();
   if (!code) { toast('Enter HSR Item Code first'); return; }
   const calc = window.calcOfficialAor({ ...admAorState, mode: 'hsr2021', roundRupee: true });
   if (!calc.mfdRows.length && !calc.lfdRows.length) { toast('Add at least one MCD/LCD resource row with qty > 0'); return; }

   const btn = $('btnAdmAorSave'), old = btn.innerHTML;
   btn.disabled = true; btn.textContent = 'Saving...';
   try {
    await Promise.all([
     sbClient.from('mfd').delete().ilike('hsr_item_code', code),
     sbClient.from('lfd').delete().ilike('hsr_item_code', code)
    ]);
    if (calc.mfdRows.length) {
     const { error: mErr } = await sbClient.from('mfd').insert(calc.mfdRows.map(r => ({ hsr_item_code: code, material_id: r.resource_id, factor: r.factor })));
     if (mErr) throw mErr;
    }
    if (calc.lfdRows.length) {
     const { error: lErr } = await sbClient.from('lfd').insert(calc.lfdRows.map(r => ({ hsr_item_code: code, labour_id: r.resource_id, factor: r.factor })));
     if (lErr) throw lErr;
    }
    try {
     await sbClient.from('hsr_aor_sheets').upsert({
      hsr_item_code: code,
      description: admAorState.desc || '',
      unit: admAorState.unit || '',
      base_qty: +admAorState.baseQty || 1,
      formula_mode: 'hsr2021',
      water_pct: +admAorState.waterPct || 0.5,
      gst_pct: +admAorState.gstPct || 13.7,
      cpoh_pct: +admAorState.cpohPct || 12.5,
      cess_pct: +admAorState.cessPct || 1.0,
      rows: admAorState.rows,
      mfd_count: calc.mfdRows.length,
      lfd_count: calc.lfdRows.length,
      computed_rate: calc.finalRate,
      official_rate: +admAorState.officialRate || 0,
      updated_by: sbSession.user.email || '',
      updated_at: new Date().toISOString()
     }, { onConflict: 'hsr_item_code' });
    } catch (_) {}
    admAorState.existingMfd = calc.mfdRows.length;
    admAorState.existingLfd = calc.lfdRows.length;
    syncAdmAorInputsFromState();
    await loadSavedAdmAorList();
    toast(`Saved ${calc.mfdRows.length} MFD & ${calc.lfdRows.length} LFD factors for ${code}!`);
   } catch (err) {
    toast('Supabase save failed (run supabase_aor_ratelib.sql for Admin RLS): ' + (err.message || 'Error'));
   } finally { btn.disabled = false; btn.innerHTML = old; }
  });
 }

 window.loadAdmAorStudio = async function loadAdmAorStudio(silent = false) {
  bindAdmAorEvents();
  await ensureResCatalogLoaded();
  await loadSavedAdmAorList();
  if (!silent) { syncAdmAorInputsFromState(); renderAdmAorWorksheet(); }
 };

 // ==========================================================================
 // 5. LOCAL RATE LIBRARY V2 (FULL-CANVAS + BACKWARDS-COMPATIBLE V1 SYNC)
 // ==========================================================================
 let activeRl2Id = '';
 let activeRl2Tab = 'mcd_lcd';

 function loadV1Safe(fnName) {
  try { return typeof window[fnName] === 'function' ? window[fnName]() : {}; } catch (_) { return {}; }
 }

 window.getRateLibrariesV2 = function getRateLibrariesV2() {
  const uid = sbSession?.user?.id;
  const k = uid ? uKey('cm_rate_libs_v2', uid) : 'cm_rate_libs_v2';
  let list = [];
  try { list = JSON.parse(localStorage.getItem(k) || '[]'); } catch (_) { list = []; }
  if (!Array.isArray(list) || !list.length) {
   if (Array.isArray(PREFS.rateLibrariesV2) && PREFS.rateLibrariesV2.length) {
    list = JSON.parse(JSON.stringify(PREFS.rateLibrariesV2));
   } else {
    // Auto-migrate existing V1 libraries seamlessly without losing anything
    const v1Ns = loadV1Safe('getRateLibraries');
    const v1Res = loadV1Safe('getResOverrideLibs');
    const names = new Set([...Object.keys(v1Ns || {}), ...Object.keys(v1Res || {})]);
    list = [...names].map((nm, idx) => ({
     id: 'rl_' + (Date.now() + idx),
     name: nm,
     district: PREFS.district || '',
     block: '',
     areaType: PREFS.area || 'rural',
     dept: PREFS.dept || 'Haryana PWD (B&R)',
     gstMode: 'excl',
     effectiveDate: new Date().toISOString().slice(0, 10),
     remarks: '',
     mcdLcdRates: (v1Res && v1Res[nm] && typeof v1Res[nm] === 'object') ? v1Res[nm] : {},
     nsItems: Array.isArray(v1Ns?.[nm]) ? v1Ns[nm] : [],
     updatedAt: new Date().toISOString()
    }));
   }
   if (list.length) try { localStorage.setItem(k, JSON.stringify(list)); } catch (_) {}
  }
  return list;
 };

 window.saveRateLibrariesV2 = function saveRateLibrariesV2(list) {
  const clean = Array.isArray(list) ? list : [];
  const uid = sbSession?.user?.id;
  const k = uid ? uKey('cm_rate_libs_v2', uid) : 'cm_rate_libs_v2';
  try { localStorage.setItem(k, JSON.stringify(clean)); } catch (_) {}

  // Backwards-compatible dual sync to V1 stores used by Reports & Marketplace
  const v1Ns = {}, v1Res = {};
  clean.forEach(lib => {
   if (!lib || !lib.name) return;
   if (Array.isArray(lib.nsItems) && lib.nsItems.length) v1Ns[lib.name] = lib.nsItems;
   if (lib.mcdLcdRates && Object.keys(lib.mcdLcdRates).length) v1Res[lib.name] = lib.mcdLcdRates;
  });
  if (typeof saveRateLibraries === 'function') saveRateLibraries(v1Ns);
  if (typeof saveResOverrideLibs === 'function') saveResOverrideLibs(v1Res);

  if (typeof PREFS === 'object') {
   PREFS.rateLibrariesV2 = clean;
   if (sbClient && sbSession?.user) {
    sbClient.rpc('save_rce_preferences', { p_prefs: PREFS }).catch(() => {});
   }
  }
 };

 function syncActiveRateLibCloud(lib) {
  if (!sbClient || !sbSession?.user?.id || !lib) return;
  sbClient.from('user_rate_libraries').upsert({
   id: lib.id,
   user_id: sbSession.user.id,
   name: lib.name,
   district: lib.district || '',
   block_tehsil: lib.block || '',
   area_type: lib.areaType || 'rural',
   dept: lib.dept || '',
   gst_mode: lib.gstMode || 'excl',
   effective_date: lib.effectiveDate || '',
   remarks: lib.remarks || '',
   mcd_lcd_rates: lib.mcdLcdRates || {},
   ns_items: lib.nsItems || [],
   updated_at: new Date().toISOString()
  }, { onConflict: 'user_id,id' }).then(() => {
   if ($('rl2SyncStatus')) $('rl2SyncStatus').textContent = 'Synced to Cloud';
  }).catch(() => {});
 }

 function effHsrRateOfOverride(ov, hsrRate) {
  const fac = +ov?.factor || 1;
  const hasLoc = ov?.localRate !== '' && ov?.localRate !== undefined && !isNaN(+ov.localRate);
  if (!hasLoc) return +hsrRate || 0;
  return r2n((+ov.localRate) * fac);
 }

 function convChipsForUnit(unit, rid) {
  const uLow = String(unit || '').toLowerCase();
  const hits = UNIT_CONV_PRESETS.filter(p => uLow.includes(p.from));
  if (!hits.length) return '';
  return `<div class="rl2-conv-chips">${hits.map(p => `<button type="button" class="rl2-conv-chip" onclick="window._rl2SetPreset('${esc(rid)}','${esc(p.localUnit)}',${p.factor})">${esc(p.label)}</button>`).join('')}</div>`;
 }

 window._rl2SetPreset = (rid, localUnit, factor) => {
  const libs = window.getRateLibrariesV2();
  const lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
  lib.mcdLcdRates = lib.mcdLcdRates || {};
  lib.mcdLcdRates[rid] = { ...(lib.mcdLcdRates[rid] || {}), localUnit, factor };
  window.saveRateLibrariesV2(libs);
  syncActiveRateLibCloud(lib);
  renderRateLibCanvas();
 };

 function renderRateLibList() {
  const libs = window.getRateLibrariesV2();
  const q = ($('rl2Search')?.value || '').trim().toLowerCase();
  const filtered = libs.filter(l => !q || `${l.name} ${l.district} ${l.block} ${l.dept}`.toLowerCase().includes(q));
  if (!activeRl2Id || !libs.some(x => x.id === activeRl2Id)) activeRl2Id = libs[0]?.id || '';
  if (!$('rl2List')) return;
  $('rl2List').innerHTML = filtered.length ? filtered.map(l => {
   const mCnt = Object.keys(l.mcdLcdRates || {}).length;
   const nCnt = (l.nsItems || []).length;
   const meta = [l.district, l.block].filter(Boolean).join(' • ') || 'General';
   return `<button type="button" class="rl2-lib-btn ${l.id === activeRl2Id ? 'on' : ''}" onclick="window._rl2Select('${esc(l.id)}')">
    <div style="font-weight:700;font-size:12.5px;color:#0f172a;">${esc(l.name)}</div>
    <div class="mu" style="font-size:11px;margin-top:2px;">${esc(meta)} • ${esc(l.effectiveDate || '—')}</div>
    <div style="display:flex;gap:5px;margin-top:5px;">
     <span class="pill pill-blue" style="font-size:9.5px;padding:1px 6px;">${mCnt} MCD/LCD</span>
     <span class="pill pill-green" style="font-size:9.5px;padding:1px 6px;">${nCnt} NS/AR</span>
    </div>
   </button>`;
  }).join('') : `<div class="mu c" style="padding:14px;font-size:12px;">No libraries yet. Click <b>+ New</b> above.</div>`;
 }

 window._rl2Select = id => { activeRl2Id = id; renderRateLibList(); renderRateLibCanvas(); };

 function renderRateLibCanvas() {
  const libs = window.getRateLibrariesV2();
  const lib = libs.find(x => x.id === activeRl2Id);
  if (!lib) {
   if ($('rl2EditorWrap')) $('rl2EditorWrap').style.display = 'none';
   if ($('rl2EmptyWrap')) {
    $('rl2EmptyWrap').style.display = 'block';
    $('rl2EmptyWrap').innerHTML = typeof renderEmptyState === 'function'
     ? renderEmptyState({ icon: 'library_books', title: 'Create Your District / Division Rate Library', subtitle: 'Maintain local market rates for Cement, Steel, Aggregate, Bricks & Labour with custom unit conversions (e.g. Tonne → Bag 50kg) and custom NS/AR items.', ctaLabel: '+ Create Rate Library', ctaOnclick: "$('btnRl2New').click()" })
     : '<div class="mu c" style="padding:24px;">Create a Rate Library to begin.</div>';
   }
   return;
  }
  if ($('rl2EmptyWrap')) $('rl2EmptyWrap').style.display = 'none';
  if ($('rl2EditorWrap')) $('rl2EditorWrap').style.display = 'block';

  $('rl2Name').value = lib.name || '';
  $('rl2District').value = lib.district || '';
  $('rl2Block').value = lib.block || '';
  $('rl2Area').value = lib.areaType || 'rural';
  $('rl2Dept').value = lib.dept || '';
  $('rl2Date').value = lib.effectiveDate || '';
  $('rl2GstMode').value = lib.gstMode || 'excl';
  $('rl2Remarks').value = lib.remarks || '';

  const resEntries = Object.entries(lib.mcdLcdRates || {});
  const nsItems = lib.nsItems || [];
  if ($('rl2ResCnt')) $('rl2ResCnt').textContent = resEntries.length;
  if ($('rl2NsCnt')) $('rl2NsCnt').textContent = nsItems.length;

  $('rl2TabBar')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.rltab === activeRl2Tab));
  if ($('rl2-pane-mcd_lcd')) $('rl2-pane-mcd_lcd').style.display = activeRl2Tab === 'mcd_lcd' ? 'block' : 'none';
  if ($('rl2-pane-ns')) $('rl2-pane-ns').style.display = activeRl2Tab === 'ns' ? 'block' : 'none';

  // Tab 1: MCD/LCD Resource Market Rates
  if ($('rl2ResBody')) {
   $('rl2ResBody').innerHTML = resEntries.length ? resEntries.map(([rid, ov]) => {
    const cat = RES_MAP.get(normCode(rid)) || { code: rid, name: ov.name || rid, unit: ov.hsrUnit || 'Unit', rate: +ov.hsrRate || 0, kind: ov.kind || 'Material' };
    const hsrRate = +(ov.hsrRate ?? cat.rate) || 0;
    const hsrUnit = ov.hsrUnit || cat.unit || 'Unit';
    const lUnit = ov.localUnit ?? '';
    const fac = ov.factor ?? '';
    const lRate = ov.localRate ?? '';
    const eff = effHsrRateOfOverride(ov, hsrRate);
    const pct = (lRate !== '' && hsrRate > 0) ? (((eff - hsrRate) / hsrRate) * 100) : 0;
    const pctHtml = (lRate !== '' && hsrRate > 0)
     ? `<span style="font-weight:700;color:${pct > 0.1 ? '#c5221f' : (pct < -0.1 ? '#137333' : '#64748b')};">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</span>`
     : '<span class="mu">—</span>';

    return `<tr>
     <td>
      <span class="pill ${cat.kind === 'Material' ? 'pill-blue' : 'pill-green'}" style="font-size:9.5px;padding:1px 5px;margin-right:4px;">${esc(rid)}</span>
      <span style="font-weight:600;font-size:12px;">${esc(ov.name || cat.name)}</span>
     </td>
     <td class="mono" style="font-size:11px;">${esc(hsrUnit)}<br><b>₹${f2(hsrRate)}</b></td>
     <td>
      <input data-rlres="${esc(rid)}" data-rlf="localUnit" value="${esc(lUnit)}" placeholder="${esc(hsrUnit)}" style="width:100%;padding:2px 5px;font-size:11.5px;">
      ${convChipsForUnit(hsrUnit, rid)}
     </td>
     <td class="r"><input type="number" step="0.001" data-rlres="${esc(rid)}" data-rlf="factor" value="${esc(fac)}" placeholder="1" style="text-align:right;padding:2px 5px;font-size:11.5px;"></td>
     <td class="r"><input type="number" step="0.01" data-rlres="${esc(rid)}" data-rlf="localRate" value="${esc(lRate)}" placeholder="${f2(hsrRate / (+fac || 1))}" style="text-align:right;padding:2px 5px;font-size:11.5px;font-weight:700;"></td>
     <td class="r mono"><b>₹${f2(eff)}</b></td>
     <td class="r mono">${pctHtml}</td>
     <td><input data-rlres="${esc(rid)}" data-rlf="brand" value="${esc(ov.brand || '')}" placeholder="Brand / Supplier" style="padding:2px 5px;font-size:11px;margin-bottom:2px;"><input type="date" data-rlres="${esc(rid)}" data-rlf="rateDate" value="${esc(ov.rateDate || lib.effectiveDate || '')}" style="padding:1px 4px;font-size:10.5px;"></td>
     <td><button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;" onclick="window._rl2DelRes('${esc(rid)}')">×</button></td>
    </tr>`;
   }).join('') : '<tr><td colspan="9" class="c mu" style="padding:18px;">Search any official Haryana MCD/LCD resource above (e.g. Cement, Bricks, Mason, Tor Steel) or click <b>Pull from Active Est.</b></td></tr>';
  }

  // Tab 2: Custom NS & AR Items
  if ($('rl2NsBody')) {
   $('rl2NsBody').innerHTML = nsItems.length ? nsItems.map((it, idx) => `<tr>
    <td><b>${esc(it.code)}</b>${it.analysis ? '<span class="pill pill-blue" style="font-size:9px;padding:0 4px;margin-left:3px;">AR</span>' : ''}</td>
    <td>${esc(it.desc)}</td>
    <td>${esc(it.unit)}</td>
    <td class="r"><input type="number" step="0.01" data-rlns="${idx}" data-rlnsf="rate" value="${+it.rate || 0}" style="text-align:right;padding:2px 5px;font-size:11.5px;font-weight:700;"></td>
    <td><div style="font-size:11px;">${esc(it.brand || '—')}</div><div class="mu" style="font-size:10px;">${esc(it.source || 'Local Market')}</div></td>
    <td style="white-space:nowrap;">
     <button type="button" class="btn btn-soft btn-sm" style="padding:2px 6px;" onclick="window._rl2EditNsInAr(${idx})" title="Open in AR Studio"><span class="material-icons" style="font-size:13px;">analytics</span></button>
     <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="window._rl2DelNs(${idx})">×</button>
    </td>
   </tr>`).join('') : '<tr><td colspan="6" class="c mu" style="padding:18px;">Add regional Non-Schedule items above or create Analysed Rates in AR Studio.</td></tr>';
  }
 }

 window._rl2DelRes = rid => {
  const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
  delete lib.mcdLcdRates[rid];
  window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib); renderRateLibList(); renderRateLibCanvas();
 };
 window._rl2DelNs = idx => {
  const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
  lib.nsItems.splice(idx, 1);
  window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib); renderRateLibList(); renderRateLibCanvas();
 };
 window._rl2EditNsInAr = idx => {
  const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
  const it = lib?.nsItems?.[idx]; if (!it) return;
  loadSheetIntoArStudio({
   code: it.code, desc: it.desc, unit: it.unit,
   baseQty: it.analysis?.baseQty || 1,
   mode: it.analysis?.mode || 'hsr2021',
   waterPct: it.analysis?.waterPct ?? 0.5, gstPct: it.analysis?.gstPct ?? 13.7,
   cpohPct: it.analysis?.cpohPct ?? 12.5, cessPct: it.analysis?.cessPct ?? 1.0,
   district: lib.district || '', block: lib.block || '', brand: it.brand || '',
   rows: it.analysis?.rows ? JSON.parse(JSON.stringify(it.analysis.rows)) : []
  });
  switchView('ar-studio');
 };

 function bindRateLibEvents() {
  if (bindRateLibEvents._done) return;
  bindRateLibEvents._done = true;

  $('rl2Search')?.addEventListener('input', renderRateLibList);
  $('rl2TabBar')?.addEventListener('click', e => {
   const b = e.target.closest('[data-rltab]'); if (!b) return;
   activeRl2Tab = b.dataset.rltab; renderRateLibCanvas();
  });

  [['rl2Name', 'name'], ['rl2District', 'district'], ['rl2Block', 'block'], ['rl2Area', 'areaType'], ['rl2Dept', 'dept'], ['rl2Date', 'effectiveDate'], ['rl2GstMode', 'gstMode'], ['rl2Remarks', 'remarks']].forEach(([id, k]) => {
   const ev = $(id)?.tagName === 'SELECT' ? 'change' : 'input';
   $(id)?.addEventListener(ev, () => {
    const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
    lib[k] = $(id).value; lib.updatedAt = new Date().toISOString();
    window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib);
    if (k === 'name' || k === 'district' || k === 'block') renderRateLibList();
   });
  });

  bindResourceSearch('rl2ResSearch', 'rl2ResDrop', () => $('rl2ResKindFilter')?.value || 'all', r => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
   lib.mcdLcdRates = lib.mcdLcdRates || {};
   if (!lib.mcdLcdRates[r.code]) {
    lib.mcdLcdRates[r.code] = { name: r.name, kind: r.kind, hsrUnit: r.unit, hsrRate: r.rate, localUnit: r.unit, factor: 1, localRate: r.rate, brand: '', rateDate: lib.effectiveDate || '' };
   }
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib); renderRateLibList(); renderRateLibCanvas();
  });

  $('rl2ResBody')?.addEventListener('input', e => {
   const t = e.target, rid = t.dataset.rlres, fld = t.dataset.rlf;
   if (!rid || !fld) return;
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   if (!lib || !lib.mcdLcdRates?.[rid]) return;
   lib.mcdLcdRates[rid][fld] = t.type === 'number' ? (t.value === '' ? '' : +t.value) : t.value;
   window.saveRateLibrariesV2(libs);
   // Update live row Eff. Rate & Var % without stealing focus
   const tr = t.closest('tr');
   if (tr && (fld === 'factor' || fld === 'localRate')) {
    const ov = lib.mcdLcdRates[rid], hsrRate = +ov.hsrRate || 0;
    const eff = effHsrRateOfOverride(ov, hsrRate);
    tr.children[5].innerHTML = `<b>₹${f2(eff)}</b>`;
    if (ov.localRate !== '' && hsrRate > 0) {
     const pct = ((eff - hsrRate) / hsrRate) * 100;
     tr.children[6].innerHTML = `<span style="font-weight:700;color:${pct > 0.1 ? '#c5221f' : (pct < -0.1 ? '#137333' : '#64748b')};">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</span>`;
    } else tr.children[6].innerHTML = '<span class="mu">—</span>';
   }
  });
  $('rl2ResBody')?.addEventListener('change', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   if (lib) syncActiveRateLibCloud(lib);
  });

  $('rl2NsBody')?.addEventListener('input', e => {
   const t = e.target; if (t.dataset.rlns === undefined) return;
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   const it = lib?.nsItems?.[+t.dataset.rlns]; if (!it) return;
   it[t.dataset.rlnsf] = +t.value || 0;
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib);
  });

  $('btnRl2New')?.addEventListener('click', () => {
   const nm = prompt('Enter New Rate Library Name:', `${PREFS.district || 'District'} Market Rates ${new Date().getFullYear()}`);
   if (!nm || !nm.trim()) return;
   const libs = window.getRateLibrariesV2();
   const nl = {
    id: 'rl_' + Date.now(), name: nm.trim(),
    district: PREFS.district || '', block: '', areaType: PREFS.area || 'rural',
    dept: PREFS.dept || 'Haryana PWD (B&R)', gstMode: 'excl',
    effectiveDate: new Date().toISOString().slice(0, 10), remarks: '',
    mcdLcdRates: {}, nsItems: [], updatedAt: new Date().toISOString()
   };
   libs.unshift(nl);
   activeRl2Id = nl.id;
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(nl);
   renderRateLibList(); renderRateLibCanvas();
   toast(`Created Rate Library "${nl.name}"`);
  });

  $('btnRl2AddNs')?.addEventListener('click', () => {
   const desc = $('rl2NsDesc')?.value.trim(); if (!desc) { toast('Enter NS item description'); return; }
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
   lib.nsItems = lib.nsItems || [];
   const code = $('rl2NsCode')?.value.trim() || `RL-${String(lib.nsItems.length + 1).padStart(2, '0')}`;
   lib.nsItems.push({ code, desc, unit: $('rl2NsUnit')?.value.trim() || 'Cum', rate: +($('rl2NsRate')?.value || 0), brand: $('rl2NsBrand')?.value.trim() || '', source: $('rl2NsSource')?.value.trim() || lib.name });
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib);
   $('rl2NsCode').value = ''; $('rl2NsDesc').value = ''; $('rl2NsRate').value = '';
   renderRateLibList(); renderRateLibCanvas();
  });

  $('btnRl2NewAr')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   loadSheetIntoArStudio({ code: '', desc: '', unit: 'Cum', baseQty: 1, mode: 'hsr2021', district: lib?.district || '', block: lib?.block || '', rows: [] }, lib?.name || '');
   switchView('ar-studio');
  });

  $('btnRl2PullEst')?.addEventListener('click', async () => {
   const p = typeof curProj === 'function' ? curProj() : null;
   const ovs = p?.estimate?.resOverrides;
   if (!ovs || !Object.keys(ovs).length) { toast('No resource overrides in Active Project Reports → Resource Abstract yet'); return; }
   await ensureResCatalogLoaded();
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
   lib.mcdLcdRates = lib.mcdLcdRates || {};
   let cnt = 0;
   Object.entries(ovs).forEach(([rid, ov]) => {
    const cat = RES_MAP.get(normCode(rid));
    lib.mcdLcdRates[rid] = { name: cat?.name || ov.name || rid, kind: cat?.kind || 'Material', hsrUnit: cat?.unit || 'Unit', hsrRate: cat?.rate || 0, localUnit: ov.localUnit || cat?.unit || 'Unit', factor: +ov.factor || 1, localRate: ov.localRate !== undefined ? ov.localRate : (cat?.rate || ''), brand: ov.brand || '', rateDate: lib.effectiveDate || '' };
    cnt++;
   });
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib); renderRateLibList(); renderRateLibCanvas();
   toast(`Pulled ${cnt} resource rate(s) from Active Project!`);
  });

  $('btnRl2ApplyEst')?.addEventListener('click', () => {
   const p = typeof curProj === 'function' ? curProj() : null;
   if (!p) { toast('Open a Project Folder first'); return; }
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   if (!lib || !Object.keys(lib.mcdLcdRates || {}).length) { toast('Add MCD/LCD market rates to this library first'); return; }
   p.estimate.resOverrides = p.estimate.resOverrides || {};
   Object.entries(lib.mcdLcdRates).forEach(([rid, ov]) => { p.estimate.resOverrides[rid] = { ...ov }; });
   if (typeof saveProjectsLocal === 'function') saveProjectsLocal();
   toast(`Applied "${lib.name}" (${Object.keys(lib.mcdLcdRates).length} rates) to Active Estimate!`);
  });

  $('btnRl2UseAr')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   switchView('ar-studio');
   if (lib && $('arRateLibSel')) { $('arRateLibSel').value = lib.id; applyRateLibraryToArSheet(lib.id); }
  });

  $('btnRl2SyncNs')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   const items = lib?.nsItems || [];
   if (!items.length) { toast('Add custom NS/AR items first'); return; }
   items.forEach(it => saveLocalNsLib({ item_no: it.code, category: lib.name, description: it.desc, unit: it.unit, rate: it.rate, date: lib.effectiveDate || new Date().toISOString().slice(0, 10), source: it.source || lib.name, district: lib.district || '', block: lib.block || '', brand: it.brand || '', scope: 'personal', isNs: true, analysis: it.analysis || null }));
   toast(`Synced ${items.length} item(s) to your Personal NS Library!`);
  });

  $('btnRl2ShareMp')?.addEventListener('click', () => {
   if (typeof openMpPublishModal !== 'function') return;
   openMpPublishModal(activeRl2Tab === 'mcd_lcd' ? 'mcd_lcd' : 'ns');
  });

  $('btnRl2Export')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
   const pack = { format: 'civilmate-rate-library-v2', exportedAt: new Date().toISOString(), library: lib };
   const a = document.createElement('a');
   a.href = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }));
   a.download = lib.name.replace(/[^a-z0-9_-]/gi, '_') + '.cmlib.json';
   a.click();
  });

  $('rl2ImportFile')?.addEventListener('change', async e => {
   const f = e.target.files?.[0]; if (!f) return;
   try {
    const data = JSON.parse(await f.text());
    const libs = window.getRateLibrariesV2();
    const lib = data.library ? { ...data.library, id: 'rl_' + Date.now() } : {
     id: 'rl_' + Date.now(), name: data.title || f.name.replace(/\.json$/i, ''),
     district: '', block: '', areaType: 'rural', dept: '', gstMode: 'excl', effectiveDate: new Date().toISOString().slice(0, 10), remarks: '',
     mcdLcdRates: data.mcdLcdRates || {}, nsItems: Array.isArray(data.items) ? data.items : [], updatedAt: new Date().toISOString()
    };
    libs.unshift(lib); activeRl2Id = lib.id;
    window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib);
    renderRateLibList(); renderRateLibCanvas();
    toast(`Imported Rate Library "${lib.name}"!`);
   } catch (_) { toast('Invalid .cmlib.json file'); }
   e.target.value = '';
  });

  $('btnRl2Delete')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), idx = libs.findIndex(x => x.id === activeRl2Id);
   if (idx < 0 || !confirm(`Delete rate library "${libs[idx].name}"?`)) return;
   const [rem] = libs.splice(idx, 1);
   activeRl2Id = libs[0]?.id || '';
   window.saveRateLibrariesV2(libs);
   if (sbClient && sbSession?.user?.id && rem?.id) sbClient.from('user_rate_libraries').delete().eq('user_id', sbSession.user.id).eq('id', rem.id).catch(() => {});
   renderRateLibList(); renderRateLibCanvas();
   toast('Rate Library deleted');
  });
 }

 window.loadRateLibView = async function loadRateLibView() {
  bindRateLibEvents();
  await ensureResCatalogLoaded();
  renderRateLibList();
  renderRateLibCanvas();
  // Hydrate cloud libraries if table exists
  if (sbClient && sbSession?.user?.id) {
   try {
    const { data, error } = await sbClient.from('user_rate_libraries').select('*').eq('user_id', sbSession.user.id).order('updated_at', { ascending: false });
    if (!error && Array.isArray(data) && data.length) {
     const local = window.getRateLibrariesV2();
     const byId = new Map(local.map(x => [x.id, x]));
     data.forEach(r => {
      if (!byId.has(r.id)) {
       local.push({ id: r.id, name: r.name, district: r.district || '', block: r.block_tehsil || '', areaType: r.area_type || 'rural', dept: r.dept || '', gstMode: r.gst_mode || 'excl', effectiveDate: r.effective_date || '', remarks: r.remarks || '', mcdLcdRates: r.mcd_lcd_rates || {}, nsItems: r.ns_items || [], updatedAt: r.updated_at });
      }
     });
     window.saveRateLibrariesV2(local);
     renderRateLibList(); renderRateLibCanvas();
    }
   } catch (_) {}
  }
 };

 // ==========================================================================
 // 6. ALL-USERS ANALYSED RATES (AR / DAR) STUDIO
 // ==========================================================================
 let arState = {
  id: '', code: '', desc: '', unit: 'Cum', baseQty: 1,
  cat: '', district: '', block: '', brand: '', hsrRef: '',
  scope: 'personal', mode: 'hsr2021', exclNested: true, roundRupee: true,
  waterPct: 0.5, gstPct: 13.7, cpohPct: 12.5, cessPct: 1.0,
  appliedLibId: '', rows: []
 };

 function getSavedArSheets() {
  const uid = sbSession?.user?.id;
  const k = uid ? uKey('cm_ar_sheets', uid) : 'cm_ar_sheets';
  let list = [];
  try { list = JSON.parse(localStorage.getItem(k) || '[]'); } catch (_) { list = []; }
  if ((!Array.isArray(list) || !list.length) && Array.isArray(PREFS.arSheets)) list = JSON.parse(JSON.stringify(PREFS.arSheets));
  return Array.isArray(list) ? list : [];
 }

 function saveArSheetsList(list) {
  const uid = sbSession?.user?.id;
  const k = uid ? uKey('cm_ar_sheets', uid) : 'cm_ar_sheets';
  try { localStorage.setItem(k, JSON.stringify(list)); } catch (_) {}
  if (typeof PREFS === 'object') {
   PREFS.arSheets = list;
   if (sbClient && sbSession?.user) sbClient.rpc('save_rce_preferences', { p_prefs: PREFS }).catch(() => {});
  }
 }

 function loadSheetIntoArStudio(sheet, rateLibName = '') {
  const pm = typeof curProj === 'function' ? (curProj()?.meta || {}) : {};
  arState = {
   id: sheet.id || '',
   code: sheet.code || '',
   desc: sheet.desc || '',
   unit: sheet.unit || 'Cum',
   baseQty: +sheet.baseQty || 1,
   cat: sheet.cat || '',
   district: sheet.district || pm.district || PREFS.district || '',
   block: sheet.block || pm.tehsil || '',
   brand: sheet.brand || '',
   hsrRef: sheet.hsrRef || '',
   scope: sheet.scope || 'personal',
   mode: sheet.mode === 'cpwd' ? 'cpwd' : 'hsr2021',
   exclNested: sheet.exclNested !== false,
   roundRupee: sheet.roundRupee !== undefined ? !!sheet.roundRupee : (sheet.mode !== 'cpwd'),
   waterPct: sheet.waterPct ?? (sheet.mode === 'cpwd' ? 1 : 0.5),
   gstPct: sheet.gstPct ?? (sheet.mode === 'cpwd' ? 0 : 13.7),
   cpohPct: sheet.cpohPct ?? (sheet.mode === 'cpwd' ? 15 : 12.5),
   cessPct: sheet.cessPct ?? 1.0,
   appliedLibId: '',
   rows: Array.isArray(sheet.rows) ? JSON.parse(JSON.stringify(sheet.rows)) : []
  };
  if (rateLibName) {
   const lib = window.getRateLibrariesV2().find(x => x.name === rateLibName || x.id === rateLibName);
   if (lib) applyRateLibraryToArSheet(lib.id, true);
  }
  syncArInputsFromState();
  renderArStudio();
 }
 window.openArStudioWithSheet = loadSheetIntoArStudio;

 function populateArRateLibSelect() {
  const sel = $('arRateLibSel'); if (!sel) return;
  const libs = window.getRateLibrariesV2();
  sel.innerHTML = `<option value="">Official HSR Base Rates</option>` + libs.map(l => `<option value="${esc(l.id)}" ${l.id === arState.appliedLibId ? 'selected' : ''}>${esc(l.name)}${l.district ? ` (${esc(l.district)})` : ''}</option>`).join('');
 }

 function applyRateLibraryToArSheet(libId, silent = false) {
  arState.appliedLibId = libId || '';
  if (!libId) {
   arState.rows.forEach(rw => { if (rw.hsrRate !== undefined) rw.rate = +rw.hsrRate || 0; rw.overriddenBy = ''; });
   if ($('btnArResetRates')) $('btnArResetRates').style.display = 'none';
   if (!silent) { renderArStudio(); toast('Reset all rates to HSR Base Rates'); }
   return;
  }
  const lib = window.getRateLibrariesV2().find(x => x.id === libId);
  if (!lib) return;
  let hits = 0;
  arState.rows.forEach(rw => {
   const rc = normCode(rw.code);
   if (rw.hsrRate === undefined) rw.hsrRate = +rw.rate || 0;
   const ov = lib.mcdLcdRates?.[rc];
   if (ov) {
    rw.rate = effHsrRateOfOverride(ov, rw.hsrRate);
    rw.overriddenBy = lib.name;
    hits++;
   }
  });
  if ($('btnArResetRates')) $('btnArResetRates').style.display = hits ? 'inline-flex' : 'none';
  if (!silent) { renderArStudio(); toast(hits ? `Re-priced ${hits} resource(s) using "${lib.name}"` : `No matching MCD/LCD codes in "${lib.name}" for current rows`); }
 }

 function syncArInputsFromState() {
  if ($('arCode')) $('arCode').value = arState.code || '';
  if ($('arDesc')) $('arDesc').value = arState.desc || '';
  if ($('arUnit')) $('arUnit').value = arState.unit || 'Cum';
  if ($('arBaseQty')) $('arBaseQty').value = arState.baseQty || 1;
  if ($('arCat')) $('arCat').value = arState.cat || '';
  if ($('arDistrict')) $('arDistrict').value = arState.district || '';
  if ($('arBlock')) $('arBlock').value = arState.block || '';
  if ($('arBrand')) $('arBrand').value = arState.brand || '';
  if ($('arHsrRef')) $('arHsrRef').value = arState.hsrRef || '';
  if ($('arWaterPct')) $('arWaterPct').value = arState.waterPct;
  if ($('arGstPct')) $('arGstPct').value = arState.gstPct;
  if ($('arCpohPct')) $('arCpohPct').value = arState.cpohPct;
  if ($('arCessPct')) $('arCessPct').value = arState.cessPct;
  if ($('arExclNested')) $('arExclNested').checked = arState.exclNested;
  if ($('arRoundRupee')) $('arRoundRupee').checked = arState.roundRupee;
  if ($('arScope')) $('arScope').value = arState.scope;
  $('arModeToggle')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.armode === arState.mode));
  $('arScopeToggle')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.arscope === arState.scope));
  if ($('arSourceBadge')) $('arSourceBadge').textContent = arState.hsrRef ? `Derived from HSR ${arState.hsrRef}` : (arState.id ? 'Saved AR Sheet' : 'New Analysis Sheet');
  if ($('arCascadeTitle')) $('arCascadeTitle').textContent = arState.mode === 'hsr2021' ? 'Official Haryana PWD HSR 2021 Cascade' : 'CPWD / Custom Post-GST DAR Cascade';
  if ($('arBaseQtyPill')) $('arBaseQtyPill').textContent = `Per ${arState.baseQty} ${arState.unit || 'Unit'}`;
  populateArRateLibSelect();
 }

 function renderArStudio() {
  const body = $('arRowsBody'); if (!body) return;
  body.innerHTML = arState.rows.length ? arState.rows.map((rw, idx) => {
   const amt = (+rw.qty || 0) * (+rw.rate || 0);
   return `<tr>
    <td><select data-arf="kind" data-ari="${idx}" style="padding:2px 4px;font-size:11px;">${['Material', 'Machinery', 'Labour', 'HSR'].map(k => `<option ${rw.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></td>
    <td><input data-arf="code" data-ari="${idx}" value="${esc(rw.code || '')}" placeholder="Code" style="padding:2px 5px;font-size:11px;font-weight:700;"></td>
    <td><input data-arf="name" data-ari="${idx}" value="${esc(rw.name || '')}" placeholder="Description" style="padding:2px 5px;font-size:11.5px;">${rw.overriddenBy ? `<div style="font-size:9.5px;color:#137333;font-weight:700;">Local Rate: ${esc(rw.overriddenBy)}</div>` : ''}</td>
    <td><input data-arf="unit" data-ari="${idx}" value="${esc(rw.unit || '')}" placeholder="Unit" style="padding:2px 5px;font-size:11px;"></td>
    <td class="r"><input type="number" step="0.0001" data-arf="qty" data-ari="${idx}" value="${rw.qty}" style="text-align:right;padding:2px 5px;font-size:11.5px;"></td>
    <td class="r"><input type="number" step="0.01" data-arf="rate" data-ari="${idx}" value="${rw.rate}" style="text-align:right;padding:2px 5px;font-size:11.5px;${rw.overriddenBy ? 'color:#137333;font-weight:700;' : ''}"></td>
    <td class="r mono"><b>₹${f2(amt)}</b></td>
    <td><button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;" onclick="window._arDelRow(${idx})">×</button></td>
   </tr>`;
  }).join('') : '<tr><td colspan="8" class="c mu" style="padding:18px;">Add MCD/LCD resources above, click <b>Clone HSR (MFD/LFD)</b>, or paste an Official AOR block.</td></tr>';

  const calc = window.calcOfficialAor(arState);
  if ($('arCascadeBox')) {
   const row = (lbl, val, cls = '') => `<div class="aor-cascade-row ${cls}"><span>${lbl}</span><span>${val}</span></div>`;
   const exclTag = (calc.exclNested && calc.A > 0) ? ' <span class="pill pill-gray" style="font-size:9.5px;padding:0 4px;">on (· − A)</span>' : '';
   $('arCascadeBox').innerHTML =
    row(`Materials (÷ ${calc.baseQty})`, `₹${f2(calc.matUnit)}`) +
    row(`Machinery (÷ ${calc.baseQty})`, `₹${f2(calc.machUnit)}`) +
    row(`Labour (÷ ${calc.baseQty})`, `₹${f2(calc.labUnit)}`) +
    (calc.A > 0 ? row(`Nested HSR Items (A)`, `₹${f2(calc.A)}`) : '') +
    row(`Direct Cost / Unit (W)`, `₹${f2(calc.W)}`, 'tot') +
    (calc.mode === 'hsr2021'
     ? row(`+ Water (${calc.waterPct}%)${exclTag} → X`, `₹${f2(calc.waterAmt)} → <b>₹${f2(calc.X)}</b>`) +
       row(`+ GST Factor (${calc.gstPct}%)${exclTag} → Y`, `₹${f2(calc.gstAmt)} → <b>₹${f2(calc.Y)}</b>`) +
       row(`+ CP&amp;OH (${calc.cpohPct}%)${exclTag} → Z`, `₹${f2(calc.cpohAmt)} → <b>₹${f2(calc.Z)}</b>`) +
       row(`+ Labour Cess (${calc.cessPct}%)${exclTag}`, `₹${f2(calc.cessAmt)}`)
     : row(`+ Water (${calc.waterPct}%)${exclTag} → X`, `₹${f2(calc.waterAmt)} → <b>₹${f2(calc.X)}</b>`) +
       row(`+ CP&amp;OH (${calc.cpohPct}%)${exclTag} → Y`, `₹${f2(calc.cpohAmt)} → <b>₹${f2(calc.Y)}</b>`) +
       row(`+ Labour Cess (${calc.cessPct}%)${exclTag} → Z`, `₹${f2(calc.cessAmt)} → <b>₹${f2(calc.Z)}</b>`) +
       (calc.gstPct ? row(`+ GST (${calc.gstPct}%)${exclTag}`, `₹${f2(calc.gstAmt)}`) : '')) +
    row(`Final Rate / ${esc(arState.unit || 'Unit')}`, `₹${f2(calc.finalRate)}`, 'final');
  }

  const allFac = [...calc.mfdRows.map(x => ({ ...x, t: 'Mat' })), ...calc.lfdRows.map(x => ({ ...x, t: x.kind === 'Machinery' ? 'Mach' : 'Lab' }))];
  if ($('arFactorsCountPill')) $('arFactorsCountPill').textContent = `${allFac.length} factors`;
  if ($('arFactorsBox')) {
   $('arFactorsBox').innerHTML = allFac.length
    ? `<table class="std" style="font-size:11px;"><thead><tr><th>Code</th><th>Resource</th><th class="r">Factor / 1</th></tr></thead><tbody>${allFac.map(f => `<tr><td><span class="pill ${f.t === 'Mat' ? 'pill-blue' : 'pill-green'}" style="font-size:9px;padding:0 5px;">${esc(f.resource_id)}</span></td><td>${esc(f.name)}</td><td class="r mono"><b>${f.factor}</b> ${esc(f.unit)}</td></tr>`).join('')}</tbody></table>`
    : '<div class="mu c" style="padding:10px;font-size:11.5px;">Factors per 1 unit appear automatically here.</div>';
  }
  renderSavedArSheetsList();
 }

 window._arDelRow = idx => { arState.rows.splice(idx, 1); renderArStudio(); };

 function renderSavedArSheetsList() {
  const wrap = $('arSavedList'); if (!wrap) return;
  const q = ($('arSavedSearch')?.value || '').trim().toLowerCase();
  const list = getSavedArSheets().filter(s => !q || `${s.code} ${s.desc} ${s.district} ${s.hsrRef}`.toLowerCase().includes(q));
  if ($('arSavedCountPill')) $('arSavedCountPill').textContent = list.length;
  wrap.innerHTML = list.length ? list.map(s => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 12px;border:1px solid var(--border);border-radius:9px;background:#fff;">
   <div style="min-width:220px;flex:1;">
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
     <b>${esc(s.code || 'AR')}</b>
     <span class="pill pill-blue" style="font-size:10px;padding:1px 6px;">${s.mode === 'cpwd' ? 'CPWD DAR' : 'HSR 2021'}</span>
     ${s.hsrRef ? `<span class="pill pill-gray" style="font-size:10px;padding:1px 6px;">From ${esc(s.hsrRef)}</span>` : ''}
     ${s.district ? `<span class="pill pill-gray" style="font-size:10px;padding:1px 6px;">${esc(s.district)}</span>` : ''}
    </div>
    <div class="mu" style="font-size:11.5px;margin-top:2px;">${esc(s.desc)}</div>
   </div>
   <div class="bar" style="gap:6px;">
    <strong class="mono" style="color:var(--primary);font-size:13.5px;">₹${f2(s.finalRate || 0)} / ${esc(s.unit)}</strong>
    <button type="button" class="btn btn-soft btn-sm" onclick="window._arOpenSaved('${esc(s.id)}')">Open</button>
    <button type="button" class="btn btn-danger btn-sm" onclick="window._arDelSaved('${esc(s.id)}')">×</button>
   </div>
  </div>`).join('') : '<div class="mu c" style="padding:14px;">No saved Analysed Rate sheets yet. Save your active sheet above to build your reusable AR library.</div>';
 }

 window._arOpenSaved = id => { const s = getSavedArSheets().find(x => x.id === id); if (s) loadSheetIntoArStudio(s); };
 window._arDelSaved = id => {
  if (!confirm('Delete this saved AR sheet?')) return;
  saveArSheetsList(getSavedArSheets().filter(x => x.id !== id));
  renderSavedArSheetsList();
 };

 function saveCurrentArSheet() {
  const desc = ($('arDesc')?.value || arState.desc || '').trim();
  if (!desc) { toast('Enter Item Description first'); return null; }
  const calc = window.calcOfficialAor(arState);
  const code = ($('arCode')?.value || arState.code || getNextNsCode(arState.scope)).trim();
  const sheet = {
   ...JSON.parse(JSON.stringify(arState)),
   id: arState.id || ('ar_' + Date.now()),
   code, desc,
   finalRate: calc.finalRate,
   updatedAt: new Date().toISOString()
  };
  arState.id = sheet.id; arState.code = code;
  const list = getSavedArSheets().filter(x => x.id !== sheet.id);
  list.unshift(sheet);
  saveArSheetsList(list);
  syncArInputsFromState();
  renderSavedArSheetsList();
  return { sheet, calc };
 }

 function bindArStudioEvents() {
  if (bindArStudioEvents._done) return;
  bindArStudioEvents._done = true;

  $('btnArToggleClone')?.addEventListener('click', () => {
   const d = $('arCloneDrawer'); if (!d) return;
   d.style.display = d.style.display === 'none' ? 'block' : 'none';
   if (d.style.display === 'block') $('arCloneHsrSearch')?.focus();
  });
  $('btnArTogglePaste')?.addEventListener('click', () => {
   const d = $('arPasteDrawer'); if (!d) return;
   d.style.display = d.style.display === 'none' ? 'block' : 'none';
   if (d.style.display === 'block') $('arPasteInput')?.focus();
  });

  $('arModeToggle')?.addEventListener('click', e => {
   const b = e.target.closest('[data-armode]'); if (!b) return;
   arState.mode = b.dataset.armode;
   if (arState.mode === 'hsr2021') { arState.waterPct = 0.5; arState.gstPct = 13.7; arState.cpohPct = 12.5; arState.cessPct = 1.0; arState.roundRupee = true; }
   else { arState.waterPct = 1.0; arState.cpohPct = 15.0; arState.cessPct = 1.0; arState.gstPct = 0; arState.roundRupee = false; }
   syncArInputsFromState(); renderArStudio();
  });

  $('arScopeToggle')?.addEventListener('click', e => {
   const b = e.target.closest('[data-arscope]'); if (!b) return;
   arState.scope = b.dataset.arscope; syncArInputsFromState();
  });

  // Clone HSR Search
  const chInp = $('arCloneHsrSearch'), chDrop = $('arCloneHsrDrop');
  if (chInp && chDrop) {
   let t = null;
   chInp.addEventListener('input', () => {
    clearTimeout(t);
    const q = chInp.value.trim(); if (!q) { chDrop.style.display = 'none'; return; }
    t = setTimeout(async () => {
     const hits = await searchHsrItemsQuick(q);
     if (!hits.length) { chDrop.style.display = 'none'; return; }
     chDrop._hits = hits;
     chDrop.innerHTML = hits.map((x, i) => `<div class="aor-ac-item" data-chidx="${i}"><div><b>${esc(x.item_no)}</b> — ${esc(String(x.description || '').slice(0, 88))}</div><div class="mono" style="white-space:nowrap;">₹${f2(x.through_rate || x.rate || 0)}/${esc(x.unit)}</div></div>`).join('');
     chDrop.style.display = 'block';
    }, 220);
   });
   chDrop.addEventListener('click', async e => {
    const it = e.target.closest('[data-chidx]'); if (!it || !chDrop._hits) return;
    const h = chDrop._hits[+it.dataset.chidx];
    chDrop.style.display = 'none'; chInp.value = ''; $('arCloneDrawer').style.display = 'none';
    if (!h) return;
    const det = await fetchHsrRecipeDetails(h.item_no);
    if (!det || !det.rows.length) { toast(`No MFD/LFD recipe saved yet for HSR ${h.item_no}. Admins can add it in Admin → HSR AOR.`); return; }
    loadSheetIntoArStudio({
     code: `AR-${h.item_no}`,
     desc: h.description || '',
     unit: h.unit || det.unit || 'Cum',
     baseQty: det.baseQty || 1,
     hsrRef: h.item_no,
     mode: 'hsr2021',
     waterPct: det.waterPct ?? 0.5, gstPct: det.gstPct ?? 13.7, cpohPct: det.cpohPct ?? 12.5, cessPct: det.cessPct ?? 1.0,
     rows: det.rows
    });
    toast(`Cloned ${det.rows.length} MFD/LFD resource rows from HSR ${h.item_no}!`);
   });
   document.addEventListener('click', e => { if (e.target !== chInp && !chDrop.contains(e.target)) chDrop.style.display = 'none'; });
  }

  $('btnArParseText')?.addEventListener('click', async () => {
   const raw = $('arPasteInput')?.value || ''; if (!raw.trim()) { toast('Paste AOR text first'); return; }
   await ensureResCatalogLoaded();
   const p = window.parseOfficialAorText(raw, RES_MAP);
   if (!p.rows.length) { toast('No resource lines matched'); return; }
   loadSheetIntoArStudio({
    code: p.itemNo ? `AR-${p.itemNo}` : '',
    desc: p.description || arState.desc,
    unit: p.unit || arState.unit,
    baseQty: p.baseQty || 1,
    hsrRef: p.itemNo || '',
    mode: 'hsr2021',
    waterPct: p.waterPct, gstPct: p.gstPct, cpohPct: p.cpohPct, cessPct: p.cessPct,
    rows: p.rows
   });
   $('arPasteDrawer').style.display = 'none';
   toast(`Parsed ${p.rows.length} AOR rows!`);
  });

  bindResourceSearch('arResSearch', 'arResDrop', () => 'all', r => {
   arState.rows.push({ kind: r.kind, code: r.code, name: r.name, unit: r.unit, qty: 1, rate: r.rate, hsrRate: r.rate });
   if (arState.appliedLibId) applyRateLibraryToArSheet(arState.appliedLibId, true);
   renderArStudio();
  });

  $('btnArAddHsr')?.addEventListener('click', async () => {
   const c = $('arHsrAddCode')?.value.trim(); if (!c) return;
   const hit = typeof quickLookupItem === 'function' ? await quickLookupItem(c) : null;
   if (hit && hit !== 'OPEN_NS_PICKER') {
    const rt = hit.rate !== undefined ? +hit.rate : (+hit.through_rate || 0);
    arState.rows.push({ kind: 'HSR', code: hit.code || hit.item_no || c, name: hit.desc || hit.description || c, unit: hit.unit || 'Unit', qty: 1, rate: rt, hsrRate: rt });
    $('arHsrAddCode').value = ''; renderArStudio();
   } else toast(`HSR "${c}" not found`);
  });

  $('btnArAddBlank')?.addEventListener('click', () => {
   arState.rows.push({ kind: 'Material', code: '', name: 'Custom Resource', unit: 'Unit', qty: 1, rate: 0, hsrRate: 0 });
   renderArStudio();
  });

  $('btnArNew')?.addEventListener('click', () => {
   loadSheetIntoArStudio({ code: '', desc: '', unit: 'Cum', baseQty: 1, mode: 'hsr2021', rows: [] });
  });

  $('arRateLibSel')?.addEventListener('change', e => applyRateLibraryToArSheet(e.target.value, false));
  $('btnArResetRates')?.addEventListener('click', () => { if ($('arRateLibSel')) $('arRateLibSel').value = ''; applyRateLibraryToArSheet('', false); });

  $('arRowsBody')?.addEventListener('input', e => {
   const t = e.target; if (t.dataset.ari === undefined) return;
   const rw = arState.rows[+t.dataset.ari]; if (!rw) return;
   rw[t.dataset.arf] = t.type === 'number' ? (+t.value || 0) : t.value;
   renderArStudio();
  });

  [['arCode', 'code'], ['arDesc', 'desc'], ['arUnit', 'unit'], ['arBaseQty', 'baseQty'], ['arCat', 'cat'], ['arDistrict', 'district'], ['arBlock', 'block'], ['arBrand', 'brand'], ['arHsrRef', 'hsrRef'], ['arWaterPct', 'waterPct'], ['arGstPct', 'gstPct'], ['arCpohPct', 'cpohPct'], ['arCessPct', 'cessPct']].forEach(([id, k]) => {
   $(id)?.addEventListener('input', () => {
    arState[k] = $(id).type === 'number' ? (+$(id).value || 0) : $(id).value;
    if (k === 'baseQty' || k === 'unit' || k.endsWith('Pct')) renderArStudio();
   });
  });
  $('arExclNested')?.addEventListener('change', e => { arState.exclNested = e.target.checked; renderArStudio(); });
  $('arRoundRupee')?.addEventListener('change', e => { arState.roundRupee = e.target.checked; renderArStudio(); });
  $('arSavedSearch')?.addEventListener('input', renderSavedArSheetsList);

  $('btnArSaveSheet')?.addEventListener('click', () => {
   const saved = saveCurrentArSheet();
   if (saved) toast(`Saved AR sheet "${saved.sheet.code}" (₹${f2(saved.calc.finalRate)})!`);
  });

  $('btnArSaveNs')?.addEventListener('click', async () => {
   const saved = saveCurrentArSheet(); if (!saved) return;
   const { sheet, calc } = saved;
   const today = new Date().toISOString().slice(0, 10);
   const analysis = {
    mode: sheet.mode, baseQty: sheet.baseQty, resAmt: calc.matUnit + calc.machUnit + calc.labUnit,
    hsrAmt: calc.A, W: calc.W, waterPct: calc.waterPct, waterAmt: calc.waterAmt, X: calc.X,
    gstPct: calc.gstPct, gstAmt: calc.gstAmt, Y: calc.Y, ohPct: calc.cpohPct, ohAmt: calc.cpohAmt,
    Z: calc.Z, cessPct: calc.cessPct, cessAmt: calc.cessAmt, excl: calc.exclNested, finalRate: calc.finalRate,
    mfdRows: calc.mfdRows, lfdRows: calc.lfdRows, rows: sheet.rows
   };
   const nsObj = {
    item_no: sheet.code, category: sheet.cat || 'Analysed Rate (AR)', description: sheet.desc,
    unit: sheet.unit, rate: calc.finalRate, date: today, source: 'CivilMate AR Studio',
    dept: PREFS.dept || '', district: sheet.district || '', block: sheet.block || '', brand: sheet.brand || '',
    scope: sheet.scope, createdBy: (sbSession?.user?.email || '').toLowerCase(),
    isNs: true, fromCloud: sheet.scope === 'shared', analysis
   };
   saveLocalNsLib(nsObj);
   if (sheet.scope === 'shared' && sbClient && sbSession?.user) {
    try {
     await sbClient.from('NS_DB').upsert({ Unique_ID: sheet.code, Category: nsObj.category, Item_Description: sheet.desc, Unit: sheet.unit, Rate: calc.finalRate, Source: nsObj.source, Department: nsObj.dept, District: nsObj.district, Block_Tehsil: nsObj.block, Brand_Make: nsObj.brand, Date_Item: today }, { onConflict: 'Unique_ID' });
    } catch (_) {}
   }
   const p = typeof curProj === 'function' ? curProj() : null;
   if (p && p.estimate?.components?.[0]?.subs?.[0]) {
    p.estimate.components[0].subs[0].items.push({
     id: 'it_' + Date.now(), code: sheet.code, source: nsObj.source, isNs: true, desc: sheet.desc, unit: sheet.unit,
     rates: { 'NS Rate': calc.finalRate }, rateType: 'NS Rate', baseRate: calc.finalRate, factor: 1, premPct: 0, rate: calc.finalRate,
     date: today, unitSys: PREFS.deUnit || 'metric', meas: [], analysis
    });
    if (typeof saveProjectsLocal === 'function') saveProjectsLocal();
    if (typeof renderAll === 'function') renderAll();
    toast(`Saved ${sheet.code} & added to Active Estimate!`);
   } else {
    toast(`Saved ${sheet.code} to NS Library (₹${f2(calc.finalRate)})!`);
   }
  });

  $('btnArPrint')?.addEventListener('click', () => {
   const calc = window.calcOfficialAor(arState);
   const secTable = (sec, label) => {
    const sub = arState.rows.filter(r => r.kind === sec);
    if (!sub.length) return '';
    return `<tr class="tot"><td colspan="6">${label}</td></tr>` + sub.map(r => `<tr><td class="mono">${esc(r.code || '—')}</td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r mono">${f3(r.qty)}</td><td class="r mono">₹${f2(r.rate)}</td><td class="r mono"><b>₹${f2((+r.qty || 0) * (+r.rate || 0))}</b></td></tr>`).join('');
   };
   const html = `<div style="margin-bottom:10px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
    <b>Item Code:</b> ${esc(arState.code || 'AR')} &nbsp;|&nbsp; <b>Details of Cost for:</b> ${arState.baseQty} ${esc(arState.unit)} &nbsp;|&nbsp; <b>Mode:</b> ${arState.mode === 'hsr2021' ? 'Haryana PWD HSR 2021' : 'CPWD DAR'}
    <div style="margin-top:4px;"><b>Description:</b> ${esc(arState.desc || 'Analysed Rate Item')}</div>
   </div>
   <table class="std"><thead><tr><th style="width:76px;">Code</th><th>Resource / Component</th><th style="width:62px;">Unit</th><th class="r" style="width:76px;">Qty</th><th class="r" style="width:82px;">Rate (₹)</th><th class="r" style="width:94px;">Amount (₹)</th></tr></thead>
   <tbody>${secTable('Material', 'MATERIAL')}${secTable('Machinery', 'MACHINERY')}${secTable('Labour', 'LABOUR')}${secTable('HSR', 'NESTED HSR ITEMS')}</tbody></table>
   <table class="std" style="max-width:520px;margin-left:auto;margin-top:10px;"><tbody>
    <tr><td>Direct Cost per ${esc(arState.unit)} (W)</td><td class="r mono"><b>₹ ${f2(calc.W)}</b></td></tr>
    <tr><td>Add ${calc.waterPct}% Water Charges → Sub-Total (X)</td><td class="r mono">₹ ${f2(calc.waterAmt)} → <b>₹ ${f2(calc.X)}</b></td></tr>
    ${calc.mode === 'hsr2021'
     ? `<tr><td>Add ${calc.gstPct}% GST Multiplying Factor → (Y)</td><td class="r mono">₹ ${f2(calc.gstAmt)} → <b>₹ ${f2(calc.Y)}</b></td></tr>
        <tr><td>Add ${calc.cpohPct}% CP&amp;OH → (Z)</td><td class="r mono">₹ ${f2(calc.cpohAmt)} → <b>₹ ${f2(calc.Z)}</b></td></tr>
        <tr><td>Add ${calc.cessPct}% Labour Cess</td><td class="r mono">₹ ${f2(calc.cessAmt)}</td></tr>`
     : `<tr><td>Add ${calc.cpohPct}% CP&amp;OH → (Y)</td><td class="r mono">₹ ${f2(calc.cpohAmt)} → <b>₹ ${f2(calc.Y)}</b></td></tr>
        <tr><td>Add ${calc.cessPct}% Labour Cess → (Z)</td><td class="r mono">₹ ${f2(calc.cessAmt)} → <b>₹ ${f2(calc.Z)}</b></td></tr>
        <tr><td>Add ${calc.gstPct}% GST</td><td class="r mono">₹ ${f2(calc.gstAmt)}</td></tr>`}
    <tr class="gt"><td>Final Analysed Rate per ${esc(arState.unit)}</td><td class="r mono">₹ ${f2(calc.finalRate)}</td></tr>
   </tbody></table>`;
   if (typeof printDocument === 'function') printDocument(`Analysis of Rate — ${arState.code || 'AR'}`, html);
  });

  $('btnArShareMp')?.addEventListener('click', () => {
   const saved = saveCurrentArSheet(); if (!saved) return;
   const nsObj = { item_no: saved.sheet.code, category: saved.sheet.cat || 'Analysed Rate (AR)', description: saved.sheet.desc, unit: saved.sheet.unit, rate: saved.calc.finalRate, scope: 'personal', isNs: true, analysis: { ...saved.calc, rows: saved.sheet.rows } };
   saveLocalNsLib(nsObj);
   if (typeof openMpPublishModal === 'function') openMpPublishModal('ar');
  });
 }

 window.loadArStudioView = async function loadArStudioView() {
  bindArStudioEvents();
  await ensureResCatalogLoaded();
  syncArInputsFromState();
  renderArStudio();
 };

 window.calcOfficialAorRowRates = calcOfficialAor;
})();
