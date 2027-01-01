/* ==========================================================================
 * Skylight, next: the redesign, as a subclass.
 *
 * Same config, data and handlers as Skylight; new markup. `from:` reads the
 * Skylight card off another dashboard at load, so the two can stand side by
 * side while this one is judged. Three ideas run through it:
 *
 *   One amber strip says what needs you, and nothing else on the page is
 *   amber. It is gone when nothing does; it replaces the bell and the chips.
 *   A card is one graphic and one number.
 *   A page's graphic is a fill: a tank, a column, a bar on a shared scale.
 *
 * Styles are 88q. A method here either replaces a Skylight drawing method of
 * the same name or is new and starts _nx.
 * ========================================================================== */

/* How a need reads in one or two words; the sheet has the whole sentence. */
const NX_WORDS = [
  [/batter/i, "Low battery"], [/dirty/i, "Dirty tank"], [/clean water|water tank|low water/i, "Water low"], [/drawer/i, "Litter drawer"],
  [/wash/i, "Washer done"], [/dry(er|ing)/i, "Dryer done"], [/offline|unavailable/i, "Offline"],
];
const NX_LIST_COL = ["#e0567a", "#7f9cff", "#f09a4a", "#7cc79a", "#c9a2f2", "#6fc3d6"];

/* wxModel's kinds, as the conditions the week rows look their icons up by. */
const NX_COND = { clear: "sunny", partly: "partlycloudy", cloud: "cloudy", fog: "fog", drizzle: "rainy", rain: "rainy", snow: "snowy", flurries: "snowy", storm: "lightning-rainy" };
const NX_HOUSE = typeof window !== "undefined" && window.PurdyHouse && window.PurdyHouse.tile ? window.PurdyHouse : null;

/* [day, night] */
const NX_SKY = {
  clear: ["mdi:weather-sunny", "mdi:weather-night"], partly: ["mdi:weather-partly-cloudy", "mdi:weather-night-partly-cloudy"],
  cloud: ["mdi:weather-cloudy", "mdi:weather-cloudy"], fog: ["mdi:weather-fog", "mdi:weather-fog"], drizzle: ["mdi:weather-rainy", "mdi:weather-rainy"],
  rain: ["mdi:weather-pouring", "mdi:weather-pouring"], snow: ["mdi:weather-snowy", "mdi:weather-snowy"], storm: ["mdi:weather-lightning-rainy", "mdi:weather-lightning-rainy"],
};

class PurdyNextCard extends PurdySkyCard {
  /* ---- config: borrowed from Skylight's own dashboard ---- */
  setConfig(config) {
    const c = config || {};
    this._nxOwn = c;
    if (c.from && !this._nxSrc) { this._nxWaiting = true; super.setConfig({ ...c, sections: [] }); return; }
    super.setConfig(this._nxMerge(c));
  }

  /* Two small overrides that would otherwise mean carrying a copy of a whole
     block: which light moods to keep, by name, and corrected app links (null
     removes the app). Copies on the way down; the source config is shared. */
  _nxTrim(out) {
    if (Array.isArray(out.moods) && out.sections) {
      out.sections = out.sections.map((s) => (s && s.moods ? { ...s, moods: s.moods.filter((m) => out.moods.indexOf(m.name) >= 0) } : s));
    }
    const media = out.sheets && out.sheets.media, card = media && media.card;
    if (out.links && card && card.apps) {
      const L = out.links;
      const apps = card.apps.filter((a) => L[a.name] !== null).map((a) => (L[a.name] ? { ...a, activity: L[a.name] } : a));
      out.sheets = { ...out.sheets, media: { ...media, card: { ...card, apps } } };
    }
    return out;
  }

  _nxMerge(c) {
    const base = this._nxSrc || {};
    const out = { ...base, ...c, type: c.type || base.type };
    /* A borrowed copy never redirects the iPad; the dashboard it lives on does. */
    if (c.from) { delete out.from; delete out.pad_home; }
    return this._nxTrim(out);
  }

  set hass(h) {
    if (this._nxWaiting) { this._nxHass = h; if (!this._nxLoading) this._nxLoad(); return; }
    super.hass = h;
  }
  get hass() { return super.hass; }

  async _nxLoad() {
    this._nxLoading = true;
    const from = this._nxOwn.from;
    try {
      const cfg = await this._nxHass.callWS({ type: "lovelace/config", url_path: from });
      const card = this._nxFind(cfg);
      if (!card) throw new Error(`no Skylight card on /${from}`);
      this._nxSrc = card; this._nxErr = null;
    } catch (e) { this._nxErr = String((e && e.message) || e); }
    if (this._nxErr) {
      /* _nxLoading stays set: a retry on every state push would hammer it. */
      this.shadowRoot.innerHTML = `<div style="padding:32px;font:16px sans-serif">Could not read /${psEsc(from)}: ${psEsc(this._nxErr)}</div>`;
      return;
    }
    this._nxLoading = false;
    this._nxWaiting = false;
    super.setConfig(this._nxMerge(this._nxOwn));
    if (this.isConnected) this._skFromHash();
    super.hass = this._nxHass;
  }

  /* ---- leaving for an app and coming back ----
     The app's Home button returns to `#tab~house page~scroll`, written as this
     card leaves the page. Read once, then taken off the address. */
  _nxSpot() {
    const tab = this._mode === "systems" ? "nas" : this._skTab || "home";
    const y = Math.round(this._nxY || 0);
    if (tab === "home" && y < 40) return "";
    return `#${tab}~${tab === "house" ? this._skHg || "" : ""}~${y}`;
  }

  disconnectedCallback() {
    if (!this._nxWaiting) this._skMarkHome(this._nxSpot());
    super.disconnectedCallback();
  }

  _skFrame() {
    const r = super._skFrame();
    if (this.isConnected && typeof location !== "undefined" && location.pathname === this._skHomePath) {
      const sc = this._skScroller();
      if (sc) this._nxY = sc.scrollTop;
    }
    return r;
  }

  _skFromHash() {
    if (this._nxWaiting || typeof location === "undefined") return;
    const m = /^#([a-z]+)~([a-z]*)~(\d+)$/.exec(location.hash || "");
    if (!m) { super._skFromHash(); return; }
    if (m[1] === "nas" && this._sysCfg && this._sysCfg()) { this._skTab = "house"; this._mode = "systems"; }
    else if (this._skTabs().some((t) => t.key === m[1])) { this._skTab = m[1]; this._mode = null; }
    if (SK_HGROUPS.some((g) => g.key === m[2] && !g.mode)) this._skHg = m[2];
    try { history.replaceState(history.state, "", location.pathname + location.search); } catch (e) { /* a sandboxed frame */ }
    this._nxBackTo(Number(m[3]));
  }

  /* The page grows as its sections arrive, so the scroll waits for the height,
     for two seconds at most, and a finger on the page ends it. */
  _nxBackTo(y) {
    if (!(y >= 40) || typeof window === "undefined") return;
    const t0 = Date.now();
    let off = false;
    const stop = () => { off = true; window.removeEventListener("pointerdown", stop, true); window.removeEventListener("wheel", stop, true); };
    window.addEventListener("pointerdown", stop, true);
    window.addEventListener("wheel", stop, true);
    const step = () => {
      if (off || !this.isConnected) { stop(); return; }
      const sc = this._skScroller();
      const late = Date.now() - t0 > 2000;
      if (sc && (late || sc.scrollHeight - sc.clientHeight >= y)) { sc.scrollTop = y; stop(); return; }
      if (late) { stop(); return; }
      setTimeout(step, 60);
    };
    setTimeout(step, 60);
  }

  _nxFind(node) {
    if (!node || typeof node !== "object") return null;
    if (SKY_HOME_TYPES.indexOf(node.type) >= 0) return node;
    for (const k of ["views", "cards", "sections", "card"]) {
      const v = node[k];
      for (const x of Array.isArray(v) ? v : v ? [v] : []) { const hit = this._nxFind(x); if (hit) return hit; }
    }
    return null;
  }

  _mount() {
    super._mount();
    const st = document.createElement("style");
    st.textContent = NX_STYLES + NX_DESK_STYLES + (NX_HOUSE ? NX_HOUSE.css : "");
    this.shadowRoot.appendChild(st);
    if (this.setAttribute) this.setAttribute("data-nx", "");
  }

  /* ---- what needs you ---- */

  /* Every raised thing in one list, worst first: faults, chores, tires, and a
     car whose service is overdue. `word` is the strip, the rest is the sheet.
     `i` is the fault's index in `faults`, which is what a dismiss names. */
  _nxNeeds(faults) {
    const out = [];
    const word = (s) => { const w = NX_WORDS.find(([re]) => re.test(s)); return w ? w[1] : null; };
    (faults || []).forEach((f, i) => {
      const s = `${f.title || ""} ${f.short || ""}`;
      out.push({ kind: "fault", i, bad: f.severity === "critical", icon: f.icon || "mdi:alert-circle-outline",
        word: word(s) || (/^\d+$/.test(f.tag || "") ? f.title : f.tag) || f.title || "Fault", title: String(f.title || f.short || "Needs you").replace(/^1 low batteries$/i, "Low battery"), sub: f.detail || "", entity: f.entity, key: f.key });
    });
    /* A server fault opens the server. */
    const srv = this._config.server && this._serverFaults ? this._serverFaults().map((f) => f.entity) : [];
    out.forEach((o) => { if (o.entity && srv.indexOf(o.entity) >= 0) o.hg = "server"; });
    const net = this._skNetCfg && this._skNetCfg() ? this._skNetUp() : null;
    if (net && !net.ok) out.push({ kind: "net", bad: true, icon: "mdi:wifi-off", word: "Internet down", title: "Internet is down", sub: "", hg: "internet" });
    const crew = this._skSec("crew");
    (crew ? this._crewNeeds(crew) : []).forEach((n) => {
      const w = word(n.text) || n.text;
      if (out.some((o) => o.title === n.text)) return;
      out.push({ kind: "crew", bad: n.sev === "bad", icon: n.icon, word: w, title: n.text, sub: n.sub || "", act: n.act });
    });
    const cfgs = this._skVehCfgs();
    cfgs.forEach((cfg, i) => {
      const slot = this._skVehSlot(i);
      const V = slot && slot.data && slot.data.v;
      if (!V) return;
      const nav = this._skVehPath(cfg, V, cfgs.length > 1);
      const T = V.tires, bad = this._skTireBad(T);
      if (bad) {
        const at = { fl: "front left", fr: "front right", rl: "rear left", rr: "rear right" }[bad.pos];
        const lk = T.leak && T.leak.pos === bad.pos ? T.leak : null;
        out.push({ kind: "car", bad: bad.flat, icon: "mdi:car-tire-alert", word: bad.r ? `Tire ${Math.round(bad.r.psi)} psi` : "Tire low",
          title: `${V.name || "Car"}, ${at} tire`, nav,
          sub: [bad.r ? `${Math.round(bad.r.psi)} psi` : "", lk ? `down ${Math.abs(Math.round(lk.drop))} in ${lk.days} day${lk.days === 1 ? "" : "s"}` : T.placard ? `should be ${Math.round(T.placard)}` : ""].filter(Boolean).join(", ") });
      }
      /* The service fault already names this car: it keeps its dismiss and
         gains the way in. A car no rule covers raises its own. */
      const over = (V.summary || {}).over;
      const first = String(V.name || "").toLowerCase();
      const f = out.find((o) => o.kind === "fault" && first && o.title.toLowerCase().startsWith(first) && /service/i.test(o.title));
      const items = ((V.summary || {}).overdue_items || []).map((x) => (x && (x.short || x.name)) || x).filter((x) => typeof x === "string");
      const sub = items.slice(0, 2).join(" · ") || (over ? `${over} due` : "");
      if (f) { f.nav = nav; f.word = `${V.name} service`; f.icon = "mdi:car-wrench"; f.sub = sub || f.sub; f.title = `${V.name} service`; }
      else if (over && !this._nxRuled(first)) {
        out.push({ kind: "car", bad: false, icon: "mdi:car-wrench", word: `${V.name || "Car"} service`, title: `${V.name || "Car"} service`, sub, nav });
      }
    });
    return out.sort((a, b) => (b.bad ? 1 : 0) - (a.bad ? 1 : 0));
  }

  /* Does an attention rule speak for this car's service? Then a dismissed
     fault stays dismissed. */
  _nxRuled(name) {
    const rules = [].concat(this._config.attention || []);
    return rules.some((x) => { const t = JSON.stringify(x).toLowerCase(); return t.includes(name) && t.includes("service"); });
  }

  _nxStrip(needs) {
    if (this._hass && pcOffline(this._hass)) {
      return `<div class="nx-strip" role="status"><span class="nx-si"><ha-icon icon="mdi:lan-disconnect"></ha-icon><b>Reconnecting…</b></span></div>`;
    }
    if (!needs.length) return "";
    const max = this._skHas("tab") ? 6 : 4;
    const show = needs.length > max ? needs.slice(0, max - 1) : needs;
    const more = needs.length - show.length;
    return `<button class="nx-strip${needs.some((n) => n.bad) ? " bad" : ""}" type="button" data-sheet="needs" aria-label="${psEsc(`${needs.length} need you: ${needs.map((n) => n.title).join(", ")}`)}">${
      show.map((n) => `<span class="nx-si${n.bad ? " bad" : ""}"><ha-icon icon="${psEsc(n.icon)}"></ha-icon><b>${psEsc(n.word)}</b></span>`).join("")}${
      more ? `<span class="nx-si"><strong>+${more}</strong><b>more</b></span>` : ""}</button>`;
  }

  /* The strip opens this: each need with its own button, then what is left of
     the log. The whole log is one tap further, and on the Apps page. */
  _nxNeedsSheet(faults) {
    const needs = this._nxNeeds(faults);
    const row = (n) => {
      let btn = "";
      const x = n.kind === "fault" && this._config.dismiss_store;
      if (n.kind === "crew" && n.act) {
        btn = `<button class="nx-do" type="button" data-crewact="${psEsc(n.act.svc)}" data-target="${psEsc(n.act.target)}">${psEsc(n.act.label || "Done")}</button>`;
      } else if (n.nav) {
        btn = `${x ? `<button class="nx-x" type="button" data-dismiss="${n.i}" aria-label="Dismiss ${psEsc(n.title)}"><ha-icon icon="mdi:close"></ha-icon></button>` : ""}<button class="nx-do" type="button" data-sknav="${psEsc(n.nav)}">Open</button>`;
      } else if (n.hg) {
        btn = `${x ? `<button class="nx-x" type="button" data-dismiss="${n.i}" aria-label="Dismiss ${psEsc(n.title)}"><ha-icon icon="mdi:close"></ha-icon></button>` : ""}<button class="nx-do" type="button" data-skhg="${n.hg}">Open</button>`;
      } else if (x) {
        btn = `<button class="nx-do" type="button" data-dismiss="${n.i}">Dismiss</button>`;
      }
      return `<div class="nx-need${n.bad ? " bad" : ""}"${n.entity ? ` data-info="${psEsc(n.entity)}"` : ""}><span class="nx-ni"><ha-icon icon="${psEsc(n.icon)}"></ha-icon></span>
          <span class="nx-nt"><b>${psEsc(n.title)}</b>${n.sub ? `<small>${psEsc(n.sub)}</small>` : ""}</span>${btn}</div>`;
    };
    let older = "";
    if (this._skNtEntity()) {
      this._skNtLoad();
      const S = this._skNt || {};
      const now = new Set(needs.map((n) => n.title));
      const rows = S.items ? this._skNtRows(S.items, false).filter((r) => !now.has(r.t)) : null;
      if (rows && rows.length) {
        older = `<div class="nx-cap">Earlier</div><div class="sk-ltc nx-old">${rows.slice(0, 4).map((r) => this._skNtRow(r)).join("")}
          <button class="nx-all" type="button" data-sheet="notifications">All ${rows.length > 4 ? rows.length : ""} notifications</button></div>`;
      } else {
        older = `<button class="nx-all lone" type="button" data-sheet="notifications">Notification history</button>`;
      }
    }
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet tall nx-needs">
        <div class="ps-sheeth"><span class="ps-lbl">Needs you</span>${this._skSheetClose()}</div>
        <div class="sk-lt">${needs.length ? `<div class="nx-needl">${needs.map(row).join("")}</div>` : `<div class="nx-clear"><ha-icon icon="mdi:check"></ha-icon><b>All clear</b></div>`}${older}</div>
      </div>`;
  }

  _sheetHtml(faults) {
    if (this._sheet === "needs") return this._nxNeedsSheet(faults || []);
    if (this._sheet === "alerts") return this._nxNeedsSheet(faults || []);
    if (this._sheet === "nxshelf") return this._nxShSheet();
    if (this._sheet === "crew") return this._nxCrewSheet();
    if (this._sheet === "lights") return this._nxLightsSheet();
    return super._sheetHtml(faults);
  }

  _collectWatched() {
    const ids = super._collectWatched(), w = (this._skSec("crew") || {}).washer || {};
    const tv = (((this._config.sheets || {}).media || {}).card || {}).tvs || [];
    [w.entity, w.start_time].concat(...tv.map((t) => [t.media_player, t.remote, t.app_sensor, t.volume_track, t.volume_player])).forEach((x) => { if (x && ids.indexOf(x) < 0) ids.push(x); });
    if (this._nxShStore() && ids.indexOf(this._nxShStore()) < 0) ids.push(this._nxShStore());
    return ids;
  }

  _skBind() { super._skBind(); this._nxBind(); this._nxHomeBind(); this._nxShBind(); this._nxnBind(); this._nxsBind(); }

  /* The Weather app's own forecast, so Home and the app cannot disagree. The
     loader is borrowed whole; the proxy gives it somewhere to keep its answer. */
  _nxWx() {
    const k = (this._hass && this._hass.config) || {}, lat = Number(k.latitude), lon = Number(k.longitude);
    if (k.latitude == null || k.longitude == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const self = this, W = PurdyWeatherCard.prototype;
    const X = this._nxWxSrc || (this._nxWxSrc = { _wx: {}, _load: W._load, _fetch: W._fetch, _render: () => self._render(), get isConnected() { return self.isConnected; } });
    const S = X._load({ key: "home", lat, lon }), now = Date.now();
    return S && S.m ? wxAnchor(S.m, pcNum(this._hass, this._config.weather_temp), now) : null;
  }
  /* The week, from the same forecast, in the shape the rails already read. The
     old provider stands in only until the app's own answer arrives. */
  _nxDays(n) {
    const m = this._nxWx();
    if (!m) return (this._wxFc || []).slice(0, n).map((d) => ({ ...d }));
    return m.days.slice(0, n).map((d, i) => ({ ts: d.t * 1000, lo: d.lo, hi: d.hi, pop: d.pop, condition: NX_COND[d.kind], today: i === 0 }));
  }
  _skTodayRange() {
    const r = super._skTodayRange(), m = this._nxWx(), d = m && m.days[0];
    return d ? { ...r, lo: d.lo, hi: d.hi } : r;
  }

  /* The strip is the bell. */
  _skBell() { return ""; }

  _nxNextRain(m) {
    const now = Date.now() / 1000, r = wxRain(m, now * 1000), soon = m.soon.filter((x) => x.t > now - 900), i = soon.findIndex((x) => x.v >= 0.004);
    if (i > 0 && !(r && r.on)) {
      const n = Math.max(5, Math.round((soon[i].t - now) / 300) * 5), sn = r && r.snowy;
      return { i: sn ? "mdi:weather-snowy" : "mdi:weather-rainy", t: `${n} min`, say: `${sn ? "snow" : "rain"} in ${n} minutes` };
    }
    if (!r) return null;
    const t = r.on ? r.to : r.from;
    const at = wxWhen(t, now, m.off);
    return { i: r.snowy ? "mdi:weather-snowy" : "mdi:weather-rainy", t: r.on ? `Until ${at}` : at, say: `${r.snowy ? "snow" : "rain"} ${r.on ? "until" : "from"} ${at}` };
  }

  /* ---- the hero: greeting, faces, one temperature, the next rain ---- */
  _skHero(now, faults) {
    const h = this._hass, c = this._config;
    const sky = this._skClock(now), band = this._skBand(sky);
    this._skCalTick && this._skCalCfg && this._skCalCfg() && this._skCalTick();
    const t = pcNum(h, c.weather_temp), st = pcState(h, c.weather);
    const r = this._skTodayRange();
    const today = (this._wxFc || []).find((d) => d.today);
    const pop = today && today.pop != null ? Math.round(today.pop) : null;
    const who = h && h.user && h.user.name ? String(h.user.name).split(" ")[0] : "";
    let bar = "";
    if (r && r.lo != null && r.hi != null) {
      const lo = Math.min(r.lo, t == null ? r.lo : t), top = Math.max(r.hi, t == null ? r.hi : t);
      const x = t == null || top <= lo ? null : skClamp((t - lo) / (top - lo)) * 100;
      bar = `<span class="nx-range"><span>${Math.round(r.lo)}°</span><span class="nx-track">${x == null ? "" : `<i style="left:${x.toFixed(1)}%"></i>`}</span><span>${Math.round(r.hi)}°</span></span>`;
    }
    const m = this._nxWx();
    const wet = !m && pop != null && pop >= 20;
    const icon = wet ? "mdi:weather-rainy" : pcWxIcon(st);
    /* The sky now, and under it the next rain. No rain, no second line. */
    const nx = m ? this._nxNextRain(m) : null;
    const side = m ? `<span class="nx-cond two"><span><ha-icon icon="${NX_SKY[m.now.kind] ? NX_SKY[m.now.kind][m.now.day ? 0 : 1] : psEsc(icon)}"></ha-icon><b>${wxWord(m.now.kind, m.now.day) || psEsc(pcWxText(st) || "")}</b></span>${nx ? `<span><ha-icon icon="${nx.i}"></ha-icon><b>${nx.t}</b></span>` : ""}</span>`
      : `<span class="nx-cond"><ha-icon icon="${psEsc(icon)}"></ha-icon><b>${wet ? `${pop}%` : psEsc(pcWxText(st) || "")}</b></span>`;
    return `<div class="sk-sky sky-${band}"><div class="sk-stars"></div>${this._skLake(sky)}</div>
      <div class="sk-heroin nx-hero sky-${band}" id="sk-heroin">
        <div class="nx-htop"><div class="sk-greet" id="sk-greet"><div class="nx-hi">${this._skGreeting(now)}${who ? `, ${psEsc(who)}` : ""}</div></div>
          <div class="sk-ppl">${this._hdrPeople({ sky: true })}</div></div>
        <button class="sk-temp nx-temp" type="button" id="sk-temp" ${this._nxWxDoor()} aria-label="Weather${t == null ? "" : `, ${Math.round(t)} degrees`}${wet ? `, ${pop}% rain` : nx ? `, ${nx.say}` : ""}">
          <span class="nx-tn">${t == null ? "—" : `${Math.round(t)}°`}</span>${side}</button>${bar}
        ${this._skHas("desk") ? this._skHeroWeek() : ""}</div>${this._nxLakeMark()}`;
  }

  /* The desk's week stands up in the sky: one bar a day on one scale. */
  _skHeroWeek() {
    const sec = this._weatherSection();
    const rows = sec ? this._nxDays(7) : [];
    if (!rows.length) return "";
    const own = this._skTodayRange(), live = this._wxLive(sec);
    rows.forEach((d) => { if (d.today && own) { if (own.lo != null) d.lo = own.lo; if (own.hi != null) d.hi = own.hi; } });
    const v = rows.flatMap((d) => [d.lo, d.hi]).filter((x) => x != null);
    if (v.length < 2) return "";
    const lo = Math.min(...v), sp = Math.max(1, Math.max(...v) - lo), H = 62;
    const y = (x) => skClamp((x - lo) / sp) * H;
    return `<button class="nx-week" type="button" ${this._nxWxDoor("days")} aria-label="The week ahead">${rows.map((d) => {
      const has = d.lo != null && d.hi != null, pop = d.pop == null ? null : Math.round(d.pop);
      const b = has ? y(d.lo) : 0, t = has ? Math.max(b + 8, y(d.hi)) : 0;
      /* The live dot is wider than the end of the bar: near the high or the low, that number moves off it. */
      const at = has && d.today && live != null ? skClamp((live - d.lo) / Math.max(1, d.hi - d.lo)) : null, off = (gap) => (at == null ? 0 : Math.max(0, 9 - gap * (t - b)));
      return `<span class="nx-wd${d.today ? " today" : ""}"><span class="nx-wb">${has
        ? `<b style="bottom:${(t + 20 + off(1 - at)).toFixed(0)}px">${Math.round(d.hi)}°</b><i style="bottom:${(b + 20).toFixed(0)}px;height:${(t - b).toFixed(0)}px">${
          at != null ? `<u style="bottom:${(at * 100).toFixed(0)}%"></u>` : ""}</i><em style="bottom:${(b - off(at)).toFixed(0)}px">${Math.round(d.lo)}°</em>` : `<em style="bottom:20px">—</em>`
      }</span><strong>${psEsc(d.today ? "Today" : this._wxDow(d.ts, false))}</strong><small>${pop != null && pop >= 20 ? `${pop}%` : ""}</small></span>`;
    }).join("")}</button>`;
  }

  /* The slim rail has no room for the long name. */
  _skRailApps() { return super._skRailApps().replace("<span>Home Assistant</span>", "<span>HA</span>").replace(/<span class="sk-dv">[^<]*<\/span>/g, ""); }

  /* Three columns from 1100px, not 1500: the slim rail gives the room back. */
  _skHas(t) { return super._skHas(t === "wide" && this._nxThree ? "desk" : t); }
  _nxCols3(fn) { this._nxThree = true; try { return fn(); } finally { this._nxThree = false; } }
  _skHouse() { return this._nxCols3(() => super._skHouse()); }
  /* Dealt out by height so the three columns end together on one screen. */
  _skCols(cols, cls) {
    if (cls === "sk-babycols" && this._skHas("desk")) return this._nxBabyDesk(cols);
    return super._skCols(this._nxDeskCols(cols, cls) || cols, cls);
  }

  /* A rail drawn as wide as the card it is in keeps its strokes at the size
     they were written. */
  _skRail(s, big, opts) { return super._skRail(s, big, big && this._nxRailW ? { ...(opts || {}), w: this._nxRailW } : opts); }
  _skBabyHome() {
    if (this._skHas("desk")) this._nxRailW = 700;
    try { return super._skBabyHome(); } finally { this._nxRailW = 0; }
  }

  /* The desk shows both weeks outright, so each one IS its own door. */
  _skjDoors(m, face) {
    if (!this._skHas("desk")) return super._skjDoors(m, face);
    const html = this._skjWeekPanels(m), door = (k, l) => `<div data-sheet="${k}" role="button" tabindex="0" aria-label="${l}">`;
    return html.replace('<div class="sk-jwkp"><div>', `<div class="sk-jwkp">${door("sknap", "Naps")}`).replace("</div></div><div><div class=\"sk-jbars\"", `</div></div>${door("sknight", "Nights")}<div class="sk-jbars"`);
  }

  /* ---- Home ---- */
  _skHome(faults) {
    const out = [];
    const card = (key, body, extra) => { if (body) out.push(this._skCard(key, body, "", extra)); };
    this._skCtx = "home";
    try {
      const desk = this._skHas("desk");
      const strip = this._nxStrip(this._nxNeeds(faults));
      /* The desk has no dock to carry what is playing: it sits beside the strip. */
      const bar = desk ? this._miniHtml() : "", now = this._nxNow();
      if (desk) {
        /* No dock tray here, so with nothing to raise the log keeps a door. */
        const bell = strip ? "" : `<button class="nx-bell" type="button" data-sheet="notifications" aria-label="Notifications"><ha-icon icon="mdi:bell-outline"></ha-icon></button>`;
        const beside = (now ? 1 : 0) + (bar.match(/nx-mini/g) || []).length;
        out.push(`<div class="nx-top${beside > 1 ? " busy" : ""}">${strip}${now}${bar}${bell}</div>`);
      }
      else {
        if (strip) out.push(strip);
        if (now) out.push(now);
      }
      const baby = this._skSec("nursery") ? this._skBabyHome() : null;
      card("baby", baby && (baby.html || baby), "sk-pad sk-tap nx-baby");
      card("clim", this._nxClimHome(), "sk-pad sk-tap nx-clim");
      card("truck", this._nxCars(), "nx-cars");
      const g = this._nxGlyphs();
      if (g) out.push(g);
    } finally { this._skCtx = null; }
    return { html: out.join(""), pills: "" };
  }

  /* A temperature line on a floor of 3 degrees, so a still room looks still. */
  _nxSpark(id, W, H, span) {
    const pts = id ? this._skHist(id) : null;
    if (!pts || pts.length < 2) return `<svg class="nx-spk" viewBox="0 0 ${W} ${H}" aria-hidden="true"></svg>`;
    const p = pcDownsample(pts, 28).filter((q) => Number.isFinite(q.v));
    if (p.length < 2) return "";
    let lo = Math.min(...p.map((q) => q.v)), hi = Math.max(...p.map((q) => q.v));
    if (hi - lo < span) { const m = (hi + lo) / 2; lo = m - span / 2; hi = m + span / 2; }
    const t0 = p[0].t, t1 = p[p.length - 1].t || t0 + 1, pad = 5;
    const X = (t) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad * 2), Y = (v) => pad + (1 - (v - lo) / (hi - lo)) * (H - pad * 2);
    const z = p[p.length - 1];
    return `<svg class="nx-spk" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${p.map((q) => `${X(q.t).toFixed(1)},${Y(q.v).toFixed(1)}`).join(" ")}"/><circle cx="${X(z.t).toFixed(1)}" cy="${Y(z.v).toFixed(1)}" r="3.5"/></svg>`;
  }

  _nxGoal(C) {
    const off = C.mode === "off";
    const no = off || (C.goal == null && !C.band);
    const txt = off ? "Off" : C.band ? (Array.isArray(C.band) ? `${Math.round(C.band[0])}–${Math.round(C.band[1])}°` : `${Math.round(C.band.lo)}–${Math.round(C.band.hi)}°`) : C.goal == null ? "—" : `${Math.round(C.goal)}°`;
    return `<div class="nx-goal"><button class="sk-pm" type="button" data-step="-1" aria-label="Lower goal"${no ? " disabled" : ""}><ha-icon icon="mdi:minus"></ha-icon></button>
        <b class="${C.action === "heating" ? "heat" : C.action === "cooling" ? "cool" : ""}">${txt}</b>
        <button class="sk-pm" type="button" data-step="1" aria-label="Raise goal"${no ? " disabled" : ""}><ha-icon icon="mdi:plus"></ha-icon></button></div>`;
  }

  _nxRoom(x) {
    const off = x.t == null || !!x.via;
    return `<div class="nx-room${off ? " off" : ""}" title="${psEsc(x.r.name)}"><span class="nm">${psEsc(x.r.short || x.r.name)}</span><b>${off ? "—" : `${Math.round(x.t)}°`}</b>${
      off ? `<em>offline</em>` : this._nxSpark(x.r.temp, 104, 34, x.out ? 10 : 3)}</div>`;
  }

  /* Litres, whatever unit the gauge publishes; null when nothing reads. */
  _nxFuel(cfg, V, settings) {
    const h = this._hass;
    const id = cfg.fuel || V.fuel_entity;
    const raw = id ? pcNum(h, id) : null;
    const unit = id && h.states[id] ? String((h.states[id].attributes || {}).unit_of_measurement || "L").toLowerCase() : "l";
    const per = { gal: 3.785412, ml: .001, "m³": 1000, "ft³": 28.316847 }[unit] || 1;
    const eco = V.economy || {};
    const L = raw != null ? raw * per : skFinite(eco.litres);
    const tank = skFinite(V.tank_l);
    const mpg = skFinite(eco.mpg) != null ? skFinite(eco.mpg) : skFinite((settings || {}).mpg);
    if (L == null) return { pct: null, range: null };
    const range = mpg == null ? null : Math.round(L / 3.78541 * mpg);
    return { pct: tank ? skClamp(L / tank) * 100 : null, range, low: range != null && range < (cfg.fuel_low_mi || 30) };
  }

  _nxCars() {
    const cfgs = this._skVehCfgs();
    if (!cfgs.length) return "";
    this._skVehLoad();
    const rows = cfgs.map((cfg, i) => ({ cfg, slot: this._skVehSlot(i) })).filter((r) => r.slot.data && r.slot.data.v);
    if (!rows.length) return "";
    return `<div class="nx-carg" style="--n:${rows.length}">${rows.map(({ cfg, slot }) => {
      const V = slot.data.v, F = this._nxFuel(cfg, V, slot.data.settings);
      const odo = skFinite(V.odometer);
      return `<button class="nx-car${F.low ? " low" : ""}" type="button" data-sknav="${psEsc(this._skVehPath(cfg, V, cfgs.length > 1))}" aria-label="${psEsc(V.name || "Vehicle")}">
          ${this._skVehArt(slot)}<span class="nx-odo"><b>${odo == null ? "—" : Math.round(odo).toLocaleString("en-US")}</b> mi</span>
          <span class="nx-gas"><ha-icon icon="mdi:gas-station"></ha-icon><b>${F.pct == null ? "—" : `${Math.round(F.pct)}%`}</b><span>${F.range == null ? "" : `${F.range} mi left`}</span></span>
          <span class="nx-bar${F.pct == null ? " none" : ""}"><i style="width:${F.pct == null ? 0 : F.pct.toFixed(1)}%"></i></span></button>`;
    }).join("")}</div>`;
  }

  /* One glyph: a circle that can carry a ring, a value, a label. */
  _nxGlyph({ icon, v, label, pct, lit, n, attr, aria }) {
    const R = 22.5, C = 2 * Math.PI * R;
    return `<button class="nx-g${lit ? " lit" : ""}" type="button" ${attr} aria-label="${psEsc(aria || `${label} ${v}`)}"><span class="nx-gc">${
      pct == null ? "" : `<svg viewBox="0 0 48 48" aria-hidden="true"><circle class="tr" cx="24" cy="24" r="${R}"/><circle class="fl" cx="24" cy="24" r="${R}" stroke-dasharray="${(C * skClamp(pct / 100)).toFixed(1)} ${C.toFixed(1)}"/></svg>`
    }<ha-icon icon="${psEsc(icon)}"></ha-icon>${n ? `<i class="nx-gn">${n}</i>` : ""}</span><b>${psEsc(v)}</b><small>${psEsc(label)}</small></button>`;
  }

  _nxGlyphs() {
    const h = this._hass, g = [];
    const lsec = this._skSec("lights");
    if (lsec) {
      const ls = this._lightList(lsec).filter((l) => !l.gone), on = ls.filter((l) => l.on).length;
      g.push(this._nxGlyph({ icon: "mdi:lightbulb", v: ls.length ? on ? String(on) : "Off" : "—", label: "Lights", lit: on > 0, attr: `data-sktab="house" data-skto="sk-c-lights"`, aria: `Lights, ${on} on` }));
    }
    const dc = this._skDinCfg(), D = dc && this._skDinner();
    if (D) {
      const mins = D.dish ? skDinTime(D.dish.time) : null;
      const v = D.kind === "none" ? "—" : D.kind === "nothing" ? "Plan" : D.kind === "made" ? "Made" : D.kind === "tomorrow" ? "Tmrw" : mins == null ? "Set" : `${mins}m`;
      g.push(this._nxGlyph({ icon: "mdi:silverware-fork-knife", v, label: "Dinner", attr: dc.app ? `data-sknav="${psEsc(String(dc.app))}"` : "",
        aria: D.dish ? `Dinner: ${D.dish.name || D.dish.short}` : "Dinner, nothing planned" }));
    }
    if (this._skCalCfg && this._skCalCfg()) {
      const now = this._skNow(), broken = this._skCalBroken(), n = this._skCalEv ? this._skCalNext(now) : null;
      let v = "—", aria = "Calendar";
      if (n && n.now) { v = "Now"; aria = `Now: ${n.e.title}`; }
      else if (n) { const k = skCalClock(n.e.t0); v = `${k.n}${k.ap}`; aria = `Next: ${n.e.title} at ${v}`; }
      else if (this._skCalEv && !broken.length) { v = "Free"; aria = "Free the rest of today"; }
      const due = this._nxDue();
      if (due) aria += `, ${due} reminder${due === 1 ? "" : "s"} due`;
      g.push(this._nxGlyph({ icon: "mdi:calendar-blank", v, label: "Today", n: due, attr: `data-sheet="cal"`, aria }));
    }
    const crew = this._skSec("crew") || {};
    const vac = crew.vacuum;
    if (vac && vac.entity) {
      const st = pcState(h, vac.entity), run = st === "cleaning" || st === "returning";
      const p = run ? pcNum(h, vac.progress) : pcNum(h, vac.battery);
      g.push(this._nxGlyph({ icon: "mdi:robot-vacuum", v: p == null ? "—" : `${Math.round(p)}%`, pct: p == null ? 0 : p, lit: run, label: vac.name || "Vacuum", attr: `data-sktab="house" data-skto="sk-c-crew"` }));
    }
    const lit = crew.litter;
    if (lit && lit.waste_drawer) {
      const p = pcNum(h, lit.waste_drawer);
      g.push(this._nxGlyph({ icon: "mdi:cat", v: p == null ? "—" : `${Math.round(p)}%`, pct: p == null ? 0 : p, label: "Litter", attr: `data-sktab="house" data-skto="sk-c-litter"` }));
    }
    return g.length ? `<div class="nx-glyphs">${g.join("")}</div>` : "";
  }

  /* Apps: icon cards, drawn by the same code every app's own drawer uses
     (house/house-nav.js, bundled ahead of src/), so the drawer is one thing
     wherever it opens. */
  _skAppsFan() {
    if (this._skHas("tab") || !NX_HOUSE) return "";
    const on = this._skFanOpen() === "apps" ? 0 : -1;
    const H = this._hass;
    const card = (a, attr) => { const t = NX_HOUSE.tile(a, H, true); return `<button class="sk-fanb hn-c" type="button" ${attr} aria-label="${psEsc(a.name + (t.say ? ", " + t.say : ""))}" tabindex="${on}">${t.html}</button>`; };
    return this._skApps().map((a, n) => card(a, `data-skapp="${n}"`)).join("")
      + card({ name: "Notifications", art: "notes", count: this._logOpenCount ? this._logOpenCount() : 0 }, `data-sheet="notifications" data-skfanx="1"`)
      + card({ name: "Home Assistant", art: "ha" }, `data-skmenu="1" data-skfanx="1"`);
  }

  /* ---- the Ledger: a week on one temperature scale ---- */
  _skWeekRail(rowsIn) {
    const sec = this._weatherSection();
    const rows = rowsIn || this._nxDays((sec && sec.days) || 7);
    if (!rows.length) return `<div class="sk-empty">${this._wxFcErr ? "The forecast would not load" : "Reading the forecast…"}</div>`;
    const vals = rows.flatMap((d) => [d.lo, d.hi]).filter((v) => v != null);
    if (!vals.length) return `<div class="sk-empty">The forecast carried no temperatures</div>`;
    const live = sec ? this._wxLive(sec) : null;
    /* By evening the provider has dropped today's high; the day's own range has it. */
    const own = !rowsIn || rows.some((d) => d.today && (d.lo == null || d.hi == null)) ? this._skTodayRange() : null;
    /* Ahead, today is the one range the hero draws: what has been measured, widened by what is forecast. */
    const either = (mine, v) => (rowsIn ? (v == null ? mine : v) : (mine == null ? v : mine));
    if (own) { rows.forEach((d, i) => { if (d.today) rows[i] = { ...d, lo: either(own.lo, d.lo), hi: either(own.hi, d.hi) }; }); vals.push(...[own.lo, own.hi].filter((v) => v != null)); }
    const lo = Math.min(...vals, live == null ? Infinity : live), hi = Math.max(...vals, live == null ? -Infinity : live), sp = Math.max(1, hi - lo);
    const X = (v) => skClamp((v - lo) / sp) * 100;
    const sn = rowsIn ? null : this._nxSnow();
    return `<div class="nx-ledger">${rows.map((d) => {
      const pop = d.pop == null ? null : Math.round(d.pop);
      const has = d.lo != null && d.hi != null, ds = sn && sn.days.find((x) => new Date(x.t * 1000).toDateString() === new Date(d.ts).toDateString());
      return `<div class="nx-day${d.today ? " today" : ""}"><b>${psEsc(d.today ? "Today" : this._wxDow(d.ts, false))}</b>${ds || d.condition ? `<ha-icon icon="${psEsc(ds ? (snLikely(ds) ? "mdi:weather-snowy" : "mdi:weather-partly-snowy") : pcWxIcon(d.condition))}"></ha-icon>` : `<span></span>`}
          <span class="lo">${d.lo == null ? "—" : `${Math.round(d.lo)}°`}</span><span class="nx-lt${has ? "" : " none"}">${has ? `<i style="clip-path:inset(0 ${(100 - X(d.hi)).toFixed(1)}% 0 ${X(d.lo).toFixed(1)}% round 4px)"></i>` : ""}${d.today && live != null ? `<u style="left:${X(live).toFixed(1)}%"></u>` : ""}</span>
          <span class="hi">${d.hi == null ? "—" : `${Math.round(d.hi)}°`}</span><span class="pop${snLikely(ds) ? " snow" : ""}">${snLikely(ds) ? snIn(ds) : pop != null && pop >= 20 ? `${pop}%` : ""}</span></div>`;
    }).join("")}</div>`;
  }

  /* The snow odds the Weather app keeps (89v), asked for only while the weather
     page is up. The page repaints when they arrive; no answer draws no snow. */
  _nxSnow() {
    const c = this._hass && this._hass.config;
    if (!c || c.latitude == null || c.longitude == null || this._sheet !== "wx") return null;
    const had = snHeld(c.latitude, c.longitude).d;
    snGet(c.latitude, c.longitude).then((d) => { if ((d && d.at) !== (had && had.at) && this._sheet === "wx") this._render(); });
    return had;
  }

  /* "Snow Sun 9p · 0–2″", for the line beside the temperature, once it is
     more likely than not. A maybe is the ledger's icon and no more. */
  _nxSnowSay() {
    const d = this._nxSnow(), s = d && d.storm, now = Date.now();
    if (!snLikely(s) || s.to * 1000 <= now) return "";
    const hr = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "numeric" }).replace(/\s/g, "").replace(/M$/i, "").toLowerCase();
    const at = (t) => (new Date(t * 1000).toDateString() === new Date(now).toDateString() ? "" : `${this._wxDow(t * 1000, false)} `) + hr(t);
    return `${s.from * 1000 <= now ? `Snow to ${at(s.to)}` : `Snow ${at(s.from)}`} · ${snIn(s)}`;
  }

  /* The dot at the left edge is NOW, so it sits on the reading in the headline, not on the hour's forecast. */
  _skWxHours() {
    const sec = this._weatherSection(), live = sec ? this._wxLive(sec) : null, was = this._wxHrs;
    if (live == null || !was || !was.length) return super._skWxHours();
    try {
      this._wxHrs = [{ ...was[0], t: live }, ...was.slice(1)];
      return super._skWxHours();
    } finally { this._wxHrs = was; }
  }

  /* When the wet spell that is on (or next) starts or ends, off the hourly run. */
  _nxRain() {
    const hrs = (this._wxHrs || []).filter((x) => x && x.ts);
    const wet = (x) => x.pop != null && x.pop >= 40;
    const hour = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric" }).replace(/\s/g, "").replace(/M$/i, "").toLowerCase();
    const i = hrs.findIndex(wet);
    if (i < 0) return "";
    if (i > 0) return `Rain at ${hour(hrs[i].ts)}`;
    const j = hrs.findIndex((x) => !wet(x));
    return j < 0 ? "Rain all day" : `Rain to ${hour(hrs[j].ts)}`;
  }

  /* Weather: now, the next day by the hour, the week, four small facts, and
     the lake, whose Home tile this page replaced. */
  _skWxSheet() {
    const sec = this._weatherSection();
    if (!sec) return "";
    const h = this._hass, live = this._wxLive(sec);
    const st = sec.forecast && h.states[sec.forecast], feels = sec.feels_from && h.states[sec.feels_from];
    const pick = (k) => { const v = feels ? pcNumOf(feels, k) : null; return v == null ? (st ? pcNumOf(st, k) : null) : v; };
    const rail = this._wxRail(sec);
    let body;
    if (rail === "history") {
      const rows = this._wxHistRows(live).map((d) => ({ ts: d.ts, lo: d.min, hi: d.max, today: !!d.partial }));
      body = rows.length ? this._skWeekRail(rows) : `<div class="sk-empty">${this._wxStatsErr ? "The record would not load" : "Reading the record…"}</div>`;
    } else body = this._skWeekRail();
    const facts = [];
    const fact = (icon, v, label) => facts.push(`<div class="nx-fact"><ha-icon icon="${icon}"></ha-icon><b>${v}</b><small>${label}</small></div>`);
    const app = pick("apparent_temperature"), hum = pick("humidity"), ws = pick("wind_speed");
    if (app != null) fact("mdi:thermometer", `${Math.round(app)}°`, "Feels");
    if (hum != null) fact("mdi:water-percent", `${Math.round(hum)}%`, "Humidity");
    if (ws != null) fact("mdi:weather-windy", String(Math.round(ws)), psEsc((((feels || st || {}).attributes) || {}).wind_speed_unit || "Wind"));
    const sun = sec.sun && h.states[sec.sun];
    if (sun) {
      const up = sun.state === "above_horizon", d = new Date(up ? sun.attributes.next_setting : sun.attributes.next_rising);
      if (!isNaN(d.getTime())) fact(up ? "mdi:weather-sunset-down" : "mdi:weather-sunset-up", psEsc(skShortTime(d).replace(/\s*(am|pm)$/, "")), up ? "Sunset" : "Sunrise");
    }
    const lake = this._config.lake ? this._skLakeTile() : "";
    const cond = st ? st.state : null, snow = this._nxSnowSay(), rain = snow || this._nxRain();
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet tall nx-wx">
        <div class="ps-sheeth"><span class="ps-lbl">Weather</span>${this._skSheetClose()}</div>
        <div class="sk-lt">
          <div class="nx-wnow"><b>${live == null ? "—" : `${Math.round(live)}°`}</b><span><ha-icon icon="${psEsc(snow ? "mdi:weather-snowy" : pcWxIcon(cond))}"></ha-icon>${psEsc(rain || pcWxText(cond) || "")}</span></div>
          <div class="sk-ltc nx-hrs">${this._skWxHours()}</div>
          <div class="sk-ltc"><div class="sk-seg sm sk-ltseg nx-seg" role="tablist">
            <button type="button" role="tab" data-wxrail="forecast" aria-selected="${rail === "forecast"}">Next 7 days</button>
            <button type="button" role="tab" data-wxrail="history" aria-selected="${rail === "history"}">Last 7 days</button></div>${body}</div>
          <div class="nx-facts">${facts.join("")}</div>
          ${lake ? `<div class="nx-lake">${lake}</div>` : ""}
        </div></div>`;
  }

  /* A sheet card's heading: words, no coloured tile. */
  _skShHead(icon, name, right, col) {
    return `<div class="nx-sh"><b>${psEsc(name)}</b>${right || ""}</div>`;
  }
}
