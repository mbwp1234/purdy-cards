/* ============================================================================
 * Snow odds (v1.147.0)
 *
 * FOUR ENSEMBLES, ABOUT 120 FORECASTS. One model's "1.1 inches" is a single
 * roll of the dice, and an average of six of them is a number none of them
 * believes. So the snow is read off the ensembles: how many of the runs give an
 * inch, two, four, and the middle half of their totals as the range.
 *
 * Each FAMILY counts the same, however many runs it has: fifty European runs
 * share one set of opinions, and must not outvote the other three centres.
 *
 * INCHES ARE A PROMISE (v1.148.0). "0–2″" on a day three runs in ten believed
 * in read as a forecast of snow no other app had. So an inch at 20% or better,
 * starting within five days, is only MENTIONED: flurries, and its chance. The
 * inches wait for 50%, snLikely. Under 20% nothing is said at all. Each centre's
 * own share is kept (`fam`), because the four often disagree and that is the news.
 * No answer from the ensembles is null, never 0.
 * The iPhone widget keeps the same rules in widgets-v2/_wx.js; change both.
 * ==========================================================================*/

const SN_URL = "https://ensemble-api.open-meteo.com/v1/ensemble";
const SN_MODELS = "ecmwf_ifs025,gfs_seamless,icon_seamless,gem_global";
const SN_MIN = 0.2;
const SN_LIKELY = 0.5;
const snLikely = (r) => !!r && r.one >= SN_LIKELY;
const SN_AHEAD = 5 * 86400;

/* Which centre a column belongs to: the name without its member number. */
const snFamily = (k) => k.replace(/^snowfall_?/, "").replace(/^member\d+_?/, "") || "one";
const SN_NAMES = [["European", /ecmwf/], ["American", /gfs|gefs/], ["German", /icon/], ["Canadian", /gem/]];

/* Weighted share of runs at or over `v`, and the weighted quantile. */
const snOver = (R, v) => R.reduce((a, r) => a + (r.v >= v ? r.w : 0), 0);
function snQuant(R, q) {
  const s = [...R].sort((a, b) => a.v - b.v);
  let a = 0;
  for (const r of s) { a += r.w; if (a >= q - 1e-9) return r.v; }
  return s.length ? s[s.length - 1].v : null;
}

/* One stretch of time, summed run by run. */
function snSpan(runs, t, a, b) {
  const at = t.map((x, i) => (x >= a && x < b ? i : -1)).filter((i) => i >= 0);
  const R = runs.map((r) => ({ w: r.w, f: r.f, v: at.reduce((s, i) => s + (r.h[i] == null ? 0 : r.h[i]), 0) }));
  const most = snQuant(R, 0.9), step = most > 12 ? 4 : most > 6 ? 2 : 1;
  const fam = SN_NAMES.map(([n, re]) => [n, R.filter((r) => re.test(r.f))]).filter((x) => x[1].length)
    .map(([n, L]) => [n, L.filter((r) => r.v >= 1).length / L.length]);
  return {
    fam, lo: Math.round(snQuant(R, 0.25)), hi: Math.round(snQuant(R, 0.75)), one: snOver(R, 1), mean: R.reduce((a, r) => a + r.v * r.w, 0), step,
    odds: [1, 2, 3, 4, 5, 6].map((n) => [n * step, snOver(R, n * step)]),
  };
}

/* Raw answer in, `{ storm, days }` out; null when there was no answer. */
function snRead(E, now) {
  const h = E && E.hourly;
  if (!h || !Array.isArray(h.time) || h.time.length < 24) return null;
  const off = E.utc_offset_seconds || 0, t = h.time, fam = {};
  Object.keys(h).filter((k) => /^snowfall/.test(k)).forEach((k) => {
    const v = h[k].map(wxNum);
    if (v.filter((x) => x != null).length >= 24) (fam[snFamily(k)] = fam[snFamily(k)] || []).push(v);
  });
  const F = Object.entries(fam);
  if (!F.length) return null;
  const runs = F.flatMap(([f, m]) => m.map((v) => ({ w: 1 / F.length / m.length, f, h: v })));
  const from = Math.floor(now / 36e5) * 3600;
  /* Hours when at least one run in ten is snowing, joined over gaps under six. */
  const some = t.map((x, i) => (x < from ? 0 : runs.reduce((a, r) => a + (r.h[i] >= 0.02 ? r.w : 0), 0)));
  const spells = [];
  t.forEach((x, i) => {
    if (some[i] < 0.1) return;
    const s = spells[spells.length - 1];
    if (s && x - s.to < 6 * 3600) s.to = x + 3600; else spells.push({ from: x, to: x + 3600 });
  });
  let storm = null;
  for (const s of spells) {
    if (s.from * 1000 > now + SN_AHEAD * 1000) break;
    const r = snSpan(runs, t, s.from, s.to);
    /* A likely storm outranks an earlier maybe. */
    if (snLikely(r)) { storm = { ...s, ...r }; break; }
    if (!storm && r.one >= SN_MIN) storm = { ...s, ...r };
  }
  const days = [], d0 = Math.floor((from + off) / 86400) * 86400 - off;
  for (let a = d0; a < now / 1000 + SN_AHEAD; a += 86400) {
    const r = snSpan(runs, t, Math.max(a, from), a + 86400);
    if (r.one >= SN_MIN) days.push({ t: a, ...r });
  }
  /* Midnight can split a storm so that neither side reaches the bar alone. The
     day that gets most of it then speaks for the whole storm, so the week and
     the headline never disagree. */
  if (storm && !days.some((d) => storm.from < d.t + 86400 && storm.to > d.t && snLikely(d) === snLikely(storm))) {
    let best = null;
    for (let a = d0; a < storm.to; a += 86400) {
      const r = snSpan(runs, t, Math.max(a, storm.from), Math.min(a + 86400, storm.to));
      if (!best || r.mean > best.mean) best = { t: a, mean: r.mean };
    }
    const was = days.findIndex((d) => d.t === best.t);
    if (was >= 0) days.splice(was, 1);
    days.push({ t: best.t, lo: storm.lo, hi: storm.hi, one: storm.one, step: storm.step, odds: storm.odds, fam: storm.fam });
    days.sort((a, b) => a.t - b.t);
  }
  return { storm, days, runs: runs.length };
}

/* One answer per place, shared by the Weather app and the dashboard's sheet, so
   the two cannot disagree. The ensembles run every six hours: hourly is plenty.
   A miss keeps the last answer for six hours, then is null rather than "no
   snow". Never rejects. */
const SN_ASK = {};
function snHeld(lat, lon) {
  const k = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
  const m = SN_ASK[k] || (SN_ASK[k] = { k, d: null, tried: 0, p: null });
  if (!m.d) { try { m.d = JSON.parse(localStorage.getItem(`purdy-snow2:${k}`)); } catch (e) { m.d = null; } }
  if (m.d && !(Date.now() - m.d.at < 6 * 36e5)) m.d = null;
  return m;
}
function snGet(lat, lon) {
  const m = snHeld(lat, lon), now = Date.now();
  if (m.p) return m.p;
  if ((m.d && now - m.d.at < 55 * 60000) || now - m.tried < 5 * 60000) return Promise.resolve(m.d);
  m.tried = now;
  const [a, b] = m.k.split(","), c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  m.p = fetch(`${SN_URL}?latitude=${a}&longitude=${b}&timezone=auto&timeformat=unixtime&forecast_days=7&precipitation_unit=inch&hourly=snowfall&models=${SN_MODELS}`, { signal: c.signal })
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((r) => { const s = snRead(r, Date.now()); if (s) { m.d = { ...s, at: Date.now() }; try { localStorage.setItem(`purdy-snow2:${m.k}`, JSON.stringify(m.d)); } catch (e) { /* private window */ } } })
    .catch(() => null).then(() => { clearTimeout(t); m.p = null; return m.d; });
  return m.p;
}

const snIn = (r) => (r.lo === r.hi ? `${r.hi}″` : `${r.lo}–${r.hi}″`);
const snPct = (p) => (p >= 0.975 ? "95%+" : p < 0.05 ? "under 5%" : `${Math.round(p * 20) * 5}%`);
/* Three depths worth reading out: the bottom of the stake, and up from there. */
const snOdds = (r) => [r.odds[0], r.odds[1], r.odds[3]].filter((o, i) => !i || o[1] >= 0.05);
const snDay = (sn, t) => (sn && sn.days.find((d) => Math.abs(d.t - t) < 7200)) || null;

/* The Weather Service's own inches for a stretch of time, from its grid of
   [start, seconds, mm]. Null when it did not answer for all of it, never 0. */
function snGrid(g) {
  const v = g && g.properties && g.properties.snowfallAmount && g.properties.snowfallAmount.values;
  if (!Array.isArray(v)) return null;
  return v.map((x) => {
    const [a, p] = String(x.validTime).split("/"), m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?$/.exec(p || "");
    return m && x.value != null ? [Date.parse(a) / 1000, (Number(m[1] || 0) * 24 + Number(m[2] || 0)) * 3600, x.value] : null;
  }).filter((x) => x && x[1] > 0 && Number.isFinite(x[0]));
}
function snNws(G, a, b) {
  if (!Array.isArray(G) || !G.length || !(b > a)) return null;
  let mm = 0, had = 0;
  G.forEach(([t, s, v]) => { const o = Math.min(b, t + s) - Math.max(a, t); if (o > 0) { mm += (v * o) / s; had += o; } });
  return had >= (b - a) * 0.75 ? mm / 25.4 : null;
}

/* Who says so: each centre's share of runs with an inch, and the Weather
   Service's inches under them. A centre that did not answer has no row. */
function snWho(r, nws) {
  const L = (r && r.fam) || [];
  if (!L.length && nws == null) return "";
  return `<div class="who">${L.length ? `<div class="wh">Forecasts with 1″ or more</div>` : ""}${L.map(([n, p]) => `<div><span>${n}</span><i><s style="width:${(p * 100).toFixed(0)}%"></s></i><b>${p ? snPct(p) : "0%"}</b></div>`).join("")}${nws == null ? "" : `<div class="nw"><span>Weather Service</span><b>${nws < 0.05 ? "0″" : nws < 0.75 ? "<1″" : `${Math.round(nws)}″`}</b></div>`}</div>`;
}

/* A stake in the snow: each inch as deep a blue as the runs are sure of it. */
function snStake(r) {
  const top = 6, y = (n) => 156 - n * 24, first = r.odds[0][1] || 1;
  const seg = r.odds.filter((o) => o[1] >= 0.05).map((o, i) => `<rect class="sf" x="30" y="${y(i + 1)}" width="34" height="24" opacity="${Math.min(0.85, 0.8 * (o[1] / first)).toFixed(2)}"/>`).join("");
  const tick = Array.from({ length: top }, (_, i) => `<path class="tk1" d="M${i % 2 ? 46 : 52} ${y(i + 1)}H64"/>`).join("");
  const lab = [2, 4, 6].map((n) => `<text class="t" x="22" y="${y(n) + 5}" text-anchor="end">${n * r.step}″</text>`).join("");
  const odd = snOdds(r).map((o) => `<text class="p" x="76" y="${y(o[0] / r.step) + 5}">${snPct(o[1])}</text>`).join("");
  return `<svg viewBox="0 0 120 168" role="img" aria-label="${snOdds(r).map((o) => `${o[0]} inch ${snPct(o[1])}`).join(", ")}"><defs><clipPath id="sn-stake"><rect x="30" y="6" width="34" height="150" rx="10"/></clipPath></defs><g clip-path="url(#sn-stake)"><rect class="tr0" x="30" y="6" width="34" height="150"/>${seg}</g>${tick}${lab}${odd}</svg>`;
}
