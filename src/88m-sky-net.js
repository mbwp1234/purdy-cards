/* ===========================================================================
 * SKYLIGHT — INTERNET. The Google Wifi network: what the line is doing, the
 * access points, and every device, with pause and boost.
 *
 *   internet:
 *     down / up               traffic sensors, Mbit/s now
 *     speed_down / speed_up   the last speed test
 *     online                  one entity or a list; ANY saying off is down (the
 *                             cloud side goes quiet when the line drops, so the
 *                             router's own status has to be able to say so)
 *     uptime                  days
 *     count                   devices connected
 *     aps:    [{name, entity, light}]   name must match `connected_ap`
 *     groups: [{name, pause, devices: [{id, name, icon, lock, quiet}]}]
 *
 * `id` is the object id shared by device_tracker.<id> and switch.<id>.
 * `lock: true` is a device that must never be cut off: no controls at all.
 * `quiet: true` is drawn only while it is online. A device that is online and
 * not listed is drawn at the end under its own name, so a new one shows up.
 *
 * THE SWITCH IS INTERNET ACCESS: off cuts the device off. It is unavailable
 * while the device is away, which is not the same as paused.
 *
 * The traffic sensors swing from nothing to a burst every other poll, so the
 * number is the mean of the last three minutes, never the live sample.
 * ======================================================================== */

const SK_NET_BARS = 45;
const SK_NET_TILE = 15;
const SK_NET_AVG = 3 * 60000;
/* A write shows at once; the network confirms it on its next poll or two. */
const SK_NET_HOLD = 75000;
const SK_NET_TEST = 120000;
const SK_NET_MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

const skNetRate = (v) => (v == null ? "—" : v >= 9.95 ? String(Math.round(v)) : v.toFixed(1));

function skNetLeft(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
}

/* "22-Dec-26 10:10 PM", in the house's own time. */
function skNetEnd(s) {
  const m = /^(\d{1,2})-([a-z]{3})-(\d{2}) (\d{1,2}):(\d{2}) ([ap])m$/i.exec(String(s || "").trim());
  if (!m || !(m[2].toLowerCase() in SK_NET_MON)) return null;
  return new Date(2000 + Number(m[3]), SK_NET_MON[m[2].toLowerCase()], Number(m[1]), (Number(m[4]) % 12) + (/p/i.test(m[6]) ? 12 : 0), Number(m[5])).getTime();
}

/* One mean per minute, weighted by how long each reading stood. A minute with
   no reading at all is null: a gap, not a zero. */
function skNetBins(series, end, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = end - (n - i) * 60000;
    out.push(skNetMean(series, a, a + 60000));
  }
  return out;
}

function skNetMean(series, a, b) {
  let sum = 0, span = 0;
  (series || []).forEach((p, i) => {
    if (p.v == null) return;
    const to = i + 1 < series.length ? series[i + 1].t : b;
    const d = Math.min(to, b) - Math.max(p.t, a);
    if (d > 0) { sum += p.v * d; span += d; }
  });
  return span > 0 ? sum / span : null;
}

Object.assign(PurdySkyCard.prototype, {
  _skNetCfg() {
    const c = this._config && this._config.internet;
    return c && c.down ? c : null;
  },

  _skNetWatch() {
    const c = this._skNetCfg();
    if (!c) return [];
    const ids = [c.down, c.up, c.speed_down, c.speed_up, c.uptime, c.count].concat(c.online || []);
    (c.aps || []).forEach((a) => ids.push(a.entity, a.light));
    (c.groups || []).forEach((g) => (g.devices || []).forEach((d) => { ids.push("device_tracker." + d.id); if (!d.lock) ids.push("switch." + d.id); }));
    return ids.filter(Boolean);
  },

  /* A boost and a device's own traffic are ATTRIBUTES: they move while the
     switch stands still. */
  _skNetSig(hass) {
    const c = this._skNetCfg();
    if (!c || !hass) return "";
    const open = this._sheet === "net" ? hass.states["switch." + this._skNetId] : null;
    const boosted = this._skNetWatch().filter((x) => x.startsWith("switch.") && hass.states[x] && hass.states[x].attributes && hass.states[x].attributes.prioritized);
    return `|nt:${boosted.join()}:${open ? open.last_updated : ""}`;
  },

  /* ------------------------------------------------------------- readings --- */

  async _skNetLoad() {
    const c = this._skNetCfg();
    const S = this._skNetS || (this._skNetS = { at: 0, busy: false, err: false, h: {} });
    if (!c || S.busy || Date.now() - S.at < 60000 || !this._hass || !this._hass.callApi) return;
    S.busy = true;
    S.at = Date.now();
    const start = new Date(Date.now() - (SK_NET_BARS + 2) * 60000).toISOString();
    try {
      const res = await this._hass.callApi("GET", `history/period/${start}?filter_entity_id=${[c.down, c.up].filter(Boolean).join(",")}` +
        `&end_time=${encodeURIComponent(pcNowIso())}&minimal_response&no_attributes`);
      const h = {};
      (res || []).forEach((ser) => {
        if (!ser || !ser.length || !ser[0].entity_id) return;
        h[ser[0].entity_id] = ser.map((p) => ({ t: new Date(p.last_changed || p.last_updated).getTime(), v: /^-?[\d.]+$/.test(p.state) ? Number(p.state) : null }))
          .filter((p) => Number.isFinite(p.t)).sort((x, y) => x.t - y.t);
      });
      S.h = h;
      S.err = false;
    } catch (e) { S.err = true; }
    S.busy = false;
    this._last = null;
    this._render();
  },

  /* The recorder's samples with the live one on the end. */
  _skNetSeries(id) {
    const past = (id && this._skNetS && this._skNetS.h[id]) || [];
    const st = id && this._hass.states[id];
    if (!st) return past;
    const t = new Date(st.last_changed || Date.now()).getTime();
    const live = { t: Number.isFinite(t) ? t : Date.now(), v: pcNum(this._hass, id) };
    return past.filter((p) => p.t < live.t).concat([live]);
  },

  _skNetAvg(id) {
    const now = Date.now();
    return skNetMean(this._skNetSeries(id), now - SK_NET_AVG, now);
  },

  /* true, false, or null when nothing will say. */
  _skNetUp() {
    const st = [].concat(this._skNetCfg().online || []).map((id) => this._hass.states[id]).filter(Boolean);
    const down = st.find((s) => /^(off|offline)$/i.test(s.state));
    if (down) return { ok: false, since: new Date(down.last_changed).getTime() };
    return st.some((s) => /^(on|online)$/i.test(s.state)) ? { ok: true } : null;
  },

  /* ------------------------------------------------------------- devices --- */

  _skNetDev(d, group) {
    const H = this._hass;
    const tr = H.states["device_tracker." + d.id];
    const sw = d.lock ? null : H.states["switch." + d.id];
    const a = (sw && sw.attributes) || {};
    const hold = (this._skNetHold || {})[d.id];
    const now = Date.now();
    const on = !!tr && tr.state === "home";
    let end = a.prioritized ? skNetEnd(a.prioritized_end) : null;
    if (hold && now - hold.at < SK_NET_HOLD) end = hold.end;
    const num = (k) => (typeof a[k] === "number" && Number.isFinite(a[k]) ? a[k] : null);
    const down = num("receive_speed_mbitps"), up = num("transmit_speed_mbitps");
    return { id: d.id, name: d.name || d.id, icon: d.icon || "mdi:help-circle-outline", lock: !!d.lock, group, on,
      ap: on && tr.attributes ? tr.attributes.connected_ap || "" : "",
      can: !!sw && /^(on|off)$/.test(sw.state),
      paused: !!sw && sw.state === "off",
      boost: on && end && end > now ? end - now : 0,
      down: on ? down : null, up: on ? up : null,
      busy: on && (down || 0) + (up || 0) >= 1 };
  },

  _skNetGroups() {
    const c = this._skNetCfg();
    const seen = new Set();
    const out = (c.groups || []).map((g) => ({ name: g.name, pause: !!g.pause,
      devs: (g.devices || []).map((d) => { seen.add(d.id); return { q: !!d.quiet, m: this._skNetDev(d, g.name) }; })
        .filter((x) => x.m.on || !x.q).map((x) => x.m) })).filter((g) => g.devs.length);
    const reg = this._hass.entities || {};
    const extra = Object.keys(reg).filter((e) => e.startsWith("device_tracker.") && reg[e] && reg[e].platform === "googlewifi" && !seen.has(e.slice(15)))
      .map((e) => { const st = this._hass.states[e]; return this._skNetDev({ id: e.slice(15), name: String((st && st.attributes && st.attributes.friendly_name) || e.slice(15)).replace(/\s+wi-?fi$/i, "") }, "Other"); })
      .filter((d) => d.on);
    if (extra.length) out.push({ name: "Other", pause: false, devs: extra });
    return out;
  },

  _skNetFind(id) {
    for (const g of this._skNetGroups()) { const d = g.devs.find((x) => x.id === id); if (d) return d; }
    return null;
  },

  /* The one thing worth saying about the network now. */
  _skNetState(groups) {
    const up = this._skNetUp();
    if (up && !up.ok) return { k: "down", t: "Down", since: up.since };
    const all = [].concat(...groups.map((g) => g.devs));
    const p = all.filter((d) => d.paused);
    if (p.length) {
      const g = groups.find((x) => p.every((d) => x.devs.indexOf(d) >= 0));
      return { k: "paused", t: `${p.length} paused`, n: p.length, who: p.length === 1 ? p[0].name : g ? g.name : "Paused" };
    }
    const b = all.find((d) => d.boost);
    if (b) return { k: "boost", t: `Boost ${skNetLeft(b.boost)}`, left: skNetLeft(b.boost), who: b.name };
    if (!up) return { k: "none", t: "" };
    const days = pcNum(this._hass, this._skNetCfg().uptime);
    if (days == null) return { k: "up", t: "Online" };
    const h = Math.floor(days * 24);
    return { k: "up", t: h < 1 ? "Up under 1h" : `Up ${h >= 24 ? `${Math.floor(h / 24)}d ` : ""}${h % 24}h` };
  },

  _skNetBarsHtml(n) {
    const vals = skNetBins(this._skNetSeries(this._skNetCfg().down), Date.now(), n);
    const top = Math.max(1, ...vals.filter((v) => v != null));
    return vals.map((v) => (v == null ? `<i class="none"></i>` : `<i style="height:${Math.max(3, (v / top) * 100).toFixed(1)}%"></i>`)).join("");
  },

  /* ---------------------------------------------------------------- tile --- */

  _skNetTile() {
    const c = this._skNetCfg();
    if (!c) return "";
    this._skNetLoad();
    const s = this._skNetState(this._skNetGroups());
    const v = this._skNetAvg(c.down);
    const n = pcNum(this._hass, c.count);
    const look = { down: ["mdi:wifi-off", "var(--ps-bad)"], paused: ["mdi:pause", "var(--ps-warn)"], boost: ["mdi:rocket-launch-outline", "var(--sk-net)"] }[s.k] || ["mdi:wifi", "var(--sk-net)"];
    const val = s.k === "down" ? `<b>Down</b>`
      : s.k === "paused" ? `<b>${s.n}</b><small>paused</small>`
      : s.k === "boost" ? `<b>${s.left}</b>`
      : v == null ? `<b class="ps-nodata">—</b>` : `<b>${skNetRate(v)}</b><small>Mbit/s</small>`;
    const lab = s.k === "down" ? `Since ${new Date(s.since).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : s.who || (n == null ? "Internet" : `${n} online`);
    return `<button class="sk-tile" type="button" data-sktab="house" data-skto="sk-c-net" aria-label="Internet, ${psEsc(s.k === "up" || s.k === "none" ? `${skNetRate(v)} megabits per second` : s.t)}">
        <span class="sk-trow"><span class="sk-ico" style="--c:${look[1]}"><ha-icon icon="${look[0]}"></ha-icon></span>${
          s.k === "down" ? `<span class="sk-ntdead"></span>` : `<span class="sk-ntmini" aria-hidden="true">${this._skNetBarsHtml(SK_NET_TILE)}</span>`}</span>
        <span class="sk-tv">${val}</span>
        <span class="sk-tlab">${psEsc(lab)}</span></button>`;
  },

  /* ---------------------------------------------------------------- page --- */

  _skNetStatus(s) { return s.t ? `<span class="sk-ntst ${s.k}">${psEsc(s.t)}</span>` : ""; },

  _skNetHero(s) {
    const c = this._skNetCfg();
    const d = this._skNetAvg(c.down), u = this._skNetAvg(c.up);
    const clock = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const err = this._skNetS && this._skNetS.err;
    return `<div class="sk-card sk-pad sk-nthero ${s.k === "down" ? "dead" : ""}">
        <div class="sk-ntnow"><b>${skNetRate(d)}</b><small>Mbit/s</small><span class="sk-ntup"><ha-icon icon="mdi:arrow-up"></ha-icon>${skNetRate(u)}</span></div>
        <div class="sk-ntbars" data-scrub="net" aria-hidden="true"><div class="ps-cross" hidden></div>${this._skNetBarsHtml(SK_NET_BARS)}</div>
        <div class="sk-ntax" data-readout="net">${err ? `<span>No history</span>` : `<span>${clock(Date.now() - SK_NET_BARS * 60000)}</span>`}<span>Now</span></div></div>`;
  },

  _skNetReadout(f) {
    const c = this._skNetCfg();
    if (!c) return null;
    const end = Date.now();
    const i = Math.max(0, Math.min(SK_NET_BARS - 1, Math.floor(f * SK_NET_BARS)));
    const at = end - (SK_NET_BARS - i) * 60000;
    const d = skNetMean(this._skNetSeries(c.down), at, at + 60000), u = skNetMean(this._skNetSeries(c.up), at, at + 60000);
    return `<b>${new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</b><span>↓ ${skNetRate(d)} · ↑ ${skNetRate(u)}</span>`;
  },

  _skNetApM(i) {
    const a = (this._skNetCfg().aps || [])[i];
    if (!a) return null;
    const H = this._hass;
    const st = H.states[a.entity];
    const boot = (this._skNetBoot || {})[i];
    const ids = new Set();
    this._skNetGroups().forEach((g) => g.devs.forEach((d) => { if (d.on && d.ap === a.name) ids.add(d.id); }));
    return { a, n: st && st.state === "on" ? ids.size : null, off: !!st && st.state === "off",
      boot: !!boot && Date.now() - boot < 180000, light: a.light && H.states[a.light] ? H.states[a.light].state : null };
  },

  _skNetAps() {
    const list = (this._skNetCfg().aps || []).map((a, i) => this._skNetApM(i));
    if (!list.length) return "";
    return `<div class="sk-ntaps">${list.map((m, i) => `<button class="sk-tile sk-ntap" type="button" data-sknetap="${i}">
        <span class="sk-trow"><span class="sk-ico" style="--c:${m.off ? "var(--ps-bad)" : "var(--sk-net)"}"><ha-icon icon="mdi:router-wireless"></ha-icon></span><span class="sk-ntpips" aria-hidden="true">${"<i></i>".repeat(m.n || 0)}</span></span>
        <span class="sk-tv">${m.n == null ? `<b class="ps-nodata">—</b>` : `<b>${m.n}</b>`}</span>
        <span class="sk-tlab">${psEsc(m.a.name)}${m.boot ? " · restarting" : m.off ? " · offline" : ""}</span></button>`).join("")}</div>`;
  },

  _skNetTesting() {
    const t = this._skNetT;
    if (!t || Date.now() - t.at > SK_NET_TEST) return false;
    const st = this._hass.states[this._skNetCfg().speed_down];
    return !(st && new Date(st.last_updated).getTime() > t.at);
  },

  _skNetSpeed() {
    const c = this._skNetCfg();
    if (!c.speed_down) return "";
    const d = pcNum(this._hass, c.speed_down), u = pcNum(this._hass, c.speed_up);
    const busy = this._skNetTesting();
    return `<div class="sk-card sk-ntspeed"><span class="sk-ico" style="--c:var(--sk-net)"><ha-icon icon="mdi:speedometer"></ha-icon></span>
        <span class="sk-ntsv"><b>${skNetRate(d)}</b><small>Mbit/s</small></span><span class="sk-ntup"><ha-icon icon="mdi:arrow-up"></ha-icon>${skNetRate(u)}</span>
        <button class="sk-ntgo ${busy ? "busy" : ""}" type="button" data-sknettest="1" aria-label="${busy ? "Testing speed" : "Run a speed test"}"${busy ? " disabled" : ""}><ha-icon icon="${busy ? "mdi:loading" : "mdi:play"}"></ha-icon></button></div>`;
  },

  _skNetOrb(d, tag) {
    const cls = d.paused ? "paused" : !d.on ? "off" : d.boost ? "boost" : d.busy ? "busy" : "";
    const badge = d.lock ? "mdi:lock" : d.paused ? "mdi:pause" : d.boost ? "mdi:rocket-launch" : "";
    const word = d.paused ? "paused" : !d.on ? "offline" : d.boost ? "boosted" : "online";
    const orb = `<span class="orb"><ha-icon icon="${psEsc(d.icon)}"></ha-icon>${badge ? `<span class="bdg"><ha-icon icon="${badge}"></ha-icon></span>` : ""}</span>`;
    return tag ? `<span class="sk-ntd ${cls}">${orb}</span>`
      : `<button class="sk-ntd ${cls}" type="button" data-sknetdev="${psEsc(d.id)}" aria-label="${psEsc(d.name)}, ${word}">${orb}<span class="nm">${psEsc(d.name)}</span></button>`;
  },

  _skNetGroupsHtml(groups) {
    return groups.map((g, i) => {
      const can = g.devs.filter((d) => d.can && !d.lock);
      const all = can.length > 0 && can.every((d) => d.paused);
      return `<div class="sk-card sk-pad sk-ntgrp"><div class="sk-hd"><span class="sk-hn">${psEsc(g.name)}</span>${
        g.pause && can.length ? `<button class="sk-ntgo ${all ? "warn" : ""}" type="button" data-sknetgrp="${i}" aria-pressed="${all}" aria-label="${all ? "Resume" : "Pause"} ${psEsc(g.name)}"><ha-icon icon="${all ? "mdi:play" : "mdi:pause"}"></ha-icon></button>` : ""}</div>
        <div class="sk-ntgrid">${g.devs.map((d) => this._skNetOrb(d)).join("")}</div></div>`;
    });
  },

  _skNetPage(wide) {
    this._skNetLoad();
    const groups = this._skNetGroups();
    const s = this._skNetState(groups);
    const left = this._skNetHero(s) + this._skNetAps() + this._skNetSpeed();
    const cards = this._skNetGroupsHtml(groups);
    const back = wide ? `<button class="sk-back" type="button" data-sktab="house"><ha-icon icon="mdi:chevron-left"></ha-icon>House</button>` : "";
    const head = back + this._skTitle("Internet", this._skNetStatus(s));
    return this._skHas("split") ? `${head}<div class="sk-ntwide"><div class="sk-col">${left}</div><div class="sk-col">${cards.join("")}</div></div>` : head + left + cards.join("");
  },

  /* House from the tab tier: the number and its bars, and the page behind it. */
  _skNetCard() {
    const c = this._skNetCfg();
    if (!c) return "";
    this._skNetLoad();
    const s = this._skNetState(this._skNetGroups());
    const v = this._skNetAvg(c.down), n = pcNum(this._hass, c.count);
    return `<button class="sk-card sk-pad sk-ntcard" type="button" id="sk-c-net" data-skc="net" data-sktab="house" data-skto="sk-c-net">
        <span class="sk-hd"><span class="sk-ico" style="--c:var(--sk-net)"><ha-icon icon="mdi:wifi"></ha-icon></span><span class="sk-hn">Internet</span>${this._skNetStatus(s)}<ha-icon class="sk-go" icon="mdi:chevron-right"></ha-icon></span>
        <span class="sk-ntrow"><span class="sk-tv"><b>${skNetRate(v)}</b><small>Mbit/s</small></span><span class="sk-ntbars" aria-hidden="true">${this._skNetBarsHtml(SK_NET_BARS)}</span></span>
        ${n == null ? "" : `<span class="sk-tlab">${n} online</span>`}</button>`;
  },

  /* -------------------------------------------------------------- sheets --- */

  _skNetWrap(lead, name, sub, body) {
    return `<div class="ps-scrim" id="ps-scrim"></div><div class="ps-sheet sk-ntsheet"><div class="sk-ntsh">${lead}<span class="who"><b>${psEsc(name)}</b>${sub ? `<small>${psEsc(sub)}</small>` : ""}</span>${this._skSheetClose()}</div>${body}</div>`;
  },

  _skNetSheet() {
    const d = this._skNetCfg() && this._skNetFind(this._skNetId);
    if (!d) return "";
    const rate = `<div class="sk-ntnow"><b>${skNetRate(d.down)}</b><small>Mbit/s</small><span class="sk-ntup"><ha-icon icon="mdi:arrow-up"></ha-icon>${skNetRate(d.up)}</span></div>`;
    const sub = d.on ? d.ap : "Offline";
    if (d.lock) return this._skNetWrap(this._skNetOrb(d, true), d.name, sub, `<div class="sk-ntlock"><ha-icon icon="mdi:lock"></ha-icon>Always on</div>`);
    if (!d.can) return this._skNetWrap(this._skNetOrb(d, true), d.name, sub, rate);
    const left = d.boost / 3600000;
    const pick = d.boost ? [1, 2, 4].find((h) => left <= h) || 4 : 0;
    return this._skNetWrap(this._skNetOrb(d, true), d.name, d.paused ? "Paused" : d.boost ? `Boosted · ${skNetLeft(d.boost)}` : sub, `${rate}
        <div class="sk-ntboost" role="group" aria-label="Boost"><span class="rk"><ha-icon icon="mdi:rocket-launch-outline"></ha-icon></span>${[1, 2, 4].map((h) =>
          `<button type="button" data-sknetboost="${h}" aria-pressed="${pick === h}" aria-label="Boost for ${h} hour${h > 1 ? "s" : ""}"${d.paused ? " disabled" : ""}>${h}h</button>`).join("")}</div>
        <button class="sk-ntbtn ${d.paused ? "warn" : ""}" type="button" data-sknetpause="1"><ha-icon icon="${d.paused ? "mdi:play" : "mdi:pause"}"></ha-icon>${d.paused ? "Resume" : "Pause"}</button>`);
  },

  _skNetApSheet() {
    const m = this._skNetCfg() && this._skNetApM(this._skNetAp);
    if (!m) return "";
    const lead = `<span class="sk-ntd"><span class="orb" style="color:var(--sk-net)"><ha-icon icon="mdi:router-wireless"></ha-icon></span></span>`;
    const on = m.light === "on";
    const btns = this._skNetAsk
      ? `<button class="sk-ntbtn" type="button" data-sknetask="0">Cancel</button><button class="sk-ntbtn bad" type="button" data-sknetboot="1">Restart now</button>`
      : `${/^(on|off)$/.test(m.light || "") ? `<button class="sk-ntbtn ${on ? "on" : ""}" type="button" data-sknetlight="1" aria-pressed="${on}"><ha-icon icon="mdi:lightbulb-outline"></ha-icon>Light</button>` : ""}<button class="sk-ntbtn badt" type="button" data-sknetask="1"${m.boot ? " disabled" : ""}><ha-icon icon="mdi:restart"></ha-icon>${m.boot ? "Restarting" : "Restart"}</button>`;
    return this._skNetWrap(lead, m.a.name, m.off ? "Offline" : "", `<div class="sk-ntnow"><b>${m.n == null ? "—" : m.n}</b><small>online</small></div><div class="sk-ntpair">${btns}</div>`);
  },

  /* ------------------------------------------------------------- actions --- */

  _skNetCall(domain, service, data) {
    const p = this._hass.callService(domain, service, data);
    return p && typeof p.catch === "function" ? p.catch(() => { this._skNetHold = {}; this._last = null; this._render(); }) : Promise.resolve();
  },

  /* A locked device is never in the list this writes to, whatever asked. */
  _skNetPause(devs, pause) {
    const ids = devs.filter((d) => d.can && !d.lock && d.paused !== pause).map((d) => "switch." + d.id);
    if (!ids.length) return;
    pcHaptic(pause ? "warning" : "success");
    this._skNetCall("switch", pause ? "turn_off" : "turn_on", { entity_id: ids });
  },

  /* The network boosts one device at a time, so a new boost ends the last. */
  _skNetBoost(d, hours) {
    if (!d || !d.can || d.lock) return;
    const hold = {};
    this._skNetGroups().forEach((g) => g.devs.forEach((x) => { if (x.boost) hold[x.id] = { at: Date.now(), end: null }; }));
    hold[d.id] = { at: Date.now(), end: hours ? Date.now() + hours * 3600000 : null };
    this._skNetHold = hold;
    pcHaptic("light");
    this._skNetCall("googlewifi", hours ? "prioritize" : "prioritize_reset", hours ? { entity_id: "switch." + d.id, duration: hours } : { entity_id: "switch." + d.id });
    this._render();
  },

  _skNetBind() {
    if (!this._skNetCfg()) return;
    const on = (sel, fn) => this._each(sel, (el) => el.addEventListener("click", (e) => { e.stopPropagation(); fn(el); }));
    const open = (s) => { this._sheet = s; this._skNetAsk = false; this._render(); };
    on("[data-sknetdev]", (el) => { this._skNetId = el.dataset.sknetdev; open("net"); });
    on("[data-sknetap]", (el) => { this._skNetAp = Number(el.dataset.sknetap); open("netap"); });
    on("[data-sknetgrp]", (el) => {
      const g = this._skNetGroups()[Number(el.dataset.sknetgrp)];
      if (!g) return;
      const can = g.devs.filter((d) => d.can && !d.lock);
      this._skNetPause(g.devs, !can.every((d) => d.paused));
    });
    on("[data-sknetpause]", () => { const d = this._skNetFind(this._skNetId); if (d) this._skNetPause([d], !d.paused); });
    on("[data-sknetboost]", (el) => {
      const d = this._skNetFind(this._skNetId);
      this._skNetBoost(d, el.getAttribute("aria-pressed") === "true" ? 0 : Number(el.dataset.sknetboost));
    });
    on("[data-sknettest]", () => {
      if (this._skNetTesting()) return;
      const c = this._skNetCfg();
      this._skNetT = { at: Date.now() };
      pcHaptic("light");
      const p = this._hass.callService("googlewifi", "speed_test", { entity_id: c.speed_up || c.speed_down });
      if (p && p.catch) p.catch(() => { this._skNetT = null; this._last = null; this._render(); });
      this._render();
    });
    on("[data-sknetlight]", () => {
      const m = this._skNetApM(this._skNetAp);
      if (m) this._skNetCall("light", m.light === "on" ? "turn_off" : "turn_on", { entity_id: m.a.light });
    });
    on("[data-sknetask]", (el) => { this._skNetAsk = el.dataset.sknetask === "1"; this._render(); });
    on("[data-sknetboot]", () => {
      const m = this._skNetApM(this._skNetAp);
      if (!m || !this._skNetAsk) return;
      this._skNetBoot = Object.assign({}, this._skNetBoot, { [this._skNetAp]: Date.now() });
      pcHaptic("warning");
      this._skNetCall("googlewifi", "reset", { entity_id: m.a.entity });
      this._sheet = null;
      this._skNetAsk = false;
      this._render();
    });
  },
});

const SK_NET_STYLES = `
      .sk-ntst { font-size: var(--pc-fs-lg); font-weight: 600; color: var(--ps-good); }
      .sk-ntst.paused { color: var(--ps-warn); } .sk-ntst.boost { color: var(--sk-net); } .sk-ntst.down { color: var(--ps-bad); }
      .sk-ntmini { margin-left: auto; display: flex; align-items: flex-end; gap: 2px; width: 84px; height: 36px; }
      .sk-ntmini i, .sk-ntbars i { flex: 1; min-width: 0; border-radius: 2px; background: var(--sk-net); opacity: .8; }
      .sk-ntmini i.none, .sk-ntbars i.none { height: 3px; opacity: .22; background: var(--ps-dim); }
      .sk-ntdead { margin-left: auto; width: 84px; border-top: 2px dashed var(--ps-bad); }
      .sk-ntnow { display: flex; align-items: baseline; gap: 8px; font-variant-numeric: tabular-nums; }
      .sk-ntnow b { font-size: var(--pc-fs-5xl); font-weight: 250; line-height: 1; letter-spacing: -.04em; }
      .sk-ntnow small, .sk-ntsv small { font-size: var(--pc-fs-lg); font-weight: 550; color: var(--ps-dim); }
      .sk-ntup { margin-left: auto; display: inline-flex; align-items: center; gap: 3px; font-size: var(--pc-fs-xl); font-weight: 500; font-variant-numeric: tabular-nums; color: var(--ps-dim); }
      .sk-ntup ha-icon { --mdc-icon-size: 18px; }
      .sk-nthero.dead .sk-ntbars { opacity: .35; }
      .sk-ntbars { position: relative; display: flex; align-items: flex-end; gap: 2px; height: 84px; margin-top: 16px; touch-action: pan-y; }
      .sk-ntbars .ps-cross { background: var(--ps-text); opacity: .5; }
      .sk-ntax { display: flex; justify-content: space-between; gap: 10px; min-height: 18px; margin-top: 8px; font-size: var(--pc-fs-sm); color: var(--ps-dim); font-variant-numeric: tabular-nums; }
      .sk-ntax b { color: var(--ps-text); font-weight: 650; }
      .sk-ntaps { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .sk-ntap { min-height: 128px; }
      .sk-ntpips { margin-left: auto; max-width: 92px; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
      .sk-ntpips i { width: 8px; height: 8px; border-radius: 4px; background: var(--sk-net); }
      .sk-ntspeed { display: flex; align-items: center; gap: 12px; padding: 14px 16px; }
      .sk-ntspeed .sk-ntup { margin: 0 0 0 2px; font-size: var(--pc-fs-lg); }
      .sk-ntsv { font-variant-numeric: tabular-nums; display: inline-flex; align-items: baseline; gap: 5px; }
      .sk-ntsv b { font-size: var(--pc-fs-2xl); font-weight: 620; }
      .sk-ntgo { margin-left: auto; flex: none; width: 44px; height: 44px; border: 0; border-radius: 22px; display: grid; place-items: center; background: var(--sk-card2); color: var(--ps-text); }
      .sk-ntgo ha-icon { --mdc-icon-size: 22px; }
      .sk-ntgo.warn { background: var(--ps-warn); color: var(--sk-bg); }
      .sk-ntgo.busy ha-icon { animation: sk-ntspin 1s linear infinite; }
      @keyframes sk-ntspin { to { transform: rotate(360deg); } }
      .sk-ntgrp .sk-hd { min-height: 44px; }
      .sk-ntgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px 4px; margin-top: 10px; }
      .sk-ntd { display: flex; flex-direction: column; align-items: center; gap: 7px; min-width: 0; padding: 0; border: 0; background: none; color: var(--ps-text); }
      .sk-ntd .orb { position: relative; width: 52px; height: 52px; border-radius: 26px; display: grid; place-items: center; background: var(--sk-card2); border: 2px solid transparent; box-sizing: border-box; }
      .sk-ntd .orb > ha-icon { --mdc-icon-size: 24px; }
      .sk-ntd .nm { font-size: var(--pc-fs-sm); font-weight: 550; line-height: 1.25; color: var(--ps-dim); text-align: center; text-wrap: balance; }
      .sk-ntd .bdg { position: absolute; right: -5px; bottom: -5px; width: 20px; height: 20px; border-radius: 10px; display: grid; place-items: center; background: var(--sk-card); color: var(--ps-dim); box-shadow: 0 0 0 1px var(--sk-edge); }
      .sk-ntd .bdg ha-icon { --mdc-icon-size: 12px; }
      .sk-ntd.busy .orb { background: color-mix(in srgb, var(--sk-net) 16%, transparent); border-color: var(--sk-net); color: var(--sk-net); }
      .sk-ntd.off .orb { background: none; border: 1.5px dashed var(--ps-dim); color: var(--ps-dim); opacity: .7; }
      .sk-ntd.paused .orb { background: var(--ps-warn); color: var(--sk-bg); }
      .sk-ntd.paused .nm, .sk-ntd.paused .bdg { color: var(--ps-warn); }
      .sk-ntd.boost .orb { background: var(--sk-net); color: var(--sk-bg); }
      .sk-ntd.boost .nm, .sk-ntd.boost .bdg { color: var(--sk-net); }
      .sk-ntwide { display: grid; grid-template-columns: 420px minmax(0, 1fr); gap: 16px; align-items: start; }
      .sk-ntwide .sk-ntgrid { grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); }
      .sk-ntcard { display: flex; flex-direction: column; gap: 12px; width: 100%; text-align: left; color: var(--ps-text); }
      .sk-ntcard .sk-ntst { margin-left: auto; } .sk-ntcard .sk-hd .sk-go { margin-left: 0; }
      .sk-ntrow { display: flex; align-items: flex-end; gap: 18px; }
      .sk-ntrow .sk-ntbars { flex: 1; height: 48px; margin: 0; }
      .sk-ntsheet { display: flex; flex-direction: column; gap: 16px; padding: 18px; }
      .sk-ntsh { display: flex; align-items: center; gap: 12px; }
      .sk-ntsh .who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .sk-ntsh .who b { font-size: var(--pc-fs-xl); font-weight: 680; } .sk-ntsh .who small { font-size: var(--pc-fs-md); color: var(--ps-dim); }
      .sk-ntboost { display: grid; grid-template-columns: 52px repeat(3, minmax(0, 1fr)); height: 52px; border-radius: 18px; background: var(--sk-card2); overflow: hidden; }
      .sk-ntboost .rk { display: grid; place-items: center; color: var(--sk-net); } .sk-ntboost .rk ha-icon { --mdc-icon-size: 22px; }
      .sk-ntboost button { display: grid; place-items: center; padding: 0; text-align: center; border: 0; border-radius: 18px; background: none; color: var(--ps-text); font-size: var(--pc-fs-lg); font-weight: 650; }
      .sk-ntboost button[aria-pressed="true"] { background: var(--sk-net); color: var(--sk-bg); }
      .sk-ntboost button:disabled, .sk-ntbtn:disabled { opacity: .4; }
      .sk-ntbtn { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; border: 0; border-radius: 18px; background: var(--sk-card2); color: var(--ps-text); font-size: var(--pc-fs-lg); font-weight: 650; }
      .sk-ntbtn ha-icon { --mdc-icon-size: 20px; }
      .sk-ntbtn.warn { background: var(--ps-warn); color: var(--sk-bg); } .sk-ntbtn.on { background: var(--sk-net); color: var(--sk-bg); }
      .sk-ntbtn.badt { color: var(--ps-bad); background: color-mix(in srgb, var(--ps-bad) 13%, transparent); } .sk-ntbtn.bad { background: var(--ps-bad); color: var(--sk-bg); }
      .sk-ntpair { display: flex; gap: 10px; }
      .sk-ntlock { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; border-radius: 18px; background: var(--sk-card2); color: var(--ps-dim); font-weight: 650; }
      .sk-ntlock ha-icon { --mdc-icon-size: 18px; }
      @media (prefers-reduced-motion: reduce) { .sk-ntgo.busy ha-icon { animation: none; } }
`;
