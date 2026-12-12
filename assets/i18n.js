/* MonoMint · shared KO/EN switch — v1.0.0 (2026-12-11)
   ---------------------------------------------------------------------------
   One core for every app, so the games and the tools answer in the same way.

   Language order (first hit wins)
     1. ?lang=en | ?lang=ko in the URL            (share links, QA)
     2. localStorage 'monomint.lang'              (the visitor's own choice)
     3. navigator.language                        (ko* → ko, anything else → en)

   Each app ships its own dictionary file (`i18n.js` next to index.html) that
   sets `window.MM_I18N = { ko: {…}, en: {…} }` BEFORE this file is loaded:

     <script src="i18n.js?v=1.9.0"></script>
     <script src="../../assets/i18n.js?v=1.9.1"></script>

   Markup hooks
     data-i18n="key"                → textContent
     data-i18n-html="key"           → innerHTML (only for our own markup strings)
     data-i18n-aria-label="key"     → aria-label
     data-i18n-title="key"          → title
     data-i18n-placeholder="key"    → placeholder
     data-i18n-content="key"        → content (meta tags)
     data-lang-slot                 → the KR/EN button is put here

   Dictionary keys `doc.title` and `doc.description` replace <title> and the
   meta description; `og.locale` replaces og:locale.

   The Korean text stays in the markup as the fallback: if this file or a
   dictionary fails to load, the page is exactly what it was before.
*/
(function () {
  'use strict';

  var STORE = 'monomint.lang';
  var SUPPORTED = ['ko', 'en'];
  var doc = document;

  function norm(v) {
    if (!v) return null;
    v = String(v).toLowerCase();
    if (v.indexOf('ko') === 0) return 'ko';
    if (v.indexOf('en') === 0) return 'en';
    return null;
  }

  function fromUrl() {
    try {
      return norm(new URLSearchParams(window.location.search).get('lang'));
    } catch (e) { return null; }
  }

  function fromStore() {
    try { return norm(localStorage.getItem(STORE)); } catch (e) { return null; }
  }

  function fromNavigator() {
    var list = (navigator.languages && navigator.languages.length)
      ? navigator.languages[0]
      : (navigator.language || navigator.userLanguage || '');
    if (!list) return 'ko';           /* no signal at all: the site's own language */
    return norm(list) === 'ko' ? 'ko' : 'en';
  }

  var lang = fromUrl() || fromStore() || fromNavigator();

  function dict() { return (window.MM_I18N && window.MM_I18N[lang]) || null; }
  function fallback() { return (window.MM_I18N && window.MM_I18N.ko) || null; }

  function fmt(str, vars) {
    if (!vars) return str;
    return String(str).replace(/\{(\w+)\}/g, function (m, k) {
      return (vars[k] === undefined || vars[k] === null) ? m : String(vars[k]);
    });
  }

  /* null when the key is in neither dictionary — the markup then keeps the
     text it already has, so a half-written dictionary can never print a key. */
  function lookup(key, vars) {
    var d = dict(), f = fallback(), s = null;
    if (d && d[key] != null) s = d[key];
    else if (f && f[key] != null) s = f[key];
    else return null;
    return fmt(s, vars);
  }

  function t(key, vars) {
    var s = lookup(key, vars);
    return s === null ? key : s;
  }

  function setText(el, value) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  function apply(root) {
    var scope = root || doc;
    var i, el;

    var nodes = scope.querySelectorAll('[data-i18n]');
    for (i = 0; i < nodes.length; i++) {
      var v = lookup(nodes[i].getAttribute('data-i18n'));
      if (v !== null) setText(nodes[i], v);
    }

    nodes = scope.querySelectorAll('[data-i18n-html]');
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      var html = lookup(el.getAttribute('data-i18n-html'));
      if (html !== null && el.innerHTML !== html) el.innerHTML = html;
    }

    var attrs = ['aria-label', 'title', 'placeholder', 'content'];
    for (var a = 0; a < attrs.length; a++) {
      nodes = scope.querySelectorAll('[data-i18n-' + attrs[a] + ']');
      for (i = 0; i < nodes.length; i++) {
        el = nodes[i];
        var av = lookup(el.getAttribute('data-i18n-' + attrs[a]));
        if (av !== null) el.setAttribute(attrs[a], av);
      }
    }

    /* Document-level strings live in the head, away from the body hooks. */
    if (scope === doc) {
      var d = dict();
      if (d && d['doc.title']) doc.title = d['doc.title'];
      if (d && d['doc.description']) {
        var meta = doc.querySelector('meta[name="description"]');
        if (meta) meta.setAttribute('content', d['doc.description']);
        var ogd = doc.querySelector('meta[property="og:description"]');
        if (ogd) ogd.setAttribute('content', d['doc.description']);
        var twd = doc.querySelector('meta[name="twitter:description"]');
        if (twd) twd.setAttribute('content', d['doc.description']);
      }
      if (d && d['og.locale']) {
        var ogl = doc.querySelector('meta[property="og:locale"]');
        if (ogl) ogl.setAttribute('content', d['og.locale']);
      }
      if (d && d['meta.inLanguage']) {
        var ld = doc.querySelector('script[type="application/ld+json"]');
        if (ld) {
          try { ld.textContent = ld.textContent.replace(/"inLanguage":\s*"[a-z-]+"/i, '"inLanguage": "' + d['meta.inLanguage'] + '"'); }
          catch (e) { /* structured data is decoration for crawlers, never for the screen */ }
        }
      }
    }
    return scope;
  }

  function rewriteUrl(next) {
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('lang', next);
      window.history.replaceState(window.history.state, '', url.toString());
    } catch (e) { /* file:// or an old browser: the stored choice still holds */ }
  }

  var listeners = [];

  function fire() {
    var ev;
    try {
      ev = new CustomEvent('monomint:langchange', { detail: { lang: lang } });
      doc.dispatchEvent(ev);
    } catch (e) { /* very old browser: the listeners array still runs */ }
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](lang); } catch (e2) { /* one app listener must not stop the others */ }
    }
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.push(fn);
  }

  /* ---------- the KR/EN button --------------------------------------------
     One 44×44 target that shows both codes with the live one lit: compact
     enough for a 320px HUD, and it says which language is on right now. */
  var CSS = [
    '.mm-lang-btn{position:relative;display:inline-flex;flex-direction:column;align-items:center;',
    'justify-content:center;gap:1px;width:44px;min-width:44px;height:44px;padding:0;',
    'border:1px solid var(--mm-line-2,#27393a);border-radius:12px;background:rgba(255,255,255,.04);',
    'color:#6f7a77;font:inherit;font-size:9.5px;font-weight:800;letter-spacing:.08em;line-height:1;',
    'cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.mm-lang-btn span{display:block}',
    '.mm-lang-btn .is-on{color:var(--mm-mint,#38f2c7)}',
    '.mm-lang-btn:hover{border-color:rgba(56,242,199,.45)}',
    '.mm-lang-btn:focus-visible{outline:2px solid #38f2c7;outline-offset:2px}',
    '.mm-lang-btn--bar{width:auto;min-width:44px;padding:0 9px;flex-direction:row;gap:5px;font-size:10.5px}'
  ].join('');

  function styleOnce() {
    if (doc.getElementById('mm-lang-css')) return;
    var s = doc.createElement('style');
    s.id = 'mm-lang-css';
    s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }

  function labelFor(btn) {
    var isKo = lang === 'ko';
    var label = t(isKo ? 'ui.lang.switchToEn' : 'ui.lang.switchToKo');
    if (label === (isKo ? 'ui.lang.switchToEn' : 'ui.lang.switchToKo')) {
      label = isKo ? '언어: 한국어. Switch to English.' : 'Language: English. 한국어로 보기.';
    }
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    var spans = btn.getElementsByTagName('span');
    for (var i = 0; i < spans.length; i++) {
      var on = spans[i].getAttribute('data-code') === lang;
      spans[i].className = on ? 'is-on' : '';
    }
  }

  function mount() {
    var slots = doc.querySelectorAll('[data-lang-slot]');
    if (!slots.length) return;
    styleOnce();
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      if (slot.querySelector('.mm-lang-btn')) { labelFor(slot.querySelector('.mm-lang-btn')); continue; }
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'mm-lang-btn' + (slot.getAttribute('data-lang-slot') === 'bar' ? ' mm-lang-btn--bar' : '');
      var ko = doc.createElement('span'); ko.setAttribute('data-code', 'ko'); ko.textContent = 'KR';
      var en = doc.createElement('span'); en.setAttribute('data-code', 'en'); en.textContent = 'EN';
      btn.appendChild(ko); btn.appendChild(en);
      btn.addEventListener('click', function () {
        setLang(lang === 'ko' ? 'en' : 'ko');
      });
      slot.appendChild(btn);
      labelFor(btn);
    }
  }

  function reflect() {
    var html = doc.documentElement;
    html.setAttribute('lang', lang);
    html.setAttribute('data-lang', lang);
  }

  function setLang(next, opts) {
    next = norm(next);
    if (!next || SUPPORTED.indexOf(next) < 0) return false;
    lang = next;
    try { localStorage.setItem(STORE, next); } catch (e) { /* private mode: this page still switches */ }
    reflect();
    apply();
    mount();
    if (!opts || opts.url !== false) rewriteUrl(next);
    fire();
    return true;
  }

  function boot() {
    reflect();
    apply();
    mount();
  }

  window.MonoMintI18n = {
    get lang() { return lang; },
    t: t,
    apply: apply,
    setLang: setLang,
    onChange: onChange,
    mount: mount,
    refresh: boot
  };

  if (doc.readyState === 'loading') {
    /* Body markup above this script is already parsed, so the first pass runs
       now (no Korean flash for an English visitor); this second pass catches
       anything the app builds while the document finishes loading. */
    boot();
    doc.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
