/* Rxplain PWA layer: service worker, install button, update + offline notices, shortcut/share handling. */
(function () {
  'use strict';
  var doc = document;

  /* ---------- styles (use the page's own theme variables) ---------- */
  var css = [
    '.pwa-btn{display:inline-flex;align-items:center;gap:8px;border:0;background:var(--accent);color:var(--accent-ink);border-radius:999px;padding:7px 14px;font:700 13px var(--body);cursor:pointer;white-space:nowrap}',
    '.pwa-btn:hover{filter:brightness(1.07)}.pwa-btn[hidden]{display:none}',
    '.pwa-foot{background:none;border:0;color:inherit;font:inherit;text-decoration:underline;cursor:pointer;padding:0}.pwa-foot[hidden]{display:none}',
    '.pwa-bar{position:fixed;left:50%;bottom:max(16px,env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:50;max-width:min(560px,calc(100vw - 32px));display:flex;align-items:center;gap:12px;padding:10px 12px 10px 18px;border-radius:999px;background:var(--glass-solid);color:var(--ink);border:1px solid var(--glass-border);box-shadow:var(--shadow);font:500 14px var(--body)}',
    '.pwa-bar button{border:0;border-radius:999px;background:var(--accent);color:var(--accent-ink);font:700 13px var(--body);padding:7px 14px;cursor:pointer}',
    '.pwa-bar button.ghost{background:transparent;color:var(--muted);padding:7px 8px}',
    '.pwa-offline{position:sticky;top:0;z-index:40;margin:0 -16px;padding:6px 16px;text-align:center;font:600 13px var(--body);background:var(--warn);color:#fff}',
    '.pwa-modal{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:20px;background:rgba(5,6,20,.6)}',
    '.pwa-card{width:min(420px,100%);background:var(--glass-solid);color:var(--ink);border:1px solid var(--glass-border);border-radius:22px;padding:22px;box-shadow:var(--shadow)}',
    '.pwa-card h2{font:800 22px var(--display);margin:0 0 10px;letter-spacing:-.02em}',
    '.pwa-card ol{margin:0 0 16px;padding-left:20px;color:var(--muted)}.pwa-card li{margin:6px 0}',
    '.pwa-card b{color:var(--ink)}',
    '@media (max-width:420px){.pwa-btn span{display:none}.pwa-btn{padding:8px 10px}}'
  ].join('');
  var st = doc.createElement('style'); st.textContent = css; doc.head.appendChild(st);

  /* ---------- helpers ---------- */
  var standalone = function () {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  };
  var ua = navigator.userAgent || '';
  var isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|chrome|android/i.test(ua);
  var deferred = null;

  var ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14"/></svg>';

  /* ---------- install buttons (nav + footer) ---------- */
  var navBtn = doc.createElement('button');
  navBtn.type = 'button'; navBtn.id = 'install-btn'; navBtn.className = 'pwa-btn'; navBtn.hidden = true;
  navBtn.setAttribute('aria-label', 'Install Rxplain app');
  navBtn.innerHTML = ICON + '<span>Install app</span>';
  var navRight = doc.querySelector('.nav-r') || doc.querySelector('nav');
  if (navRight) navRight.insertBefore(navBtn, navRight.firstChild);

  var footBtn = doc.createElement('button');
  footBtn.type = 'button'; footBtn.className = 'pwa-foot'; footBtn.hidden = true; footBtn.textContent = 'Install the Rxplain app';
  var footer = doc.querySelector('footer');
  if (footer) footer.appendChild(footBtn);

  function sync() {
    var show = !standalone() && (deferred || (isIOS && isSafari));
    navBtn.hidden = footBtn.hidden = !show;
  }

  function iosHelp() {
    var m = doc.createElement('div'); m.className = 'pwa-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', 'Install Rxplain');
    m.innerHTML = '<div class="pwa-card"><h2>Install Rxplain</h2><ol><li>Tap the <b>Share</b> button in Safari\'s toolbar.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. Rxplain now opens like a normal app.</li></ol><button class="pwa-btn" type="button">Got it</button></div>';
    function close() { m.remove(); }
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('button')) close(); });
    doc.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); doc.removeEventListener('keydown', esc); } });
    doc.body.appendChild(m); m.querySelector('button').focus();
  }

  function install() {
    if (deferred) {
      var p = deferred; deferred = null; sync();
      p.prompt();
      p.userChoice.then(function () { sync(); }).catch(function () {});
    } else if (isIOS) { iosHelp(); }
  }
  navBtn.addEventListener('click', install);
  footBtn.addEventListener('click', install);

  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; sync(); });
  window.addEventListener('appinstalled', function () { deferred = null; sync(); toast('Rxplain installed. Find it on your home screen or app list.'); });
  if (window.matchMedia) {
    try { window.matchMedia('(display-mode: standalone)').addEventListener('change', sync); } catch (e) {}
  }
  sync();

  /* ---------- toast + offline banner ---------- */
  function toast(msg, actionLabel, action) {
    var old = doc.querySelector('.pwa-bar'); if (old) old.remove();
    var bar = doc.createElement('div'); bar.className = 'pwa-bar'; bar.setAttribute('role', 'status');
    var t = doc.createElement('span'); t.textContent = msg; bar.appendChild(t);
    if (actionLabel) { var a = doc.createElement('button'); a.type = 'button'; a.textContent = actionLabel; a.onclick = function () { bar.remove(); action(); }; bar.appendChild(a); }
    var x = doc.createElement('button'); x.type = 'button'; x.className = 'ghost'; x.textContent = 'Dismiss'; x.onclick = function () { bar.remove(); }; bar.appendChild(x);
    doc.body.appendChild(bar);
    if (!actionLabel) setTimeout(function () { bar.remove(); }, 6000);
  }

  var banner = null;
  function net() {
    if (navigator.onLine) { if (banner) { banner.remove(); banner = null; } return; }
    if (banner) return;
    banner = doc.createElement('div'); banner.className = 'pwa-offline'; banner.setAttribute('role', 'status');
    banner.textContent = 'You are offline. Recently searched medicines still work.';
    doc.body.insertBefore(banner, doc.body.firstChild);
  }
  window.addEventListener('online', net); window.addEventListener('offline', net); net();

  /* ---------- service worker + update flow ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    var hadController = !!navigator.serviceWorker.controller;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        function prompt(w) { toast('A new version of Rxplain is ready.', 'Update', function () { w.postMessage('SKIP_WAITING'); }); }
        if (reg.waiting && navigator.serviceWorker.controller) prompt(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var w = reg.installing; if (!w) return;
          w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) prompt(w); });
        });
        setInterval(function () { reg.update().catch(function () {}); }, 60 * 60 * 1000);
      }).catch(function () {});
      var reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () { if (reloaded || !hadController) return; reloaded = true; location.reload(); });
    });
  }

  /* ---------- shortcuts / share target: ?q=drug opens that search ---------- */
  try {
    var term = new URLSearchParams(location.search).get('q');
    var input = doc.getElementById('q'), form = doc.getElementById('form');
    if (term && input && form) {
      input.value = term.slice(0, 80);
      form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      if (history.replaceState) history.replaceState(null, '', location.pathname);
    }
  } catch (e) {}
})();
