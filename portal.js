/* Mint Dungeon — PortalAdapter (v2.1.0)
   ---------------------------------------------------------------------------
   Tells the game which web-game portal it runs on, so it can behave the way
   that portal expects. Four portals are known:

     itch          itch.io        (game frame on *.itch.zone / *.hwcdn.net)
     crazygames    CrazyGames     (window.CrazyGames.SDK when the portal adds it)
     playgama      Playgama       (window.bridge, the Playgama Bridge)
     gamedistribution GameDistribution (window.gdsdk)

   Anything else is 'web' (our own site, localhost, a file).

   Detection order (first hit wins)
     1. ?portal=<id> in the URL           (QA and screenshots only)
     2. the portal's SDK object on window (only if the portal itself loaded it)
     3. this frame's own host name
     4. the parent page: location.ancestorOrigins, then document.referrer

   What the game does with it (game.js)
     - on a portal, links to the MonoMint hub (another game site) are hidden
     - the share text and score card point to the portal page, not to
       github.io

   Rewarded ads: a slot only. ADS_ON is false, no SDK script is loaded and no
   ad key is in this file, so rewardedReady() is always false and
   showRewarded() always resolves false. Turning ads on, and deciding what a
   reward is, is the owner's call (account, keys and portal contracts).

   No network requests, no storage, no tracking. Works in Node for tests. */
(function (root, factory) {
  var P = factory();
  if (typeof module === 'object' && module.exports) module.exports = P;
  else root.MDPortal = P.init(root);
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var VERSION = '2.1.0';
  var ADS_ON = false;   // the slot stays closed until the owner decides

  var PORTALS = {
    itch: { name: 'itch.io', hosts: /(^|\.)(itch\.io|itch\.zone|hwcdn\.net)$/ },
    crazygames: { name: 'CrazyGames', hosts: /(^|\.)crazygames\.[a-z.]+$/ },
    playgama: { name: 'Playgama', hosts: /(^|\.)playgama\.[a-z.]+$/ },
    gamedistribution: { name: 'GameDistribution', hosts: /(^|\.)gamedistribution\.com$/ }
  };
  var IDS = Object.keys(PORTALS);

  function hostOf(url) {
    if (!url) return '';
    var m = String(url).match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i);
    return m ? m[1].toLowerCase() : '';
  }
  function byHost(host) {
    if (!host) return null;
    for (var i = 0; i < IDS.length; i++) if (PORTALS[IDS[i]].hosts.test(host)) return IDS[i];
    return null;
  }
  function bySdk(g) {
    if (!g) return null;
    try {
      if (g.CrazyGames && g.CrazyGames.SDK) return 'crazygames';
      if (g.gdsdk && typeof g.gdsdk.showAd === 'function') return 'gamedistribution';
      if (g.bridge && g.bridge.advertisement) return 'playgama';
    } catch (e) { /* a cross-origin getter can throw; treat as absent */ }
    return null;
  }

  /* env: { param, host, ancestors: [origin…], referrer, globals }
     Returns { id, name, onPortal, pageUrl }. pageUrl is the portal page to
     share (the referrer when it belongs to the same portal), or null. */
  function detect(env) {
    env = env || {};
    var id = null, param = env.param ? String(env.param).toLowerCase() : '';
    if (param && PORTALS[param]) id = param;
    if (!id && param === 'web') id = 'web';
    if (!id) id = bySdk(env.globals);
    if (!id) id = byHost(env.host);
    var anc = env.ancestors || [];
    for (var i = 0; !id && i < anc.length; i++) id = byHost(hostOf(anc[i]));
    if (!id) id = byHost(hostOf(env.referrer));
    if (!id) id = 'web';
    var on = id !== 'web';
    var ref = env.referrer && byHost(hostOf(env.referrer)) === id ? String(env.referrer).split('#')[0] : null;
    /* itch.io's game frame is on a CDN host; the page people visit is the
       *.itch.io referrer, never the frame itself */
    if (ref && id === 'itch' && !/(^|\.)itch\.io$/.test(hostOf(ref))) ref = null;
    return { id: id, name: on ? PORTALS[id].name : 'MonoMint', onPortal: on, pageUrl: on ? ref : null };
  }

  /* Rewarded-ad slot. ready() is false unless ADS_ON and the portal's own
     SDK is there; show() resolves true only when a reward was granted. */
  function rewarded(id, g, adsOn) {
    function sdk() {
      if (!adsOn || !g) return null;
      try {
        if (id === 'crazygames' && g.CrazyGames && g.CrazyGames.SDK && g.CrazyGames.SDK.ad) return 'crazygames';
        if (id === 'gamedistribution' && g.gdsdk && typeof g.gdsdk.showAd === 'function') return 'gamedistribution';
        if (id === 'playgama' && g.bridge && g.bridge.advertisement) return 'playgama';
      } catch (e) { /* ignore */ }
      return null;
    }
    function ready() { return !!sdk(); }
    function show() {
      var kind = sdk();
      if (!kind) return Promise.resolve(false);
      return new Promise(function (resolve) {
        var done = false;
        function end(ok) { if (!done) { done = true; resolve(!!ok); } }
        try {
          if (kind === 'crazygames') {
            g.CrazyGames.SDK.ad.requestAd('rewarded', { adFinished: function () { end(true); }, adError: function () { end(false); } });
          } else if (kind === 'gamedistribution') {
            g.gdsdk.showAd('rewarded').then(function () { end(true); }, function () { end(false); });
          } else {
            var ad = g.bridge.advertisement;
            var on = function (state) {
              if (state === 'rewarded') end(true);
              else if (state === 'closed' || state === 'failed') end(false);
            };
            if (typeof ad.on === 'function') ad.on('rewarded_state_changed', on);
            ad.showRewarded();
          }
        } catch (e) { end(false); }
        setTimeout(function () { end(false); }, 60000);   // never leave the game waiting
      });
    }
    return { ready: ready, show: show };
  }

  function init(w) {
    var loc = w.location || {}, d = w.document || {}, param = null, anc = [];
    try { param = new URLSearchParams(loc.search || '').get('portal'); } catch (e) { param = null; }
    try { if (loc.ancestorOrigins) for (var i = 0; i < loc.ancestorOrigins.length; i++) anc.push(loc.ancestorOrigins[i]); } catch (e) { anc = []; }
    var p = detect({ param: param, host: String(loc.hostname || '').toLowerCase(), ancestors: anc, referrer: d.referrer || '', globals: w });
    var r = rewarded(p.id, w, ADS_ON);
    p.VERSION = VERSION;
    p.rewardedReady = r.ready;
    p.showRewarded = r.show;
    return p;
  }

  return { VERSION: VERSION, ADS_ON: ADS_ON, PORTALS: PORTALS, detect: detect, hostOf: hostOf, rewarded: rewarded, init: init };
});
