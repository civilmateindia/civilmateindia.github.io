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
 const isPctRow = rw => String(rw?.unit || '').trim() === '%' || String(rw?.kind || '').trim().toLowerCase() === 'percent';
 const calcAorRowAmt = rw => {
  if (!rw) return 0;
  const q = +rw.qty || 0, r = +rw.rate || 0;
  return isPctRow(rw) ? ((q / 100) * r) : (q * r);
 };
 const numOrDef = (v, def) => (v !== undefined && v !== null && v !== '' && !Number.isNaN(+v)) ? +v : def;
 const classifyResourceKind = (code, defaultKind = 'Material') => {
  const c = normCode(code);
  if (/^PM\d*/i.test(c)) return 'Machinery';
  if (/^(LB|JB)\d*/i.test(c)) return 'Labour';
  if (defaultKind === 'Machinery') return 'Machinery';
  if (defaultKind === 'Labour') return 'Labour';
  return 'Material';
 };

 // Official Haryana PWD HSR 2021 prints "0.137" on AOR sheets while computing GST factor as 0.135 / 0.985 (13.70558376%)
 const HSR_EXACT_GST_PCT = (13.5 / 0.985);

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
  const rawBase = +opts.baseQty;
  const baseQty = (Number.isFinite(rawBase) && rawBase > 0) ? Math.max(1e-9, rawBase) : 1;
  const mode = opts.mode === 'cpwd' ? 'cpwd' : 'hsr2021';
  const exclNested = opts.exclNested !== false;
  const roundRupee = opts.roundRupee !== undefined ? !!opts.roundRupee : (mode === 'hsr2021');
  const includeLs = !!opts.includeLs;
  const skipZero = opts.skipZero !== false;

  const waterPct = numOrDef(opts.waterPct, mode === 'hsr2021' ? 0.5 : 1.0);
  const gstPct = numOrDef(opts.gstPct, mode === 'hsr2021' ? 13.7 : 0);
  const cpohPct = numOrDef(opts.cpohPct, mode === 'hsr2021' ? 12.5 : 15.0);
  const cessPct = numOrDef(opts.cessPct, 1.0);
  const effGstPct = (mode === 'hsr2021' && opts.exactHsrGst !== false && Math.abs(gstPct - 13.7) < 1e-6) ? HSR_EXACT_GST_PCT : gstPct;

  let matSum = 0, machSum = 0, labSum = 0, hsrSum = 0;
  const mfdMap = new Map(), lfdMap = new Map(), pmfdMap = new Map();

  (opts.rows || []).forEach(rw => {
   if (!rw) return;
   const kindRaw = String(rw.kind || 'Material').trim();
   const kLow = kindRaw.toLowerCase();
   if (kLow === 'note') return;

   const qty = +rw.qty || 0;
   const rate = +rw.rate || 0;
   const amt = calcAorRowAmt(rw);
   const code = normCode(rw.code);

   // "HSR" (Through Rate) goes to A (excluded when exclNested is true); "HSR-W" (Direct W cost) goes into its section so overheads apply.
   if (kLow === 'hsr') {
    hsrSum += amt;
    if (code && AOR_SHEETS_MAP.has(code) && typeof window.resolveAorFactorsTree === 'function' && qty !== 0) {
     const subFacs = window.resolveAorFactorsTree(code, AOR_SHEETS_MAP, qty / baseQty, 0, new Set(), new Map());
     subFacs.forEach(sf => {
      if (!includeLs && isLsCode(sf.resId, sf.unit)) return;
      const tMap = sf.kind === 'Machinery' ? pmfdMap : (sf.kind === 'Labour' ? lfdMap : mfdMap);
      const prev = tMap.get(sf.resId) || { resource_id: sf.resId, name: sf.name || sf.resId, unit: sf.unit || 'Unit', rate: sf.rate || 0, kind: sf.kind, factor: 0 };
      prev.factor = r6(prev.factor + sf.factor);
      tMap.set(sf.resId, prev);
     });
    }
    return;
   }
   const effKind = classifyResourceKind(code, kLow === 'machinery' ? 'Machinery' : (kLow === 'labour' ? 'Labour' : 'Material'));
   if (kLow === 'machinery' || (kLow !== 'hsr-w' && /^PM\d*/i.test(code))) machSum += amt;
   else if (kLow === 'labour' || (kLow !== 'hsr-w' && /^(LB|JB)\d*/i.test(code))) labSum += amt;
   else matSum += amt;

   if (!code || isPctRow(rw) || kLow === 'hsr-w') return;
   if (/^\d+\.\d+(?:\.\d+)*$/.test(code)) return;
   if (skipZero && qty === 0) return;
   if (!includeLs && isLsCode(code, rw.unit)) return;

   const factor = r6(qty / baseQty);
   if (factor === 0) return;

   const targetMap = effKind === 'Machinery' ? pmfdMap : (effKind === 'Labour' ? lfdMap : mfdMap);
   const prev = targetMap.get(code) || { resource_id: code, name: rw.name || code, unit: rw.unit || '', rate, kind: effKind, factor: 0 };
   prev.factor = r6(prev.factor + factor);
   targetMap.set(code, prev);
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
   gstAmt = baseAmt(X) * (effGstPct / 100);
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
   gstAmt = baseAmt(Z) * (effGstPct / 100);
   rawFinal = Z + gstAmt;
  }

  const finalRate = roundRupee ? Math.round(rawFinal) : r2n(rawFinal);
  return {
   mode, baseQty, exclNested, roundRupee,
   matSum, machSum, labSum, hsrSum,
   matUnit, machUnit, labUnit, A, W,
   waterPct, waterAmt, X,
   gstPct, effGstPct, gstAmt,
   cpohPct, cpohAmt,
   cessPct, cessAmt,
   Y, Z, rawFinal, finalRate,
   mfdRows: [...mfdMap.values()],
   lfdRows: [...lfdMap.values()],
   pmfdRows: [...pmfdMap.values()]
  };
 };

 // ==========================================================================
 // 2. OFFICIAL HARYANA PWD AOR PDF TEXT PARSER (Complete AORs 2021 Format)
 // ==========================================================================
 const AOR_UNIT_PATTERN = '(?:1000\\s*Nos\\.?|100\\s*Nos\\.?|10\\s*Nos\\.?|10\\s*cudm|sqm\\s+of\\s+door\\s+area|each\\s+Set|per\\s+bag|per\\s+metre|per\\s+meter|per\\s+day|per\\s+month|per\\s+set|per\\s+hour|per\\s+kilolitre|km\\s*\\/\\s*cum|tonne[\\s.-]*km|t\\.?km|klitre|metre|meter|cum|sqm|rmt|kg|tonne|mt|quintal|day|hrs?|hours?|litre|ltr|nos\\.?|no\\.?|bags?|job|pair|set|each|LS|km|%)';

 window.parseOfficialAorText = function parseOfficialAorText(rawText, catalogMap) {
  const flat = String(rawText || '').replace(/\r/g, '\n').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const cat = catalogMap instanceof Map ? catalogMap : null;

  function parseSingleBlock(blockText, prefItemNo = '') {
   let itemNo = prefItemNo;
   if (!itemNo) {
    const cm = blockText.match(/(?:^|\s)([1-9]\d?\.(?!0+(?:\s|$))\d+(?:\.\d+)*)\b/);
    if (cm) itemNo = cm[1];
   }

   // Detect Base Qty & Unit across "Details of cost for ...", "Taking output = ...", or Chapter 24 item header
   let baseQty = 1, unit = '', detEnd = 0;
   const secHeaderPos = blockText.search(/\b(?:MATERIAL(?:\s+i\/c\s+LABOUR)?|MACHINERY(?:\s+COST)?|LABOUR)\b/);
   const hdrZone = secHeaderPos > 0 ? blockText.slice(0, secHeaderPos) : blockText.slice(0, 600);
   const detDirect = hdrZone.match(/Details?\s+of\s+cost\s+for\s+(?:(per\s+bag\s+of\s+\d+\s*kg)|(?:(?:each\s+)?(-?[\d.,]+)\s*(Nos\.?|each|holes?|trees?|cum|sqm|rmt|metre|meters?|metres|m|kg|bag|tonne|set|litre|km)\b(?:\s+(each|cum|sqm|rmt|metre|meter|set|bag))?))/i);
   const eqMatches = !detDirect && /Details?\s+of\s+cost\s+for/i.test(hdrZone)
    ? [...hdrZone.matchAll(/=\s*(-?[\d.,]+)\s*(sqm|cum|rmt|metre|meter|m|nos\.?|each|set|kg)\b(?:\s+(sqm|cum|rmt|metre|meter|m|nos\.?|each|set))?(?:\s+\1)?/gi)]
    : [];
   const detEq = eqMatches.length ? eqMatches[eqMatches.length - 1] : null;
   const takeMatch = hdrZone.match(/Taking\s+out\s*put\s*=\s*([\d.,]+)\s*([A-Za-z.]+)(?:\s*\([^)]*\))?(?:\s+(cum|sqm|rmt|metre|meter|each|m)\s+([\d.,]+))?/i);

   if (detDirect && (!takeMatch || detDirect.index <= takeMatch.index)) {
    detEnd = detDirect.index + detDirect[0].length;
    if (detDirect[1]) {
     baseQty = 1; unit = 'Bag';
    } else {
     baseQty = parseFloat((detDirect[2] || '1').replace(/,/g, '')) || 1;
     const rawU = (detDirect[4] || detDirect[3] || '').trim();
     unit = /^(?:holes?|trees?)$/i.test(rawU) ? 'each' : rawU;
    }
   } else if (detEq && (!takeMatch || detEq.index <= takeMatch.index)) {
    detEnd = detEq.index + detEq[0].length;
    baseQty = parseFloat((detEq[1] || '1').replace(/,/g, '')) || 1;
    unit = (detEq[3] || detEq[2] || '').trim();
   } else if (takeMatch) {
    detEnd = takeMatch.index + takeMatch[0].length;
    if (takeMatch[4]) {
     baseQty = parseFloat(takeMatch[4].replace(/,/g, '')) || 1;
     unit = (takeMatch[3] || takeMatch[2] || '').trim();
    } else {
     baseQty = parseFloat(takeMatch[1].replace(/,/g, '')) || 1;
     unit = (takeMatch[2] || '').trim();
    }
    const uLine = blockText.slice(0, takeMatch.index).match(/Unit\s*=?\s*([A-Za-z ]{2,20})/i);
    if ((!unit || unit === 'm') && uLine) unit = uLine[1].replace(/\.$/, '').trim();
   } else {
    const uHead = blockText.match(/^\s*[1-9]\d?\.\d+(?:\.\d+)*\s+(?:per\s+)?(each|cum|sqm|rmt|metre|meter|kg|nos\.?|set|pair)\b/i);
    if (uHead) { unit = uHead[1]; detEnd = uHead.index + uHead[0].length; }
   }

   // Determine summary cascade cutoff AFTER header (also stop before any non-analyzed supply/header item like 4.35 or 4.38.1)
   const tailFromDet = blockText.slice(detEnd);
   const sumMatch = tailFromDet.match(/Add\s+Water\s+charges|(?:Through\s+)?Cost\s+(?:per|for)\s+(?:each(?:\s+DG\s+set)?|running\s+meter|[A-Za-z.]{1,18})\s+-?[\d,.]+\s+"?[WX]"?|Total\s+Cost\s+-?[\d,.]+\s+"?[WX]"?|Add\s+Multiplying\s+factor\s+on\s+account\s+of\s+GST|\bRate\s+(?:per|for)\b|\bRate\s+of\s+(?:one|\d+)\s+[A-Za-z]/i);
   const sumPos = sumMatch ? (detEnd + sumMatch.index) : blockText.length;
   const nextSupplySub = blockText.slice(sumPos).search(/(?:^|\s)[1-9]\d?\.(?!0+(?:\s|$))\d+(?:\.\d+)*\s+(?:(?:per\s+)?(?:each|cum|sqm|rmt|metre|litre)|[A-Z][a-z]{3,})/);
   const sumTail = nextSupplySub > 0 ? blockText.slice(sumPos, sumPos + nextSupplySub) : blockText.slice(sumPos);

   // Official printed rate from summary cascade end (prefer final "Rate ..." / "Say Rs." over intermediate W cost lines)
   let officialRate = 0;
   const rateOnlyMatches = [...sumTail.matchAll(/(?:\bRate\s+(?:(?:per|for|of)\s+(?:each(?:\s+DG\s+set)?|running\s+meter|(?:one|1\s*m\.?|\d+\s+)[A-Za-z. ]{1,22}|[A-Za-z. ]{1,24}))|\bSay\s+Rs\.?)\s+([\d,]+(?:\.\d+)?)/gi)];
   const rateMatches = rateOnlyMatches.length
    ? rateOnlyMatches
    : [...sumTail.matchAll(/(?:\bCost\s+(?:per|for)\s+(?:each(?:\s+DG\s+set)?|running\s+meter|\d+\s+[A-Za-z.]+|[A-Za-z. ]{1,24}))\s+([\d,]+(?:\.\d+)?)/gi)];
   if (rateMatches.length) {
    officialRate = parseFloat(rateMatches[rateMatches.length - 1][1].replace(/,/g, '')) || 0;
   } else {
    const bareRate = sumTail.match(/\bRate\s+([\d,]+(?:\.\d+)?)\b/i);
    if (bareRate) officialRate = parseFloat(bareRate[1].replace(/,/g, '')) || 0;
   }

   // Extract Description from prefix OR PDF page footer (after cascade, before Chapter footer)
   let description = '';
   const detPos = blockText.search(/Details?\s+of\s+cost\s+for|Taking\s+out\s*put\s*=|UNIT:/i);
   if (detPos > 0) {
    let head = blockText.slice(0, detPos).replace(/^\s*\d{1,2}\.\d+(?:\.\d+)*\s*/, '').trim();
    if (unit) head = head.replace(new RegExp(`\\s+${unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '').trim();
    if (head.length >= 6 && !/^(cum|sqm|rmt|each|nos\.?|per|Unit\s*=.*)$/i.test(head)) description = head;
   }
   if (!description && rateMatches.length) {
    const lastRm = rateMatches[rateMatches.length - 1];
    let afterRate = sumTail.slice(lastRm.index + lastRm[0].length);
    afterRate = afterRate.replace(/\bChapter\s+\d+\s*-.*$/i, '').trim();
    if (afterRate.length >= 12) description = afterRate.slice(0, 350).trim();
   }

   // Percentages (preserve explicit 0%)
   const pctMatch = (re, def) => {
    const m = blockText.match(re);
    if (!m) return def;
    const v = parseFloat(m[1]);
    return Number.isFinite(v) ? v : def;
   };
   const hasWaterLine = /Add\s+Water\s+charges|water\s*charges/i.test(sumTail);
   const waterPct = hasWaterLine
    ? pctMatch(/Add\s+Water\s+charges\s+on\s+"?W"?\s+([\d.]+)\s*%/i, pctMatch(/Add\s+([\d.]+)\s*%\s*(?:for\s+)?water/i, 0.5))
    : (/Total\s+Cost\s+[\d,.]+\s+"?X"?/i.test(sumTail) ? 0 : 0.5);
   const gstPct = (() => {
    const m = blockText.match(/on\s+account\s+of\s+GST\s+on\s+"?X"?\s+([\d.]+)/i)
     || blockText.match(/(?:Add\s+|@?\s*)([\d.]+)\s*(?:multiplying\s+factor|%)\s*(?:on\s+account\s+of\s+)?GST/i);
    if (!m) return 13.7;
    const v = parseFloat(m[1]);
    if (!Number.isFinite(v)) return 13.7;
    if (v === 0) return 0;
    return v > 0 && v < 1 ? (Math.abs(v - 0.137) < 0.0005 ? 13.7 : r2n(v * 100)) : v;
   })();
   const cpohPct = (() => {
    const m = blockText.match(/Add\s+CP\s*&?\s*OH\s+on\s+"?Y"?\s+([\d.]+)\s*(%)?/i)
     || blockText.match(/(?:Add\s+)([\d.]+)\s*%\s*(?:Contractor|C\.?P\.?|CP\s*&?\s*OH)/i);
    if (!m) return 12.5;
    const v = parseFloat(m[1]);
    if (!Number.isFinite(v)) return 12.5;
    return (!m[2] && v > 0 && v < 1) ? r2n(v * 100) : v;
   })();
   const cessPct = (() => {
    const m = blockText.match(/Add\s+Labour\s+Cess\s+on\s+"?Z"?\s+([\d.]+)\s*(%)?/i)
     || blockText.match(/(?:Add\s+)([\d.]+)\s*%\s*(?:for\s+)?(?:Labour\s+)?Cess/i);
    if (!m) return 1.0;
    const v = parseFloat(m[1]);
    if (!Number.isFinite(v)) return 1.0;
    return (!m[2] && v > 0 && v < 1) ? r2n(v * 100) : v;
   })();

   // Section anchors: match uppercase section headers strictly case-sensitively, or explicit lettered "a) Labour / b) Machinery / c) Material"
   const secAnchors = [];
   const secRe = /(?:^|\s)(?:([a-c]\)\s*(?:Labour|Machinery|Material))|\b(MATERIAL(?:\s+i\/c\s+LABOUR)?|MACHINERY(?:\s+COST)?|LABOUR)\b)/g;
   let sm;
   while ((sm = secRe.exec(blockText)) !== null) {
    if (sm.index >= detEnd && sm.index < sumPos) {
     const lbl = (sm[1] || sm[2] || '').toUpperCase();
     const sec = lbl.includes('MACHINERY') ? 'Machinery' : (lbl.includes('LABOUR') ? 'Labour' : 'Material');
     secAnchors.push({ pos: sm.index, sec });
    }
   }
   const sectionAt = pos => {
    let cur = 'Material';
    for (const a of secAnchors) { if (a.pos <= pos) cur = a.sec; }
    return cur;
   };

   // Collect anchors for standard MCD/LCD codes AND nested HSR items inside body
   const anchors = [];
   const resRe = /\b((?:B|CA|LB|PM|LS|RM|PH|EL|JB|HO)\d{2,5})\b/gi;
   let rm;
   while ((rm = resRe.exec(blockText)) !== null) {
    if (rm.index >= detEnd && rm.index < sumPos) {
     anchors.push({ pos: rm.index, end: rm.index + rm[0].length, code: rm[1].toUpperCase(), isHsr: false });
    }
   }
   const hsrLineRe = new RegExp(`(?:^|\\s)([1-9]\\d?\\.\\d+(?:\\.\\d+)*)(?=\\s+(?:Rate\\s+as\\s+per\\s+Item|[A-Za-z][^\\n]{2,80}?\\s+${AOR_UNIT_PATTERN}\\s+-?[\\d,]+(?:\\.\\d+)?\\s+(?:-?[\\d,]+(?:\\.\\d+)?|#{3,})))`, 'gi');
   let hm;
   while ((hm = hsrLineRe.exec(blockText)) !== null) {
    const pos = hm.index + hm[0].indexOf(hm[1]);
    if (pos >= detEnd && pos < sumPos) {
     const preCtx = blockText.slice(Math.max(0, pos - 28), pos);
     if (!/(?:Item\s+(?:No\.?|Number)|designation|class|grade|IS\s*:?|=|@)\s*$/i.test(preCtx)) {
      anchors.push({ pos, end: pos + hm[1].length, code: hm[1], isHsr: true });
     }
    }
   }
   anchors.sort((a, b) => a.pos - b.pos);

   const parseRowValues = (segStr, curCode, catHit) => {
    const colRe = new RegExp(`^(.+?)\\s+(${AOR_UNIT_PATTERN})\\s+(-?[\\d,]+(?:\\.\\d+)?)(?:\\s*x\\s*[A-Za-z])?\\s+(-?[\\d,]+(?:\\.\\d+)?|#{3,})(?:\\s+(-?[\\d,]+(?:\\.\\d+)?))?(.*)$`, 'i');
    const colMatch = segStr.match(colRe);
    if (colMatch) {
     const qv = parseFloat(colMatch[3].replace(/,/g, '')) || 0;
     const amtV = colMatch[5] ? parseFloat(colMatch[5].replace(/,/g, '')) : NaN;
     let rv = /#{3,}/.test(colMatch[4]) ? NaN : parseFloat(colMatch[4].replace(/,/g, ''));
     if ((Number.isNaN(rv) || rv === 0) && Number.isFinite(amtV) && qv !== 0) rv = r2n(amtV / qv);
     if (!Number.isFinite(rv)) rv = 0;
     return { matched: true, name: colMatch[1].trim(), unit: colMatch[2].trim(), qty: qv, rate: rv, tail: (colMatch[6] || '').trim() };
    }
    // Right-side numeric tuple fallback (avoids grabbing pipe dia/mm from description left side)
    const numTokens = [...segStr.matchAll(/(?<![A-Za-z0-9.])(-?[\d,]+(?:\.\d+)?|#{3,})(?!\s*(?:mm|cm|m|kg|HP|KVA|TPH|KV|deg|x\d))/gi)];
    let qty = 0, rate = 0;
    const cleanNums = numTokens.slice(-3).map(m => /#{3,}/.test(m[1]) ? NaN : parseFloat(m[1].replace(/,/g, '')));
    if (cleanNums.length === 3 && Number.isFinite(cleanNums[0]) && Number.isFinite(cleanNums[2])) {
     qty = cleanNums[0];
     rate = Number.isFinite(cleanNums[1]) ? cleanNums[1] : (qty ? r2n(cleanNums[2] / qty) : 0);
    } else if (cleanNums.length >= 2 && Number.isFinite(cleanNums[0]) && Number.isFinite(cleanNums[1])) {
     qty = cleanNums[0];
     rate = /^LS/i.test(curCode) && Math.abs(cleanNums[0] - cleanNums[1]) < 0.01 ? 1 : cleanNums[1];
    } else if (cleanNums.length === 1 && Number.isFinite(cleanNums[0])) {
     qty = cleanNums[0];
     rate = /^LS/i.test(curCode) ? 1 : (+catHit?.rate || 0);
    }
    const splitIdx = numTokens.length >= 2 ? numTokens[Math.max(0, numTokens.length - 3)].index : segStr.length;
    const rawName = segStr.slice(0, splitIdx).trim() || segStr.replace(/[\d.,-]+/g, ' ').replace(/\s+/g, ' ').trim();
    return { matched: false, name: rawName.slice(0, 95) || curCode, unit: '', qty, rate, tail: '' };
   };

   const extractExtraTailRows = (tailStr, kind, prevAmt) => {
    const extras = [];
    if (!tailStr || tailStr.length < 4) return extras;
    // Scan uncoded LS rows (e.g., "Carriage LS 4000 4000", "Colour pigment & White cement LS 50")
    const lsRe = /\b([A-Za-z][A-Za-z0-9 &,/().-]{2,60}?)\s+LS\s+(-?[\d,]+(?:\.\d+)?)(?:\s+(-?[\d,]+(?:\.\d+)?))?/gi;
    let lm;
    while ((lm = lsRe.exec(tailStr)) !== null) {
     const nm = lm[1].trim();
     if (/^(?:Total|Material|Labour|Machinery|Cost|Add|Less)$/i.test(nm)) continue;
     const v1 = parseFloat(lm[2].replace(/,/g, '')) || 0;
     const v2 = lm[3] ? (parseFloat(lm[3].replace(/,/g, '')) || 0) : 0;
     const amt = (lm[3] && v1 !== 1 && Math.abs(v1 - v2) < 0.01) ? v1 : (lm[3] ? v1 * v2 : v1);
     extras.push({ kind, code: 'LS004', name: nm, unit: 'LS', qty: amt, rate: 1 });
    }
    // Scan percentage surcharge/wastage/cartage/consumables rows (e.g. "Wastage @ 10% % 10% 1250 125", "Add 30% for fittings on (P) 471")
    const pctPatterns = [
     /(Wastage|Cartage|Extra\s+for\s+scatter[^@%]{0,35}|Consumables[^@%]{0,35})\s*@?\s*(-?[\d.]+)\s*(?:%|per\s*cent)(?:\s*%\s*-?[\d.]+%?)?(?:\s+of\s*\([a-z]+\))?(?:\s+([\d,]+(?:\.\d+)?))?(?:\s+([\d,]+(?:\.\d+)?))?/gi,
     /\b(Add|Less)\s+([\d.]+)\s*(?:%|per\s*cent)\s+(?:for|of)\s+([^0-9]{4,55}?)\s+on\s*\([A-Z]\)\s*([\d,]+(?:\.\d+)?)\b/gi
    ];
    for (const pRe of pctPatterns) {
     let pm;
     while ((pm = pRe.exec(tailStr)) !== null) {
      if (pRe === pctPatterns[0]) {
       const pct = parseFloat(pm[2]) || 0;
       const n1 = pm[3] ? parseFloat(pm[3].replace(/,/g, '')) : NaN;
       const n2 = pm[4] ? parseFloat(pm[4].replace(/,/g, '')) : NaN;
       let base = Number.isFinite(n1) && Number.isFinite(n2) ? n1 : (Number.isFinite(n1) ? (Math.abs(n1 - prevAmt * (pct / 100)) < 2 ? prevAmt : n1) : prevAmt);
       if (base <= 0 && Number.isFinite(n1) && pct > 0) base = r2n(n1 / (pct / 100));
       if (pct !== 0 && base > 0) extras.push({ kind, code: '', name: `${pm[1].trim()} @ ${pct}%`, unit: '%', qty: pct, rate: base });
      } else {
       const sign = /^less$/i.test(pm[1]) ? -1 : 1;
       const pct = (parseFloat(pm[2]) || 0) * sign;
       const amt = parseFloat(pm[4].replace(/,/g, '')) || 0;
       const base = pct !== 0 ? r2n(amt / (Math.abs(pct) / 100)) : 0;
       if (pct !== 0 && base > 0) extras.push({ kind, code: '', name: `${pm[1]} ${Math.abs(pct)}% (${pm[3].trim()})`, unit: '%', qty: pct, rate: base });
      }
     }
    }
    return extras;
   };

   const rows = [];
   let hasDirectHsrNested = false;
   for (let i = 0; i < anchors.length; i++) {
    const cur = anchors[i];
    const nextPos = i + 1 < anchors.length ? anchors[i + 1].pos : sumPos;
    let seg = blockText.slice(cur.end, nextPos);
    const cutIdx = (() => {
     const i1 = seg.search(/\b(?:Material|Machinery|Labour|Through)\s+(?:cost|TOTAL)\b|\b(?:MATERIAL|MACHINERY|LABOUR)\s+TOTAL\b|\bCost\s+(?:per|for)\b|\bTotal\s+(?:cost|of\s+(?:materials|Labour))/i);
     const i2 = seg.search(/(?:^|\s)(?:[a-c]\)\s*(?:Labour|Machinery|Material)|\b(?:MATERIAL(?:\s+i\/c\s+LABOUR)?|MACHINERY(?:\s+COST)?|LABOUR)\b)/);
     if (i1 >= 0 && i2 >= 0) return Math.min(i1, i2);
     return i1 >= 0 ? i1 : i2;
    })();
    if (cutIdx >= 0) seg = seg.slice(0, cutIdx);
    seg = seg.trim();

    let kind = sectionAt(cur.pos);
    if (cur.isHsr) {
     hasDirectHsrNested = true;
     // Tag as direct section cost so Water/GST/CPOH/Cess cascade applies on nested W-rates as in Official PDF
     const secKind = kind;
     const parsed = parseRowValues(seg, cur.code, null);
     rows.push({
      kind: secKind,
      code: cur.code,
      name: (parsed.name || `HSR ${cur.code} (${secKind})`).replace(/\s+/g, ' ').trim(),
      unit: parsed.unit || 'Unit',
      qty: parsed.qty,
      rate: parsed.rate,
      isNestedHsr: true
     });
     const extras = extractExtraTailRows(parsed.tail, secKind, parsed.qty * parsed.rate);
     extras.forEach(ex => rows.push(ex));
     continue;
    }

    if (/^(LB|JB)/i.test(cur.code)) kind = 'Labour';
    else if (/^(PM)/i.test(cur.code) && kind === 'Material') kind = 'Machinery';
    else if (/^(B|CA|RM|PH|EL|HO)/i.test(cur.code)) kind = 'Material';

    const catHit = cat ? cat.get(cur.code) : null;
    const parsed = parseRowValues(seg, cur.code, catHit);
    let name = catHit?.name || parsed.name || cur.code;
    let resUnit = catHit?.unit || parsed.unit || (kind === 'Labour' ? 'day' : (kind === 'Machinery' ? 'hr' : 'Unit'));
    const rate = parsed.rate || (+catHit?.rate || 0);
    rows.push({
     kind,
     code: cur.code,
     name: name.replace(/\s+/g, ' ').trim(),
     unit: resUnit,
     qty: parsed.qty,
     rate
    });
    const extras = extractExtraTailRows(parsed.tail, kind, parsed.qty * rate);
    extras.forEach(ex => rows.push(ex));
   }

   return {
    itemNo,
    description,
    unit,
    baseQty,
    officialRate,
    waterPct,
    gstPct,
    cpohPct,
    cessPct,
    exclNested: !hasDirectHsrNested,
    rows
   };
  }

  // Detect multiple item blocks cleanly across "Detail(s) of cost for" and "Taking output =" headers
  const detHdrRe = /(?:Details?\s+of\s+cost\s+for|Taking\s+out\s*put\s*=)/gi;
  const starts = [];
  let dh;
  while ((dh = detHdrRe.exec(flat)) !== null) {
   const lookbackStart = Math.max(0, dh.index - 240);
   const pre = flat.slice(lookbackStart, dh.index);
   const codes = [...pre.matchAll(/(?:^|\s)([1-9]\d?\.(?!0+(?:\s|$))\d+(?:\.\d+)*)(?!\s*%)\b/g)];
   const lastCode = codes.length ? codes[codes.length - 1] : null;
   const pos = lastCode ? (lookbackStart + lastCode.index) : dh.index;
   if (!starts.length || Math.abs(pos - starts[starts.length - 1].pos) > 35) {
    starts.push({ pos, code: lastCode ? lastCode[1] : '' });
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

 // Debounced Cloud Sync Scheduler (prevents multiple Supabase RPCs per keystroke)
 const _cloudTimers = {};
 function scheduleCloudTask(key, fn, delayMs = 900) {
  if (_cloudTimers[key]) clearTimeout(_cloudTimers[key]);
  _cloudTimers[key] = setTimeout(() => {
   delete _cloudTimers[key];
   try { fn(); } catch (_) {}
  }, delayMs);
 }

 async function fetchAllTableRows(table, pageSize = 1000, maxPages = 10) {
  if (!sbClient || !sbSession?.user) return [];
  const all = [];
  for (let p = 0; p < maxPages; p++) {
   const from = p * pageSize, to = from + pageSize - 1;
   const { data, error } = await sbClient.from(table).select('*').range(from, to);
   if (error || !Array.isArray(data) || !data.length) break;
   all.push(...data);
   if (data.length < pageSize) break;
  }
  return all;
 }
 window.fetchAllSupabaseTableRows = fetchAllTableRows;

 function getCustomResources() {
  try {
   const out = [], seen = new Set();
   const push = x => {
    if (!x || !(x.name || x.desc)) return;
    const nm = String(x.name || x.desc).trim();
    const k = `${String(x.id || x.code || '').toUpperCase()}|${nm.toLowerCase()}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ ...x, id: x.id || x.code || '', name: nm, type: x.type || x.kind || 'Material', kind: x.kind || x.type || 'Material', unit: x.unit || 'Unit', rate: +x.rate || 0, custom: true });
   };
   if (Array.isArray(PREFS?.customResources)) PREFS.customResources.forEach(push);
   if (Array.isArray(PREFS?.customResCatalog)) PREFS.customResCatalog.forEach(push);
   const raw = localStorage.getItem('cm_custom_res_v1');
   const arr = raw ? JSON.parse(raw) : [];
   if (Array.isArray(arr)) arr.forEach(push);
   return out;
  } catch (_) { return []; }
 }
 function saveCustomResources(arr) {
  const clean = Array.isArray(arr) ? arr : [];
  try { localStorage.setItem('cm_custom_res_v1', JSON.stringify(clean)); } catch (_) {}
  if (typeof PREFS === 'object' && PREFS) {
   PREFS.customResources = clean;
   PREFS.customResCatalog = clean;
   if (typeof window.persistPrefsLocalAndCloud === 'function') window.persistPrefsLocalAndCloud(900);
  }
 }

 async function fetchHsrCh12Rows() {
  if (!sbClient) return [];
  const all = [];
  try {
   for (let p = 0; p < 8; p++) {
    const from = p * 1000, to = from + 999;
    const { data, error } = await sbClient.from('HSR_DB').select('*').in('Chapter', [1, 2, '1', '2']).range(from, to);
    if (error || !Array.isArray(data) || !data.length) break;
    all.push(...data);
    if (data.length < 1000) break;
   }
  } catch (_) {}
  return all;
 }

 function getAorSourcePriority(src) {
  if (typeof getSourcePriority === 'function') return getSourcePriority(src);
  const s = String(src || '').toUpperCase().trim();
  const ymd = s.match(/(?:AMEND|AMENDED|REV|CORR)[_\-\s./]*(20\d{2})[.\-_/\s]?(\d{2})[.\-_/\s]?(\d{2})/i) || s.match(/(20\d{2})[.\-_/\s](\d{2})[.\-_/\s](\d{2})/);
  if (ymd) return parseInt(ymd[1] + ymd[2] + ymd[3], 10);
  const dmy = s.match(/(\d{2})[.\-_/](\d{2})[.\-_/](20\d{2})/);
  if (dmy) return parseInt(dmy[3] + dmy[2] + dmy[1], 10);
  const yr = s.match(/\b(20\d{2})\b/);
  if (yr) return parseInt(yr[1] + '0000', 10) + (s.includes('AMEND') ? 5000 : 0);
  if (s.includes('AMEND')) return 20219999;
  return 20210000;
 }
 window.getAorSourcePriority = getAorSourcePriority;

 /** Merges Chapter 1 & 2 resource rows (MCD, LCD, HSR_DB Ch.1 & 2), keeping the LATEST Amendment per Item_No. */
 function buildLatestResCatalog(sources) {
  const map = new Map();
  const ingest = (arr, kindDefault, priorityBonus = 0) => {
   (arr || []).forEach(r => {
    const code = normCode(r.Item_No || r.item_no || r.id || '');
    if (!code) return;
    const ch = String(r.Chapter ?? r.chapter ?? '').trim();
    if (ch && ch !== '1' && ch !== '2') return;
    const src = String(r.Source || r.source || 'HSR 2021').trim();
    const pri = getAorSourcePriority(src) + priorityBonus;
    const prev = map.get(code);
    if (prev && prev._pri > pri) return;
    if (prev && prev._pri === pri && !r.Item_Description) return;
    const name = String(r.Item_Description || r.description || r.name || prev?.name || code).trim();
    const unit = String(r.Unit || r.unit || prev?.unit || 'Unit').trim();
    const rateVal = r.Through ?? r.Rate ?? r.rate;
    const rate = rateVal !== undefined && rateVal !== null && rateVal !== '' ? (+rateVal || 0) : (prev?.rate || 0);
    const chKind = ch === '2' ? 'Material' : (ch === '1' ? 'Labour' : kindDefault);
    const kind = classifyResourceKind(code, chKind);
    map.set(code, { code, name, unit, rate, kind, source: src, chapter: ch || (kind === 'Material' ? '2' : '1'), _pri: pri });
   });
  };
  (sources || []).forEach(([arr, defKind, bonus]) => ingest(arr, defKind, bonus || 0));
  const list = [...map.values()].map(({ _pri, ...rest }) => rest);
  const cleanMap = new Map(list.map(x => [x.code, x]));
  return { list, map: cleanMap };
 }
 window.buildLatestResCatalog = buildLatestResCatalog;

 let AOR_STATIC_LOADED = false;
 const AOR_SHEETS_MAP = new Map();
 async function loadAorHsrDb(force = false) {
  if (AOR_SHEETS_MAP.size && !force) return AOR_SHEETS_MAP;
  if ((!AOR_STATIC_LOADED || force) && window.CM_ENABLE_STATIC_AOR === true) {
   AOR_STATIC_LOADED = true;
   try {
    if (typeof fetch === 'function') {
     const r = await fetch('hsr_aor_static.json');
     if (r && r.ok) {
      const json = await r.json();
      const arr = Array.isArray(json?.items) ? json.items : (Array.isArray(json) ? json : Object.values(json?.sheetsByCode || {}));
      arr.forEach(s => {
       const c = normCode(s?.hsr_item_code || s?.code || '');
       if (c && Array.isArray(s.rows)) AOR_SHEETS_MAP.set(c, { ...s, hsr_item_code: c, _ts: s.updated_at || '' });
      });
     }
    }
   } catch (_) {}
  }
  if (sbClient) {
   try {
    const cloudRows = [];
    for (let p = 0; p < 10; p++) {
     const { data, error } = await sbClient.from('hsr_aor_sheets').select('*').range(p * 1000, p * 1000 + 999);
     if (error || !Array.isArray(data) || !data.length) break;
     cloudRows.push(...data);
     if (data.length < 1000) break;
    }
    cloudRows.forEach(s => {
     const c = normCode(s?.hsr_item_code || '');
     if (c && Array.isArray(s.rows)) AOR_SHEETS_MAP.set(c, { ...s, hsr_item_code: c });
    });
   } catch (_) {}
  }
  return AOR_SHEETS_MAP;
 }
 window.loadAorHsrDb = loadAorHsrDb;

 /** Recursively expands an item's AOR rows (including nested HSR sub-items) into flat per-1-unit Material/Labour/Machinery factors. */
 window.resolveAorFactorsTree = function resolveAorFactorsTree(hsrCode, sheetsMap = AOR_SHEETS_MAP, scale = 1, depth = 0, seen = new Set(), outMap = new Map()) {
  const c = normCode(hsrCode);
  if (!c || !(sheetsMap instanceof Map) || !sheetsMap.has(c) || seen.has(c) || depth > 6) return [...outMap.values()];
  const sheet = sheetsMap.get(c);
  const base = Math.max(1e-9, +sheet.base_qty || +sheet.baseQty || 1);
  const nextSeen = new Set(seen); nextSeen.add(c);
  (sheet.rows || []).forEach(rw => {
   if (!rw) return;
   const kLow = String(rw.kind || 'Material').trim().toLowerCase();
   if (kLow === 'note' || isPctRow(rw)) return;
   const rc = normCode(rw.code);
   const q = +rw.qty || 0;
   if (!rc || q === 0) return;
   const relFactor = r6((q / base) * scale);
   if (relFactor === 0) return;
   if ((kLow === 'hsr' || kLow === 'hsr-w' || /^\d+\.\d+(?:\.\d+)*$/.test(rc)) && sheetsMap.has(rc)) {
    resolveAorFactorsTree(rc, sheetsMap, relFactor, depth + 1, nextSeen, outMap);
    return;
   }
   if (/^\d+\.\d+(?:\.\d+)*$/.test(rc) || isLsCode(rc, rw.unit)) return;
   const kind = classifyResourceKind(rc, kLow === 'machinery' ? 'Machinery' : (kLow === 'labour' ? 'Labour' : 'Material'));
   const prev = outMap.get(rc) || { resId: rc, factor: 0, kind, name: rw.name || rc, unit: rw.unit || 'Unit', rate: +rw.rate || 0 };
   prev.factor = r6(prev.factor + relFactor);
   outMap.set(rc, prev);
  });
  return [...outMap.values()];
 };

 async function ensureResCatalogLoaded(force = false) {
  const mergeCustomIntoCatalog = () => {
   getCustomResources().forEach(cr => {
    const code = normCode(cr.code);
    if (!code) return;
    const obj = { code, name: cr.name || code, unit: cr.unit || 'Unit', rate: +cr.rate || 0, kind: cr.kind || 'Material', brand: cr.brand || '', source: 'Custom Local', isCustom: true };
    if (!RES_MAP.has(code)) { RES_MAP.set(code, obj); RES_CATALOG.push(obj); }
    else { Object.assign(RES_MAP.get(code), obj); }
   });
  };
  if (RES_LOADED && !force && RES_CATALOG.length) { mergeCustomIntoCatalog(); return RES_CATALOG; }
  if (!sbClient) { mergeCustomIntoCatalog(); return RES_CATALOG; }
  try {
   const [mcdRows, lcdRows, hsrCh12Rows] = await Promise.all([
    fetchAllTableRows('mcd', 1000, 10),
    fetchAllTableRows('lcd', 1000, 5),
    sbSession?.user ? fetchHsrCh12Rows() : Promise.resolve([])
   ]);
   const { list, map } = buildLatestResCatalog([
    [mcdRows, 'Material', 0],
    [lcdRows, 'Labour', 0],
    [hsrCh12Rows, 'Material', 1] // Same source date -> prefer amended/latest HSR_DB Ch.1 & 2 entry cleanly
   ]);
   RES_CATALOG = list;
   RES_MAP = map;
   mergeCustomIntoCatalog();
   RES_LOADED = true;
   window.RES_CATALOG_MAP = RES_MAP;
   window.RES_CATALOG_LIST = RES_CATALOG;
  } catch (_) { mergeCustomIntoCatalog(); }
  return RES_CATALOG;
 }
 window.ensureResCatalogLoaded = ensureResCatalogLoaded;

 function searchResCatalog(query, kindFilter = 'all') {
  const q = String(query || '').trim().toLowerCase();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  const hits = RES_CATALOG.filter(r => {
   if (kindFilter === 'Material' && r.kind !== 'Material') return false;
   if (kindFilter === 'Labour' && r.kind !== 'Labour') return false;
   if (kindFilter === 'Machinery' && r.kind !== 'Machinery') return false;
   if (!terms.length) return true;
   const hay = `${r.code} ${r.name} ${r.unit} ${r.kind}`.toLowerCase();
   return terms.every(t => hay.includes(t));
  });
  if (q) {
   hits.sort((a, b) => {
    const ac = a.code.toLowerCase(), bc = b.code.toLowerCase();
    const as = ac === q ? 0 : (ac.startsWith(q) ? 1 : (a.name.toLowerCase().startsWith(q) ? 2 : 3));
    const bs = bc === q ? 0 : (bc.startsWith(q) ? 1 : (b.name.toLowerCase().startsWith(q) ? 2 : 3));
    return as - bs;
   });
  }
  return hits.slice(0, 40);
 }

 async function searchHsrItemsQuick(q) {
  const txt = String(q || '').trim();
  if (!sbClient || !txt) return [];
  try {
   let data = [];
   if (window.CM_SEARCH) {
    const res = await window.CM_SEARCH.searchHsrSmart(sbClient, { query: txt, maxPages: 1 });
    data = Array.isArray(res?.rows) ? res.rows : [];
   } else {
    const chMatch = txt.match(/^(\d{1,2})\./);
    const resp = await sbClient.rpc('search_hsr_public_v2', {
     p_query: txt,
     p_chapters: chMatch ? [chMatch[1]] : null,
     p_sources: null,
     p_page: 1
    });
    data = !resp.error && Array.isArray(resp.data) ? resp.data : [];
   }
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
   const pmfd = [];

    if (sheet && Array.isArray(sheet.rows) && sheet.rows.length) {
     return {
      fromSheet: true,
      sheet,
      baseQty: +sheet.base_qty || 1,
      unit: sheet.unit || '',
      description: sheet.description || '',
      officialRate: +sheet.official_rate || 0,
      waterPct: numOrDef(sheet.water_pct, 0.5),
      gstPct: numOrDef(sheet.gst_pct, 13.7),
      cpohPct: numOrDef(sheet.cpoh_pct, 12.5),
      cessPct: numOrDef(sheet.cess_pct, 1.0),
      rows: sheet.rows.map(rw => {
       const rc = normCode(rw.code);
       const cat = RES_MAP.get(rc);
       return {
        kind: classifyResourceKind(rc, rw.kind || cat?.kind || 'Material'),
        code: rc,
        name: rw.name || cat?.name || rc,
        unit: rw.unit || cat?.unit || 'Unit',
        qty: +rw.qty || 0,
        rate: rw.rate !== undefined ? (+rw.rate || 0) : (cat?.rate || 0),
        hsrRate: cat?.rate ?? (+rw.rate || 0),
        isNestedHsr: !!rw.isNestedHsr
       };
      }),
      mfdCount: mfd.length,
      lfdCount: lfd.filter(x => !/^PM/i.test(normCode(x.labour_id))).length,
      pmfdCount: pmfd.length + lfd.filter(x => /^PM/i.test(normCode(x.labour_id))).length
     };
    }

    const rows = [], seenFac = new Set();
    mfd.forEach(r => {
     const rid = normCode(r.material_id || r.res_id || '');
     if (!rid) return;
     const cat = RES_MAP.get(rid);
     rows.push({ kind: classifyResourceKind(rid, 'Material'), code: rid, name: cat?.name || rid, unit: cat?.unit || 'Unit', qty: +r.factor || 0, rate: cat?.rate || 0, hsrRate: cat?.rate || 0 });
    });
    pmfd.forEach(r => {
     const rid = normCode(r.machinery_id || r.res_id || '');
     if (!rid) return; seenFac.add(rid);
     const cat = RES_MAP.get(rid);
     rows.push({ kind: 'Machinery', code: rid, name: cat?.name || rid, unit: cat?.unit || 'day', qty: +r.factor || 0, rate: cat?.rate || 0, hsrRate: cat?.rate || 0 });
    });
    lfd.forEach(r => {
     const rid = normCode(r.labour_id || r.res_id || '');
     if (!rid || seenFac.has(rid)) return;
     const cat = RES_MAP.get(rid);
     rows.push({ kind: classifyResourceKind(rid, cat?.kind || 'Labour'), code: rid, name: cat?.name || rid, unit: cat?.unit || 'day', qty: +r.factor || 0, rate: cat?.rate || 0, hsrRate: cat?.rate || 0 });
    });
    return {
     fromSheet: false, sheet: null, baseQty: 1, unit: '', description: '', officialRate: 0,
     waterPct: 0.5, gstPct: 13.7, cpohPct: 12.5, cessPct: 1.0, rows,
     mfdCount: mfd.length,
     lfdCount: lfd.filter(x => !/^PM/i.test(normCode(x.labour_id))).length,
     pmfdCount: pmfd.length + lfd.filter(x => /^PM/i.test(normCode(x.labour_id))).length
    };
   } catch (_) { return null; }
  }

  function bindDropKeyboardNav(inp, drop, itemSelector, onPickIdx) {
   if (!inp || !drop || inp._kbNavBound) return;
   inp._kbNavBound = true;
   inp.addEventListener('keydown', e => {
    if (drop.style.display === 'none') return;
    const items = [...drop.querySelectorAll(itemSelector)];
    if (!items.length) return;
    let cur = items.findIndex(el => el.classList.contains('is-active'));
    if (e.key === 'ArrowDown') {
     e.preventDefault();
     cur = (cur + 1) % items.length;
    } else if (e.key === 'ArrowUp') {
     e.preventDefault();
     cur = cur <= 0 ? (items.length - 1) : (cur - 1);
    } else if (e.key === 'Enter') {
     if (cur >= 0 || items.length === 1) {
      e.preventDefault();
      onPickIdx(cur >= 0 ? cur : 0);
     }
     return;
    } else if (e.key === 'Escape') {
     drop.style.display = 'none';
     return;
    } else return;
    items.forEach((el, i) => {
     const on = i === cur;
     el.classList.toggle('is-active', on);
     if (on) el.scrollIntoView({ block: 'nearest' });
    });
   });
  }

  // Shared Autocomplete Dropdown Binder
  function bindResourceSearch(inputId, dropId, kindFilterFn, onPick) {
   const inp = $(inputId), drop = $(dropId);
   if (!inp || !drop || inp._aorBound) return;
   inp._aorBound = true;
   let timer = null;
   const pickAt = idx => {
    const r = drop._hits?.[idx];
    if (r) onPick(r);
    drop.style.display = 'none';
    inp.value = '';
   };
   const show = () => {
    const kf = typeof kindFilterFn === 'function' ? kindFilterFn() : 'all';
    const hits = searchResCatalog(inp.value, kf);
    if (!hits.length) { drop.style.display = 'none'; return; }
    drop.innerHTML = hits.map((r, i) => `
     <div class="aor-ac-item" data-acidx="${i}">
      <div style="min-width:0; flex:1;">
       <span class="pill ${r.kind === 'Material' ? 'pill-blue' : (r.kind === 'Machinery' ? 'pill-amber' : 'pill-green')}" style="font-size:9.5px; padding:1px 6px; margin-right:5px;">${esc(r.code)}</span>
       <span class="aor-ac-name" style="font-weight:600;">${esc(r.name)}</span>
      </div>
      <div class="mono" style="white-space:nowrap; color:var(--primary); font-weight:700;">₹${f2(r.rate)} <span class="mu">/${esc(r.unit)}</span></div>
     </div>`).join('');
    drop.style.display = 'block';
    drop._hits = hits;
   };
   inp.addEventListener('input', async () => {
    await ensureResCatalogLoaded();
    clearTimeout(timer);
    timer = setTimeout(show, 60);
   });
   inp.addEventListener('focus', async () => {
    await ensureResCatalogLoaded();
    if (inp.value.trim().length >= 1) show();
   });
   drop.addEventListener('click', e => {
    const it = e.target.closest('[data-acidx]');
    if (!it || !drop._hits) return;
    pickAt(+it.dataset.acidx);
   });
   bindDropKeyboardNav(inp, drop, '[data-acidx]', pickAt);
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
   exclNested: true, includeLs: false, existingMfd: 0, existingLfd: 0, existingPmfd: 0,
   rows: []
  };

  /** Shared "+ Add" dropdown menu + HSR Item Quick Search picker for Costimator sheet UX. */
  function bindAorAddMenu(btnId, menuId, hsrBtnId, hsrDrawerId, hsrInpId) {
   const btn = $(btnId), menu = $(menuId);
   if (!btn || !menu || btn._addMenuBound) return;
   btn._addMenuBound = true;
   btn.addEventListener('click', e => {
    e.stopPropagation();
    menu.classList.toggle('open');
   });
   menu.addEventListener('click', () => menu.classList.remove('open'));
   document.addEventListener('click', e => {
    if (e.target !== btn && !menu.contains(e.target)) menu.classList.remove('open');
   });
   $(hsrBtnId)?.addEventListener('click', () => {
    const drw = $(hsrDrawerId); if (!drw) return;
    drw.style.display = drw.style.display === 'none' ? 'block' : 'none';
    if (drw.style.display === 'block') $(hsrInpId)?.focus();
   });
  }

  function bindHsrQuickPicker(inpId, dropId, drawerId, onPickHsr) {
   const inp = $(inpId), drop = $(dropId);
   if (!inp || !drop || inp._hqBound) return;
   inp._hqBound = true;
   let t = null;
   const pickAt = async idx => {
    const h = drop._hits?.[idx];
    drop.style.display = 'none'; inp.value = '';
    if ($(drawerId)) $(drawerId).style.display = 'none';
    if (!h) return;
    const rw = makeNestedHsrRow(h);
    onPickHsr(rw);
    // Link underlying AOR (Mat/Lab/Mach factors, zero double tax) in background if saved
    await linkNestedHsrAor(rw.code);
   };
   inp.addEventListener('input', () => {
    clearTimeout(t);
    const q = inp.value.trim(); if (!q) { drop.style.display = 'none'; return; }
    t = setTimeout(async () => {
     const hits = await searchHsrItemsQuick(q);
     if (!hits.length) { drop.style.display = 'none'; return; }
     drop._hits = hits;
     drop.innerHTML = hits.map((x, i) => `<div class="aor-ac-item" data-hqidx="${i}"><div style="min-width:0;flex:1;"><b>${esc(x.item_no)}</b> <span class="pill pill-gray" style="font-size:9.5px;padding:0 5px;">${esc(x.source || 'HSR')}</span> ${esc(String(x.description || '').slice(0, 88))}</div><div class="mono" style="white-space:nowrap;">₹${f2(x.through_rate || x.rate || 0)}/${esc(x.unit)}</div></div>`).join('');
     drop.style.display = 'block';
    }, 180);
   });
   drop.addEventListener('click', e => {
    const it = e.target.closest('[data-hqidx]'); if (!it || !drop._hits) return;
    pickAt(+it.dataset.hqidx);
   });
   bindDropKeyboardNav(inp, drop, '[data-hqidx]', pickAt);
   document.addEventListener('click', e => { if (e.target !== inp && !drop.contains(e.target)) drop.style.display = 'none'; });
  }

  function makeNestedHsrRow(hit) {
   const code = String(hit.code || hit.item_no || '').trim();
   const rawDesc = String(hit.desc || hit.description || '').trim();
   const title = /^Rate\s+as\s+per\s+Item/i.test(rawDesc)
    ? rawDesc
    : `Rate as per Item No. ${code}${rawDesc ? ` — ${rawDesc}` : ''}`;
   const rt = hit.rate !== undefined ? +hit.rate : (+hit.through_rate || 0);
   return { kind: 'HSR', code, name: title, unit: hit.unit || 'Unit', qty: 1, rate: rt, hsrRate: rt, isNestedHsr: true };
  }

  async function linkNestedHsrAor(code) {
   const c = normCode(code);
   if (!c) return false;
   if (!AOR_SHEETS_MAP.has(c)) {
    const det = await fetchHsrRecipeDetails(code);
    if (det && det.rows?.length) {
     AOR_SHEETS_MAP.set(c, { hsr_item_code: c, base_qty: det.baseQty || 1, rows: det.rows });
    }
   }
   try { updateAdmAorOutputs(); } catch (_) {}
   try { updateArStudioOutputs(); } catch (_) {}
   return AOR_SHEETS_MAP.has(c);
  }

  /**
   * Shared CivilMate Blended AOR Table Row Renderer (Admin HSR AOR & User Non-SOR AR Studio).
   * Columns: Item Code | Description | Qty | Unit | Rate | Amount | Marking | Actions (↑ ↓ ×)
   * Preserves [data-${fldAttr}] / [data-${idxAttr}] / [${amtAttr}] contracts so in-place typing never rebuilds DOM.
   */
  function renderAorTableRowsHtml(rows, opts) {
   if (!rows || !rows.length) {
    return `<tr><td colspan="8" class="c mu" style="padding:24px 14px;">${opts.emptyHtml}</td></tr>`;
   }
   const kinds = opts.kinds || ['Material', 'Machinery', 'Labour', 'HSR', 'HSR-W', 'Note'];
   const mkLabel = { Material: 'Mat', Labour: 'Lab', Machinery: 'Mach', HSR: 'A (HSR)', 'HSR-W': 'W (HSR)', Note: 'Note' };
   const mkCls = { HSR: 'mk-a', 'HSR-W': 'mk-a', Labour: 'mk-lab', Machinery: 'mk-mach', Material: 'mk-mat', Note: '' };
   return rows.map((rw, idx) => {
    const k = rw.kind || 'Material';
    const isNote = k.toLowerCase() === 'note';
    const amt = isNote ? 0 : calcAorRowAmt(rw);
    const inclNote = rw.overriddenGstMode === 'incl' && opts.arMode === 'hsr2021' ? ' (Incl. GST ⚠️)' : '';
    const lsSkip = opts.includeLs === false && isLsCode(rw.code, rw.unit);
    const markSel = `<select class="aor-mk-sel ${mkCls[k] || 'mk-mat'}" title="Costing Marking / Category" data-${opts.fldAttr}="kind" data-${opts.idxAttr}="${idx}">${kinds.map(o => `<option value="${o}" ${k === o ? 'selected' : ''}>${mkLabel[o] || o}</option>`).join('')}</select>`;
    const rowActs = `<div class="aor-row-acts">
     <button type="button" class="aor-act-btn" title="Move Up" onclick="window.${opts.moveFn}(${idx},-1)" ${idx === 0 ? 'disabled' : ''}>↑</button>
     <button type="button" class="aor-act-btn" title="Move Down" onclick="window.${opts.moveFn}(${idx},1)" ${idx === rows.length - 1 ? 'disabled' : ''}>↓</button>
     <button type="button" class="aor-act-btn del" title="Remove row" onclick="window.${opts.delFn}(${idx})">×</button>
    </div>`;

    if (isNote) {
     return `<tr class="is-note">
      <td class="mono mu" style="font-size:11px;padding-left:10px;">NOTE</td>
      <td colspan="5"><input class="aor-cell-inp" data-${opts.fldAttr}="name" data-${opts.idxAttr}="${idx}" value="${esc(rw.name || '')}" placeholder="Enter section heading or working description note..." style="font-style:italic;font-weight:600;background:#fff;"></td>
      <td>${markSel}</td>
      <td class="r">${rowActs}</td>
     </tr>`;
    }

    const rc = normCode(rw.code);
    const hasLinkedAor = (k === 'HSR' || k === 'HSR-W') && rc && AOR_SHEETS_MAP.has(rc);
    const badges = [
     hasLinkedAor ? '<span class="pill pill-green" style="font-size:9.5px;padding:0 5px;">AOR linked</span>' : '',
     lsSkip ? '<span class="pill pill-amber" style="font-size:9.5px;padding:0 5px;">LS excl.</span>' : '',
     rw.overriddenBy ? `<span class="pill ${inclNote ? 'pill-amber' : 'pill-green'}" style="font-size:9.5px;padding:0 5px;">Market: ${esc(rw.overriddenBy)}${inclNote}</span>` : ''
    ].filter(Boolean).join(' ');

    return `<tr class="${rw.overriddenBy ? 'is-ovr' : ''}" style="${lsSkip ? 'opacity:0.72;' : ''}">
     <td><input class="aor-cell-inp mono" style="font-weight:700;font-size:11.5px;" data-${opts.fldAttr}="code" data-${opts.idxAttr}="${idx}" value="${esc(rw.code || '')}" placeholder="NS / —"></td>
     <td>
      <input class="aor-cell-inp" data-${opts.fldAttr}="name" data-${opts.idxAttr}="${idx}" value="${esc(rw.name || '')}" placeholder="Resource or item description">
      ${badges ? `<div style="padding-left:6px;">${badges}</div>` : ''}
     </td>
     <td><input type="number" step="0.0001" class="aor-cell-inp aor-cell-num" data-${opts.fldAttr}="qty" data-${opts.idxAttr}="${idx}" value="${rw.qty}"></td>
     <td><input class="aor-cell-inp c" style="font-size:11.5px;" data-${opts.fldAttr}="unit" data-${opts.idxAttr}="${idx}" value="${esc(rw.unit || '')}" placeholder="Unit"></td>
     <td><input type="number" step="0.01" class="aor-cell-inp aor-cell-num" data-${opts.fldAttr}="rate" data-${opts.idxAttr}="${idx}" value="${rw.rate}" style="${rw.overriddenBy ? 'color:#15803d;font-weight:700;' : ''}"></td>
     <td class="r mono" ${opts.amtAttr}="1"><b>₹${f2(amt)}</b></td>
     <td>${markSel}</td>
     <td class="r">${rowActs}</td>
    </tr>`;
   }).join('');
  }

  function updateAdmAorOutputs() {
   const body = $('admAorRowsBody');
   if (body) {
    admAorState.rows.forEach((rw, idx) => {
     const tr = body.children[idx];
     if (!tr) return;
     const amtCell = tr.querySelector('[data-aaoramt]');
     if (amtCell && String(rw.kind || '').toLowerCase() !== 'note') amtCell.innerHTML = `<b>₹${f2(calcAorRowAmt(rw))}</b>`;
     const qTxt = tr.querySelector('[data-aorqtxt]');
     if (qTxt) qTxt.textContent = String(rw.qty ?? 0);
    });
   }

   const calc = window.calcOfficialAor({
    mode: 'hsr2021', baseQty: admAorState.baseQty,
    waterPct: admAorState.waterPct, gstPct: admAorState.gstPct,
    cpohPct: admAorState.cpohPct, cessPct: admAorState.cessPct,
    exclNested: admAorState.exclNested,
    includeLs: admAorState.includeLs, roundRupee: true, rows: admAorState.rows
   });

   if ($('admAorHsrRatePill')) {
    $('admAorHsrRatePill').textContent = admAorState.officialRate ? `Official ₹${f2(admAorState.officialRate)} / ${admAorState.unit || 'Unit'}` : (admAorState.code ? `Code: ${admAorState.code}` : 'No item');
    $('admAorHsrRatePill').className = `pill ${admAorState.officialRate ? 'pill-blue' : 'pill-gray'}`;
   }

   const off = +admAorState.officialRate || 0;
   const diff = off > 0 ? (calc.finalRate - off) : 0;
   if ($('admValW')) $('admValW').textContent = `₹${f2(calc.W)}`;
   if ($('admAmtWater')) $('admAmtWater').textContent = `₹${f2(calc.waterAmt)}`;
   if ($('admValX')) $('admValX').textContent = `₹${f2(calc.X)}`;
   if ($('admAmtGst')) $('admAmtGst').textContent = `₹${f2(calc.gstAmt)}`;
   if ($('admValY')) $('admValY').textContent = `₹${f2(calc.Y)}`;
   if ($('admAmtCpoh')) $('admAmtCpoh').textContent = `₹${f2(calc.cpohAmt)}`;
   if ($('admValZ')) $('admValZ').textContent = `₹${f2(calc.Z)}`;
   if ($('admAmtCess')) $('admAmtCess').textContent = `₹${f2(calc.cessAmt)}`;
   if ($('admValSay')) $('admValSay').textContent = `₹${f2(calc.finalRate)}`;

   const vb = $('admAorVerifyBar');
   if (vb) {
    vb.innerHTML = off > 0
     ? (Math.abs(diff) <= 1
      ? `<span class="pill pill-green" style="font-size:10.5px;">✓ Matches Official ₹${f2(off)}</span>`
      : `<span class="pill pill-amber" style="font-size:10.5px;">Diff vs Official ₹${f2(off)}: ${diff >= 0 ? '+' : ''}₹${f2(diff)}</span>`)
     : '';
   }

   if ($('admAorMfdCnt')) $('admAorMfdCnt').textContent = calc.mfdRows.length;
   if ($('admAorLfdCnt')) $('admAorLfdCnt').textContent = calc.lfdRows.length;
   if ($('admAorPmfdCnt')) $('admAorPmfdCnt').textContent = calc.pmfdRows.length;
   if ($('admAorExistingPill')) {
    $('admAorExistingPill').textContent = `${calc.mfdRows.length} Mat · ${calc.lfdRows.length} Lab · ${calc.pmfdRows.length} Mach`;
    $('admAorExistingPill').className = `pill ${(calc.mfdRows.length || calc.lfdRows.length || calc.pmfdRows.length) ? 'pill-green' : 'pill-gray'}`;
   }

   if ($('admStickyOfficial')) $('admStickyOfficial').textContent = off > 0 ? `Say · per ${admAorState.unit || 'Unit'} (Official ₹${f2(off)})` : `Say · per ${admAorState.unit || 'Unit'}`;
   if ($('admStickySay')) $('admStickySay').textContent = `₹${f2(calc.finalRate)}`;

   const mkTbl = (arr, idCol) => arr.length
    ? `<table class="std" style="font-size:11px;"><thead><tr><th style="width:74px;">ID</th><th>Resource</th><th style="width:52px;">Unit</th><th class="r" style="width:82px;">Factor / 1</th></tr></thead><tbody>${arr.map(r => `<tr><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td>${esc(r.unit)}</td><td class="r mono" style="color:var(--primary);font-weight:700;">${r.factor}</td></tr>`).join('')}</tbody></table>`
    : `<div class="mu c" style="padding:12px;font-size:11.5px;">No ${idCol} rows derived.</div>`;

   if ($('admAorMfdPreview')) $('admAorMfdPreview').innerHTML = mkTbl(calc.mfdRows, 'Materials');
   if ($('admAorLfdPreview')) $('admAorLfdPreview').innerHTML = mkTbl(calc.lfdRows, 'Labour');
   if ($('admAorPmfdPreview')) $('admAorPmfdPreview').innerHTML = mkTbl(calc.pmfdRows, 'Plant & Machinery');
  }

  window._admAorMoveRow = (idx, dir) => {
   const to = idx + dir;
   if (to < 0 || to >= admAorState.rows.length) return;
   const [it] = admAorState.rows.splice(idx, 1);
   admAorState.rows.splice(to, 0, it);
   renderAdmAorWorksheet();
  };

  function renderAdmAorWorksheet() {
   const body = $('admAorRowsBody');
   if (!body) return;
   body.innerHTML = renderAorTableRowsHtml(admAorState.rows, {
    idxAttr: 'aaori', fldAttr: 'aaorf', amtAttr: 'data-aaoramt',
    moveFn: '_admAorMoveRow', delFn: '_admAorDelRow',
    includeLs: admAorState.includeLs, arMode: 'hsr2021',
    kinds: ['Material', 'Machinery', 'Labour', 'HSR', 'Note'],
    emptyHtml: 'Search an HSR Item above or click <b>+ Add ▾</b> (Description · Resources Ch. 1 &amp; 2 · HSR Item) to build this analysis.'
   });
   updateAdmAorOutputs();
  }

  window._admAorDelRow = idx => { admAorState.rows.splice(idx, 1); renderAdmAorWorksheet(); };

  /** Builds standardized Haryana PWD / CPWD official AOR printout HTML for both Admin Console and AR Studio. */
  function buildOfficialAorPrintHtml(sheet, calc, extra = {}) {
   const isHsr = calc.mode === 'hsr2021';
   const notesHtml = (sheet.rows || []).filter(r => String(r.kind || '').toLowerCase() === 'note')
    .map(r => `<tr><td colspan="6" style="background:#fffbeb;font-style:italic;font-weight:600;color:#92400e;">${esc(r.name || '')}</td></tr>`).join('');
   const secTable = (sec, label) => {
    const sub = (sheet.rows || []).filter(r => r.kind === sec || (sec === 'HSR' && r.kind === 'HSR-W'));
    if (!sub.length) return '';
    const secTotal = sec === 'Material' ? calc.matSum : (sec === 'Machinery' ? calc.machSum : (sec === 'Labour' ? calc.labSum : calc.hsrSum));
    return `<tr class="sub-tot"><td colspan="6">${label}</td></tr>` +
     sub.map(r => {
      const pct = isPctRow(r);
      const qTxt = pct ? `${f2(r.qty)}%` : f3(r.qty);
      const rTxt = `₹${f2(r.rate)}`;
      return `<tr><td class="mono">${esc(r.code || '—')}</td><td>${esc(r.name || '')}</td><td class="c">${esc(r.unit || '')}</td><td class="r mono">${qTxt}</td><td class="r mono">${rTxt}</td><td class="r mono"><b>₹${f2(calcAorRowAmt(r))}</b></td></tr>`;
     }).join('') +
     `<tr class="sub-tot"><td colspan="5" class="r">${label} Total</td><td class="r mono">₹${f2(secTotal)}</td></tr>`;
   };

   const metaBits = [
    `<b>Item Code:</b> ${esc(sheet.code || sheet.hsrRef || 'AR')}`,
    `<b>Details of Cost for:</b> ${sheet.baseQty || 1} ${esc(sheet.unit || 'Unit')}`,
    `<b>Formula:</b> ${isHsr ? 'Haryana PWD HSR 2021' : 'CPWD DAR'}`
   ];
   if (extra.libName) metaBits.push(`<b>Rate Library:</b> ${esc(extra.libName)}`);
   if (extra.locMeta) metaBits.push(`<b>Location:</b> ${esc(extra.locMeta)}`);

   let facHtml = '';
   if (extra.includeFactors && (calc.mfdRows?.length || calc.lfdRows?.length || calc.pmfdRows?.length)) {
    facHtml = `<div class="keep-together" style="margin-top:12px;">
     <div style="font-weight:700;font-size:11.5px;margin-bottom:4px;text-transform:uppercase;color:#1e293b;">Resource Consumption Factors (per 1 ${esc(sheet.unit || 'Unit')})</div>
     <table class="std"><thead><tr><th style="width:110px;">Category</th><th style="width:82px;">Code</th><th>Resource</th><th style="width:60px;">Unit</th><th class="r" style="width:94px;">Factor / ${esc(sheet.unit || 'Unit')}</th></tr></thead><tbody>
      ${(calc.mfdRows || []).map(r => `<tr><td>Materials</td><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r mono">${r6(r.factor)}</td></tr>`).join('')}
      ${(calc.lfdRows || []).map(r => `<tr><td>Labour</td><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r mono">${r6(r.factor)}</td></tr>`).join('')}
      ${(calc.pmfdRows || []).map(r => `<tr><td>Plant &amp; Machinery</td><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r mono">${r6(r.factor)}</td></tr>`).join('')}
     </tbody></table></div>`;
   }

   const directTotal = (calc.matSum || 0) + (calc.machSum || 0) + (calc.labSum || 0) + (calc.hsrSum || 0);
   const offRate = +sheet.officialRate || 0;
   const diff = offRate > 0 ? (calc.finalRate - offRate) : 0;
   return `<div style="margin-bottom:10px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
    <div>${metaBits.join(' &nbsp;|&nbsp; ')}</div>
    <div style="margin-top:4px;"><b>Description:</b> ${esc(sheet.desc || 'Analysed Rate Item')}</div>
   </div>
   <table class="std"><thead><tr><th style="width:76px;">Code</th><th>Resource / Component</th><th style="width:62px;">Unit</th><th class="r" style="width:78px;">Qty</th><th class="r" style="width:84px;">Rate (₹)</th><th class="r" style="width:94px;">Amount (₹)</th></tr></thead>
   <tbody>
    ${notesHtml}${secTable('Material', 'MATERIAL')}${secTable('Machinery', 'MACHINERY')}${secTable('Labour', 'LABOUR')}${secTable('HSR', 'NESTED HSR ITEMS')}
    <tr class="tot"><td colspan="5" class="r">Total Direct Cost for ${sheet.baseQty || 1} ${esc(sheet.unit || 'Unit')}</td><td class="r mono">₹${f2(directTotal)}</td></tr>
   </tbody></table>
   <div class="keep-together">
    <table class="std" style="max-width:540px;margin-left:auto;margin-top:10px;"><tbody>
     <tr><td>Direct Cost per ${esc(sheet.unit || 'Unit')} (W = T ÷ ${sheet.baseQty || 1})</td><td class="r mono"><b>₹ ${f2(calc.W)}</b></td></tr>
     <tr><td>Add ${calc.waterPct}% Water Charges → Sub-Total (X)</td><td class="r mono">₹ ${f2(calc.waterAmt)} → <b>₹ ${f2(calc.X)}</b></td></tr>
     ${isHsr
      ? `<tr><td>Add ${calc.gstPct}% GST Multiplying Factor → (Y)</td><td class="r mono">₹ ${f2(calc.gstAmt)} → <b>₹ ${f2(calc.Y)}</b></td></tr>
         <tr><td>Add ${calc.cpohPct}% CP&amp;OH → (Z)</td><td class="r mono">₹ ${f2(calc.cpohAmt)} → <b>₹ ${f2(calc.Z)}</b></td></tr>
         <tr><td>Add ${calc.cessPct}% Labour Cess</td><td class="r mono">₹ ${f2(calc.cessAmt)}</td></tr>`
      : `<tr><td>Add ${calc.cpohPct}% CP&amp;OH → (Y)</td><td class="r mono">₹ ${f2(calc.cpohAmt)} → <b>₹ ${f2(calc.Y)}</b></td></tr>
         <tr><td>Add ${calc.cessPct}% Labour Cess → (Z)</td><td class="r mono">₹ ${f2(calc.cessAmt)} → <b>₹ ${f2(calc.Z)}</b></td></tr>
         <tr><td>Add ${calc.gstPct}% GST</td><td class="r mono">₹ ${f2(calc.gstAmt)}</td></tr>`}
     <tr><td>Exact Through Rate (Before Rounding)</td><td class="r mono">₹ ${f2(calc.rawFinal)}</td></tr>
     <tr class="gt"><td>Final Analysed Rate per ${esc(sheet.unit || 'Unit')}${calc.roundRupee ? ' (Say)' : ''}</td><td class="r mono">₹ ${f2(calc.finalRate)}</td></tr>
     ${offRate > 0 ? `<tr><td>Official Published HSR Rate (Variance)</td><td class="r mono">₹ ${f2(offRate)} (${diff >= 0 ? '+' : ''}₹${f2(diff)})</td></tr>` : ''}
    </tbody></table>
   </div>${facHtml}`;
  }

  function syncAdmAorInputsFromState() {
   if ($('admAorItemCode')) $('admAorItemCode').value = admAorState.code;
   if ($('admAorUnit')) $('admAorUnit').value = admAorState.unit;
   if ($('admAorOfficialRate')) $('admAorOfficialRate').value = admAorState.officialRate || '';
   if ($('admAorItemDesc')) $('admAorItemDesc').value = admAorState.desc || '';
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
    $('admAorExistingPill').textContent = `MFD: ${admAorState.existingMfd} • LFD: ${admAorState.existingLfd} • PMFD: ${admAorState.existingPmfd || 0}`;
    $('admAorExistingPill').className = `pill ${(admAorState.existingMfd || admAorState.existingLfd || admAorState.existingPmfd) ? 'pill-green' : 'pill-gray'}`;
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
    admAorState.existingPmfd = det.pmfdCount || 0;
    if (det.rows.length) {
     admAorState.baseQty = det.baseQty || 1;
     admAorState.waterPct = numOrDef(det.waterPct, 0.5);
     admAorState.gstPct = numOrDef(det.gstPct, 13.7);
     admAorState.cpohPct = numOrDef(det.cpohPct, 12.5);
     admAorState.cessPct = numOrDef(det.cessPct, 1.0);
     admAorState.exclNested = !det.rows.some(r => r.isNestedHsr);
     admAorState.rows = det.rows;
     toast(det.fromSheet ? `Loaded saved AOR sheet for ${c}` : `Loaded ${det.rows.length} existing MFD/LFD/PMFD rows for ${c}`);
    }
   }
   syncAdmAorInputsFromState();
   renderAdmAorWorksheet();
  }

  async function loadSavedAdmAorList() {
   if (!sbClient || !sbSession?.user) return;
   try {
    const { data, error } = await sbClient.from('hsr_aor_sheets').select('hsr_item_code,description,unit,base_qty,mfd_count,lfd_count,computed_rate,official_rate,updated_at').order('updated_at', { ascending: false }).limit(200);
    if (error) return;
    AOR_SHEETS_CACHE = data || [];
    if ($('admAorSavedCnt')) $('admAorSavedCnt').textContent = AOR_SHEETS_CACHE.length;
    if ($('admAorSavedDrawer')) {
     $('admAorSavedDrawer').innerHTML = AOR_SHEETS_CACHE.length
      ? AOR_SHEETS_CACHE.map(s => `<div class="aor-ac-item" onclick="window._admPickSavedAor('${escJsAttr(s.hsr_item_code)}')"><div><b>${esc(s.hsr_item_code)}</b> <span class="mu">(${esc(s.unit)}, Base ${s.base_qty})</span> — ${esc((s.description || '').slice(0, 75))}</div><div class="mono" style="white-space:nowrap;">₹${f2(s.computed_rate)} • M:${s.mfd_count}/L:${s.lfd_count}</div></div>`).join('')
      : '<div class="mu c" style="padding:8px;font-size:11.5px;">No saved AOR sheets yet.</div>';
    }
   } catch (_) {}
  }
  window._admPickSavedAor = code => {
   if ($('admAorSavedDrawer')) $('admAorSavedDrawer').style.display = 'none';
   admLoadHsrCodeForAor(code);
  };

  function buildAdmAorSql(code, mfdRows, lfdRows, pmfdRows = []) {
   const escSql = s => String(s || '').replace(/'/g, "''");
   const lines = [
    `DELETE FROM public.mfd WHERE lower(hsr_item_code) = lower('${escSql(code)}');`,
    `DELETE FROM public.lfd WHERE lower(hsr_item_code) = lower('${escSql(code)}');`,
    `DELETE FROM public.pmfd WHERE lower(hsr_item_code) = lower('${escSql(code)}');`
   ];
   mfdRows.forEach(r => lines.push(`INSERT INTO public.mfd (hsr_item_code, material_id, factor) VALUES ('${escSql(code)}', '${escSql(r.resource_id)}', ${r.factor});`));
   lfdRows.forEach(r => lines.push(`INSERT INTO public.lfd (hsr_item_code, labour_id, factor) VALUES ('${escSql(code)}', '${escSql(r.resource_id)}', ${r.factor});`));
   (pmfdRows || []).forEach(r => lines.push(`INSERT INTO public.pmfd (hsr_item_code, machinery_id, factor) VALUES ('${escSql(code)}', '${escSql(r.resource_id)}', ${r.factor});`));
   return lines.join('\n');
  }

  function bindAdmAorEvents() {
   if (bindAdmAorEvents._done) return;
   bindAdmAorEvents._done = true;
   bindSharedResModals();

   // HSR autocomplete with keyboard navigation
   const hInp = $('admAorHsrSearch'), hDrop = $('admAorHsrDrop');
   if (hInp && hDrop) {
    let t = null;
    const pickHsrAt = idx => {
     const h = hDrop._hits?.[idx];
     hDrop.style.display = 'none'; hInp.value = '';
     if (h) admLoadHsrCodeForAor(h.item_no, h);
    };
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
     }, 200);
    });
    hDrop.addEventListener('click', e => {
     const it = e.target.closest('[data-hidx]');
     if (!it || !hDrop._hits) return;
     pickHsrAt(+it.dataset.hidx);
    });
    bindDropKeyboardNav(hInp, hDrop, '[data-hidx]', pickHsrAt);
    document.addEventListener('click', e => { if (e.target !== hInp && !hDrop.contains(e.target)) hDrop.style.display = 'none'; });
   }

   bindAorAddMenu('btnAdmAddMenu', 'admAddMenuDrop', 'btnAdmOpenHsrPick', 'admHsrPickDrawer', 'admHsrQuickSearch');
   bindHsrQuickPicker('admHsrQuickSearch', 'admHsrQuickDrop', 'admHsrPickDrawer', rw => {
    admAorState.rows.push(rw);
    renderAdmAorWorksheet();
   });

   // In-place card edits — NEVER destroy DOM while typing!
   $('admAorRowsBody')?.addEventListener('input', e => {
    const t = e.target; if (t.dataset.aaori === undefined) return;
    const rw = admAorState.rows[+t.dataset.aaori]; if (!rw) return;
    const fld = t.dataset.aaorf;
    if (t.type === 'number') {
     rw[fld] = (t.value === '' || t.value === '-') ? 0 : (Number.isFinite(+t.value) ? +t.value : 0);
    } else {
     rw[fld] = fld === 'code' ? normCode(t.value) : t.value;
    }
    updateAdmAorOutputs();
   });
   $('admAorRowsBody')?.addEventListener('change', e => {
    const t = e.target; if (t.dataset.aaori === undefined) return;
    if (t.dataset.aaorf === 'code' || t.dataset.aaorf === 'unit' || t.dataset.aaorf === 'kind') renderAdmAorWorksheet();
   });

   [['admAorItemCode', 'code'], ['admAorItemDesc', 'desc'], ['admAorUnit', 'unit'], ['admAorOfficialRate', 'officialRate'], ['admAorBaseQty', 'baseQty'], ['admAorWater', 'waterPct'], ['admAorGst', 'gstPct'], ['admAorCpoh', 'cpohPct'], ['admAorCess', 'cessPct']].forEach(([id, k]) => {
    $(id)?.addEventListener('input', () => {
     const el = $(id);
     admAorState[k] = el.type === 'number' ? ((el.value === '' || el.value === '-') ? 0 : (Number.isFinite(+el.value) ? +el.value : 0)) : el.value;
     updateAdmAorOutputs();
    });
   });
   $('admAorItemCode')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); admLoadHsrCodeForAor($('admAorItemCode')?.value); }
   });
   $('admAorIncludeLs')?.addEventListener('change', e => { admAorState.includeLs = e.target.checked; renderAdmAorWorksheet(); });

   const admDrawers = [['btnAdmTogglePaste', 'admPasteDrawer'], ['btnAdmTogglePdf', 'admPdfDrawer'], ['btnAdmToggleExpand', 'admExpandDrawer']];
   admDrawers.forEach(([btnId, drwId]) => {
    $(btnId)?.addEventListener('click', () => {
     const drw = $(drwId); if (!drw) return;
     const willShow = drw.style.display === 'none' || !drw.style.display;
     admDrawers.forEach(([, other]) => { if (other !== drwId && $(other)) $(other).style.display = 'none'; });
     drw.style.display = willShow ? 'block' : 'none';
    });
   });

   $('admAorFacTabBar')?.querySelectorAll('button').forEach(b => {
    b.addEventListener('click', () => {
     const tab = b.dataset.factab;
     $('admAorFacTabBar').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
     if ($('admAorMfdPreview')) $('admAorMfdPreview').style.display = tab === 'mfd' ? 'block' : 'none';
     if ($('admAorLfdPreview')) $('admAorLfdPreview').style.display = tab === 'lfd' ? 'block' : 'none';
     if ($('admAorPmfdPreview')) $('admAorPmfdPreview').style.display = tab === 'pmfd' ? 'block' : 'none';
    });
   });

   $('btnAdmAorPrint')?.addEventListener('click', () => {
    const calc = window.calcOfficialAor({ ...admAorState, mode: 'hsr2021', roundRupee: true });
    if (!admAorState.rows.length) { toast('Load or parse an AOR item first'); return; }
    const html = buildOfficialAorPrintHtml(admAorState, calc, { includeFactors: true });
    if (typeof printDocument === 'function') {
     printDocument(`HSR Official AOR — ${admAorState.code || 'Item'}`, html, 'portrait', { dept: 'Haryana PWD (B&R)', sub: 'Official HSR 2021 Analysis of Rates & Derived MFD · LFD · PMFD' });
    }
   });

   $('btnAdmAorLoadExisting')?.addEventListener('click', () => admLoadHsrCodeForAor($('admAorItemCode')?.value));
   $('btnAdmAorBrowseSaved')?.addEventListener('click', () => {
    const d = $('admAorSavedDrawer'); if (d) d.style.display = d.style.display === 'none' ? 'block' : 'none';
   });
   $('btnAdmOpenPicker')?.addEventListener('click', () => {
    openResPickerModal(items => {
     items.forEach(r => admAorState.rows.push({ kind: r.kind, code: r.code, name: r.name, unit: r.unit, qty: 1, rate: r.rate }));
     renderAdmAorWorksheet();
     toast(`Added ${items.length} resource(s) to HSR AOR!`);
    }, 'all');
   });
   $('btnAdmAddNote')?.addEventListener('click', () => {
    admAorState.rows.push({ kind: 'Note', code: '', name: 'Working / Sub-Heading Note', unit: '', qty: 0, rate: 0 });
    renderAdmAorWorksheet();
   });
   $('btnAdmAorClearRows')?.addEventListener('click', () => { admAorState.rows = []; renderAdmAorWorksheet(); });

   $('btnAdmAorParse')?.addEventListener('click', async () => {
    const raw = $('admAorPaste')?.value || '';
    if (!raw.trim()) { toast('Paste Official AOR text first'); return; }
    await ensureResCatalogLoaded();
    const parsed = window.parseOfficialAorText(raw, RES_MAP);
    if (!parsed.rows.length) { toast('Could not detect resource rows in pasted text'); return; }
    if (parsed.itemNo && !admAorState.code) admAorState.code = parsed.itemNo;
    if (parsed.description && !admAorState.desc) admAorState.desc = parsed.description;
    if (parsed.unit) admAorState.unit = parsed.unit;
    if (parsed.baseQty) admAorState.baseQty = parsed.baseQty;
    if (parsed.officialRate) admAorState.officialRate = parsed.officialRate;
    admAorState.waterPct = parsed.waterPct;
    admAorState.gstPct = parsed.gstPct;
    admAorState.cpohPct = parsed.cpohPct;
    admAorState.cessPct = parsed.cessPct;
    admAorState.exclNested = parsed.exclNested !== false;
    admAorState.rows = parsed.rows;
    syncAdmAorInputsFromState();
    renderAdmAorWorksheet();
    toast(`Parsed ${parsed.rows.length} rows (Base Qty: ${parsed.baseQty}${parsed.officialRate ? `, Official ₹${parsed.officialRate}` : ''})!`);
   });

   // Batch Verification Queue state & helpers for multi-item paste and direct Complete AORs.pdf extraction
   let admAorBatch = [];
   const makeBatchEntry = it => {
    const calc = window.calcOfficialAor({
     mode: 'hsr2021', baseQty: it.baseQty || 1,
     waterPct: it.waterPct, gstPct: it.gstPct, cpohPct: it.cpohPct, cessPct: it.cessPct,
     exclNested: it.exclNested !== false, includeLs: false, roundRupee: true, rows: it.rows || []
    });
    const off = +it.officialRate || 0;
    const diff = off > 0 ? Math.abs(calc.finalRate - off) : null;
    return { item: it, calc, officialRate: off, diff, saved: false };
   };
   const renderAdmAorBatchQueue = () => {
    const card = $('admAorBatchCard'), body = $('admAorBatchBody'), cnt = $('admAorBatchCnt');
    if (!card || !body) return;
    if (!admAorBatch.length) { card.style.display = 'none'; body.innerHTML = ''; if (cnt) cnt.textContent = '0'; return; }
    card.style.display = 'block';
    if (cnt) cnt.textContent = String(admAorBatch.length);
    body.innerHTML = admAorBatch.map((b, i) => {
     const it = b.item;
     const badge = b.saved
      ? '<span class="pill pill-green">Saved</span>'
      : (b.diff === null ? '<span class="pill pill-gray">No Official ₹</span>'
       : (b.diff <= 2 ? `<span class="pill pill-green">Exact (Δ₹${f2(b.diff)})</span>` : `<span class="pill pill-amber">Δ₹${f2(b.diff)}</span>`));
     return `<tr>
      <td><b>${esc(it.itemNo || '—')}</b></td>
      <td>${esc(it.unit || '—')}</td>
      <td class="r mono">${it.baseQty || 1}</td>
      <td class="r mono">${it.rows?.length || 0}</td>
      <td class="r mono"><b>₹${f2(b.calc.finalRate)}</b></td>
      <td class="r mono">${b.officialRate ? '₹' + f2(b.officialRate) : '—'}</td>
      <td>${badge}</td>
      <td style="white-space:nowrap;">
       <button type="button" class="btn btn-soft btn-sm" style="padding:2px 6px;" onclick="window._admBatchLoad(${i})">Load</button>
       <button type="button" class="btn btn-primary btn-sm" style="padding:2px 6px;" onclick="window._admBatchSaveOne(${i})" ${b.saved ? 'disabled' : ''}>Save</button>
      </td>
     </tr>`;
    }).join('');
   };
   const queueParsedBlocks = blocks => {
    admAorBatch = (blocks || []).filter(b => b.rows?.length).map(makeBatchEntry);
    renderAdmAorBatchQueue();
    return admAorBatch.length;
   };
   window._admBatchLoad = idx => {
    const b = admAorBatch[idx]; if (!b) return;
    const p = b.item;
    admAorState = {
     ...admAorState,
     code: p.itemNo || admAorState.code,
     desc: p.description || '',
     unit: p.unit || 'Cum',
     baseQty: p.baseQty || 1,
     officialRate: p.officialRate || 0,
     waterPct: p.waterPct, gstPct: p.gstPct, cpohPct: p.cpohPct, cessPct: p.cessPct,
     exclNested: p.exclNested !== false,
     rows: JSON.parse(JSON.stringify(p.rows || []))
    };
    syncAdmAorInputsFromState();
    renderAdmAorWorksheet();
   };
   window._admBatchSaveOne = async idx => {
    const b = admAorBatch[idx]; if (!b) return;
    const it = b.item;
    const res = await saveAdmAorToSupabase({
     code: it.itemNo, desc: it.description, unit: it.unit, baseQty: it.baseQty,
     officialRate: it.officialRate, waterPct: it.waterPct, gstPct: it.gstPct, cpohPct: it.cpohPct, cessPct: it.cessPct,
     exclNested: it.exclNested !== false, includeLs: false, rows: it.rows
    }, { skipListReload: false });
    if (res.ok) { b.saved = true; renderAdmAorBatchQueue(); toast(`Saved ${it.itemNo} (${res.mfdCount} MFD / ${res.lfdCount} LFD)`); }
    else toast(res.error || 'Save failed');
   };

   $('btnAdmAorBatchParse')?.addEventListener('click', async () => {
    const raw = $('admAorPaste')?.value || '';
    if (!raw.trim()) { toast('Paste single or multi-item AOR text first'); return; }
    await ensureResCatalogLoaded();
    const parsed = window.parseOfficialAorText(raw, RES_MAP);
    const n = queueParsedBlocks(parsed.allItems);
    if (!n) { toast('No AOR item blocks detected'); return; }
    if (n === 1) window._admBatchLoad(0);
    toast(`Queued ${n} HSR AOR item(s) for verification!`);
   });

   $('btnAdmAorBatchClear')?.addEventListener('click', () => { admAorBatch = []; renderAdmAorBatchQueue(); });

   $('btnAdmAorBatchSaveMatched')?.addEventListener('click', async () => {
    if (!sbClient || !sbSession?.user) { toast('Sign in as Admin first'); return; }
    const targets = admAorBatch.filter(b => !b.saved && b.item.itemNo && (b.diff !== null && b.diff <= 2));
    if (!targets.length) { toast('No unsaved matched items (Diff ≤ ₹2) in batch queue'); return; }
    const btn = $('btnAdmAorBatchSaveMatched'), old = btn.innerHTML;
    btn.disabled = true; btn.textContent = `Saving 0/${targets.length}...`;
    let savedCnt = 0;
    for (let i = 0; i < targets.length; i++) {
     const b = targets[i], it = b.item;
     btn.textContent = `Saving ${i + 1}/${targets.length} (${it.itemNo})...`;
     const res = await saveAdmAorToSupabase({
      code: it.itemNo, desc: it.description, unit: it.unit, baseQty: it.baseQty,
      officialRate: it.officialRate, waterPct: it.waterPct, gstPct: it.gstPct, cpohPct: it.cpohPct, cessPct: it.cessPct,
      exclNested: it.exclNested !== false, includeLs: false, rows: it.rows
     }, { skipListReload: true });
     if (res.ok) { b.saved = true; savedCnt++; }
    }
    await loadSavedAdmAorList();
    renderAdmAorBatchQueue();
    btn.disabled = false; btn.innerHTML = old;
    toast(`Saved ${savedCnt}/${targets.length} matched HSR items to Supabase!`);
   });

   $('btnAdmAorPdfExtract')?.addEventListener('click', async () => {
    const file = $('admAorPdfFile')?.files?.[0];
    const st = $('admAorPdfStatus');
    if (!file) { toast('Select Complete AORs.pdf first'); return; }
    if (!window.pdfjsLib) { toast('PDF.js is unavailable (check network)'); return; }
    let fromPg = Math.max(1, parseInt($('admAorPdfFrom')?.value || '1', 10) || 1);
    let toPg = Math.max(fromPg, parseInt($('admAorPdfTo')?.value || String(fromPg), 10) || fromPg);
    if (toPg - fromPg + 1 > 40) {
     toPg = fromPg + 39;
     if ($('admAorPdfTo')) $('admAorPdfTo').value = String(toPg);
     toast('Capped page batch at 40 pages to keep extraction responsive');
    }
    const btn = $('btnAdmAorPdfExtract'), old = btn.innerHTML;
    btn.disabled = true; btn.textContent = 'Reading PDF...';
    if (st) st.textContent = `Loading ${file.name}...`;
    try {
     await ensureResCatalogLoaded();
     const buf = await file.arrayBuffer();
     const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
     const maxPg = Math.min(toPg, pdf.numPages);
     const pageTexts = [];
     for (let p = fromPg; p <= maxPg; p++) {
      if (st) st.textContent = `Extracting page ${p} of ${maxPg}...`;
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      let lastY = null, line = '', out = [];
      for (const item of tc.items) {
       const y = Math.round((item.transform?.[5] || 0) * 2) / 2;
       if (lastY !== null && Math.abs(y - lastY) > 2) { if (line.trim()) out.push(line.trim()); line = ''; }
       line += (line && !line.endsWith(' ') ? ' ' : '') + (item.str || '');
       if (item.hasEOL) { if (line.trim()) out.push(line.trim()); line = ''; lastY = null; } else { lastY = y; }
      }
      if (line.trim()) out.push(line.trim());
      pageTexts.push(out.join('\n'));
     }
     const parsed = window.parseOfficialAorText(pageTexts.join('\n'), RES_MAP);
     const n = queueParsedBlocks(parsed.allItems);
     if (n === 1) window._admBatchLoad(0);
     if (st) st.textContent = `Done: pages ${fromPg}–${maxPg} (${pdf.numPages} total) → ${n} item(s) queued.`;
     toast(n ? `Extracted ${n} HSR AOR item(s) from pages ${fromPg}–${maxPg}!` : `No complete AOR blocks detected on pages ${fromPg}–${maxPg}`);
    } catch (err) {
     if (st) st.textContent = 'PDF read failed: ' + (err.message || err);
     toast('PDF extraction error: ' + (err.message || err));
    } finally { btn.disabled = false; btn.innerHTML = old; }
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

   /** AOR-First primary save to hsr_aor_sheets (AOR_HSR_DB). Keeps existing MFD/LFD tables safe without deleting/blocking on FK errors. */
   async function saveAdmAorToSupabase(stateObj, opts = {}) {
    if (!sbClient || !sbSession?.user) return { ok: false, error: 'Sign in as Admin first' };
    const code = String(stateObj?.code || '').trim();
    if (!code) return { ok: false, error: 'Enter HSR Item Code first' };
    if (!(stateObj?.rows || []).length) return { ok: false, error: 'Add at least one resource or HSR sub-item row first' };
    const calc = window.calcOfficialAor({ ...stateObj, mode: 'hsr2021', roundRupee: true });

    const sheetRow = {
     hsr_item_code: code,
     description: stateObj.desc || '',
     unit: stateObj.unit || '',
     base_qty: +stateObj.baseQty || 1,
     formula_mode: 'hsr2021',
     water_pct: numOrDef(stateObj.waterPct, 0.5),
     gst_pct: numOrDef(stateObj.gstPct, 13.7),
     cpoh_pct: numOrDef(stateObj.cpohPct, 12.5),
     cess_pct: numOrDef(stateObj.cessPct, 1.0),
     rows: stateObj.rows || [],
     mfd_count: calc.mfdRows.length,
     lfd_count: calc.lfdRows.length,
     pmfd_count: calc.pmfdRows.length,
     computed_rate: calc.finalRate,
     official_rate: +stateObj.officialRate || 0,
     updated_by: sbSession.user.email || '',
     updated_at: new Date().toISOString()
    };

    try {
     let { error: shErr } = await sbClient.from('hsr_aor_sheets').upsert(sheetRow, { onConflict: 'hsr_item_code' });
     if (shErr) {
      delete sheetRow.pmfd_count;
      const retry = await sbClient.from('hsr_aor_sheets').upsert(sheetRow, { onConflict: 'hsr_item_code' });
      shErr = retry.error;
     }
     if (shErr) throw shErr;
     AOR_SHEETS_MAP.set(normCode(code), { ...sheetRow, hsr_item_code: normCode(code) });

     // Best-effort non-blocking mirror to legacy MFD/LFD when factors exist (does not delete legacy rows if FK is missing)
     let syncedLegacy = false;
     if (calc.mfdRows.length || calc.lfdRows.length || calc.pmfdRows.length) {
      try {
       const [sM, sL] = await Promise.all([
        sbClient.from('mfd').select('hsr_item_code,material_id,factor').ilike('hsr_item_code', code),
        sbClient.from('lfd').select('hsr_item_code,labour_id,factor').ilike('hsr_item_code', code)
       ]);
       if (sM.error || sL.error) throw (sM.error || sL.error);
       await Promise.all([
        sbClient.from('mfd').delete().ilike('hsr_item_code', code),
        sbClient.from('lfd').delete().ilike('hsr_item_code', code)
       ]);
       const labAll = [...calc.lfdRows, ...calc.pmfdRows];
       const mRes = calc.mfdRows.length ? await sbClient.from('mfd').insert(calc.mfdRows.map(r => ({ hsr_item_code: code, material_id: r.resource_id, factor: r.factor }))) : { error: null };
       const lRes = labAll.length ? await sbClient.from('lfd').insert(labAll.map(r => ({ hsr_item_code: code, labour_id: r.resource_id, factor: r.factor }))) : { error: null };
       if (mRes.error || lRes.error) {
        await Promise.all([sbClient.from('mfd').delete().ilike('hsr_item_code', code), sbClient.from('lfd').delete().ilike('hsr_item_code', code)]);
        if ((sM.data || []).length) await sbClient.from('mfd').insert(sM.data);
        if ((sL.data || []).length) await sbClient.from('lfd').insert(sL.data);
       } else {
        syncedLegacy = true;
       }
      } catch (_) {}
     }
     if (!opts.skipListReload) await loadSavedAdmAorList();
     return { ok: true, mfdCount: calc.mfdRows.length, lfdCount: calc.lfdRows.length, pmfdCount: calc.pmfdRows.length, syncedLegacy, finalRate: calc.finalRate };
    } catch (err) {
     return { ok: false, error: err.message || 'Check hsr_aor_sheets schema & Admin RLS' };
    }
   }

  $('btnAdmAorSave')?.addEventListener('click', async () => {
   const code = ($('admAorItemCode')?.value || admAorState.code || '').trim();
   const btn = $('btnAdmAorSave'), old = btn.innerHTML;
   btn.disabled = true; btn.textContent = 'Saving...';
   const res = await saveAdmAorToSupabase({ ...admAorState, code });
   btn.disabled = false; btn.innerHTML = old;
   if (res.ok) {
    admAorState.existingMfd = res.mfdCount;
    admAorState.existingLfd = res.lfdCount;
    admAorState.existingPmfd = res.pmfdCount;
    syncAdmAorInputsFromState();
    toast(`Saved ${code} to AOR_HSR_DB (Mat:${res.mfdCount} · Lab:${res.lfdCount} · Mach:${res.pmfdCount})!`);
   } else {
    toast(res.error);
   }
  });
  }

  window.loadAdmAorStudio = async function loadAdmAorStudio(silent = false) {
   bindAdmAorEvents();
   await ensureResCatalogLoaded();
   await loadSavedAdmAorList();
   if (!silent) { syncAdmAorInputsFromState(); renderAdmAorWorksheet(); }
  };

 // Shared Resource Picker & Custom Resource Modal (used by Admin HSR AOR)
 let rpOnAddCb = null, rpKindFilter = 'all', crOnCreatedCb = null;
 const rpSelected = new Set();

 function renderResPickerBody() {
  const body = $('rpBody'); if (!body) return;
  const q = ($('rpSearch')?.value || '').trim().toLowerCase();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  const hits = RES_CATALOG.filter(r => {
   if (rpKindFilter !== 'all' && r.kind !== rpKindFilter) return false;
   if (!terms.length) return true;
   const hay = `${r.code} ${r.name} ${r.unit} ${r.kind}`.toLowerCase();
   return terms.every(t => hay.includes(t));
  }).slice(0, 120);
  body.innerHTML = hits.length ? hits.map(r => {
   const chk = rpSelected.has(r.code) ? 'checked' : '';
   const pCls = r.kind === 'Material' ? 'pill-blue' : (r.kind === 'Machinery' ? 'pill-amber' : 'pill-green');
   return `<tr>
    <td class="c"><input type="checkbox" data-rpchk="${esc(r.code)}" ${chk}></td>
    <td class="mono"><b>${esc(r.code)}</b></td>
    <td><span class="pill ${pCls}" style="font-size:9.5px;padding:1px 6px;">${esc(r.kind)}</span></td>
    <td>${esc(r.name)}${r.isCustom ? ' <span class="pill pill-gray" style="font-size:9px;padding:0 4px;">Custom</span>' : ''}</td>
    <td>${esc(r.unit)}</td>
    <td class="r mono">₹${f2(r.rate)}</td>
   </tr>`;
  }).join('') : `<tr><td colspan="6" class="c mu" style="padding:18px;">${RES_CATALOG.length ? 'No matching resources found.' : 'Sign in or click <b>+ Create Custom Resource</b> to add custom local items.'}</td></tr>`;
  if ($('rpSelCnt')) $('rpSelCnt').textContent = String(rpSelected.size);
 }

 async function openResPickerModal(onAddCb, initialKind = 'all') {
  rpOnAddCb = onAddCb;
  rpKindFilter = initialKind;
  rpSelected.clear();
  if ($('rpCheckAll')) $('rpCheckAll').checked = false;
  if ($('rpSearch')) $('rpSearch').value = '';
  $('rpKindPills')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.rpk === rpKindFilter));
  await ensureResCatalogLoaded();
  renderResPickerBody();
  $('resPickerModal')?.classList.add('open');
  $('rpSearch')?.focus();
 }

 function openCustResModal(onCreatedCb) {
  crOnCreatedCb = onCreatedCb;
  if ($('crCode')) $('crCode').value = '';
  if ($('crName')) $('crName').value = '';
  if ($('crUnit')) $('crUnit').value = 'No.';
  if ($('crRate')) $('crRate').value = '';
  if ($('crBrand')) $('crBrand').value = '';
  $('custResModal')?.classList.add('open');
  $('crName')?.focus();
 }

 function bindSharedResModals() {
  if (bindSharedResModals._done) return;
  bindSharedResModals._done = true;
  $('rpKindPills')?.addEventListener('click', e => {
   const b = e.target.closest('[data-rpk]'); if (!b) return;
   rpKindFilter = b.dataset.rpk;
   $('rpKindPills').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
   renderResPickerBody();
  });
  $('rpSearch')?.addEventListener('input', renderResPickerBody);
  $('rpBody')?.addEventListener('change', e => {
   const c = e.target.dataset.rpchk; if (!c) return;
   if (e.target.checked) rpSelected.add(c); else rpSelected.delete(c);
   if ($('rpSelCnt')) $('rpSelCnt').textContent = String(rpSelected.size);
  });
  $('rpCheckAll')?.addEventListener('change', e => {
   const checked = e.target.checked;
   $('rpBody')?.querySelectorAll('[data-rpchk]').forEach(el => {
    el.checked = checked;
    if (checked) rpSelected.add(el.dataset.rpchk); else rpSelected.delete(el.dataset.rpchk);
   });
   if ($('rpSelCnt')) $('rpSelCnt').textContent = String(rpSelected.size);
  });
  $('btnRpAddSelected')?.addEventListener('click', () => {
   const items = [...rpSelected].map(c => RES_MAP.get(c)).filter(Boolean);
   if (!items.length) { toast('Select at least one resource'); return; }
   $('resPickerModal')?.classList.remove('open');
   if (typeof rpOnAddCb === 'function') rpOnAddCb(items);
  });
  $('btnRpOpenNew')?.addEventListener('click', () => {
   openCustResModal(cr => {
    renderResPickerBody();
    rpSelected.add(cr.code);
    renderResPickerBody();
   });
  });
  $('btnCrSave')?.addEventListener('click', async () => {
   const name = ($('crName')?.value || '').trim();
   if (!name) { toast('Enter Resource Description'); return; }
   const kind = $('crKind')?.value || 'Material';
   const unit = ($('crUnit')?.value || 'No.').trim() || 'No.';
   const rate = +($('crRate')?.value || 0) || 0;
   const brand = ($('crBrand')?.value || '').trim();
   const existing = getCustomResources();
   let code = normCode($('crCode')?.value || '');
   if (!code) code = `CUST-${String(existing.length + 1).padStart(2, '0')}`;
   const rec = { code, name, kind, unit, rate, brand, isCustom: true };
   const next = [...existing.filter(x => normCode(x.code) !== code), rec];
   saveCustomResources(next);
   await ensureResCatalogLoaded();
   $('custResModal')?.classList.remove('open');
   toast(`Created custom resource ${code} (${name})`);
   if (typeof crOnCreatedCb === 'function') crOnCreatedCb(rec);
  });
 }

 window.openResPickerModal = openResPickerModal;
 window.searchHsrItemsQuick = searchHsrItemsQuick;
 window.bindSharedResModals = bindSharedResModals;
 window.searchResCatalog = searchResCatalog;
 window.fetchHsrRecipeDetails = fetchHsrRecipeDetails;
 window.linkNestedHsrAor = linkNestedHsrAor;
 window.getAorSheetsMap = () => AOR_SHEETS_MAP;
 window.calcOfficialAorRowRates = calcOfficialAor;
})();
