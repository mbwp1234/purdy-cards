/* ============================================================================
 * purdy-sky-card — Lakeshore: the true sun and moon over the lake (v1.123.0)
 *
 * Off the approved "Skylight hero — sun, moon & seasons" canvas, option 4
 * (Lakeshore), drawn for every season. Replaces the v1.103.0 arc, which was
 * NOT the real moon: it put the moon "through the night" by fraction, and on
 * 2026-11-29 at 8:27 PM drew it high in the sky two hours before moonrise.
 *
 * THE TRACKS are the bodies' real altitude across the half of the day we are
 * in. x is time — left is where the period began (sunrise by day, sunset by
 * night), right is where it ends and carries the countdown. y is altitude,
 * 90° at the top of the lake box and 0° on the far shore. Both are computed
 * in the browser from hass.config's latitude and longitude (suncalc's
 * formulas: good to a fraction of a degree, finer than a 16px glyph), so
 * moonrise, a moon that is down, and a December sun that only reaches 30°
 * all draw as they are. The frame's ends are the same computed crossings, so
 * the sun's curve meets the shore exactly at the labelled times. Without a
 * location there are no tracks; the scenery still stands.
 *
 * THE SCENE is a far shore, the water and a dock at the right. The dock's
 * string lights follow the calendar — warm white all year, multicolour from
 * the day after Thanksgiving, orange and purple Halloween week, red, white
 * and blue Jul 1-5 (with bunting), gold on New Year's Eve — and light only
 * once the sun is under 2°. Whatever is up is reflected in the water.
 *
 * TWO SLOTS, as before. The hero repaints every 30s tick (its clock changes)
 * and a repaint restarts every CSS animation in it, so:
 *   - #sk-herob carries what MOVES on the tick and does not animate: the
 *     tracks, the sun and moon markers, moonrise, the end labels.
 *   - #sk-fx carries what ANIMATES and does not move: the shore, the water,
 *     the dock and its lights, and every season. The two things that both
 *     animate and move — the reflection column and Santa's moon — are placed
 *     by CSS variables written straight onto #sk-hero (_skLakeVars), so the
 *     fx string stays identical between ticks.
 * The layers interleave: sky < tracks < shore and water < markers < dock and
 * seasons < the hero's text, by z-index across the two slots (.sk-fx is not
 * a stacking context).
 *
 *   - leaves     Oct 15 → Thanksgiving, not while it snows: falling, and
 *                floating on the lake
 *   - halloween  the week to Nov 1: pumpkins on the dock all day (lit after
 *                dark); bats and an orange moon after dark
 *   - christmas  the day after Thanksgiving → Jan 6: the tree on the dock.
 *                `sky.tree` names the real tree's switch — "off" draws it
 *                dark; unavailable does not (it is unplugged all year and
 *                the season still stands)
 *   - santa      nights of Dec 23-25: the REAL moon, drawn big, with the
 *                sleigh across it — only while it is up (Dec 24 2026 is full)
 *   - fireworks  Jul 1-5 after dark; New Year's Eve in gold; reflected
 *   - snow       the WEATHER, never the date: flakes, and snow on the far
 *                shore, the dock, its posts and the tree
 *
 * The greeting's key word changes on the day itself only. Everything stops
 * under prefers-reduced-motion. `sky: {seasons: false}` keeps the lake and
 * drops every season.
 *
 * NOTE: SK_SKY_STYLES is a template literal. No backticks inside it.
 * ========================================================================== */

/* The moon's age as a fraction of a lunation, 0 = new, .5 = full. Mean
   synodic month from a known new moon (2000-01-06 18:14 UTC): good to well
   under a day, which is finer than a 16px glyph can show. */
function skMoonPhase(ms) {
  const syn = 29.530588853 * 864e5;
  const p = ((ms - Date.UTC(2000, 0, 6, 18, 14)) % syn) / syn;
  return p < 0 ? p + 1 : p;
}

/* The lit part of a moon of radius r at phase p, as one SVG path centred on
   0,0. Waxing is lit on the right (northern hemisphere). The terminator is a
   half-ellipse whose width is |cos 2πp| of the radius. */
function skMoonPath(p, r) {
  const k = Math.cos(2 * Math.PI * p), rx = Math.abs(k) * r;
  const waxing = p < 0.5;
  const s1 = waxing ? 1 : 0;
  const viaRight = (waxing && k > 0) || (!waxing && k < 0);
  return `M0 ${-r} A${r} ${r} 0 0 ${s1} 0 ${r} A${rx.toFixed(2)} ${r} 0 0 ${viaRight ? 0 : 1} 0 ${-r} Z`;
}

/* Thanksgiving: the fourth Thursday of November. */
function skThanksgiving(y) {
  const d = new Date(y, 10, 1);
  return new Date(y, 10, 1 + ((4 - d.getDay() + 7) % 7) + 21);
}

/* Which season, from the local date and whether it is dark. Pure, so the
   tests can walk a year through it. */
function skSeason(now, dark) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const day = new Date(y, m, d).getTime();
  const tg = skThanksgiving(y).getTime();
  /* A night belongs to the evening it started on: 1 AM on the 25th is still
     Christmas Eve night. */
  const eve = new Date(now.getTime() - 6 * 36e5);
  const em = eve.getMonth(), ed = eve.getDate();
  const out = { leaves: false, halloween: false, christmas: false, santa: false, fireworks: "" };
  out.leaves = day >= new Date(y, 9, 15).getTime() && day <= tg;
  out.halloween = dark && em === 9 && ed >= 24 || dark && m === 10 && d === 1 && now.getHours() < 5;
  out.christmas = day > tg || (m === 0 && d <= 6);
  out.santa = dark && em === 11 && ed >= 23 && ed <= 25;
  if (dark && em === 6 && ed >= 1 && ed <= 5) out.fireworks = "usa";
  if (dark && ((m === 11 && d === 31 && now.getHours() >= 18) || (m === 0 && d === 1 && now.getHours() < 2))) out.fireworks = "gold";
  if (out.halloween) out.leaves = false;
  return out;
}

/* The greeting's key word on the day itself, or null for the clock's own. */
function skHoliday(now) {
  const m = now.getMonth(), d = now.getDate(), y = now.getFullYear();
  const tg = skThanksgiving(y);
  if (m === 9 && d === 31) return "Happy <b>Halloween</b>";
  if (m === 10 && d === tg.getDate()) return "Happy <b>Thanksgiving</b>";
  if (m === 11 && d === 24) return "Merry <b>Christmas Eve</b>";
  if (m === 11 && d === 25) return "Merry <b>Christmas</b>";
  if (m === 11 && d === 31) return "Happy <b>New Year's Eve</b>";
  if (m === 0 && d === 1) return "Happy <b>New Year</b>";
  if (m === 6 && d === 4) return "Happy <b>Fourth</b>";
  return null;
}

/* ---- the sky's real geometry ----
   Altitude in degrees of the sun or the moon at a time and place: suncalc's
   low-precision formulas (the moon without its smaller terms), which is a
   fraction of a degree — finer than the lake can draw. */
const SK_RD = Math.PI / 180, SK_EPS = SK_RD * 23.4397;
function skAstro(ms, body, lat, lng) {
  const d = ms / 864e5 - 0.5 + 2440588 - 2451545, lw = SK_RD * -lng, phi = SK_RD * lat;
  const raOf = (l, b) => Math.atan2(Math.sin(l) * Math.cos(SK_EPS) - Math.tan(b) * Math.sin(SK_EPS), Math.cos(l));
  const decOf = (l, b) => Math.asin(Math.sin(b) * Math.cos(SK_EPS) + Math.cos(b) * Math.sin(SK_EPS) * Math.sin(l));
  let ra, dec;
  if (body === "sun") {
    const M = SK_RD * (357.5291 + 0.98560028 * d);
    const L = M + SK_RD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + SK_RD * 102.9372 + Math.PI;
    ra = raOf(L, 0); dec = decOf(L, 0);
  } else {
    const L = SK_RD * (218.316 + 13.176396 * d), M = SK_RD * (134.963 + 13.064993 * d), F = SK_RD * (93.272 + 13.22935 * d);
    const l = L + SK_RD * 6.289 * Math.sin(M), b = SK_RD * 5.128 * Math.sin(F);
    ra = raOf(l, b); dec = decOf(l, b);
  }
  const H = SK_RD * (280.16 + 360.9856235 * d) - lw - ra;
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / SK_RD;
}

/* Every time a body crosses `thr` degrees between two times, in 5-minute
   steps interpolated: [{ms, up}]. Sunrise/sunset use -0.833 (refraction and
   the disc), moonrise 0.133 (suncalc's, which folds in parallax). */
function skCross(body, from, to, thr, lat, lng) {
  const out = [], step = 3e5;
  let p = skAstro(from, body, lat, lng) - thr;
  for (let t = from + step; t <= to; t += step) {
    const q = skAstro(t, body, lat, lng) - thr;
    if ((p < 0) !== (q < 0)) out.push({ ms: t - step + p / (p - q) * step, up: q > 0 });
    p = q;
  }
  return out;
}

/* The dock's string lights follow the calendar. Date only: whether they are
   LIT is the sun's business. */
const SK_DOCKPAL = {
  xmas: ["#FF5A5F", "#FFD43B", "#51CF66", "#4DABF7", "#F783AC"],
  hall: ["#FF8A3D", "#B197FC", "#FFA94D", "#9775FA", "#FF922B"],
  july: ["#FF5A5F", "#F8F9FA", "#4DABF7", "#FF5A5F", "#F8F9FA"],
  gold: ["#FFD43B", "#FFF3BF", "#FAB005", "#FFE8A3", "#FFFFFF"],
  warm: ["#FFE3B0", "#FFD89A", "#FFE3B0", "#FFD89A", "#FFE8C2"],
};
function skDock(now, on) {
  if (!on) return { pal: "warm", pumpkins: false, bunting: false };
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const hall = (m === 9 && d >= 24) || (m === 10 && d === 1);
  const july = m === 6 && d <= 5;
  const nye = (m === 11 && d === 31) || (m === 0 && d === 1);
  const xmas = new Date(y, m, d).getTime() > skThanksgiving(y).getTime() || (m === 0 && d <= 6);
  return { pal: nye ? "gold" : xmas ? "xmas" : hall ? "hall" : july ? "july" : "warm", pumpkins: hall, bunting: july };
}

const skDots = (pts, rx, ry) => pts.map(([x, y]) =>
  `M${(x - rx).toFixed(1)} ${y.toFixed(1)}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`).join("");

/* The dock, in the canvas's own coordinates (deck at y 184, the far shore at
   150, poles at x 486/552/618). Two swags pole to pole, their reflections,
   and July's bunting hung under them. */
const SK_DOCK = (() => {
  const g = [[], [], [], [], []], r = [[], [], [], [], []], bn = ["", "", ""];
  let i = 0, j = 0;
  [[486, 552], [552, 618]].forEach(([x0, x1]) => {
    for (let k = 1; k < 6; k++) {
      const t = k / 6, x = x0 + (x1 - x0) * t, y = 147 + 76 * t * (1 - t) + 3.5;
      g[i % 5].push([x, y]); r[i % 5].push([x + 1, 190 + (190 - y) * 0.55 + 8]); i++;
    }
    for (let k = 1; k < 8; k++) {
      const t = k / 8, x = x0 + (x1 - x0) * t, y = 150 + 76 * t * (1 - t) + 6;
      bn[j % 3] += `M${(x - 3.6).toFixed(1)} ${y.toFixed(1)}L${(x + 3.6).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y + 7).toFixed(1)}Z`; j++;
    }
  });
  return { b: g.map((p) => skDots(p, 2.6, 3.5)), r: r.map((p) => skDots(p, 2.2, 4.5)), bn };
})();
const SK_TREEB = (() => {
  const g = [[], [], [], [], []];
  [[20, 3], [32, 4], [45, 5], [57, 6]].forEach(([y0, n], r) => {
    const hw = (y0 - 10) / 53 * 22 - 3;
    for (let j = 0; j < n; j++) { const t = n === 1 ? 0.5 : j / (n - 1); g[(j + r * 2) % 5].push([23 - hw + t * 2 * hw, y0 + t * 5 - 2]); }
  });
  return g.map((p) => skDots(p, 1.9, 2.3));
})();
/* The far shore, rescaled from the canvas's 640-wide box into a 1000x25 one
   whose foot is the waterline. */
const SK_RIDGE = "M0 141 C40 136 70 132 110 136 C150 140 170 128 215 126 C260 124 290 137 330 139 C370 141 400 133 440 131 C490 129 520 140 560 141 C600 142 620 138 640 137"
  .replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${(x * 1000 / 640).toFixed(1)} ${(25 - (150 - y)).toFixed(1)}`);
const SK_RIPPLE = "M30 168h40M120 176h70M260 164h50M360 184h60M40 196h90M220 206h70M330 214h40"
  .replace(/M(\d+) (\d+)h(\d+)/g, (_, x, y, w) => `M${(x * 1000 / 640).toFixed(0)} ${y - 150}h${(w * 1000 / 640).toFixed(0)}`);
/* The reflection under whatever is up: alternating long and short ripples. */
const skRefPaths = (wk) => {
  let a = "", b = "";
  for (let y = 6, i = 0; y < 52; y += 5, i++) {
    const w = (14 - i * 0.35) * (i % 2 ? 0.6 : 1) * wk;
    const seg = `M${(-w).toFixed(1)} ${y}L${w.toFixed(1)} ${y}`;
    if (i % 2) b += seg; else a += seg;
  }
  return [a, b];
};
const SK_UP = "M3 10 A5 5 0 0 1 13 10 M1 10 L15 10 M8 1 L8 4.5 M6.3 2.6 L8 1 L9.7 2.6";
const SK_DN = "M3 10 A5 5 0 0 1 13 10 M1 10 L15 10 M8 1 L8 4.5 M6.3 2.9 L8 4.5 L9.7 2.9";
const SK_SLEIGH = `${[[0, 1], [16, 4], [32, 7], [48, 10]].map(([x, y]) =>
  `<g transform="translate(${x} ${y})"><ellipse cx="8" cy="6" rx="5" ry="2.2"/><path d="M4 5.5 L2 3 L0.4 3.2 L0 2.5 L2.3 1.9 Z"/><path class="ln" d="M2 2 L1.4 0 M2 2 L3 0.1 M1.6 0.9 L0.5 0.5 M5 7 L1.6 8.6 M5.4 7.4 L2.6 9.6 M11.5 7 L15 8 M11 7.4 L14 9.7 M13 5.4 L14.6 4.7"/></g>`).join("")}
  <path class="ln thin" d="M73 18 L60 16.5 L44 13.5 L28 10.5 L12 7.5"/>
  <g transform="translate(70 15)"><path d="M2 3 L22 3 L24 -2 L26 -2 L24 8 L5 8 C2 8 1 6 2 3 Z"/><path class="ln" d="M0 11 L25 11 C28 11 29.4 9 28.4 7 M6 8 L6 11 M19 8 L19 11"/><path d="M10 3 C10 -3 18 -3 18 3 Z"/><circle cx="14" cy="-4.6" r="2.3"/><path d="M11.6 -6 L16.4 -6.6 L19.6 -3.4 Z"/><circle cx="21.4" cy="-0.4" r="3.6"/></g>`;
const SK_PUMPKIN = (fc) => `<ellipse rx="7.5" ry="6" fill="#E8590C"/><path d="M-3 -5.5 q-1.2 5.5 0 11 M3 -5.5 q1.2 5.5 0 11" stroke="#A9480F" stroke-width=".8" fill="none"/><path d="M-.5 -5.5 l1.2 -3" stroke="#2F6B4A" stroke-width="1.6" stroke-linecap="round"/><path d="M-4.2 -1.2 l1.6 -2 l1.6 2 z M.9 -1.2 l1.6 -2 l1.6 2 z M-3.6 1.6 q3.6 2.6 7.2 0 l-1.2 1.7 q-2.4 1 -4.8 0 z" fill="${fc}"/>`;

Object.assign(PurdySkyCard.prototype, {
  /* The clock the sky reads. `_skAt` is a pin for dev/shoot only: a season
     is unphotographable eleven months of the year. */
  _skClock(now) {
    return this._skAt ? new Date(this._skAt) : now;
  },

  /* The period from sun.sun, for the BAND only (and the dark test when HA
     has no location). sun.sun publishes only the NEXT rise and set, so their
     clock times are laid onto the local date. */
  _skSunFrame(now) {
    const s = this._hass && this._hass.states["sun.sun"];
    if (!s) return null;
    const nr = new Date(s.attributes.next_rising), ns = new Date(s.attributes.next_setting);
    if (!Number.isFinite(nr.getTime()) || !Number.isFinite(ns.getTime())) return null;
    const at = (src, dayOff) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOff, src.getHours(), src.getMinutes(), src.getSeconds()).getTime();
    const t = now.getTime();
    const rise = at(nr, 0), set = at(ns, 0);
    let F;
    if (t < rise) F = { night: true, a: at(ns, -1), b: rise };
    else if (t < set) F = { night: false, a: rise, b: set };
    else F = { night: true, a: set, b: at(nr, 1) };
    F.f = skClamp((t - F.a) / (F.b - F.a));
    F.t = t;
    return F;
  },

  /* dawn / day / dusk / night from the sun, falling back to the hour bands
     without sun.sun. */
  _skBand(now) {
    const F = this._skSunFrame(now);
    if (!F) return this._skyBand(now.getHours()).replace("sky-", "");
    const M = 6e4;
    if (!F.night) return F.t < F.a + 60 * M ? "dawn" : F.t > F.b - 45 * M ? "dusk" : "day";
    return F.t < F.a + 80 * M ? "dusk" : F.t > F.b - 45 * M ? "dawn" : "night";
  },

  /* The lake's frame: the half-day we are in, from the COMPUTED sunrise and
     sunset (so the sun's track meets the shore at the labelled times), the
     two altitudes now, and moonrise if it falls inside the period. Null
     without a location, or in a polar day. Cached per minute — the hero
     renders on every state change, not only on the tick. */
  _skLakeFrame(now) {
    const cf = this._hass && this._hass.config;
    if (!cf || cf.latitude == null || cf.longitude == null) return null;
    const lat = Number(cf.latitude), lng = Number(cf.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const t = now.getTime(), key = `${Math.floor(t / 6e4)}|${lat}|${lng}`;
    if (this._skLakeK === key) return this._skLakeF;
    const H = 30 * 36e5;
    let a = null, b = null;
    for (const e of skCross("sun", t - H, t + H, -0.833, lat, lng)) { if (e.ms <= t) a = e; else if (!b) b = e; }
    let F = null;
    if (a && b) {
      const rise = skCross("moon", t, b.ms, 0.133, lat, lng).find((e) => e.up);
      F = { a: a.ms, b: b.ms, night: b.up, t, f: skClamp((t - a.ms) / (b.ms - a.ms)), lat, lng,
        sun: skAstro(t, "sun", lat, lng), moon: skAstro(t, "moon", lat, lng), rise: rise ? rise.ms : null };
    }
    this._skLakeK = key; this._skLakeF = F;
    return F;
  },

  /* A body's altitude where HA says the house is; null without a location. */
  _skAlt(ms, body) {
    const cf = this._hass && this._hass.config;
    return cf && cf.latitude != null && cf.longitude != null ? skAstro(ms, body, Number(cf.latitude), Number(cf.longitude)) : null;
  },

  _skSeasonsOn() {
    return (this._config.sky || {}).seasons !== false;
  },

  /* The hero's greeting: the holiday's word on the day, else the clock's. */
  _skGreeting(now) {
    return (this._skSeasonsOn() && skHoliday(this._skClock(now))) || this._greeting();
  },

  _skTreeLit() {
    const id = (this._config.sky || {}).tree;
    const s = id && this._hass && this._hass.states[id];
    return !(s && s.state === "off");
  },

  _skSnowing() {
    const st = pcState(this._hass, this._config.weather);
    return /^(snowy|snowy-rainy)$/.test(String(st || ""));
  },

  /* Dark is the sun under the horizon — computed where HA knows where it is,
     else sun.sun's period, else the hour. */
  _skSunDown(now) {
    const L = this._skLakeFrame(now);
    if (L) return L.sun < -0.833;
    const F = this._skSunFrame(now);
    return F ? F.night : (now.getHours() >= 18 || now.getHours() < 6);
  },

  _skSeason(now) {
    if (!this._skSeasonsOn()) return { leaves: false, halloween: false, christmas: false, santa: false, fireworks: "" };
    return skSeason(now, this._skSunDown(now));
  },

  /* A moon glyph: the dark disc faintly, the lit part from the real phase. */
  _skMoonSvg(now, tint) {
    const p = skMoonPhase(now.getTime());
    const lit = tint === "harvest" ? "#FFB066" : "#EEF2FF";
    return `<svg viewBox="-10 -10 20 20"><circle r="9" class="sk-moondk"/><path d="${skMoonPath(p, 9)}" fill="${lit}"/></svg>`;
  },

  /* Santa's moon is the real moon, drawn big — only while it is up. */
  _skBigMoon(F, S) {
    return !!(F && S.santa && F.moon > 0);
  },

  /* What MOVES on the tick: the tracks, the markers, moonrise, the labels.
     Nothing in here animates. Lives inside .sk-sky. */
  _skLake(now) {
    const F = this._skLakeFrame(now);
    if (!F) return "";
    const S = this._skSeason(now);
    const big = this._skBigMoon(F, S), hv = S.halloween;
    const X = (ms) => 37.5 + (ms - F.a) / (F.b - F.a) * 925;
    const pc = (x) => (x / 10).toFixed(2) + "%";
    const top = (alt) => `calc(var(--lk-hz) * ${(1 - alt / 90).toFixed(4)})`;
    const path = (body, t0, t1, n) => {
      let d = "";
      for (let i = 0; i <= n; i++) {
        const t = t0 + (t1 - t0) * i / n;
        d += (i ? "L" : "M") + X(t).toFixed(1) + " " + (90 - skAstro(t, body, F.lat, F.lng)).toFixed(1);
      }
      return d;
    };
    const n1 = Math.max(2, Math.round(F.f * 96)), n2 = Math.max(2, 96 - n1);
    const nx = X(F.t);
    const glow = skClamp(1 - Math.abs(F.sun) / 12) * 0.85;
    const gx = F.night ? (F.t - F.a < F.b - F.t ? 37.5 : 962.5) : nx;
    const clk = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "");
    const left = Math.max(0, Math.round((F.b - F.t) / 6e4));
    const tint = hv ? "harvest" : "";
    let marks = "";
    if (F.sun > -1) marks += `<span class="sk-sun" style="left:${pc(nx)};top:${top(F.sun)}"></span>`;
    if (F.moon > -1 && !big) marks += `<span class="sk-moon${F.night ? "" : " day"}" style="left:${pc(nx)};top:${top(F.moon)}">${this._skMoonSvg(new Date(F.t), tint)}</span>`;
    if (F.rise != null) {
      const rx = pc(X(F.rise));
      marks += `<span class="sk-moon rise" style="left:${rx};top:var(--lk-hz)">${this._skMoonSvg(new Date(F.rise), tint)}</span><span class="lk-rl" style="left:${rx}">${clk(F.rise)}</span>`;
    }
    const lab = (side, ms, glyph, n) => `<span class="sk-st ${side}">${side === "r" ? `${n ? `<span class="sk-stn">${n}</span>` : ""}<b>${clk(ms)}</b>` : ""}<svg viewBox="0 0 16 12"><path d="${glyph}"/></svg>${side === "l" ? `<b>${clk(ms)}</b>` : ""}</span>`;
    return `<div class="sk-lake${F.night ? " night" : ""}${hv ? " hv" : ""}" aria-hidden="true">
        <svg class="lk-trk" viewBox="0 0 1000 90" preserveAspectRatio="none">
          <defs>
            <linearGradient id="lk-gs" gradientUnits="userSpaceOnUse" x1="37.5" y1="0" x2="${Math.max(38.5, nx).toFixed(1)}" y2="0"><stop offset="0" stop-color="#FF7A45"/><stop offset="1" stop-color="#FFD36E"/></linearGradient>
            <radialGradient id="lk-hzg"><stop offset="0" stop-color="#FFB070" stop-opacity=".9"/><stop offset="1" stop-color="#FF8A4C" stop-opacity="0"/></radialGradient>
          </defs>
          ${glow > 0.01 ? `<ellipse cx="${gx.toFixed(1)}" cy="90" rx="265" ry="30" fill="url(#lk-hzg)" opacity="${glow.toFixed(2)}"/>` : ""}
          <path d="${path("moon", F.t, F.b, n2)}" class="lk-ma"/>
          <path d="${path("moon", F.a, F.t, n1)}" class="lk-md" opacity="${F.night ? 1 : 0.4}"/>
          ${F.night ? "" : `<path d="${path("sun", F.t, F.b, n2)}" class="lk-sa"/><path d="${path("sun", F.a, F.t, n1)}" class="lk-sd" stroke="url(#lk-gs)"/>`}
        </svg>
        ${marks}
        ${lab("l", F.a, F.night ? SK_DN : SK_UP, "")}${lab("r", F.b, F.night ? SK_UP : SK_DN, `in ${psHM(left)}`)}
      </div>`;
  },

  /* Where the two moving-and-animating things go, written onto #sk-hero as
     CSS variables so the fx string does not change on the tick. */
  _skLakeVars(now) {
    const F = this._skLakeFrame(now);
    if (!F) return {};
    return {
      "--lk-bx": ((37.5 + F.f * 925) / 10).toFixed(2) + "%",
      /* A bare fraction: --lk-hz is defined below #sk-hero, so a calc()
         written here would resolve against nothing. */
      "--lk-mt": (1 - F.moon / 90).toFixed(4),
    };
  },

  _skPaintLake(now) {
    const root = this.shadowRoot;
    const hero = root && root.getElementById && root.getElementById("sk-hero");
    if (!hero || !hero.style || typeof hero.style.setProperty !== "function") return;
    const v = this._skLakeVars(this._skClock(now));
    for (const k of ["--lk-bx", "--lk-mt"]) {
      const val = v[k] || "";
      if (hero.style.getPropertyValue(k) === val) continue;
      if (val) hero.style.setProperty(k, val); else hero.style.removeProperty(k);
    }
  },

  /* What ANIMATES and does not move: the shore, the water, the dock and every
     season. MUST NOT carry anything that changes on the clock's tick — see
     the header. */
  _skFx(now) {
    const F = this._skLakeFrame(now);
    const on = this._skSeasonsOn();
    const S = this._skSeason(now);
    const snow = on && this._skSnowing();
    const dark = this._skSunDown(now);
    const lit = F ? F.sun < 2 : dark;
    const big = this._skBigMoon(F, S);
    const body = !F ? "" : F.sun > -0.833 ? "sun" : F.moon > 0 ? (big ? "big" : S.halloween ? "hv" : "moon") : "";
    const dk = skDock(now, on), pal = SK_DOCKPAL[dk.pal];
    const out = [];
    let sky = "", water = "";
    if (S.fireworks) {
      let rays = "", sparks = "";
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        rays += `M${(c * 9).toFixed(1)} ${(s * 9).toFixed(1)} L${(c * 34).toFixed(1)} ${(s * 34).toFixed(1)} `;
        sparks += `M${(c * 42).toFixed(1)} ${(s * 42).toFixed(1)} L${(c * 43).toFixed(1)} ${(s * 43).toFixed(1)} `;
      }
      const cols = S.fireworks === "gold" ? [["#FFD43B", "#FFF3BF"], ["#FFE8A3", "#FFFFFF"], ["#FAB005", "#FFEC99"], ["#FFD43B", "#FFFFFF"]]
        : [["#FF6B6B", "#FFC9C9"], ["#F8F9FA", "#FFFFFF"], ["#74C0FC", "#D0EBFF"], ["#FF6B6B", "#FFFFFF"]];
      const FW = [[52, 70, 0.6, 0], [69, 44, 0.45, 1], [36, 40, 0.5, 2], [84, 63, 0.52, 1.5]];
      const burst = (i) => `<svg class="sk-burst" viewBox="-52 -52 104 104" style="animation-delay:${FW[i][3]}s"><path d="${rays}" stroke="${cols[i][0]}"/><path d="${sparks}" stroke="${cols[i][1]}" class="sp"/></svg>`;
      /* In the sky behind the shore, and again upside down in the water. */
      sky = FW.map(([x, h, k], i) => `<div class="lk-fw" style="left:${x}%;top:calc(var(--lk-hz) - ${h}px);transform:scale(${k})">${burst(i)}</div>`).join("");
      water += FW.map(([x, h, k], i) => `<div class="lk-fw r" style="left:${x}%;top:${(h * 0.55).toFixed(1)}px;transform:scale(${k},${(-k * 0.55).toFixed(3)})">${burst(i)}</div>`).join("");
    }
    water += `<svg viewBox="0 0 1000 80" preserveAspectRatio="none"><path d="${SK_RIPPLE}" class="lk-rip"/></svg>`;
    if (body) {
      const [ra, rb] = skRefPaths(body === "big" ? 1.9 : 1);
      water += `<div class="lk-ref ${body}"><svg viewBox="-30 0 60 52"><path d="${ra}" class="a"/><path d="${rb}" class="b"/></svg></div>`;
    }
    if (S.leaves && !snow) {
      const LEAF = ["#E8590C", "#F08C00", "#C2410C", "#FAB005", "#A9480F"];
      water += [[6.3, 13, 20], [23.4, 29, 70], [36.9, 11, 140], [49.7, 36, 200], [15, 41, 260], [59.4, 18, 310]].map(([x, y, r], i) =>
        `<i class="lk-float" style="left:${x}%;top:${y}px;background:${LEAF[i % 5]};--r:${r}deg;animation-delay:-${(i * 1.1).toFixed(1)}s"></i>`).join("");
    }
    const ridge = `<svg class="lk-ridge" viewBox="0 0 1000 25" preserveAspectRatio="none"><path d="${SK_RIDGE} L1000 25 L0 25 Z" class="rg"/>${snow ? `<path d="${SK_RIDGE}" class="sn"/>` : ""}</svg>`;
    out.push(`<div class="lk-back sky-${this._skBand(now)}">${sky}${ridge}<div class="lk-water">${water}</div></div>`);

    if (S.halloween) {
      const bat = `<svg viewBox="0 0 24 10"><path d="M12 9 L11 8 L9 6 L7 8 L5 6 L3 7 L0 3 L5 2.6 L9 3.6 L11 4 L11.3 2.4 L12 3.4 L12.7 2.4 L13 4 L15 3.6 L19 2.6 L24 3 L21 7 L19 6 L17 8 L15 6 L13 8 Z"/></svg>`;
      out.push([[76, 24, 32, 0, 14], [86, 36, 24, 3, 17], [66, 40, 20, 6, 12], [54, 20, 26, 2, 19], [90, 18, 18, 9, 15]].map(([x, y, w, dl, d]) =>
        `<div class="sk-bat" style="left:${x}%;top:${y}%;width:${w}px;animation-delay:-${dl}s;animation-duration:${d}s">${bat}</div>`).join(""));
    }

    const front = [];
    if (big) {
      front.push(`<div class="lk-big"><svg viewBox="-66 -46 132 92"><defs><radialGradient id="lk-bm" cx="38%" cy="35%"><stop offset="0" stop-color="#FFFDF2"/><stop offset=".6" stop-color="#F1EACC"/><stop offset="1" stop-color="#D9CDA4"/></radialGradient></defs>
          <circle r="44" fill="rgba(255,240,200,.08)"/><circle r="31" fill="rgba(255,248,220,.07)"/><circle r="24" fill="url(#lk-bm)"/>
          <circle cx="-7" cy="-4" r="4.5" fill="rgba(120,100,60,.1)"/><circle cx="6" cy="-10" r="3" fill="rgba(120,100,60,.1)"/><circle cx="5" cy="7" r="5.5" fill="rgba(120,100,60,.1)"/>
          <g class="lk-bob"><g class="lk-sleigh" transform="translate(-62 -1) scale(.95)">${SK_SLEIGH}</g></g></svg></div>`);
    }
    const tw = [0, 1, 2, 3, 4];
    const pumpkins = !dk.pumpkins ? "" : [[505, 178, 1, 0], [588, 179, 0.85, -0.6]].map(([x, y, k, dl]) =>
      `<g transform="translate(${x} ${y})${k !== 1 ? ` scale(${k})` : ""}">${lit ? `<circle r="13" fill="rgba(255,150,50,.32)" class="lk-flick" style="animation-delay:${dl}s"/>` : ""}${SK_PUMPKIN(lit ? "#FFE066" : "#5A2A0A")}</g>`).join("");
    const treeLit = this._skTreeLit();
    const tree = !S.christmas ? "" : `<g transform="translate(440 140) scale(.64)" class="lk-tree${treeLit ? "" : " off"}">
          <circle cx="23" cy="7" r="9" class="tgl"/><rect x="20" y="62" width="6" height="8" rx="1" fill="#5A3A22"/>
          <path d="M23 10 L9 30 L16 30 L5 46 L13 46 L1 63 L45 63 L33 46 L41 46 L30 30 L37 30 Z" fill="#1E5A3C"/>
          <path d="M23 10 L23 63 L45 63 L33 46 L41 46 L30 30 L37 30 Z" fill="#000" fill-opacity=".18"/>
          ${snow ? `<path d="M8 47 Q23 42 38 47 M4 63 Q23 57 44 63 M13 31 Q23 27 33 31" class="tsn"/>` : ""}
          <path d="M23 1.5 L24.6 5.4 L28.8 5.6 L25.5 8.2 L26.7 12.2 L23 9.9 L19.3 12.2 L20.5 8.2 L17.2 5.6 L21.4 5.4 Z" class="tst"/>
          <g filter="url(#lk-glow)">${SK_TREEB.map((d, i) => `<path d="${d}" fill="${SK_DOCKPAL.xmas[i]}" class="tb lk-tw${[1, 3, 0, 4, 2][i]}"/>`).join("")}</g></g>`;
    front.push(`<svg class="lk-dock${lit ? "" : " off"}" viewBox="0 0 212 82"><defs>
        <filter id="lk-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <filter id="lk-blur"><feGaussianBlur stdDeviation="1.6"/></filter></defs>
      <g transform="translate(-428 -140)">
        <g class="rf" filter="url(#lk-blur)">${SK_DOCK.r.map((d, i) => `<path d="${d}" fill="${pal[i]}"/>`).join("")}${
          dk.pumpkins && lit ? `<ellipse cx="505" cy="202" rx="8" ry="6" fill="#FF922B"/><ellipse cx="588" cy="202" rx="8" ry="6" fill="#FF922B"/>` : ""}</g>
        <path d="M428 184 L640 184 L640 190 L428 190 Z" fill="#1A1410"/>
        ${snow ? `<path d="M428 184 L640 184 L640 186 L428 186 Z" class="sn"/>` : ""}
        <path d="M436 190v24M478 190v22M520 190v26M562 190v22M604 190v26" stroke="#120E0B" stroke-width="4"/>
        <path d="M486 184V146M552 184V146M618 184V146" stroke="#2A211A" stroke-width="2.4"/>
        ${snow ? `<path d="M484 146h4M550 146h4M616 146h4" class="snc"/>` : ""}
        <path d="M486 147 Q519 166 552 147 Q585 166 618 147 Q630 154 640 152" fill="none" stroke="#24473A" stroke-width="1.3"/>
        ${dk.bunting ? `<path d="${SK_DOCK.bn[0]}" fill="#E03131"/><path d="${SK_DOCK.bn[1]}" fill="#F8F9FA"/><path d="${SK_DOCK.bn[2]}" fill="#1C7ED6"/>` : ""}
        <g filter="url(#lk-glow)">${tw.map((i) => `<path d="${SK_DOCK.b[i]}" fill="${pal[i]}" class="eb lk-tw${i}"/>`).join("")}</g>
        ${pumpkins}${tree}
      </g></svg>`);
    out.push(`<div class="lk-front">${front.join("")}</div>`);

    if (S.leaves && !snow) {
      const LEAF = ["#E8590C", "#F08C00", "#C2410C", "#FAB005", "#A9480F"];
      out.push(Array.from({ length: 12 }, (_, i) => {
        const s = 9 + (i % 3) * 2;
        return `<i class="sk-leaf" style="left:${(i * 16) % 97}%;width:${s}px;height:${s}px;background:${LEAF[i % 5]};animation-duration:${(10 + (i % 4) * 2.2).toFixed(1)}s;animation-delay:-${((i * 1.7) % 12).toFixed(2)}s;--dx:${i % 2 ? 28 : -24}px"></i>`;
      }).join(""));
    }
    if (snow) {
      out.push(Array.from({ length: 42 }, (_, i) => {
        const s = 2 + (i % 3);
        return `<i class="sk-flake" style="left:${((i * 12.1) % 100).toFixed(1)}%;width:${s}px;height:${s}px;opacity:${(.45 + (i % 4) * .14).toFixed(2)};animation-duration:${(7 + (i % 5) * 1.4).toFixed(1)}s;animation-delay:-${((i * .83) % 10).toFixed(2)}s;--dx:${i % 2 ? 16 : -14}px"></i>`;
      }).join(""));
    }
    return out.join("");
  },
});

const SK_SKY_STYLES = `
      /* ---- Lakeshore (v1.123.0) ----
         The lake box sits on the hero's foot: --lk-hz is the far shore's
         waterline from the box's top, and the first card rides up over the
         bottom of the water. --lk-s scales the dock. */
      .sk-heroslot { display: contents; }
      .sk-sky, .sk-fx { --lk-s: .72; --lk-h: 150px; --lk-hz: 78px; }
      :host([data-sk-w~="tab"]) .sk-sky, :host([data-sk-w~="tab"]) .sk-fx { --lk-s: .85; --lk-h: 172px; --lk-hz: 92px; }
      :host([data-sk-w~="desk"]) .sk-sky, :host([data-sk-w~="desk"]) .sk-fx { --lk-s: 1; --lk-h: 190px; --lk-hz: 100px; }
      .sk-lake, .lk-back, .lk-front { position: absolute; left: 0; right: 0; bottom: 0; height: var(--lk-h); pointer-events: none; }
      /* sky < tracks < shore and water < markers < dock and seasons < text.
         Neither .sk-sky nor .sk-fx is a stacking context, so these compare. */
      .lk-trk { position: absolute; left: 0; top: 0; width: 100%; height: var(--lk-hz); z-index: 0; overflow: hidden; }
      .lk-back { z-index: 0; }
      .sk-lake > span { z-index: 1; }
      .lk-front, .sk-fx > .sk-bat, .sk-fx > .sk-leaf, .sk-fx > .sk-flake { z-index: 1; }
      .lk-trk path { fill: none; stroke-linecap: round; vector-effect: non-scaling-stroke; }
      .lk-sd { stroke-width: 2.6; }
      .lk-sa { stroke: #FFB347; stroke-opacity: .6; stroke-width: 1.6; stroke-dasharray: 2 5; }
      .lk-md { stroke: #C9D3FF; stroke-width: 2.4; }
      .lk-ma { stroke: #CDD6FF; stroke-opacity: .5; stroke-width: 1.6; stroke-dasharray: 2 5; }
      :host([data-sk-theme="light"]) .sk-sky:not(.sky-night) .lk-md { stroke: #6F7FBF; }
      :host([data-sk-theme="light"]) .sk-sky:not(.sky-night) .lk-ma { stroke: #5E6CA8; }
      .sk-lake.hv .lk-md, .sk-lake.hv .lk-ma { stroke: #FFB066; }
      .sk-sun { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: #FFB347;
                box-shadow: 0 0 0 10px rgba(255,200,120,.28), 0 0 30px 10px rgba(255,190,100,.35); }
      .sk-moon { position: absolute; width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%;
                 box-shadow: 0 0 0 7px rgba(200,212,255,.10), 0 0 22px 6px rgba(190,205,255,.32); }
      .sk-lake.hv .sk-moon { box-shadow: 0 0 0 7px rgba(255,150,60,.16), 0 0 22px 6px rgba(255,150,60,.3); }
      .sk-moon svg { display: block; width: 100%; height: 100%; overflow: visible; }
      .sk-moon .sk-moondk { fill: rgba(12,18,34,.85); stroke: rgba(230,236,255,.35); stroke-width: .8; }
      .sk-moon.day { opacity: .7; }
      .sk-moon.rise { opacity: .85; box-shadow: none; }
      .lk-rl { position: absolute; top: calc(var(--lk-hz) - 28px); transform: translateX(-50%); font-size: var(--pc-fs-micro); font-weight: 650;
               color: var(--si2); font-variant-numeric: tabular-nums; }
      /* The end labels float on the water, on glass, left of the dock. */
      .sk-st { position: absolute; top: calc(var(--lk-hz) + 8px); display: flex; align-items: center; gap: 5px; padding: 2px 7px; border-radius: 999px;
               font-size: var(--pc-fs-xs); font-weight: 650; color: var(--ps-muted); font-variant-numeric: tabular-nums;
               background: color-mix(in srgb, var(--sk-card) 78%, transparent); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
      .sk-st.l { left: 10px; } .sk-st.r { right: calc(212px * var(--lk-s) + 6px); }
      .sk-st svg { position: static; width: 16px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
      .sk-stn { font-weight: 600; color: var(--ps-text); margin-right: 3px; }

      /* ---- the shore and the water: colour follows the band and the theme ---- */
      .lk-back { --lk-rg: #0A1024; --lk-w: #0B1124; }
      :host([data-sk-theme="dark"]) .lk-back.sky-day   { --lk-rg: #10243D; --lk-w: #17304F; }
      :host([data-sk-theme="dark"]) .lk-back.sky-dawn  { --lk-rg: #1A1730; --lk-w: #2A2338; }
      :host([data-sk-theme="dark"]) .lk-back.sky-dusk  { --lk-rg: #150F2C; --lk-w: #2A1D38; }
      :host([data-sk-theme="dark"]) .lk-back.sky-night { --lk-rg: #050812; --lk-w: #0B1124; }
      :host([data-sk-theme="light"]) .lk-back.sky-day   { --lk-rg: #7A93B4; --lk-w: #8DB0D8; }
      :host([data-sk-theme="light"]) .lk-back.sky-dawn  { --lk-rg: #8A89AB; --lk-w: #B4B9D6; }
      :host([data-sk-theme="light"]) .lk-back.sky-dusk  { --lk-rg: #6D6294; --lk-w: #A396C2; }
      :host([data-sk-theme="light"]) .lk-back.sky-night { --lk-rg: #161D3A; --lk-w: #3A4470; }
      .lk-ridge { position: absolute; left: 0; width: 100%; top: calc(var(--lk-hz) - 25px * var(--lk-s)); height: calc(25px * var(--lk-s) + 1px); }
      .lk-ridge .rg { fill: var(--lk-rg); }
      .lk-ridge .sn { fill: none; stroke: #EEF3FB; stroke-width: 2.2; stroke-linecap: round; vector-effect: non-scaling-stroke; }
      .lk-water { position: absolute; left: 0; right: 0; top: var(--lk-hz); bottom: 0; background: linear-gradient(180deg, var(--lk-w), var(--sk-bg)); }
      .lk-water > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
      .lk-rip { fill: none; stroke: rgba(200,212,255,.08); stroke-width: 1; stroke-linecap: round; vector-effect: non-scaling-stroke; }
      :host([data-sk-theme="light"]) .lk-back:not(.sky-night) .lk-rip { stroke: rgba(255,255,255,.32); }
      .lk-ref { position: absolute; left: var(--lk-bx, -99px); top: 2px; width: 60px; height: 52px; margin-left: -30px; filter: blur(.6px); }
      .lk-ref svg { width: 100%; height: 100%; overflow: visible; }
      .lk-ref path { fill: none; stroke-linecap: round; }
      .lk-ref .a { stroke-width: 2; opacity: .85; animation: lk-shim 3.2s ease-in-out infinite; }
      .lk-ref .b { stroke-width: 1.2; opacity: .5; animation: lk-shim 2.4s ease-in-out -1s infinite; }
      .lk-ref.sun path { stroke: #FFC46E; } .lk-ref.moon path { stroke: #DDE4FF; } .lk-ref.hv path { stroke: #FFB066; } .lk-ref.big path { stroke: #FFF6DA; }
      @keyframes lk-shim { 0%, 100% { transform: translateX(0); } 50% { transform: translateX(3px); } }
      .lk-float { position: absolute; width: 9px; height: 9px; border-radius: 0 80% 0 80%; opacity: .8; animation: lk-float 6s ease-in-out infinite; }
      @keyframes lk-float { 0%, 100% { transform: translate(0, 0) rotate(var(--r)); } 50% { transform: translate(6px, 1.5px) rotate(calc(var(--r) + 12deg)); } }
      .lk-fw { position: absolute; width: 0; height: 0; }
      .lk-fw.r { opacity: .32; filter: blur(1.6px); }

      /* ---- the dock ---- */
      .lk-dock { position: absolute; right: 0; top: calc(var(--lk-hz) - 10px * var(--lk-s)); width: calc(212px * var(--lk-s)); height: calc(82px * var(--lk-s)); overflow: visible; }
      .lk-dock .rf { opacity: .4; } .lk-dock.off .rf { opacity: 0; }
      .lk-dock.off .eb { fill: #4A5163; animation: none; }
      .lk-dock .sn { fill: #EEF3FB; }
      .lk-dock .snc { stroke: #EEF3FB; stroke-width: 2.4; stroke-linecap: round; }
      .lk-tree .tst { fill: #FFD43B; } .lk-tree .tgl { fill: #FFE066; fill-opacity: .3; }
      .lk-tree .tsn { fill: none; stroke: #F4F8FF; stroke-opacity: .75; stroke-width: 2.4; stroke-linecap: round; }
      .lk-tree.off .tb { fill: #34443C; animation: none; } .lk-tree.off .tst { fill: #7D7B66; } .lk-tree.off .tgl { fill-opacity: 0; }
      @keyframes lk-tw { 0%, 100% { opacity: 1; } 50% { opacity: .4; } }
      .lk-tw0 { animation: lk-tw 2.1s ease-in-out infinite; } .lk-tw1 { animation: lk-tw 2.6s ease-in-out -.5s infinite; }
      .lk-tw2 { animation: lk-tw 1.8s ease-in-out -1.1s infinite; } .lk-tw3 { animation: lk-tw 2.4s ease-in-out -.8s infinite; }
      .lk-tw4 { animation: lk-tw 2s ease-in-out -1.5s infinite; }
      .lk-flick { animation: lk-flick 1.3s ease-in-out infinite; }
      @keyframes lk-flick { 0%, 100% { opacity: .9; } 30% { opacity: .55; } 60% { opacity: 1; } 80% { opacity: .7; } }
      /* Santa's moon: the real one, big, wherever it really is. */
      .lk-big { position: absolute; left: var(--lk-bx, -99px); top: calc(var(--lk-hz) * var(--lk-mt, -9)); width: calc(132px * var(--lk-s)); height: calc(92px * var(--lk-s)); transform: translate(-50%, -50%); }
      .lk-big svg { width: 100%; height: 100%; overflow: visible; }
      .lk-sleigh { fill: #0B1022; stroke: #0B1022; stroke-linecap: round; stroke-linejoin: round; }
      .lk-sleigh .ln { fill: none; stroke-width: .9; } .lk-sleigh .ln.thin { stroke-width: .5; }
      .lk-bob { animation: lk-bob 5s ease-in-out infinite; }
      @keyframes lk-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }

      /* ---- the seasons ---- */
      .sk-fx { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
      .sk-fx:empty { display: none; }
      .sk-flake { position: absolute; top: 0; border-radius: 50%; background: #fff; box-shadow: 0 0 4px rgba(255,255,255,.6); animation: sk-fall 9s linear infinite; }
      @keyframes sk-fall { 0% { transform: translate(0, -20px); } 50% { transform: translate(var(--dx), 220px); } 100% { transform: translate(0, 480px); } }
      .sk-leaf { position: absolute; top: 0; border-radius: 0 80% 0 80%; opacity: .9; animation: sk-leaf 12s linear infinite; }
      @keyframes sk-leaf { 0% { transform: translate(0, -20px) rotate(0deg); } 25% { transform: translate(var(--dx), 110px) rotate(90deg); }
        50% { transform: translate(0, 230px) rotate(200deg); } 75% { transform: translate(calc(var(--dx) * -1), 350px) rotate(280deg); } 100% { transform: translate(0, 480px) rotate(360deg); } }
      .sk-bat { position: absolute; animation: sk-batfly 14s linear infinite; }
      .sk-bat svg { display: block; width: 100%; fill: #1A0F1F; filter: drop-shadow(0 0 2px rgba(255,150,70,.9)) drop-shadow(0 0 6px rgba(255,120,40,.45)); transform-origin: 50% 40%; animation: sk-flap .3s ease-in-out infinite alternate; }
      @keyframes sk-flap { from { transform: scaleY(1); } to { transform: scaleY(-.45); } }
      @keyframes sk-batfly { 0% { transform: translate(0, 0); } 25% { transform: translate(-40px, -12px); } 50% { transform: translate(-92px, 6px); } 75% { transform: translate(-40px, 14px); } 100% { transform: translate(0, 0); } }
      .sk-burst { position: absolute; width: 104px; height: 104px; margin: -52px 0 0 -52px; opacity: 0; animation: sk-burst 3s ease-out infinite; }
      .sk-burst path { fill: none; stroke-width: 2.2; stroke-linecap: round; } .sk-burst path.sp { stroke-width: 2.6; }
      @keyframes sk-burst { 0% { transform: scale(.12); opacity: 0; } 8% { opacity: 1; } 55% { transform: scale(1); opacity: .9; } 100% { transform: scale(1.1) translateY(10px); opacity: 0; } }
      @media (prefers-reduced-motion: reduce) {
        .sk-fx *, .sk-fx { animation: none !important; }
        .sk-flake, .sk-leaf { display: none; }
        .sk-burst { opacity: .9; }
      }
`;
