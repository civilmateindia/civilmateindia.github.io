/**
 * CivilMate — Phase 4 Anti-Scraping, Forensic Watermarking & Catalog Guard
 * - Invisible zero-width forensic watermark embedded on single-spec copy (survives paste & truncation)
 * - Watermark decoder for Admin leak tracing
 * - Copy-spec burst limiter (15 copies / 10 min for non-admin)
 * - Scoped catalog shield (.cm-protected ONLY — never blocks Estimates/Bills/RCE/Admin editing)
 * - Subtle pointer-events-none visual watermark overlay on catalog panels
 * - Passive bot/velocity telemetry & RPC rate-limit error backoff
 */
(function (global) {
  'use strict';

  // 4 zero-width chars representing 2-bit pairs (base-4), wrapped in \uFEFF sentinels
  const ZW_DIGITS = ['\u200B', '\u200C', '\u200D', '\u2060'];
  const ZW_SENTINEL = '\uFEFF';
  const ZW_BODY_RE = /\uFEFF([\u200B\u200C\u200D\u2060]{8,})\uFEFF/;

  const COPY_WINDOW_MS = 10 * 60 * 1000;
  const COPY_LIMIT = 15;
  const BULK_ATTEMPT_WINDOW_MS = 2 * 60 * 1000;
  const SEARCH_VEL_WINDOW_MS = 30 * 1000;
  const SEARCH_VEL_THRESHOLD = 25;

  let _copyLog = [];
  let _bulkAttempts = [];
  let _searchHits = [];
  let _shieldBound = false;
  let _logRpcMissing = false;
  let _autoChecked = false;
  let _userMeta = { email: '', id: '', isAdmin: false };
  let _backoffUntil = 0;

  function fnv1aHex(str) {
    let h = 0x811c9dc5;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return ((h >>> 0).toString(16)).padStart(8, '0').slice(0, 6);
  }

  function todayYYMMDD(d = new Date()) {
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}${mm}${dd}`;
  }

  function maskEmail(email) {
    const s = String(email || '').trim().toLowerCase();
    if (!s || !s.includes('@')) return s ? `${s.slice(0, 3)}***` : 'guest';
    const [local, dom] = s.split('@');
    return `${local.slice(0, Math.min(3, local.length))}***@${dom}`;
  }

  function encodePayload(payload) {
    const raw = String(payload || '');
    let bits = '';
    for (let i = 0; i < raw.length; i++) {
      const code = raw.charCodeAt(i);
      if (code > 255) continue;
      bits += code.toString(2).padStart(8, '0');
    }
    let out = ZW_SENTINEL;
    for (let i = 0; i < bits.length; i += 2) {
      const idx = parseInt(bits.slice(i, i + 2), 2);
      out += ZW_DIGITS[idx] || ZW_DIGITS[0];
    }
    out += ZW_SENTINEL;
    return out;
  }

  function shortUserTag(email, userId) {
    const em = String(email || _userMeta.email || '').trim().toLowerCase();
    const uid = String(userId || _userMeta.id || '').trim();
    const hash = fnv1aHex(`${uid}|${em || 'anon'}`);
    const hint = em ? em.split('@')[0].slice(0, 4) : 'anon';
    return `CM|${hash}|${hint}|${todayYYMMDD()}`;
  }

  function watermarkText(plainText, userMeta = null) {
    const text = String(plainText || '');
    if (!text) return text;
    const em = userMeta?.email ?? _userMeta.email;
    const uid = userMeta?.id ?? _userMeta.id;
    const hidden = encodePayload(shortUserTag(em, uid));
    const spIdx = text.indexOf(' ');
    if (spIdx > 0 && spIdx < 48) {
      return text.slice(0, spIdx + 1) + hidden + text.slice(spIdx + 1);
    }
    return text + hidden;
  }

  function stripWatermark(text) {
    return String(text || '').replace(/\uFEFF[\u200B\u200C\u200D\u2060]+\uFEFF/g, '');
  }

  function decodeWatermark(suspectText) {
    const src = String(suspectText || '');
    const m = src.match(ZW_BODY_RE);
    if (!m) return { found: false };
    const seq = m[1];
    let bits = '';
    for (let i = 0; i < seq.length; i++) {
      const idx = ZW_DIGITS.indexOf(seq[i]);
      if (idx < 0) return { found: false };
      bits += idx.toString(2).padStart(2, '0');
    }
    let decoded = '';
    for (let i = 0; i + 7 < bits.length; i += 8) {
      decoded += String.fromCharCode(parseInt(bits.slice(i, i + 8), 2));
    }
    const parts = decoded.split('|');
    if (parts[0] !== 'CM' || parts.length < 4) {
      return { found: false, raw: decoded };
    }
    const yymmdd = parts[3];
    const decodedDate = /^\d{6}$/.test(yymmdd)
      ? `20${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`
      : yymmdd;
    return {
      found: true,
      raw: decoded,
      userHash: parts[1],
      emailHint: parts[2],
      dateYYMMDD: yymmdd,
      decodedDate
    };
  }

  function notify(msg) {
    try {
      if (typeof global.toast === 'function') global.toast(msg);
      else console.info('[CM_GUARD]', msg);
    } catch (_) {}
  }

  function isAdminNow() {
    if (_userMeta.isAdmin) return true;
    try {
      if (typeof global.isCurrentUserAdmin === 'function' && global.isCurrentUserAdmin()) return true;
    } catch (_) {}
    return false;
  }

  async function reportSecurityEvent(eventType, details = {}) {
    if (_logRpcMissing || isAdminNow()) return false;
    const sb = global.sbClient || (typeof global.getCivilMateClient === 'function' ? global.getCivilMateClient() : null);
    if (!sb) return false;
    try {
      const { error } = await sb.rpc('log_client_security_event', {
        p_event_type: eventType,
        p_details: details || {}
      });
      if (error) {
        const msg = String(error.message || '');
        if (error.code === 'PGRST202' || error.code === '42883' || /could not find|does not exist/i.test(msg)) {
          _logRpcMissing = true;
        }
        return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function isInBackoff() {
    return Date.now() < _backoffUntil;
  }

  function handleRpcError(err) {
    const msg = String(err?.message || err || '');
    if (/RATE_LIMIT_EXCEEDED/i.test(msg)) {
      _backoffUntil = Date.now() + 8000;
      notify('Too many rapid searches — please pause a few seconds.');
      return 'rate_limit';
    }
    if (/SIGN_IN_REQUIRED/i.test(msg)) {
      notify('Sign in to CivilMate to browse deeper schedule pages.');
      return 'sign_in';
    }
    if (/ACCESS_BLOCKED/i.test(msg)) {
      notify('Your account access is restricted. Contact CivilMate admin.');
      return 'blocked';
    }
    return '';
  }

  function recordSearchHit() {
    if (isAdminNow()) return;
    const now = Date.now();
    _searchHits = _searchHits.filter(ts => now - ts <= SEARCH_VEL_WINDOW_MS);
    _searchHits.push(now);
    if (_searchHits.length === SEARCH_VEL_THRESHOLD + 1) {
      reportSecurityEvent('CLIENT_SCRAPE_VELOCITY', { searches_30s: _searchHits.length });
    }
  }

  function checkAutomationOnce() {
    if (_autoChecked || isAdminNow()) return;
    _autoChecked = true;
    try {
      const host = String(global.location?.hostname || '');
      if (host === 'localhost' || host === '127.0.0.1') return;
      const signals = [];
      if (global.navigator?.webdriver === true) signals.push('webdriver');
      if (global._phantom || global.__nightmare || global.callPhantom) signals.push('headless_global');
      if (signals.length) {
        reportSecurityEvent('CLIENT_AUTOMATION_SIGNAL', { signals, host });
      }
    } catch (_) {}
  }

  function safeCopySpec(plainText, userMeta = null, opts = {}) {
    const now = Date.now();
    const admin = isAdminNow();
    if (!admin) {
      _copyLog = _copyLog.filter(ts => now - ts <= COPY_WINDOW_MS);
      if (_copyLog.length >= COPY_LIMIT) {
        notify('Copy cooldown reached (15 specs / 10 min). Use "+ Add" to add items directly.');
        if (_copyLog.length === COPY_LIMIT) {
          reportSecurityEvent('CLIENT_COPY_BURST', { copies_10m: _copyLog.length + 1 });
        }
        return Promise.resolve({ ok: false, limited: true });
      }
      _copyLog.push(now);
    }
    const stamped = watermarkText(plainText, userMeta);
    const clip = opts.clipboard || global.navigator?.clipboard;
    if (!clip || typeof clip.writeText !== 'function') {
      notify('Copy unavailable in this browser');
      return Promise.resolve({ ok: false, unavailable: true, text: stamped });
    }
    return clip.writeText(stamped)
      .then(() => {
        if (!opts.silent) notify('Copied specification');
        return { ok: true, text: stamped };
      })
      .catch(() => {
        if (!opts.silent) notify('Copy unavailable');
        return { ok: false, text: stamped };
      });
  }

  function buildWatermarkSvgDataUri(label, isDark) {
    const safe = String(label || 'CivilMate Protected').replace(/[<>&"']/g, '');
    const color = isDark ? 'rgba(226,232,240,0.06)' : 'rgba(15,23,42,0.048)';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='150' viewBox='0 0 320 150'><text x='18' y='88' transform='rotate(-20 160 75)' fill='${color}' font-family='Roboto,Arial,sans-serif' font-size='11.5' font-weight='700' letter-spacing='0.6'>${safe}</text></svg>`;
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }

  function syncVisualWatermark(userMeta = null) {
    if (userMeta) {
      _userMeta = {
        email: String(userMeta.email || '').trim().toLowerCase(),
        id: String(userMeta.id || '').trim(),
        isAdmin: !!userMeta.isAdmin
      };
    }
    try {
      if (typeof document === 'undefined') return;
      document.body?.classList.toggle('cm-is-admin', isAdminNow());
      const d = new Date();
      const dStr = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getFullYear()).slice(-2)}`;
      const label = `CivilMate · ${maskEmail(_userMeta.email)} · ${dStr}`;
      const isDark = document.documentElement?.getAttribute('data-theme') === 'dark';
      const uri = buildWatermarkSvgDataUri(label, isDark);
      document.documentElement?.style?.setProperty('--cm-wm-uri', uri);
    } catch (_) {}
  }

  function isEditableTarget(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
  }

  function initCatalogShield() {
    if (_shieldBound || typeof document === 'undefined') return;
    _shieldBound = true;

    const recordBulkAttempt = kind => {
      const now = Date.now();
      _bulkAttempts = _bulkAttempts.filter(ts => now - ts <= BULK_ATTEMPT_WINDOW_MS);
      _bulkAttempts.push(now);
      notify('Bulk copying from the HSR/NS catalog is disabled. Use "+ Add" or "Copy Spec" for single items.');
      if (_bulkAttempts.length === 3) {
        reportSecurityEvent('CLIENT_BULK_COPY_ATTEMPT', { kind, attempts_2m: _bulkAttempts.length });
      }
    };

    const inProtected = target => !!(target && typeof target.closest === 'function' && target.closest('.cm-protected'));

    ['copy', 'cut', 'contextmenu', 'dragstart'].forEach(evt => {
      document.addEventListener(evt, e => {
        if (isAdminNow()) return;
        if (isEditableTarget(e.target)) return;
        if (!inProtected(e.target)) return;
        e.preventDefault();
        if (evt === 'copy' || evt === 'cut') recordBulkAttempt(evt);
      });
    });

    document.addEventListener('keydown', e => {
      if (isAdminNow()) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = String(e.key || '').toLowerCase();
      if (isEditableTarget(e.target)) return;
      if (k === 'a' && inProtected(document.activeElement || e.target)) {
        e.preventDefault();
        recordBulkAttempt('select_all');
      } else if (k === 'u' || k === 's') {
        e.preventDefault();
      }
    });

    // Keep watermark tone aligned with Light / Warm / Dark theme changes
    try {
      const mo = new MutationObserver(() => syncVisualWatermark());
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    } catch (_) {}

    syncVisualWatermark();
    checkAutomationOnce();
  }

  function resetStatsForTest() {
    _copyLog = [];
    _bulkAttempts = [];
    _searchHits = [];
    _backoffUntil = 0;
  }

  global.CM_GUARD = {
    fnv1aHex,
    maskEmail,
    shortUserTag,
    watermarkText,
    stripWatermark,
    decodeWatermark,
    safeCopySpec,
    handleRpcError,
    isInBackoff,
    recordSearchHit,
    checkAutomationOnce,
    syncVisualWatermark,
    initCatalogShield,
    reportSecurityEvent,
    resetStatsForTest,
    COPY_LIMIT
  };
})(window);
