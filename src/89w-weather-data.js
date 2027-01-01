/* ============================================================================
 * purdy-weather-card — the forecast itself (v1.146.0)
 *
 * SEVEN SOURCES, ONE ANSWER. Six numerical models through Open-Meteo plus the
 * National Weather Service's own hourly forecast. The number drawn is their
 * average; how far they disagree is drawn round it, because "0.4 inches" and
 * "somewhere between nothing and an inch" are different afternoons.
 *
 * The rules (what counts as rain, when a day's total is worth saying) are the
 * widgets' rules, so the phone's home screen and this app never argue.
 *
 * NOTHING HERE KNOWS WHERE THE HOUSE IS. Places come from hass.config and from
 * the card's config; the repo is public.
 * ==========================================================================*/

const WX_MODELS = ["ecmwf_ifs025", "gfs_seamless", "icon_seamless", "gem_seamless", "ukmo_seamless", "ncep_nbm_conus"];
const WX_NAMES = { ecmwf_ifs025: "Europe", gfs_seamless: "US", icon_seamless: "Germany", gem_seamless: "Canada", ukmo_seamless: "UK", ncep_nbm_conus: "US blend", nws: "NWS" };
const WX_HEAT = [[15, 74, 88, 200], [32, 62, 134, 232], [45, 52, 178, 214], [57, 76, 184, 122], [68, 226, 184, 40], [79, 240, 138, 36], [92, 222, 70, 52]];

function wxHeat(f) {
  if (f == null || !Number.isFinite(f)) return "var(--wx-dim)";
  const S = WX_HEAT, n = S.length;
  if (f <= S[0][0]) return `rgb(${S[0].slice(1).join(",")})`;
  if (f >= S[n - 1][0]) return `rgb(${S[n - 1].slice(1).join(",")})`;
  const i = S.findIndex((s) => f < s[0]), a = S[i - 1], b = S[i], k = (f - a[0]) / (b[0] - a[0]);
  return `rgb(${[1, 2, 3].map((j) => Math.round(a[j] + (b[j] - a[j]) * k)).join(",")})`;
}

function wxKind(c) {
  if (c == null) return null;
  if (c <= 1) return "clear";
  if (c === 2) return "partly";
  if (c === 3) return "cloud";
  if (c <= 48) return "fog";
  if (c <= 57) return "drizzle";
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "snow";
  if (c >= 95) return "storm";
  return "rain";
}
const WX_WORD = { clear: "Clear", partly: "Partly cloudy", cloud: "Cloudy", fog: "Fog", drizzle: "Drizzle", rain: "Rain", snow: "Snow", storm: "Storms" };
/* "Clear" is a night word. */
const wxWord = (kind, day) => (kind === "clear" && day ? "Sunny" : WX_WORD[kind] || "");

const wxMean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const wxNum = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/* Raw answers in, one forecast out. `B` and `N` may be null: a source that
   did not answer is left out of the average and out of the count, never
   averaged in as nothing. */
/* The commonest sky over the hours still to come, in daylight while any is left. */
function wxRest(hs, now) {
  const left = hs.filter((x) => x.t > now / 1000 - 3600 && x.code != null), lit = left.filter((x) => x.day), by = {};
  (lit.length ? lit : left).forEach((x) => { const k = wxKind(x.code), d = /^(clear|partly|cloud|fog)$/.test(k) ? k : "cloud"; by[d] = (by[d] || 0) + 1; });
  return Object.keys(by).reduce((a, k) => (a == null || by[k] > by[a] ? k : a), null);
}
function wxModel(A, B, N, now, E) {
  if (!A || !A.hourly || !Array.isArray(A.hourly.time)) return null;
  const off = A.utc_offset_seconds || 0;
  const h = A.hourly, b = (B && B.hourly) || {};
  const at = (k, i) => wxNum((h[k] || [])[i]);
  const bi = new Map((b.time || []).map((t, i) => [t, i]));
  const nws = new Map();
  ((N && N.properties && N.properties.periods) || []).forEach((p) => {
    const t = Date.parse(p.startTime) / 1000;
    if (Number.isFinite(t)) nws.set(t, { T: p.temperatureUnit === "C" ? wxNum(p.temperature) * 1.8 + 32 : wxNum(p.temperature), pop: wxNum((p.probabilityOfPrecipitation || {}).value) });
  });
  /* What the ensembles say about snow (snRead), or null when they did not answer. */
  const sn = E ? { storm: E.storm && E.storm.to * 1000 > now ? E.storm : null, days: E.days } : null;
  const H = h.time.map((t, i) => {
    const j = bi.get(t), src = {}, wet = {}, sno = {}, snow = [];
    if (j != null) {
      WX_MODELS.forEach((m) => {
        const T = wxNum((b[`temperature_2m_${m}`] || [])[j]), R = wxNum((b[`precipitation_${m}`] || [])[j]), S = wxNum((b[`snowfall_${m}`] || [])[j]);
        if (T != null) src[m] = T;
        if (R != null) wet[m] = R;
        if (S != null) { snow.push(S); sno[m] = S; }
      });
    }
    const n = nws.get(t);
    if (n && n.T != null) src.nws = n.T;
    const all = Object.values(src).sort((x, y) => x - y);
    const raw = at("temperature_2m", i), T = all.length ? wxMean(all) : raw;
    const cut = all.length >= 5 ? 1 : 0;
    const pops = [at("precipitation_probability", i), n ? n.pop : null].filter((v) => v != null);
    const R = wxMean(Object.values(wet)), app = at("apparent_temperature", i);
    return {
      t, T, src, wet, sno, R, snow: wxMean(snow), pop: pops.length ? Math.round(wxMean(pops)) : null,
      lo: all.length ? all[cut] : T, hi: all.length ? all[all.length - 1 - cut] : T,
      feels: T != null && app != null && raw != null ? T + app - raw : app,
      wind: at("wind_speed_10m", i), gust: at("wind_gusts_10m", i), dir: at("wind_direction_10m", i),
      hum: at("relative_humidity_2m", i), dew: at("dew_point_2m", i), uv: at("uv_index", i), code: at("weather_code", i), day: at("is_day", i) !== 0,
    };
  }).filter((x) => x.T != null);

  const d = A.daily || {}, trim = (list) => {
    const s = list.filter((v) => v != null).sort((x, y) => x - y);
    return s.length < 4 ? null : [s[1], s[s.length - 2]];
  };
  const days = (d.time || []).map((t0, i) => {
    const t1 = (d.time || [])[i + 1] || t0 + 86400;
    const hs = H.filter((x) => x.t >= t0 && x.t < t1);
    if (hs.length < 12) return null;
    const by = {};
    [...WX_MODELS, "nws"].forEach((m) => {
      const ts = hs.map((x) => x.src[m]).filter((v) => v != null), rs = hs.map((x) => x.wet[m]).filter((v) => v != null), ss = hs.map((x) => x.sno[m]).filter((v) => v != null);
      if (ts.length >= 20) by[m] = { hi: Math.max(...ts), lo: Math.min(...ts), rain: rs.length >= 20 ? rs.reduce((x, y) => x + y, 0) : null, snow: ss.length >= 20 ? ss.reduce((x, y) => x + y, 0) : null };
    });
    const S = Object.values(by), rain = hs.some((x) => x.R != null) ? hs.reduce((a, x) => a + (x.R || 0), 0) : null;
    const snow = hs.reduce((a, x) => a + (x.snow || 0), 0), pops = hs.map((x) => x.pop).filter((v) => v != null), pop = pops.length ? Math.max(...pops) : null;
    let kind = wxKind(wxNum((d.weather_code || [])[i]));
    const worth = rain != null && rain >= 0.01 && pop != null && pop >= 20;
    if (!worth && /rain|drizzle|snow|storm/.test(kind || "")) kind = "cloud";
    const snowy = rain != null && snow / 7 > rain * 0.5, sd = snDay(sn, t0);
    /* The picture says what the number says: snow with snow odds, and rain on a
       wet day whose code mentions a few flakes. */
    const held = !!sn && !snLikely(sd) && t0 < now / 1000 + SN_AHEAD;
    if (snLikely(sd)) kind = "snow";
    else if (sd || (held && snowy && kind === "snow")) kind = "flurries";
    else if (kind === "snow" && !snowy) kind = "rain";
    /* Today's dry picture is the rest of today's daylight, not the worst hour
       of a day that is mostly over. */
    if (t0 <= now / 1000 && now / 1000 < t1 && /^(clear|partly|cloud|fog)$/.test(kind || "")) kind = wxRest(hs, now) || kind;
    const uv = hs.map((x) => x.uv).filter((v) => v != null);
    return {
      t: t0, end: t1, hs, by, n: S.length, kind,
      hi: Math.max(...hs.map((x) => x.T)), lo: Math.min(...hs.map((x) => x.T)),
      hiR: trim(S.map((x) => x.hi)), loR: trim(S.map((x) => x.lo)),
      rain, rainR: trim(S.map((x) => x.rain)), snow, pop, snowy, held, sn: sd,
      say: rain != null && pop != null && pop >= 50 && rain >= 0.01 ? "amount" : pop != null && pop >= 20 && worth ? "chance" : null,
      wind: Math.max(...hs.map((x) => (x.gust == null ? -1 : x.gust))), uv: uv.length ? Math.max(...uv) : null,
      rise: wxNum((d.sunrise || [])[i]), set: wxNum((d.sunset || [])[i]),
    };
  }).filter(Boolean);
  const names = new Set();
  H.forEach((x) => Object.keys(x.src).forEach((k) => names.add(k)));
  const c = A.current || {}, near = H.reduce((a, x) => (Math.abs(x.t - now / 1000) < Math.abs(a.t - now / 1000) ? x : a), H[0]);
  return {
    off, H, days, sn, sources: names.size,
    now: { T: near ? near.T : wxNum(c.temperature_2m), feels: near && near.feels != null && near.T != null ? near.feels - near.T : null, kind: wxKind(wxNum(c.weather_code)), day: c.is_day !== 0, h: near },
    soon: ((A.minutely_15 || {}).precipitation || []).map((v, i) => ({ t: A.minutely_15.time[i], v: wxNum(v) })),
  };
}

/* The house's own thermometer and the forecast are different instruments, so the
   big number could stand above the day's high. Lean the next six hours toward
   the reading, fading out, and let today's high and low include it. Returns a
   copy: the model is shared and re-read every tick. */
function wxAnchor(m, T, now) {
  if (!m || T == null) return m;
  const t0 = Math.floor(now / 36e5) * 3600, h0 = m.H.find((x) => x.t === t0);
  if (!h0 || h0.T == null) return m;
  const gap = T - h0.T, by = new Map(), add = (v, d) => (v == null ? v : v + d);
  const H = m.H.map((x) => {
    const k = (x.t - t0) / 3600;
    if (k < 0 || k >= 6) return x;
    const d = gap * (1 - k / 6), y = { ...x, T: x.T + d, hi: add(x.hi, d), lo: add(x.lo, d), feels: add(x.feels, d) };
    by.set(x, y);
    return y;
  });
  const days = m.days.map((d) => {
    if (!d.hs.some((x) => by.has(x))) return d;
    const hs = d.hs.map((x) => by.get(x) || x), ts = hs.map((x) => x.T);
    if (t0 >= d.t && t0 < d.end) ts.push(T);
    return { ...d, hs, hi: Math.max(...ts), lo: Math.min(...ts) };
  });
  return { ...m, H, days, now: { ...m.now, T, h: by.get(m.now.h) || m.now.h } };
}

/* The next stretch of rain: first wet hour, run on while the gaps stay under
   six hours, and not mentioned at all under 0.05 inch. */
function wxRain(m, now) {
  if (!m) return null;
  const n = now / 1000 - 3600, wet = m.H.filter((x) => x.t > n && x.R != null && x.R >= 0.01 && x.pop != null && x.pop >= 25);
  let run = [];
  for (const x of wet) {
    if (run.length && x.t - run[run.length - 1].t >= 6 * 3600) {
      if (run.reduce((a, y) => a + y.R, 0) >= 0.05) break;
      run = [];
    }
    run.push(x);
  }
  const tot = run.reduce((a, y) => a + y.R, 0);
  if (tot < 0.05) return null;
  const snow = run.reduce((a, y) => a + (y.snow || 0), 0);
  return { from: run[0].t, to: run[run.length - 1].t + 3600, tot, snow, snowy: snow / 7 > tot * 0.5, on: run[0].t * 1000 <= now };
}

const wxLocal = (t, off) => new Date((t + off) * 1000);
const WX_DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function wxHour(t, off) {
  const h = wxLocal(t, off).getUTCHours();
  return `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
}
function wxClock(t, off) {
  const d = wxLocal(t, off), h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")}${h < 12 ? "a" : "p"}`;
}
const wxDow = (t, off) => WX_DOW[wxLocal(t, off).getUTCDay()];
/* A weekday names one day only inside a week: nine days out, "Sun" reads as this
   Sunday, so from the sixth day on it is the date. */
const wxWhen = (t, now, off) => (wxSameDay(t, now, off) ? wxHour(t, off)
  : Math.floor((t + off) / 86400) - Math.floor((now + off) / 86400) > 6 ? wxLocal(t, off).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    : `${wxDow(t, off)} ${wxHour(t, off)}`);
const wxSameDay = (a, b, off) => Math.floor((a + off) / 86400) === Math.floor((b + off) / 86400);
const wxSpan = (h) => { const d = h >= 36, n = Math.round(d ? h / 24 : h); return `${n} ${d ? "day" : "hour"}${n === 1 ? "" : "s"}`; };
const wxIn = (v) => (v == null ? "—" : `${v < 0.995 && v >= 0.1 ? v.toFixed(1) : v < 0.1 ? v.toFixed(2) : v.toFixed(1)}″`);

/* What to put on, from what the next twelve hours will feel like while people
   are outdoors. One garment, plus the things you would go back in for. */
function wxWear(m, now) {
  if (!m) return null;
  let hs = m.H.filter((x) => x.t * 1000 > now - 36e5 && x.t * 1000 < now + 14 * 36e5);
  const out = hs.filter((x) => { const h = wxLocal(x.t, m.off).getUTCHours(); return h >= 7 && h < 20; });
  if (out.length >= 3) hs = out;
  const fs = hs.map((x) => (x.feels == null ? x.T : x.feels));
  if (!fs.length) return null;
  const lo = Math.min(...fs), hi = Math.max(...fs), mid = (lo + hi) / 2;
  const top = mid < 36 ? "coat" : mid < 54 ? "jacket" : mid < 67 ? "sweater" : "tee";
  const add = [], R = hs.reduce((a, x) => a + (x.R || 0), 0), pop = Math.max(...hs.map((x) => x.pop || 0));
  if (R >= 0.03 && pop >= 35) add.push(hs.reduce((a, x) => a + (x.snow || 0), 0) / 7 > R * 0.5 ? "boots" : "umbrella");
  if (lo < 34) add.push("hat");
  const uv = Math.max(...hs.map((x) => x.uv || 0));
  if (uv >= 3) add.push("shades");
  return { top, add, lo, hi, layers: hi - lo >= 18 && top !== "tee" };
}
const WX_WEAR = { coat: "Heavy coat", jacket: "Jacket", sweater: "Long sleeves", tee: "T-shirt", umbrella: "umbrella", boots: "boots", hat: "hat", shades: "sunscreen" };

const WX_AQI = [[50, "Good", "#37B36B"], [100, "Fair", "#E2B828"], [150, "Sensitive", "#F08A24"], [200, "Bad", "#DE4634"], [300, "Very bad", "#9B4FC4"], [1e9, "Hazard", "#7A2338"]];
const WX_UV = [[3, "Low", "#37B36B"], [6, "Medium", "#E2B828"], [8, "High", "#F08A24"], [11, "Very high", "#DE4634"], [1e9, "Extreme", "#9B4FC4"]];
/* The word goes by the number that is printed: 2.6 shows as 3, and 3 is Medium. */
const wxBand = (T, v) => T.find((x) => (T === WX_AQI ? v <= x[0] : Math.round(v) < x[0]));
const WX_PTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const wxPt = (d) => (d == null ? "" : WX_PTS[Math.round(d / 45) % 8]);
