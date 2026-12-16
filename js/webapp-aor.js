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
   if (Array.isArray(PREFS?.customResources)) return PREFS.customResources;
   const raw = localStorage.getItem('cm_custom_res_v1');
   const arr = raw ? JSON.parse(raw) : [];
   return Array.isArray(arr) ? arr : [];
  } catch (_) { return []; }
 }
 function saveCustomResources(arr) {
  const clean = Array.isArray(arr) ? arr : [];
  try { localStorage.setItem('cm_custom_res_v1', JSON.stringify(clean)); } catch (_) {}
  if (typeof PREFS === 'object' && PREFS) {
   PREFS.customResources = clean;
   if (typeof save_rce_preferences === 'function') scheduleCloudTask('custom_res_prefs', () => save_rce_preferences(PREFS), 900);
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
  if (!AOR_STATIC_LOADED || force) {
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
   const [mcdRows, lcdRows, pmdRows, hsrCh12Rows] = await Promise.all([
    fetchAllTableRows('mcd', 1000, 10),
    fetchAllTableRows('lcd', 1000, 5),
    fetchAllTableRows('pmd', 1000, 5),
    sbSession?.user ? fetchHsrCh12Rows() : Promise.resolve([])
   ]);
   const { list, map } = buildLatestResCatalog([
    [mcdRows, 'Material', 0],
    [lcdRows, 'Labour', 0],
    [pmdRows, 'Machinery', 0],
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
   const [sheetRes, mfdRes, lfdRes, pmfdRes] = await Promise.all([
    sbClient.from('hsr_aor_sheets').select('*').ilike('hsr_item_code', hCode).limit(1),
    sbClient.from('mfd').select('*').ilike('hsr_item_code', hCode).limit(100),
    sbClient.from('lfd').select('*').ilike('hsr_item_code', hCode).limit(100),
    sbClient.from('pmfd').select('*').ilike('hsr_item_code', hCode).limit(100).then(r => r).catch(() => ({ data: [] }))
   ]);
   const sheet = !sheetRes.error && sheetRes.data && sheetRes.data[0] ? sheetRes.data[0] : null;
   const mfd = mfdRes.data || [];
   const lfd = lfdRes.data || [];
   const pmfd = pmfdRes.data || [];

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
     el.style.background = on ? '#eff6ff' : '';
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

  /**
   * Shared Costimator-style Document Card Row Renderer for both Admin HSR AOR and User Non-SOR AR Studio.
   * Preserves [data-${fldAttr}] / [data-${idxAttr}] / [${amtAttr}] contracts so in-place typing never rebuilds DOM.
   */
  function renderAorCardRowsHtml(rows, opts) {
   if (!rows || !rows.length) {
    return `<div class="mu c" style="padding:24px 14px;background:#fff;border:1px dashed #cbd5e1;border-radius:12px;">${opts.emptyHtml}</div>`;
   }
   const kinds = opts.kinds || ['Material', 'Machinery', 'Labour', 'HSR', 'HSR-W', 'Note'];
   const kindClsMap = { Material: 'is-mat', Labour: 'is-lab', Machinery: 'is-mach', HSR: 'is-hsr', 'HSR-W': 'is-hsr', Note: 'is-note' };
   return rows.map((rw, idx) => {
    const k = rw.kind || 'Material';
    const isNote = k.toLowerCase() === 'note';
    const amt = isNote ? 0 : calcAorRowAmt(rw);
    const inclNote = rw.overriddenGstMode === 'incl' && opts.arMode === 'hsr2021' ? ' (Incl. GST ⚠️)' : '';
    const lsSkip = opts.includeLs === false && isLsCode(rw.code, rw.unit);
    const kindSel = `<select class="aor-card-kind-sel" data-${opts.fldAttr}="kind" data-${opts.idxAttr}="${idx}">${kinds.map(o => `<option ${k === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    const acts = `<div class="aor-card-acts">
     <button type="button" class="aor-act-btn" title="Move Up" onclick="window.${opts.moveFn}(${idx},-1)" ${idx === 0 ? 'disabled' : ''}>↑</button>
     <button type="button" class="aor-act-btn" title="Move Down" onclick="window.${opts.moveFn}(${idx},1)" ${idx === rows.length - 1 ? 'disabled' : ''}>↓</button>
     <button type="button" class="aor-act-btn del" title="Remove Row" onclick="window.${opts.delFn}(${idx})">×</button>
    </div>`;
    if (isNote) {
     return `<div class="aor-card-row is-note">
      <div class="aor-card-main">
       <div class="aor-card-badges">${kindSel}<span class="pill pill-gray" style="font-size:10px;">HEADING / NOTE</span></div>
       <input class="aor-card-name-inp" data-${opts.fldAttr}="name" data-${opts.idxAttr}="${idx}" value="${esc(rw.name || '')}" placeholder="Enter section heading or working note..." style="font-style:italic;">
      </div>
      <div class="aor-card-right">
       <span class="mu mono" ${opts.amtAttr}="1" style="font-size:12px;">—</span>
       ${acts}
      </div>
     </div>`;
    }
    return `<div class="aor-card-row ${kindClsMap[k] || 'is-mat'}${rw.overriddenBy ? ' is-ovr' : ''}" style="${lsSkip ? 'opacity:0.72;' : ''}">
     <div class="aor-card-main">
      <div class="aor-card-badges">
       ${kindSel}
       <input class="aor-card-code-inp" data-${opts.fldAttr}="code" data-${opts.idxAttr}="${idx}" value="${esc(rw.code || '')}" placeholder="Code">
       ${k === 'HSR' ? '<span class="pill pill-gray" style="font-size:9.5px;padding:1px 6px;">A (margin-excl)</span>' : ''}
       ${lsSkip ? '<span class="pill pill-amber" style="font-size:9.5px;padding:1px 6px;">LS excluded</span>' : ''}
       ${rw.overriddenBy ? `<span class="pill ${inclNote ? 'pill-amber' : 'pill-green'}" style="font-size:9.5px;padding:1px 6px;">Local: ${esc(rw.overriddenBy)}${inclNote}</span>` : ''}
      </div>
      <input class="aor-card-name-inp" data-${opts.fldAttr}="name" data-${opts.idxAttr}="${idx}" value="${esc(rw.name || '')}" placeholder="Resource / Component Description">
     </div>
     <div class="aor-card-right">
      <div class="aor-expr-box">
       <input type="number" step="0.0001" class="aor-expr-num" title="Quantity for Base Qty" data-${opts.fldAttr}="qty" data-${opts.idxAttr}="${idx}" value="${rw.qty}">
       <input class="aor-expr-unit" title="Unit" data-${opts.fldAttr}="unit" data-${opts.idxAttr}="${idx}" value="${esc(rw.unit || '')}" placeholder="Unit">
       <span class="aor-expr-op">× ₹</span>
       <input type="number" step="0.01" class="aor-expr-num" title="Rate (₹)" data-${opts.fldAttr}="rate" data-${opts.idxAttr}="${idx}" value="${rw.rate}" style="${rw.overriddenBy ? 'color:#15803d;' : ''}">
      </div>
      <div class="aor-card-amt-box">
       <div class="aor-card-amt" ${opts.amtAttr}="1"><b>₹${f2(amt)}</b></div>
      </div>
      ${acts}
     </div>
    </div>`;
   }).join('');
  }

  /** Resolves an HSR item by code via quickLookupItem for insertion as nested 'A' row. */
  async function lookupHsrRowForAor(code) {
   const c = String(code || '').trim();
   if (!c) return null;
   const hit = typeof quickLookupItem === 'function' ? await quickLookupItem(c) : null;
   if (!hit || hit === 'OPEN_NS_PICKER') { toast(`HSR "${c}" not found`); return null; }
   const rt = hit.rate !== undefined ? +hit.rate : (+hit.through_rate || 0);
   return { kind: 'HSR', code: hit.code || hit.item_no || c, name: hit.desc || hit.description || c, unit: hit.unit || 'Unit', qty: 1, rate: rt, hsrRate: rt };
  }

  function updateAdmAorOutputs() {
   const body = $('admAorRowsBody');
   if (body) {
    admAorState.rows.forEach((rw, idx) => {
     const tr = body.children[idx];
     if (!tr) return;
     const amtCell = tr.querySelector('[data-aaoramt]');
     if (amtCell && String(rw.kind || '').toLowerCase() !== 'note') amtCell.innerHTML = `<b>₹${f2(calcAorRowAmt(rw))}</b>`;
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
    $('admAorHsrRatePill').textContent = admAorState.officialRate ? `HSR Official: ₹${f2(admAorState.officialRate)} / ${admAorState.unit || 'Unit'}` : (admAorState.code ? `Code: ${admAorState.code}` : 'No HSR item loaded');
    $('admAorHsrRatePill').className = `pill ${admAorState.officialRate ? 'pill-blue' : 'pill-gray'}`;
   }

   // Official Rate Verification Banner
   const vb = $('admAorVerifyBar');
   const off = +admAorState.officialRate || 0;
   const diff = off > 0 ? (calc.finalRate - off) : 0;
   if (vb) {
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

   // MFD, LFD & PMFD Preview Tables
   if ($('admAorMfdCnt')) $('admAorMfdCnt').textContent = calc.mfdRows.length;
   if ($('admAorLfdCnt')) $('admAorLfdCnt').textContent = calc.lfdRows.length;
   if ($('admAorPmfdCnt')) $('admAorPmfdCnt').textContent = calc.pmfdRows.length;

   const activeRowsCnt = (admAorState.rows || []).filter(r => String(r.kind || '').toLowerCase() !== 'note').length;
   const totFac = calc.mfdRows.length + calc.lfdRows.length + calc.pmfdRows.length;
   if ($('admStickyCounts')) $('admStickyCounts').textContent = `${activeRowsCnt} component(s) • ${totFac} factors`;
   if ($('admStickyBreakup')) $('admStickyBreakup').textContent = `Mat ₹${f2(calc.matUnit)} • Lab ₹${f2(calc.labUnit)} • Mach ₹${f2(calc.machUnit)} → W ₹${f2(calc.W)}`;
   if ($('admStickyOfficial')) $('admStickyOfficial').textContent = off > 0 ? `Computed / ${admAorState.unit || 'Unit'} (Official ₹${f2(off)})` : `Computed / ${admAorState.unit || 'Unit'}`;
   if ($('admStickySay')) $('admStickySay').textContent = `₹${f2(calc.finalRate)}`;

   const mkTbl = (arr, idCol) => arr.length
    ? `<table class="std" style="font-size:11px;"><thead><tr><th style="width:74px;">ID</th><th>Resource</th><th style="width:52px;">Unit</th><th class="r" style="width:82px;">Factor / 1</th></tr></thead><tbody>${arr.map(r => `<tr><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td>${esc(r.unit)}</td><td class="r mono" style="color:var(--primary);font-weight:700;">${r.factor}</td></tr>`).join('')}</tbody></table>`
    : `<div class="mu c" style="padding:12px;font-size:11.5px;">No ${idCol} rows derived.</div>`;

   if ($('admAorMfdPreview')) $('admAorMfdPreview').innerHTML = mkTbl(calc.mfdRows, 'MFD (Materials)');
   if ($('admAorLfdPreview')) $('admAorLfdPreview').innerHTML = mkTbl(calc.lfdRows, 'LFD (Labour)');
   if ($('admAorPmfdPreview')) $('admAorPmfdPreview').innerHTML = mkTbl(calc.pmfdRows, 'PMFD (Machinery)');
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
   body.innerHTML = renderAorCardRowsHtml(admAorState.rows, {
    idxAttr: 'aaori', fldAttr: 'aaorf', amtAttr: 'data-aaoramt',
    moveFn: '_admAorMoveRow', delFn: '_admAorDelRow',
    includeLs: admAorState.includeLs, arMode: 'hsr2021',
    kinds: ['Material', 'Machinery', 'Labour', 'HSR', 'Note'],
    emptyHtml: 'Search an HSR Item above, click <b>+ Add Resources</b> (Material Ch.2 · Labour LB · Machinery PM), or paste Official AOR text.'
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
     <div style="font-weight:700;font-size:11.5px;margin-bottom:4px;text-transform:uppercase;color:#1e293b;">Derived Per-1-${esc(sheet.unit || 'Unit')} Resource Factors (MFD · LFD · PMFD)</div>
     <table class="std"><thead><tr><th style="width:74px;">Table</th><th style="width:82px;">Code</th><th>Resource</th><th style="width:60px;">Unit</th><th class="r" style="width:94px;">Factor / ${esc(sheet.unit || 'Unit')}</th></tr></thead><tbody>
      ${(calc.mfdRows || []).map(r => `<tr><td>MFD (Mat)</td><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r mono">${r6(r.factor)}</td></tr>`).join('')}
      ${(calc.lfdRows || []).map(r => `<tr><td>LFD (Lab)</td><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r mono">${r6(r.factor)}</td></tr>`).join('')}
      ${(calc.pmfdRows || []).map(r => `<tr><td>PMFD (Mach)</td><td class="mono"><b>${esc(r.resource_id)}</b></td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r mono">${r6(r.factor)}</td></tr>`).join('')}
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

   // Resource picker
   bindResourceSearch('admAorResSearch', 'admAorResDrop', () => 'all', r => {
    admAorState.rows.push({ kind: r.kind, code: r.code, name: r.name, unit: r.unit, qty: 1, rate: r.rate });
    renderAdmAorWorksheet();
   });

   // In-place cell edits — NEVER destroy <tbody> DOM while typing!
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

   $('btnAdmAorExportJson')?.addEventListener('click', () => {
    const queueItems = admAorBatch.length ? admAorBatch.map(b => ({
     hsr_item_code: b.item.itemNo, description: b.item.description || '', unit: b.item.unit || '',
     base_qty: b.item.baseQty || 1, official_rate: b.officialRate || 0, computed_rate: b.calc.finalRate,
     water_pct: b.item.waterPct, gst_pct: b.item.gstPct, cpoh_pct: b.item.cpohPct, cess_pct: b.item.cessPct,
     rows: b.item.rows || [],
     derived: { mfd: b.calc.mfdRows, lfd: b.calc.lfdRows, pmfd: b.calc.pmfdRows || [] }
    })) : null;
    let payload;
    if (queueItems?.length) {
     payload = { format: 'civilmate-hsr-static-aor-v2', exportedAt: new Date().toISOString(), count: queueItems.length, items: queueItems };
    } else {
     if (!admAorState.rows.length && !admAorState.code) { toast('Load, parse, or queue HSR AOR items first'); return; }
     const calc = window.calcOfficialAor({ ...admAorState, mode: 'hsr2021', roundRupee: true });
     payload = {
      format: 'civilmate-hsr-static-aor-v2', exportedAt: new Date().toISOString(), count: 1,
      items: [{
       hsr_item_code: admAorState.code, description: admAorState.desc, unit: admAorState.unit,
       base_qty: admAorState.baseQty, official_rate: admAorState.officialRate, computed_rate: calc.finalRate,
       water_pct: admAorState.waterPct, gst_pct: admAorState.gstPct, cpoh_pct: admAorState.cpohPct, cess_pct: admAorState.cessPct,
       rows: admAorState.rows,
       derived: { mfd: calc.mfdRows, lfd: calc.lfdRows, pmfd: calc.pmfdRows || [] }
      }]
     };
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    a.download = `hsr_static_aor_${queueItems ? 'batch_' + queueItems.length : (admAorState.code || 'item').replace(/[^a-z0-9._-]/gi, '_')}.json`;
    a.click();
    toast(`Exported static HSR AOR dataset (${payload.count} item${payload.count > 1 ? 's' : ''})!`);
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
   $('btnAdmAddHsr')?.addEventListener('click', async () => {
    const rw = await lookupHsrRowForAor($('admAorHsrAddCode')?.value);
    if (!rw) return;
    admAorState.rows.push(rw);
    if ($('admAorHsrAddCode')) $('admAorHsrAddCode').value = '';
    renderAdmAorWorksheet();
   });
   $('admAorHsrAddCode')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); $('btnAdmAddHsr')?.click(); }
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

   $('btnAdmAorCopySql')?.addEventListener('click', () => {
    const code = ($('admAorItemCode')?.value || admAorState.code || '').trim();
    if (!code) { toast('Enter HSR Item Code first'); return; }
    const calc = window.calcOfficialAor({ ...admAorState, mode: 'hsr2021' });
    navigator.clipboard?.writeText(buildAdmAorSql(code, calc.mfdRows, calc.lfdRows, calc.pmfdRows));
    toast('Copied SQL INSERT statements for MFD, LFD & PMFD!');
   });

   $('btnAdmCopyAorSql')?.addEventListener('click', async () => {
    try {
     const [r1, r2] = await Promise.all([
      fetch('supabase_aor_ratelib.sql').then(r => r.ok ? r.text() : ''),
      fetch('supabase_aor_first.sql').then(r => r.ok ? r.text() : '').catch(() => '')
     ]);
     navigator.clipboard?.writeText([r1, r2].filter(Boolean).join('\n\n'));
     toast('Copied supabase_aor_ratelib.sql + supabase_aor_first.sql!');
    } catch (_) { toast('Open supabase_aor_ratelib.sql & supabase_aor_first.sql in workspace and run in Supabase SQL Editor.'); }
   });

   $('btnAdmAorSendAr')?.addEventListener('click', () => {
    loadSheetIntoArStudio({
     code: admAorState.code ? `AR-${admAorState.code}` : '',
     desc: admAorState.desc,
     unit: admAorState.unit,
     baseQty: admAorState.baseQty,
     hsrRef: admAorState.code,
     mode: 'hsr2021',
     exclNested: admAorState.exclNested,
     waterPct: admAorState.waterPct, gstPct: admAorState.gstPct, cpohPct: admAorState.cpohPct, cessPct: admAorState.cessPct,
     rows: JSON.parse(JSON.stringify(admAorState.rows))
    });
    switchView('ar-studio');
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

   // Backwards-compatible synchronous localStorage V1 mirror (without triggering duplicate cloud RPCs!)
   const v1Ns = {}, v1Res = {};
   clean.forEach(lib => {
    if (!lib || !lib.name) return;
    if (Array.isArray(lib.nsItems) && lib.nsItems.length) v1Ns[lib.name] = lib.nsItems;
    if (lib.mcdLcdRates && Object.keys(lib.mcdLcdRates).length) v1Res[lib.name] = lib.mcdLcdRates;
   });
   const kNs = uid ? uKey('cm_rate_libraries', uid) : 'cm_rate_libraries';
   try { localStorage.setItem(kNs, JSON.stringify(v1Ns)); } catch (_) {}
   if (typeof saveResOverrideLibs === 'function') saveResOverrideLibs(v1Res);

   if (typeof PREFS === 'object') {
    PREFS.rateLibraries = v1Ns;
    PREFS.rateLibrariesV2 = clean;
    if (sbClient && sbSession?.user) {
     scheduleCloudTask('prefs_ratelib', () => {
      sbClient.rpc('save_rce_preferences', { p_prefs: PREFS }).catch(() => {});
     }, 900);
    }
   }
  };

 function syncActiveRateLibCloud(lib) {
  if (!sbClient || !sbSession?.user?.id || !lib) return;
  if ($('rl2SyncStatus')) $('rl2SyncStatus').textContent = 'Saving...';
  const payload = {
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
  };
  scheduleCloudTask('rl_cloud_' + lib.id, async () => {
   try {
    if ($('rl2SyncStatus')) $('rl2SyncStatus').textContent = 'Syncing to Cloud...';
    const { error } = await sbClient.from('user_rate_libraries').upsert(payload, { onConflict: 'user_id,id' });
    if (error) throw error;
    if ($('rl2SyncStatus')) $('rl2SyncStatus').textContent = 'Synced to Cloud';
   } catch (_) {
    if ($('rl2SyncStatus')) $('rl2SyncStatus').textContent = 'Saved locally (Cloud sync unavailable)';
   }
  }, 900);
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

 function rl2VarHtml(eff, hsrRate, hasLocal) {
  if (!hasLocal || hsrRate <= 0) return '<span class="mu">—</span>';
  const pct = ((eff - hsrRate) / hsrRate) * 100;
  return `<span style="font-weight:700;color:${pct > 0.1 ? '#c5221f' : (pct < -0.1 ? '#137333' : '#64748b')};">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</span>`;
 }

 function updateRl2RowMetricsDom(tr, ov) {
  if (!tr || !ov) return;
  const hsrRate = +ov.hsrRate || 0;
  const eff = effHsrRateOfOverride(ov, hsrRate);
  const fac = +ov.factor || 1;
  const locInp = tr.querySelector('[data-rlf="localRate"]');
  if (locInp) locInp.placeholder = f2(hsrRate / fac);
  const hasLocal = ov.localRate !== '' && ov.localRate !== undefined;
  if (tr.children[5]) {
   tr.children[5].innerHTML = `<b>₹${f2(eff)}</b><div>${rl2VarHtml(eff, hsrRate, hasLocal)}</div>`;
  }
 }

 window._rl2SetPreset = (rid, localUnit, factor) => {
  const libs = window.getRateLibrariesV2();
  const lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
  lib.mcdLcdRates = lib.mcdLcdRates || {};
  const prev = lib.mcdLcdRates[rid] || {};
  const cat = RES_MAP.get(normCode(rid));
  const hsrRate = +(prev.hsrRate ?? cat?.rate) || 0;
  const oldFac = +prev.factor || 1;
  const newFac = +factor || 1;
  // Auto-convert localRate if empty or still matching the old effective HSR rate (prevents 20x ₹98,800 spike!)
  let nextLocalRate = prev.localRate;
  if (hsrRate > 0 && (nextLocalRate === '' || nextLocalRate === undefined || Math.abs((+nextLocalRate) * oldFac - hsrRate) < 0.05)) {
   nextLocalRate = r2n(hsrRate / newFac);
  }
  const updated = { ...prev, hsrRate, localUnit, factor: newFac, localRate: nextLocalRate };
  lib.mcdLcdRates[rid] = updated;
  window.saveRateLibrariesV2(libs);
  syncActiveRateLibCloud(lib);
  const tr = $('rl2ResBody')?.querySelector(`[data-rlrow="${CSS?.escape ? CSS.escape(rid) : rid}"]`);
  if (tr) {
   const uInp = tr.querySelector('[data-rlf="localUnit"]');
   const fInp = tr.querySelector('[data-rlf="factor"]');
   const lInp = tr.querySelector('[data-rlf="localRate"]');
   if (uInp) uInp.value = updated.localUnit;
   if (fInp) fInp.value = updated.factor;
   if (lInp) lInp.value = updated.localRate;
   updateRl2RowMetricsDom(tr, updated);
  } else {
   renderRateLibCanvas();
  }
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

 let activeRl2Cat = 'all';
 const rl2Selected = new Set();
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

 function updateRl2BulkBar() {
  const bar = $('rl2BulkBar'), cnt = $('rl2BulkSelCnt');
  if (!bar) return;
  bar.style.display = rl2Selected.size ? 'flex' : 'none';
  if (cnt) cnt.textContent = String(rl2Selected.size);
 }

 window._rl2Select = id => { activeRl2Id = id; rl2Selected.clear(); renderRateLibList(); renderRateLibCanvas(); };

 function renderRateLibCanvas() {
  const libs = window.getRateLibrariesV2();
  const lib = libs.find(x => x.id === activeRl2Id);
  if (!lib) {
   if ($('rl2EditorWrap')) $('rl2EditorWrap').style.display = 'none';
   if ($('rl2EmptyWrap')) {
    $('rl2EmptyWrap').style.display = 'block';
    $('rl2EmptyWrap').innerHTML = typeof renderEmptyState === 'function'
     ? renderEmptyState({ icon: 'library_books', title: 'Create Your District / Division Rate Library', subtitle: 'Maintain local market rates for Material (Ch.2), Labour (LB) & Machinery (PM) with unit conversions and custom NS/AR items.', ctaLabel: '+ Create Rate Library', ctaOnclick: "$('btnRl2New').click()" })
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

  const allEntries = Object.entries(lib.mcdLcdRates || {});
  const nsItems = lib.nsItems || [];
  if ($('rl2ResCnt')) $('rl2ResCnt').textContent = allEntries.length;
  if ($('rl2NsCnt')) $('rl2NsCnt').textContent = nsItems.length;

  $('rl2TabBar')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.rltab === activeRl2Tab));
  $('rl2CatPills')?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.rlcat === activeRl2Cat));
  if ($('rl2-pane-mcd_lcd')) $('rl2-pane-mcd_lcd').style.display = activeRl2Tab === 'mcd_lcd' ? 'block' : 'none';
  if ($('rl2-pane-ns')) $('rl2-pane-ns').style.display = activeRl2Tab === 'ns' ? 'block' : 'none';

  // Tab 1: 3-way separated Material / Labour / Machinery Market Rates
  const rowQ = ($('rl2TableSearch')?.value || '').trim().toLowerCase();
  const cStats = { Material: 0, Labour: 0, Machinery: 0 };
  const resEntries = allEntries.filter(([rid, ov]) => {
   const cat = RES_MAP.get(normCode(rid));
   const k = classifyResourceKind(rid, ov.kind || cat?.kind || 'Material');
   cStats[k] = (cStats[k] || 0) + 1;
   if (activeRl2Cat !== 'all' && k !== activeRl2Cat) return false;
   if (rowQ && !`${rid} ${ov.name || cat?.name || ''} ${ov.brand || ''}`.toLowerCase().includes(rowQ)) return false;
   return true;
  });

  if ($('rl2FooterCounts')) {
   $('rl2FooterCounts').innerHTML = `<span><b>${cStats.Material}</b> Material (Ch.2) · <b>${cStats.Labour}</b> Labour (LB/JB) · <b>${cStats.Machinery}</b> Machinery (PM)</span><span>Showing ${resEntries.length} of ${allEntries.length} resource(s)</span>`;
  }
  updateRl2BulkBar();

  if ($('rl2ResBody')) {
   $('rl2ResBody').innerHTML = resEntries.length ? resEntries.map(([rid, ov]) => {
    const cat = RES_MAP.get(normCode(rid)) || { code: rid, name: ov.name || rid, unit: ov.hsrUnit || 'Unit', rate: +ov.hsrRate || 0, kind: ov.kind || 'Material' };
    const rKind = classifyResourceKind(rid, ov.kind || cat.kind || 'Material');
    const pCls = rKind === 'Material' ? 'pill-blue' : (rKind === 'Machinery' ? 'pill-amber' : 'pill-green');
    const hsrRate = +(ov.hsrRate ?? cat.rate) || 0;
    const hsrUnit = ov.hsrUnit || cat.unit || 'Unit';
    const lUnit = ov.localUnit ?? '';
    const fac = ov.factor ?? '';
    const lRate = ov.localRate ?? '';
    const eff = effHsrRateOfOverride(ov, hsrRate);
    const hasLocal = lRate !== '' && lRate !== undefined;
    const chk = rl2Selected.has(rid) ? 'checked' : '';

    return `<tr data-rlrow="${esc(rid)}">
     <td class="c"><input type="checkbox" data-rlchk="${esc(rid)}" ${chk}></td>
     <td>
      <span class="pill ${pCls}" style="font-size:9.5px;padding:1px 5px;margin-right:4px;">${esc(rid)}</span>
      <span style="font-weight:600;font-size:12px;">${esc(ov.name || cat.name)}</span>
     </td>
     <td class="mono" style="font-size:11px;">${esc(hsrUnit)}<br><b>₹${f2(hsrRate)}</b></td>
     <td>
      <div class="rl2-unit-fac-pair">
       <input data-rlres="${esc(rid)}" data-rlf="localUnit" value="${esc(lUnit)}" placeholder="${esc(hsrUnit)}" style="padding:2px 5px;font-size:11.5px;">
       <input type="number" step="0.001" data-rlres="${esc(rid)}" data-rlf="factor" value="${esc(fac)}" placeholder="1" title="Units per 1 HSR Unit" style="text-align:right;padding:2px 5px;font-size:11.5px;">
      </div>
      ${convChipsForUnit(hsrUnit, rid)}
     </td>
     <td class="r"><input type="number" step="0.01" data-rlres="${esc(rid)}" data-rlf="localRate" value="${esc(lRate)}" placeholder="${f2(hsrRate / (+fac || 1))}" style="text-align:right;padding:2px 5px;font-size:11.5px;font-weight:700;"></td>
     <td class="r mono"><b>₹${f2(eff)}</b><div>${rl2VarHtml(eff, hsrRate, hasLocal)}</div></td>
     <td><input data-rlres="${esc(rid)}" data-rlf="brand" value="${esc(ov.brand || '')}" placeholder="Brand / Supplier" style="padding:2px 5px;font-size:11px;margin-bottom:2px;"><input type="date" data-rlres="${esc(rid)}" data-rlf="rateDate" value="${esc(ov.rateDate || lib.effectiveDate || '')}" style="padding:1px 4px;font-size:10.5px;"></td>
     <td><button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;" onclick="window._rl2DelRes('${esc(rid)}')">×</button></td>
    </tr>`;
   }).join('') : '<tr><td colspan="8" class="c mu" style="padding:18px;">Click <b>+ Add Resources</b> (multi-select Material/Labour/Machinery), search above, or click <b>+ Common</b>.</td></tr>';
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
   waterPct: numOrDef(it.analysis?.waterPct, 0.5), gstPct: numOrDef(it.analysis?.gstPct, 13.7),
   cpohPct: numOrDef(it.analysis?.cpohPct, 12.5), cessPct: numOrDef(it.analysis?.cessPct, 1.0),
   exclNested: it.analysis?.excl !== false,
   district: lib.district || '', block: lib.block || '', brand: it.brand || '',
   rows: it.analysis?.rows ? JSON.parse(JSON.stringify(it.analysis.rows)) : []
  });
  switchView('ar-studio');
 };

 function bindRateLibEvents() {
  if (bindRateLibEvents._done) return;
  bindRateLibEvents._done = true;
  bindSharedResModals();

  $('rl2Search')?.addEventListener('input', renderRateLibList);
  $('rl2TabBar')?.addEventListener('click', e => {
   const b = e.target.closest('[data-rltab]'); if (!b) return;
   activeRl2Tab = b.dataset.rltab; renderRateLibCanvas();
  });
  $('rl2CatPills')?.addEventListener('click', e => {
   const b = e.target.closest('[data-rlcat]'); if (!b) return;
   activeRl2Cat = b.dataset.rlcat; renderRateLibCanvas();
  });
  $('rl2TableSearch')?.addEventListener('input', () => renderRateLibCanvas());
  $('rl2SelectAll')?.addEventListener('change', e => {
   const chk = e.target.checked;
   $('rl2ResBody')?.querySelectorAll('[data-rlchk]').forEach(el => {
    el.checked = chk;
    if (chk) rl2Selected.add(el.dataset.rlchk); else rl2Selected.delete(el.dataset.rlchk);
   });
   updateRl2BulkBar();
  });
  $('rl2ResBody')?.addEventListener('change', e => {
   const rid = e.target.dataset.rlchk; if (!rid) return;
   if (e.target.checked) rl2Selected.add(rid); else rl2Selected.delete(rid);
   updateRl2BulkBar();
  });
  $('btnRl2OpenPicker')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   if (!lib) { toast('Create or select a Rate Library first'); return; }
   openResPickerModal(items => {
    const lList = window.getRateLibrariesV2(), lCur = lList.find(x => x.id === activeRl2Id); if (!lCur) return;
    lCur.mcdLcdRates = lCur.mcdLcdRates || {};
    let added = 0;
    items.forEach(r => {
     if (!lCur.mcdLcdRates[r.code]) {
      lCur.mcdLcdRates[r.code] = { name: r.name, kind: r.kind, hsrUnit: r.unit, hsrRate: r.rate, localUnit: r.unit, factor: 1, localRate: r.rate, brand: r.brand || '', rateDate: lCur.effectiveDate || '' };
      added++;
     }
    });
    window.saveRateLibrariesV2(lList); syncActiveRateLibCloud(lCur); renderRateLibList(); renderRateLibCanvas();
    toast(added ? `Added ${added} resource(s) to "${lCur.name}"!` : 'Selected resources already exist in this library.');
   }, activeRl2Cat);
  });
  $('btnRl2BulkApply')?.addEventListener('click', () => {
   const v = parseFloat($('rl2BulkRateInp')?.value);
   if (!Number.isFinite(v) || v < 0) { toast('Enter a valid bulk local rate'); return; }
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
   let cnt = 0;
   rl2Selected.forEach(rid => { if (lib.mcdLcdRates?.[rid]) { lib.mcdLcdRates[rid].localRate = v; cnt++; } });
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib); renderRateLibCanvas();
   toast(`Updated ${cnt} resource rate(s) to ₹${f2(v)}`);
  });
  $('btnRl2BulkReset')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
   rl2Selected.forEach(rid => {
    const ov = lib.mcdLcdRates?.[rid];
    if (ov) { ov.factor = 1; ov.localUnit = ov.hsrUnit || ''; ov.localRate = ''; }
   });
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib); renderRateLibCanvas();
   toast('Reset selected rows to HSR Base Rate');
  });
  $('btnRl2BulkDel')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
   rl2Selected.forEach(rid => delete lib.mcdLcdRates[rid]);
   rl2Selected.clear();
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib); renderRateLibList(); renderRateLibCanvas();
  });
  $('btnRl2BulkClear')?.addEventListener('click', () => { rl2Selected.clear(); renderRateLibCanvas(); });

  [['rl2Name', 'name'], ['rl2District', 'district'], ['rl2Block', 'block'], ['rl2Area', 'areaType'], ['rl2Dept', 'dept'], ['rl2Date', 'effectiveDate'], ['rl2GstMode', 'gstMode'], ['rl2Remarks', 'remarks']].forEach(([id, k]) => {
   const ev = $(id)?.tagName === 'SELECT' ? 'change' : 'input';
   $(id)?.addEventListener(ev, () => {
    const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id); if (!lib) return;
    lib[k] = $(id).value; lib.updatedAt = new Date().toISOString();
    window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib);
    if (k === 'name' || k === 'district' || k === 'block') scheduleCloudTask('rl_list_ui_' + id, renderRateLibList, 160);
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
   if (t.type === 'number') {
    lib.mcdLcdRates[rid][fld] = (t.value === '' || t.value === '-') ? '' : (Number.isFinite(+t.value) ? +t.value : '');
   } else {
    lib.mcdLcdRates[rid][fld] = t.value;
   }
   window.saveRateLibrariesV2(libs);
   syncActiveRateLibCloud(lib);
   const tr = t.closest('tr');
   if (tr && (fld === 'factor' || fld === 'localRate')) {
    updateRl2RowMetricsDom(tr, lib.mcdLcdRates[rid]);
   }
  });

  $('rl2NsBody')?.addEventListener('input', e => {
   const t = e.target; if (t.dataset.rlns === undefined) return;
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   const it = lib?.nsItems?.[+t.dataset.rlns]; if (!it) return;
   it[t.dataset.rlnsf] = (t.value === '' || t.value === '-') ? 0 : (Number.isFinite(+t.value) ? +t.value : 0);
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
   loadSheetIntoArStudio({ code: '', desc: '', unit: 'Cum', baseQty: 1, mode: 'hsr2021', district: lib?.district || '', block: lib?.block || '', rows: [] }, lib?.id || '');
   switchView('ar-studio');
  });

  $('btnRl2SeedCommon')?.addEventListener('click', async () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   if (!lib) { toast('Create or select a Rate Library first'); return; }
   await ensureResCatalogLoaded();
   lib.mcdLcdRates = lib.mcdLcdRates || {};
   const commonSeeds = [
    ['B0029', /ordinary\s*portland\s*cement|opc.*cement/i, { code: 'B0029', kind: 'Material', name: 'Ordinary Portland Cement', unit: 'tonne', rate: 4940 }],
    ['B0041', /tmt|tor\s*steel|ribbed\s*bars|fe\s*500/i, { code: 'B0041', kind: 'Material', name: 'TMT / Tor Steel Bars', unit: 'tonne', rate: 48500 }],
    ['B0036', /coarse\s*sand/i, { code: 'B0036', kind: 'Material', name: 'Coarse Sand', unit: 'cum', rate: 1120 }],
    ['B0019', /stone\s*aggregate.*20\s*mm|crushed\s*stone.*20\s*mm/i, { code: 'B0019', kind: 'Material', name: 'Crushed Stone Aggregate 20 mm', unit: 'cum', rate: 1050 }],
    ['B0021', /stone\s*aggregate.*40\s*mm|crushed\s*stone.*40\s*mm/i, { code: 'B0021', kind: 'Material', name: 'Crushed Stone Aggregate 40 mm', unit: 'cum', rate: 980 }],
    ['B0154', /first\s*class.*brick|bricks.*class/i, { code: 'B0154', kind: 'Material', name: 'First Class Bricks', unit: '1000 nos', rate: 5600 }],
    ['LB015', /\bmason\b/i, { code: 'LB015', kind: 'Labour', name: 'Mason 1st Class', unit: 'day', rate: 458 }],
    ['LB016', /\bcarpenter\b/i, { code: 'LB016', kind: 'Labour', name: 'Carpenter', unit: 'day', rate: 415 }],
    ['LB008', /\bfitter\b/i, { code: 'LB008', kind: 'Labour', name: 'Fitter 2nd Class', unit: 'day', rate: 364 }],
    ['LB009', /\bpainter\b/i, { code: 'LB009', kind: 'Labour', name: 'Painter 2nd Class', unit: 'day', rate: 364 }],
    ['LB002', /\bbeldar\b|unskilled.*mazdoor|coolie/i, { code: 'LB002', kind: 'Labour', name: 'Beldar (Unskilled Mazdoor)', unit: 'day', rate: 364 }],
    ['LB005', /\bbhishti\b/i, { code: 'LB005', kind: 'Labour', name: 'Bhishti', unit: 'day', rate: 376 }],
    ['PM001', /concrete\s*mixer/i, { code: 'PM001', kind: 'Machinery', name: 'Hire charges of Concrete Mixer', unit: 'Per day', rate: 2650 }],
    ['PM014', /hydraulic\s*excavator/i, { code: 'PM014', kind: 'Machinery', name: 'Hydraulic Excavator (3D)', unit: 'Per day', rate: 12000 }]
   ];
   let added = 0;
   commonSeeds.forEach(([code, rx, fallback]) => {
    const item = RES_MAP.get(normCode(code)) || RES_CATALOG.find(r => rx.test(r.name || '')) || fallback;
    if (!item || lib.mcdLcdRates[item.code]) return;
    lib.mcdLcdRates[item.code] = {
     name: item.name, kind: item.kind, hsrUnit: item.unit, hsrRate: +item.rate || 0,
     localUnit: item.unit, factor: 1, localRate: '', brand: '', rateDate: lib.effectiveDate || ''
    };
    added++;
   });
   window.saveRateLibrariesV2(libs); syncActiveRateLibCloud(lib); renderRateLibList(); renderRateLibCanvas();
   toast(added ? `Added ${added} common civil resource(s) to "${lib.name}"!` : 'All common civil resources are already in this library.');
  });

  $('btnRl2Print')?.addEventListener('click', () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   if (!lib) { toast('Select a Rate Library first'); return; }
   const resEntries = Object.entries(lib.mcdLcdRates || {});
   const nsItems = lib.nsItems || [];
   if (!resEntries.length && !nsItems.length) { toast('Rate Library is empty — add items first'); return; }

   const mcdRowsHtml = resEntries.map(([rid, ov], i) => {
    const hsrRate = +ov.hsrRate || 0;
    const eff = effHsrRateOfOverride(ov, hsrRate);
    const hasLocal = ov.localRate !== '' && ov.localRate !== undefined;
    const pctTxt = (hasLocal && hsrRate > 0) ? `${((eff - hsrRate) / hsrRate * 100) >= 0 ? '+' : ''}${(((eff - hsrRate) / hsrRate) * 100).toFixed(1)}%` : '—';
    return `<tr><td class="c">${i + 1}</td><td class="mono"><b>${esc(rid)}</b></td><td>${esc(ov.name || rid)}</td><td class="c">${esc(ov.hsrUnit || 'Unit')}</td><td class="r mono">₹${f2(hsrRate)}</td><td>${esc(ov.localUnit || ov.hsrUnit || '')} (×${+ov.factor || 1})</td><td class="r mono">${hasLocal ? '₹' + f2(ov.localRate) : '—'}</td><td class="r mono"><b>₹${f2(eff)}</b></td><td class="r mono">${pctTxt}</td><td>${esc(ov.brand || '—')}</td></tr>`;
   }).join('');

   const nsRowsHtml = nsItems.map((it, i) => `<tr><td class="c">${i + 1}</td><td class="mono"><b>${esc(it.code)}</b></td><td>${esc(it.desc)}</td><td class="c">${esc(it.unit)}</td><td class="r mono"><b>₹${f2(it.rate)}</b></td><td>${esc([it.brand, it.source].filter(Boolean).join(' • ') || 'Local Market')}</td></tr>`).join('');

   const metaLine = [
    lib.district ? `<b>District:</b> ${esc(lib.district)}` : '',
    lib.block ? `<b>Block:</b> ${esc(lib.block)}` : '',
    `<b>Area:</b> ${lib.areaType === 'urban' ? 'Urban' : 'Rural'}`,
    `<b>Effective Date:</b> ${esc(lib.effectiveDate || '—')}`,
    `<b>Rates:</b> ${lib.gstMode === 'incl' ? 'Incl. GST' : 'Excl. GST'}`
   ].filter(Boolean).join(' &nbsp;|&nbsp; ');

   const html = `<div style="margin-bottom:10px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
    <div>${metaLine}</div>
    ${lib.remarks ? `<div style="margin-top:4px;"><b>Remarks:</b> ${esc(lib.remarks)}</div>` : ''}
   </div>
   ${resEntries.length ? `<div style="font-weight:700;margin:8px 0 4px;">Part I — Local MCD / LCD Resource Market Rates (${resEntries.length})</div>
    <table class="std"><thead><tr><th class="c" style="width:32px;">#</th><th style="width:68px;">Code</th><th>Resource</th><th style="width:64px;">HSR Unit</th><th class="r" style="width:74px;">HSR ₹</th><th style="width:96px;">Local Unit</th><th class="r" style="width:74px;">Local ₹</th><th class="r" style="width:76px;">Eff. HSR ₹</th><th class="r" style="width:54px;">Var %</th><th style="width:92px;">Brand</th></tr></thead><tbody>${mcdRowsHtml}</tbody></table>` : ''}
   ${nsItems.length ? `<div style="font-weight:700;margin:12px 0 4px;">Part II — Custom Non-Schedule &amp; Analysed Rates (${nsItems.length})</div>
    <table class="std"><thead><tr><th class="c" style="width:32px;">#</th><th style="width:82px;">Code</th><th>Description</th><th style="width:60px;">Unit</th><th class="r" style="width:86px;">Rate (₹)</th><th style="width:140px;">Brand / Source</th></tr></thead><tbody>${nsRowsHtml}</tbody></table>` : ''}`;

   if (typeof printDocument === 'function') {
    printDocument(`Market Rate Library — ${lib.name}`, html, 'portrait', { dept: lib.dept || 'Haryana PWD (B&R)', sub: `Local Market Rate Schedule (${lib.district || 'District'} • ${lib.effectiveDate || ''})` });
   }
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

  $('btnRl2UseAr')?.addEventListener('click', async () => {
   const libs = window.getRateLibrariesV2(), lib = libs.find(x => x.id === activeRl2Id);
   if (lib) arState.appliedLibId = lib.id;
   switchView('ar-studio');
   await window.loadArStudioView();
   if (lib) {
    if ($('arRateLibSel')) $('arRateLibSel').value = lib.id;
    applyRateLibraryToArSheet(lib.id, !arState.rows.length);
    if (!arState.rows.length) toast(`"${lib.name}" selected for AR Studio — add resources to auto-price`);
   }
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
     let changed = false;
     data.forEach(r => {
      if (!byId.has(r.id)) {
       local.push({ id: r.id, name: r.name, district: r.district || '', block: r.block_tehsil || '', areaType: r.area_type || 'rural', dept: r.dept || '', gstMode: r.gst_mode || 'excl', effectiveDate: r.effective_date || '', remarks: r.remarks || '', mcdLcdRates: r.mcd_lcd_rates || {}, nsItems: r.ns_items || [], updatedAt: r.updated_at });
       changed = true;
      }
     });
     if (changed) {
      window.saveRateLibrariesV2(local);
      renderRateLibList(); renderRateLibCanvas();
     }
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
   if (sbClient && sbSession?.user) {
    scheduleCloudTask('prefs_ar_sheets', () => {
     sbClient.rpc('save_rce_preferences', { p_prefs: PREFS }).catch(() => {});
    }, 900);
   }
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
   waterPct: numOrDef(sheet.waterPct, sheet.mode === 'cpwd' ? 1 : 0.5),
   gstPct: numOrDef(sheet.gstPct, sheet.mode === 'cpwd' ? 0 : 13.7),
   cpohPct: numOrDef(sheet.cpohPct, sheet.mode === 'cpwd' ? 15 : 12.5),
   cessPct: numOrDef(sheet.cessPct, 1.0),
   appliedLibId: sheet.appliedLibId || '',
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
  // Always restore previous overridden rows first so switching Library A -> Library B never mixes leftover overrides
  arState.rows.forEach(rw => {
   if (rw.overriddenBy && rw.hsrRate !== undefined) rw.rate = +rw.hsrRate || 0;
   rw.overriddenBy = '';
   rw.overriddenGstMode = '';
  });
  arState.appliedLibId = libId || '';
  if (!libId) {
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
    rw.overriddenGstMode = lib.gstMode || 'excl';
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

 function updateArStudioOutputs() {
  const body = $('arRowsBody');
  if (body) {
   arState.rows.forEach((rw, idx) => {
    const tr = body.children[idx];
    if (!tr) return;
    const amtCell = tr.querySelector('[data-aramt]');
    if (amtCell && String(rw.kind || '').toLowerCase() !== 'note') amtCell.innerHTML = `<b>₹${f2(calcAorRowAmt(rw))}</b>`;
   });
  }
  if ($('arBaseQtyPill')) $('arBaseQtyPill').textContent = `Per ${arState.baseQty || 1} ${arState.unit || 'Unit'}`;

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

  const allFac = [
   ...(calc.mfdRows || []).map(x => ({ ...x, t: 'MFD', cls: 'pill-blue' })),
   ...(calc.lfdRows || []).map(x => ({ ...x, t: 'LFD', cls: 'pill-green' })),
   ...(calc.pmfdRows || []).map(x => ({ ...x, t: 'PMFD', cls: 'pill-amber' }))
  ];
  if ($('arFactorsCountPill')) $('arFactorsCountPill').textContent = `${allFac.length} factors`;
  if ($('arFactorsBox')) {
   $('arFactorsBox').innerHTML = allFac.length
    ? `<table class="std" style="font-size:11px;"><thead><tr><th>Code</th><th>Resource</th><th class="r">Factor / 1</th></tr></thead><tbody>${allFac.map(f => `<tr><td><span class="pill ${f.cls}" style="font-size:9px;padding:0 5px;">${esc(f.resource_id)}</span></td><td>${esc(f.name)}</td><td class="r mono"><b>${f.factor}</b> ${esc(f.unit)}</td></tr>`).join('')}</tbody></table>`
    : '<div class="mu c" style="padding:10px;font-size:11.5px;">Factors per 1 unit appear automatically here.</div>';
  }
  const activeRowsCnt = (arState.rows || []).filter(r => String(r.kind || '').toLowerCase() !== 'note').length;
  if ($('arStickyCounts')) $('arStickyCounts').textContent = `${activeRowsCnt} component(s) • ${allFac.length} factors`;
  if ($('arStickyBreakup')) $('arStickyBreakup').textContent = `Mat ₹${f2(calc.matUnit)} • Lab ₹${f2(calc.labUnit)} • Mach ₹${f2(calc.machUnit)}${calc.A > 0 ? ` • HSR(A) ₹${f2(calc.A)}` : ''} → W ₹${f2(calc.W)}`;
  if ($('arStickyUnit')) $('arStickyUnit').textContent = arState.unit || 'Unit';
  if ($('arStickySay')) $('arStickySay').textContent = `₹${f2(calc.finalRate)}`;
 }

 window._arMoveRow = (idx, dir) => {
  const to = idx + dir;
  if (to < 0 || to >= arState.rows.length) return;
  const [it] = arState.rows.splice(idx, 1);
  arState.rows.splice(to, 0, it);
  renderArStudio(false);
 };

 function renderArStudio(refreshSavedList = true) {
  const body = $('arRowsBody'); if (!body) return;
  body.innerHTML = renderAorCardRowsHtml(arState.rows, {
   idxAttr: 'ari', fldAttr: 'arf', amtAttr: 'data-aramt',
   moveFn: '_arMoveRow', delFn: '_arDelRow',
   includeLs: true, arMode: arState.mode,
   kinds: ['Material', 'Labour', 'Machinery', 'HSR', 'HSR-W', 'Note'],
   emptyHtml: 'Click <b>+ Add Resources</b> (Material Ch.2 · Labour LB · Machinery PM), <b>+ Custom Resource</b>, or <b>+ HSR Item</b> to build your Non-SOR analysis.'
  });

  updateArStudioOutputs();
  if (refreshSavedList) renderSavedArSheetsList();
 }

 window._arDelRow = idx => { arState.rows.splice(idx, 1); renderArStudio(false); };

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

  bindSharedResModals();

  $('arStepBar')?.addEventListener('click', e => {
   const b = e.target.closest('[data-arstep]'); if (!b) return;
   $('arStepBar').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
   const st = b.dataset.arstep;
   const tgt = st === '1' ? $('arStep1Wrap') : (st === '2' ? $('arStep2Wrap') : $('arStep3Wrap'));
   tgt?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
   if (st === '1') $('arCode')?.focus();
   else if (st === '2') $('arResSearch')?.focus();
   else if (st === '3') $('arRateLibSel')?.focus();
  });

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
   syncArInputsFromState(); renderArStudio(false);
  });

  $('arScopeToggle')?.addEventListener('click', e => {
   const b = e.target.closest('[data-arscope]'); if (!b) return;
   arState.scope = b.dataset.arscope; syncArInputsFromState();
  });

  // Clone HSR Search with keyboard nav
  const chInp = $('arCloneHsrSearch'), chDrop = $('arCloneHsrDrop');
  if (chInp && chDrop) {
   let t = null;
   const pickCloneAt = async idx => {
    const h = chDrop._hits?.[idx];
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
     exclNested: !det.rows.some(r => r.isNestedHsr),
     waterPct: numOrDef(det.waterPct, 0.5), gstPct: numOrDef(det.gstPct, 13.7), cpohPct: numOrDef(det.cpohPct, 12.5), cessPct: numOrDef(det.cessPct, 1.0),
     rows: det.rows
    });
    toast(`Cloned ${det.rows.length} MFD/LFD resource rows from HSR ${h.item_no}!`);
   };
   chInp.addEventListener('input', () => {
    clearTimeout(t);
    const q = chInp.value.trim(); if (!q) { chDrop.style.display = 'none'; return; }
    t = setTimeout(async () => {
     const hits = await searchHsrItemsQuick(q);
     if (!hits.length) { chDrop.style.display = 'none'; return; }
     chDrop._hits = hits;
     chDrop.innerHTML = hits.map((x, i) => `<div class="aor-ac-item" data-chidx="${i}"><div><b>${esc(x.item_no)}</b> — ${esc(String(x.description || '').slice(0, 88))}</div><div class="mono" style="white-space:nowrap;">₹${f2(x.through_rate || x.rate || 0)}/${esc(x.unit)}</div></div>`).join('');
     chDrop.style.display = 'block';
    }, 200);
   });
   chDrop.addEventListener('click', e => {
    const it = e.target.closest('[data-chidx]'); if (!it || !chDrop._hits) return;
    pickCloneAt(+it.dataset.chidx);
   });
   bindDropKeyboardNav(chInp, chDrop, '[data-chidx]', pickCloneAt);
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
    exclNested: p.exclNested !== false,
    waterPct: p.waterPct, gstPct: p.gstPct, cpohPct: p.cpohPct, cessPct: p.cessPct,
    rows: p.rows
   });
   $('arPasteDrawer').style.display = 'none';
   toast(`Parsed ${p.rows.length} AOR rows!`);
  });

  bindResourceSearch('arResSearch', 'arResDrop', () => 'all', r => {
   arState.rows.push({ kind: r.kind, code: r.code, name: r.name, unit: r.unit, qty: 1, rate: r.rate, hsrRate: r.rate });
   if (arState.appliedLibId) applyRateLibraryToArSheet(arState.appliedLibId, true);
   renderArStudio(false);
  });

  $('btnArAddHsr')?.addEventListener('click', async () => {
   const rw = await lookupHsrRowForAor($('arHsrAddCode')?.value);
   if (!rw) return;
   arState.rows.push(rw);
   if ($('arHsrAddCode')) $('arHsrAddCode').value = '';
   renderArStudio(false);
  });
  $('arHsrAddCode')?.addEventListener('keydown', e => {
   if (e.key === 'Enter') { e.preventDefault(); $('btnArAddHsr')?.click(); }
  });

  $('btnArOpenPicker')?.addEventListener('click', () => {
   openResPickerModal(items => {
    items.forEach(r => arState.rows.push({ kind: r.kind, code: r.code, name: r.name, unit: r.unit, qty: 1, rate: r.rate, hsrRate: r.rate }));
    if (arState.appliedLibId) applyRateLibraryToArSheet(arState.appliedLibId, true);
    renderArStudio(false);
    toast(`Added ${items.length} resource(s) to analysis!`);
   }, 'all');
  });

  $('btnArOpenCustRes')?.addEventListener('click', () => {
   openCustResModal(cr => {
    arState.rows.push({ kind: cr.kind, code: cr.code, name: cr.name, unit: cr.unit, qty: 1, rate: cr.rate, hsrRate: cr.rate });
    renderArStudio(false);
   });
  });

  $('btnArAddNote')?.addEventListener('click', () => {
   arState.rows.push({ kind: 'Note', code: '', name: 'Working / Sub-Heading Note', unit: '', qty: 0, rate: 0, hsrRate: 0 });
   renderArStudio(false);
  });

  $('btnArAddBlank')?.addEventListener('click', () => {
   arState.rows.push({ kind: 'Material', code: '', name: 'Custom Resource', unit: 'Unit', qty: 1, rate: 0, hsrRate: 0 });
   renderArStudio(false);
  });

  $('btnArNew')?.addEventListener('click', () => {
   loadSheetIntoArStudio({ code: '', desc: '', unit: 'Cum', baseQty: 1, mode: 'hsr2021', rows: [] });
  });

  $('arRateLibSel')?.addEventListener('change', e => applyRateLibraryToArSheet(e.target.value, false));
  $('btnArResetRates')?.addEventListener('click', () => { if ($('arRateLibSel')) $('arRateLibSel').value = ''; applyRateLibraryToArSheet('', false); });

  // In-place cell edits — NEVER destroy <tbody> DOM while typing!
  $('arRowsBody')?.addEventListener('input', e => {
   const t = e.target; if (t.dataset.ari === undefined) return;
   const rw = arState.rows[+t.dataset.ari]; if (!rw) return;
   const fld = t.dataset.arf;
   if (t.type === 'number') {
    rw[fld] = (t.value === '' || t.value === '-') ? 0 : (Number.isFinite(+t.value) ? +t.value : 0);
   } else {
    rw[fld] = t.value;
   }
   updateArStudioOutputs();
  });
  $('arRowsBody')?.addEventListener('change', e => {
   const t = e.target; if (t.dataset.ari === undefined) return;
   if (t.dataset.arf === 'kind' || t.dataset.arf === 'unit') renderArStudio(false);
  });

  [['arCode', 'code'], ['arDesc', 'desc'], ['arUnit', 'unit'], ['arBaseQty', 'baseQty'], ['arCat', 'cat'], ['arDistrict', 'district'], ['arBlock', 'block'], ['arBrand', 'brand'], ['arHsrRef', 'hsrRef'], ['arWaterPct', 'waterPct'], ['arGstPct', 'gstPct'], ['arCpohPct', 'cpohPct'], ['arCessPct', 'cessPct']].forEach(([id, k]) => {
   $(id)?.addEventListener('input', () => {
    const el = $(id);
    arState[k] = el.type === 'number' ? ((el.value === '' || el.value === '-') ? 0 : (Number.isFinite(+el.value) ? +el.value : 0)) : el.value;
    if (k === 'baseQty' || k === 'unit' || k.endsWith('Pct')) updateArStudioOutputs();
   });
  });
  $('arExclNested')?.addEventListener('change', e => { arState.exclNested = e.target.checked; updateArStudioOutputs(); });
  $('arRoundRupee')?.addEventListener('change', e => { arState.roundRupee = e.target.checked; updateArStudioOutputs(); });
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
    mfdRows: calc.mfdRows, lfdRows: calc.lfdRows, pmfdRows: calc.pmfdRows || [], rows: sheet.rows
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
     const nsRow = { Unique_ID: sheet.code, Category: nsObj.category, Item_Description: sheet.desc, Unit: sheet.unit, Rate: calc.finalRate, Source: nsObj.source, Department: nsObj.dept, District: nsObj.district, Block_Tehsil: nsObj.block, Brand_Make: nsObj.brand, Date_Item: today, analysis };
     const { error: nsErr } = await sbClient.from('NS_DB').upsert(nsRow, { onConflict: 'Unique_ID' });
     if (nsErr) {
      delete nsRow.analysis;
      await sbClient.from('NS_DB').upsert(nsRow, { onConflict: 'Unique_ID' });
     }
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
   const lib = arState.appliedLibId ? window.getRateLibrariesV2().find(x => x.id === arState.appliedLibId) : null;
   const locMeta = [arState.district, arState.block].filter(Boolean).join(' • ');
   const html = buildOfficialAorPrintHtml(arState, calc, { libName: lib?.name || '', locMeta });
   const dept = lib?.dept || PREFS.dept || 'Haryana PWD (B&R)';
   const sub = `${arState.mode === 'hsr2021' ? 'Haryana PWD HSR 2021' : 'CPWD DAR'} — Analysis of Rates${arState.cat ? ' • ' + arState.cat : ''}`;
   if (typeof printDocument === 'function') printDocument(`Analysis of Rate — ${arState.code || 'AR'}`, html, 'portrait', { dept, sub });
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
