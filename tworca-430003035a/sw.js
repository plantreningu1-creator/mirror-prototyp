'use strict';
/* Mirror: service worker (gamer-088), wariant: tworca
 * Zasady (z polecenia Dawida 12.12):
 *  - działa tylko w swoim folderze (zakres wyznacza miejsce pliku i rejestracja z zakresem „./”);
 *  - HTML: najpierw sieć, bez sieci kopia z pamięci podręcznej tego pliku;
 *  - NIE przejmuje strony sam: nowa wersja czeka (brak wymuszonego przejęcia), aż użytkownik zdecyduje w komunikacie na stronie;
 *  - nie dotyka żadnych danych strony (postęp, dziennik, rejestr): ten plik w ogóle ich nie czyta ani nie zapisuje;
 *  - kasuje wyłącznie własne, starsze pamięci podręczne (nazwa zaczyna się od PREFIKS). */
const WARIANT = 'tworca';
const PREFIKS = 'mirror-pwa-' + WARIANT + '-';
const WERSJA = '278667ffc1e2';
const CACHE = PREFIKS + WERSJA;
const WYKLUCZ = ''; // podfolder innego wariantu, którego ten SW nigdy nie obsługuje ('' = brak)
/* gamer-096 (v2.49.1): bez './' obok './index.html'. To był ten sam ~13,8 MB plik pobierany dwa razy przy instalacji SW (27 MB na telefonie);
 * nawigacje (także start_url „./”) i tak są obsługiwane kopią pod kluczem index.html (KLUCZ_HTML). */
const POWLOKA = ['./index.html', './manifest.webmanifest', './ikony/icon-192.png', './ikony/icon-512.png', './ikony/icon-maskable-192.png', './ikony/icon-maskable-512.png', './ikony/apple-touch-icon-180.png'];
const KLUCZ_HTML = new URL('./index.html', self.registration.scope).href;
const CZEKAJ_NA_SIEC_MS = 5000;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(POWLOKA.map(function (u) { return c.add(new Request(u, { cache: 'reload' })).catch(function () {}); }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (nazwy) {
    return Promise.all(nazwy.filter(function (n) { return n.indexOf(PREFIKS) === 0 && n !== CACHE; }).map(function (n) { return caches.delete(n); }));
  }));
});

self.addEventListener('message', function (e) {
  const d = e.data || {};
  if (d.t === 'wersja' && e.ports && e.ports[0]) e.ports[0].postMessage({ wersja: WERSJA, wariant: WARIANT });
  if (d.t === 'przejmij') self.skipWaiting(); // tylko na wyraźne polecenie strony, po kliknięciu użytkownika
});

function wZakresie(url) {
  if (url.origin !== self.location.origin) return false;
  const zakres = new URL(self.registration.scope).pathname;
  if (url.pathname.indexOf(zakres) !== 0) return false;
  if (WYKLUCZ && url.pathname.indexOf(zakres + WYKLUCZ) === 0) return false;
  return true;
}

function siecPotemPamiec(req, klucz) {
  return caches.open(CACHE).then(function (c) {
    return c.match(klucz).then(function (zPamieci) {
      const siec = fetch(req).then(function (r) { if (r && r.ok) c.put(klucz, r.clone()); return r; });
      if (!zPamieci) return siec;
      return new Promise(function (ok, blad) {
        const t = setTimeout(function () { ok(zPamieci); }, CZEKAJ_NA_SIEC_MS);
        siec.then(function (r) { clearTimeout(t); ok(r); }, function () { clearTimeout(t); ok(zPamieci); });
      });
    });
  });
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!wZakresie(url)) return;
  if (url.pathname.slice(-6) === '/sw.js') return; // plik SW zawsze prosto z sieci (przeglądarka sama porównuje bajty)
  if (req.mode === 'navigate') { e.respondWith(siecPotemPamiec(req, KLUCZ_HTML)); return; }
  const wzglednie = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (wzglednie === 'manifest.webmanifest') { e.respondWith(siecPotemPamiec(req, req.url)); return; }
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req).then(function (z) { return z || fetch(req).then(function (r) { if (r && r.ok) c.put(req, r.clone()); return r; }); });
  }));
});
