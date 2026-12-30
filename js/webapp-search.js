/**
 * CivilMate Smart HSR & NS Search Engine (Phase 1)
 * - Natural numeric code sorting (6.1.1 < 6.1.2 < ... < 6.1.10 < 6.1.10A < 6.1.11)
 * - Hierarchical code anchoring (4.14 / 4.14.1 hits Ch. 4 first, never 14.14.1 or 36.1.8)
 * - Multi-token AND without requiring ";" + Indian PWD synonym / spacing / hyphen normalization
 * - Leaf-preserving smart snippets for long hierarchical descriptions
 * - Session-cached RPC wrapper: tries search_hsr_public_v3, gracefully falls back to smart v2
 */
(function (global) {
  'use strict';

  const CACHE_MAX = 60;
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const _cache = new Map();
  let _v3Available = null; // null = untried, true = live, false = missing (fallback to smart v2)

  function getSourcePriority(src) {
    const s = String(src || '').trim().toUpperCase();
    const ymd = s.match(/(?:AMEND|AMENDED|REV|CORR)[_\-\s./]*(20\d{2})[.\-_/\s]?(\d{2})[.\-_/\s]?(\d{2})/i)
      || s.match(/(20\d{2})[.\-_/\s](\d{2})[.\-_/\s](\d{2})/);
    if (ymd) return parseInt(ymd[1] + ymd[2] + ymd[3], 10);
    const dmy = s.match(/(\d{2})[.\-_/](\d{2})[.\-_/](20\d{2})/);
    if (dmy) return parseInt(dmy[3] + dmy[2] + dmy[1], 10);
    const yr = s.match(/\b(20\d{2})\b/);
    if (yr) return parseInt(yr[1] + '0000', 10) + (s.includes('AMEND') ? 5000 : 0);
    if (s.includes('AMEND')) return 20219999;
    return 20210000;
  }

  function compareItemNo(a, b) {
    const pa = String(a || '').trim().split('.');
    const pb = String(b || '').trim().split('.');
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const sa = pa[i] || '';
      const sb = pb[i] || '';
      if (sa === sb) continue;
      const ma = sa.match(/^(\d+)(.*)$/);
      const mb = sb.match(/^(\d+)(.*)$/);
      if (ma && mb) {
        const na = parseInt(ma[1], 10);
        const nb = parseInt(mb[1], 10);
        if (na !== nb) return na - nb;
        const cmp = ma[2].localeCompare(mb[2], undefined, { sensitivity: 'base' });
        if (cmp !== 0) return cmp;
      } else if (ma && !mb) return -1;
      else if (!ma && mb) return 1;
      else return sa.localeCompare(sb, undefined, { sensitivity: 'base' });
    }
    return 0;
  }

  const SYNONYM_MAP = {
    pcc: ['pcc', 'cement concrete', 'plain cement concrete'],
    rcc: ['rcc', 'r.c.c.', 'r.c.c', 'reinforced cement concrete'],
    dpc: ['dpc', 'damp proof course', 'damp-proof'],
    tmt: ['tmt', 'thermo-mechanically treated', 'steel reinforcement'],
    earthwork: ['earthwork', 'earth work'],
    brickwork: ['brickwork', 'brick work'],
    shuttering: ['shuttering', 'centering and shuttering', 'formwork'],
    formwork: ['formwork', 'centering and shuttering', 'shuttering'],
    plaster: ['plaster', 'plastering'],
    plastering: ['plastering', 'plaster'],
    wbm: ['wbm', 'water bound macadam'],
    wmm: ['wmm', 'wet mix macadam'],
    gsb: ['gsb', 'granular sub base', 'granular sub-base'],
    dbm: ['dbm', 'dense bituminous macadam'],
    bc: ['bc', 'bituminous concrete'],
    gi: ['gi', 'g.i.', 'galvanised', 'galvanized'],
    ms: ['ms', 'm.s.', 'mild steel'],
    sw: ['sw', 'stoneware'],
    excavation: ['excavation', 'earth work in excavation'],
    fe500: ['fe500', 'fe-500', 'fe 500', '500'],
    fe500d: ['fe500d', 'fe-500d', 'fe 500d', '500d', '500'],
    fe550: ['fe550', 'fe-550', 'fe 550', '550'],
    fe550d: ['fe550d', 'fe-550d', 'fe 550d', '550d', '550'],
    fe415: ['fe415', 'fe-415', 'fe 415', '415'],
  };

  const GENERIC_TOKENS = new Set([
    'work', 'works', 'with', 'for', 'and', 'the', 'all', 'per', 'from', 'into',
    'in', 'of', 'on', 'to', 'by', 'as', 'at', 'or', 'up', 'rate', 'rates', 'item',
    'items', 'providing', 'laying', 'fixing', 'supply', 'supplying', 'including',
    'complete', 'cement', 'concrete', 'pcc', 'rcc', 'tmt', 'brick', 'steel', 'ms', 'gi'
  ]);

  const UNIT_SPLIT_RE = /^(\d+(?:\.\d+)?)(mm|cm|m|sqm|sqmm|cum|kg|kv|kw|hp|tr|mtr|rmt|rm)$/i;
  const GRADE_RE = /^(m)[\s-]?(\d{2})$/i;
  const FE_RE = /^(fe)[\s-]?(\d{3}[a-z]?)$/i;

  function normWs(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function addUnique(arr, val) {
    const v = String(val || '').trim();
    if (v && !arr.includes(v)) arr.push(v);
  }

  function expandTokenVariants(tok) {
    const raw = String(tok || '').trim();
    if (!raw) return [];
    const low = normWs(raw);
    const out = [low];

    if (SYNONYM_MAP[low]) {
      SYNONYM_MAP[low].forEach(v => addUnique(out, v));
    }

    const compact = low.replace(/[\s-]+/g, '');
    if (SYNONYM_MAP[compact]) {
      SYNONYM_MAP[compact].forEach(v => addUnique(out, v));
    }

    // Grade hyphenation: M25 <-> M-25 <-> M 25
    const gm = low.match(GRADE_RE);
    if (gm) {
      const n = gm[2];
      addUnique(out, `m${n}`);
      addUnique(out, `m-${n}`);
      addUnique(out, `m ${n}`);
    }

    // Steel grade: Fe500 <-> Fe-500 <-> Fe 500
    const fm = low.match(FE_RE);
    if (fm) {
      const n = fm[2];
      addUnique(out, `fe${n}`);
      addUnique(out, `fe-${n}`);
      addUnique(out, `fe ${n}`);
      const numOnly = n.match(/^\d{3}/)?.[0];
      if (numOnly) addUnique(out, numOnly);
    }

    // Dimension spacing: 12mm <-> 12 mm, 1.5sqmm <-> 1.5 sqmm <-> 1.5 sq.mm
    const um = low.match(UNIT_SPLIT_RE);
    if (um) {
      const num = um[1];
      const u = um[2].toLowerCase();
      addUnique(out, `${num}${u}`);
      addUnique(out, `${num} ${u}`);
      if (u === 'sqmm') {
        addUnique(out, `${num} sq.mm`);
        addUnique(out, `${num} sq mm`);
      } else if (u === 'sqm') {
        addUnique(out, `${num} sq.m`);
      } else if (u === 'cum') {
        addUnique(out, `${num} cu.m`);
      }
    }

    // Also split space-joined multi-word pairs like "brick work" / "earth work"
    if (low === 'earth work') addUnique(out, 'earthwork');
    if (low === 'brick work') addUnique(out, 'brickwork');

    return out;
  }

  function splitInputTokens(rawQ) {
    const s = String(rawQ || '').trim();
    if (!s) return [];
    // If user used legacy semicolon separator, split by ';' first; otherwise split by spaces
    if (s.includes(';')) {
      return [...new Set(s.split(/\s*;\s*/).map(t => t.trim()).filter(Boolean))];
    }
    const rawParts = s.split(/\s+/).filter(Boolean);
    // Merge adjacent number + unit ("12" "mm" -> "12 mm") and "m" "25" -> "m-25" / "fe" "500" -> "fe-500"
    const merged = [];
    for (let i = 0; i < rawParts.length; i++) {
      const cur = rawParts[i];
      const nxt = rawParts[i + 1];
      if (nxt && /^\d+(?:\.\d+)?$/.test(cur) && /^(mm|cm|m|sqm|sqmm|sq\.mm|cum|kg|kv|kw|hp|tr)$/i.test(nxt)) {
        merged.push(`${cur} ${nxt}`);
        i++;
      } else if (nxt && /^(m|fe)$/i.test(cur) && /^\d{2,3}[a-z]?$/i.test(nxt)) {
        merged.push(`${cur}${nxt}`);
        i++;
      } else {
        merged.push(cur);
      }
    }
    return [...new Set(merged)];
  }

  function pickV2Anchors(tokens, tokenGroups, isCodeQuery, codePrefix) {
    if (isCodeQuery && codePrefix) {
      return { primaryAnchor: codePrefix, altAnchors: [] };
    }
    if (!tokens.length) return { primaryAnchor: '', altAnchors: [] };

    // Rank tokens by selectivity for search_hsr_public_v2 ILIKE fallback
    const candidates = tokens.map((tok, idx) => {
      const low = normWs(tok);
      const variants = tokenGroups[idx] || [low];
      let score = 0;
      if (/\d+:\d+/.test(low)) score = 100; // Mix ratios like 1:4:8, 1:6
      else if (GRADE_RE.test(low)) score = 92; // M25 / M-25
      else if (FE_RE.test(low)) score = 90; // Fe500 / Fe-500
      else if (UNIT_SPLIT_RE.test(low) || /^\d+(?:\.\d+)?\s+(mm|cm|m|sq\.?mm|sqm|cum|kg)$/i.test(low)) score = 84; // 12mm / 12 mm
      else if (!GENERIC_TOKENS.has(low) && low.length >= 4) score = 50 + Math.min(20, low.length);
      else if (!GENERIC_TOKENS.has(low)) score = 30 + low.length;
      else score = 10 + Math.min(8, low.length);
      return { tok, low, variants, score };
    }).sort((a, b) => b.score - a.score);

    const best = candidates[0];
    let primaryAnchor = best.tok;
    const altAnchors = [];

    // Tailor primary/alt strings for actual HSR phrasing in v2 fallback
    if (GRADE_RE.test(best.low)) {
      const m = best.low.match(GRADE_RE);
      primaryAnchor = `M-${m[2]}`;
      addUnique(altAnchors, `M${m[2]}`);
    } else if (FE_RE.test(best.low)) {
      const m = best.low.match(FE_RE);
      primaryAnchor = `Fe-${m[2].toUpperCase()}`;
      addUnique(altAnchors, m[2].match(/^\d{3}/)?.[0] || '');
    } else if (UNIT_SPLIT_RE.test(best.low)) {
      const m = best.low.match(UNIT_SPLIT_RE);
      primaryAnchor = `${m[1]} ${m[2]}`;
      addUnique(altAnchors, `${m[1]}${m[2]}`);
    } else if (/^\d+(?:\.\d+)?\s+mm$/i.test(best.low)) {
      primaryAnchor = best.low;
      addUnique(altAnchors, best.low.replace(/\s+/g, ''));
    } else if (best.low === 'earthwork') {
      primaryAnchor = 'earth work';
      addUnique(altAnchors, 'earthwork');
    } else if (best.low === 'brickwork') {
      primaryAnchor = 'brick work';
      addUnique(altAnchors, 'brickwork');
    } else if (best.low === 'pcc') {
      primaryAnchor = 'cement concrete';
    } else if (best.low === 'rcc') {
      primaryAnchor = 'reinforced cement concrete';
    } else if (best.low === 'dpc') {
      primaryAnchor = 'damp proof';
    } else if (best.low === 'tmt') {
      primaryAnchor = 'steel reinforcement';
      addUnique(altAnchors, 'TMT');
    } else if (best.low === 'shuttering' || best.low === 'formwork') {
      primaryAnchor = 'shuttering';
      addUnique(altAnchors, 'formwork');
    }

    // If a second distinct selective token exists (e.g. "excavation" after "earthwork"), use as altAnchor if needed
    if (!altAnchors.length && candidates.length > 1 && candidates[1].score >= 45) {
      const sec = candidates[1];
      if (GRADE_RE.test(sec.low)) {
        const m = sec.low.match(GRADE_RE);
        addUnique(altAnchors, `M-${m[2]}`);
      } else if (sec.low === 'earthwork') {
        addUnique(altAnchors, 'earth work');
      } else if (sec.low === 'brickwork') {
        addUnique(altAnchors, 'brick work');
      } else if (sec.low !== best.low) {
        addUnique(altAnchors, sec.tok);
      }
    }

    // Also include a non-synonym alternate for primary token if different
    const cleanPrimary = primaryAnchor.toLowerCase();
    const cleanedAlts = altAnchors.filter(a => a && a.toLowerCase() !== cleanPrimary).slice(0, 1);
    return { primaryAnchor, altAnchors: cleanedAlts };
  }

  function analyzeQuery(rawQ) {
    const raw = String(rawQ || '').trim();
    const low = normWs(raw);
    const isNsCode = /^p?ns(?:[-_\s]?\d+)?$/i.test(raw);
    const codeMatch = raw.match(/^(\d{1,2})((?:\.\d+[a-zA-Z]?)*)\.?$/);
    // Treat as hierarchical code if it has a dot (e.g. "4.", "4.14", "4.14.1", "6.1.10A") and chapter 1..40
    const isCodeQuery = !!(codeMatch && +codeMatch[1] >= 1 && +codeMatch[1] <= 40 && (raw.includes('.') || codeMatch[2].length > 0));
    const codePrefix = isCodeQuery ? raw.replace(/\.+$/, '') : '';
    const inferredChapter = isCodeQuery ? String(parseInt(codeMatch[1], 10)) : '';

    const tokens = isCodeQuery ? [codePrefix] : splitInputTokens(raw);
    const tokenGroups = tokens.map(t => (isCodeQuery ? [t.toLowerCase()] : expandTokenVariants(t)));
    const hlSet = new Set();
    if (!isCodeQuery) {
      tokenGroups.forEach(g => g.forEach(v => { if (v.length >= 2) hlSet.add(v); }));
    } else if (codePrefix) {
      hlSet.add(codePrefix);
    }
    const allHighlightTerms = [...hlSet].sort((a, b) => b.length - a.length);
    const { primaryAnchor, altAnchors } = pickV2Anchors(tokens, tokenGroups, isCodeQuery, codePrefix);

    return {
      raw,
      low,
      isNsCode,
      isCodeQuery,
      codePrefix,
      inferredChapter,
      tokens,
      tokenGroups,
      allHighlightTerms,
      primaryAnchor,
      altAnchors
    };
  }

  function matchesTokenGroups(haystack, tokenGroups) {
    if (!tokenGroups || !tokenGroups.length) return true;
    const hay = normWs(haystack);
    return tokenGroups.every(variants => variants.some(v => v && hay.includes(v)));
  }

  function getMatchTier(item, analysis) {
    if (!analysis || !analysis.raw) return 3;
    const code = String(item?.item_no || item?.Item_No || '').trim().toLowerCase();
    const ch = String(item?.chapter || item?.Chapter || '').trim();
    if (analysis.isCodeQuery) {
      const p = analysis.codePrefix.toLowerCase();
      if (code === p) return 1;
      if (code.startsWith(p + '.')) return 2;
      if (code.startsWith(p) && /^[a-z0-9]/i.test(code.slice(p.length, p.length + 1))) return 2;
      if (analysis.inferredChapter && ch === analysis.inferredChapter) return 3;
      return 5; // unanchored substring in a different chapter (e.g. 36.1.8 for 6.1.8)
    }
    const desc = normWs(item?.description || item?.Item_Description || '');
    const hay = `${code} ${desc}`;
    if (matchesTokenGroups(hay, analysis.tokenGroups)) return 2;
    return 4;
  }

  function scoreHsrMatch(item, analysis) {
    if (!analysis || !analysis.raw) return getSourcePriority(item?.source) / 1e8;
    const code = String(item?.item_no || item?.Item_No || '').trim().toLowerCase();
    const ch = String(item?.chapter || item?.Chapter || '').trim();
    const descRaw = String(item?.description || item?.Item_Description || '');
    const desc = normWs(descRaw);
    const colonIdx = desc.lastIndexOf(':');
    const leaf = colonIdx >= 0 ? desc.slice(colonIdx + 1).trim() : desc.slice(Math.max(0, desc.length - 120));

    let sc = 0;
    if (analysis.isCodeQuery) {
      const p = analysis.codePrefix.toLowerCase();
      if (code === p) sc += 1000;
      else if (code.startsWith(p + '.')) sc += 760;
      else if (code.startsWith(p)) sc += 700;
      else if (analysis.inferredChapter && ch === analysis.inferredChapter && code.includes(p)) sc += 420;
      else if (code.includes(p)) sc += 25;
      else if (desc.includes(p)) sc += 10;
    } else {
      const hay = `${code} ${desc}`;
      const normPhrase = s => s.replace(/\bm[\s-](\d{2})\b/g, 'm$1').replace(/\bfe[\s-](\d{3}[a-z]?)\b/g, 'fe$1').replace(/(\d)\s+(mm|cm|m|sqm|cum|kg)\b/g, '$1$2');
      if (code && code === analysis.low) sc += 900;
      else if (code && code.startsWith(analysis.low)) sc += 480;
      if (analysis.low.length >= 3 && (desc.includes(analysis.low) || normPhrase(desc).includes(normPhrase(analysis.low)))) sc += 140;
      let hitGroups = 0;
      (analysis.tokenGroups || []).forEach(variants => {
        if (variants.some(v => v && hay.includes(v))) {
          hitGroups++;
          sc += 18;
          if (variants.some(v => v && leaf.includes(v))) sc += 45;
        }
      });
      if (analysis.tokenGroups.length > 0 && hitGroups === analysis.tokenGroups.length) {
        sc += 120;
      }
      // Domain chapter boost (e.g. Ch.11 for "plaster", Ch.7 for "brick work", Ch.4 for "earthwork", Ch.6 for "M25"/"TMT")
      const domChs = inferDomainChapters(analysis);
      if (domChs.length && ch && domChs.includes(ch)) sc += 65;
      // Early-position match boost: "12 mm cement plaster..." beats "...over 12 mm cement plaster"
      const head = desc.slice(0, 48);
      if (analysis.tokenGroups.some(variants => variants.some(v => v && v.length >= 3 && !GENERIC_TOKENS.has(v) && head.includes(v)))) {
        sc += 22;
      }
    }
    // Slight recency preference among ties
    if (getSourcePriority(item?.source) > 20210000) sc += 4;
    return sc;
  }

  function compareHsrSmart(a, b, analysisOrQ) {
    const analysis = typeof analysisOrQ === 'string' ? analyzeQuery(analysisOrQ) : (analysisOrQ || analyzeQuery(''));
    const ta = getMatchTier(a, analysis);
    const tb = getMatchTier(b, analysis);
    if (ta !== tb) return ta - tb;

    if (analysis.isCodeQuery) {
      const c = compareItemNo(a.item_no, b.item_no);
      if (c !== 0) return c;
      return getSourcePriority(b.source) - getSourcePriority(a.source);
    }

    const sa = scoreHsrMatch(a, analysis);
    const sb = scoreHsrMatch(b, analysis);
    if (Math.abs(sb - sa) >= 10) return sb - sa;
    const c = compareItemNo(a.item_no, b.item_no);
    if (c !== 0) return c;
    return getSourcePriority(b.source) - getSourcePriority(a.source);
  }

  function splitHsrClauses(desc) {
    const clean = String(desc || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const RATIO_CHAR = /[0-9½¼¾⅓⅔]/;
    const STD_PREFIX = /(?:IS|IRC|BS|IEC|ASTM|BIS|DIN|EN|SP|MORTH)\s*[0-9.-]*$/i;
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (ch === '(') { depth++; continue; }
      if (ch === ')') { if (depth > 0) depth--; continue; }
      if (depth !== 0) continue;

      if (clean.slice(i, i + 3) === ' • ') {
        const seg = clean.slice(start, i).trim();
        if (seg) parts.push(seg);
        start = i + 3;
        i += 2;
        continue;
      }
      if (ch === ':') {
        const prevCh = clean[i - 1] || '';
        const nextCh = clean[i + 1] || '';
        // Require at least one adjacent space (never split compact tokens like 1:6 or 1:4:8)
        if (prevCh !== ' ' && nextCh !== ' ') continue;
        // Look at nearest non-space character on both sides
        let li = i - 1;
        while (li >= 0 && clean[li] === ' ') li--;
        let ri = i + 1;
        while (ri < clean.length && clean[ri] === ' ') ri++;
        const prevNS = li >= 0 ? clean[li] : '';
        const nextNS = ri < clean.length ? clean[ri] : '';
        // Skip mix/proportion ratio colons: "1 : 1 ½ : 3", "1 : 2 : 4", "1 : 6" (but NOT a 4-digit year like "1980 : 1500 LPM")
        const prevTok = clean.slice(Math.max(0, li - 6), li + 1).match(/([0-9]+(?:\.[0-9]+)?|[½¼¾⅓⅔])$/)?.[1] || '';
        const isYearPrev = /^(?:19|20)\d{2}$/.test(prevTok);
        if (!isYearPrev && RATIO_CHAR.test(prevNS) && RATIO_CHAR.test(nextNS)) continue;
        // Skip standard code citations: "IS 12469: 2019", "IRC:8-1980"
        const beforeTrim = clean.slice(Math.max(0, li - 12), li + 1);
        if (STD_PREFIX.test(beforeTrim) && /[0-9]/.test(nextNS)) continue;
        const seg = clean.slice(start, i).trim();
        if (seg) parts.push(seg);
        start = ri;
        i = ri - 1;
      }
    }
    const tail = clean.slice(start).trim();
    if (tail) parts.push(tail);
    // Safety guard: avoid tiny stray 1-2 char fragments
    const merged = [];
    for (const seg of parts) {
      if (merged.length && seg.length < 3) {
        merged[merged.length - 1] = `${merged[merged.length - 1]} : ${seg}`;
      } else {
        merged.push(seg);
      }
    }
    return merged.length ? merged : [clean];
  }

  function formatSmartSnippet(desc, analysisOrQ, maxLen = 145) {
    const clean = String(desc || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length <= maxLen) return clean;
    const analysis = typeof analysisOrQ === 'string' ? analyzeQuery(analysisOrQ) : (analysisOrQ || null);

    // Preserve the ratio-safe leaf clause when descriptions are hierarchical
    const clauses = splitHsrClauses(clean);
    if (clauses.length >= 2) {
      const leaf = clauses[clauses.length - 1];
      if (leaf.length >= 6 && leaf.length <= maxLen - 28) {
        const headBudget = Math.max(28, maxLen - leaf.length - 6);
        const head = clauses.slice(0, -1).join(' : ').slice(0, headBudget).trim().replace(/[,;:\s]+$/, '');
        return `${head} … : ${leaf}`;
      }
    }

    // Otherwise anchor around the earliest matched keyword, keeping a glimpse of the end if possible
    const terms = analysis?.allHighlightTerms || [];
    const low = clean.toLowerCase();
    let hitPos = -1;
    for (const t of terms) {
      const idx = low.indexOf(t.toLowerCase());
      if (idx >= 0 && (hitPos < 0 || idx < hitPos)) hitPos = idx;
    }
    if (hitPos > 45) {
      const start = Math.max(0, hitPos - 36);
      const slice = clean.slice(start, start + maxLen - 4).trim();
      return `… ${slice}${start + maxLen - 4 < clean.length ? '…' : ''}`;
    }
    const tailLen = Math.min(58, Math.floor(maxLen * 0.42));
    const headLen = Math.max(40, maxLen - tailLen - 5);
    return `${clean.slice(0, headLen).trim()} … ${clean.slice(clean.length - tailLen).trim()}`;
  }

  function cacheGet(key) {
    const entry = _cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.ts > CACHE_TTL_MS) {
      _cache.delete(key);
      return null;
    }
    return entry.val;
  }

  function cacheSet(key, val) {
    if (_cache.size >= CACHE_MAX) {
      const firstKey = _cache.keys().next().value;
      if (firstKey !== undefined) _cache.delete(firstKey);
    }
    _cache.set(key, { ts: Date.now(), val });
  }

  async function callV2Pages(sbClient, query, chapters, sources, pages) {
    const resps = await Promise.all(
      pages.map(pg =>
        Promise.resolve(
          sbClient.rpc('search_hsr_public_v2', {
            p_query: query,
            p_chapters: chapters && chapters.length ? chapters : null,
            p_sources: sources && sources.length ? sources : null,
            p_page: pg
          })
        ).catch(() => ({ data: null, error: true }))
      )
    );
    const out = [];
    let totalGroups = 0;
    resps.forEach(({ data, error }) => {
      if (!error && Array.isArray(data)) {
        data.forEach(r => {
          out.push(r);
          if (+r.total_groups > totalGroups) totalGroups = +r.total_groups;
        });
      }
    });
    return { rows: out, totalGroups };
  }

  function dedupeRows(rows) {
    const seen = new Set();
    const out = [];
    for (const r of rows) {
      if (!r) continue;
      const k = String(r.item_no || '').trim() + '|' + String(r.source || '').trim();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(r);
      }
    }
    return out;
  }

  function inferDomainChapters(analysis) {
    if (!analysis || analysis.isCodeQuery || !analysis.low) return [];
    const s = analysis.low;
    const chs = [];
    if (/\b(earth\s*work|excavation|banking|trench|embankment)\b/.test(s)) addUnique(chs, '4');
    if (/\b(brick\s*work|bricks?|masonry)\b/.test(s)) addUnique(chs, '7');
    if (/\b(plaster|plastering|painting|distemper|whitewash)\b/.test(s)) addUnique(chs, '11');
    if (/\b(pcc|rcc|m-?\d{2}|tmt|fe-?\d{3}|reinforcement|shuttering|formwork|concrete)\b/.test(s)) addUnique(chs, '6');
    if (/\b(ceiling fan|wiring|conduit|switch|socket|mcb|cable)\b/.test(s)) addUnique(chs, '23');
    return chs.slice(0, 2);
  }

  async function searchHsrSmart(sbClient, opts = {}) {
    const query = String(opts.query || '').trim();
    const chapters = Array.isArray(opts.chapters) ? opts.chapters.filter(Boolean).map(String) : null;
    const sources = Array.isArray(opts.sources) ? opts.sources.filter(Boolean).map(String) : null;
    const page = Math.max(1, parseInt(opts.page, 10) || 1);
    const pageSize = Math.min(50, Math.max(10, parseInt(opts.pageSize, 10) || 25));
    const maxPages = Math.min(4, Math.max(1, parseInt(opts.maxPages, 10) || 3));
    const analysis = analyzeQuery(query);

    if (!sbClient) return { rows: [], totalGroups: 0, usedV3: false, analysis };

    const cacheKey = JSON.stringify({ q: analysis.low, c: chapters || [], s: sources || [], p: page, ps: pageSize, mp: maxPages });
    const cached = cacheGet(cacheKey);
    if (cached) return { ...cached, analysis };

    if (global.CM_GUARD?.isInBackoff?.()) {
      return { rows: [], totalGroups: 0, usedV3: true, rateLimited: true, analysis };
    }
    global.CM_GUARD?.recordSearchHit?.();

    // 1. Try server-side search_hsr_public_v3 (if available / not previously marked missing)
    if (_v3Available !== false) {
      try {
        const { data, error } = await sbClient.rpc('search_hsr_public_v3', {
          p_query: query,
          p_chapters: chapters && chapters.length ? chapters : null,
          p_sources: sources && sources.length ? sources : null,
          p_page: page,
          p_page_size: pageSize
        });
        if (!error && Array.isArray(data)) {
          _v3Available = true;
          let rows = data;
          let totalGroups = data.length ? (+data[0].total_groups || data.length) : 0;
          // Additive domain-chapter probe for keyword queries on page 1 (e.g. "12mm plaster" -> ensure Ch.11 items compete for top spots!)
          const domChs = (!chapters?.length && !analysis.isCodeQuery && page === 1 && query) ? inferDomainChapters(analysis) : [];
          if (domChs.length && totalGroups > pageSize) {
            const extra = await Promise.all(domChs.slice(0, 1).map(dc =>
              Promise.resolve(sbClient.rpc('search_hsr_public_v3', {
                p_query: query,
                p_chapters: [dc],
                p_sources: sources && sources.length ? sources : null,
                p_page: 1,
                p_page_size: Math.min(25, pageSize)
              })).catch(() => ({ data: null }))
            ));
            const extraRows = [];
            extra.forEach(r => { if (!r?.error && Array.isArray(r?.data)) extraRows.push(...r.data); });
            if (extraRows.length) {
              rows = dedupeRows([...extraRows, ...rows]);
            }
          }
          rows.sort((a, b) => compareHsrSmart(a, b, analysis));
          const result = { rows, totalGroups, usedV3: true };
          cacheSet(cacheKey, result);
          return { ...result, analysis };
        }
        const msg = String(error?.message || '');
        const code = String(error?.code || '');
        if (/RATE_LIMIT_EXCEEDED|SIGN_IN_REQUIRED|ACCESS_BLOCKED/i.test(msg)) {
          global.CM_GUARD?.handleRpcError?.(error);
          return { rows: [], totalGroups: 0, usedV3: true, rateLimited: true, errorMessage: msg, analysis };
        }
        if (code === 'PGRST202' || code === '42883' || /could not find|does not exist|404/i.test(msg)) {
          _v3Available = false;
        }
      } catch (_) {
        _v3Available = false;
      }
    }

    // 2. Smart client-side fallback over search_hsr_public_v2
    const targetChapters = (chapters && chapters.length)
      ? chapters
      : (analysis.isCodeQuery && analysis.inferredChapter ? [analysis.inferredChapter] : null);
    const pages = Array.from({ length: maxPages }, (_, i) => page + i);

    let merged = [];
    let totalGroups = 0;

    if (!query) {
      const r0 = await callV2Pages(sbClient, '', targetChapters, sources, pages.slice(0, Math.min(2, maxPages)));
      merged = dedupeRows(r0.rows);
      totalGroups = r0.totalGroups || merged.length;
    } else if (analysis.isCodeQuery) {
      const rPrimary = await callV2Pages(sbClient, analysis.primaryAnchor, targetChapters, sources, pages);
      merged = dedupeRows(rPrimary.rows);
      totalGroups = rPrimary.totalGroups || merged.length;
      // Retry without inferred chapter only if nothing was found inside that chapter
      if (!merged.length && targetChapters && !(chapters && chapters.length)) {
        const rFallback = await callV2Pages(sbClient, analysis.primaryAnchor, null, sources, [1]);
        merged = dedupeRows(rFallback.rows);
        totalGroups = rFallback.totalGroups || merged.length;
      }
    } else {
      const calls = [callV2Pages(sbClient, analysis.primaryAnchor, targetChapters, sources, pages)];
      if (analysis.altAnchors.length) {
        calls.push(callV2Pages(sbClient, analysis.altAnchors[0], targetChapters, sources, pages.slice(0, Math.min(2, maxPages))));
      }
      // In v2 fallback, alphabetical sorting puts Ch.10–39 ahead of Ch.4/6/7; probe likely domain chapter(s) in parallel (additive, never exclusive)
      if (!targetChapters) {
        inferDomainChapters(analysis).forEach(dc => {
          calls.push(callV2Pages(sbClient, analysis.primaryAnchor, [dc], sources, [1, 2]));
        });
      }
      const results = await Promise.all(calls);
      results.forEach(res => {
        merged.push(...res.rows);
        if (res.totalGroups > totalGroups) totalGroups = res.totalGroups;
      });
      merged = dedupeRows(merged);

      // Strict multi-token AND match (with synonym/hyphen/unit variants)
      if (analysis.tokenGroups.length > 0) {
        const strict = merged.filter(r => matchesTokenGroups(`${r.item_no || ''} ${r.description || ''}`, analysis.tokenGroups));
        if (strict.length) {
          merged = strict;
          totalGroups = strict.length;
        }
      }
    }

    // Re-filter by explicit chapters if caller selected chapter(s)
    if (chapters && chapters.length) {
      const chSet = new Set(chapters.map(c => String(c).trim()));
      merged = merged.filter(r => {
        const rCh = (String(r.item_no || '').match(/^(\d+)\./)?.[1]) || String(r.chapter || '').trim();
        return chSet.has(rCh);
      });
    }

    merged.sort((a, b) => compareHsrSmart(a, b, analysis));
    const result = { rows: merged, totalGroups: totalGroups || merged.length, usedV3: false };
    cacheSet(cacheKey, result);
    return { ...result, analysis };
  }

  function extractCommonParentPrefix(descs) {
    if (!Array.isArray(descs) || descs.length < 2) return null;
    const cleaned = descs.map(d => String(d || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (cleaned.length < 2) return null;

    const wordLists = cleaned.map(s => s.split(' '));
    const minLen = Math.min(...wordLists.map(w => w.length));
    let commonCount = 0;
    for (let i = 0; i < minLen; i++) {
      const ref = wordLists[0][i].toLowerCase();
      if (wordLists.every(wl => wl[i].toLowerCase() === ref)) commonCount++;
      else break;
    }
    if (commonCount < 4) return null;

    let prefix = wordLists[0].slice(0, commonCount).join(' ');
    const endsAtDelim = /[:•—-]$/.test(prefix);
    // Only snap back to a major clause delimiter if the common word prefix ended mid-clause
    if (!endsAtDelim) {
      const delimPositions = [
        prefix.lastIndexOf(' : '),
        prefix.lastIndexOf(': '),
        prefix.lastIndexOf(' • '),
        prefix.lastIndexOf(' — '),
        prefix.lastIndexOf(' - ')
      ].filter(pos => pos >= Math.floor(prefix.length * 0.4));
      if (delimPositions.length) {
        const bestPos = Math.max(...delimPositions);
        prefix = prefix.slice(0, bestPos).trim();
      }
    }
    prefix = prefix.replace(/[:;,\s•—-]+$/, '').trim();
    if (prefix.length < 24 || prefix.split(' ').length < 4) return null;

    const nonEmptyRemainders = cleaned.filter(s => {
      const rem = s.slice(prefix.length).replace(/^[\s:;•—\-]+/, '').trim();
      return rem.length >= 3;
    });
    if (nonEmptyRemainders.length < 2) return null;
    return { commonPrefix: prefix, stripLen: prefix.length };
  }

  function splitDescriptionLayers(desc, commonPrefix = '') {
    const clean = String(desc || '').replace(/\s+/g, ' ').trim();
    if (!clean) return { parentCtx: '', leafSpec: '' };

    const cp = String(commonPrefix || '').trim();
    if (cp && clean.toLowerCase().startsWith(cp.toLowerCase())) {
      const rem = clean.slice(cp.length).replace(/^[\s:;•—\-]+/, '').trim();
      if (rem.length >= 2) {
        return { parentCtx: cp, leafSpec: rem };
      }
    }

    // Fallback: use ratio-safe & parenthesis-safe clause splitter
    const clauses = splitHsrClauses(clean);
    if (clauses.length >= 2) {
      const leafSpec = clauses[clauses.length - 1];
      const parentCtx = clauses.slice(0, -1).join(' : ').trim();
      if (parentCtx.length >= 16 && leafSpec.length >= 4) {
        return { parentCtx, leafSpec };
      }
    }
    return { parentCtx: '', leafSpec: clean };
  }

  function computeCompareDiff(items, getRateFn) {
    if (!Array.isArray(items) || !items.length) {
      return { minRate: 0, maxRate: 0, entries: [] };
    }
    const rates = items.map(it => {
      const v = typeof getRateFn === 'function' ? +getRateFn(it) : +(it?.rate || it?.through_rate || 0);
      return isFinite(v) && v > 0 ? v : 0;
    });
    const pos = rates.filter(r => r > 0);
    const minRate = pos.length ? Math.min(...pos) : 0;
    const maxRate = pos.length ? Math.max(...pos) : 0;
    const entries = items.map((it, idx) => {
      const rate = rates[idx];
      const delta = minRate > 0 && rate > 0 ? rate - minRate : 0;
      const pct = minRate > 0 && rate > 0 ? ((rate - minRate) / minRate) * 100 : 0;
      const isLowest = minRate > 0 && rate > 0 && Math.abs(rate - minRate) < 0.005;
      return { item: it, rate, delta, pct, isLowest };
    });
    return { minRate, maxRate, entries };
  }

  function clearCache() {
    _cache.clear();
  }

  global.CM_SEARCH = {
    getSourcePriority,
    compareItemNo,
    expandTokenVariants,
    analyzeQuery,
    matchesTokenGroups,
    getMatchTier,
    scoreHsrMatch,
    compareHsrSmart,
    formatSmartSnippet,
    splitHsrClauses,
    extractCommonParentPrefix,
    splitDescriptionLayers,
    computeCompareDiff,
    searchHsrSmart,
    clearCache,
    SYNONYM_MAP
  };
})(window);
