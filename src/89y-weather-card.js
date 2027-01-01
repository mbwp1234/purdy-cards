/* ============================================================================
 * purdy-weather-card — the Weather app (v1.146.0)
 *
 *   type: custom:purdy-weather-card
 *   own: { temp: sensor.x, hum: sensor.y }     the house's own thermometer
 *   gauge: { station: ABC, network: XX_ASOS }  an airport's daily rain totals
 *   places: [{ name, latitude, longitude, lake: true }]
 *   lake: { …Skylight's own lake block… }
 *
 * Four pages on the shared house bar: Now, Days, Radar, Lake. Everything is
 * fetched in the browser from public, keyless services; Home Assistant gives
 * only its own thermometer, the lake sensors, and where the person's phone is.
 *
 * A source that fails is left out and the page says how many answered. The
 * last good answer is kept on the device, so opening the app paints at once
 * and an old forecast says how old it is rather than passing for a new one.
 * ==========================================================================*/

const WX_OM = "https://api.open-meteo.com/v1/forecast";
const WX_TABS = [
  { key: "now", label: "Now", icon: "mdi:weather-partly-cloudy" },
  { key: "days", label: "Days", icon: "mdi:calendar-week" },
  { key: "radar", label: "Radar", icon: "mdi:radar" },
  { key: "lake", label: "Lake", icon: "mdi:waves" },
];
const WX_ICO = {
  x: "M6 6l12 12M18 6L6 18", plus: "M12 5v14M5 12h14", minus: "M5 12h14", play: "M8 5l11 7-11 7z", pause: "M8 5v14M16 5v14",
  pin: "M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  warn: "M12 4l9 16H3zM12 10v4M12 17v.5", down: "M6 9l6 6 6-6",
};
const wxIco = (k, c) => `<svg class="ic ${c || ""}" viewBox="0 0 24 24" aria-hidden="true"><path d="${WX_ICO[k]}"/></svg>`;
const wxDist = (a, b, c, d) => Math.hypot((a - c) * 69, (b - d) * 69 * Math.cos((a * Math.PI) / 180));

class PurdyWeatherCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tab = "now";
    this._k = "temp";
    this._at = "home";
    this._wx = {};
    this._saved = [];
    this._skLkR = "m";
  }

  setConfig(c) {
    if (!c || typeof c !== "object") throw new Error("purdy-weather-card needs a config");
    this._config = c;
    this._last = null;
    if (this._hass) this._render();
  }

  static getStubConfig() { return {}; }
  getCardSize() { return 12; }

  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    if (first) this._begin();
    const sig = this._sig();
    if (first || sig !== this._sg) { this._sg = sig; this._render(); }
    if (this._nav && this._nav.update) this._nav.update({ hass: h, dark: this._dark() });
  }
  get hass() { return this._hass; }

  /* Only what the page draws. The house sends hundreds of states a minute. */
  _sig() {
    const h = this._hass, c = this._config || {}, o = c.own || {}, l = c.lake || {}, p = this._person();
    const s = (e) => (e && h.states[e] ? h.states[e].state : "");
    return [s(o.temp), s(o.hum), s(l.entity), ...(l.also || []).map((a) => s(a.entity)), p ? `${(+p.latitude).toFixed(2)},${(+p.longitude).toFixed(2)}` : "", this._dark()].join("|");
  }

  _dark() {
    const t = this._skThemeCfg || (this._config || {}).theme;
    if (t === "dark" || t === "light") return t === "dark";
    const h = this._hass;
    if (h && h.themes && typeof h.themes.darkMode === "boolean") return h.themes.darkMode;
    return !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
  }

  _person() {
    const h = this._hass, me = h && h.user && h.user.id;
    if (!me) return null;
    const p = Object.values(h.states).find((s) => s.entity_id.startsWith("person.") && s.attributes.user_id === me);
    return p && Number.isFinite(p.attributes.latitude) ? p.attributes : null;
  }

  _places() {
    const g = (this._hass && this._hass.config) || {}, out = [];
    if (Number.isFinite(g.latitude)) out.push({ key: "home", name: "Home", lat: g.latitude, lon: g.longitude });
    ((this._config || {}).places || []).forEach((p, i) => {
      if (p && Number.isFinite(Number(p.latitude))) out.push({ key: `p${i}`, name: String(p.name || "Place"), lat: Number(p.latitude), lon: Number(p.longitude), lake: !!p.lake });
    });
    const me = this._person();
    if (me && !out.some((p) => wxDist(p.lat, p.lon, me.latitude, me.longitude) < 4)) out.push({ key: "here", name: "Here", lat: me.latitude, lon: me.longitude, here: true });
    this._saved.forEach((p) => out.push({ ...p, key: `s${p.lat},${p.lon}`, saved: true }));
    return out;
  }

  _place() {
    const L = this._places();
    if (this._tab === "lake") return L.find((p) => p.lake) || L[0];
    return L.find((p) => p.key === this._at) || L[0];
  }

  /* ---- lifecycle ------------------------------------------------------- */
  _begin() {
    const m = /[#&]tab=(\w+)/.exec(location.hash || "");
    if (m && WX_TABS.some((t) => t.key === m[1])) this._tab = m[1];
    const pl = /[#&]at=(\w+)/.exec(location.hash || "");
    if (pl && pl[1] === "lake") { const L = this._places().find((p) => p.lake); if (L) this._at = L.key; }
    const h = this._hass;
    if (h && h.callWS) {
      h.callWS({ type: "frontend/get_user_data", key: "purdy_weather" }).then((r) => {
        const v = r && r.value;
        if (v && Array.isArray(v.places)) { this._saved = v.places.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon)); this._render(); }
      }, () => {});
    }
  }

  connectedCallback() {
    if (!this._ro && window.ResizeObserver) {
      this._ro = new ResizeObserver(() => {
        const w = Math.round(this.getBoundingClientRect().width);
        if (w && Math.abs(w - (this._w || 0)) > 1) { this._w = w; this._render(); }
      });
    }
    if (this._ro) this._ro.observe(this);
    clearInterval(this._tick);
    this._tick = setInterval(() => { if (document.visibilityState !== "hidden") this._render(); }, 60000);
    this._vis = () => { if (document.visibilityState !== "hidden") this._render(); };
    document.addEventListener("visibilitychange", this._vis);
    if (this._hass) this._render();
  }

  disconnectedCallback() {
    if (this._ro) this._ro.disconnect();
    clearInterval(this._tick);
    this._stopRadar();
    document.removeEventListener("visibilitychange", this._vis);
    if (this._nav) { this._nav.remove(); this._nav = null; }
  }

  _navUp() {
    if (this._nav || !window.PurdyHouse || !window.PurdyHouse.bar || !this.isConnected) return;
    this._nav = window.PurdyHouse.bar({
      tabs: this._tabs(), current: this._tab, accent: "#2F80ED", hass: this._hass, dark: this._dark(),
      onTab: (k) => this._go(k),
      onHA: () => this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })),
    });
  }
  _tabs() { return WX_TABS.filter((t) => t.key !== "lake" || (this._config || {}).lake); }

  _go(k) {
    if (k === this._tab) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    this._tab = k;
    this._warnUp = false;
    this._stopRadar();
    try { history.replaceState(history.state, "", `#tab=${k}`); } catch (e) { /* a sandboxed frame */ }
    this._render();
    window.scrollTo(0, 0);
    if (this._nav) this._nav.update({ current: k });
  }

  /* ---- the sources ----------------------------------------------------- */
  _load(p) {
    if (!p) return null;
    const id = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
    let S = this._wx[id];
    if (!S) {
      S = this._wx[id] = { at: 0, try: 0, busy: false, raw: null, err: null };
      try {
        const c = JSON.parse(localStorage.getItem(`purdy-wx:${id}`) || "null");
        if (c && c.raw && Date.now() - c.at < 12 * 36e5) { S.raw = c.raw; S.at = c.at; }
      } catch (e) { /* no storage */ }
    }
    const now = Date.now();
    if (!S.busy && now - S.at > 15 * 60000 && now - S.try > 60000) this._fetch(p, id, S);
    if (S.raw && (S.mAt !== S.at || now - (S.mT || 0) > 10 * 60000)) {
      S.m = wxModel(S.raw.A, S.raw.B, S.raw.N, now, S.raw.sn);
      S.mAt = S.at; S.mT = now;
    }
    return S;
  }

  _fetch(p, id, S) {
    S.busy = true; S.try = Date.now();
    const ask = (u, ms) => {
      const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 15000);
      return fetch(u, { signal: c.signal }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).finally(() => clearTimeout(t));
    };
    /* One refusal is not an outage: ask again twice before giving up. */
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const sure = (u) => ask(u).catch(() => wait(2500).then(() => ask(u))).catch(() => wait(9000).then(() => ask(u)));
    const no = () => null, q = `?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&timezone=auto&timeformat=unixtime`;
    const A = sure(`${WX_OM}${q}&forecast_days=10&precipitation_unit=inch&temperature_unit=fahrenheit&wind_speed_unit=mph&current=temperature_2m,weather_code,is_day&minutely_15=precipitation&forecast_minutely_15=16&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,dew_point_2m,uv_index,precipitation_probability,weather_code,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m&daily=weather_code,sunrise,sunset`);
    const B = sure(`${WX_OM}${q}&forecast_days=10&precipitation_unit=inch&temperature_unit=fahrenheit&hourly=temperature_2m,precipitation,snowfall&models=${WX_MODELS.join(",")}`).catch(no);
    const Q = ask(`https://air-quality-api.open-meteo.com/v1/air-quality${q}&current=us_aqi`).catch(no);
    const W = ask(`https://api.weather.gov/points/${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).catch(no);
    const N = W.then((r) => (r && r.properties && r.properties.forecastHourly ? ask(r.properties.forecastHourly).catch(no) : null));
    const L = ask(`https://api.weather.gov/alerts/active?point=${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).catch(no);
    const E = snGet(p.lat, p.lon);
    /* The Weather Service's inches are asked for only when there is snow to compare. */
    const G = Promise.all([W, E]).then(([w, s]) => (s && (s.storm || s.days.length) && w && w.properties && w.properties.forecastGridData ? ask(w.properties.forecastGridData).then(snGrid).catch(no) : null));
    Promise.all([A, B, N, Q, L, E, G]).then(([a, b, n, aq, al, sn, grid]) => {
      S.at = Date.now(); S.err = null;
      S.raw = {
        A: a, B: b, sn, grid,
        N: n && n.properties ? { properties: { periods: (n.properties.periods || []).map((x) => ({ startTime: x.startTime, temperature: x.temperature, temperatureUnit: x.temperatureUnit, probabilityOfPrecipitation: x.probabilityOfPrecipitation })) } } : null,
        aqi: aq && aq.current ? wxNum(aq.current.us_aqi) : null,
        alerts: al ? (al.features || []).map((f) => f.properties).map((x) => ({ event: x.event, severity: x.severity, ends: x.ends || x.expires, text: x.description, what: x.instruction })) : null,
      };
      try { localStorage.setItem(`purdy-wx:${id}`, JSON.stringify({ at: S.at, raw: S.raw })); } catch (e) { /* full */ }
    }, (e) => { S.err = (e && e.message) || "no answer"; clearTimeout(S.re); S.re = setTimeout(() => { if (this.isConnected) { S.try = 0; this._render(); } }, 45000); }).then(() => { S.busy = false; this._render(); });
  }

  /* An airport's gauge: what actually fell, day by day. */
  _gauge() {
    const g = (this._config || {}).gauge;
    if (!g || !g.station) return null;
    const S = this._gg || (this._gg = { at: 0, busy: false, days: null });
    const now = Date.now();
    if (!S.busy && now - S.at > (S.err ? 3e5 : 36e5)) {
      S.busy = true;
      const d = new Date(now), pv = new Date(d.getFullYear(), d.getMonth() - 1, 1);
      const u = (x) => fetch(`https://iem.weather.im/api/1/daily.json?station=${encodeURIComponent(g.station)}&network=${encodeURIComponent(g.network)}&year=${x.getFullYear()}&month=${x.getMonth() + 1}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((r) => r.data || []);
      Promise.all([u(pv), u(d)]).then(([a, b]) => { S.days = [...a, ...b].map((x) => ({ d: x.date, v: wxNum(x.precip) })); S.err = false; }, () => { S.err = true; }).then(() => { S.at = now; S.busy = false; this._render(); });
    }
    return S.days;
  }

  /* ---- drawing --------------------------------------------------------- */
  _render() {
    if (!this._hass || !this._config) return;
    if (this._drag) { this._owed = true; return; }
    const w = this._w || Math.round(this.getBoundingClientRect().width) || 390;
    const desk = w >= 1000, tab = w >= 700;
    const p = this._place(), S = this._load(p), now = Date.now();
    const m = S && p && p.key === "home" ? wxAnchor(S.m, pcNum(this._hass, (this._config.own || {}).temp), now) : S && S.m;
    const kind = m ? m.now.kind : "clear", day = m ? m.now.day : true, dark = this._dark();
    const F = { w, desk, tab, p, S, m, now };
    if (this._nav && this._navDark !== dark) { this._navDark = dark; this._nav.update({ dark }); }
    const page = this._tab === "radar" ? this._pRadar(F) : !m ? this._pWait(F) : this._tab === "days" ? this._pDays(F) : this._tab === "lake" ? this._pLake(F) : this._pNow(F);
    const cls = `w ${dark ? "dark" : "light"} ${desk ? "desk" : tab ? "tab" : "phone"} p-${this._tab} k-${kind || "cloud"} ${day ? "is-day" : "is-night"}`;
    const sheet = this._sheet(F);
    const html = `<div class="${cls}"><div class="sky" aria-hidden="true">${this._scene(kind, day)}</div>${this._head(F)}${page}${sheet}</div>`;
    if (html === this._last) return;
    /* A fresh reading must not rebuild the map under a thumb. Anything a person
       just asked for (the place picker, a warning, another place) has to. */
    const rk = [this._find, this._warnUp, this._at, dark, w, this._saved.length, (this._found || []).length, !!this._found, this._find ? sheet : ""].join("|");
    const same = rk === this._rk;
    this._rk = rk;
    if (same && this._tab === "radar" && this._last && this.shadowRoot.querySelector(".map")) { this._last = html; this._navUp(); return; }
    this._last = html;
    const f = this.shadowRoot.activeElement, keep = f && f.id === "wx-q" ? { v: f.value, s: f.selectionStart } : null;
    if (!this._styled) { this.shadowRoot.innerHTML = `<style>${WX_CSS}${wxLakeCss()}</style><div id="r"></div>`; this._styled = true; }
    const sc = this.shadowRoot.querySelector(".sheet"), top = sc ? sc.scrollTop : 0;
    this.shadowRoot.getElementById("r").innerHTML = html;
    const s2 = this.shadowRoot.querySelector(".sheet");
    if (s2) s2.scrollTop = top;
    if (keep) { const q = this.shadowRoot.getElementById("wx-q"); if (q) { q.value = keep.v; q.focus(); q.setSelectionRange(keep.s, keep.s); } }
    this._bind(F);
    this._navUp();
    /* The dock hangs off the page, outside this card, so no z-index here can
       put a sheet over it. On a phone it steps aside while a sheet is up. */
    if (this._nav && this._nav.el) this._nav.el.style.display = sheet && !desk && !tab ? "none" : "";
    if (this._tab === "radar") this._radar(F);
  }

  _scene(kind, day) {
    const wet = kind === "rain" || kind === "drizzle" || kind === "storm";
    let s = "";
    if (!day && (kind === "clear" || kind === "partly")) {
      for (let i = 0; i < 46; i += 1) s += `<i class="st" style="left:${(i * 37.7) % 100}%;top:${(i * 23.3) % 78}%;--s:${1 + (i % 3) * 0.6}px;--d:${(i % 7) * 0.9}s"></i>`;
    }
    if (wet || kind === "snow") for (let i = 0; i < 34; i += 1) s += `<i class="${kind === "snow" ? "fl" : "dr"}" style="left:${(i * 29.3) % 100}%;--d:${((i * 0.37) % 2.4).toFixed(2)}s;--u:${(0.7 + (i % 5) * 0.12).toFixed(2)}"></i>`;
    return s;
  }

  _head(F) {
    if (this._tab === "lake") return "";
    return `<div class="one"><button type="button" class="nm" data-do="find" aria-haspopup="dialog" aria-expanded="${!!this._find}" aria-label="${psEsc(F.p.name)}, change place"><span>${psEsc(F.p.name)}</span>${wxIco("down")}</button></div>`;
  }

  _pWait(F) {
    const e = F.S && F.S.err;
    return e ? `<div class="card gone"><b>No forecast</b><button type="button" data-do="again">Try again</button></div>`
      : `<div class="hero wait"><b class="big">&nbsp;</b></div><div class="card sk" style="height:260px"></div><div class="tiles">${"<div class=\"card sk\" style=\"height:150px\"></div>".repeat(4)}</div>`;
  }

  /* The house's own thermometer when the page is about the house. */
  _temp(F) {
    const o = (this._config.own || {}), own = F.p.key === "home" ? pcNum(this._hass, o.temp) : null, m = F.m;
    const T = own != null ? own : m.now.T;
    return { T, own: own != null, feels: T != null && m.now.feels != null ? T + m.now.feels : null, hum: (F.p.key === "home" ? pcNum(this._hass, o.hum) : null) };
  }

  /* A forecast read back from storage can hold a warning that has ended. */
  _warns(F) { return ((F.S && F.S.raw && F.S.raw.alerts) || []).filter((x) => !(Date.parse(x.ends) < F.now)); }
  _alerts(F) {
    const a = this._warns(F);
    if (!a.length) return "";
    const off = F.m.off;
    return a.slice(0, 3).map((x, i) => {
      const t = Date.parse(x.ends) / 1000;
      return `<button type="button" class="alrt" data-warn="${i}">${wxIco("warn")}<b>${psEsc(x.event)}</b>${Number.isFinite(t) ? `<span>to ${wxSameDay(t, F.now / 1000, off) ? "" : `${wxDow(t, off)} `}${wxHour(t, off)}</span>` : ""}</button>`;
    }).join("");
  }

  _rainSay(F) {
    const r = wxRain(F.m, F.now), off = F.m.off, soon = F.m.soon.filter((x) => x.t * 1000 > F.now - 9e5);
    const wet = soon.findIndex((x) => x.v >= 0.004);
    if (wet > 0 && !(r && r.on)) return { t: `${r && r.snowy ? "Snow" : "Rain"} in ${Math.max(5, Math.round((soon[wet].t - F.now / 1000) / 300) * 5)} min`, i: "rain" };
    if (!r) return { t: F.m.days.length > 6 ? "Dry all week" : "Dry", i: null };
    const s0 = F.m.sn && F.m.sn.storm, st = snLikely(s0) ? s0 : null, few = r.snowy && !st && F.m.sn && r.from < F.now / 1000 + SN_AHEAD;
    const w = few ? "Flurries" : r.snowy ? "Snow" : "Rain", n = r.snowy ? (st ? snIn(st) : wxFlakes(few ? 0 : r.snow)) : wxIn(r.tot);
    const T = (t) => wxWhen(t, F.now / 1000, off);
    return { t: r.on ? `${w} until ${T(r.to)}` : `${w} ${T(r.from)}`, n, i: few ? "flurries" : r.snowy ? "snow" : "rain", dup: r.snowy && !!st };
  }

  /* The snow stake, straight under the warnings, and only when there is a storm
     to say it about. Until an inch is more likely than not, the big number is its
     chance and not its depth. */
  _snow(F) {
    const s = F.m.sn && F.m.sn.storm, off = F.m.off;
    if (!s) return "";
    const T = (t) => wxWhen(t, F.now / 1000, off);
    const when = s.from * 1000 <= F.now ? `Until ${T(s.to)}` : `${T(s.from)}–${wxSameDay(s.from, s.to, off) ? wxHour(s.to, off) : T(s.to)}`;
    return `<div class="card snw"><div class="stk">${snStake(s)}<div><div class="sh">${snLikely(s) ? "Snow" : "Chance of 1″"}</div><div class="sv">${snLikely(s) ? snIn(s) : snPct(s.one)}</div><div class="sh">${when}</div></div></div>${snWho(s, snNws(this._snGrid(F), Math.max(s.from, F.now / 1000), s.to))}</div>`;
  }

  _snGrid(F) { return F.S && F.S.raw ? F.S.raw.grid : null; }

  _hero(F) {
    const t = this._temp(F), m = F.m, w = wxWear(m, F.now), r = this._rainSay(F), d = m.days[0];
    const old = F.now - F.S.at > 90 * 60000 ? `<span class="old">${Math.round((F.now - F.S.at) / 36e5)}h old</span>` : "";
    return `<div class="hero">
      <div class="hl"><b class="big">${t.T == null ? "—" : Math.round(t.T)}<sup>°</sup></b>
        <div class="hs"><b>${wxWord(m.now.kind, m.now.day)}</b>${t.feels != null && Math.abs(t.feels - t.T) >= 2 ? `<span>feels ${Math.round(t.feels)}°</span>` : ""}${old}</div>
        ${d ? `<div class="hh"><i style="color:${wxHeat(d.hi)}">▲</i>${Math.round(d.hi)}°<i style="color:${wxHeat(d.lo)}">▼</i>${Math.round(d.lo)}°</div>` : ""}</div>
      ${wxGlyph(m.now.kind, !m.now.day, "hg")}
      <div class="hp">${r.dup ? "" : `<button type="button" class="pill" data-k="rain">${r.i ? wxGlyph(r.i) : wxGlyph("clear")}<b>${r.t}</b>${r.n ? `<span>${r.n}</span>` : ""}</button>`}
      ${w ? `<div class="pill wr" role="img" aria-label="Wear: ${WX_WEAR[w.top]}">${wxArt(w.top)}${w.add.map((a) => wxArt(a)).join("")}</div>` : ""}</div>
    </div>`;
  }

  _hours(F, t0, t1, o) {
    const seg = `<div class="seg" role="tablist">${WX_KEYS.map(([k, l]) => `<button type="button" role="tab" data-k="${k}" aria-selected="${k === this._k}">${l}</button>`).join("")}</div>`;
    return `<div class="card hrs">${seg}${wxPlot(F.m, t0, t1, this._k, o)}</div>`;
  }

  _tiles(F) {
    const m = F.m, x = m.now.h || {}, t = this._temp(F), off = m.off, out = [];
    const T = (cls, k, g, n, u, l) => out.push(`<${k ? `button type="button" data-k="${k}"` : "div"} class="${k ? "card" : "flat"} tl ${cls}">${g}<span class="tn"><b>${n}</b>${u ? `<small>${u}</small>` : ""}</span><span class="tk">${l}</span></${k ? "button" : "div"}>`);
    /* Rain: a week that fell, a week that may. */
    const gd = F.p.key === "home" ? this._gauge() : null, today = wxLocal(F.now / 1000, off).toISOString().slice(0, 10);
    const ga = F.p.key === "home" && this._gg ? this._gg : null;
    const past = ga ? Array.from({ length: 7 }, (_, i) => { const k = new Date(Date.parse(today) - (7 - i) * 864e5).toISOString().slice(0, 10); const r = gd && gd.find((y) => y.d === k); return r ? r.v : null; }) : [];
    const next = m.days.slice(0, 7).map((d) => (d.say ? d.rain : 0));
    const mx = Math.max(0.3, ...past.map((v) => v || 0), ...next.map((v) => v || 0));
    const bars = `<span class="rn">${past.map((v) => (v == null ? '<i class="na"></i>' : `<i style="height:${Math.max(3, (v / mx) * 100)}%"></i>`)).join("")}${past.length ? "<u></u>" : ""}${next.map((v) => `<i class="f" style="height:${Math.max(3, ((v || 0) / mx) * 100)}%"></i>`).join("")}</span>`;
    const got = past.filter((v) => v != null), fell = got.reduce((a, b) => a + b, 0), exp = next.reduce((a, b) => a + (b || 0), 0);
    if (got.length) T("rain", "rain", bars, fell < 0.005 ? "0″" : wxIn(fell), "", "Fell in 7 days");
    else if (ga) T("rain", "rain", bars, "—", "", ga.err ? "No rain gauge" : "Fell in 7 days");
    else T("rain", "rain", bars, exp < 0.005 ? "0″" : wxIn(exp), "", "Next 7 days");
    const tk = Array.from({ length: 24 }, (_, i) => `<path d="M50 6v${i % 6 ? 5 : 9}" transform="rotate(${i * 15} 50 50)"/>`).join("");
    T("wind", "wind", `<svg class="dg cmp" viewBox="0 0 100 100"><g class="tck">${tk}</g><text x="50" y="27">N</text>${x.dir == null ? "" : `<g transform="rotate(${Math.round(x.dir + 180)} 50 50)"><path class="ndl" d="M50 20l11 26-11-6-11 6z"/><path class="tl2" d="M50 44v34"/></g>`}</svg>`, x.wind == null ? "—" : Math.round(x.wind), "mph", x.gust ? `Gusts ${Math.round(x.gust)}` : "Wind");
    const dial = (v, max, col) => { const C = 2 * Math.PI * 38, a = C * 0.75; return `<svg class="dg" viewBox="0 0 100 100"><circle class="tr" cx="50" cy="52" r="38" stroke-dasharray="${a} ${C}"/><circle cx="50" cy="52" r="38" stroke="${col}" class="vl" stroke-dasharray="${v == null ? 0 : Math.max(0.01, Math.min(1, v / max)) * a} ${C}"/></svg>`; };
    const q = F.S.raw.aqi, qb = q == null ? null : wxBand(WX_AQI, q);
    const dn = m.days[0] && m.days[0].uv, un = x.day ? x.uv : null, uv = un != null && un >= 0.5 ? un : null, ub = uv == null ? null : wxBand(WX_UV, uv), nx = m.days[1];
    const late = m.days[0] && m.days[0].set && F.now / 1000 > m.days[0].set - 3600, uu = uv != null ? uv : late && nx ? nx.uv : dn, uw = wxBand(WX_UV, uu == null ? 0 : uu);
    T("dl", "uv", dial(uu, 11, uu == null ? "transparent" : uw[2]), uu == null ? "—" : Math.round(uu), "", uu == null ? "UV" : ub ? `UV · ${ub[1]}` : late ? "UV tomorrow" : "UV peak today");
    const hu = t.hum != null ? t.hum : x.hum;
    T("dl hu", "hum", `<svg class="dg" viewBox="0 0 100 100"><defs><clipPath id="hc"><path d="M50 8C66 32 78 46 78 62a28 28 0 0 1-56 0c0-16 12-30 28-54z"/></clipPath></defs><path class="tr2" d="M50 8C66 32 78 46 78 62a28 28 0 0 1-56 0c0-16 12-30 28-54z"/>${hu == null ? "" : `<rect clip-path="url(#hc)" class="hw" x="20" width="60" y="${90 - hu * 0.82}" height="90"/>`}</svg>`, hu == null ? "—" : `${Math.round(hu)}%`, "", x.dew == null ? "Humidity" : `Dew point ${Math.round(x.dew)}°`);
    /* Last, and flat: these two open nothing, so they are not drawn as cards. */
    T("dl", "", dial(q, 200, qb ? qb[2] : "transparent"), q == null ? "—" : Math.round(q), "", qb ? `Air · ${qb[1]}` : "Air");
    const d0 = m.days[0], d1 = m.days[1];
    if (d0 && d0.rise && d0.set) {
      const s = F.now / 1000, f = Math.min(1, Math.max(0, (s - d0.rise) / (d0.set - d0.rise))), up = s > d0.rise && s < d0.set, a = Math.PI * (1 - f), ph = skMoonPhase(F.now);
      const nt = s < d0.rise ? d0.rise : s < d0.set ? d0.set : d1 ? d1.rise : null;
      T("sun", "", `<svg class="dg" viewBox="0 0 100 100"><path class="arc" d="M10 70a40 40 0 0 1 80 0"/>${up ? `<circle class="sd" cx="${(50 + 40 * Math.cos(a)).toFixed(1)}" cy="${(70 - 40 * Math.sin(a)).toFixed(1)}" r="8"/>` : `<g transform="translate(50 48)"><circle class="mb" r="22"/><path class="ml" d="${skMoonPath(ph, 22)}"/></g>`}<path class="hz" d="M4 70h92"/></svg>`, nt ? wxClock(nt, off) : "—", "", nt === d0.set ? "Sunset" : "Sunrise");
    }
    return `<div class="tiles">${out.join("")}</div>`;
  }

  _rows(F, n, pick) {
    const D = F.m.days.slice(0, n), lo = Math.min(...D.map((d) => (d.loR ? d.loR[0] : d.lo))), hi = Math.max(...D.map((d) => (d.hiR ? d.hiR[1] : d.hi)));
    return `<div class="card rows">${D.map((d, i) => `<button type="button" class="dy" data-day="${i}" ${pick === i ? 'aria-current="true"' : ""}><b>${i ? wxDow(d.t, F.m.off) : "Today"}</b>${wxGlyph(d.kind)}<em class="${snLikely(d.sn) || d.snowy ? "sn" : ""}">${wxSay(d)}</em><span>${Math.round(d.lo)}°</span>${wxBar(d, lo, hi)}<span class="h">${Math.round(d.hi)}°</span></button>${this._tab === "days" && !F.desk && pick === i ? this._dayMore(F, d) : ""}`).join("")}</div>`;
  }

  _dayMore(F, d) {
    const g = d.wind > 0 ? Math.round(d.wind) : null;
    return `<div class="dm">${this._hours(F, d.t, d.end, { every: F.desk ? 3 : 6, h: F.desk ? 250 : 130 })}
      <div class="dts">${wxDots(d, "hi")}${wxDots(d, "lo")}${wxDots(d, "rain")}${d.sn ? wxDots(d, "snow") : ""}<div class="dk"><span>${d.n} of 7 forecasts</span></div></div>
      ${d.sn ? `<div class="ds">${snOdds(d.sn).map((o, i) => `<span><i>${o[0]}″${i ? "" : " snow"}</i><b>${snPct(o[1])}</b></span>`).join("")}</div>${snWho(d.sn, snNws(this._snGrid(F), Math.max(d.t, F.now / 1000), d.end))}` : ""}<div class="ds">${d.rise ? `<span><i>Sun</i><b>${wxClock(d.rise, F.m.off)}–${wxClock(d.set, F.m.off)}</b></span>` : ""}${g ? `<span><i>Gusts</i><b>${g} mph</b></span>` : ""}${d.uv != null ? `<span><i>UV</i><b>${Math.round(d.uv)}</b></span>` : ""}</div></div>`;
  }

  _pNow(F) {
    const t0 = Math.floor(F.now / 36e5) * 3600, hrs = this._hours(F, t0, t0 + (F.desk ? 60 : 36) * 3600, { every: F.tab ? 6 : 6, h: F.desk ? 230 : 150, dry: true });
    if (F.desk) return `<div class="g3"><div class="c1">${this._hero(F)}${this._alerts(F)}${this._snow(F)}</div><div class="c2">${hrs}${this._tiles(F)}</div><div class="c3">${this._rows(F, 10)}</div></div>`;
    return `${this._hero(F)}${this._alerts(F)}${this._snow(F)}${hrs}${F.tab ? `<div class="g2">${this._tiles(F)}${this._rows(F, 7)}</div>` : `${this._rows(F, 7)}${this._tiles(F)}`}`;
  }

  _pDays(F) {
    const i = Math.min(this._day == null ? 0 : this._day, F.m.days.length - 1), d = F.m.days[i];
    if (F.desk) return `<div class="gd">${this._rows(F, 10, i)}<div class="card day"><div class="dh"><b>${i ? wxLocal(d.t, F.m.off).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }) : "Today"}</b>${wxGlyph(d.kind, false, "g44")}</div>${this._dayMore(F, d)}</div></div>`;
    return this._rows(F, 10, this._day === -1 ? null : i);
  }

  /* ---- the lake -------------------------------------------------------- */
  _pLake(F) {
    const c = this._config.lake;
    if (!c) return "";
    this._skLakeLoad();
    const h = this._hass, v = pcNum(h, c.entity), full = Number(c.full), gap = v == null || !Number.isFinite(full) ? null : v - full;
    const d2 = this._skLakeDelta(48, 6), x = F.m.now.h || {}, r = this._rainSay(F);
    const rg = Array.isArray(c.range) ? c.range : [full - 9, full + 3], P = (n) => Math.min(100, Math.max(0, ((n - rg[0]) / (rg[1] - rg[0])) * 100));
    const rk = this._skLkR;
    const also = (c.also || []).map((a) => { const av = pcNum(h, a.entity); return `<div class="card tl"><span class="tn"><b>${av == null ? "—" : skLakeFt(av - Number(a.full))}</b><small>ft</small></span><span class="tk">${psEsc(a.name || "")}</span></div>`; }).join("");
    const post = `<svg class="post" viewBox="0 0 60 200"><rect class="pt" x="14" y="4" width="32" height="192" rx="10"/><clipPath id="pc"><rect x="14" y="4" width="32" height="192" rx="10"/></clipPath>${v == null ? "" : `<g clip-path="url(#pc)"><rect class="pw" x="14" width="32" y="${196 - P(v) * 1.92}" height="200"/></g>`}${Number.isFinite(full) ? `<path class="pf" d="M8 ${196 - P(full) * 1.92}h44"/>` : ""}</svg>`;
    const lev = `<div class="card lev"><div class="lv">${post}<div class="lt"><div data-lkout class="lo"><b class="lb">${gap == null ? "—" : skLakeFt(gap)}<small>ft</small></b><span>${v == null ? "No reading" : `${v.toFixed(2)} ft`}</span></div>${d2 && Math.abs(d2.d) >= 0.05 ? `<em class="${d2.d > 0 ? "up" : "dn"}">${d2.d > 0 ? "▲" : "▼"} ${Math.abs(d2.d).toFixed(1)} ft · ${wxSpan(d2.hrs)}</em>` : ""}</div></div></div>`;
    const seg = `<div class="seg">${SK_LAKE_TABS.map(([k, l]) => `<button type="button" data-lk="${k}" aria-selected="${k === rk}">${l}</button>`).join("")}</div>`;
    this._skLkW = F.desk ? Math.round((F.w - 190) * .46 - 32) : F.tab ? F.w - 70 : 0;
    this._skLkH = F.desk ? Math.max(230, Math.min(440, (window.innerHeight || 900) - 560)) : F.tab ? 210 : 0;
    const chart = `<div class="card lkc">${seg}<div class="lkp">${this._skLakeChart(rk, c)}</div></div>`;
    const wx = `<div class="card lkw"><b class="t">${x.T == null ? "—" : Math.round(x.T)}°</b>${wxGlyph(F.m.now.kind, !F.m.now.day, "g56")}<div class="lwr"><b>${x.wind == null ? "—" : `${Math.round(x.wind)} mph ${wxPt(x.dir)}`}</b><span>${r.t}${r.n ? ` · ${r.n}` : ""}</span></div></div>`;
    const hrs = this._hours(F, Math.floor(F.now / 36e5) * 3600, Math.floor(F.now / 36e5) * 3600 + (F.desk ? 60 : 36) * 3600, { every: 6, h: F.desk ? 170 : 140, dry: true });
    const hd = `<div class="lkh"><b>${psEsc(c.name || "Lake")}</b></div>`;
    if (F.desk) return `${hd}${this._alerts(F)}<div class="gl"><div class="c1">${lev}${wx}<div class="also">${also}</div></div><div class="c2">${chart}${hrs}</div><div class="c3">${this._rows(F, 10)}</div></div>`;
    /* The hours and the week are on Now, one tab over. */
    return `${hd}${this._alerts(F)}${lev}${chart}${wx}${F.tab ? `${hrs}${this._rows(F, 7)}` : ""}`;
  }

  /* ---- places and warnings --------------------------------------------- */
  _sheet(F) {
    if (this._warnUp !== false && this._warnUp != null && this._warns(F)[this._warnUp]) {
      const a = this._warns(F)[this._warnUp];
      return `<div class="scrim" data-do="shut"></div><div class="sheet"><div class="shh"><b>${psEsc(a.event)}</b><button type="button" data-do="shut" aria-label="Close">${wxIco("x")}</button></div><div class="txt">${psEsc(a.text || "")}${a.what ? `\n\n${psEsc(a.what)}` : ""}</div></div>`;
    }
    if (!this._find) return "";
    const R = this._found;
    /* Opening the sheet asks for each place's forecast; each answer redraws it.
       Until then the row says so with a dash, never a zero. */
    const row = (p) => {
      const i = p.saved ? this._saved.findIndex((s) => `s${s.lat},${s.lon}` === p.key) : -1, S = this._load(p), m = S && S.m;
      const own = p.key === "home" ? pcNum(this._hass, (this._config.own || {}).temp) : null, T = own != null ? own : m ? m.now.T : null;
      return `<div class="pr plr"${p.key === F.p.key ? ' aria-current="true"' : ""}><button type="button" class="at" data-at="${psEsc(p.key)}">${m && m.now.kind ? wxGlyph(m.now.kind, !m.now.day) : '<i class="wg"></i>'}<b>${psEsc(p.name)}</b><em>${T == null ? "—" : `${Math.round(T)}°`}</em></button>${i < 0 ? "" : `<button type="button" data-drop="${i}" aria-label="Remove ${psEsc(p.name)}">${wxIco("x")}</button>`}</div>`;
    };
    return `<div class="scrim" data-do="shut"></div><div class="sheet"><div class="shh"><b>Places</b><button type="button" data-do="shut" aria-label="Close">${wxIco("x")}</button></div>
      <input id="wx-q" type="search" placeholder="Town or city" autocomplete="off" enterkeyhint="search">
      ${R === "bad" ? '<div class="pr"><span>Search did not answer</span></div>' : R && !R.length ? '<div class="pr"><span>Nothing found</span></div>' : (R || []).map((r, i) => `<button type="button" class="pr" data-add="${i}"><b>${psEsc(r.name)}</b><span>${psEsc([r.admin1, r.country_code].filter(Boolean).join(", "))}</span>${wxIco("plus")}</button>`).join("")}
      ${R ? "" : this._places().map(row).join("")}</div>`;
  }

  _keep() {
    const h = this._hass;
    if (h && h.callWS) h.callWS({ type: "frontend/set_user_data", key: "purdy_weather", value: { places: this._saved } }).catch(() => {});
  }

  _search(q) {
    clearTimeout(this._qt);
    if (q.trim().length < 2) { this._found = null; this._render(); return; }
    this._qt = setTimeout(() => {
      const n = (this._qn = (this._qn || 0) + 1);
      fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&name=${encodeURIComponent(q.trim())}`).then((r) => r.json()).then((r) => r.results || [], () => "bad").then((r) => { if (n === this._qn && this._find) { this._found = r; this._render(); } });
    }, 300);
  }

  /* ---- fingers --------------------------------------------------------- */
  _bind(F) {
    const R = this.shadowRoot, each = (s, f) => R.querySelectorAll(s).forEach(f), on = (s, f) => each(s, (el) => el.addEventListener("click", (e) => { e.stopPropagation(); f(el, e); }));
    on("[data-at]", (el) => { this._at = el.dataset.at; this._day = null; this._warnUp = false; this._find = false; this._found = null; this._rd = null; this._last = null; this._render(); });
    on("button[data-k]", (el) => {
      this._k = el.dataset.k;
      /* The rain it names can be past the end of the chart: open that day. */
      const w = el.classList.contains("pill") && F.m ? wxRain(F.m, F.now) : null;
      if (w && w.from > F.now / 1000 + (F.desk ? 48 : 30) * 3600) {
        const d = F.m.days.findIndex((x) => wxSameDay(x.t, w.from, F.m.off));
        if (d >= 0) { this._day = d; this._go("days"); return; }
      }
      this._render();
      const c = this.shadowRoot.querySelector(".hrs");
      if (c && !el.closest(".seg") && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: "start", behavior: "smooth" });
    });
    on("[data-lk]", (el) => { this._skLkR = el.dataset.lk; this._render(); });
    on("[data-day]", (el) => {
      const i = Number(el.dataset.day);
      if (this._tab !== "days") { this._day = i; if (this._tab === "lake") this._at = F.p.key; this._go("days"); return; }
      this._day = !F.desk && (this._day == null ? 0 : this._day) === i ? -1 : i;
      this._render();
    });
    on("[data-warn]", (el) => { this._warnUp = Number(el.dataset.warn); this._render(); });
    on("[data-do]", (el) => {
      const k = el.dataset.do;
      if (k === "find") { this._find = true; this._found = null; this._render(); }
      if (k === "shut") { this._find = false; this._warnUp = false; this._render(); }
      if (k === "again" && F.S) { F.S.try = 0; this._render(); }
    });
    on("[data-add]", (el) => {
      const r = this._found[Number(el.dataset.add)], p = { name: r.name, lat: r.latitude, lon: r.longitude };
      if (!this._saved.some((s) => s.lat === p.lat && s.lon === p.lon)) this._saved = [...this._saved, p];
      this._keep(); this._at = `s${p.lat},${p.lon}`; this._find = false; this._found = null;
      if (this._tab === "lake") this._tab = "now";
      this._render();
    });
    on("[data-drop]", (el) => { this._saved = this._saved.filter((_, i) => i !== Number(el.dataset.drop)); this._keep(); this._render(); });
    const q = R.getElementById("wx-q");
    if (q) q.addEventListener("input", () => this._search(q.value));
    each(".pl", (el) => this._slide(el.querySelector(".pb"), (f) => {
      const t0 = +el.dataset.t0, t = t0 + f * (+el.dataset.t1 - t0), H = F.m.H, x = H.reduce((a, y) => (Math.abs(y.t - t) < Math.abs(a.t - t) ? y : a), H[0]);
      const rd = el.querySelector(".rd"), cr = el.querySelector(".cr"), px = ((x.t - t0) / (+el.dataset.t1 - t0)) * 100;
      cr.hidden = rd.hidden = false;
      cr.style.left = `${Math.min(100, Math.max(0, px))}%`;
      rd.innerHTML = wxRead(F.m, x, el.dataset.k);
      const w = el.clientWidth, half = rd.offsetWidth / 2;
      rd.style.left = `${Math.min(w - half, Math.max(half, (px / 100) * w))}px`;
    }, () => { el.querySelector(".rd").hidden = el.querySelector(".cr").hidden = true; }));
    const lk = R.querySelector(".sk-lkwrap"), out = R.querySelector("[data-lkout]");
    if (lk && out) {
      const rest = out.innerHTML, cross = lk.querySelector(".ps-cross");
      this._slide(lk, (f) => { const s = this._skLakeReadout(f); if (!s) return; out.innerHTML = s; out.classList.add("live"); if (cross) { cross.hidden = false; cross.style.left = `${f * 100}%`; } }, () => { out.innerHTML = rest; out.classList.remove("live"); if (cross) cross.hidden = true; });
    }
  }

  /* A touch is a scroll until it leads sideways or rests; a mouse just reads. */
  _slide(box, show, hide) {
    if (!box) return;
    let id = null, x0 = 0, y0 = 0, live = false, tm = null;
    const at = (e) => { const r = box.getBoundingClientRect(); show(Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1)))); };
    const go = (e) => { live = true; this._drag = true; at(e); };
    const end = () => { clearTimeout(tm); if (id == null && !live) return; id = null; live = false; hide(); this._drag = false; if (this._owed) { this._owed = false; this._render(); } };
    box.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      id = e.pointerId; x0 = e.clientX; y0 = e.clientY;
      tm = setTimeout(() => { if (id != null && !live) go(e); }, 220);
    });
    box.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") { live = true; at(e); return; }
      if (e.pointerId !== id) return;
      if (live) { at(e); return; }
      const dx = Math.abs(e.clientX - x0), dy = Math.abs(e.clientY - y0);
      if (dx > 10 && dx > dy) { clearTimeout(tm); go(e); } else if (dy > 10) { clearTimeout(tm); id = null; }
    });
    box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") end(); });
    box.addEventListener("pointerup", end);
    box.addEventListener("pointercancel", end);
    box.addEventListener("touchmove", (e) => { if (live && e.cancelable) e.preventDefault(); }, { passive: false });
    box.addEventListener("contextmenu", (e) => e.preventDefault());
  }
}

/* The lake chart is Skylight's, borrowed whole: same history, same dashed
   estimate, same readout. One chart to fix, not two. */
Object.getOwnPropertyNames(PurdySkyCard.prototype).filter((k) => /^_skLake/.test(k)).forEach((k) => {
  PurdyWeatherCard.prototype[k] = PurdySkyCard.prototype[k];
});
function wxLakeCss() {
  return (SK_STYLES.match(/(?:^|\})\s*(\.sk-lk(?:chart|refs|wrap|span|edges|x|y)[^{}]*\{[^{}]*)/gm) || []).map((r) => r.replace(/^\s*\}/, "") + "}").join("\n");
}
