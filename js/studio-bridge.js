/* CivilMate — Shared Studio Iframe Bridge (Theme Sync & Safe postMessage Protocol) */
(function (global) {
  'use strict';

  const VALID_THEMES = new Set(['light', 'warm', 'dark']);

  function getParentOrigin() {
    try {
      const o = global.location && global.location.origin;
      return (o && o !== 'null') ? o : '*';
    } catch (_) {
      return '*';
    }
  }

  function resolveTheme(standaloneKey) {
    let t = 'light';
    try {
      const embedded = global.parent && global.parent !== global;
      if (embedded) {
        try {
          const pt = global.parent.document &&
            global.parent.document.documentElement &&
            global.parent.document.documentElement.dataset &&
            global.parent.document.documentElement.dataset.theme;
          if (VALID_THEMES.has(pt)) return pt;
        } catch (_) {}
        const p = global.localStorage ? (global.localStorage.getItem('cm_theme') || '') : '';
        if (p === 'auto') {
          return (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
        }
        if (VALID_THEMES.has(p)) return p;
      } else if (standaloneKey && global.localStorage) {
        const s = global.localStorage.getItem(standaloneKey) || 'light';
        if (VALID_THEMES.has(s)) t = s;
      }
    } catch (_) {}
    return VALID_THEMES.has(t) ? t : 'light';
  }

  function applyTheme(theme, onAfter) {
    const valid = VALID_THEMES.has(theme) ? theme : 'light';
    try {
      if (global.document && global.document.documentElement) {
        global.document.documentElement.setAttribute('data-theme', valid);
      }
    } catch (_) {}
    if (typeof onAfter === 'function') {
      try { onAfter(valid); } catch (_) {}
    }
    return valid;
  }

  function postToParent(msg) {
    try {
      if (global.parent && global.parent !== global && typeof global.parent.postMessage === 'function') {
        global.parent.postMessage(msg, getParentOrigin());
        return true;
      }
    } catch (_) {}
    return false;
  }

  function onParentMessage(handler, onTheme) {
    const listener = function (ev) {
      const expected = global.location && global.location.origin;
      if (expected && expected !== 'null' && ev.origin !== expected) return;
      if (global.parent && global.parent !== global && ev.source !== global.parent) return;
      const m = ev.data;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'CM_THEME' && m.theme) {
        applyTheme(m.theme, onTheme);
      }
      if (typeof handler === 'function') handler(m, ev);
    };
    if (typeof global.addEventListener === 'function') {
      global.addEventListener('message', listener);
    }
    return listener;
  }

  function bindStorageThemeSync(standaloneKey, onAfter) {
    if (typeof global.addEventListener !== 'function') return null;
    const listener = function (ev) {
      if (ev && (ev.key === 'cm_theme' || (standaloneKey && ev.key === standaloneKey))) {
        applyTheme(resolveTheme(standaloneKey), onAfter);
      }
    };
    global.addEventListener('storage', listener);
    return listener;
  }

  global.CivilMateStudioBridge = Object.freeze({
    getParentOrigin,
    resolveTheme,
    applyTheme,
    postToParent,
    onParentMessage,
    bindStorageThemeSync
  });
})(typeof window !== 'undefined' ? window : globalThis);
