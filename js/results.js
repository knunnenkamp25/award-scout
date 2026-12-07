/* Best Options tab: rank destinations by real prices from data/*.json
   (fetched on a schedule by the GitHub Action). */

const PROGRAM_INFO = {
  delta:          { label: "Delta SkyMiles",     amex: true,  url: "https://www.delta.com/flight-search/book-a-flight" },
  flyingblue:     { label: "Flying Blue",        amex: true,  url: "https://wwws.airfrance.us/" },
  virginatlantic: { label: "Virgin Atlantic",    amex: true,  url: "https://www.virginatlantic.com/" },
  aeroplan:       { label: "Aeroplan",           amex: true,  url: "https://www.aircanada.com/aeroplan" },
  british:        { label: "BA Avios",           amex: true,  url: "https://www.britishairways.com/" },
  iberia:         { label: "Iberia Avios",       amex: true,  url: "https://www.iberia.com/" },
  qantas:         { label: "Qantas",             amex: true,  url: "https://www.qantas.com/" },
  etihad:         { label: "Etihad",             amex: true,  url: "https://www.etihadguest.com/" },
  emirates:       { label: "Emirates",           amex: true,  url: "https://www.emirates.com/" },
  singapore:      { label: "KrisFlyer",          amex: true,  url: "https://www.singaporeair.com/" },
  lifemiles:      { label: "LifeMiles",          amex: true,  url: "https://www.lifemiles.com/" },
  qatar:          { label: "Qatar Avios",        amex: true,  url: "https://www.qatarairways.com/" },
  united:         { label: "United MileagePlus", amex: false, url: "https://www.united.com/" },
  american:       { label: "AA AAdvantage",      amex: false, url: "https://www.aa.com/" },
  alaska:         { label: "Alaska Mileage Plan",amex: false, url: "https://www.alaskaair.com/" },
  turkish:        { label: "Turkish Miles&Smiles", amex: false, url: "https://www.turkishairlines.com/" },
  eurobonus:      { label: "SAS EuroBonus",      amex: false, url: "https://www.flysas.com/" },
  lufthansa:      { label: "Lufthansa M&M",      amex: false, url: null },
  ethiopian:      { label: "Ethiopian ShebaMiles", amex: false, url: null },
  velocity:       { label: "Virgin Australia",   amex: false, url: null },
  smiles:         { label: "GOL Smiles",         amex: false, url: null },
  azul:           { label: "Azul TudoAzul",      amex: false, url: null },
  connectmiles:   { label: "Copa ConnectMiles",  amex: false, url: null },
  aeromexico:     { label: "Aeromexico Rewards", amex: false, url: null },
  jetblue:        { label: "JetBlue TrueBlue",   amex: true,  url: "https://www.jetblue.com/" },
};
function programInfo(id) {
  // Unknown source ids default to INCLUDED (amex: true): seats.aero may use
  // ids we didn't predict, and silently hiding a bookable option is worse
  // than showing an extra one — the "Include non-Amex programs" toggle and
  // this map's explicit amex:false list stay the filter.
  return PROGRAM_INFO[id] || { label: id, amex: true, url: null };
}

const DATA = { config: null, cash: null, awards: null };

// Friendly names for the home airports in the origin picker.
const AIRPORT_LABELS = {
  DCA: "DC · Reagan", IAD: "DC · Dulles", BWI: "Baltimore/DC", RIC: "Richmond",
  CHO: "Charlottesville", ORF: "Norfolk", RDU: "Raleigh-Durham", CLT: "Charlotte",
  PHL: "Philadelphia", JFK: "New York JFK", EWR: "Newark", BOS: "Boston", ATL: "Atlanta",
};

// Home airports: the list in config.homes (older configs had one `home`).
function homeAirports() {
  const c = DATA.config;
  return c?.homes || (c?.home ? [c.home] : []);
}
// Gateway hubs: fetched origins that aren't home airports (positioning only).
function gatewayAirports() {
  const homes = homeAirports();
  return (DATA.config?.origins || []).filter((o) => !homes.includes(o));
}
// Origins selected in the view being rendered; read by the positioning line.
let CUR_ORIGINS = [];

/* ---------- origin picker (multi-select dropdown of airports) ---------- */
// Builds a button + checkbox popover inside `root` and gives root
// getValue()/setValue(). Fires "change" on root, like a <select> would.
function originPicker(root, initial) {
  const homes = homeAirports();
  const gateways = gatewayAirports();
  const all = [...homes, ...gateways];
  root.classList.add("picker");
  root.innerHTML = `
    <button type="button" class="picker-btn" aria-haspopup="true" aria-expanded="false"></button>
    <div class="picker-pop" hidden>
      <div class="picker-quick">
        <button type="button" class="chip" data-q="homes">All home airports</button>
        ${gateways.length ? '<button type="button" class="chip" data-q="all">Everything</button>' : ""}
      </div>
      <div class="picker-title">Home airports</div>
      <div class="picker-list">${homes.map(box).join("")}</div>
      ${gateways.length ? `<div class="picker-title">Gateways <span class="hint">(position to these)</span></div>
      <div class="picker-list">${gateways.map(box).join("")}</div>` : ""}
    </div>`;
  function box(code) {
    return `<label class="picker-item"><input type="checkbox" value="${code}"> <strong>${code}</strong> <span>${AIRPORT_LABELS[code] || ""}</span></label>`;
  }
  const btn = root.querySelector(".picker-btn");
  const pop = root.querySelector(".picker-pop");
  const boxes = [...root.querySelectorAll("input[type=checkbox]")];
  const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  const label = () => {
    const v = root.getValue();
    if (same(v, homes)) return `All homes (${homes.length})`;
    if (same(v, all) && gateways.length) return `All (${all.length})`;
    return v.length <= 3 ? v.join(", ") : `${v.length} airports`;
  };
  root.getValue = () => boxes.filter((b) => b.checked).map((b) => b.value);
  root.setValue = (codes) => {
    const want = (codes || []).filter((c) => all.includes(c));
    const use = want.length ? want : homes;
    boxes.forEach((b) => (b.checked = use.includes(b.value)));
    btn.textContent = label() + " ▾";
  };
  const fire = () => {
    btn.textContent = label() + " ▾";
    root.dispatchEvent(new Event("change"));
  };
  boxes.forEach((b) =>
    b.addEventListener("change", (ev) => {
      ev.stopPropagation(); // root fires its own change with the full value
      if (!root.getValue().length) b.checked = true; // never allow an empty pick
      fire();
    })
  );
  root.querySelectorAll("[data-q]").forEach((q) =>
    q.addEventListener("click", () => {
      root.setValue(q.dataset.q === "all" ? all : homes);
      fire();
    })
  );
  btn.addEventListener("click", () => {
    pop.hidden = !pop.hidden;
    btn.setAttribute("aria-expanded", String(!pop.hidden));
  });
  document.addEventListener("click", (ev) => {
    if (!root.contains(ev.target)) { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); }
  });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") pop.hidden = true; });
  root.setValue(initial);
}
// URL-hash form of an origin pick: "homes", "all", or a comma list.
function originsToParam(v) {
  const homes = homeAirports(), all = DATA.config?.origins || [];
  const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  if (same(v, homes)) return "homes";
  if (same(v, all)) return "all";
  return v.join(",");
}
function paramToOrigins(p) {
  if (!p || p === "homes") return homeAirports();
  if (p === "all" || p === "any") return DATA.config?.origins || []; // "any" = old links
  return p.split(",");
}

// data/awards.json is stored compactly (see scripts/awards_codec.mjs):
// rows are arrays with lookup tables for repeated strings and dates as day
// offsets. Expand back to { origin, dest, date, ... } objects here.
const CABIN_CODES = ["economy", "premium", "business", "first"];
function decodeAwards(json) {
  if (!json || json.v !== 2) return json;
  const DAY = 86400000;
  const base = Date.parse(json.base + "T00:00:00Z") / DAY;
  const dayCache = {};
  const dayIso = (n) => dayCache[n] || (dayCache[n] = new Date((base + n) * DAY).toISOString().slice(0, 10));
  const routes = json.routes.map((r) => r.split("-"));
  const entries = json.rows.map((r) => ({
    origin: routes[r[0]][0],
    dest: routes[r[0]][1],
    date: dayIso(r[1]),
    program: json.programs[r[2]],
    cabin: CABIN_CODES[r[3]],
    miles: r[4],
    taxes: r[5] < 0 ? null : r[5],
    taxesCurrency: json.currencies[r[6]] || null,
    direct: r[7] === 1,
    seats: r[8],
    airlines: json.airlines[r[9]],
  }));
  return { generated: json.generated, sample: json.sample, entries };
}

// Award rows indexed by the far-end airport, so per-destination lookups scan
// a few thousand rows instead of the whole file.
const AWARD_INDEX = new Map();
function indexAwards() {
  AWARD_INDEX.clear();
  for (const e of DATA.awards?.entries || []) {
    for (const k of [e.dest, e.origin]) {
      if (!AWARD_INDEX.has(k)) AWARD_INDEX.set(k, []);
      AWARD_INDEX.get(k).push(e);
    }
  }
}

async function loadJson(path) {
  try {
    const res = await fetch(path + "?t=" + Date.now());
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function nightsBetween(a, b) {
  return Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
}
function shortDate(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}/${d}`;
}
function fmtMiles(n) {
  return n >= 1000 ? Math.round(n / 1000) + "k" : String(n);
}

/* ---------- per-destination computation ---------- */
// WIN is the currently selected travel window; set by renderBest.
let WIN = null;

// Transfer bonus: {program, pct} or null. Effective miles = miles / (1+pct).
let BONUS = JSON.parse(localStorage.getItem("awardscout.bonus") || "null");
function effLegMiles(e) {
  return BONUS && e.program === BONUS.program ? e.miles / (1 + BONUS.pct / 100) : e.miles;
}

// `origins` is a list of the selected airports. Cash is only fetched from a
// few origins (SerpAPI budget), so when none of the selected airports has a
// benchmark, fall back to whichever origin does — it's a yardstick for the
// cents-per-mile math, and the card says which airport it's from.
// A cash origin can be a group priced as one search ("DCA,IAD,BWI").
const CASH_GROUP_NAMES = { "DCA,IAD,BWI": "DC area" };
const cashFrom = (o) => CASH_GROUP_NAMES[o] || o.replaceAll(",", "/");
function bestCash(origins, dest) {
  return bestCashFrom(origins, dest) || bestCashFrom(null, dest);
}
function bestCashFrom(origins, dest) {
  if (!DATA.cash || !WIN) return null;
  const { min, max } = WIN.nights;
  let best = null;
  for (const e of DATA.cash.entries) {
    if ((origins && !e.origin.split(",").some((o) => origins.includes(o))) || e.dest !== dest || !e.price) continue;
    if (e.dep < WIN.start || e.dep > (WIN.depEnd || WIN.end)) continue;
    const n = nightsBetween(e.dep, e.ret);
    if (n < min || n > max) continue;
    if (!best || e.price < best.price) best = e;
  }
  return best;
}

// Rough FX so non-USD taxes (Aeroplan CAD, Avios GBP…) display sanely.
// Approximate is fine — taxes are a secondary figure and always shown with ~.
const FX_TO_USD = { USD: 1, CAD: 0.72, EUR: 1.09, GBP: 1.28, AUD: 0.65, BRL: 0.18, MXN: 0.055, JPY: 0.0066, SEK: 0.095, DKK: 0.146, CHF: 1.12, ISK: 0.0072, CZK: 0.043, JMD: 0.0064 };
function taxesUsd(e) {
  if (e.taxes == null) return 0;
  return e.taxes * (FX_TO_USD[e.taxesCurrency] ?? 1);
}

function awardLegs(origins, dest, direction, cabin, opts) {
  return (AWARD_INDEX.get(dest) || []).filter((e) => {
    // Data-quality floor: a real transatlantic (or any) award is never
    // double-digit miles; Lufthansa rows come through in bogus units.
    if (e.miles < 1500) return false;
    if (e.date < WIN.start || e.date > WIN.end) return false;
    // Outbound departures stay inside the anchor±flex band; returns may run
    // up to max-nights past it.
    if (direction === "out" && WIN.depEnd && e.date > WIN.depEnd) return false;
    const home = direction === "out" ? e.origin : e.dest;
    const away = direction === "out" ? e.dest : e.origin;
    if (!origins.includes(home) || away !== dest || e.cabin !== cabin) return false;
    if (opts.nonstop && !e.direct) return false;
    if (opts.seatsNeeded && e.seats > 0 && e.seats < opts.seatsNeeded) return false;
    if (!opts.allPrograms && !programInfo(e.program).amex) return false;
    if (opts.program && e.program !== opts.program) return false;
    return true;
  });
}

// Best round trip = cheapest outbound + cheapest return that fit the
// nights range, judged on EFFECTIVE miles (transfer bonus applied).
// One-way awards book independently, so programs may differ — and in
// "Any airport" mode the return may land at a different home airport.
// Reduce a leg list to the cheapest per date first — pairing only constrains
// dates, so this keeps the double loop tiny even with real-sized data
// (thousands of legs → at most one per calendar day).
function cheapestPerDate(legs) {
  const map = {};
  for (const e of legs) if (!map[e.date] || effLegMiles(e) < effLegMiles(map[e.date])) map[e.date] = e;
  return Object.values(map);
}

function bestAward(origins, dest, cabin, opts) {
  if (!DATA.awards || !WIN) return null;
  const { min, max } = WIN.nights;
  const outs = cheapestPerDate(awardLegs(origins, dest, "out", cabin, opts));
  const rets = cheapestPerDate(awardLegs(origins, dest, "ret", cabin, opts));
  let best = null;
  for (const o of outs) {
    for (const r of rets) {
      const n = nightsBetween(o.date, r.date);
      if (n < min || n > max) continue;
      const eff = effLegMiles(o) + effLegMiles(r);
      if (!best || eff < best.eff) {
        best = { miles: o.miles + r.miles, eff, taxes: taxesUsd(o) + taxesUsd(r), out: o, ret: r };
      }
    }
  }
  return best;
}

// Cheapest economy award hop between any of `homes` and a hub, on the leg
// date or with a one-day overnight buffer on the correct side.
function positioningHop(hub, legDate, dir, homes) {
  if (!DATA.awards || !homes.length || homes.includes(hub)) return null;
  let best = null;
  for (const e of AWARD_INDEX.get(hub) || []) {
    if (e.cabin !== "economy") continue;
    if (dir === "out" ? !homes.includes(e.origin) || e.dest !== hub : e.origin !== hub || !homes.includes(e.dest)) continue;
    const offset = nightsBetween(legDate, e.date); // e.date - legDate in days
    if (dir === "out" ? offset < -1 || offset > 0 : offset < 0 || offset > 1) continue;
    if (!best || e.miles < best.miles) best = e;
  }
  return best;
}

function positioningLine(a) {
  // Position from the home airports in the current pick (or all of them
  // when the pick is gateways only).
  const allHomes = homeAirports();
  const picked = CUR_ORIGINS.filter((o) => allHomes.includes(o));
  const homes = picked.length ? picked : allHomes;
  if (!homes.length) return "";
  const parts = [];
  let extraMiles = 0;
  let allAward = true;
  for (const [leg, hub, date, dir] of [
    ["out", a.out.origin, a.out.date, "out"],
    ["back", a.ret.dest, a.ret.date, "ret"],
  ]) {
    if (homes.includes(hub)) continue;
    const hop = positioningHop(hub, date, dir, homes);
    if (hop) {
      extraMiles += hop.miles;
      parts.push(`${leg}: +${fmtMiles(hop.miles)} ${hop.origin}→${hop.dest} ${shortDate(hop.date)}`);
    } else {
      allAward = false;
      parts.push(`${leg}: cash flight or train ${dir === "out" ? "to " + hub : "home from " + hub}`);
    }
  }
  if (!parts.length) return ""; // already starts and ends at a home airport
  const total = allAward && extraMiles ? ` · ≈ ${fmtMiles(a.miles + extraMiles)} total from home` : "";
  return `<div class="price-sub pos-line">🏠 ${parts.join(" · ")}${total}</div>`;
}

/* ---------- date grid (calendar heatmap of award prices) ---------- */
// Sequential ramp bins q0 (cheapest) → q4 (priciest); colors live in CSS so
// dark mode can re-map the ramp against its own surface.
function dateGridHtml(dest, opts, origins) {
  const dirs = [["Outbound", "out"], ["Return", "ret"]];
  const byDir = {};
  const allVals = [];
  for (const [, dir] of dirs) {
    const map = {};
    for (const e of awardLegs(origins, dest, dir, opts.cabin, opts)) {
      if (!map[e.date] || effLegMiles(e) < effLegMiles(map[e.date])) map[e.date] = e;
    }
    byDir[dir] = map;
    for (const e of Object.values(map)) allVals.push(effLegMiles(e));
  }
  if (!allVals.length) return '<p class="hint">No award space matches the current filters in this window.</p>';
  const sorted = [...allVals].sort((x, y) => x - y);
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const cuts = [q(0.2), q(0.4), q(0.6), q(0.8)];
  const binOf = (v) => (v <= cuts[0] ? 0 : v <= cuts[1] ? 1 : v <= cuts[2] ? 2 : v <= cuts[3] ? 3 : 4);

  const daysFor = (dir) => {
    const last = dir === "out" ? WIN.depEnd || WIN.end : WIN.end;
    const out = [];
    for (let d = new Date(WIN.start + "T00:00:00Z"); fmt(d) <= last; d = addDays(d, 1)) out.push(fmt(d));
    return out;
  };

  let html =
    '<div class="grid-legend">cheapest <span class="gl q0"></span><span class="gl q1"></span><span class="gl q2"></span><span class="gl q3"></span><span class="gl q4"></span> priciest · ○ nonstop · ◎ best day</div>';
  for (const [label, dir] of dirs) {
    const days = daysFor(dir);
    const vals = Object.values(byDir[dir]).map(effLegMiles);
    const dirMin = vals.length ? Math.min(...vals) : null;
    html += `<div class="cal-title">${label}</div><div class="cal">`;
    html += ["S", "M", "T", "W", "T", "F", "S"].map((w) => `<div class="cal-h">${w}</div>`).join("");
    html += '<div class="cal-pad"></div>'.repeat(new Date(days[0] + "T00:00:00Z").getUTCDay());
    for (const date of days) {
      const [, m, dnum] = date.split("-");
      const dayLabel = dnum === "01" || date === days[0] ? `${Number(m)}/${Number(dnum)}` : Number(dnum);
      const e = byDir[dir][date];
      if (!e) {
        html += `<div class="cal-c empty" title="${date}: no award space">${dayLabel}</div>`;
        continue;
      }
      const eff = effLegMiles(e);
      const info = programInfo(e.program);
      const title = `${date}: ${fmtMiles(Math.round(eff))} miles ${info.label}${dir === "out" ? " from " + e.origin : " into " + e.dest}${e.direct ? " · nonstop" : ""}${e.seats ? ` · ${e.seats}+ seats` : ""}`;
      html += `<div class="cal-c q${binOf(eff)}${eff === dirMin ? " best" : ""}" title="${title}"><span class="cal-d">${dayLabel}</span><span class="cal-m">${fmtMiles(Math.round(eff))}</span>${e.direct ? '<span class="cal-ns">○</span>' : ""}</div>`;
    }
    html += "</div>";
  }
  return html;
}

/* ---------- flight builder (hand-pick one leg each way) ---------- */
const CAB_SHORT = { economy: "Econ", premium: "Prem Select", business: "Biz", first: "First" };

function builderLegs(dest, dir, opts, origins) {
  const legs = [];
  for (const cabin of ["economy", "premium", "business"]) {
    legs.push(...awardLegs(origins, dest, dir, cabin, opts));
  }
  legs.sort((a, b) => effLegMiles(a) - effLegMiles(b));
  return legs.slice(0, 40);
}

function legRowHtml(leg, dir, dest, idx) {
  const info = programInfo(leg.program);
  const eff = Math.round(effLegMiles(leg));
  const bonused = eff < leg.miles;
  return `<label class="leg-row">
    <input type="radio" name="b${dir}-${dest}" value="${idx}">
    <span class="leg-main"><strong>${fmtMiles(eff)}</strong>${bonused ? `<s class="leg-raw">${fmtMiles(leg.miles)}</s>` : ""} · ${shortDate(leg.date)} ${leg.origin}→${leg.dest}</span>
    <span class="leg-meta">${CAB_SHORT[leg.cabin]} · ${info.label}${leg.direct ? " · nonstop" : ""}${leg.seats ? ` · ${leg.seats}+ seats` : ""}${leg.taxes ? ` · ~$${Math.round(taxesUsd(leg))}` : ""}</span>
  </label>`;
}

function builderHtml(dest, opts, origins) {
  const outs = builderLegs(dest, "out", opts, origins);
  const rets = builderLegs(dest, "ret", opts, origins);
  if (!outs.length && !rets.length) return { html: '<p class="hint">No award legs match the current filters.</p>', outs, rets };
  const col = (title, legs, dir) =>
    `<div class="builder-col"><div class="cal-title">${title}</div><div class="leg-list">${
      legs.length ? legs.map((l, i) => legRowHtml(l, dir, dest, i)).join("") : '<p class="hint">no legs</p>'
    }</div></div>`;
  const html =
    `<p class="hint">Mix cabins and programs freely — one-way awards book separately. Delta One out + Premium Select back is the classic play.</p>` +
    `<div class="builder-cols">${col("Outbound", outs, "out")}${col("Return", rets, "ret")}</div>` +
    `<div class="builder-summary" data-dest="${dest}">Pick one leg in each column.</div>`;
  return { html, outs, rets };
}

function updateBuilderSummary(det, dest) {
  const sum = det.querySelector(".builder-summary");
  const oIdx = det.querySelector(`input[name="bout-${dest}"]:checked`)?.value;
  const rIdx = det.querySelector(`input[name="bret-${dest}"]:checked`)?.value;
  const o = oIdx != null ? det._legs.outs[oIdx] : null;
  const r = rIdx != null ? det._legs.rets[rIdx] : null;
  if (!o || !r) {
    sum.innerHTML = o
      ? `Outbound picked (${fmtMiles(Math.round(effLegMiles(o)))} ${CAB_SHORT[o.cabin]}) — now pick a return.`
      : r
      ? `Return picked (${fmtMiles(Math.round(effLegMiles(r)))} ${CAB_SHORT[r.cabin]}) — now pick an outbound.`
      : "Pick one leg in each column.";
    return;
  }
  const nights = nightsBetween(o.date, r.date);
  const eff = Math.round(effLegMiles(o) + effLegMiles(r));
  const taxes = Math.round(taxesUsd(o) + taxesUsd(r));
  const cfg = DATA.config;
  const adults = cfg.adults ?? 2;
  const famMiles = eff * adults;
  const famTaxes = taxes * adults;
  const warn = nights < 0 ? ' <strong style="color:var(--danger)">⚠️ return is before the outbound!</strong>' : "";
  const links = [
    ...[...new Set([o.program, r.program])].map((p) => {
      const info = programInfo(p);
      return info.url ? `<a class="link-btn" target="_blank" rel="noopener" href="${info.url}">Book ${info.label}</a>` : "";
    }),
    `<a class="link-btn" target="_blank" rel="noopener" href="https://seats.aero/search?origin=${o.origin}&destination=${o.dest}&date=${o.date}">⚡ Check out-leg</a>`,
    `<a class="link-btn" target="_blank" rel="noopener" href="https://seats.aero/search?origin=${r.origin}&destination=${r.dest}&date=${r.date}">⚡ Check back-leg</a>`,
    `<button class="btn btn-ghost" data-buildlog="1">＋ Trip Log</button>`,
  ].join(" ");
  sum.innerHTML = `<div class="price-big">${fmtMiles(eff)} <span class="price-unit">+ ~$${taxes} per person</span></div>
    <div class="price-sub">${shortDate(o.date)} ${CAB_SHORT[o.cabin]} (${programInfo(o.program).label}) → ${shortDate(r.date)} ${CAB_SHORT[r.cabin]} (${programInfo(r.program).label}) · ${nights} nights${warn}</div>
    <div class="price-sub fam-line">👨‍👩‍👧 ≈ ${fmtMiles(famMiles)} + $${famTaxes}${cfg.lapInfant ? " + infant fare" : ""} for ${familyLabel()}</div>
    <div class="link-row">${links}</div>`;
  sum.querySelector("[data-buildlog]").addEventListener("click", () => {
    $("#log-route").value = `${o.origin}→${dest}→${r.dest}`;
    $("#log-dates").value = `${shortDate(o.date)}–${shortDate(r.date)}`;
    $("#log-miles").value = eff;
    $("#log-taxes").value = taxes;
    $("#log-notes").value = `${CAB_SHORT[o.cabin]} out (${programInfo(o.program).label}) / ${CAB_SHORT[r.cabin]} back (${programInfo(r.program).label})`;
    $$(".tab").find((t) => t.dataset.tab === "log").click();
    $("#log-cash").focus();
  });
}

/* ---------- book-now-vs-wait (history percentile) ---------- */
function trendBadge(code, cabin, currentMiles) {
  if (!DATA.history || !WIN || currentMiles == null) return "";
  if (cabin !== "economy" && cabin !== "business") return ""; // history tracks e/b only
  // History is recorded per fetch window — use the one overlapping the view.
  const histWin = (DATA.config?.windows || []).find((w) => !(WIN.end < w.start || WIN.start > w.end));
  if (!histWin) return "";
  const key = cabin === "business" ? "b" : "e";
  const series = DATA.history.map((l) => l.windows?.[histWin.id]?.[code]?.[key]?.m).filter(Boolean);
  if (series.length < 14) return "";
  const pct = series.filter((v) => v <= currentMiles).length / series.length;
  if (pct <= 0.2)
    return `<span class="trend-badge good" title="Current best is cheaper than ${Math.round((1 - pct) * 100)}% of ${series.length} tracked snapshots">📊 cheapest ${Math.max(1, Math.round(pct * 100))}% ever tracked — book</span>`;
  if (pct >= 0.8)
    return `<span class="trend-badge" title="Cheaper prices appeared in ${Math.round((1 - pct) * 100)}% of ${series.length} snapshots">📊 pricier than usual — can wait</span>`;
  return "";
}

/* ---------- shareable view (URL hash ↔ controls) ---------- */
function syncHash() {
  const p = new URLSearchParams({
    a: $("#best-anchor").value,
    f: $("#best-flex").value,
    n1: $("#best-min-n").value,
    n2: $("#best-max-n").value,
    o: originsToParam($("#best-origin").getValue?.() || []),
    r: $("#best-region").value,
    c: $("#best-cabin").value,
    s: $("#best-sort").value,
  });
  if ($("#best-nonstop").checked) p.set("ns", "1");
  if (!$("#best-seats").checked) p.set("st", "0");
  if ($("#best-allprograms").checked) p.set("ap", "1");
  if (BONUS) { p.set("bp", BONUS.program); p.set("bx", String(BONUS.pct)); }
  history.replaceState(null, "", "#" + p.toString());
}
function applyHash() {
  if (location.hash.length < 2) return;
  const p = new URLSearchParams(location.hash.slice(1));
  const set = (sel, v) => { if (v != null) $(sel).value = v; };
  set("#best-anchor", p.get("a"));
  set("#best-flex", p.get("f"));
  set("#best-min-n", p.get("n1"));
  set("#best-max-n", p.get("n2"));
  if (p.get("o")) $("#best-origin").setValue(paramToOrigins(p.get("o")));
  set("#best-region", p.get("r"));
  set("#best-cabin", p.get("c"));
  set("#best-sort", p.get("s"));
  $("#best-nonstop").checked = p.get("ns") === "1";
  if (p.has("st")) $("#best-seats").checked = p.get("st") !== "0";
  $("#best-allprograms").checked = p.get("ap") === "1";
  if (p.get("bp")) { $("#bonus-program").value = p.get("bp"); $("#bonus-pct").value = p.get("bx") || "30"; }
}

/* ---------- fetch-on-demand (commit a custom window via GitHub API) ---------- */
const LS_GH = "awardscout.ghtoken";

function repoInfo() {
  const onPages = location.hostname.endsWith("github.io");
  return {
    owner: onPages ? location.hostname.split(".")[0] : "knunnenkamp25",
    repo: onPages ? location.pathname.split("/")[1] || "award-scout" : "award-scout",
  };
}

let pendingGhAction = null;
function needToken(action) {
  pendingGhAction = action;
  const panel = $("#gh-connect");
  panel.classList.add("show");
  panel.scrollIntoView({ behavior: "smooth", block: "center" });
}

// Kick the refresh workflow directly (workflow_dispatch) — refetches all
// configured windows on demand instead of waiting for the schedule.
async function refreshNow(btn) {
  const token = localStorage.getItem(LS_GH);
  if (!token) return needToken(() => refreshNow(btn));
  const { owner, repo } = repoInfo();
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = "Starting…";
  const startTag = await dataVersion();
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/workflows/refresh-data.yml/dispatches`, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" },
      body: JSON.stringify({ ref: "main" }),
    });
    if (res.status !== 204) throw new Error("HTTP " + res.status + (res.status === 403 ? " — token needs Actions read/write" : ""));
    toast("Refresh started — fresh prices in ~5–6 minutes.");
    btn.textContent = "Refreshing… (~5–6 min)";
    pollForFreshData(btn, Date.now(), "workflow_dispatch", label, startTag);
  } catch (err) {
    toast("Couldn't start the refresh: " + err.message);
    btn.disabled = false;
    btn.textContent = label;
  }
}

async function fetchDatesNow(btn) {
  const token = localStorage.getItem(LS_GH);
  if (!token) return needToken(() => fetchDatesNow(btn));
  const { owner, repo } = repoInfo();
  btn.disabled = true;
  btn.textContent = "Requesting…";
  const startTag = await dataVersion();
  try {
    const api = `https://api.github.com/repos/${owner}/${repo}/contents/data/config.json`;
    const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" };
    const cur = await (await fetch(api, { headers })).json();
    if (!cur.content) throw new Error(cur.message || "could not read config (token permissions?)");
    const cfg = JSON.parse(atob(cur.content.replace(/\n/g, "")));
    // One rotating "custom" slot so ad-hoc fetches never pile up windows
    // (each window costs seats.aero API budget on every refresh).
    const custom = {
      id: "custom",
      label: `Custom (${WIN.start} to ${WIN.depEnd})`,
      start: WIN.start,
      end: WIN.end,
      nights: { min: WIN.nights.min, max: WIN.nights.max },
    };
    cfg.windows = cfg.windows.filter((w) => w.id !== "custom").concat([custom]);
    const put = await fetch(api, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: `App: fetch custom window ${WIN.start} to ${WIN.depEnd}`,
        content: btoa(JSON.stringify(cfg, null, 2) + "\n"),
        sha: cur.sha,
      }),
    });
    if (!put.ok) throw new Error("commit failed (HTTP " + put.status + ")");
    toast("Window added — the fetch workflow is starting. ~5–6 minutes.");
    btn.textContent = "Fetching… (~5–6 min)";
    pollForFreshData(btn, Date.now(), "push", "📡 Fetch these dates now", startTag);
  } catch (err) {
    toast("Couldn't start the fetch: " + err.message);
    btn.disabled = false;
    btn.textContent = "📡 Fetch these dates now";
  }
}

// Identity of the published awards file (ETag, else Last-Modified), read
// with a HEAD request so it costs nothing. Changes once Pages has deployed
// a new data commit.
async function dataVersion() {
  try {
    const res = await fetch("data/awards.json?v=" + Date.now(), { method: "HEAD", cache: "no-store" });
    return res.headers.get("etag") || res.headers.get("last-modified") || null;
  } catch {
    return null;
  }
}

// Two stages: wait for the workflow run to finish, then wait for GitHub
// Pages to publish its data commit (~40s later) before reloading — reloading
// as soon as the run finished showed the old prices.
function pollForFreshData(btn, startedAt, event, restoreLabel, startTag) {
  const { owner, repo } = repoInfo();
  const restore = () => { btn.disabled = false; btn.textContent = restoreLabel; };
  const timer = setInterval(async () => {
    if (Date.now() - startedAt > 15 * 60000) {
      clearInterval(timer);
      toast("Taking longer than expected — check the repo's Actions tab.");
      restore();
      return;
    }
    try {
      const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/runs?event=${event}&per_page=1`);
      const r = (await res.json()).workflow_runs?.[0];
      if (r && new Date(r.created_at).getTime() > startedAt - 120000 && r.status === "completed") {
        clearInterval(timer);
        if (r.conclusion === "success") {
          btn.textContent = "Publishing…";
          waitForPublish(startTag);
        } else {
          toast("The run failed — see the Actions tab for the log.");
          restore();
        }
      }
    } catch { /* transient network error — keep polling */ }
  }, 20000);
}

function waitForPublish(startTag) {
  const deadline = Date.now() + 4 * 60000;
  const timer = setInterval(async () => {
    const tag = await dataVersion();
    const changed = tag && startTag && tag !== startTag;
    // No version header to compare, or the run found nothing new: give
    // Pages its usual deploy time, then reload anyway.
    const fallback = (!tag || !startTag) && Date.now() > deadline - 2 * 60000;
    if (changed || fallback || Date.now() > deadline) {
      clearInterval(timer);
      toast(changed ? "Fresh prices are in — reloading." : "Run finished — reloading.");
      setTimeout(() => location.reload(), 1200);
    }
  }, 10000);
}

/* ---------- rendering ---------- */
function bestControls() {
  return {
    origins: $("#best-origin").getValue?.() || [],
    region: $("#best-region").value,
    cabin: $("#best-cabin").value,
    sort: $("#best-sort").value,
    nonstop: $("#best-nonstop").checked,
    seatsNeeded: $("#best-seats").checked ? (DATA.config?.adults ?? 2) : 0,
    allPrograms: $("#best-allprograms").checked,
  };
}

function renderBanner() {
  const el = $("#data-banner");
  const isSample = DATA.cash?.sample || DATA.awards?.sample;
  if (!DATA.cash && !DATA.awards) {
    el.innerHTML =
      '<div class="banner warn"><strong>No price data yet.</strong> The GitHub Action needs API keys — see the README\'s setup section. Until then, use the Manual Search tab.</div>';
    return;
  }
  if (isSample) {
    el.innerHTML =
      `<div class="banner warn"><strong>⚠️ ${DATA.awards?.sample ? "Award prices are sample data" : "Some prices are sample data"}</strong> — the next successful "Refresh price data" run replaces them with real seats.aero availability.</div>`;
  } else {
    const when = new Date(DATA.awards?.generated || DATA.cash?.generated);
    const hrs = Math.round((Date.now() - when) / 3600000);
    el.innerHTML = `<div class="banner ok">Prices refreshed ${hrs <= 1 ? "within the last hour" : hrs + " hours ago"}</div>`;
  }
  if (homeAirports().length) {
    el.innerHTML += `<div class="banner tip">🏠 When the best award leaves from a gateway hub, search the winning program <em>from your own airport</em> first — award tickets usually include the domestic connector on one protected ticket for little or no extra miles. The "🏠" line on each card is the fallback plan.</div>`;
  }
}

/* ---------- watchlist ---------- */
const LS_WATCH = "awardscout.watch";
let watchlist = JSON.parse(localStorage.getItem(LS_WATCH) || "[]");

// Watch keys are scoped to the date range in view — a Christmas price should
// never be compared against a fall price for the same city.
function watchKey(dest, cabin) {
  return dest + "|" + cabin + "|" + (WIN ? WIN.start + "~" + (WIN.depEnd || WIN.end) : "");
}
function toggleWatch(dest, cabin, current) {
  const key = watchKey(dest, cabin);
  const i = watchlist.findIndex((w) => w.key === key);
  if (i >= 0) watchlist.splice(i, 1);
  else
    watchlist.push({
      key, dest, cabin,
      win: WIN ? { ...WIN, nights: { ...WIN.nights } } : null,
      windowLabel: WIN?.label ?? "",
      miles: current.award?.miles ?? null,
      taxes: current.award ? Math.round(current.award.taxes) : null,
      cash: current.cash ? Math.round(current.cash.price) : null,
      program: current.award?.out.program ?? null,
      when: new Date().toISOString(),
    });
  localStorage.setItem(LS_WATCH, JSON.stringify(watchlist));
  renderBest();
}

function watchSection(opts, origins) {
  if (!watchlist.length) return null;
  const wrap = document.createElement("div");
  wrap.className = "card watch-card";
  let html = '<div class="price-label">⭐ Watching</div>';
  const viewWin = WIN;
  for (const w of watchlist) {
    // Compute the current price inside the item's own saved range (legacy
    // items may reference a config window id; else fall back to the view).
    WIN = w.win || DATA.config.windows.find((x) => x.id === w.windowId) || viewWin;
    const award = bestAward(origins, w.dest, w.cabin, { ...opts, nonstop: false });
    const cash = bestCash(origins, w.dest);
    const meta = destByCode(w.dest);
    const milesNow = award?.miles ?? null;
    const cashNow = cash ? Math.round(cash.price) : null;
    const diff = (now, then, unit) => {
      if (now == null || then == null) return "";
      const d = now - then;
      if (!d) return ' <span class="delta-flat">unchanged</span>';
      const cls = d < 0 ? "delta-down" : "delta-up";
      const val = unit === "mi" ? fmtMiles(Math.abs(d)) : "$" + Math.abs(d);
      return ` <span class="${cls}">${d < 0 ? "▼" : "▲"}${val}</span>`;
    };
    html += `<div class="watch-row">
      <strong>${meta?.city || w.dest}</strong> <span class="dest-code">${w.cabin}${w.windowLabel ? " · " + w.windowLabel : ""}</span> ·
      saved ${w.miles ? fmtMiles(w.miles) + " mi" : ""}${w.cash ? " / $" + w.cash : ""} (${new Date(w.when).toLocaleDateString()}) →
      now ${milesNow ? fmtMiles(milesNow) + " mi" : "no award space"}${diff(milesNow, w.miles, "mi")}${cashNow ? " / $" + cashNow : ""}${diff(cashNow, w.cash, "$")}
      <button class="del-btn" title="Stop watching" data-unwatch="${w.key}">✕</button>
    </div>`;
  }
  WIN = viewWin; // restore the window the rest of the render uses
  wrap.innerHTML = html;
  wrap.querySelectorAll("[data-unwatch]").forEach((btn) =>
    btn.addEventListener("click", () => {
      watchlist = watchlist.filter((w) => w.key !== btn.dataset.unwatch);
      localStorage.setItem(LS_WATCH, JSON.stringify(watchlist));
      renderBest();
    })
  );
  return wrap;
}

// "Best by home airport" strip: cheapest round trip starting and ending at
// each picked home airport. Home airports with no cached award are listed
// once at the end — seats.aero caches gateways far better than small
// airports, so "none cached" usually means "search it live", not "no seats".
function homeCompareHtml(byHome, opts) {
  if (!byHome || !byHome.length) return "";
  const sorted = [...byHome].sort((x, y) => x.a.eff - y.a.eff);
  const best = sorted[0].a.eff;
  const chips = sorted
    .map(({ h, a }) =>
      `<span class="home-chip${a.eff === best ? " best" : ""}" title="${h}: out ${shortDate(a.out.date)} ${programInfo(a.out.program).label}, back ${shortDate(a.ret.date)} ${programInfo(a.ret.program).label}">${h} <strong>${fmtMiles(Math.round(a.eff))}</strong></span>`)
    .join("");
  const have = new Set(byHome.map((x) => x.h));
  const missing = CUR_ORIGINS.filter((o) => homeAirports().includes(o) && !have.has(o));
  return `<div class="home-compare"><span class="price-label">Best by home airport</span>${chips}${missing.length ? `<span class="hint">none cached: ${missing.join(", ")}</span>` : ""}</div>`;
}

function renderBest() {
  const opts = bestControls();
  const container = $("#best-results");
  container.innerHTML = "";
  if (!DATA.config || (!DATA.cash && !DATA.awards)) return;

  const anchorIso = $("#best-anchor").value;
  if (!anchorIso) return;
  const flex = Number($("#best-flex").value);
  const minN = Math.max(1, Number($("#best-min-n").value) || 6);
  const maxN = Math.max(minN, Number($("#best-max-n").value) || 9);
  const A = new Date(anchorIso + "T00:00:00Z");
  WIN = {
    id: null,
    label: `around ${prettyDate(anchorIso)} ± ${flex}d`,
    start: fmt(addDays(A, -flex)),
    depEnd: fmt(addDays(A, flex)),
    end: fmt(addDays(A, flex + maxN)),
    nights: { min: minN, max: maxN },
  };
  BONUS = $("#bonus-program").value
    ? { program: $("#bonus-program").value, pct: Number($("#bonus-pct").value) || 0 }
    : null;
  localStorage.setItem("awardscout.bonus", JSON.stringify(BONUS));

  const currency = DATA.cash?.currency === "EUR" ? "€" : "$";
  const origins = opts.origins;
  CUR_ORIGINS = origins;
  const homes = homeAirports();
  const onlyHomes = origins.every((o) => homes.includes(o));
  const pickedHomes = origins.filter((o) => homes.includes(o));
  const rows = DATA.config.destinations
    .map((code) => {
      const meta = destByCode(code) || { code, city: code, country: "", region: "Custom", note: "" };
      if (opts.region !== "all" && meta.region !== opts.region) return null;
      const cash = bestCash(origins, code);
      let award = bestAward(origins, code, opts.cabin, opts);
      let delta = bestAward(origins, code, opts.cabin, { ...opts, program: "delta", allPrograms: true });
      // seats.aero's cache is gateway-centric: home-airport itineraries are
      // sparse. When only home airports are picked and none has an award,
      // fall back to the full network — the 🏠 line supplies the from-home math.
      let viaHub = false;
      if (!award && onlyHomes && gatewayAirports().length) {
        award = bestAward(DATA.config.origins, code, opts.cabin, opts);
        delta = delta || bestAward(DATA.config.origins, code, opts.cabin, { ...opts, program: "delta", allPrograms: true });
        viaHub = !!award;
      }
      // No Delta round trip? Surface the cheapest bookable one-way leg.
      let deltaOneWay = null;
      if (!delta) {
        const dOpts = { ...opts, program: "delta", allPrograms: true };
        for (const dir of ["out", "ret"]) {
          for (const leg of awardLegs(origins, code, dir, opts.cabin, dOpts)) {
            if (!deltaOneWay || effLegMiles(leg) < effLegMiles(deltaOneWay)) deltaOneWay = { ...leg, legDir: dir };
          }
        }
      }
      const value = cash && award ? ((cash.price - award.taxes) / award.eff) * 100 : null;
      if (!cash && !award) return null;
      // With several home airports picked, compare them head to head.
      const byHome = pickedHomes.length > 1
        ? pickedHomes.map((h) => ({ h, a: bestAward([h], code, opts.cabin, opts) })).filter((x) => x.a)
        : [];
      return { meta, cash, award, delta, deltaOneWay, value, viaHub, byHome };
    })
    .filter(Boolean);

  const key = {
    miles: (r) => r.award?.eff ?? Infinity,
    cash: (r) => r.cash?.price ?? Infinity,
    value: (r) => -(r.value ?? -Infinity),
  }[opts.sort];
  rows.sort((a, b) => key(a) - key(b));

  const winLine = document.createElement("p");
  winLine.className = "results-summary";
  winLine.textContent = `Departures ${WIN.start} → ${WIN.depEnd}, ${WIN.nights.min}–${WIN.nights.max} nights (returns through ${WIN.end})`;
  container.appendChild(winLine);

  // Honest empty state: distinguish "nothing fetched for these dates" from
  // "filters too strict".
  // Coverage is judged on the DEPARTURE band — a range whose tail merely
  // grazes a fetched window would otherwise claim coverage while every
  // outbound date is actually unfetched.
  const covered =
    (DATA.awards?.entries || []).some((e) => e.date >= WIN.start && e.date <= WIN.depEnd) ||
    (DATA.cash?.entries || []).some((e) => e.dep >= WIN.start && e.dep <= WIN.depEnd);
  if (!covered) {
    const fetched = (DATA.config.windows || [])
      .map((w) => `${w.label} (${w.start} → ${w.end})`)
      .join(" · ");
    container.innerHTML += `<div class="card">
      <p class="hint">📭 No price data has been fetched for these dates yet. The refresh currently covers: <strong>${fetched}</strong>.</p>
      <button class="btn btn-primary" id="fetch-now">📡 Fetch these dates now</button>
    </div>`;
    $("#fetch-now").addEventListener("click", () => fetchDatesNow($("#fetch-now")));
    syncHash();
    return;
  }

  const watching = watchSection(opts, origins);
  if (watching) container.appendChild(watching);

  if (!rows.length) {
    // Distinguish "this region's cities aren't fetched yet" from "filters
    // too strict" — newly added regions have no data until the next refresh.
    const regionDests = DATA.config.destinations.filter((c) => {
      const m = destByCode(c);
      return m && (opts.region === "all" || m.region === opts.region);
    });
    const regionHasData = regionDests.some((c) =>
      (AWARD_INDEX.get(c) || []).some((e) => e.date >= WIN.start && e.date <= WIN.end)
    );
    container.innerHTML += regionHasData
      ? '<p class="results-summary">Nothing matches these filters — try relaxing nonstop/seats, or another region.</p>'
      : '<div class="card"><p class="hint">📭 This region\'s cities haven\'t been fetched yet — hit <strong>📡 Refresh data</strong> above (the config includes them now), then check back in ~5 minutes.</p></div>';
    return;
  }

  rows.forEach((r, i) => {
    const card = document.createElement("div");
    card.className = "card best-card";
    const rank = `<span class="rank">#${i + 1}</span>`;
    const watched = watchlist.some((w) => w.key === watchKey(r.meta.code, opts.cabin));
    const head = `<div class="dest-head">${rank}<h3>${r.meta.city}</h3><span class="dest-code">${r.meta.code}${r.meta.country ? " · " + r.meta.country : ""}</span>${trendBadge(r.meta.code, opts.cabin, r.award?.miles ?? null)}${r.value != null ? `<span class="value-badge ${r.value >= 1.2 ? "good" : ""}">${r.value.toFixed(1)}¢/mi</span>` : ""}<button class="watch-btn${watched ? " on" : ""}" title="${watched ? "Stop watching" : "Watch this — compare against future prices"}" data-watch="${r.meta.code}">${watched ? "★" : "☆"}</button></div>`;

    const fam = familyFactor();
    const cashLabel = DATA.cash?.mode === "anchor" ? "Cash benchmark" : "Cheapest cash";
    const cashHtml = r.cash
      ? `<div class="price-block">
           <div class="price-label">${cashLabel}</div>
           <div class="price-big">${currency}${Math.round(r.cash.price).toLocaleString()}</div>
           <div class="price-sub">from ${cashFrom(r.cash.origin)} · ${shortDate(r.cash.dep)} → ${shortDate(r.cash.ret)} (${nightsBetween(r.cash.dep, r.cash.ret)}n) · per person</div>
           <div class="price-sub fam-line">👨‍👩‍👧 ≈ ${currency}${Math.round(r.cash.price * fam).toLocaleString()} for ${familyLabel()}</div>
           <a class="link-btn" target="_blank" rel="noopener" href="${gfLink(r.cash.origin.replaceAll(",", ", "), r.meta.code, { dep: r.cash.dep, ret: r.cash.ret }, { nonstop: false, cabin: { business: "business class", premium: "premium economy" }[opts.cabin] || "economy" })}">Verify on Google Flights</a>
         </div>`
      : `<div class="price-block muted-block"><div class="price-label">${cashLabel}</div><div class="price-sub">no data for this route</div></div>`;

    const awardHtml = r.award
      ? awardBlock(r.viaHub ? "Best with your points · via hub" : "Best with your points", r.award, opts, r.cash?.price)
      : `<div class="price-block muted-block"><div class="price-label">Best with your points</div><div class="price-sub">no award space found</div></div>`;

    let deltaHtml = "";
    if (r.delta && (!r.award || r.delta.miles !== r.award.miles || r.delta.out.program !== r.award.out.program)) {
      deltaHtml = awardBlock("Delta SkyMiles specifically", r.delta, opts, r.cash?.price);
    } else if (!r.delta && r.deltaOneWay) {
      // No Delta round trip pairs (classic for Delta One: eastbound space
      // exists, westbound rarely does) — show the bookable half honestly.
      const o = r.deltaOneWay;
      deltaHtml = `<div class="price-block">
        <div class="price-label">Delta SkyMiles · ${o.legDir === "out" ? "outbound only" : "return only"}</div>
        <div class="price-big">${fmtMiles(o.miles)} <span class="price-unit">miles one-way</span>${o.taxes ? ` <span class="price-taxes">+ ~$${Math.round(taxesUsd(o))}</span>` : ""}</div>
        <div class="price-sub">${shortDate(o.date)} ${o.origin}→${o.dest}${o.direct ? " · nonstop" : ""} · per person</div>
        <div class="price-sub">No Delta space cached the other way — pair with the best-points ${o.legDir === "out" ? "return" : "outbound"} above (one-way awards book separately).</div>
      </div>`;
    }

    card.innerHTML = head + `<p class="dest-note">${r.meta.note}</p>${homeCompareHtml(r.byHome, opts)}<div class="blocks">${cashHtml}${awardHtml}${deltaHtml}</div>`;
    card.querySelector("[data-watch]").addEventListener("click", () => toggleWatch(r.meta.code, opts.cabin, r));

    // Date grid + flight builder render lazily on first expand — 21 cards
    // of either is too much DOM to build up front.
    if (DATA.awards) {
      const det = document.createElement("details");
      det.className = "date-grid";
      det.innerHTML = `<summary>📅 Every date in this window</summary><div class="grid-slot"></div>`;
      det.addEventListener("toggle", () => {
        if (det.open && !det.dataset.built) {
          det.querySelector(".grid-slot").innerHTML = dateGridHtml(r.meta.code, opts, origins);
          det.dataset.built = "1";
        }
      });
      card.appendChild(det);

      const bld = document.createElement("details");
      bld.className = "date-grid builder";
      bld.innerHTML = `<summary>🛠 Build a trip — pick each leg yourself</summary><div class="grid-slot"></div>`;
      bld.addEventListener("toggle", () => {
        if (bld.open && !bld.dataset.built) {
          const { html, outs, rets } = builderHtml(r.meta.code, opts, origins);
          bld.querySelector(".grid-slot").innerHTML = html;
          bld._legs = { outs, rets };
          bld.dataset.built = "1";
          bld.querySelectorAll('input[type="radio"]').forEach((inp) =>
            inp.addEventListener("change", () => updateBuilderSummary(bld, r.meta.code))
          );
        }
      });
      card.appendChild(bld);
    }
    container.appendChild(card);
  });
  syncHash();
}

function familyFactor() {
  const cfg = DATA.config;
  return (cfg.adults ?? 2) + (cfg.lapInfant ? 0.1 : 0);
}
function familyLabel() {
  const cfg = DATA.config;
  return `${cfg.adults} adults${cfg.lapInfant ? " + lap infant" : ""}`;
}

function awardBlock(title, a, opts, cashPrice) {
  const outInfo = programInfo(a.out.program);
  const retInfo = programInfo(a.ret.program);
  const samePro = a.out.program === a.ret.program;
  const programs = samePro ? outInfo.label : `${outInfo.label} out / ${retInfo.label} back`;
  const liveCheck = (leg, label) =>
    `<a class="link-btn" target="_blank" rel="noopener" title="Runs a live seats.aero search for this exact leg — cached prices can be hours old" href="https://seats.aero/search?origin=${leg.origin}&destination=${leg.dest}&date=${leg.date}">⚡ ${label}</a>`;
  const links =
    [...new Set([a.out.program, a.ret.program])]
      .map((p) => {
        const info = programInfo(p);
        return info.url ? `<a class="link-btn" target="_blank" rel="noopener" href="${info.url}">Book ${info.label}</a>` : "";
      })
      .join(" ") +
    liveCheck(a.out, "Live-check out") +
    liveCheck(a.ret, "Live-check back");
  const bonused = Math.round(a.eff) < a.miles;
  const bigMiles = bonused
    ? `${fmtMiles(Math.round(a.eff))} <span class="price-unit">effective</span> <span class="price-taxes">(${fmtMiles(a.miles)} − ${BONUS.pct}% bonus)</span>`
    : `${fmtMiles(a.miles)} <span class="price-unit">miles</span>`;
  const cfg = DATA.config;
  const adults = cfg.adults ?? 2;
  // Lap infant on an international award: ~10% of the adult CASH fare.
  const infantFee = cfg.lapInfant && cashPrice ? Math.round(0.1 * cashPrice) : null;
  const famCash = Math.round(a.taxes * adults + (infantFee ?? 0));
  const famLine = `👨‍👩‍👧 ≈ ${fmtMiles(Math.round(a.eff) * adults)} + $${famCash}${cfg.lapInfant ? (infantFee ? ` (incl. ~$${infantFee} infant fare)` : " + ~10% of cash fare for infant") : ""} for ${familyLabel()}`;
  return `<div class="price-block">
    <div class="price-label">${title}</div>
    <div class="price-big">${bigMiles}${a.taxes ? ` <span class="price-taxes">+ ~$${Math.round(a.taxes)}</span>` : ""}</div>
    <div class="price-sub">${programs}${outInfo.amex && samePro && a.out.program !== "delta" ? " (Amex 1:1)" : ""} · per person</div>
    <div class="price-sub">Out ${shortDate(a.out.date)} from ${a.out.origin} ${fmtMiles(a.out.miles)}${a.out.direct ? " · nonstop" : ""} → Back ${shortDate(a.ret.date)} into ${a.ret.dest} ${fmtMiles(a.ret.miles)}${a.ret.direct ? " · nonstop" : ""}</div>
    <div class="price-sub fam-line">${famLine}</div>
    ${positioningLine(a)}
    ${links}
  </div>`;
}

/* ---------- weekend scanner ---------- */
// Weekend flexibility is discrete: scan the next N weekends, each modeled as
// depart Thu–Sat, home by Monday (1–4 nights), economy.
const WK_REGIONS = ["USA", "Canada", "Caribbean/Mexico"];

function weekendWindows(firstFridayIso, count) {
  const wins = [];
  const fri = new Date(firstFridayIso + "T00:00:00Z");
  for (let i = 0; i < count; i++) {
    const f = addDays(fri, 7 * i);
    wins.push({
      id: "wk" + i,
      label: `${shortDate(fmt(f))}–${shortDate(fmt(addDays(f, 2)))}`,
      start: fmt(addDays(f, -1)),   // Thursday
      depEnd: fmt(addDays(f, 1)),   // Saturday
      end: fmt(addDays(f, 3)),      // Monday
      nights: { min: 1, max: 4 },
    });
  }
  return wins;
}

function renderWeekend() {
  const container = $("#wk-results");
  if (!container || !DATA.config) return;
  container.innerHTML = "";
  const startIso = $("#wk-start").value;
  if (!startIso) return;
  const count = Number($("#wk-count").value);
  const origins = $("#wk-origin").getValue();
  CUR_ORIGINS = origins;
  const region = $("#wk-region").value;
  const opts = {
    cabin: "economy",
    nonstop: $("#wk-nonstop").checked,
    seatsNeeded: $("#wk-seats").checked ? (DATA.config.adults ?? 2) : 0,
    allPrograms: false,
  };
  const wins = weekendWindows(startIso, count);
  const dests = DATA.config.destinations.filter((code) => {
    const meta = destByCode(code);
    if (!meta || !WK_REGIONS.includes(meta.region)) return false;
    return region === "all" || meta.region === region;
  });

  const viewWin = WIN;
  let anyData = false;
  const rows = dests
    .map((code) => {
      let best = null;
      for (const w of wins) {
        WIN = w;
        const a = bestAward(origins, code, "economy", opts);
        const c = bestCash(origins, code);
        if (a || c) anyData = true;
        if (a && (!best || a.eff < best.award.eff)) best = { award: a, cash: c, weekend: w };
      }
      return best ? { meta: destByCode(code), ...best } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.award.eff - b.award.eff);
  WIN = viewWin;

  if (!rows.length) {
    container.innerHTML = anyData
      ? '<p class="results-summary">Award space exists but nothing matches — try unchecking nonstop or scanning more weekends.</p>'
      : `<div class="card"><p class="hint">📭 No weekend-destination data fetched yet — the config now includes ${dests.length} USA/Canada/Caribbean cities, so hit <strong>📡 Refresh data</strong> on the Best Options tab (or wait for the next scheduled run), then come back.</p></div>`;
    return;
  }

  const summary = document.createElement("p");
  summary.className = "results-summary";
  summary.textContent = `${rows.length} getaways across ${count} weekend${count > 1 ? "s" : ""} from ${$("#wk-origin").querySelector(".picker-btn").textContent.replace(" ▾", "")} — ranked by fewest miles.`;
  container.appendChild(summary);

  const saveWin = WIN;
  rows.forEach((r, i) => {
    WIN = r.weekend; // awardBlock helpers (positioning etc.) read WIN
    const card = document.createElement("div");
    card.className = "card best-card";
    card.innerHTML =
      `<div class="dest-head"><span class="rank">#${i + 1}</span><h3>${r.meta.city}</h3><span class="dest-code">${r.meta.code} · ${r.meta.country}</span><span class="value-badge">🗓 ${r.weekend.label}</span></div>` +
      `<p class="dest-note">${r.meta.note}</p>` +
      `<div class="blocks">${awardBlock("Best weekend award", r.award, opts, r.cash?.price)}` +
      (r.cash
        ? `<div class="price-block"><div class="price-label">Cash benchmark</div><div class="price-big">$${Math.round(r.cash.price).toLocaleString()}</div><div class="price-sub">from ${cashFrom(r.cash.origin)} · per person</div></div>`
        : "") +
      `</div>`;
    container.appendChild(card);
  });
  WIN = saveWin;
}

function initWeekend() {
  const originSel = $("#wk-origin");
  if (!originSel || !DATA.config) return;
  originPicker(originSel, homeAirports()); // weekends start from home
  // default to the next Friday
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7 || 7));
  $("#wk-start").value = fmt(d);
  ["#wk-start", "#wk-count", "#wk-origin", "#wk-region", "#wk-nonstop", "#wk-seats"].forEach((sel) =>
    $(sel).addEventListener("change", renderWeekend)
  );
  renderWeekend();
}

/* ---------- init ---------- */
async function initBest() {
  [DATA.config, DATA.cash, DATA.awards] = await Promise.all([
    loadJson("data/config.json"),
    loadJson("data/cash.json"),
    loadJson("data/awards.json").then(decodeAwards),
  ]);
  indexAwards();
  try {
    const res = await fetch("data/history.ndjson?t=" + Date.now());
    DATA.history = res.ok
      ? (await res.text()).split("\n").filter(Boolean)
          .map((l) => { try { return JSON.parse(l); } catch { return null; } })
          .filter((l) => l && l.windows)
      : [];
  } catch { DATA.history = []; }
  if (DATA.config) originPicker($("#best-origin"), homeAirports());
  // "Jump to" presets: one per fetched window — sets the anchor to the
  // window's midpoint with enough flexibility to cover it.
  const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
  const applyWindow = (w) => {
    const mid = addDays(new Date(w.start + "T00:00:00Z"), Math.floor(daysBetween(w.start, w.end) / 2));
    $("#best-anchor").value = fmt(mid);
    const half = Math.ceil(daysBetween(w.start, w.end) / 2);
    $("#best-flex").value = String([3, 7, 14, 21, 28].find((f) => f >= half) ?? 28);
    $("#best-min-n").value = w.nights.min;
    $("#best-max-n").value = w.nights.max;
  };
  const presets = $("#window-presets");
  (DATA.config?.windows || []).forEach((w) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip preset-btn";
    b.textContent = w.label;
    b.addEventListener("click", () => { applyWindow(w); renderBest(); });
    presets.appendChild(b);
  });
  // Land on the first window that actually has data rather than an empty view.
  const hasData = (w) =>
    (DATA.awards?.entries || []).some((e) => e.date >= w.start && e.date <= w.end) ||
    (DATA.cash?.entries || []).some((e) => e.dep >= w.start && e.dep <= w.end);
  const firstLive = (DATA.config?.windows || []).find(hasData) || DATA.config?.windows?.[0];
  if (firstLive) applyWindow(firstLive);
  if (BONUS) {
    $("#bonus-program").value = BONUS.program;
    $("#bonus-pct").value = BONUS.pct;
  }
  applyHash(); // a shared link overrides the defaults above
  $("#refresh-data-btn").addEventListener("click", () => refreshNow($("#refresh-data-btn")));
  $("#gh-token-save").addEventListener("click", () => {
    const v = $("#gh-token-input").value.trim();
    if (!v) return;
    localStorage.setItem(LS_GH, v);
    $("#gh-token-input").value = "";
    $("#gh-connect").classList.remove("show");
    toast("Connected.");
    if (pendingGhAction) { const a = pendingGhAction; pendingGhAction = null; a(); }
  });
  $("#share-view")?.addEventListener("click", () => {
    navigator.clipboard?.writeText(location.href).then(
      () => toast("Link copied — opens this exact view."),
      () => toast(location.href)
    );
  });
  renderBanner();
  renderBest();
  initWeekend();
  ["#best-anchor", "#best-flex", "#best-min-n", "#best-max-n", "#best-origin", "#best-region", "#best-cabin", "#best-sort", "#best-nonstop", "#best-seats", "#best-allprograms", "#bonus-program", "#bonus-pct"].forEach(
    (sel) => $(sel).addEventListener("change", renderBest)
  );
}
initBest();
