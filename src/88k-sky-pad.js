/* ============================================================================
 * purdy-pad-card — the kitchen iPad (approved canvas "Kitchen iPad v2", 12-11)
 *
 * A SUBCLASS of Skylight, for the reason Skylight is one of the shell: every
 * sheet, tab, app link, light gesture and derivation is inherited, so the
 * only thing this file writes is the HOME SCREEN. Everything a tap opens —
 * the weather sheet, the Joel tab, the lights sheet, Kitchen, Climate — is
 * Skylight's own, at the iPad's width (the rail + drawer layout).
 *
 * `from: <dashboard url_path>` reads the Skylight card's config off that
 * dashboard at load and lays this card's own keys over it, so the iPad never
 * carries a second copy of 23 KB of config that would drift from the phone.
 *
 *   pad:
 *     nanny: input_boolean.nanny_here   # on → the nanny face
 *     lights: [light.a, light.b, ...]   # the four room toggles
 *
 * Faces, by the clock and the nanny switch (one at a time, never a blend):
 *   morning  5:00   Joel (last night) · Climate · the week
 *   day      9:00   Joel · Climate · tiles (dinner, lights, Jeeves, litter)
 *   dinner  16:30   tonight's dish · Climate · room lights
 *   bed     19:30   (dark) Joel · Climate · room lights
 *   night   22:00   black, a dim clock; a tap shows the bed face for a minute
 *   nanny           black; a tap shows Climate · the week · room lights for
 *                   two minutes. NO Joel anywhere on it — the nanny does not
 *                   know the door tracks his naps, and that is ours to tell.
 *
 * A full-black screen on the 12.9" mini-LED panel switches its dimming zones
 * off, so "black" reads as off. iPadOS lets no app turn the panel off.
 *
 * Left on a tab or a sheet, the iPad comes back to its face after three
 * minutes untouched: a kitchen display is looked at, not used.
 * ========================================================================== */

const PAD_IDLE_MS = 180000;

class PurdyPadCard extends PurdySkyCard {
  static getStubConfig() {
    return { from: "skylight-phone", pad: { nanny: "input_boolean.nanny_here" } };
  }

  constructor() {
    super();
    this._pdSrc = null;
    this._pdWake = 0;
    this._pdTouch = Date.now();
    if (this.shadowRoot && this.shadowRoot.addEventListener) {
      this.shadowRoot.addEventListener("pointerdown", () => { this._pdTouch = Date.now(); }, { capture: true, passive: true });
    }
  }

  setConfig(config) {
    const c = config || {};
    this._pdOwn = c;
    if (c.from && !this._pdSrc) {
      this._pdWaiting = true;
      super.setConfig({ ...c, sections: [] });
      return;
    }
    super.setConfig(this._pdMerge(c));
  }

  _pdMerge(c) {
    const base = this._pdSrc || {};
    const out = { ...base, ...c, type: c.type || base.type };
    delete out.from;
    delete out.pad_home;
    out.pad = { ...(base.pad || {}), ...(c.pad || {}) };
    return out;
  }

  set hass(h) {
    if (this._pdWaiting) {
      this._pdHass = h;
      if (!this._pdLoading) this._pdLoad();
      return;
    }
    super.hass = h;
  }

  get hass() { return super.hass; }

  /* Lovelace's own read of the other dashboard. A missing dashboard or card
     says so on the screen — never a half-configured face. */
  async _pdLoad() {
    this._pdLoading = true;
    const from = this._pdOwn.from;
    try {
      const cfg = await this._pdHass.callWS({ type: "lovelace/config", url_path: from });
      const card = this._pdFind(cfg);
      if (!card) throw new Error(`no purdy-sky-card on /${from}`);
      this._pdSrc = card;
      this._pdErr = null;
    } catch (e) {
      this._pdErr = String((e && e.message) || e);
    }
    this._pdLoading = false;
    if (this._pdErr) {
      this.shadowRoot.innerHTML = `<div style="padding:40px;font:16px system-ui;color:#c92a2a">Kitchen iPad: could not read /${psEsc(from || "")} — ${psEsc(this._pdErr)}</div>`;
      return;
    }
    this._pdWaiting = false;
    super.setConfig(this._pdMerge(this._pdOwn));
    super.hass = this._pdHass;
  }

  _pdFind(node) {
    if (!node || typeof node !== "object") return null;
    if (node.type === "custom:purdy-sky-card") return node;
    for (const k of ["views", "cards", "sections", "card"]) {
      const v = node[k];
      for (const x of [].concat(v || [])) {
        const hit = this._pdFind(x);
        if (hit) return hit;
      }
    }
    return null;
  }

  /* The iPad is already where it should be. */
  _skPadHome() {}

  _mount() {
    super._mount();
    const st = document.createElement("style");
    st.textContent = PAD_STYLES;
    this.shadowRoot.appendChild(st);
  }

  /* ------------------------------------------------------------ faces --- */

  _pdCfg() { return (this._config && this._config.pad) || {}; }

  _pdNanny() {
    const id = this._pdCfg().nanny || "input_boolean.nanny_here";
    return pcState(this._hass, id) === "on";
  }

  /* The face the clock and the nanny switch call for. `_pdForce` is a pin
     for dev/shoot only. */
  _pdFace(now) {
    if (this._pdForce) return this._pdForce;
    if (this._pdNanny()) return "nanny";
    const t = now.getHours() * 60 + now.getMinutes();
    if (t < 300 || t >= 1320) return "night";
    if (t < 540) return "morning";
    if (t < 990) return "day";
    if (t < 1170) return "dinner";
    return "bed";
  }

  /* Night and nanny are black until a tap; a tap shows a face for a while. */
  _pdState(now) {
    const face = this._pdFace(now);
    const awake = Date.now() < this._pdWake || !!this._sheet;
    if (face === "night") return { face: awake ? "bed" : "night", black: !awake };
    if (face === "nanny") return { face: "nanny", black: !awake };
    return { face, black: false };
  }

  _skDark() {
    if (this._skView() === "home" && this._hass) {
      const s = this._pdState(new Date(this._nowMs ? this._nowMs() : Date.now()));
      if (s.face === "bed" || s.face === "night" || s.black) return true;
    }
    return super._skDark();
  }

  _render() {
    if (this._pdWaiting || !this._config || !this._hass) return;
    /* Home after three minutes untouched, from any tab or sheet. Off a tick,
       never a timer of its own. */
    if ((this._skTab !== "home" || this._mode || this._sheet) && !this._dragging
        && Date.now() - this._pdTouch > PAD_IDLE_MS) {
      this._pdTouch = Date.now();
      this._sheet = null;
      this._skGo("home");
      return;
    }
    const home = this._skView() === "home";
    if (this.toggleAttribute && this.hasAttribute && this.hasAttribute("data-pd-home") !== home) this.toggleAttribute("data-pd-home", home);
    super._render();
    if (home && this._mounted) this._pdBind();
  }

  /* ------------------------------------------------------------- hero --- */

  _skHero(now, faults) {
    const c = this._config;
    const h = this._hass;
    const sky = this._skClock(now);
    const band = this._skBand(sky);
    const t = c.weather_temp != null ? pcNum(h, c.weather_temp) : null;
    const st = pcState(h, c.weather);
    const r = this._skTodayRange();
    let today = "";
    if (r.lo != null || r.hi != null) {
      const lo = r.lo == null ? r.hi : r.lo, hi = r.hi == null ? r.lo : r.hi;
      const vals = [lo, hi].concat(t == null ? [] : [t]);
      const dLo = Math.min(...vals) - 1, dHi = Math.max(...vals) + 1, span = Math.max(1, dHi - dLo);
      const pct = (v) => ((v - dLo) / span) * 100;
      today = `<div class="sk-today pd-today" role="img" aria-label="Today ${r.lo == null ? "" : Math.round(r.lo) + "° to "}${r.hi == null ? "" : Math.round(r.hi) + "°"}">
          <b class="lo">${r.lo == null ? "—" : Math.round(r.lo) + "°"}</b>
          <span class="sk-cap"><span class="sk-capfill" style="left:${pct(lo).toFixed(1)}%;width:${Math.max(3, pct(hi) - pct(lo)).toFixed(1)}%"></span>${
            t == null ? "" : `<i style="left:${pct(t).toFixed(1)}%"></i>`}</span>
          <b class="hi">${r.hi == null ? "—" : Math.round(r.hi) + "°"}</b></div>`;
    }
    const nanny = this._pdState(now).face === "nanny";
    const who = nanny ? "" : this._who();
    const chips = (nanny ? "" : this._skFaultChips(faults)) + this._skWetChip();
    const clock = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const m = clock.match(/^(\d{1,2}:\d{2})\s*([AaPp]\.?[Mm]\.?)?/);
    const hm = m ? m[1] : clock, ap = m && m[2] ? m[2].replace(/\./g, "").toUpperCase() : "";
    return `
      <div class="sk-sky sky-${band}"><div class="sk-stars"></div>${this._skLake(sky)}</div>
      <div class="sk-heroin pd-heroin sky-${band}" id="sk-heroin">
        <div class="pd-left">
          <div class="sk-hi pd-hi">${this._skGreeting(now)}${who ? `, ${psEsc(who)}` : ""}</div>
          <div class="pd-clock">${psEsc(hm)}${ap ? `<small>${psEsc(ap)}</small>` : ""}</div>
          <div class="sk-date pd-date">${psEsc(now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }))}</div>
          ${chips ? `<div class="sk-hchips pd-chips">${chips}</div>` : ""}
        </div>
        <div class="pd-right">
          ${nanny ? "" : `<div class="sk-ppl pd-ppl">${this._hdrPeople({ sky: true })}</div>`}
          <button class="sk-temp pd-temp" type="button" id="sk-temp" data-sheet="wx" aria-label="Weather: ${t == null ? "no reading" : Math.round(t) + " degrees"}">
            <span class="sk-tn">${t == null ? `<span class="ps-nodata">—</span>` : `${Math.round(t)}<sup>°</sup>`}</span>
            <span class="sk-tc"><ha-icon icon="${pcWxIcon(st)}"></ha-icon><span>${psEsc(pcWxText(st) || "")}</span></span>
          </button>
          ${today}
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------ cards --- */

  _pdSlots(face) {
    return {
      morning: ["joel", "clim", "week"],
      day: ["joel", "clim", "tiles"],
      dinner: ["tonight", "clim", "lights"],
      bed: ["joel", "clim", "lights"],
      nanny: ["clim", "week", "lights"],
    }[face] || ["clim", "week", "lights"];
  }

  _pdCard(key, face) {
    if (key === "joel") return this._skSec("nursery") ? this._skCard("joel", this._skJoelHome(), "", "sk-pad sk-tap pd-card") : "";
    if (key === "clim") return this._skClim() ? this._skCard("clim", this._skClimateHome(), "", "sk-pad sk-tap pd-card") : "";
    if (key === "week") {
      if (!this._weatherSection()) return "";
      return this._skCard("week", `<div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-cool)"><ha-icon icon="mdi:weather-partly-cloudy"></ha-icon></span><span class="sk-hn">This week</span></div>
          <div class="sk-week pd-week" data-sheet="wx" role="button" tabindex="0">${this._skWeekRail()}</div>`, "", "sk-pad pd-card");
    }
    if (key === "tiles" || key === "dinner") {
      this._skTiles();
      const T = this._skT || {};
      const keys = key === "dinner" ? ["dinner"] : ["dinner", "lights", "vac", "litter"];
      const got = keys.map((k) => T[k]).filter(Boolean);
      if (!got.length) return key === "dinner" ? this._pdCard("week", face) : "";
      return `<div class="sk-tiles pd-tiles n${got.length}" id="sk-c-${key}" data-skc="${key}">${got.join("")}</div>`;
    }
    if (key === "lights") return this._pdLights(face);
    if (key === "tonight") return this._pdTonight() || this._pdCard("week", face);
    return "";
  }

  /* Dinner, as the face's lead: the app's own drawing of the dish, large.
     Same states as Skylight's tile (_skDinner decides); a dash, never
     "nothing planned", when the kitchen has not reported today. */
  _pdTonight() {
    const c = this._skDinCfg && this._skDinCfg();
    const D = c && this._skDinner();
    if (!D) return "";
    const go = c.app ? ` data-sknav="${psEsc(String(c.app))}" role="link" tabindex="0"` : "";
    const hd = (t) => `<div class="sk-hd"><span class="sk-ico" style="--c:var(--hot, #E8590C)"><ha-icon icon="mdi:silverware-fork-knife"></ha-icon></span><span class="sk-hn">${t}</span><ha-icon class="pd-chev" icon="mdi:chevron-right"></ha-icon></div>`;
    if (D.kind === "none" || D.kind === "nothing") {
      const none = D.kind === "none";
      return `<div class="sk-card sk-pad pd-card sk-dntile pd-din empty" id="sk-c-tonight" data-skc="tonight"${go}>${hd("Tonight")}
          <div class="pd-dinart"><ha-icon icon="mdi:silverware-variant"></ha-icon></div>
          <div class="pd-dinn">${none ? `<span class="ps-nodata">—</span>` : D.planned ? "Nothing planned tonight" : "Plan the week"}</div>
          <div class="pd-dins">${none ? "No reading from the kitchen" : `${D.planned || 0} nights planned this week`}</div></div>`;
    }
    const d = D.dish;
    const svg = skDinSvg(d.svg);
    const mins = skDinTime(d.time);
    const later = D.kind === "tomorrow";
    return `<div class="sk-card sk-pad pd-card sk-dntile pd-din ${D.kind}" id="sk-c-tonight" data-skc="tonight"${go}>${hd(later ? "Tomorrow" : "Tonight")}
        <div class="pd-dinart">${svg || `<ha-icon icon="mdi:silverware-fork-knife"></ha-icon>`}</div>
        <div class="pd-dinn">${psEsc(d.name || d.short || d.recipe || "")}${D.kind === "made" ? ` <ha-icon class="pd-made" icon="mdi:check-circle"></ha-icon>` : ""}</div>
        <div class="pd-dins">${mins == null ? "" : `<b>${mins}</b> min`}</div></div>`;
  }

  /* The room toggles: big, one tap each. Not the light rows — a drag that
     dims is a gesture to learn, and the nanny should not have to. The rows
     are one tap further, in the lights sheet. */
  _pdLights(face) {
    const lsec = this._skSec("lights");
    if (!lsec) return "";
    const all = this._lightList(lsec);
    const want = Array.isArray(this._pdCfg().lights) ? this._pdCfg().lights : null;
    const pick = (want ? want.map((id) => all.find((l) => l.id === id)) : all.filter((l) => !l.cfg.protect && /^light\./.test(l.id)))
      .filter((l) => l && !l.gone).slice(0, 4);
    if (!pick.length) return "";
    const lit = pick.filter((l) => l.on).length;
    const rooms = pick.map((l) => {
      const rgb = skKelvin(l.kelvin || 2700);
      return `<button class="pd-room${l.on ? " on" : ""}" type="button" data-pdlt="${psEsc(l.id)}" aria-pressed="${l.on}" style="--g:${rgb}">
          <ha-icon icon="${psEsc(l.cfg.icon || (l.on ? "mdi:lightbulb-on" : "mdi:lightbulb-outline"))}"></ha-icon>
          <span class="pd-rn">${psEsc(l.name)}</span><span class="pd-rv">${l.on ? (l.dimmable ? `${Math.round(l.bri)}%` : "On") : "Off"}</span></button>`;
    }).join("");
    return `<div class="sk-card sk-pad pd-card pd-lights" id="sk-c-pdl" data-skc="pdl">
        <div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-lamp)"><ha-icon icon="mdi:lightbulb-outline"></ha-icon></span><span class="sk-hn">Lights</span>
          <button class="pd-more" type="button" data-sheet="lights" aria-label="All lights">${lit} on<ha-icon icon="mdi:chevron-right"></ha-icon></button></div>
        <div class="pd-rooms n${pick.length}">${rooms}</div></div>`;
  }

  /* --------------------------------------------------------- the dock --- */

  _pdDock(face) {
    const apps = this._skApps();
    const app = (a, n) => `<button class="pd-db" type="button" data-skapp="${n}" style="--c:${psEsc(a.color || "var(--ps-dim)")}"><span class="pd-ai"><ha-icon icon="${psEsc(a.icon || "mdi:application-outline")}"></ha-icon></span><span>${psEsc(a.name)}</span></button>`;
    const tab = (key, name, icon, c) => `<button class="pd-db" type="button" data-sktab="${key}" style="--c:${c}"><span class="pd-ai"><ha-icon icon="${icon}"></ha-icon></span><span>${psEsc(name)}</span></button>`;
    let items;
    if (face === "nanny") {
      const ci = apps.findIndex((a) => /climate/i.test(a.name) || a.path === (this._skSec("climate") || {}).app);
      items = `<button class="pd-db" type="button" data-sheet="lights" style="--c:var(--sk-lamp)"><span class="pd-ai"><ha-icon icon="mdi:lightbulb-outline"></ha-icon></span><span>Lights</span></button>`
        + (ci >= 0 ? app(apps[ci], ci) : "");
    } else {
      const tabs = this._skTabs().filter((t) => t.key !== "home");
      const col = { joel: "var(--ps-deep)", climate: "var(--ps-heat)", media: "var(--sk-media)", house: "var(--sk-lamp)" };
      items = tabs.map((t) => tab(t.key, t.key === "joel" ? this._skTabName("joel") : t.name, t.icon, col[t.key] || "var(--ps-dim)")).join("")
        + `<span class="pd-sep"></span>` + apps.map(app).join("");
    }
    return `<nav class="pd-dock" aria-label="Apps"><button class="pd-orb" type="button" data-sktab="home" aria-label="Home"><ha-icon icon="mdi:home-variant"></ha-icon></button>${items}</nav>`;
  }

  /* ------------------------------------------------------------- home --- */

  _skHome(faults) {
    const now = new Date(this._nowMs ? this._nowMs() : Date.now());
    const S = this._pdState(now);
    let cards = [];
    this._skCtx = "home";
    try {
      cards = this._pdSlots(S.face).map((k) => this._pdCard(k, S.face)).filter(Boolean);
    } finally {
      this._skCtx = null;
    }
    const black = !S.black ? "" : `<button class="pd-black ${psEsc(this._pdFace(now))}" type="button" data-pdwake="1" aria-label="Show the screen">${
      this._pdFace(now) === "night" ? `<span class="pd-nclock">${psEsc(now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}</span>` : ""}</button>`;
    return {
      html: `<div class="pd-grid n${cards.length}" data-face="${S.face}">${cards.join("")}</div>${this._pdDock(S.face)}${black}`,
      pills: "",
    };
  }

  _pdBind() {
    this._each("[data-pdwake]", (el) => el.addEventListener("click", (e) => {
      e.stopPropagation();
      this._pdWake = Date.now() + (this._pdFace(new Date()) === "nanny" ? 120000 : 60000);
      this._render();
    }));
    this._each("[data-pdlt]", (el) => el.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = el.dataset.pdlt;
      if (!id || !this._hass) return;
      this._pdWake = Math.max(this._pdWake, Date.now() + 60000);
      this._hass.callService("homeassistant", "toggle", { entity_id: id });
    }));
  }
}

const PAD_STYLES = `
  :host([data-pd-home]) .sk-foot, :host([data-pd-home]) .sk-bar, :host([data-pd-home]) .sk-safepad { display: none !important; }
  /* Pinned to the SCREEN, not sized to 100dvh: in the Home Assistant app's
     kiosk view the card starts below an offset the viewport does not know
     about, so a 100dvh column ran its foot under the dock and off the glass
     (2026-12-11, on the iPad itself). The dock is fixed to the same box. */
  :host([data-pd-home]) .sk { display: block; max-width: none; position: fixed; inset: 0; height: auto; overflow: hidden; z-index: 1; }
  /* The CARDS keep their natural height and the SKY gives way (v1.138.2):
     rows sized off the screen let a card's content push past its row on a
     shorter viewport than the one it was drawn at, straight under the dock. */
  :host([data-pd-home]) .sk-view[data-v="home"] { padding: 0; height: 100%; display: flex; flex-direction: column; }
  :host([data-pd-home]) .sk-hero { margin-top: 0; padding-top: 0; min-height: 250px; height: auto; flex: 1 1 0; }
  :host([data-pd-home]) .sk-sky, :host([data-pd-home]) .sk-fx { --lk-s: 1.1; --lk-h: 200px; --lk-hz: 104px; }
  :host([data-pd-home]) .pd-heroin { display: flex !important; flex-direction: row !important; justify-content: space-between; align-items: flex-start; height: 100%; box-sizing: border-box;
    padding: calc(34px + env(safe-area-inset-top, 0px)) 48px 0 !important; gap: 24px; }
  :host([data-pd-home]) #sk-home { flex: none; display: flex; flex-direction: column; padding: 0 !important; margin: 0 !important; gap: 0; max-width: none; }
  :host([data-pd-home]) .sk-st { display: none; }
  .pd-left { display: flex; flex-direction: column; min-width: 0; }
  .pd-hi { font-size: var(--pc-fs-xl) !important; }
  .pd-clock { font-size: 148px; font-weight: 200; letter-spacing: -.045em; line-height: .92; margin: 6px 0 4px -6px; font-variant-numeric: tabular-nums; }
  .pd-clock small { font-size: var(--pc-fs-2xl); font-weight: 500; letter-spacing: 0; margin-left: 10px; color: var(--si2); }
  .pd-date { font-size: var(--pc-fs-lg) !important; color: var(--si2); }
  .pd-chips { margin-top: 12px; }
  .pd-right { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; min-width: 260px; }
  .pd-temp { align-self: flex-end; }
  .pd-today { width: 280px; }
  .pd-grid { flex: none; height: auto; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; padding: 0 48px calc(136px + env(safe-area-inset-bottom, 0px)); margin-top: -40px; grid-auto-rows: auto; align-items: stretch; position: relative; z-index: 3; }
  .pd-grid.n2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pd-grid.n1 { grid-template-columns: minmax(0, 520px); justify-content: center; }
  .pd-card { min-width: 0; overflow: hidden; display: flex; flex-direction: column; margin: 0 !important; }
  .pd-week { flex: 1; display: flex; align-items: center; }
  .pd-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 14px; min-height: 0; margin: 0 !important; }
  .pd-tiles.n1 { grid-template-columns: minmax(0, 1fr); }
  .pd-tiles.n1 > .sk-tile, .pd-tiles.n2 > .sk-tile { grid-row: span 2; }
  .pd-tiles > .sk-tile { min-height: 0; height: auto; }
  .pd-chips .sk-wet { margin-left: 0; }
  .pd-din { cursor: pointer; }
  .pd-chev { margin-left: auto; --mdc-icon-size: 20px; color: var(--ps-dim); }
  .pd-dinart { flex: 1; min-height: 0; display: grid; place-items: center; padding: 6px 0; }
  .pd-dinart svg { width: 100%; height: 100%; max-height: 260px; }
  .pd-dinart ha-icon { --mdc-icon-size: 96px; color: var(--ps-dim); opacity: .5; }
  .pd-dinn { font-size: var(--pc-fs-xl); font-weight: 650; letter-spacing: -.01em; text-align: center; }
  .pd-made { --mdc-icon-size: 22px; color: var(--ps-good); vertical-align: -3px; }
  .pd-dins { font-size: var(--pc-fs-md); color: var(--ps-dim); text-align: center; margin-top: 4px; min-height: 1.4em; }
  .pd-dins b { font-size: var(--pc-fs-2xl); font-weight: 300; color: var(--ps-text); }
  .pd-more { margin-left: auto; display: inline-flex; align-items: center; gap: 2px; border: 0; background: none; font: inherit; font-size: var(--pc-fs-sm);
    font-weight: 600; color: var(--ps-dim); cursor: pointer; padding: 6px 0 6px 10px; }
  .pd-more ha-icon { --mdc-icon-size: 18px; }
  .pd-rooms { flex: 1; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 12px; margin-top: 12px; min-height: 0; }
  .pd-rooms.n1 { grid-template-columns: minmax(0, 1fr); }
  .pd-room { border: 0; font: inherit; color: var(--ps-dim); background: var(--sk-card2, rgba(var(--sk-fg), .05)); border-radius: 20px; padding: 14px 16px;
    display: flex; flex-direction: column; align-items: flex-start; justify-content: space-between; text-align: left; cursor: pointer; min-width: 0; }
  .pd-room ha-icon { --mdc-icon-size: 28px; }
  .pd-room.on { color: var(--ps-text); background: radial-gradient(140% 120% at 0% 0%, rgba(var(--g), .55), rgba(var(--g), .16)); }
  .pd-room.on ha-icon { color: rgb(var(--g)); filter: drop-shadow(0 0 8px rgba(var(--g), .8)); }
  .pd-rn { font-size: var(--pc-fs-md); font-weight: 650; color: var(--ps-text); max-width: 100%; }
  .pd-rv { font-size: var(--pc-fs-sm); font-weight: 600; }
  .pd-dock { position: fixed; left: 50%; bottom: calc(22px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 20; display: flex; align-items: center;
    gap: 4px; padding: 8px 14px 8px 8px; border-radius: 30px; background: var(--sk-dock); border: 1px solid var(--sk-edge);
    backdrop-filter: blur(24px) saturate(1.4); -webkit-backdrop-filter: blur(24px) saturate(1.4); box-shadow: 0 18px 40px -22px rgba(16,24,40,.45); }
  .pd-orb { width: 64px; height: 64px; border-radius: 22px; border: 0; display: grid; place-items: center; margin-right: 8px; cursor: pointer;
    background: linear-gradient(135deg, var(--pc-aur-a, #66D9E8), var(--pc-aur-b, #B197FC)); color: #fff; }
  .pd-orb ha-icon { --mdc-icon-size: 30px; }
  .pd-db { width: 80px; border: 0; background: none; font: inherit; font-size: var(--pc-fs-xs); font-weight: 600; color: var(--ps-text); cursor: pointer;
    display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 2px 0; white-space: nowrap; }
  .pd-ai { width: 50px; height: 50px; border-radius: 16px; display: grid; place-items: center; color: var(--c);
    background: color-mix(in srgb, var(--c) 14%, transparent); }
  .pd-ai ha-icon { --mdc-icon-size: 26px; }
  .pd-sep { width: 1px; height: 46px; background: var(--sk-edge); margin: 0 8px; }
  .pd-black { position: fixed; inset: 0; z-index: 60; border: 0; margin: 0; padding: 0; background: #000; cursor: default; display: grid; place-items: center; -webkit-tap-highlight-color: transparent; }
  .pd-nclock { font: 200 120px/1 system-ui, -apple-system, sans-serif; color: #2a2f38; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
  @media (orientation: portrait) {
    .pd-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-auto-rows: auto; }
    .pd-grid > :first-child { grid-column: 1 / -1; }
    .pd-dock .pd-db { width: 70px; }
  }
`;
