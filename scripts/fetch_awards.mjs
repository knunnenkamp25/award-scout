// Fetch award availability from the seats.aero Partner API (Pro subscription)
// and write data/awards.json. Skips gracefully when the key isn't configured
// so the workflow still succeeds with only one feed set up.
//
// Pagination per seats.aero docs: pass `skip` = number of results already
// retrieved, plus `cursor` = the cursor from the FIRST response (a timestamp
// that pins consistent ordering). The daily quota is 1,000 calls, so the
// whole run is also capped by a request budget and any rate-limit response
// ends the run gracefully with whatever was collected.
import fs from "node:fs";
import { writeAwards, readAwards } from "./awards_codec.mjs";

const KEY = process.env.SEATS_AERO_API_KEY;
if (!KEY) {
  console.log("SEATS_AERO_API_KEY not set — skipping award fetch.");
  process.exit(0);
}

const cfg = JSON.parse(fs.readFileSync("data/config.json", "utf8"));
const HEADERS = { "Partner-Authorization": KEY, Accept: "application/json" };
const CABIN_BY_LETTER = { Y: "economy", W: "premium", J: "business", F: "first" };
// Origins are swept in small groups (see ORIGIN_GROUP) so no single sweep
// hits the 40-page cap. All windows × 13 origins can need more calls than
// one run may spend, so each run works through windows in priority order
// until the budget runs out, and windows it didn't finish keep their
// previous data (see the merge at the bottom). The two scheduled runs
// alternate near-first / far-first so every window refreshes daily.
// 380 × 2 runs + the weekly 220-call gems sweep stays under 1,000/day.
const MAX_REQUESTS = 380;
// Smaller groups = more sweeps but each stays well under the page cap
// (a 9-origin spring sweep was being truncated at 40 pages / 40k rows).
const ORIGIN_GROUP = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// push(...big) overflows the call stack past ~100k items; append in a loop.
function append(target, items) {
  for (const x of items) target.push(x);
}

let requestCount = 0;
let rateLimited = false;
let truncated = false; // set when a sweep stops before seats.aero runs out

async function search(origins, destinations, window, label) {
  const results = [];
  let skip = 0;
  let cursor = null;
  for (let page = 0; page < 40; page++) {
    if (requestCount >= MAX_REQUESTS || rateLimited) { truncated = true; break; }
    const p = new URLSearchParams({
      origin_airport: origins.join(","),
      destination_airport: destinations.join(","),
      start_date: window.start,
      end_date: window.end,
      cabins: cfg.cabins.join(","),
      take: "1000",
    });
    if (skip > 0) {
      p.set("skip", String(skip));
      if (cursor != null) p.set("cursor", String(cursor));
    }
    requestCount++;
    const res = await fetch("https://seats.aero/partnerapi/search?" + p, { headers: HEADERS });
    if (res.status === 429) {
      console.log(`Rate limited after ${requestCount} calls — keeping what we have.`);
      rateLimited = true;
      break;
    }
    if (!res.ok) throw new Error(`seats.aero ${res.status}: ${await res.text()}`);
    const json = await res.json();
    const batch = json.data || [];
    results.push(...batch);
    if (cursor == null && json.cursor != null) cursor = json.cursor;
    console.log(`${label}: page ${page + 1}, +${batch.length} rows (total ${results.length}), hasMore=${!!json.hasMore}`);
    if (!json.hasMore || batch.length === 0) break;
    if (page === 39) truncated = true;
    skip += batch.length;
    await sleep(600);
  }
  return results;
}

function toEntries(items) {
  const entries = [];
  for (const item of items) {
    const route = item.Route || {};
    for (const [letter, cabin] of Object.entries(CABIN_BY_LETTER)) {
      if (!item[letter + "Available"]) continue;
      const miles = Number(item[letter + "MileageCost"]);
      if (!miles) continue;
      const taxesRaw = item[letter + "TotalTaxes"];
      entries.push({
        origin: route.OriginAirport,
        dest: route.DestinationAirport,
        date: item.Date,
        program: route.Source,
        cabin,
        miles,
        // TotalTaxes is in minor units (cents) of TaxesCurrency when present
        taxes: taxesRaw != null ? Number(taxesRaw) / 100 : null,
        taxesCurrency: item.TaxesCurrency || null,
        direct: !!item[letter + "Direct"],
        seats: Number(item[letter + "RemainingSeats"]) || 0,
        airlines: item[letter + "Airlines"] || "",
      });
    }
  }
  return entries;
}

const homes = cfg.homes || (cfg.home ? [cfg.home] : []);
const hubs = cfg.origins.filter((o) => !homes.includes(o));
const groups = [];
for (let i = 0; i < cfg.origins.length; i += ORIGIN_GROUP) groups.push(cfg.origins.slice(i, i + ORIGIN_GROUP));
const today = new Date().toISOString().slice(0, 10);

// Live windows only (past ones cost calls and return nothing), clipped to
// today. Priority: on-demand "custom" windows first, then nearest-first on
// the morning run and farthest-first on the evening run.
const nearFirst = new Date().getUTCHours() < 12;
const live = cfg.windows
  .filter((w) => w.end >= today)
  .map((w) => ({ ...w, start: w.start < today ? today : w.start }))
  .sort((a, b) => {
    const ca = a.id.startsWith("custom"), cb = b.id.startsWith("custom");
    if (ca !== cb) return ca ? -1 : 1;
    return nearFirst ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start);
  });
console.log(`Windows this run (${nearFirst ? "near" : "far"}-first): ${live.map((w) => w.id).join(", ")}`);

const fresh = []; // entries fetched this run
const complete = []; // windows fetched in full this run
for (const window of live) {
  if (requestCount >= MAX_REQUESTS || rateLimited) {
    console.log(`${window.id}: out of budget — keeping its previous data.`);
    continue;
  }
  truncated = false;
  const raw = [];
  for (const g of groups) {
    const tag = g.join("+");
    append(raw, await search(g, cfg.destinations, window, `${window.id} outbound ${tag}`));
    append(raw, await search(cfg.destinations, g, window, `${window.id} inbound ${tag}`));
  }
  // Domestic hops between the home airports and the gateway hubs, for the
  // positioning math when the best award departs from a gateway.
  if (homes.length && hubs.length) {
    append(raw, await search(homes, hubs, window, `${window.id} positioning-out`));
    append(raw, await search(hubs, homes, window, `${window.id} positioning-back`));
  }
  append(fresh, toEntries(raw));
  if (!truncated) complete.push(window);
  console.log(`${window.id}: ${truncated ? "partial (merged with previous data)" : "complete"}.`);
}

if (fresh.length === 0) {
  // Never overwrite good data with an empty fetch (e.g. a fully
  // rate-limited run) — fail loudly instead so the workflow shows red.
  console.error("No award entries fetched — leaving existing data/awards.json untouched.");
  process.exit(1);
}

// Merge with the previous file: a fully fetched window replaces its old
// rows outright (so vanished award space disappears); anything else keeps
// old rows, with fresh rows winning on the same route/date/cabin/program.
// Rows dated outside every live window are dropped as stale.
const prev = readAwards()?.entries || [];
const inAny = (d, ws) => ws.some((w) => d >= w.start && d <= w.end);
const key = (e) => [e.origin, e.dest, e.date, e.cabin, e.program].join("|");
const merged = new Map();
for (const e of prev) {
  if (e.date < today || !inAny(e.date, live) || inAny(e.date, complete)) continue;
  // Drop rows for airports no longer in config (e.g. a removed gateway).
  if (!cfg.origins.includes(e.origin) && !cfg.origins.includes(e.dest)) continue;
  merged.set(key(e), e);
}
for (const e of fresh) merged.set(key(e), e);
const entries = [...merged.values()];

const kept = writeAwards(entries, { generated: new Date().toISOString(), sample: false });
const mb = (fs.statSync("data/awards.json").size / 1e6).toFixed(1);
console.log(`Wrote data/awards.json: ${kept} entries kept after pruning (${fresh.length} fetched this run), ${mb} MB, from ${requestCount} API calls.`);
