/* SKYLIGHT NEXT, Home's live pieces: what is happening right now, the
 * television on the dock, the level written on the lake, and the whole
 * Climate card.
 *
 * "Happening now" is a slot, not a section: a wash that is running, a story
 * on the Toniebox, the cat sitter. Nothing running draws nothing at all. */
Object.assign(PurdyNextCard.prototype, {

  /* ---- the wash ----
     The washer says when it started and never how long it will take, so the
     length is the median of its own recent loads. */
  _nxWashLoad() {
    const w = (this._skSec("crew") || {}).washer;
    if (!w || !w.entity || !this._hass || !this._hass.callApi) return;
    if (this._nxWashAt && Date.now() - this._nxWashAt < 6 * 3600e3) return;
    this._nxWashAt = Date.now();
    const start = new Date(Date.now() - 9 * 864e5).toISOString();
    this._hass.callApi("GET", `history/period/${start}?filter_entity_id=${w.entity}&minimal_response&no_attributes&end_time=${encodeURIComponent(pcNowIso())}`).then((r) => {
      const len = [], rows = (r && r[0]) || [];
      rows.forEach((x, i) => {
        const n = rows[i + 1];
        if (x.state !== "Running" || !n || n.state !== "Finished") return;
        const m = (new Date(n.last_changed) - new Date(x.last_changed)) / 6e4;
        if (m >= 15 && m <= 180) len.push(m);
      });
      len.sort((a, b) => a - b);
      this._nxWashLen = len.length ? len[Math.floor(len.length / 2)] : null;
      this._scheduleRender ? this._scheduleRender() : this._render();
    }).catch(() => { this._nxWashLen = null; });
  },

  _nxWash() {
    const w = (this._skSec("crew") || {}).washer, h = this._hass;
    if (!w || pcState(h, w.entity) !== "Running") return null;
    this._nxWashLoad();
    const st = h.states[w.entity], t0 = Date.parse(String(pcState(h, w.start_time) || "").replace(" ", "T"));
    const from = Number.isFinite(t0) && Date.now() - t0 < 6 * 3600e3 ? t0 : Date.parse(st.last_changed);
    const gone = Math.max(0, (Date.now() - from) / 6e4), len = this._nxWashLen || 40;
    return { gone, len, left: Math.max(0, len - gone), frac: skClamp(gone / len) };
  },

  _nxNow() {
    const it = [];
    const ring = (frac, icon) => { const R = 21, C = 2 * Math.PI * R; return `<span class="nx-nr"><svg viewBox="0 0 48 48" aria-hidden="true"><circle class="tr" cx="24" cy="24" r="${R}"/>${frac > .005 ? `<circle class="fl" cx="24" cy="24" r="${R}" stroke-dasharray="${(C * skClamp(frac)).toFixed(1)} ${C.toFixed(1)}"/>` : ""}</svg><ha-icon icon="${icon}"></ha-icon></span>`; };
    const row = (cls, art, name, val, unit, attr, aria) => it.push(`<button class="nx-hap ${cls}" type="button" ${attr} aria-label="${psEsc(aria)}">${art}<span class="nx-nn">${psEsc(name)}</span><span class="nx-nv"><b>${val}</b>${unit ? `<small>${unit}</small>` : ""}</span></button>`);

    const W = this._nxWash();
    if (W) {
      const m = Math.round(W.left);
      row("wash", ring(W.frac, "mdi:washing-machine"), "Washer", m < 1 ? "Soon" : `≈${m}`, m < 1 ? "" : "min left", `data-sktab="house" data-skto="sk-c-washer"`, m < 1 ? "Washer, nearly done" : `Washer, about ${m} minutes left`);
    }
    const T = this._skTonieCfg && this._skTonieCfg() ? this._skTonie() : null;
    if (T && T.live && !T.gone && !T.asleep) {
      const m = T.left == null ? null : Math.max(1, Math.round(T.left / 60));
      row(`tonie${T.playing ? "" : " still"}`, this._skTonieArt(T), T.figure || T.name, T.playing ? (m == null ? (T.chapter != null ? psEsc(String(T.chapter)) : "On") : String(m)) : "Paused",
        T.playing ? (m == null ? (T.chapter != null ? "chapter" : "") : "min left") : "", `data-sheet="tonie"`, `Toniebox, ${T.figure || ""} ${T.playing ? "playing" : "paused"}`);
    }
    const D = this._skSitData && this._skSitData();
    if (D && D.on) {
      const s = D.since;
      const v = D.live ? Math.round(D.live.m) : s == null ? "—" : s >= 2880 ? Math.floor(s / 1440) : s >= 60 ? Math.floor(s / 60) : Math.round(s);
      const u = D.live ? "min here" : s == null ? "no visit yet" : s >= 2880 ? "days ago" : s >= 60 ? "h ago" : "min ago";
      row(`sit${D.live ? " live" : ""}`, ring(D.live ? 1 : s == null ? 0 : Math.min(1, s / 1440), "mdi:cat"), "Cat sitter", String(v), u, `data-sktab="house" data-skto="sk-c-sitter"`, `Cat sitter, ${v} ${u}`);
    }
    return it.length ? `<div class="nx-nows" style="--n:${it.length}">${it.join("")}</div>` : "";
  },

  /* The weather opens the Weather app where there is one, and the sheet where
     there is not. */
  _nxWxDoor(tab) {
    const a = this._skApps().find((x) => x.art === "weather");
    return a ? `data-sknav="${psEsc(a.path + (tab ? `#tab=${tab}` : ""))}"` : `data-sheet="wx"`;
  },

  /* ---- the level, on the water ---- */
  _nxLakeMark() {
    const c = this._skLakeCfg && this._skLakeCfg();
    if (!c) return "";
    this._skLakeLoad();
    const v = pcNum(this._hass, c.entity);
    /* Two days, not six hours: a lake that fell half a foot is not "rising"
       because it ticked up since lunch. The same span its page prints. */
    const tr = this._skLakeDelta(48, 6);
    const dir = v == null || tr == null ? null : Math.abs(tr.d) < 0.05 ? "right" : tr.d > 0 ? "up" : "down";
    const word = { up: ", rising", down: ", falling", right: ", steady" }[dir] || "";
    return `<button class="nx-lkm" type="button" data-sheet="lake" aria-label="${psEsc(`Lake level ${v == null ? "not reading" : `${v.toFixed(1)} feet${word}`}`)}"><ha-icon icon="mdi:waves"></ha-icon><b>${v == null ? "—" : v.toFixed(1)}</b><small>ft</small>${dir ? `<ha-icon class="dir ${dir}" icon="${{ up: "mdi:arrow-up", down: "mdi:arrow-down", right: "mdi:arrow-right" }[dir]}"></ha-icon>` : ""}</button>`;
  },

  /* ---- Climate: the live card, whole, with each room's line ---- */
  _nxClimHome() {
    const C = this._skClim();
    if (!C) return "";
    const { sec, cur, mode, action } = C, off = mode === "off", desk = this._skHas("desk");
    const cls = action === "heating" ? "heat" : action === "cooling" ? "cool" : "";
    const no = off || (C.goal == null && !C.band);
    const R = (x) => Math.round(x);
    const goal = off ? "Off" : C.band ? (Array.isArray(C.band) ? `${R(C.band[0])}–${R(C.band[1])}°` : `${R(C.band.lo)}–${R(C.band.hi)}°`) : C.goal == null ? "—" : `${R(C.goal)}°`;
    const strip = sec.schedule ? this._schedStripHtml(sec) : "";
    const rooms = C.rooms.slice(0, C.outside == null ? 6 : 5);
    if (C.outside != null) rooms.push({ r: { name: "Outside", temp: this._config.weather_temp }, t: C.outside, out: true, col: "var(--nx-dim)" });
    const dial = desk ? 118 : 132;
    return `<div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-heat)"><ha-icon icon="mdi:fire"></ha-icon></span><span class="sk-hn">${psEsc(sec.title || "Climate")}</span>
        <span class="sk-status ${cls}">${psEsc(this._humanize(mode))} · ${psEsc(this._humanize(action))}</span><ha-icon class="sk-go" icon="mdi:chevron-right"></ha-icon></div>
      <div class="sk-climrow"><div class="sk-dialsm">${this._skGauge(dial, 10, { inside: cur, goal: C.goal, mode, noGoal: true, pad: 10 })}
          <div class="sk-dialc"><b>${cur == null ? "—" : cur.toFixed(1) + "°"}</b><span>${psEsc(this._climateSource(sec, cur))}</span></div></div>
        <div class="sk-goalrow sm"><button class="sk-pm" type="button" data-step="-1" aria-label="Lower goal"${no ? " disabled" : ""}><ha-icon icon="mdi:minus"></ha-icon></button>
          <div class="g"><b>${psEsc(goal)}</b><span>Goal</span></div>
          <button class="sk-pm" type="button" data-step="1" aria-label="Raise goal"${no ? " disabled" : ""}><ha-icon icon="mdi:plus"></ha-icon></button></div></div>
      ${strip ? `<div class="sk-hstrip">${strip}</div>` : ""}${this._holdHtml(sec)}
      <div class="nx-rooms">${rooms.map((x) => this._nxRoomDoor(x, sec)).join("")}</div>`;
  },

  /* A room opens the Climate app on that room; the yard opens the weather. */
  _nxRoomDoor(x, sec) {
    const attr = x.out ? this._nxWxDoor() : sec.app ? `data-sknav="${psEsc(`${sec.app}#room=${encodeURIComponent(x.r.name)}`)}"` : "";
    const tag = attr ? "button" : "div";
    return this._nxRoom(x).replace(/^<div class="nx-room/, `<${tag}${attr ? ` type="button" ${attr}` : ""} style="--c:${x.col || "currentColor"}" class="nx-room`).replace(/<\/div>$/, `</${tag}>`);
  },

  /* ---- the television ----
     The set's own speaker has no readable level, so the tracker helper counts
     beside each press exactly as the remote does. */
  _nxTvs() {
    const h = this._hass, m = ((this._config.sheets || {}).media || {}).card || {};
    const src = m.tvs || (this._skSec("nowplaying") || {}).tvs || [];
    return src.filter((t) => { const s = pcState(h, t.media_player || t.remote); return s && !/^(off|unavailable|unknown|standby)$/.test(s); });
  },
  _nxTvLevel(t) { return t.volume_player ? (() => { const s = this._hass.states[t.volume_player], v = s && s.attributes ? s.attributes.volume_level : null; return v == null ? null : Math.round(v * 100); })() : t.volume_track ? pcNum(this._hass, t.volume_track) : null; },

  _nxTvBar(id) {
    const on = this._nxTvs();
    if (!on.length) return "";
    const t = on[0], app = pcState(this._hass, t.app_sensor), lv = this._nxTvLevel(t);
    const name = /tv$/i.test(t.name) ? t.name : `${t.name} TV`, has = app && !/^(unknown|unavailable|home|idle)$/i.test(app);
    const paused = pcState(this._hass, t.remote_player || t.media_player) === "paused";
    const b = (act, icon, say) => `<button class="ps-mb" type="button" data-nxtv="${act}" data-t="${psEsc(t.name)}" aria-label="${say}"><ha-icon icon="${icon}"></ha-icon></button>`;
    return `<div class="ps-mini nx-mini nx-tvb"${id ? ` id="ps-mini"` : ""} data-sktab="media" data-face="watch" role="button" tabindex="0" aria-label="${psEsc(`${name}${has ? `, ${app}` : ""}, open the remote`)}"><ha-icon icon="mdi:television"></ha-icon>
        <span class="nx-mt st"><b>${psEsc(has ? app : name)}</b>${has ? `<small>${psEsc(t.name.replace(/ TV$/i, ""))}${on.length > 1 ? ` +${on.length - 1}` : ""}</small>` : ""}</span>
        ${b("pp", paused ? "mdi:play" : "mdi:pause", "Play or pause")}${b("dn", "mdi:volume-minus", "Volume down")}<i class="nx-tvv">${lv == null ? "—" : Math.round(lv)}</i>${b("up", "mdi:volume-plus", "Volume up")}</div>`;
  },

  _nxTvDo(act, name) {
    const t = this._nxTvs().find((x) => x.name === name), h = this._hass;
    if (!t) return;
    if (act === "pp") { h.callService("remote", "send_command", { entity_id: t.remote, command: "MEDIA_PLAY_PAUSE" }); return; }
    const dir = act === "up" ? 1 : -1;
    const tr = t.volume_track, cur = tr ? pcNum(h, tr) : null;
    if (cur != null) {
      const a = h.states[tr].attributes || {};
      const next = Math.max(Number(a.min) || 0, Math.min(a.max == null ? 100 : Number(a.max), cur + dir));
      if (next !== cur) h.callService("input_number", "set_value", { entity_id: tr, value: next });
    }
    h.callService("media_player", dir > 0 ? "volume_up" : "volume_down", { entity_id: t.media_player });
  },

  _nxMusicBar(id) {
    const np = this._nowPlaying && this._nowPlaying();
    if (!np) return "";
    return `<div class="ps-mini nx-mini"${id ? ` id="ps-mini"` : ""} ${this._playTarget("listen")} role="button" tabindex="0"><ha-icon icon="mdi:music-note"></ha-icon>
          <span class="nx-mt st"><b>${psEsc(np.st.attributes.media_title || np.name)}</b><small>${psEsc(np.name)}</small></span>
          <button class="ps-mb" type="button" data-mp="playpause" data-entity="${psEsc(np.entity)}" aria-label="Play or pause"><ha-icon icon="mdi:${np.playing ? "pause" : "play"}"></ha-icon></button></div>`;
  },

  /* Both, when both are on: the set above, the music under it. */
  _miniHtml() {
    const tv = this._nxTvBar(true);
    return tv + this._nxMusicBar(!tv);
  },

  _nxHomeBind() {
    this.shadowRoot.querySelectorAll("[data-nxtv]").forEach((b) => {
      if (b._nx) return; b._nx = 1;
      b.addEventListener("click", (e) => { e.stopPropagation(); this._nxTvDo(b.dataset.nxtv, b.dataset.t); });
    });
  },

  /* Reminders due by the end of today: a number, never "overdue". */
  _nxDue() {
    const all = this._skTodos && this._skTodos();
    if (!all) return null;
    const end = new Date(this._skNow ? this._skNow() : Date.now()); end.setHours(23, 59, 59, 999);
    return all.filter((it) => { const t = skTodoDueMs(it.due); return t != null && t <= end.getTime(); }).length;
  },
});
