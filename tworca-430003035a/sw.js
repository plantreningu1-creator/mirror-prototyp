/* v2.59.3-g8 (19.12): numer wersji + aktualizacja z panelu; lab/ poza SW. */
'use strict';
/* v2.59.2-g8 (18.12, gamer-145): pakiet twórcy na gen7: generator planu w pełnej grze, plan po przycisku twórcy, SZKIC i ODMOWA, gra G1–G8, odmiana i minuty zaokrąglone. Logika i moduły bez zmian. */
/* Mirror: service worker (gamer-088), wariant: tworca
 * Zasady (z polecenia Dawida 12.12):
 *  - działa tylko w swoim folderze (zakres wyznacza miejsce pliku i rejestracja z zakresem „./”);
 *  - HTML: najpierw sieć, bez sieci kopia z pamięci podręcznej tego pliku;
 *  - NIE przejmuje strony sam: nowa wersja czeka (brak wymuszonego przejęcia), aż użytkownik zdecyduje w komunikacie na stronie;
 *  - nie dotyka żadnych danych strony (postęp, dziennik, rejestr): ten plik w ogóle ich nie czyta ani nie zapisuje;
 *  - kasuje wyłącznie własne, starsze pamięci podręczne (nazwa zaczyna się od PREFIKS). */
const WARIANT = 'tworca';
const PREFIKS = 'mirror-pwa-' + WARIANT + '-';
const APP_VERSION = 'v2.80.0-w20a-e170-ob';   // standard wersji twórcy: ten sam numer co w index.html
const WERSJA = APP_VERSION;
const CACHE = PREFIKS + WERSJA;
const WYKLUCZ = 'lab/'; // v2.59.3: Laboratorium poza SW (wcześniej każda ramka lab/ dostawała główną stronę twórcy)
/* gamer-096 (v2.49.1): bez './' obok './index.html'. To był ten sam ~13,8 MB plik pobierany dwa razy przy instalacji SW (27 MB na telefonie);
 * nawigacje (także start_url „./”) i tak są obsługiwane kopią pod kluczem index.html (KLUCZ_HTML). */
const POWLOKA = ['./index.html', './manifest.webmanifest', './ikony/icon-192.png', './ikony/icon-512.png', './ikony/icon-maskable-192.png', './ikony/icon-maskable-512.png', './ikony/apple-touch-icon-180.png',
  './kolekcja-b/kbk01.webp',
  './kolekcja-b/kbk02.webp',
  './kolekcja-b/kbk03.webp',
  './kolekcja-b/kbk04.webp',
  './kolekcja-b/kbk05.webp',
  './kolekcja-b/kbk06.webp',
  './kolekcja-b/kbm01.webp',
  './kolekcja-b/kbm02.webp',
  './kolekcja-b/kbm03.webp',
  './kolekcja-b/kbm04.webp',
  './kolekcja-b/kbm05.webp',
  './kolekcja-b/kbm06.webp',
  './szlak/brama-zamknieta.webp',
  './szlak/brama-otwarta.webp'
];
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

/* gamer-105: dwie poprawki „nowa wersja nie dociera na telefon”.
 *  (1) Gdy sieć nie zdąży w CZEKAJ_NA_SIEC_MS (index.html ~13,8 MB na telefonie), strona dostaje kopię z pamięci, ale pobieranie TRWA DALEJ
 *      i kończy się zapisem do pamięci: e.waitUntil trzyma SW przy życiu do końca pobrania i zapisu (wcześniej przeglądarka mogła ubić SW po ~30 s
 *      i nowa kopia nigdy nie powstawała). Następne otwarcie dostaje nową kopię.
 *  (2) Zapytanie do sieci idzie z cache:'no-cache' (zawsze pytanie do serwera; 304 bez pobierania całości, gdy plik się nie zmienił), więc stara
 *      kopia z pamięci HTTP przeglądarki (GitHub Pages: max-age 600) nie nadpisuje świeżej kopii z instalacji SW.
 * Zasada Dawida bez zmian: SW nie przejmuje strony sam (skipWaiting tylko po poleceniu „przejmij” po kliknięciu). */
function siecPotemPamiec(klucz, koniec) {
  return caches.open(CACHE).then(function (c) {
    return c.match(klucz).then(function (zPamieci) {
      let zapis = Promise.resolve();
      const siec = fetch(klucz, { cache: 'no-cache' }).then(function (r) { if (r && r.ok) zapis = c.put(klucz, r.clone()).catch(function () {}); return r; });
      siec.then(function () { return zapis; }, function () {}).then(koniec, koniec);
      if (!zPamieci) return siec;
      return new Promise(function (ok, blad) {
        const t = setTimeout(function () { ok(zPamieci); }, CZEKAJ_NA_SIEC_MS);
        siec.then(function (r) { clearTimeout(t); ok(r); }, function () { clearTimeout(t); ok(zPamieci); });
      });
    });
  }).then(function (r) { return r; }, function (b) { koniec(); throw b; });
}
function trzymaj(e) { // przedłuża życie SW do wywołania zwróconej funkcji (wywołanie zwykłe, bez przejmowania strony)
  let k = function () {};
  const p = new Promise(function (r) { k = r; });
  if (typeof e.waitUntil === 'function') e.waitUntil(p);
  return k;
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!wZakresie(url)) return;
  if (url.pathname.slice(-6) === '/sw.js') return; // plik SW zawsze prosto z sieci (przeglądarka sama porównuje bajty)
  if (req.mode === 'navigate') { e.respondWith(siecPotemPamiec(KLUCZ_HTML, trzymaj(e))); return; }
  const wzglednie = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (wzglednie === 'manifest.webmanifest') { e.respondWith(siecPotemPamiec(req.url, trzymaj(e))); return; }
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(req).then(function (z) { return z || fetch(req).then(function (r) { if (r && r.ok) c.put(req, r.clone()); return r; }); });
  }));
});
