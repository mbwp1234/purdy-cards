/* === 88x  Next: the server's Docker, Perf and Alerts pages ===============
   Trouble first. A container that should be running and is not is an amber
   card with Start on it; the ones that are meant to be off are one folded row.
   Alerts opens with thirty days as thirty bars. Perf has ONE graph, and every
   number on the page is the button that puts itself on it.

   Config, all under server: and all optional. Without a key its page draws as
   it did before.
     docker.always: [key, ...]       containers that should always be running
     log: { entity, since }          a to-do list of events, and the first day
                                     it can speak for
     disk_warn: 95                   percent full at which a disk is a problem

   The log is written by an automation, one item per event, the machine part in
   the description:
     [container_key] from <iso> to <iso>    a stop; no "to" while it lasts
     [boot] from <iso>                      a restart of the server
   A day before "since", and every day while the list has not answered, is
   hatched. Neither is a clean day. */

const NXSYS = {
  docker: PurdyNextCard.prototype._skSysDocker,
  perf: PurdyNextCard.prototype._skSysPerf,
  alerts: PurdyNextCard.prototype._skSysAlerts,
};
const NXS_DAYS = 30, NXS_BAD = 3600000, NXS_ROWS = 6, NXS_STALE = 300000, NXS_GAP = 900000;

/* One item of the list, or null when it is not one of ours. */
function nxsEvent(it) {
  const m = /^\[([\w-]+)\] from (\S+)(?: to (\S+))?/.exec(String((it && it.description) || ""));
  if (!m) return null;
  const from = Date.parse(m[2]), to = m[3] ? Date.parse(m[3]) : null;
  if (!Number.isFinite(from) || (m[3] && !Number.isFinite(to))) return null;
  return { key: m[1], boot: m[1] === "boot", from, to };
}

/* Midnight to midnight by the calendar, so the day a clock changes is still
   one bar. */
function nxsDays(events, now, since) {
  const d0 = new Date(now);
  d0.setHours(0, 0, 0, 0);
  const first = since ? new Date(`${since}T00:00:00`).getTime() : null;
  const out = [];
  for (let i = NXS_DAYS - 1; i >= 0; i--) {
    const a = new Date(d0), b = new Date(d0);
    a.setDate(a.getDate() - i);
    b.setDate(b.getDate() - i + 1);
    const t0 = a.getTime(), t1 = b.getTime();
    const evs = (events || []).filter((e) => e.from < t1 && (e.boot ? e.from >= t0 : (e.to == null ? now : e.to) > t0));
    const known = events && (first == null || t0 >= first);
    let worst = 0;
    evs.forEach((e) => { if (!e.boot) worst = Math.max(worst, Math.min(t1, e.to == null ? now : e.to) - Math.max(t0, e.from)); });
    out.push({ t0, evs, cls: evs.length ? (worst >= NXS_BAD ? "bad" : "some") : known ? "ok" : "none" });
  }
  return out;
}

/* Two containers that went and came back together are one event, and so are
   two restarts on one day. Newest first. */
function nxsRows(events) {
  const near = (a, b) => (a == null || b == null ? a === b : Math.abs(a - b) <= 120000);
  const rows = [];
  events.slice().sort((a, b) => b.from - a.from).forEach((e) => {
    const same = rows.find((r) => r.boot === e.boot && (e.boot
      ? new Date(r.from).toDateString() === new Date(e.from).toDateString()
      : near(r.from, e.from) && near(r.to, e.to)));
    if (!same) rows.push({ boot: e.boot, from: e.from, to: e.to, keys: [e.key], n: 1 });
    else {
      same.n += 1;
      if (!e.boot && !same.keys.includes(e.key)) same.keys.push(e.key);
    }
  });
  return rows;
}

function nxsDur(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return [m, "min"];
  if (m < 2880) return [Math.round(m / 60), "h"];
  return [Math.round(m / 1440), "days"];
}

Object.assign(PurdyNextCard.prototype, {
  /* ---- the log ------------------------------------------------------------ */
  _nxsLog(s) {
    const ent = (s.log || {}).entity;
    if (!ent) return null;
    const S = this._nxsL || (this._nxsL = { at: 0, stamp: null, events: null, busy: false });
    const st = this._hass.states[ent];
    const stamp = st ? st.last_updated || st.last_changed || st.state : null;
    if (!S.busy && this._hass.callWS && (stamp !== S.stamp || Date.now() - S.at > NXS_STALE)) {
      S.busy = true;
      S.stamp = stamp;
      this._hass.callWS({ type: "todo/item/list", entity_id: ent })
        .then((r) => { S.events = ((r && r.items) || []).map(nxsEvent).filter(Boolean); }, () => { S.events = null; })
        .then(() => { S.busy = false; S.at = Date.now(); this._last = null; this._render(); });
    }
    return S.events;
  },

  _nxsName(key) {
    const c = this._syContainers().find((x) => x.key === key);
    return c ? c.name : this._humanize(key);
  },

  _nxsWhat(r) {
    if (r.boot) return r.n === 1 ? "Restarted" : r.n === 2 ? "Restarted twice" : `Restarted ${r.n} times`;
    return r.keys.map((k) => this._nxsName(k)).join(", ");
  },

  /* ---- what is wrong right now -------------------------------------------- */
  _nxsAlways(s) {
    const keys = (s.docker || {}).always || [];
    const all = this._syContainers();
    return keys.map((k) => all.find((c) => c.key === k)).filter(Boolean);
  },

  /* Unavailable is not stopped: the agent restarting says nothing about them. */
  _nxsStopped(s) {
    return this._nxsAlways(s).filter((c) => !c.on && pcState(this._hass, c.id) === "off");
  },

  _nxsNeedHtml(s, disks) {
    const events = this._nxsLog(s);
    const cards = this._nxsStopped(s).map((c) => {
      const e = (events || []).find((x) => x.key === c.key && x.to == null);
      return `<div class="nx-need"><span class="nx-ni"><ha-icon icon="${psEsc(c.icon)}"></ha-icon></span>
        <span class="nx-nt"><b>${psEsc(c.name)}</b><small>Stopped${e ? ` ${nxsDur(Date.now() - e.from).join(" ")}` : ""}</small></span>
        <button class="nx-do" type="button" data-sysw="${psEsc(c.id)}" aria-label="Start ${psEsc(c.name)}">Start</button></div>`;
    });
    if (disks && s.disk_warn != null) {
      this._syDisks().filter((d) => d.present && d.usage != null && d.usage >= s.disk_warn).forEach((d) => {
        cards.push(`<div class="nx-need"><span class="nx-ni"><ha-icon icon="mdi:harddisk"></ha-icon></span>
          <span class="nx-nt"><b>${psEsc(this._humanize(d.key).replace(/(\D)(\d+)$/, "$1 $2").replace(/ {2,}/g, " "))}</b><small>${Math.round(d.usage)}% full</small></span></div>`);
      });
    }
    return cards.length ? `<div class="nx-needl">${cards.join("")}</div>` : "";
  },

  /* ---- Docker ------------------------------------------------------------- */
  _nxsCt(c) {
    const lost = !["on", "off"].includes(pcState(this._hass, c.id));
    return `<div class="nx-ct${c.on ? "" : " off"}"><ha-icon icon="${psEsc(c.icon)}"></ha-icon>
      <span class="nm">${c.url ? `<button type="button" class="sk-ctlink" data-syurl="${psEsc(c.url)}">${psEsc(c.name)}</button>` : psEsc(c.name)}</span>
      ${c.on && c.restart ? `<button class="sk-rst" type="button" data-sybtn="${psEsc(c.restart)}" aria-label="Restart ${psEsc(c.name)}"><ha-icon icon="mdi:restart"></ha-icon></button>` : ""}
      ${lost ? "<b>—</b>" : `<button class="sk-tog" type="button" data-sysw="${psEsc(c.id)}" aria-pressed="${c.on}" aria-label="${psEsc(c.name)}"></button>`}</div>`;
  },

  _skSysDocker(s) {
    const always = this._nxsAlways(s);
    if (!always.length) return NXSYS.docker.call(this, s);
    const stopped = this._nxsStopped(s);
    const vms = this._syVms();
    const rest = this._syContainers().filter((c) => !always.some((a) => a.id === c.id)).sort((a, b) => a.name.localeCompare(b.name));
    const also = rest.filter((c) => c.on), off = rest.filter((c) => !c.on);
    const up = always.filter((c) => c.on).length + vms.filter((v) => v.on).length;
    const open = !!this._nxsOff;
    const hd = (name, v, of) => `<div class="sk-hd"><span class="sk-hn">${name}</span><span class="sk-ntsv"><b>${v}</b>${of ? `<small>of ${of}</small>` : ""}</span></div>`;
    return `${this._nxsNeedHtml(s, false)}
      <div class="sk-card sk-pad nx-cts nx-nup">${hd("Always on", up, always.length + vms.length)}
        ${vms.map((v) => `<div class="nx-ct${v.on ? "" : " off"}"><ha-icon icon="mdi:lock-outline"></ha-icon><span class="nm">${psEsc(v.name)}</span><b>${v.on ? "On" : pcState(this._hass, v.id) === "off" ? "Off" : "—"}</b></div>`).join("")}
        ${always.filter((c) => !stopped.includes(c)).map((c) => this._nxsCt(c)).join("")}</div>
      ${also.length ? `<div class="sk-card sk-pad nx-cts nx-nup">${hd("Also on", also.length)}${also.map((c) => this._nxsCt(c)).join("")}</div>` : ""}
      ${off.length ? `<div class="sk-card nx-cts nx-off"><button class="nx-fold" type="button" data-nxsoff="1" aria-expanded="${open}"><span>Off</span><b>${off.length}</b><ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon></button>
        ${open ? off.map((c) => this._nxsCt(c)).join("") : ""}</div>` : ""}`;
  },

  /* ---- Alerts ------------------------------------------------------------- */
  _skSysAlerts(s) {
    if (!(s.log || {}).entity) return NXSYS.alerts.call(this, s);
    const events = this._nxsLog(s), now = Date.now();
    const days = nxsDays(events, now, s.log.since);
    this._nxsDayD = days;
    const bad = days.filter((d) => d.evs.length).length;
    const day = (t) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });
    const when = (t) => {
      const mid = new Date(now);
      mid.setHours(0, 0, 0, 0);
      const back = Math.round((mid - new Date(t).setHours(0, 0, 0, 0)) / 86400000);
      const d = back === 0 ? "Today" : back === 1 ? "Yesterday" : back < 7 ? new Date(t).toLocaleDateString([], { weekday: "short" }) : day(t);
      return `${d}, ${new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
    };
    /* A stop still going on is the amber card above, not a row of history. */
    const live = this._nxsStopped(s).map((c) => c.key);
    const rows = nxsRows((events || []).filter((e) => e.from >= days[0].t0 && !(e.to == null && live.includes(e.key))));
    const show = this._nxsAll ? rows : rows.slice(0, NXS_ROWS);
    const row = (r) => {
      const d = r.boot || r.to == null ? null : nxsDur(r.to - r.from);
      return `<div class="nx-ev"><ha-icon icon="${r.boot ? "mdi:restart" : "mdi:docker"}"></ha-icon>
        <span class="nm"><b>${psEsc(this._nxsWhat(r))}</b><small>${psEsc(when(r.from))}</small></span>${d ? `<span class="v">${d[0]}<small>${d[1]}</small></span>` : ""}</div>`;
    };
    const total = pcNum(this._hass, (s.notifications || {}).total);
    return `${this._nxsNeedHtml(s, true)}
      <div class="sk-card sk-pad nx-nup"><div class="sk-hd"><span class="sk-hn">Trouble</span><span class="sk-ntsv">${events ? `<b>${bad}</b><small>${bad === 1 ? "day" : "days"}</small>` : "<b>—</b>"}</span></div>
        <div class="nx-ndays" data-scrub="nas-days" aria-hidden="true"><div class="ps-cross" hidden></div>${days.map((d) => `<i class="${d.cls}"></i>`).join("")}</div>
        <div class="sk-ntax" data-readout="nas-days"><span>${psEsc(day(days[0].t0))}</span><span>Today</span></div>
        ${rows.length ? `<div class="nx-evs">${show.map(row).join("")}</div>` : ""}
        ${rows.length > NXS_ROWS ? `<button class="nx-all" type="button" data-nxsall="1">${this._nxsAll ? "Less" : `All ${rows.length}`}</button>` : ""}</div>
      <div class="sk-card sk-pad sk-shellpage nx-nup"><div class="sk-hd"><span class="sk-hn">Messages</span><span class="sk-ntsv"><b>${total == null ? "—" : Math.round(total)}</b></span></div>${this._syAlerts(s)}</div>`;
  },

  /* ---- Perf --------------------------------------------------------------- */
  _nxsMetrics(s) {
    const pf = s.perf || {}, h = this._hass;
    const unit = (id, d) => { const st = h.states[id]; return (st && st.attributes.unit_of_measurement) || d; };
    const n = (pf.network || [])[0] || {}, w = (pf.power || {}).watts;
    const one = (key, name, id, u, span, short) => (id ? { key, name, short: short || name, ids: [id], unit: unit(id, u), span, div: 1, v: pcNum(h, id) } : null);
    const list = [one("cpu", "Processor", pf.cpu, "%", 10), one("mem", "Memory", pf.ram, "%", 10), one("gfx", "Graphics", pf.gpu_util, "%", 10),
      one("gpu", "GPU", pf.gpu_temp, "°", 10), one("board", "Board", pf.board_temp, "°", 10), one("power", "Power", w, "W", 20)];
    if (n.rx && n.tx) {
      const a = pcNum(h, n.rx), b = pcNum(h, n.tx);
      list.push({ key: "net", name: "Network", short: "Network", ids: [n.rx, n.tx], unit: "Mbit", span: 1, div: 1000, v: a == null || b == null ? null : (a + b) / 1000 });
    }
    return list.filter(Boolean);
  },

  _nxsFmt(m, v) { return v == null ? "—" : m.key === "net" ? v.toFixed(1) : String(Math.round(v)); },

  /* Five-minute means, which Home Assistant keeps already. Two sensors only
     add up where both have a sample. */
  _nxsSeries(m) {
    const all = this._nxsS || (this._nxsS = {});
    const S = all[m.key] || (all[m.key] = { at: 0, rows: null, busy: false, err: false });
    if (!S.busy && this._hass.callWS && Date.now() - S.at > NXS_STALE) {
      S.busy = true;
      this._hass.callWS({ type: "recorder/statistics_during_period", start_time: new Date(Date.now() - 86400000).toISOString(), end_time: pcNowIso(),
        statistic_ids: m.ids, period: "5minute", types: ["mean"] }).then((r) => {
        const maps = m.ids.map((id) => new Map(((r && r[id]) || []).filter((x) => x.mean != null)
          .map((x) => [typeof x.start === "number" ? x.start : Date.parse(x.start), x.mean])));
        S.rows = Array.from(maps[0].keys()).filter((t) => maps.every((q) => q.has(t))).sort((a, b) => a - b)
          .map((t) => ({ t: t + 150000, v: maps.reduce((a, q) => a + q.get(t), 0) / m.div }));
        S.err = false;
      }, () => { S.err = true; }).then(() => { S.busy = false; S.at = Date.now(); this._last = null; this._render(); });
    }
    return S;
  },

  _nxsGraph(m) {
    const S = this._nxsSeries(m), t1 = Date.now(), t0 = t1 - 86400000;
    const pts = (S.rows || []).filter((p) => p.t >= t0);
    this._nxsPerfD = { m, t0, t1, pts };
    const head = `<div class="sk-hd"><span class="sk-hn">${m.name}</span><span class="sk-ntsv nx-gv" data-readout="nas-perf"><b>${this._nxsFmt(m, m.v)}</b><small>${psEsc(m.unit)}</small></span></div>`;
    if (pts.length < 2) return `${head}<div class="nx-gr none">${S.err ? "No answer" : S.rows ? "No record" : ""}</div>`;
    let lo = Infinity, hi = -Infinity;
    pts.forEach((p) => { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); });
    const zero = m.unit === "%" || m.key === "net", mid = (hi + lo) / 2, sp = Math.max(m.span, (hi - lo) * 1.15);
    const base = zero ? 0 : mid - sp / 2, top = zero ? Math.max(m.span, hi * 1.1) : mid + sp / 2;
    const X = (t) => (((t - t0) / (t1 - t0)) * 326).toFixed(1), Y = (v) => (107 - ((v - base) / (top - base)) * 103).toFixed(1);
    /* A hole in the record is a hole in the line. */
    const runs = [];
    pts.forEach((p, i) => { if (!i || p.t - pts[i - 1].t > NXS_GAP) runs.push([]); runs[runs.length - 1].push(p); });
    const line = (r) => r.map((p, i) => `${i ? "L" : "M"}${X(p.t)} ${Y(p.v)}`).join("");
    return `${head}<div class="nx-gr" data-scrub="nas-perf" aria-hidden="true"><div class="ps-cross" hidden></div>
        <svg viewBox="0 0 326 110" preserveAspectRatio="none">${runs.map((r) => `<path class="a" d="${line(r)}L${X(r[r.length - 1].t)} 110L${X(r[0].t)} 110Z"></path><path class="l" d="${line(r)}"></path>`).join("")}</svg></div>
      <div class="sk-ntax"><span>Yesterday</span><span>Now</span></div>`;
  },

  _skSysPerf(s) {
    if (!(s.log || {}).entity) return NXSYS.perf.call(this, s);
    const ms = this._nxsMetrics(s);
    if (!ms.length) return NXSYS.perf.call(this, s);
    const m = ms.find((x) => x.key === this._nxsM) || ms[0];
    const att = (x) => `type="button" data-nxsm="${x.key}" aria-pressed="${x === m}"`;
    const tanks = ms.filter((x) => ["cpu", "mem", "gfx"].includes(x.key)), facts = ms.filter((x) => !tanks.includes(x));
    /* The fans and the per-interface rows are the page's own, kept whole. */
    const old = this._syPerf(s), at = old.indexOf(`<div class="nx-fans">`);
    return `<div class="sk-card sk-pad sk-shellpage nx-perf"><div class="nx-tanks">${tanks.map((x) =>
        `<button class="nx-pick" ${att(x)}>${this._nxTank({ v: x.v, label: x.name, col: "var(--nx-tank)", cls: x.key !== "gfx" && x.v >= 90 ? "low" : "" })}</button>`).join("")}</div>
      <div class="nx-picks">${facts.map((x) => `<button class="nx-pf" ${att(x)}><b>${this._nxsFmt(x, x.v)}<small>${psEsc(x.unit)}</small></b><span>${x.name}</span></button>`).join("")}</div>
      <div class="nx-nup nx-pgr">${this._nxsGraph(m)}</div>
      ${at < 0 ? "" : old.slice(at)}</div>`;
  },

  /* ---- sliding ------------------------------------------------------------ */
  _nxsReadout(f, kind) {
    if (kind === "nas-days") {
      const l = this._nxsDayD;
      if (!l || !l.length) return null;
      const d = l[Math.max(0, Math.min(l.length - 1, Math.floor(f * l.length)))];
      const rows = nxsRows(d.evs);
      return `<b>${psEsc(new Date(d.t0).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }))}</b><span>${
        d.cls === "none" ? "No record" : rows.length ? psEsc(rows.map((r) => this._nxsWhat(r)).join(", ")) : "All good"}</span>`;
    }
    const g = this._nxsPerfD;
    if (kind !== "nas-perf" || !g || !g.pts.length) return null;
    const t = g.t0 + f * (g.t1 - g.t0);
    const p = g.pts.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    const hole = Math.abs(p.t - t) > NXS_GAP / 2;
    return `<small class="tm">${psEsc(new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}</small><b>${hole ? "—" : this._nxsFmt(g.m, p.v)}</b>${hole ? "" : `<small>${psEsc(g.m.unit)}</small>`}`;
  },

  _nxsBind() {
    const on = (sel, fn) => this._each(sel, (el) => el.addEventListener("click", (e) => { e.stopPropagation(); fn(el); this._last = null; this._render(); }));
    on("[data-nxsoff]", () => { this._nxsOff = !this._nxsOff; });
    on("[data-nxsall]", () => { this._nxsAll = !this._nxsAll; });
    on("[data-nxsm]", (el) => { this._nxsM = el.dataset.nxsm; });
  },
});
