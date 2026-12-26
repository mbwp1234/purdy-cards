/* =====================================================================
 * 88u  Next: the Internet page
 *
 * Skylight's page answered "how fast is it now". This one also answers "has it
 * been working", "is it quick to respond", "whose is that" and "what is that
 * thing that joined yesterday". Data, sheets and handlers are 88m's.
 *
 * Extra config, all optional, under `internet`:
 *   reach  a 0/100 sensor with state_class measurement: the outage record.
 *          Its hourly means outlive the recorder, so the strip fills to 30 days.
 *   ping   round-trip time in ms, state_class measurement.
 * A group may list any devices. A tracker the config does not name is NEW, and
 * is the only amber on the page.
 *
 * A day nobody recorded is HATCHED, never clean: "no outage" and "nobody was
 * watching" are different facts.
 * ===================================================================== */

const NXN_DAYS = 30, NXN_SPEED = 14, NXN_STALE = 20 * 60000;

/* Minutes down per calendar day, or null for a day with no witness.
   `hours` = [{t, mean}] of the 0/100 sensor; `on` = [{t, s}] of the older
   online sensor, which only covers the days before the record began. */
function nxnDays(hours, on, now, n) {
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = new Date(d0); a.setDate(a.getDate() - i);
    const b = new Date(a); b.setDate(b.getDate() + 1);
    const from = a.getTime(), to = Math.min(b.getTime(), now);
    const hs = (hours || []).filter((h) => h.t >= from && h.t < b.getTime());
    let v = null;
    if (hs.length) v = hs.reduce((m, h) => m + (1 - Math.max(0, Math.min(100, h.mean)) / 100) * 60, 0);
    const live = (on || []).filter((x, k, l) => x.t < to && (k + 1 < l.length ? l[k + 1].t : now) > from);
    if (!hs.length && live.some((x) => x.s === "on" || x.s === "off")) {
      v = live.reduce((m, x) => {
        if (x.s !== "off") return m;
        const next = on[on.indexOf(x) + 1];
        return m + (Math.min(to, next ? next.t : now) - Math.max(from, x.t)) / 60000;
      }, 0);
    }
    out.push({ at: from, v: v == null ? null : Math.round(v) });
  }
  return out;
}

function nxnAgo(ms) {
  const m = Math.round(ms / 60000);
  return m < 1 ? "now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
}

function nxnMins(m) { return m < 60 ? [String(m), "min"] : [(m / 60).toFixed(m < 600 ? 1 : 0), "h"]; }

Object.assign(PurdyNextCard.prototype, {

  /* "All" shows the devices that are usually away, too. */
  _skNetCfg() {
    const c = NXS._skNetCfg.call(this);
    if (!c || !this._nxnAll) return c;
    if (this._nxnFull && this._nxnFull.src === c) return this._nxnFull.c;
    const full = { ...c, groups: (c.groups || []).map((g) => ({ ...g, devices: (g.devices || []).map((d) => ({ ...d, quiet: false })) })) };
    this._nxnFull = { src: c, c: full };
    return full;
  },

  _skNetWatch() {
    const c = this._skNetCfg();
    return NXS._skNetWatch.call(this).concat(c ? [c.reach, c.ping].filter(Boolean) : []);
  },

  /* The shell calls whatever is not in the config "Other". Here that is news. */
  _skNetGroups() {
    const gs = NXS._skNetGroups.call(this);
    const c = this._skNetCfg();
    const named = (c.groups || []).some((g) => g.name === "Other");
    if (gs.length && !named && gs[gs.length - 1].name === "Other") {
      const g = gs.pop();
      gs.unshift({ ...g, name: g.devs.length > 1 ? "New devices" : "New device", fresh: true });
    }
    return gs;
  },

  _nxnAway() {
    const c = NXS._skNetCfg.call(this);
    return [].concat(...((c && c.groups) || []).map((g) => g.devices || []))
      .filter((d) => d.quiet && (this._hass.states["device_tracker." + d.id] || {}).state !== "home").length;
  },

  /* ------------------------------------------------------------- history --- */

  async _nxnLoad() {
    const c = this._skNetCfg(), h = this._hass;
    const S = this._nxnS || (this._nxnS = { at: 0, busy: false, hr: null, ping: null, sp: null, on: null, seen: {}, err: false });
    const now = Date.now();
    if (!c || !h || !h.callWS || S.busy || now - S.at < NXN_STALE) return;
    S.busy = true; S.at = now;
    const stats = (id, period, ms) => (!id ? Promise.resolve(null) : h.callWS({
      type: "recorder/statistics_during_period", start_time: new Date(now - ms).toISOString(), end_time: pcNowIso(),
      statistic_ids: [id], period, types: ["mean"] })
      .then((r) => ((r || {})[id] || []).map((p) => ({ t: typeof p.start === "number" ? p.start : Date.parse(p.start), mean: Number(p.mean) }))
        .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.mean))));
    const online = [].concat(c.online || []).find((x) => x.startsWith("binary_sensor."));
    const trackers = [].concat(...(c.groups || []).map((g) => g.devices || [])).map((d) => "device_tracker." + d.id);
    const past = (ids) => (!ids.length ? Promise.resolve({}) : h.callApi("GET",
      `history/period/${new Date(now - 10 * 864e5).toISOString()}?filter_entity_id=${ids.join(",")}&end_time=${encodeURIComponent(pcNowIso())}&minimal_response&no_attributes`)
      .then((res) => {
        const m = {};
        (res || []).forEach((ser) => { if (ser && ser.length && ser[0].entity_id) m[ser[0].entity_id] = ser.map((p) => ({ t: new Date(p.last_changed || p.last_updated).getTime(), s: p.state })).filter((p) => Number.isFinite(p.t)); });
        return m;
      }));
    const got = await Promise.allSettled([stats(c.reach, "hour", NXN_DAYS * 864e5), stats(c.ping, "5minute", 864e5), stats(c.speed_down, "day", NXN_SPEED * 864e5), past(online ? [online].concat(trackers) : trackers)]);
    const val = (i, was) => (got[i].status === "fulfilled" ? got[i].value : was);
    S.err = got.every((g) => g.status === "rejected");
    S.hr = val(0, S.hr); S.ping = val(1, S.ping); S.sp = val(2, S.sp);
    const H = val(3, null);
    if (H) {
      S.on = online ? H[online] || null : null;
      /* Last seen is the end of the last stretch spent home. A restart writes
         home→unavailable→home, so the END of a stretch is the next row of any
         kind, and a device that went from unavailable to away was last seen
         before the gap. */
      S.seen = {};
      trackers.forEach((id) => {
        const r = H[id] || [];
        for (let i = r.length - 1; i >= 0; i--) if (r[i].s === "home") { S.seen[id.slice(15)] = r[i + 1] ? r[i + 1].t : now; break; }
      });
    }
    S.busy = false;
    this._last = null;
    this._render();
  },

  /* ----------------------------------------------------------- the cards --- */

  _nxnDayList() {
    const S = this._nxnS || {};
    return nxnDays(S.hr, S.on, Date.now(), NXN_DAYS);
  },

  _nxnUptime() {
    const c = this._skNetCfg();
    if (!c.reach && !(c.online || []).length) return "";
    const days = this._nxnDayList();
    const known = days.filter((d) => d.v != null);
    const sum = known.reduce((m, d) => m + d.v, 0);
    const [n, u] = nxnMins(sum);
    const day = (t) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });
    return `<div class="sk-card sk-pad nx-nup"><div class="sk-hd"><span class="sk-hn">Time down</span><span class="sk-ntsv"><b>${known.length ? n : "—"}</b>${known.length ? `<small>${u}</small>` : ""}</span></div>
        <div class="nx-ndays" data-scrub="net-days" aria-hidden="true"><div class="ps-cross" hidden></div>${days.map((d) =>
          `<i class="${d.v == null ? "none" : d.v < 1 ? "ok" : d.v < 15 ? "some" : "bad"}"></i>`).join("")}</div>
        <div class="sk-ntax" data-readout="net-days"><span>${day(days[0].at)}</span><span>Today</span></div></div>`;
  },

  _nxnPing() {
    const c = this._skNetCfg();
    if (!c.ping) return "";
    const v = pcNum(this._hass, c.ping);
    const pts = ((this._nxnS || {}).ping || []).concat(v == null ? [] : [{ t: Date.now(), mean: v }]);
    const top = Math.max(40, ...pts.map((p) => p.mean));
    const t0 = Date.now() - 864e5;
    const xy = pts.map((p) => [Math.max(0, (p.t - t0) / 864e5) * 100, 40 - (p.mean / top) * 36]);
    const line = xy.length > 1 ? `<svg class="nx-nln" viewBox="0 0 100 42" preserveAspectRatio="none" aria-hidden="true"><polyline points="${xy.map((p) => p.map((q) => q.toFixed(1)).join(",")).join(" ")}" vector-effect="non-scaling-stroke"></polyline></svg>` : `<span class="nx-nln"></span>`;
    return `<div class="sk-card sk-pad nx-nmini"><span class="sk-hn">Response</span><span class="sk-ntsv"><b>${v == null ? "—" : Math.round(v)}</b><small>ms</small></span>${line}</div>`;
  },

  _nxnSpeed() {
    const c = this._skNetCfg();
    if (!c.speed_down) return "";
    const d = pcNum(this._hass, c.speed_down), u = pcNum(this._hass, c.speed_up), busy = this._skNetTesting();
    const vals = this._nxnSpeeds();
    const top = Math.max(1, ...vals.map((x) => x.v || 0));
    return `<div class="sk-card sk-pad nx-nsp"><div class="sk-hd"><span class="sk-hn">Speed test</span><button class="sk-ntgo ${busy ? "busy" : ""}" type="button" data-sknettest="1" aria-label="${busy ? "Testing speed" : "Run a speed test"}"${busy ? " disabled" : ""}><ha-icon icon="${busy ? "mdi:loading" : "mdi:play"}"></ha-icon></button></div>
        <div class="nx-nspv"><span class="sk-ntsv"><b>${skNetRate(d)}</b><small>Mbit/s</small></span><span class="sk-ntup"><ha-icon icon="mdi:arrow-up"></ha-icon>${skNetRate(u)}</span></div>
        <div class="sk-ntbars" data-scrub="net-speed" aria-hidden="true"><div class="ps-cross" hidden></div>${vals.map((x) => (x.v == null ? `<i class="none"></i>` : `<i style="height:${Math.max(4, (x.v / top) * 100).toFixed(1)}%"></i>`)).join("")}</div>
        <div class="sk-ntax" data-readout="net-speed"><span>${new Date(vals[0].at).toLocaleDateString([], { month: "short", day: "numeric" })}</span><span>Today</span></div></div>`;
  },

  _nxnSpeeds() {
    const got = (this._nxnS || {}).sp || [];
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    return Array.from({ length: NXN_SPEED }, (_, k) => {
      const a = new Date(d0); a.setDate(a.getDate() - (NXN_SPEED - 1 - k));
      const p = got.find((x) => new Date(x.t).toDateString() === a.toDateString());
      return { at: a.getTime(), v: p ? p.mean : k === NXN_SPEED - 1 ? pcNum(this._hass, this._skNetCfg().speed_down) : null };
    });
  },

  _skNetReadout(f, kind) {
    const pick = (l) => l[Math.max(0, Math.min(l.length - 1, Math.floor(f * l.length)))];
    const day = (t) => new Date(t).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    if (kind === "net-days") {
      const d = pick(this._nxnDayList());
      return `<b>${day(d.at)}</b><span>${d.v == null ? "Not recorded" : d.v < 1 ? "No outage" : `Down ${nxnMins(d.v).join(" ")}`}</span>`;
    }
    if (kind === "net-speed") {
      const d = pick(this._nxnSpeeds());
      return `<b>${day(d.at)}</b><span>${d.v == null ? "No test" : `${skNetRate(d.v)} Mbit/s`}</span>`;
    }
    return NXS._skNetReadout.call(this, f);
  },

  /* ------------------------------------------------------------- devices --- */

  /* Where it is, or how long it has been gone. */
  _nxnWhere(d) {
    if (d.on) return d.paused ? "Paused" : d.ap;
    const t = ((this._nxnS || {}).seen || {})[d.id];
    return t ? nxnAgo(Date.now() - t) : "Offline";
  },

  _skNetGroupsHtml(groups) {
    const cards = groups.map((g, i) => {
      const can = g.devs.filter((d) => d.can && !d.lock);
      const all = can.length > 0 && can.every((d) => d.paused);
      const on = g.devs.filter((d) => d.on).length;
      return `<div class="sk-card sk-pad sk-ntgrp ${g.fresh ? "fresh" : ""}"><div class="sk-hd"><span class="sk-hn">${psEsc(g.name)}</span>${g.fresh ? "" : `<span class="nx-non">${on}</span>`}${
        g.pause && can.length ? `<button class="sk-ntgo ${all ? "warn" : ""}" type="button" data-sknetgrp="${i}" aria-pressed="${all}" aria-label="${all ? "Resume" : "Pause"} ${psEsc(g.name)}"><ha-icon icon="${all ? "mdi:play" : "mdi:pause"}"></ha-icon></button>` : ""}</div>
        <div class="sk-ntgrid">${g.devs.map((d) => this._skNetOrb(d).replace("</button>", `<span class="wh">${psEsc(this._nxnWhere(d))}</span></button>`)).join("")}</div></div>`;
    });
    const n = this._nxnAway();
    if (n) cards.push(`<button class="nx-nall" type="button" data-nxnall="1" aria-pressed="${!!this._nxnAll}">${this._nxnAll ? "Hide away devices" : `Show ${n} away`}</button>`);
    return cards;
  },

  _skNetSheet() {
    const html = NXS._skNetSheet.call(this);
    const d = html && this._skNetFind(this._skNetId);
    return d && !d.on ? html.replace("<small>Offline</small>", `<small>${psEsc(this._nxnWhere(d) === "Offline" ? "Offline" : `Last here ${this._nxnWhere(d)}`)}</small>`) : html;
  },

  _skNetPage(wide) {
    this._skNetLoad();
    this._nxnLoad();
    const groups = this._skNetGroups();
    const s = this._skNetState(groups);
    const back = wide ? `<button class="sk-back" type="button" data-sktab="house"><ha-icon icon="mdi:chevron-left"></ha-icon>House</button>` : "";
    const head = back + this._skTitle("Internet", this._skNetStatus(s));
    const cards = this._skNetGroupsHtml(groups);
    const fresh = groups[0] && groups[0].fresh ? cards.shift() : "";
    const rec = this._nxnUptime();
    const sp = this._nxnSpeed(), pg = this._nxnPing();
    if (!this._skHas("split")) return `${head}${fresh}${this._skNetHero(s)}${rec}${this._skNetAps()}${pg}${sp}${cards.join("")}`;
    return `${head}<div class="nx-nwide"><div class="sk-col">${this._skNetHero(s)}${rec}${this._skNetAps()}<div class="nx-npair">${pg}${sp}</div></div><div class="nx-ngrps">${fresh}${cards.join("")}</div></div>`;
  },

  _nxnBind() {
    this._each("[data-nxnall]", (el) => el.addEventListener("click", (e) => { e.stopPropagation(); this._nxnAll = !this._nxnAll; this._last = null; this._render(); }));
  },
});
