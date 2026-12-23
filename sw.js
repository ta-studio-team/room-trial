/* Team room: the part that rings. Served next to index.html.
 * A signal arrives EMPTY (no text, no name, no room: it comes through the browser's push service).
 * Only then this file asks the room's own server what is new, and shows "הודעה חדשה מצ'יף".
 * It never shows the words of a message. It shows nothing while the room is open on the screen. */
'use strict';
var TITLE = "הודעה חדשה מצ'יף";
var PAIR_TITLE = "הודעה חדשה בחדר של צ'יף וג'יני";
var RING_PAIRS = ['chief-jinny'];
var OWNER = 'תמיר';
var DB = 'team-room-ring';

function config() { // {api, key}, written by the page for this address (the trial and the real room live on one site)
  return new Promise(function (done) {
    try {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('cfg'); };
      r.onerror = function () { done(null); };
      r.onsuccess = function () {
        try {
          var g = r.result.transaction('cfg', 'readonly').objectStore('cfg').get(self.registration.scope);
          g.onsuccess = function () { done(g.result || null); };
          g.onerror = function () { done(null); };
        } catch (_) { done(null); }
      };
    } catch (_) { done(null); }
  });
}

function ask(cfg) { // what the owner has not read: counts, times and names from our own server. null = could not ask
  if (!cfg || !cfg.api || !cfg.key) return Promise.resolve(null);
  var stop = typeof AbortController === 'function' ? new AbortController() : null;
  var tm = setTimeout(function () { if (stop) stop.abort(); }, 9000);
  return fetch(cfg.api, { method: 'POST', credentials: 'omit', signal: stop ? stop.signal : undefined, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: 'kBell', args: [cfg.key] }) })
    .then(function (r) { return r.json(); })
    .then(function (d) { clearTimeout(tm); return d && d.ok && d.result ? d.result : null; }, function () { clearTimeout(tm); return null; });
}

/** Pure: which place rings. '' = nothing is unread. null bell = the server could not be asked: ring without a place. */
function pick(bell) {
  if (!bell) return { place: 'private', title: TITLE, sure: false };
  var best = null;
  if (bell.private && bell.private.unread > 0) best = { place: 'private', title: TITLE, ts: String(bell.private.ts || '') };
  (bell.pairs || []).forEach(function (p) {
    if (RING_PAIRS.indexOf(p.id) < 0 || !(p.unread > 0) || p.by === OWNER) return;
    if (!best || String(p.ts || '') > best.ts) best = { place: p.id, title: p.by === "צ'יף" ? TITLE : PAIR_TITLE, ts: String(p.ts || '') };
  });
  return best ? { place: best.place, title: best.title, sure: true } : { place: '', title: '', sure: true };
}

function unread(bell, place) {
  if (place === 'private') return !!(bell.private && bell.private.unread > 0);
  return (bell.pairs || []).some(function (x) { return x.id === place && x.unread > 0 && x.by !== OWNER; });
}

function onPush() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    var open = cs.some(function (c) { return c.visibilityState === 'visible' && c.url.indexOf(self.registration.scope) === 0; });
    if (open) return null; // he is inside the room: the page shows it, the phone stays quiet
    return config().then(ask).then(function (bell) {
      var p = pick(bell);
      if (p.sure) self.registration.getNotifications().then(function (ns) { // what he already read elsewhere leaves the screen
        ns.forEach(function (n) { var pl = n.data && n.data.place; if (pl && pl !== p.place && !unread(bell, pl)) n.close(); });
      }, function () {});
      if (!p.place) { // already read somewhere else. The browser wants a notification for every signal: a silent one that leaves at once
        return self.registration.showNotification(TITLE, { tag: 'ring-none', silent: true, data: { place: 'private' } })
          .then(function () { return self.registration.getNotifications({ tag: 'ring-none' }); })
          .then(function (ns) { ns.forEach(function (n) { n.close(); }); });
      }
      return self.registration.showNotification(p.title, {
        tag: 'ring-' + p.place, renotify: true, dir: 'rtl', lang: 'he', icon: 'ring-icon.png', badge: 'ring-icon.png',
        vibrate: [300, 150, 300, 150, 600], data: { place: p.place }
      });
    });
  });
}

function onClick(n) {
  var place = (n.data && n.data.place) || 'private';
  n.close();
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    var mine = cs.filter(function (c) { return c.url.indexOf(self.registration.scope) === 0; })[0];
    if (mine && mine.focus) { mine.postMessage({ ringOpen: place }); return mine.focus(); }
    return self.clients.openWindow(self.registration.scope + '#ring=' + place);
  });
}

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) { e.waitUntil(onPush()); });
self.addEventListener('notificationclick', function (e) { e.waitUntil(onClick(e.notification)); });
