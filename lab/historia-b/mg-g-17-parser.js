'use strict';
// Parser pliku historii treningowej MG-G-17 (engine-015), wydzielony z demonstratora w engine-018 bez zmian logiki.
// Używany przez mg-g-17-import-demo.html (<script src>) oraz testy (require). Opis: mg-g-17-format.md
// Parser zgodny z modelem dziennika prototypu (MGJ: validExercise / missingFor).
var REQUIRED = ['data', 'cwiczenie', 'serie', 'jednostka'];
var COLS = ['data', 'cwiczenie', 'serie', 'powtorzenia', 'ciezar', 'jednostka', 'cm_kg', 'partia', 'miejsce', 'uwagi'];
var LOAD = { kg: 'weighted', w: 'weighted', cc: 'bodyweight', guma: 'band' };
var PARTS = { chest: 'chest', back: 'back', arms: 'arms', shouldergirdle: 'shoulderGirdle', legs: 'legs', core: 'core',
  klatka: 'chest', plecy: 'back', grzbiet: 'back', ramiona: 'arms', 'obręcz barkowa': 'shoulderGirdle', 'obrecz barkowa': 'shoulderGirdle', nogi: 'legs', brzuch: 'core' };
var REASON = {
  bad_columns: 'zła liczba pól w wierszu', bad_day: 'data nieczytelna, nieistniejąca albo z przyszłości',
  bad_exercise_name: 'brak nazwy ćwiczenia', bad_sets: 'liczba serii nie jest liczbą całkowitą 1–20',
  bad_reps: 'powtórzenia: zła liczba wartości albo poza 0–500', bad_kg: 'ciężar: zła liczba wartości, ≤0, >1000 albo tekst',
  kg_not_allowed: 'ciężar podany przy ciężarze ciała / gumie', bad_unit: 'jednostka inna niż kg, w, cc, guma',
  bad_cm: 'CM nie jest liczbą > 0', bad_part: 'nieznana partia mięśniowa', duplicate_content: 'duplikat wiersza (ta sama data, ćwiczenie i treść)'
};
var MISS = { kg_per_set: 'brak kg w seriach', cm_per_loaded_exercise: 'brak CM', reps_done_per_set: 'brak powtórzeń', muscle_group: 'brak partii', load_not_quantified: 'guma bez wzoru S' };

function splitLine(line) { // separator ';', cudzysłów chroni separator
  var out = [], cur = '', q = false;
  for (var i = 0; i < line.length; i++) {
    var c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === ';' && !q) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map(function (s) { return s.trim(); });
}
function num(s) { s = String(s).replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? parseFloat(s) : NaN; }
function list(s, n) { // 1 wartość albo n wartości; zwraca tablicę długości n albo null przy błędzie
  var p = s.split('/').map(function (x) { return x.trim(); });
  if (p.length === 1) p = Array(n).fill(p[0]);
  return p.length === n ? p : null;
}
function parseDate(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s), d, mo, y;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else return null;
  var dt = new Date(y, mo - 1, d, 12, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  if (y < 2000 || dt.getTime() > Date.now()) return null;
  return { day: y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2), t: dt.getTime() };
}

function parseRow(f) {
  var dt = parseDate(f.data); if (!dt) return { err: 'bad_day' };
  if (!f.cwiczenie) return { err: 'bad_exercise_name' };
  if (!/^\d+$/.test(f.serie) || +f.serie < 1 || +f.serie > 20) return { err: 'bad_sets' };
  var n = +f.serie, unit = f.jednostka.toLowerCase();
  if (!LOAD.hasOwnProperty(unit)) return { err: 'bad_unit' };
  var reps = null;
  if (f.powtorzenia) {
    var rp = list(f.powtorzenia, n);
    if (!rp || !rp.every(function (x) { return /^\d+$/.test(x) && +x <= 500; })) return { err: 'bad_reps' };
    reps = rp.map(Number);
  }
  var kg = Array(n).fill(null), wRaw = null;
  if (f.ciezar) {
    if (unit === 'cc' || unit === 'guma') return { err: 'kg_not_allowed' };
    var kp = list(f.ciezar, n);
    if (!kp) return { err: 'bad_kg' };
    var kv = kp.map(num);
    if (!kv.every(function (x) { return isFinite(x) && x > 0 && x <= 1000; })) return { err: 'bad_kg' };
    if (unit === 'w') wRaw = f.ciezar; else kg = kv;   // „w”: przelicznik nieznany (DD-54), kg = null
  }
  var cm = null;
  if (f.cm_kg) { cm = num(f.cm_kg); if (!(cm > 0)) return { err: 'bad_cm' }; }
  var p = null;
  if (f.partia) { p = PARTS[f.partia.toLowerCase()]; if (!p) return { err: 'bad_part' }; }
  var ex = { n: f.cwiczenie, load: LOAD[unit], setsDone: n, kg: kg, reps: reps, cmKg: cm, p: p };
  return { dt: dt, place: f.miejsce || 'import', ex: ex, unit: unit, wRaw: wRaw, note: f.uwagi || '' };
}
function missing(x) { // jak missingFor() w MGJ
  var m = {};
  if (x.load === 'band') m.load_not_quantified = 1;
  if (x.load === 'weighted') {
    var known = x.kg.every(function (k) { return k !== null; });
    if (!known) m.kg_per_set = 1;
    if (!x.cmKg) m.cm_per_loaded_exercise = 1;
  }
  if (!(x.reps && x.reps.length >= x.setsDone)) m.reps_done_per_set = 1;
  if (!x.p) m.muscle_group = 1;
  return ['load_not_quantified', 'kg_per_set', 'cm_per_loaded_exercise', 'reps_done_per_set', 'muscle_group'].filter(function (k) { return m[k]; });
}

function importCsv(text) {
  var lines = text.replace(/^﻿/, '').split(/\r?\n/);
  var header = null, rejected = [], sessions = {}, seen = {}, headerErr = null;
  lines.forEach(function (raw, i) {
    var line = raw.trim();
    if (!line || line[0] === '#') return;
    var cells = splitLine(raw);
    if (!header) {
      header = cells.map(function (c) { return c.toLowerCase(); });
      var absent = REQUIRED.filter(function (c) { return header.indexOf(c) < 0; });
      if (absent.length) headerErr = 'W nagłówku brakuje kolumn: ' + absent.join(', ');
      return;
    }
    if (headerErr) return;
    var rec = { line: i + 1, raw: raw, err: null };
    if (cells.length > header.length) { rejected.push({ line: i + 1, raw: raw, err: 'bad_columns' }); return; }
    var f = {}; COLS.forEach(function (c) { var k = header.indexOf(c); f[c] = k >= 0 && cells[k] ? cells[k] : ''; });
    var r = parseRow(f);
    if (r.err) { rejected.push({ line: i + 1, raw: raw, err: r.err }); return; }
    var key = [r.dt.day, r.place, r.ex.n, r.ex.load, r.ex.setsDone, r.ex.kg.join(','), (r.ex.reps || []).join(','), r.wRaw].join('|');
    if (seen[key]) { rejected.push({ line: i + 1, raw: raw, err: 'duplicate_content' }); return; }
    seen[key] = 1;
    var sk = r.dt.day + '|' + r.place;
    var s = sessions[sk] || (sessions[sk] = { day: r.dt.day, t: r.dt.t, place: r.place, ex: [] });
    r.ex.rotMissing = missing(r.ex); r.ex.wRaw = r.wRaw; r.ex.note = r.note;
    s.ex.push(r.ex);
  });
  if (!header) headerErr = 'Plik nie zawiera nagłówka ani danych.';
  var list = Object.keys(sessions).map(function (k) { return sessions[k]; }).sort(function (a, b) { return a.t - b.t || (a.place < b.place ? -1 : 1); });
  return { sessions: list, rejected: rejected, headerErr: headerErr };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { importCsv: importCsv, parseRow: parseRow, parseDate: parseDate, REASON: REASON, MISS: MISS };
}
