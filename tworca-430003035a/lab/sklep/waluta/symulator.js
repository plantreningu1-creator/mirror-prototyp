/* Symulator waluty W – port S15_symulacja_waluty.py (S-15, Mirror Gamer) do JS.
 *
 * WSZYSTKIE LICZBY W PARAMS_DD_OTWARTE SA HIPOTEZAMI Z S-15 [H] i czekaja na decyzje Dawida.
 * To nie sa ceny, kursy ani pakiety do wdrozenia. Symulator przyjmuje parametry jako wejscie
 * (patrz domyslneParametry()), wiec zmiana wartosci nie wymaga zmiany logiki.
 *
 * Zasady stale (zatwierdzone, nie parametry):
 *  - DEC-162: waluta widoczna od dnia 1, darmowy pakiet startowy (wyprawka) w miesiacu startu.
 *  - DEC-163: polecenia jednopoziomowe, bez gotowki: 3 przyprowadzone platace osoby = miesiac gratis.
 *  - Waluta nie kupuje punktow, rang ani treningu (zakupy tylko szafa/przestrzen/skarbiec/kupony/rezerwacje).
 *
 * Uzycie: Node (require) lub przegladarka (window.MirrorWaluta). Bez zaleznosci.
 */
(function (root) {
  'use strict';

  /* ---------- Parametry czekajace na decyzje (DD-otwarte) ---------- */
  // Kazda stala: wartosc [H] z S-15 + oznaczenie DD-otwarte. Zadna nie jest decyzja.
  var PARAMS_DD_OTWARTE = {
    // DD-otwarte: horyzont symulacji (miesiace) i tygodnie w miesiacu
    MIES: 36, TYG: 4.33,
    // DD-otwarte: stawki zrodel (S-15 §4.2, Z-1..Z-5)
    STAWKA_TYG: 10, WYPRAWKA: 20, BRAMA: 15, CO_TYG_BRAMA: 5, ETAP: 25, CO_TYG_ETAP: 10, ODKRYCIA_MIES: 4,
    // DD-otwarte: waluta z operacji do skarbca (O-1, tylko M2)
    OPER_DO_SKARBCA: 3,
    // DD-otwarte: kupony partnerow (M-3)
    PULA_KUPONOW: 15, CENA_KUPONU: 40,
    // DD-otwarte: zapowiedzi (M-4): prog, cena rezerwacji
    PROG_ZAPOWIEDZI: 0.25, CENA_REZERWACJI: 60,
    // DD-otwarte: projekty wspolne (M-2): nazwa, koszt; limit wplaty jednej osoby; skala kosztu z wyspa
    PROJEKTY_M2: [['siedziba gildii', 800], ['dekoracje sektora', 1500], ['plac miejski', 3000]],
    LIMIT_WPLATY_PROJEKTU: 0.20, SKALA_KOSZTU_OD: 30,
    // DD-otwarte: populacja miasta (miesiac -> aktywni) i odplyw miesieczny
    POPULACJA: { 1: 10, 6: 30, 12: 60, 24: 120, 36: 250 }, ODPLYW: 0.04,
    // DD-otwarte: partnerzy kuponow w czasie (progi miesiecy -> liczba partnerow)
    PARTNERZY_PROGI: [[7, 0], [13, 1], [25, 3], [Infinity, 5]],
    // DD-otwarte: katalog – ceny i skladniki (S-15 katalog())
    KATALOG_DZIEN1: [[20, 'tlo'], [30, 'obroza pupila'], [30, 'lampa'], [40, 'ramka portretu']],
    // DD-otwarte: polecenia (DEC-163 ustala zasade; nagroda w W i limity pozostaja otwarte)
    POLECENIA: {
      PROG_PLATACYCH: 3,      // DEC-163: 3 przyprowadzone platace osoby = miesiac gratis (zasada zatwierdzona)
      NAGRODA_W: 0,           // DD-otwarte: DEC-163 = bez gotowki; czy w ogole jakakolwiek W – brak decyzji, zero = brak
      LIMIT_DARMOWYCH_MIES: null // DD-otwarte: czy darmowe miesiace sie kumuluja i do ilu (null = bez limitu w modelu)
    }
  };

  // Profile z GPT/05 (fikcyjne), jak w S-15 (przerwy jako tablica).
  var PROFILE = {
    Anna:      { sesji: 2, realizacja: 0.80, sklonnosc: 0.60, wspolne: 0.30, przerwy: [4, 10, 17], start: 1, koniec_planu: 12 },
    Michal:    { sesji: 4, realizacja: 0.95, sklonnosc: 0.25, wspolne: 0.20, przerwy: [8], start: 1, koniec_planu: 99 },
    Katarzyna: { sesji: 3, realizacja: 0.85, sklonnosc: 0.40, wspolne: 0.70, przerwy: [13], start: 1, koniec_planu: 99 },
    Magda:     { sesji: 2, realizacja: 0.70, sklonnosc: 0.85, wspolne: 0.15, przerwy: [6, 7], start: 1, koniec_planu: 99 },
    Tomasz:    { sesji: 3, realizacja: 0.85, sklonnosc: 0.50, wspolne: 0.30, przerwy: [], start: 25, koniec_planu: 99 }
  };

  function kopia(o) { return JSON.parse(JSON.stringify(o, function (k, v) { return v === Infinity ? 'Infinity' : v; }), function (k, v) { return v === 'Infinity' ? Infinity : v; }); }

  function domyslneParametry() { return kopia(PARAMS_DD_OTWARTE); }

  /* ---------- Generator losowy zgodny z Python random (MT19937, seed int) ---------- */
  function Rng(seed) {
    var N = 624, M = 397, mt = new Array(N), idx = N, gaussNext = null;
    function initGenrand(s) {
      mt[0] = s >>> 0;
      for (var i = 1; i < N; i++) {
        var p = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = (((((p & 0xffff0000) >>> 16) * 1812433253) << 16) + (p & 0x0000ffff) * 1812433253 + i) >>> 0;
      }
    }
    function mul32(a, b) { return (((((a & 0xffff0000) >>> 16) * b) << 16) + (a & 0xffff) * b) >>> 0; }
    function initByArray(key) {
      initGenrand(19650218);
      var i = 1, j = 0, k = Math.max(N, key.length);
      for (; k; k--) {
        var s = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = ((mt[i] ^ mul32(s, 1664525)) + key[j] + j) >>> 0;
        i++; j++;
        if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
        if (j >= key.length) j = 0;
      }
      for (k = N - 1; k; k--) {
        var s2 = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = ((mt[i] ^ mul32(s2, 1566083941)) - i) >>> 0;
        i++;
        if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
      }
      mt[0] = 0x80000000;
    }
    function genrand() {
      var y, mag01 = [0, 0x9908b0df];
      if (idx >= N) {
        var kk;
        for (kk = 0; kk < N - M; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + M] ^ (y >>> 1) ^ mag01[y & 1]; }
        for (; kk < N - 1; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + (M - N)] ^ (y >>> 1) ^ mag01[y & 1]; }
        y = (mt[N - 1] & 0x80000000) | (mt[0] & 0x7fffffff); mt[N - 1] = mt[M - 1] ^ (y >>> 1) ^ mag01[y & 1];
        idx = 0;
      }
      y = mt[idx++];
      y ^= (y >>> 11); y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= (y >>> 18);
      return y >>> 0;
    }
    initByArray([seed >>> 0]);
    var self = {
      random: function () { var a = genrand() >>> 5, b = genrand() >>> 6; return (a * 67108864 + b) / 9007199254740992; },
      randbelow: function (n) { var k = 32 - Math.clz32(n), r = genrand() >>> (32 - k); while (r >= n) r = genrand() >>> (32 - k); return r; },
      choice: function (seq) { return seq[self.randbelow(seq.length)]; },
      randint: function (a, b) { return a + self.randbelow(b - a + 1); },
      gauss: function (mu, sigma) {
        var z = gaussNext; gaussNext = null;
        if (z === null) {
          var x2pi = self.random() * 2 * Math.PI, g2rad = Math.sqrt(-2 * Math.log(1 - self.random()));
          z = Math.cos(x2pi) * g2rad; gaussNext = Math.sin(x2pi) * g2rad;
        }
        return mu + z * sigma;
      }
    };
    return self;
  }

  // Python round(): do parzystej przy .5
  function pyRound(x) {
    var f = Math.floor(x), d = x - f;
    if (d < 0.5) return f;
    if (d > 0.5) return f + 1;
    return f % 2 === 0 ? f : f + 1;
  }

  /* ---------- Katalog, populacja, zarobek ---------- */
  function katalog(model, P) {
    var k = [], q, m, i;
    if (['M1', 'M2', 'M2b', 'M3', 'M4'].indexOf(model) >= 0) {
      for (i = 0; i < P.KATALOG_DZIEN1.length; i++) k.push([1, P.KATALOG_DZIEN1[i][0], P.KATALOG_DZIEN1[i][1]]);
    }
    if (model === 'M1') {
      for (q = 1; q <= 12; q++) {
        m = 1 + 3 * q;
        k.push([m, 30, 'dodatek'], [m, 40, 'dekoracja'], [m, 60, 'akcesorium'], [m, m >= 7 ? 80 : 50, m >= 7 ? 'stroj' : 'tlo sezonu']);
      }
      for (m = 10; m < 37; m += 3) k.push([m, 20, 'pracownia: kolor']);
    }
    if (model === 'M2' || model === 'M2b') for (q = 1; q <= 12; q++) { m = 1 + 3 * q; k.push([m, 30, 'dodatek'], [m, 50, 'dekoracja']); }
    if (model === 'M3') for (q = 1; q <= 12; q++) { m = 1 + 3 * q; k.push([m, 40, 'dodatek'], [m, 60, 'akcesorium']); }
    if (model === 'M4') for (m = 4; m < 37; m += 3) k.push([m, 30, 'dodatek']);
    k.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0); });
    return k;
  }

  function partnerzy(m, P) { for (var i = 0; i < P.PARTNERZY_PROGI.length; i++) if (m < P.PARTNERZY_PROGI[i][0]) return P.PARTNERZY_PROGI[i][1]; return 0; }

  function celPopulacji(m, P) {
    var pts = Object.keys(P.POPULACJA).map(Number).sort(function (a, b) { return a - b; });
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1];
      if (a <= m && m <= b) return P.POPULACJA[a] + (P.POPULACJA[b] - P.POPULACJA[a]) * (m - a) / (b - a);
    }
    return P.POPULACJA[pts[pts.length - 1]];
  }

  // Zwraca [portfel, tygodnie_zrealizowane]. DEC-162: wyprawka w miesiacu startu (dzien 1 gracza).
  function zarobek(p, m, P, rng) {
    if (m < p.start) return [0, 0];
    var w = 0;
    if (m === p.start) w += P.WYPRAWKA;
    w += P.ODKRYCIA_MIES;
    var plan = m <= p.koniec_planu && p.przerwy.indexOf(m) < 0;
    var tyg = 0;
    if (plan) {
      var real = rng ? Math.min(1, Math.max(0, rng.gauss(p.realizacja, 0.08))) : p.realizacja;
      tyg = P.TYG * real;
      w += P.STAWKA_TYG * tyg;
      w += P.BRAMA * P.TYG / P.CO_TYG_BRAMA + P.ETAP * P.TYG / P.CO_TYG_ETAP;
    }
    return [w, tyg];
  }

  function Gracz(nazwa, p, model) {
    this.n = nazwa; this.p = p; this.model = model;
    this.saldo = 0; this.zarobione = 0; this.wydane = {}; this.posiada = {}; this.zarezerwowane = [];
    this.aktywny = true; this.minSaldo = 0;
  }
  Gracz.prototype.wydaj = function (ujscie, kwota) {
    this.saldo -= kwota; this.wydane[ujscie] = (this.wydane[ujscie] || 0) + kwota;
    if (this.saldo < this.minSaldo) this.minSaldo = this.saldo;
  };

  function nowyStan(P) {
    return { skarbiec: 0, emisja_skarbiec: 0, projekt: P.PROJEKTY_M2[0].slice(), ukonczone: [], wplaty: {}, kupony: {}, kupony_brak: 0,
      rez: {}, aktywni_przy: {}, powstale: {}, niepowstale: {}, zwroty: 0 };
  }
  function liczKluczy(o) { return Object.keys(o).length; }

  function krok(g, m, kat, stan, P, rng) {
    var z = zarobek(g.p, m, P, rng), w = z[0], tyg = z[1];
    g.saldo += w; g.zarobione += w;
    if (g.model === 'M2') { stan.skarbiec += P.OPER_DO_SKARBCA * tyg; stan.emisja_skarbiec += P.OPER_DO_SKARBCA * tyg; }
    if (m < g.p.start) return;
    var budzet = g.saldo * g.p.sklonnosc, i;
    if (g.model === 'M2' || g.model === 'M2b') {
      var wsp = budzet * g.p.wspolne, proj = stan.projekt;
      if (proj) {
        var limit = P.LIMIT_WPLATY_PROJEKTU * proj[1] - (stan.wplaty[g.n] || 0);
        var k = Math.max(0, Math.min(wsp, limit));
        if (k > 0) { g.wydaj('skarbiec', k); stan.skarbiec += k; stan.wplaty[g.n] = (stan.wplaty[g.n] || 0) + k; budzet -= k; }
      }
    }
    if (g.model === 'M3' && m % 3 === 1) {
      var np = partnerzy(m, P);
      for (var pid = 0; pid < np; pid++) {
        var klucz = m + ',' + pid;
        if (budzet >= P.CENA_KUPONU && (stan.kupony[klucz] || 0) < P.PULA_KUPONOW * 3) {
          g.wydaj('kupony', P.CENA_KUPONU); budzet -= P.CENA_KUPONU; stan.kupony[klucz] = (stan.kupony[klucz] || 0) + 1;
        } else if (budzet >= P.CENA_KUPONU) stan.kupony_brak += 1;
      }
    }
    if (g.model === 'M4' && m % 3 === 1 && m >= 1) {
      for (var zid = 0; zid < 2; zid++) {
        if (budzet >= P.CENA_REZERWACJI) {
          g.wydaj('rezerwacje', P.CENA_REZERWACJI); budzet -= P.CENA_REZERWACJI;
          g.zarezerwowane.push([m + 3, P.CENA_REZERWACJI, m + ',' + zid]);
          stan.rez[m + ',' + zid] = (stan.rez[m + ',' + zid] || 0) + 1;
        }
      }
    }
    for (i = 0; i < kat.length; i++) {
      var od = kat[i][0], cena = kat[i][1], key = kat[i].join('|');
      if (od <= m && !g.posiada[key] && cena <= budzet) { g.wydaj('szafa i przestrzen', cena); budzet -= cena; g.posiada[key] = true; }
    }
  }

  function rozliczZapowiedzi(gracze, m, stan, P) {
    var aktywni = Math.max(1, gracze.filter(function (g) { return g.aktywny; }).length);
    gracze.forEach(function (g) {
      var zostaje = [];
      g.zarezerwowane.forEach(function (r) {
        var mdec = r[0], kwota = r[1], zid = r[2];
        if (mdec === m) {
          var przy = stan.aktywni_przy[zid] !== undefined ? stan.aktywni_przy[zid] : aktywni;
          if ((stan.rez[zid] || 0) >= P.PROG_ZAPOWIEDZI * przy) stan.powstale[zid] = true;
          else { g.saldo += kwota; g.wydane.rezerwacje -= kwota; stan.zwroty += kwota; stan.niepowstale[zid] = true; }
        } else zostaje.push(r);
      });
      g.zarezerwowane = zostaje;
    });
  }

  function profileKopia(p) { var o = {}; for (var k in p) o[k] = Array.isArray(p[k]) ? p[k].slice() : p[k]; return o; }
  function zaokr(o) { var r = {}; Object.keys(o).forEach(function (k) { if (pyRound(o[k])) r[k] = pyRound(o[k]); }); return r; }

  /* ---------- Symulacja osob (deterministyczna) ---------- */
  // Zwraca { wynik: {miesiac: {imie: [saldo, zarobione, wydane]}}, minSaldo }.
  function symulujOsoby(model, params, profile) {
    var P = params || domyslneParametry(), kat = katalog(model, P), stan = nowyStan(P), wynik = {}, minSaldo = 0;
    var gracze = Object.keys(profile || PROFILE).map(function (n) { return new Gracz(n, profileKopia((profile || PROFILE)[n]), model); });
    for (var m = 1; m <= P.MIES; m++) {
      gracze.forEach(function (g) { krok(g, m, kat, stan, P, null); });
      if (model === 'M4') {
        stan.aktywni_przy[m + ',0'] = 4; stan.aktywni_przy[m + ',1'] = 4;
        rozliczZapowiedzi(gracze, m, stan, P);
      }
      gracze.forEach(function (g) { if (g.minSaldo < minSaldo) minSaldo = g.minSaldo; });
      if (m === 1 || m === 6 || m === 12 || m === 36) {
        wynik[m] = {};
        gracze.forEach(function (g) { wynik[m][g.n] = [pyRound(g.saldo), pyRound(g.zarobione), zaokr(g.wydane)]; });
      }
    }
    return { wynik: wynik, minSaldo: minSaldo };
  }

  /* ---------- Symulacja miasta (losowa, seed jak w S-15) ---------- */
  function symulujMiasto(model, params, seed) {
    var P = params || domyslneParametry(), rng = Rng(seed === undefined ? 7 : seed), kat = katalog(model, P), stan = nowyStan(P);
    var gracze = [], odplyneli = [], licznik = 0, emisja = 0, tab = {}, minSaldo = 0, emisja_m = 0;
    var typy = ['Anna', 'Michal', 'Katarzyna', 'Magda'];
    for (var m = 1; m <= P.MIES; m++) {
      var cel = pyRound(celPopulacji(m, P));
      gracze.slice().forEach(function (g) {
        if (rng.random() < P.ODPLYW) { g.aktywny = false; gracze.splice(gracze.indexOf(g), 1); odplyneli.push(g); }
      });
      while (gracze.length < cel) {
        licznik++;
        var typ = rng.choice(typy), p = profileKopia(PROFILE[typ]);
        p.start = m; p.koniec_planu = 99; p.przerwy = [m + rng.randint(2, 12)];
        gracze.push(new Gracz(typ + licznik, p, model));
      }
      if (model === 'M4' && m % 3 === 1) { stan.aktywni_przy[m + ',0'] = gracze.length; stan.aktywni_przy[m + ',1'] = gracze.length; }
      var sumaZ = function (lista) { return lista.reduce(function (s, g) { return s + g.zarobione; }, 0); };
      var przed = sumaZ(gracze.concat(odplyneli));
      gracze.forEach(function (g) { krok(g, m, kat, stan, P, rng); });
      emisja_m = sumaZ(gracze.concat(odplyneli)) - przed;
      emisja += emisja_m;
      if (model === 'M4') rozliczZapowiedzi(gracze.concat(odplyneli), m, stan, P);
      if ((model === 'M2' || model === 'M2b') && stan.projekt && stan.skarbiec >= stan.projekt[1]) {
        stan.skarbiec -= stan.projekt[1]; stan.ukonczone.push([stan.projekt[0], m]);
        var nast = P.PROJEKTY_M2[stan.ukonczone.length % P.PROJEKTY_M2.length], koszt = nast[1];
        if (model === 'M2b') koszt = Math.trunc(koszt * Math.max(1, gracze.length / P.SKALA_KOSZTU_OD));
        stan.projekt = [nast[0], koszt]; stan.wplaty = {};
      }
      gracze.concat(odplyneli).forEach(function (g) { if (g.minSaldo < minSaldo) minSaldo = g.minSaldo; });
      if (m === 1 || m === 6 || m === 12 || m === 24 || m === 36) {
        var akt = 0, usp = 0, wyd = {};
        gracze.forEach(function (g) { akt += g.saldo; });
        odplyneli.forEach(function (g) { usp += g.saldo; });
        gracze.concat(odplyneli).forEach(function (g) { Object.keys(g.wydane).forEach(function (k) { wyd[k] = (wyd[k] || 0) + g.wydane[k]; }); });
        var kupWyd = 0; Object.keys(stan.kupony).forEach(function (k) { kupWyd += stan.kupony[k]; });
        tab[m] = { aktywni: gracze.length, odplyneli: odplyneli.length, emisja_mies: pyRound(emisja_m), emisja_lacznie: pyRound(emisja),
          saldo_aktywnych: pyRound(akt), saldo_uspione: pyRound(usp), nawis_mies: emisja_m ? pyRound(akt / emisja_m * 10) / 10 : 0,
          wydatki: zaokr(wyd), skarbiec: pyRound(stan.skarbiec), projekty: stan.ukonczone.slice(), kupony_wydane: kupWyd,
          kupony_zabraklo: stan.kupony_brak, zapowiedzi_powstale: liczKluczy(stan.powstale), zapowiedzi_zwrot: liczKluczy(stan.niepowstale),
          zwroty_W: pyRound(stan.zwroty) };
      }
    }
    return { tab: tab, minSaldo: minSaldo };
  }

  /* ---------- Sklep (demonstrator): portfel jednego gracza od dnia 1 ---------- */
  // DEC-162: waluta widoczna od dnia 1, wyprawka przy tworzeniu postaci.
  function nowyPortfel(params) {
    var P = params || domyslneParametry();
    return { saldo: P.WYPRAWKA, zarobione: P.WYPRAWKA, posiada: [], dzien: 1 };
  }
  // Zakup: nigdy nie schodzi ponizej 0. Zwraca { ok, powod }.
  function kup(portfel, przedmiot) {
    if (portfel.posiada.indexOf(przedmiot.nazwa) >= 0) return { ok: false, powod: 'juz posiadasz' };
    if (!(przedmiot.cena >= 0)) return { ok: false, powod: 'nieprawidlowa cena' };
    if (przedmiot.cena > portfel.saldo) return { ok: false, powod: 'za malo W' };
    portfel.saldo -= przedmiot.cena; portfel.posiada.push(przedmiot.nazwa);
    return { ok: true };
  }
  function dodajTydzien(portfel, realizacja, params) {
    var P = params || domyslneParametry(), r = Math.min(1, Math.max(0, realizacja)), w = P.STAWKA_TYG * r;
    portfel.saldo += w; portfel.zarobione += w; return w;
  }
  // DEC-163: 3 przyprowadzone platace osoby = miesiac gratis; zadnej gotowki; waluta nie zmienia sie.
  function polecenia(platacyPrzyprowadzeni, params) {
    var P = (params || domyslneParametry()).POLECENIA, n = Math.max(0, Math.floor(platacyPrzyprowadzeni)), mies = Math.floor(n / P.PROG_PLATACYCH);
    if (P.LIMIT_DARMOWYCH_MIES !== null && P.LIMIT_DARMOWYCH_MIES !== undefined) mies = Math.min(mies, P.LIMIT_DARMOWYCH_MIES);
    return { darmoweMiesiace: mies, gotowkaZl: 0, nagrodaW: P.NAGRODA_W };
  }

  var api = { PARAMS_DD_OTWARTE: PARAMS_DD_OTWARTE, PROFILE: PROFILE, domyslneParametry: domyslneParametry, Rng: Rng, katalog: katalog,
    zarobek: zarobek, symulujOsoby: symulujOsoby, symulujMiasto: symulujMiasto, nowyPortfel: nowyPortfel, kup: kup,
    dodajTydzien: dodajTydzien, polecenia: polecenia };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MirrorWaluta = api;
})(typeof window !== 'undefined' ? window : this);
