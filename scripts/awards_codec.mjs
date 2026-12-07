// Compact storage for data/awards.json.
//
// The raw seats.aero rows ran to ~200k objects / 36 MB of JSON, which every
// visitor's phone had to download and parse. Two steps shrink it:
//
// 1. prune(): within each (origin, dest, date, cabin) group, drop a row when
//    another row in the same group beats it by 1.5× or more on miles AND would
//    pass every filter the app can apply that the dropped row passes
//    (nonstop, seats for the family, Amex-partners-only). 1.5× is beyond any
//    Amex transfer bonus, so a dropped row can never become the winner.
//    Delta rows are always kept (the app shows a separate Delta option).
//
// 2. encode(): rows become short arrays with lookup tables for repeated
//    strings (routes, programs, airlines) and dates stored as day offsets.
//
// decode() turns the file back into the familiar { origin, dest, date, ... }
// entries for the Node scripts; js/results.js has the same decoder for the
// browser.
import fs from "node:fs";

const CABINS = ["economy", "premium", "business", "first"];

// Read the Amex-partner flags straight from the app's PROGRAM_INFO table so
// pruning always agrees with the app's "Amex programs only" filter. Unknown
// programs count as Amex partners, matching programInfo() in the app.
let amexFlags = null;
function isAmex(program) {
  if (!amexFlags) {
    amexFlags = {};
    try {
      const src = fs.readFileSync(new URL("../js/results.js", import.meta.url), "utf8");
      for (const m of src.matchAll(/^\s*(\w+):\s*\{\s*label:[^}]*?amex:\s*(true|false)/gm)) amexFlags[m[1]] = m[2] === "true";
    } catch { /* fall back to treating everything as Amex */ }
  }
  return amexFlags[program] ?? true;
}

// Would `b` pass every seats filter that `a` passes? The app hides a row
// when 0 < seats < needed (0 = unknown, always shown); max party is 8.
function seatsCover(b, a) {
  if (b.seats === 0 || b.seats >= 9) return true;
  return a.seats > 0 && b.seats >= a.seats;
}

export function prune(entries) {
  const groups = new Map();
  for (const e of entries) {
    if (e.miles < 1500) continue; // bogus-unit rows (see awardLegs in the app)
    const k = e.origin + e.dest + e.date + e.cabin;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const kept = [];
  for (const rows of groups.values()) {
    for (const a of rows) {
      if (a.program === "delta") { kept.push(a); continue; }
      const beaten = rows.some(
        (b) =>
          b !== a &&
          b.miles * 1.5 <= a.miles &&
          (b.direct || !a.direct) &&
          seatsCover(b, a) &&
          (isAmex(b.program) || !isAmex(a.program))
      );
      if (!beaten) kept.push(a);
    }
  }
  return kept;
}

const DAY = 86400000;
const toDay = (iso) => Math.round(Date.parse(iso + "T00:00:00Z") / DAY);
const fromDay = (n) => new Date(n * DAY).toISOString().slice(0, 10);

export function encode(entries, meta) {
  const routes = [], programs = [], airlines = [], currencies = [];
  const idx = (list, map, v) => {
    let i = map.get(v);
    if (i === undefined) { i = list.length; list.push(v); map.set(v, i); }
    return i;
  };
  const rM = new Map(), pM = new Map(), aM = new Map(), cM = new Map();
  const base = entries.reduce((m, e) => Math.min(m, toDay(e.date)), Infinity) || 0;
  const rows = entries.map((e) => [
    idx(routes, rM, e.origin + "-" + e.dest),
    toDay(e.date) - base,
    idx(programs, pM, e.program),
    CABINS.indexOf(e.cabin),
    e.miles,
    e.taxes == null ? -1 : Math.round(e.taxes),
    idx(currencies, cM, e.taxesCurrency || ""),
    (e.direct ? 1 : 0),
    e.seats || 0,
    idx(airlines, aM, e.airlines || ""),
  ]);
  return { v: 2, ...meta, base: fromDay(base), routes, programs, airlines, currencies, rows };
}

export function decode(json) {
  if (!json || json.v !== 2) return json; // old format: already { entries }
  const base = toDay(json.base);
  const entries = json.rows.map((r) => {
    const [origin, dest] = json.routes[r[0]].split("-");
    return {
      origin, dest,
      date: fromDay(base + r[1]),
      program: json.programs[r[2]],
      cabin: CABINS[r[3]],
      miles: r[4],
      taxes: r[5] < 0 ? null : r[5],
      taxesCurrency: json.currencies[r[6]] || null,
      direct: r[7] === 1,
      seats: r[8],
      airlines: json.airlines[r[9]],
    };
  });
  return { generated: json.generated, sample: json.sample, entries };
}

export function readAwards(path = "data/awards.json") {
  try { return decode(JSON.parse(fs.readFileSync(path, "utf8"))); } catch { return null; }
}

export function writeAwards(entries, meta, path = "data/awards.json") {
  const kept = prune(entries);
  fs.writeFileSync(path, JSON.stringify(encode(kept, meta)));
  return kept.length;
}
