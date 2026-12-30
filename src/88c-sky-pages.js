/* ============================================================================
 * purdy-sky-card — the Skylight components
 *
 * The mockup's own designs, built from the shell's data rather than borrowing
 * the shell's section markup: the night rail and its event list, the week and
 * nap rasters, the zoomed climate dial and the room chart, the week capsules,
 * the Listen player and its volume ladder, the vacuum card, and the server
 * pages. What the mockup never drew but the house relies on — the nap and
 * bedtime predictions, corrections, the thermostat schedule and plans, music
 * search and presets, the vacuum's map and tonight's mode, the server's power
 * actions — is carried INTO these designs, reusing the shell's handlers, so a
 * tap here does exactly what the same tap did on the phone.
 *
 * Every SVG is drawn in a fixed viewBox and scaled by width, so nothing here
 * has to measure the DOM to render.
 * ========================================================================== */

let skUid = 0;
const skAvg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const skClk = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const skClkHtml = (ts) => {
  const s = skClk(ts);
  const m = /^(.*?)\s?([AP]M)$/i.exec(s);
  return m ? `${psEsc(m[1])}<small>${psEsc(m[2])}</small>` : psEsc(s);
};
const skHMHtml = (mins) => {
  if (mins == null) return `<span class="ps-nodata">—</span>`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h}<small>h</small> ${m}<small>m</small>` : `${m}<small>m</small>`;
};
const skDayName = (ts, night) => {
  const d = new Date(ts);
  if (night && d.getHours() < 12) d.setDate(d.getDate() - 1);
  return d.toLocaleDateString([], { weekday: "short" });
};
/* Minutes after noon, so a 6:30 PM and a 7:10 PM bedtime average sensibly
   and a 1 AM wake sits after midnight rather than before noon. */
const skMinOfNight = (ts) => { const d = new Date(ts); const m = d.getHours() * 60 + d.getMinutes(); return m < 720 ? m + 1440 : m; };
const skMinText = (m) => {
  if (m == null) return "—";
  const d = new Date(2000, 0, 1, 0, 0); d.setMinutes(Math.round(m) % 1440);
  return skClk(d.getTime());
};
const SK_ROOM_COLS = ["var(--ps-deep)", "var(--sk-r2)", "var(--sk-r3)", "var(--ps-heat)", "var(--sk-lamp)", "var(--sk-media)"];

Object.assign(PurdySkyCard.prototype, {

  /* ============================================================ NURSERY === */

  _skNurse() {
    const sec = this._skSec("nursery");
    if (!sec) return null;
    let m = null;
    try { m = this._nurseryModel(sec); } catch (e) { m = null; }
    if (!m) return null;
    const nights = m.sessions.filter((s) => s.night);
    const past = nights.filter((s) => !s.active);
    return { sec, m, nights, past };
  },

  /* The night as a picture: settling, asleep, each time someone went in.
     6 PM to 8 AM of the evening it began. */
  _skRail(s, big, opts) {
    const o = opts || {};
    /* The week's rails draw in a ~150px column, so a 340-wide viewBox scaled
       them to under half size: a 3.6px bar with 1.3px wake marks. The small
       rail's viewBox is its drawn width, so its strokes are the size written. */
    /* From 700px a rail is drawn two to three times wider than the phone's,
       and a viewBox that wide keeps its marks and its hour labels at the size
       they were designed at instead of blowing them up. The phone keeps 340/160. */
    const wideW = this._skHas && this._skHas("tab");
    const W = o.w || (big ? (wideW ? 440 : 340) : (wideW ? 300 : 160)), id = "skjg" + (++skUid);
    const th = big ? 14 : 10, y = big ? 24 : 9, H = big ? 58 : 21;
    const t0d = new Date(s.from);
    if (t0d.getHours() < 12) t0d.setDate(t0d.getDate() - 1);
    t0d.setHours(18, 0, 0, 0);
    let T0 = t0d.getTime();
    if (s.from < T0) T0 = s.from - 30 * 60000;
    const T1 = T0 + 14 * 3600000;
    const x = (t) => skClamp((t - T0) / (T1 - T0)) * W;
    const end = s.active ? Math.min(this._nowMs(), T1) : (s.wokeAt || s.to);
    let out = `<svg class="sk-rail${big ? " big" : ""}" viewBox="0 0 ${W} ${H}" role="img"
        aria-label="${psEsc(skDayName(s.from, true))} night: settled ${psEsc(skClk(s.settledAt))}, ${skjWakes(s)} wake-ups">
      <defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="var(--sk-j2)"/><stop offset="1" stop-color="var(--ps-deep)"/></linearGradient></defs>
      <rect x="0" y="${y}" width="${W}" height="${th}" rx="${th / 2}" class="trk"/>`;
    const xs = x(s.from), xa = x(s.settledAt), xe = x(end);
    if (xa > xs) out += `<rect x="${xs.toFixed(1)}" y="${y}" width="${Math.max(th, xa - xs + th / 2).toFixed(1)}" height="${th}" rx="${th / 2}" class="set"/>`;
    out += `<rect x="${xa.toFixed(1)}" y="${y}" width="${Math.max(th, xe - xa).toFixed(1)}" height="${th}" rx="${th / 2}" fill="url(#${id})"${s.active ? ` class="live"` : ""}/>`;
    (s.events || []).forEach((t) => {
      const xv = x(t);
      out += big
        ? `<rect x="${(xv - 1.5).toFixed(1)}" y="${y}" width="3" height="${th}" class="vis"/>`
        : `<rect x="${(xv - 1.75).toFixed(1)}" y="${y - 1}" width="3.5" height="${th + 2}" rx="1.75" class="vis vcut"/>`;
      out += big
        ? `<line x1="${xv.toFixed(1)}" x2="${xv.toFixed(1)}" y1="${y - 9}" y2="${y}" class="visl"/><circle cx="${xv.toFixed(1)}" cy="${y - 12}" r="3.6" class="visd"/>`
        : "";
    });
    /* A check-in: somebody went in, he did not wake. Kept on the big rail as a
       hollow mark over the bar it no longer breaks, and left off the small one,
       where a 3px mark could not be told from a wake-up anyway. */
    if (big) (s.checks || []).forEach((t) => {
      const xv = x(t);
      out += `<line x1="${xv.toFixed(1)}" x2="${xv.toFixed(1)}" y1="${y - 8}" y2="${y + th}" class="ckl"/><circle cx="${xv.toFixed(1)}" cy="${y - 12}" r="3.4" class="ckd"/>`;
    });
    if (big) {
      [[0, "6p"], [3, "9p"], [6, "12a"], [9, "3a"], [12, "6a"]].forEach(([hh, l]) => {
        const xv = x(T0 + hh * 3600000);
        out += `<text x="${Math.min(W - 10, Math.max(2, xv)).toFixed(1)}" y="${H - 2}" text-anchor="${hh === 0 ? "start" : "middle"}" class="ax">${l}</text>`;
      });
    }
    if (o.avg != null) {
      const xv = x(o.avg);
      out += `<line x1="${xv.toFixed(1)}" x2="${xv.toFixed(1)}" y1="${y - 3}" y2="${y + th + 3}" class="avg"/>`;
    }
    out += `</svg>`;
    return { svg: out, T0, T1 };
  },

  /* Delta against his own previous nights — a comparison, so it earns a chip. */
  _skNightDelta(n, past) {
    const others = past.filter((s) => s.from !== n.from).slice(-7).map((s) => s.asleepMinutes);
    const a = skAvg(others);
    if (a == null || n.active) return "";
    const d = Math.round(n.asleepMinutes - a);
    return `<span class="ps-chip ${d >= 0 ? "good" : "warn"}">${d >= 0 ? "+" : "−"}${psHM(Math.abs(d))} vs avg</span>`;
  },

  /* _skBabyHome moved to 88j-sky-babycard.js (v1.128.0): five faces by time of day. */

  /* Columns for the two- and three-pane layouts. Each is its own flex stack,
     so a tall card in one never stretches a row in another. The phone never
     calls this: its markup is exactly what it was. */
  _skCols(cols, cls) {
    const live = cols.map((c) => c.filter(Boolean).join("")).filter(Boolean);
    return `<div class="sk-cols n${live.length} ${cls || ""}">${live.map((c, i) => `<div class="sk-col c${i}">${c}</div>`).join("")}</div>`;
  },

  /* ============================================================ CLIMATE === */

  _skClim() {
    const sec = this._skSec("climate");
    if (!sec) return null;
    const h = this._hass;
    const id = sec.goal || sec.thermostat;
    const th = h.states[sec.goal] || h.states[sec.thermostat];
    const ct = th ? th.attributes.current_temperature : null;
    /* GTTC publishes the active zone's temperature ROUNDED (72 against the
       zone sensor's 72.3), and the dial printed it as "72.0° 2nd Floor" right
       above a 2nd Floor tile reading 72.3°. The zone sensor is the reading
       the label names, so the dial reads it; GTTC's figure is the fallback. */
    const zc = sec.zones || {};
    const zAct = (zc.options || []).find((z) => z.temp && pcState(h, zc.select) === z.option);
    const zt = zAct ? pcNum(h, zAct.temp) : null;
    const cur = zt != null ? zt : ct == null || ct === "" ? null : Number(ct);   // Number(null) is 0
    const goal = th ? this._optGoal(id, this._climGoalReal(th)) : null;
    const band = this._climateBand(sec);
    const action = th ? String(th.attributes.hvac_action || "idle") : "";
    const mode = th ? th.state : "unavailable";
    const outside = this._config.weather_temp ? pcNum(h, this._config.weather_temp) : null;
    const rooms = (sec.rooms || []).map((r, i) => ({ r, i, ...this._roomRead(r), col: SK_ROOM_COLS[i % SK_ROOM_COLS.length] }));
    return { sec, th, id, cur: Number.isFinite(cur) ? cur : null, goal, band, action, mode, outside, rooms };
  },

  /* The dial, zoomed to the band the house actually lives in, so a tenth of a
     degree moves the dot. The reading is a dot ON the track at the end of the
     fill; the goal is a notch OUTSIDE it, so the two can sit 0.2° apart and
     both still read. The stroke is heat or cool — colour carries the mode. */
  _skGauge(size, stroke, o) {
    const mid = o.goal != null ? o.goal : (o.inside != null ? o.inside : 70);
    const LO = Math.floor(mid - 6), HI = LO + 13;
    const c = size / 2, r = c - stroke / 2 - (o.pad == null ? 14 : o.pad);
    const ang = (v) => -120 + skClamp((v - LO) / (HI - LO)) * 240;
    const P = (a, rr) => { const t = a * Math.PI / 180; return [c + rr * Math.sin(t), c - rr * Math.cos(t)]; };
    const arc = (a0, a1) => { const [x0, y0] = P(a0, r), [x1, y1] = P(a1, r); return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
    const cool = /cool/.test(o.mode || "") && !/heat/.test(o.mode || "");
    const col = cool ? "var(--ps-cool)" : "var(--ps-heat)";
    const id = "skg" + (++skUid);
    let s = `<svg viewBox="0 0 ${size} ${size}" class="sk-gauge" role="img" aria-label="Inside ${o.inside == null ? "unknown" : o.inside.toFixed(1)}°, goal ${o.goal == null ? "none" : o.goal}°">
      <defs><linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${col}" stop-opacity=".45"/><stop offset="1" stop-color="${col}"/></linearGradient></defs>
      <path d="${arc(-120, 120)}" fill="none" stroke="var(--ps-track)" stroke-width="${stroke}" stroke-linecap="round"/>`;
    if (o.inside != null && o.mode !== "off") s += `<path d="${arc(-120, Math.max(-119, ang(o.inside)))}" fill="none" stroke="url(#${id})" stroke-width="${stroke}" stroke-linecap="round" opacity="${o.active ? 1 : .85}"/>`;
    if (o.ticks) {
      for (let v = LO; v <= HI; v++) {
        const a = ang(v), major = v % 5 === 0;
        const [x1, y1] = P(a, r - stroke / 2 - 5), [x2, y2] = P(a, r - stroke / 2 - (major ? 13 : 8));
        s += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--ps-dim)" stroke-width="${major ? 2 : 1.2}" stroke-linecap="round" opacity="${major ? .7 : .35}"/>`;
      }
      [[LO, -120], [HI, 120]].forEach(([v, a]) => { const [tx, ty] = P(a, r); s += `<text x="${tx.toFixed(1)}" y="${(ty + stroke + 13).toFixed(1)}" text-anchor="middle" class="ax">${v}°</text>`; });
    }
    if (o.goal != null && !o.noGoal) {
      const ga = ang(o.goal), [n1x, n1y] = P(ga, r + stroke / 2 + 3), [n2x, n2y] = P(ga - 4, r + stroke / 2 + 12), [n3x, n3y] = P(ga + 4, r + stroke / 2 + 12);
      s += `<path d="M${n1x.toFixed(1)} ${n1y.toFixed(1)} L${n2x.toFixed(1)} ${n2y.toFixed(1)} L${n3x.toFixed(1)} ${n3y.toFixed(1)} Z" fill="${col}"/>`;
    }
    if (o.inside != null) {
      const [ix, iy] = P(ang(o.inside), r);
      s += `<circle cx="${ix.toFixed(1)}" cy="${iy.toFixed(1)}" r="${(stroke * .62).toFixed(1)}" fill="var(--sk-card)" stroke="var(--ps-text)" stroke-width="${Math.max(2.5, stroke * .3).toFixed(1)}"/>`;
    }
    return s + `</svg>`;
  },

  _skHist(id) {
    const raw = (this._history || {})[id];
    if (!raw || raw.length < 2) return null;
    const pts = raw.map((p) => ({ t: p.t, v: parseFloat(p.s) })).filter((p) => Number.isFinite(p.v));
    return pts.length >= 2 ? pts : null;
  },

  _skSpark(r, W, H) {
    if (r.t == null || r.via) return `<span class="sk-spk hatch" style="width:${W}px;height:${H}px" role="img" aria-label="No reading"></span>`;
    const pts = this._skHist(r.r.temp);
    if (!pts) return `<span class="sk-spk none" style="width:${W}px;height:${H}px" role="img" aria-label="No history"></span>`;
    const poly = pcSparkPoly(pcDownsample(pts, 28), W, H, 3, null, null);
    return `<svg class="sk-spk" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline fill="none" stroke="${r.col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${poly}"/></svg>`;
  },

  /* Home's rooms. The phone gets one strip of five cells (2026-12-05) — the
     sparklines live in the Climate app — and the desk keeps the list. A room
     reading through its fallback (the thermostat) is NOT that room's
     reading: the bell already said Kitchen was offline while this row read
     72.5° off the hallway, so it draws as missing, hatched. */
  _skRoomsHome(rooms) {
    if (this._skHas("desk")) {
      return `<div class="sk-rooms">${rooms.map((x) => `<div class="sk-crow" style="--c:${x.col}"><span class="sw${x.t == null || x.via ? " off" : ""}"></span><span class="nm">${psEsc(x.r.name)}</span>${this._skSpark(x, 72, 22)}${this._skRoomVal(x)}</div>`).join("")}</div>`;
    }
    return `<div class="sk-rstrip" style="--n:${rooms.length}">${rooms.map((x) => {
      const off = x.t == null || !!x.via;
      const nm = x.r.short || String(x.r.name || "").split(/[\s']/)[0];
      return `<div class="rc${off ? " off" : ""}" style="--c:${x.col}"><span class="sw"></span><b>${off ? "—" : x.t.toFixed(1) + "°"}</b><small>${psEsc(nm)}</small></div>`;
    }).join("")}</div>`;
  },

  _skRoomVal(r) {
    if (r.via) return `<span class="sk-rv off">offline</span>`;
    if (r.t == null) return `<span class="sk-rv off">${r.offSince ? "offline" : "—"}</span>`;
    return `<span class="sk-rv">${r.t.toFixed(1)}°</span>`;
  },

  _skClimateHome() {
    const C = this._skClim();
    if (!C) return "";
    const { sec, cur, goal, band, action, mode, rooms } = C;
    const vals = rooms.filter((x) => x.t != null).map((x) => x.t);
    const spread = vals.length > 1 ? Math.max(...vals) - Math.min(...vals) : null;
    const goalTxt = band ? `${band[0]}–${band[1]}°` : goal == null ? "—" : `${goal}°`;
    if (sec.app) return this._skClimateHomeApp(C, goalTxt);
    return `<div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-heat)"><ha-icon icon="mdi:fire"></ha-icon></span><span class="sk-hn">${psEsc(sec.title || "Climate")}</span>
        <span class="sk-status ${action === "heating" ? "heat" : action === "cooling" ? "cool" : ""}">${psEsc(this._humanize(mode))} · ${psEsc(this._humanize(action))}</span></div>
      <div class="sk-climrow">
        <div class="sk-dialsm">${this._skGauge(132, 10, { inside: cur, goal, mode, noGoal: true, pad: 10 })}
          <div class="sk-dialc"><b>${cur == null ? "—" : cur.toFixed(1) + "°"}</b><span>${psEsc(this._climateSource(sec, cur))}</span></div></div>
        <div class="sk-ctiles">
          <div class="st3"><b class="heat">${psEsc(goalTxt)}</b><span>Goal</span></div>
          <div class="st3"><b>${spread == null ? "—" : spread.toFixed(1) + "°"}</b><span>Room spread</span></div>
        </div>
      </div>
      ${this._skRoomsHome(rooms)}`;
  },

  /* With `app:` the card is Climate's whole presence on the dashboard, so it
     carries the everyday jobs itself — the goal, the next step of the plan,
     a hold to cancel — and everything else is one tap away in the app. The
     steppers, the strip and the hold stop their own taps (data-step,
     data-sheet, data-arm), so only the rest of the card navigates. */
  _skClimateHomeApp(C, goalTxt) {
    const { sec, cur, mode, action, rooms } = C;
    const off = mode === "off";
    const strip = sec.schedule ? this._schedStripHtml(sec) : "";
    return `<div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-heat)"><ha-icon icon="mdi:fire"></ha-icon></span><span class="sk-hn">${psEsc(sec.title || "Climate")}</span>
        <span class="sk-status ${action === "heating" ? "heat" : action === "cooling" ? "cool" : ""}">${psEsc(this._humanize(mode))} · ${psEsc(this._humanize(action))}</span>
        <ha-icon class="sk-go" icon="mdi:chevron-right"></ha-icon></div>
      <div class="sk-climrow">
        <div class="sk-dialsm">${this._skGauge(132, 10, { inside: cur, goal: C.goal, mode, noGoal: true, pad: 10 })}
          <div class="sk-dialc"><b>${cur == null ? "—" : cur.toFixed(1) + "°"}</b><span>${psEsc(this._climateSource(sec, cur))}</span></div></div>
        <div class="sk-goalrow sm">
          <button class="sk-pm" type="button" data-step="-1" aria-label="Lower goal"${off ? " disabled" : ""}><ha-icon icon="mdi:minus"></ha-icon></button>
          <div class="g"><b>${psEsc(off ? "Off" : goalTxt)}</b><span>Goal</span></div>
          <button class="sk-pm" type="button" data-step="1" aria-label="Raise goal"${off ? " disabled" : ""}><ha-icon icon="mdi:plus"></ha-icon></button>
        </div>
      </div>
      ${strip ? `<div class="sk-hstrip">${strip}</div>` : ""}
      ${this._holdHtml(sec)}
      ${this._skRoomsHome(rooms)}`;
  },

  _skClimate() {
    const C = this._skClim();
    if (!C) return this._skTitle("Climate") + `<div class="sk-card sk-pad"><div class="sk-empty">No climate section is configured.</div></div>`;
    const { sec, cur, goal, band, action, mode, outside, rooms } = C;
    const chips = this._climateChips ? this._climateChips(sec) : "";
    const status = `<span class="sk-status big ${action === "heating" ? "heat" : action === "cooling" ? "cool" : ""}">${psEsc(this._humanize(mode))} · ${psEsc(this._humanize(action))}</span>`;
    const zc = sec.zones || {};
    const zones = (zc.options || []).map((z) => ({ label: z.label || z.option, t: pcNum(this._hass, z.temp), on: pcState(this._hass, zc.select) === z.option }));
    const parts = [this._skTitle(sec.title || "Climate", status)];
    const P = {};
    P.dial = (`<div class="sk-card sk-pad sk-dialcard">
        ${chips ? `<div class="sk-chiprow">${chips}</div>` : ""}
        <div class="sk-dial">${this._skGauge(280, 18, { inside: cur, goal, mode, ticks: true, active: action === "heating" || action === "cooling" })}
          <div class="sk-dialc big"><b>${cur == null ? "—" : cur.toFixed(1)}<sup>°</sup></b><span>${psEsc(this._climateSource(sec, cur))}</span></div></div>
        <div class="sk-goalrow">
          <button class="sk-pm" type="button" data-step="-1" aria-label="Lower goal"><ha-icon icon="mdi:minus"></ha-icon></button>
          <div class="g"><b>${band ? `${band[0]}–${band[1]}°` : goal == null ? "—" : goal + "°"}</b><span>Goal</span></div>
          <button class="sk-pm" type="button" data-step="1" aria-label="Raise goal"><ha-icon icon="mdi:plus"></ha-icon></button>
        </div>
        <div class="sk-ctlrows">${this._seasonHtml(sec)}${this._planHtml(sec)}${this._holdHtml(sec)}</div>
      </div>`);
    parts.push(P.dial);
    const strip = sec.schedule ? this._schedStripHtml(sec) : "";
    if (strip) { P.sched = `<div class="sk-card sk-pad sk-sched">${strip}</div>`; parts.push(P.sched); }
    if (zones.length || outside != null) {
      P.zones = (`<div class="sk-zones">${zones.map((z) => `<div class="st3${z.on ? " on" : ""}"><b>${z.t == null ? "—" : z.t.toFixed(1) + "°"}</b><span>${psEsc(z.label)}</span></div>`).join("")}${
        outside == null ? "" : `<div class="st3"><b>${outside.toFixed(1)}°</b><span>Outside</span></div>`}</div>`);
      parts.push(P.zones);
    }
    P.chart = (`<div class="sk-chartwrap" id="sk-chartwrap">
        <div class="sk-card sk-pad sk-chartcard" id="sk-c-chart">
          <div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-heat)"><ha-icon icon="mdi:chart-bell-curve-cumulative"></ha-icon></span><span class="sk-hn" id="sk-chartt">Rooms</span><span class="ps-chip" id="sk-chartv">24h</span></div>
          ${this._skRoomChart(rooms, goal)}
        </div>
        <div class="sk-roomlist">${rooms.map((x) => `<button class="sk-room" type="button" data-skroom="${x.i}" data-info="${psEsc(x.r.temp)}" style="--c:${x.col}">
            <span class="sw${x.t == null ? " off" : ""}"></span>
            <span class="nm">${psEsc(x.r.name)}<small>${x.via ? `via ${psEsc(x.via)}` : x.hu != null ? `${Math.round(x.hu)}% humidity` : x.t == null ? "not reporting" : "&nbsp;"}</small></span>
            ${this._skSpark(x, 64, 26)}${this._skRoomVal(x)}</button>`).join("")}</div>
      </div>`);
    parts.push(P.chart);
    if (sec.graph) { P.wave = this._skWaveCard(sec); parts.push(P.wave); }
    /* The dial and its controls hold still on the left (pinned while they
       fit the window) while the rooms scroll past on the right. */
    const pin = (x) => `<div class="sk-pin">${x.filter(Boolean).join("")}</div>`;
    if (this._skHas("wide")) return parts[0] + this._skCols([[pin([P.dial, P.zones])], [P.chart], [P.sched, P.wave]], "sk-climcols");
    if (this._skHas("split")) return parts[0] + this._skCols([[pin([P.dial, P.zones])], [P.sched, P.chart, P.wave]], "sk-climcols");
    return parts.join("");
  },

  /* Inside and out over the graph's window. The shell's wave is a bare
     picture — on the phone its legend and range sit in the section around
     it, and here they were never drawn: two unlabelled lines with no scale
     and no clock. The key names each line with its reading now, the range
     says what the height spans, and the axis says when. */
  _skWaveCard(sec) {
    const svg = this._waveSvg(sec);
    const head = `<div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-cool)"><ha-icon icon="mdi:home-thermometer-outline"></ha-icon></span><span class="sk-hn">Inside and out</span>${
      svg && this._waveRange ? `<span class="ps-chip">${Math.round(this._waveRange.lo)}–${Math.round(this._waveRange.hi)}°</span>` : ""}</div>`;
    if (!svg) return `<div class="sk-card sk-pad">${head}<div class="sk-empty">${this._histErr ? "History would not load" : "No history yet"}</div></div>`;
    const g = sec.graph || {};
    const inNow = pcNum(this._hass, g.inside), outNow = pcNum(this._hass, g.outside);
    const key = (col, name, v) => `<span class="sk-key" style="--c:${col}"><i></i>${name}<b>${v == null ? "—" : pcDeg(Math.round(v * 10) / 10) + "°"}</b></span>`;
    const hours = g.hours || 24, now = this._nowMs();
    const ax = [0, 1, 2, 3, 4].map((k) => {
      if (k === 4) return "<span>now</span>";
      const t = now - hours * 3600000 + k * hours / 4 * 3600000;
      return `<span>${psEsc(new Date(t).toLocaleTimeString([], { hour: "numeric" }).replace(/\s?([AP])M/i, (m, x) => x.toLowerCase()))}</span>`;
    }).join("");
    return `<div class="sk-card sk-pad">${head}
        <div class="sk-keys">${key("var(--ps-cool)", "Inside", inNow)}${key("var(--ps-heat)", "Outside", outNow)}</div>
        <div class="sk-wave">${svg}</div><div class="sk-wax">${ax}</div></div>`;
  },

  /* All rooms over 24 hours on one scale. The row under the chart lights its
     line and dims the rest (see _skFrame). */
  _skRoomChart(rooms, goal) {
    const W = 340, H = 150, top = 10, bot = 124;
    const now = this._nowMs(), t0 = now - 24 * 3600000;
    const series = rooms.map((x) => ({ x, pts: (this._skHist(x.r.temp) || []).filter((p) => p.t >= t0) })).filter((s) => s.pts.length > 1);
    if (!series.length) return `<div class="sk-empty">No history yet</div>`;
    const all = series.flatMap((s) => s.pts.map((p) => p.v)).concat(goal == null ? [] : [goal]);
    let lo = Math.floor(Math.min(...all) - .5), hi = Math.ceil(Math.max(...all) + .5);
    if (hi - lo < 4) { const m = (hi + lo) / 2; lo = Math.floor(m - 2); hi = Math.ceil(m + 2); }
    const xx = (t) => skClamp((t - t0) / (now - t0)) * W, yy = (v) => top + (hi - v) / (hi - lo) * (bot - top);
    let s = `<svg class="sk-chart" id="sk-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rooms over 24 hours">`;
    for (let v = Math.ceil(lo); v <= hi; v += (hi - lo > 6 ? 2 : 1)) s += `<line x1="0" x2="${W}" y1="${yy(v).toFixed(1)}" y2="${yy(v).toFixed(1)}" class="gr"/><text x="${W}" y="${(yy(v) - 3).toFixed(1)}" text-anchor="end" class="ax">${v}</text>`;
    if (goal != null) s += `<line x1="0" x2="${W}" y1="${yy(goal).toFixed(1)}" y2="${yy(goal).toFixed(1)}" class="goal"/>`;
    series.forEach(({ x, pts }) => {
      const d = pcDownsample(pts, 60).map((p, i) => `${i ? "L" : "M"}${xx(p.t).toFixed(1)} ${yy(p.v).toFixed(1)}`).join("");
      const e = pts[pts.length - 1];
      s += `<path class="ln r${x.i}" d="${d}" fill="none" stroke="${x.col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
      s += `<circle class="ev r${x.i}" cx="${xx(e.t).toFixed(1)}" cy="${yy(e.v).toFixed(1)}" r="4" fill="${x.col}" stroke="var(--sk-card)" stroke-width="2"/>`;
    });
    for (let k = 0; k <= 4; k++) {
      const t = t0 + k * 6 * 3600000;
      const l = new Date(t).toLocaleTimeString([], { hour: "numeric" }).replace(/\s?([AP])M/i, (a, b) => b.toLowerCase());
      s += `<text x="${Math.min(W - 12, Math.max(4, xx(t))).toFixed(1)}" y="${H - 4}" text-anchor="${k === 0 ? "start" : k === 4 ? "end" : "middle"}" class="ax">${k === 4 ? "now" : l}</text>`;
    }
    return s + `</svg>`;
  },

  /* ============================================================ WEATHER === */

  /* The week as capsules on one shared scale: the shape before any number. */
  /* `rowsIn` draws another set of days on the same rail — the weather sheet's
     Past tab hands it the measured record. */
  _skWeekRail(rowsIn) {
    const sec = this._weatherSection();
    const rows = rowsIn || (this._wxFc || []).slice(0, (sec && sec.days) || 7);
    if (!rows.length) return `<div class="sk-empty">${this._wxFcErr ? "The forecast would not load" : "Reading the forecast…"}</div>`;
    /* Calendar dots ride under each day label, on 10px the rail grows by. */
    const cal = !rowsIn && this._skCalCfg && this._skCalCfg() && this._skCalEv;
    const W = 340, H = cal ? 206 : 196, top = 22, bot = 148;
    const vals = rows.flatMap((d) => [d.lo, d.hi]).filter((v) => v != null);
    if (!vals.length) return `<div class="sk-empty">The forecast carried no temperatures</div>`;
    const live = sec ? this._wxLive(sec) : null;
    const lo = Math.min(...vals, live == null ? Infinity : live) - 3, hi = Math.max(...vals, live == null ? -Infinity : live) + 3;
    const y = (t) => top + (hi - t) / (hi - lo) * (bot - top), cw = W / rows.length;
    let s = `<svg class="sk-weekrail" viewBox="0 0 ${W} ${H}" role="img" aria-label="Week ahead, lows and highs">`;
    rows.forEach((d, i) => {
      const cx = cw * i + cw / 2, id = "skw" + (++skUid);
      const a = d.lo == null ? d.hi : d.lo, b = d.hi == null ? d.lo : d.hi;
      s += `<rect x="${(cx - 6).toFixed(1)}" y="${top}" width="12" height="${bot - top}" rx="6" class="trk"/>`;
      /* Where the drawn capsule actually ends. A day with one end (NWS drops
         today's high in the evening) draws a 12px stub CENTRED on its value;
         the labels used to hang off the value itself, so the low's number sat
         on top of its own stub. */
      let cTop = b == null ? null : y(b), cBot = a == null ? null : y(a);
      if (a != null && b != null) {
        if (cBot - cTop < 12) { const m = (cTop + cBot) / 2; cTop = m - 6; cBot = m + 6; }
        s += `<defs><linearGradient id="${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${skTempCol(a)}"/><stop offset="1" stop-color="${skTempCol(b)}"/></linearGradient></defs>`;
        s += `<rect x="${(cx - 6).toFixed(1)}" y="${cTop.toFixed(1)}" width="12" height="${(cBot - cTop).toFixed(1)}" rx="6" fill="url(#${id})"/>`;
      }
      if (d.hi != null) s += `<text x="${cx.toFixed(1)}" y="${(cTop - 7).toFixed(1)}" text-anchor="middle" class="hi">${Math.round(d.hi)}</text>`;
      if (d.lo != null) s += `<text x="${cx.toFixed(1)}" y="${(cBot + 15).toFixed(1)}" text-anchor="middle" class="lo">${Math.round(d.lo)}</text>`;
      if (d.today && live != null) s += `<circle cx="${cx.toFixed(1)}" cy="${y(live).toFixed(1)}" r="6.5" fill="var(--sk-card)" stroke="var(--ps-text)" stroke-width="3"/>`;
      s += `<text x="${cx.toFixed(1)}" y="174" text-anchor="middle" class="dw${d.today ? " td" : ""}">${psEsc(this._wxDow(d.ts, d.today))}</text>`;
      if (cal && d.ts != null) {
        const dots = this._skCalDots(d.ts);
        dots.forEach((c, k) => { s += `<circle cx="${(cx + (k - (dots.length - 1) / 2) * 8).toFixed(1)}" cy="184" r="2.6" style="fill:${c}" class="cal"/>`; });
      }
      if (d.pop != null && d.pop >= 40) s += `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" class="pop">${Math.round(d.pop)}%</text>`;
    });
    return s + `</svg>`;
  },

  /* ============================================================== MEDIA === */

  _skMediaHome(only) {
    const np = this._skSec("nowplaying");
    const h = this._hass;
    const rows = [];
    (np && only !== "music" ? np.tvs || [] : []).forEach((t) => {
      const st = pcState(h, t.media_player || t.remote);
      const on = st && st !== "off" && st !== "unavailable" && st !== "unknown";
      /* Home shows only what is on; the Media tab keeps every set. */
      if (only === "home" && !on) return;
      const app = pcState(h, t.app_sensor);
      const appOk = app && app !== "unknown" && app !== "unavailable";
      rows.push(`<button class="sk-mrow" type="button" data-sktab="media" data-face="watch">
          <span class="sk-apptile${on ? " on" : ""}">${this._appIcon(np, appOk ? app : null)}</span>
          <span class="sk-mt"><b>${psEsc(t.name)} TV</b><small>${on ? psEsc(appOk ? app : "On") : appOk ? `Off · ${psEsc(app)} last` : "Off"}</small></span>
          <span class="sk-dotst ${on ? "on" : ""}">${on ? "On" : "Off"}</span></button>`);
    });
    const live = ((this._config.now_playing || {}).players || []).map((p) => ({ p, st: h.states[p.entity] })).filter((x) => this._liveMusic(x.st));
    if (live.length) {
      const first = live.find((x) => x.st.state === "playing") || live[0];
      const a = first.st.attributes;
      const rest = live.filter((x) => x !== first);
      if (rows.length) rows.push(`<div class="sk-sep"></div>`);
      rows.push(`<button class="sk-mrow" type="button" data-sktab="media" data-face="listen">
          <span class="sk-art sm">${a.entity_picture_local ? `<img src="${psEsc(a.entity_picture_local)}" alt=""/>` : `<ha-icon icon="mdi:music-note"></ha-icon>`}${first.st.state === "playing" ? `<span class="sk-eq"><i></i><i></i><i></i></span>` : ""}</span>
          <span class="sk-mt"><b>${psEsc(a.media_title || "Playing")}</b><small>${psEsc(first.p.name || pcName(h, first.p.entity))}${a.media_artist ? ` · ${psEsc(a.media_artist)}` : ""}</small></span>
          <span class="sk-pile">${rest.slice(0, 3).map((x) => x.st.attributes.entity_picture_local ? `<img src="${psEsc(x.st.attributes.entity_picture_local)}" alt=""/>` : `<i></i>`).join("")}</span></button>`);
    }
    if (!rows.length) return "";
    return `<div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-media)"><ha-icon icon="mdi:play-box-outline"></ha-icon></span><span class="sk-hn">${only === "music" ? "Playing elsewhere" : "Media"}</span>
        ${this._skPlayingChip(live)}</div>${rows.join("")}`;
  },

  _lightsBodyHalf(lsec, lights, half) {
    this._lightHalf = half;
    try { return this._lightsBody(lsec, lights); } finally { this._lightHalf = null; }
  },

  /* Skylight counts every lit light, the guarded one too, so this chip, the
     Home tile and the rail say the same number (2026-12-05). */
  _skLightChip(lights) {
    const on = lights.filter((l) => l.on && !l.gone).length;
    const dead = this._lightDead(lights);
    const tail = dead ? ` · ${dead} offline` : "";
    return on ? `<span class="ps-chip lit">${on} on${tail}</span>` : `<span class="ps-chip">All off${tail}</span>`;
  },

  /* Paused is not playing: two paused rooms read "2 paused", not "2 playing". */
  _skPlayingChip(live) {
    /* One live player is the row under the header; the chip said it twice. */
    if (live.length < 2) return "";
    const n = live.filter((x) => x.st.state === "playing").length;
    return n ? `<span class="ps-chip good"><span class="ps-dot"></span>${n} playing</span>` : `<span class="ps-chip">${live.length} paused</span>`;
  },

  _skMedia() {
    const face = this._skFaceNow();
    const live = this._mediaLive ? this._mediaLive() : { tv: false, music: false };
    const dot = (o) => (o ? `<span class="sk-live"></span>` : "");
    const seg = `<div class="sk-seg" role="tablist" aria-label="Watch or listen">
        <button type="button" role="tab" data-skface="watch" aria-selected="${face === "watch"}">${dot(live.tv)}Watch</button>
        <button type="button" role="tab" data-skface="listen" aria-selected="${face === "listen"}">${dot(live.music)}Listen</button></div>`;
    const title = this._skTitle("Media");
    const sheets0 = this._config.sheets || {};
    const spec0 = (sheets0.media && sheets0.media.card) ? sheets0.media : sheets0.tv;
    /* From 1100px there is room for both faces at once, so the switch goes:
       Watch on the left, Listen on the right, each under its own name with
       the same live dot the switch carried. */
    if (this._skHas("desk")) {
      const hd = (t, on) => `<h2 class="sk-facehd">${on ? `<span class="sk-live"></span>` : ""}${t}</h2>`;
      const watch = spec0 && spec0.card
        ? `<div class="sk-card sk-remotecard"><div class="ps-host" id="sk-remote"></div></div>`
        : `<div class="sk-card sk-pad"><div class="sk-empty">No television is configured.</div></div>`;
      return title + this._skCols([[hd("Watch", live.tv), watch], [hd("Listen", live.music), this._skListen()]], "sk-mediacols");
    }
    if (face === "watch") {
      const sheets = this._config.sheets || {};
      const spec = (sheets.media && sheets.media.card) ? sheets.media : sheets.tv;
      const music = this._skMediaHome("music");
      return title + seg + (spec && spec.card
        ? `<div class="sk-card sk-remotecard"><div class="ps-host" id="sk-remote"></div></div>`
        : `<div class="sk-card sk-pad"><div class="sk-empty">No television is configured.</div></div>`)
        + (live.music && music ? `<div class="sk-card sk-pad">${music}</div>` : "");
    }
    return title + seg + this._skListen();
  },

  /* Listen, as the mockup drew it: the cover, the transport, a ladder for
     the volume and a grid of rooms — then everything the old sheet could do
     that the mockup never drew: every room's level, grouping, search,
     presets, saved and recent. */
  _skListen() {
    const sec = (this._config.sections || []).find((x) => x.type === "music");
    if (!sec) return `<div class="sk-card sk-pad"><div class="sk-empty">No music section is configured.</div></div>`;
    const h = this._hass;
    const target = this._activePlayer();
    const tst = target && h.states[target];
    const tm = this._liveMusic(tst);
    const a = (tm && tm.attributes) || {};
    const playing = !!(tm && tst.state === "playing");
    const vol = tst && tst.attributes.volume_level != null ? Math.round(tst.attributes.volume_level * 100) : null;
    const tname = (sec.players || []).find((p) => p.entity === target);
    const np = this._nowPlaying();
    const elsewhere = np && target && np.entity !== target && !tm;
    const groupIds = this._groupOf(target);
    const rungs = 16;
    const ladder = `<div class="sk-ladder" id="sk-ladder" data-entity="${psEsc(target || "")}" role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${vol == null ? 0 : vol}" tabindex="0">${
      Array.from({ length: rungs }, (_, i) => `<i class="${vol != null && i < Math.round(vol / 100 * rungs) ? "on" : ""}" style="height:${30 + i * 4.4}%"></i>`).join("")}</div>`;
    const roomsGrid = (sec.players || []).map((p) => {
      const st = h.states[p.entity];
      const lv = st && this._liveMusic(st);
      const stt = lv ? (st.state === "playing" ? "Playing" : "Paused") : st && st.state === "unavailable" ? "Offline" : "Idle";
      return `<button class="sk-rm" type="button" data-pick="${psEsc(p.entity)}" aria-pressed="${p.entity === target}">
          <span class="n">${psEsc(p.name)}</span><span class="s"><i class="${lv ? (st.state === "playing" ? "play" : "pause") : ""}"></i>${stt}</span></button>`;
    }).join("");
    const levels = (sec.players || []).map((p) => {
      const st = h.states[p.entity];
      /* A player that is off publishes no volume at all — that is not 0. */
      const pv = st && st.attributes.volume_level != null ? st.attributes.volume_level : null;
      const active = p.entity === target, joined = groupIds.indexOf(p.entity) >= 0;
      return `<div class="ps-vrow ${active ? "on" : ""} ${joined ? "joined" : ""}">
          <button class="ps-vname" type="button" data-pick="${psEsc(p.entity)}" aria-pressed="${active}">${psEsc(p.name)}${st && st.state === "playing" ? `<span class="sk-vlive" aria-label="playing"></span>` : ""}</button>
          ${pv == null ? `<span class="sk-novol">no volume reported</span>` : `<input class="ps-vol" type="range" min="0" max="100" step="1" value="${Math.round(pv * 100)}" data-vol="${psEsc(p.entity)}" aria-label="${psEsc(p.name)} volume" />`}
          <span class="ps-vnum">${pv == null ? "—" : Math.round(pv * 100)}</span>
          ${active ? `<span class="ps-jspace"></span>` : `<button class="ps-jb ${joined ? "on" : ""}" type="button" data-join="${psEsc(p.entity)}" aria-pressed="${joined}"
            aria-label="${joined ? "Remove" : "Add"} ${psEsc(p.name)} ${joined ? "from" : "to"} the group"><ha-icon icon="${joined ? "mdi:link-variant-off" : "mdi:plus"}"></ha-icon></button>`}</div>`;
    }).join("");
    return `
      <div class="sk-card sk-player">
        <div class="sk-art big" id="sk-art">${a.entity_picture_local ? `<img src="${psEsc(a.entity_picture_local)}" alt=""/>` : `<ha-icon icon="mdi:music-note"></ha-icon>`}${playing ? `<span class="sk-eq"><i></i><i></i><i></i><i></i><i></i></span>` : ""}</div>
        <div class="sk-trk"><div><b>${psEsc(tm ? a.media_title : "Nothing playing here")}</b>
          <small>${tm ? psEsc([a.media_artist, tname && tname.name].filter(Boolean).join(" · ")) : elsewhere ? `Playing in ${psEsc(np.name)}` : "Pick something below"}</small></div>${this._pinBtn()}</div>
        ${elsewhere ? `<button class="ps-move" type="button" id="ps-move"><ha-icon icon="mdi:arrow-right"></ha-icon>Move ${psEsc(np.name)} playback here</button>` : ""}
        <div class="sk-transport">
          <button type="button" data-mpc="media_previous_track" data-all="1" data-entity="${psEsc(target || "")}" aria-label="Previous"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
          <button class="pp" type="button" data-mp="playpause" data-entity="${psEsc(target || "")}" aria-label="${playing ? "Pause" : "Play"}"><ha-icon icon="${playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
          <button type="button" data-mpc="media_next_track" data-all="1" data-entity="${psEsc(target || "")}" aria-label="Next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
        </div>
        <div class="sk-volrow"><button class="sk-mute ${tst && tst.attributes.is_volume_muted ? "on" : ""}" type="button" data-mute="${psEsc(target || "")}" data-muted="${!!(tst && tst.attributes.is_volume_muted)}" aria-label="Mute"><ha-icon icon="${tst && tst.attributes.is_volume_muted ? "mdi:volume-off" : "mdi:volume-high"}"></ha-icon></button>
          ${ladder}<span class="sk-volv" id="sk-volv">${vol == null ? "—" : vol}</span></div>
        ${this._queueHtml()}
        ${this._note ? `<div class="ps-toast">${psEsc(this._note)}</div>` : ""}
      </div><!--sk-player-end-->
      <div class="sk-card sk-pad">
        <div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-media)"><ha-icon icon="mdi:speaker-multiple"></ha-icon></span><span class="sk-hn">Rooms</span>
          ${groupIds.length ? `<span class="ps-chip">${groupIds.length + 1} grouped</span>` : ""}</div>${levels}</div>
      <div class="sk-card sk-pad">
        <div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-media)"><ha-icon icon="mdi:magnify"></ha-icon></span><span class="sk-hn">Find something</span></div>
        <div class="ps-sbox"><ha-icon icon="mdi:magnify"></ha-icon>
          <input id="ps-q" type="search" placeholder="Tracks, albums, playlists…" value="${psEsc(this._query || "")}" aria-label="Search music" />
          ${this._query ? `<button class="ps-sclear" type="button" id="ps-qclear" aria-label="Clear"><ha-icon icon="mdi:close"></ha-icon></button>` : ""}</div>
        <div id="ps-res">${this._resultsHtml()}</div>
        ${(sec.presets || []).length ? `<span class="ps-lbl" style="display:block;margin:14px 0 6px">Presets</span>
          <div class="ps-pres">${(sec.presets || []).map((p, i) => `<button class="ps-pr" type="button" data-preset="${i}"><ha-icon icon="${psEsc(p.icon || "mdi:playlist-music")}"></ha-icon><span class="ps-trunc">${psEsc(p.name)}</span></button>`).join("")}</div>` : ""}
        ${this._pinsHtml()}
        <div style="margin-top:14px">${this._recentHtml()}</div>
      </div>`;
  },

  /* ============================================================== HOUSE === */

  _skHouse() {
    if (this._skHas("tab") && this._skNetFull && this._skNetCfg()) return this._skNetPage(true);
    const parts = [this._skTitle("House")];
    const P = {};
    const lsec = this._skSec("lights");
    if (lsec) {
      /* Lit rooms first (2026-12-05). The order is taken when the House tab
         is opened and held while you are on it, so a row you tap on does not
         jump to the top from under your thumb. */
      const all = this._lightList(lsec);
      /* Which rows pack two-up is decided at the same moment and held too —
         keyed on .on, a drag (which paints .on) would widen the row under it. */
      const fresh = () => ({
        ids: all.filter((l) => l.on && !l.gone).concat(all.filter((l) => !(l.on && !l.gone))).map((l) => l.id),
        half: new Set(all.filter((l) => !l.on && !l.gone && !this._lightSub(l)).map((l) => l.id)) });
      let ord;
      if (this._skTab === "house" && !this._mode) ord = this._skLOrd || (this._skLOrd = fresh());
      else { this._skLOrd = null; ord = fresh(); }
      const lights = all.slice().sort((a, b) => ord.ids.indexOf(a.id) - ord.ids.indexOf(b.id));
      if (lights.length) {
        /* On the phone the tab is the title and the rows are the count. */
        const hd = this._skHas("tab") ? `<div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-lamp)"><ha-icon icon="mdi:lightbulb-outline"></ha-icon></span><span class="sk-hn">Lights</span>${this._skLightChip(lights)}</div>` : "";
        parts.push(P.lights = this._skCard("lights", `${hd}
          <div class="sk-lights two">${this._lightsBodyHalf(lsec, lights, ord.half)}</div>`, null, "sk-pad"));
      }
    }
    const crew = this._skSec("crew");
    if (crew && crew.vacuum && crew.vacuum.entity) parts.push(P.vac = this._skCard("crew", this._skVacuum(crew.vacuum), null, "sk-pad"));
    if (crew && crew.litter && crew.litter.entity) parts.push(P.litter = this._skCard("litter", this._skLitter(crew.litter), null, "sk-pad"));
    const s = this._sysCfg && this._sysCfg();
    if (s) parts.push(P.nas = this._skCard("nas", this._skNasCard(s)));
    if (this._skHas("tab")) { const net = this._skNetCard(); if (net) parts.push(P.net = net); }
    const sit = this._skSitter();
    if (sit) parts.push(P.sit = sit);
    /* Cards above, the washer as a tile below. The vehicles are not here:
       Home's Garage card opens the same /garage pages. The notification log
       is reached from the bell — its alerts list ends in a row to the log. */
    const tl = [];
    if (crew && crew.washer && crew.washer.entity) tl.push(this._skWasherTile(crew.washer));
    if (tl.length) parts.push(P.tiles = `<div class="sk-tiles sk-housetiles">${tl.join("")}</div>`);
    /* The phone: one page at a time, picked from the dock's fan. The washer
       rides with the vacuum; the fan's Server opens the HomeNAS page. */
    if (!this._skHas("tab")) {
      const g = SK_HGROUPS.find((x) => x.key === this._skHg && !x.mode) || SK_HGROUPS[0];
      const tile = (t) => (t ? `<div class="sk-tiles sk-housetiles">${t}</div>` : "");
      if (g.key === "internet" && this._skNetCfg()) return this._skNetPage(false);
      const page = {
        lights: [P.lights],
        clean: [P.vac, tile(crew && crew.washer && crew.washer.entity ? this._skWasherTile(crew.washer) : "")],
        pets: [P.litter, P.sit],
      }[g.key] || [P.lights];
      return this._skTitle(g.name) + page.filter(Boolean).join("");
    }
    /* The vacuum is the tallest thing in the house, so it gets a column of
       its own and the rest stack beside it. */
    if (this._skHas("wide")) return parts[0] + this._skCols([[P.lights, P.litter], [P.vac], [P.nas, P.net, P.sit, P.tiles]], "sk-housecols");
    if (this._skHas("split")) return parts[0] + this._skCols([[P.lights, P.litter, P.nas], [P.vac, P.net, P.sit, P.tiles]], "sk-housecols");
    return parts.join("");
  },

  /* Sitter mode. The automation owns every derivation (door opens in pairs,
     15 min quiet, the 3h backstop) and writes its answers to helpers — a
     second "is the sitter here" rule in the card would drift from the one
     that sends the message. `sitter: {mode, log, opens, arrived}`; `log` is
     an input_text the automation appends to: "S<mode-on epoch>;<arrival
     epoch>,<minutes>,<door opens>;…". Off, House carries one row to turn it
     on and Home carries nothing; on, House carries the trip card and Home a
     tile. */
  _skSitData() {
    const c = this._config.sitter;
    const h = this._hass;
    if (!c || !c.mode || !h.states[c.mode]) return null;
    const ms = h.states[c.mode];
    const on = ms.state === "on";
    const raw = c.log && h.states[c.log] ? String(h.states[c.log].state) : "";
    let start = null;
    const visits = [];
    raw.split(";").forEach((p) => {
      let m = /^S(\d+)$/.exec(p);
      if (m) { start = Number(m[1]) * 1000; return; }
      m = /^(\d+),(\d+),(\d+)$/.exec(p);
      if (m) visits.push({ t: Number(m[1]) * 1000, m: Number(m[2]), o: Number(m[3]) });
    });
    if (start == null) { const lc = Date.parse(ms.last_changed); start = isFinite(lc) ? lc : null; }
    const opens = pcNum(h, c.opens);
    const arr = c.arrived && h.states[c.arrived] ? Number(h.states[c.arrived].attributes.timestamp) * 1000 : null;
    const now = Date.now();
    const live = on && opens != null && opens > 0 && arr && arr <= now ? { t: arr, o: opens, m: (now - arr) / 60000 } : null;
    const last = visits.length ? visits[visits.length - 1] : null;
    const since = live ? 0 : last ? (now - (last.t + last.m * 60000)) / 60000 : start != null ? (now - start) / 60000 : null;
    return { on, start, visits, live, last, since, now };
  },

  /* One row per trip day: mode-on day through today, and one dashed day to
     come. Capped at the last seven. */
  _skSitDays(D) {
    const mid = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
    const first = mid(D.start != null ? D.start : D.now), today = mid(D.now);
    const days = [];
    for (let t = first; t <= today; t = mid(t + 36 * 3600000)) days.push({ t, end: mid(t + 36 * 3600000), today: t === today });
    days.push({ t: mid(today + 36 * 3600000), future: true });
    days.forEach((d) => { d.v = d.future ? [] : D.visits.filter((v) => v.t >= d.t && v.t < d.end); });
    return days.slice(-7);
  },

  _skSitDur(m) { return m >= 60 ? `${Math.floor(m / 60)}h${Math.round(m % 60) ? ` ${Math.round(m % 60)}m` : ""}` : `${Math.max(0, Math.round(m))}m`; },

  _skSitPips(days) {
    return days.map((d) => `<i class="${d.future ? "x" : d.v.length || (d.today && this._skSitD && this._skSitD.live) ? "on" : ""}"></i>`).join("");
  },

  _skSitter() {
    const c = this._config.sitter;
    const D = this._skSitData();
    if (!D) return "";
    const mode = psEsc(c.mode);
    if (!D.on) {
      return `<button class="sk-card sk-rowcard sk-sitoff" type="button" data-sktoggle="${mode}" aria-label="Turn sitter mode on">
          <span class="sk-ico" style="--c:var(--sk-litter)"><ha-icon icon="mdi:cat"></ha-icon></span>
          <span class="ps-grow"><b>Sitter mode</b><small>Off</small></span><span class="sk-sitgo">Turn on</span></button>`;
    }
    this._skSitD = D;
    const days = this._skSitDays(D);
    const vs = D.visits;
    /* The ring: time since anyone was in, against a day. */
    const R = 47, C = 2 * Math.PI * R;
    const late = D.since != null && D.since >= 1440;
    const frac = D.live ? 1 : D.since == null ? 0 : Math.min(1, D.since / 1440);
    const big = D.live ? this._skSitDur(D.live.m) : D.since == null ? "—" : D.since >= 60 ? `${Math.floor(D.since / 60)}<small>h</small>` : `${Math.round(D.since)}<small>m</small>`;
    const ring = `<div class="sk-sitring${late ? " late" : ""}${D.live ? " live" : ""}">
        <svg viewBox="0 0 108 108" width="108" height="108" aria-hidden="true"><circle cx="54" cy="54" r="${R}" class="tr"/>${
          frac > 0 ? `<circle cx="54" cy="54" r="${R}" class="fl" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 54 54)"/>` : ""}</svg>
        <div><b>${D.live ? psEsc(big) : big}</b><span>${D.live ? "here now" : vs.length ? "since visit" : "no visit yet"}</span></div></div>`;
    /* Three stats, each a picture first. A trip with no visits has no
       average and no usual time: those read "—" and draw no mark. */
    const avg = vs.length ? vs.reduce((a, v) => a + v.m, 0) / vs.length : null;
    const tod = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
    const usual = vs.length ? vs.reduce((a, v) => a + tod(v.t), 0) / vs.length : null;
    const usualTs = usual == null ? null : new Date(new Date(D.now).setHours(0, Math.round(usual), 0, 0)).getTime();
    const stats = `<div class="sk-sitst">
        <div><span class="sk-pips sk-sitpips">${this._skSitPips(days)}</span><b>${vs.length}</b><span>visit${vs.length === 1 ? "" : "s"}</span></div>
        <div><span class="sk-sitbar">${avg == null ? "" : `<i style="width:${(Math.min(1, avg / 30) * 100).toFixed(1)}%"></i>`}</span><b>${avg == null ? "—" : `${Math.round(avg)}<small>m</small>`}</b><span>avg stay</span></div>
        <div><span class="sk-sitbar">${usual == null ? "" : `<i class="dot" style="left:${(usual / 14.4).toFixed(1)}%"></i>`}</span><b>${usualTs == null ? "—" : psEsc(skClk(usualTs).replace(/\s?[AP]M$/i, ""))}</b><span>arrives</span></div></div>`;
    /* The trip, one row per day on a 24h track. */
    const pct = (t, d0) => ((t - d0) / 864e3).toFixed(2);
    const rows = days.map((d) => {
      const dow = new Date(d.t + 12 * 3600000).toLocaleDateString([], { weekday: "short" }).slice(0, 2);
      if (d.future) return `<div class="sk-sitrow fut"><span>${psEsc(dow)}</span><span class="sk-sittr"></span><span></span></div>`;
      const marks = [];
      const visits = d.v.slice();
      if (d.today && D.live) visits.push({ ...D.live, live: true });
      if (!visits.length) {
        const a = Math.max(d.t, D.start || d.t), b = d.today ? D.now : d.end;
        if (b > a) marks.push(`<i class="hatch" style="left:${pct(a, d.t)}%;width:${(Number(pct(b, d.t)) - Number(pct(a, d.t))).toFixed(2)}%"></i>`);
      }
      visits.forEach((v) => {
        const l = pct(v.t, d.t);
        marks.push(`<i class="cap${v.live ? " live" : ""}" style="left:${l}%;width:max(9px,${(v.m / 14.4).toFixed(2)}%)"></i>`);
        for (let k = 0; k < Math.min(v.o, 6); k++) marks.push(`<i class="op" style="left:calc(${l}% + ${2 + k * 5}px)"></i>`);
      });
      if (d.today) marks.push(`<i class="now" style="left:${pct(D.now, d.t)}%"></i>`);
      const tot = d.v.reduce((a, v) => a + v.m, 0);
      return `<div class="sk-sitrow${d.today ? " today" : ""}"><span>${psEsc(dow)}</span><span class="sk-sittr">${marks.join("")}</span><span>${
        d.v.length ? psEsc(this._skSitDur(tot)) : d.today ? "" : "—"}</span></div>`;
    }).join("");
    const head = D.live ? "Here now" : "On";
    return this._skCard("sitter", `<div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-litter)"><ha-icon icon="mdi:cat"></ha-icon></span><span class="sk-hn">Cat sitter</span><span class="sk-sithd">${head}</span></div>
        <div class="sk-sittop">${ring}${stats}</div>
        <div class="sk-sittrip" role="img" aria-label="Sitter visits this trip, one row per day">${rows}
          <div class="sk-sitrow ax"><span></span><span><span>12a</span><span>6a</span><span>12p</span><span>6p</span></span><span></span></div></div>
        <button class="sk-sithome" type="button" data-sktoggle="${mode}"><ha-icon icon="mdi:home-outline"></ha-icon>We're home</button>`, null, "sk-pad sk-sitter");
  },

  /* The Home tile: drawn only while sitter mode is on. */
  _skSitTile() {
    const D = this._skSitData();
    if (!D || !D.on) return "";
    this._skSitD = D;
    const days = this._skSitDays(D);
    const R = 19, C = 2 * Math.PI * R;
    const late = D.since != null && D.since >= 1440;
    const frac = D.live ? 1 : D.since == null ? 0 : Math.min(1, D.since / 1440);
    const num = D.live ? `<b>${Math.round(D.live.m)}</b><small>min</small>`
      : D.since == null ? `<b class="ps-nodata">—</b>`
      : D.since >= 60 ? `<b>${Math.floor(D.since / 60)}</b><small>h ago</small>` : `<b>${Math.round(D.since)}</b><small>m ago</small>`;
    const lbl = D.live ? "Sitter here" : D.last ? `Sitter · ${this._skSitDur(D.last.m)}` : "Sitter · no visit yet";
    return `<button class="sk-tile sk-sittile${D.live ? " lit" : ""}${late ? " late" : ""}" type="button" data-sktab="house" data-skto="sk-c-sitter" aria-label="${psEsc(lbl)}">
        ${D.live ? `<span class="sk-tglow sk-sitglow"></span>` : ""}
        <span class="sk-trow"><span class="sk-ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="${R}" class="tr"/>${
          frac > 0 ? `<circle cx="22" cy="22" r="${R}" class="fl" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}"/>` : ""}</svg>
          <ha-icon icon="mdi:cat"></ha-icon></span><span class="sk-pips sk-sitpips">${this._skSitPips(days)}</span></span>
        <span class="sk-tv">${num}</span>
        <span class="sk-tlab">${psEsc(lbl)}</span></button>`;
  },

  _skRing(v, size, stroke, col) {
    const r = size / 2 - stroke / 2, C = 2 * Math.PI * r;
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="sk-ringsvg" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--ps-track)" stroke-width="${stroke}"/>${
      v == null || v <= 0 ? "" : `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${(C * skClamp(v / 100)).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`}</svg>`;
  },

  /* A select's options as a segmented row — the vacuum's mode, suction, mop
     water and route are all selects, so one control draws them all, and an
     entity that does not exist draws no row at all. */
  _skSelSeg(id, label) {
    const st = id && this._hass.states[id];
    if (!st || !Array.isArray(st.attributes.options) || st.state === "unavailable") return "";
    const opts = st.attributes.options.filter((o) => o !== "unavailable");
    if (opts.length < 2 || opts.length > 5) return "";
    return `<div class="sk-optrow"><span class="ps-lbl">${psEsc(label)}</span><div class="sk-seg sm">${opts.map((o) =>
      `<button type="button" data-sksel="${psEsc(id)}" data-val="${psEsc(o)}" aria-selected="${o === st.state}">${psEsc(SK_SHORT[o] || psCrewWords(o) || o)}</button>`).join("")}</div></div>`;
  },

  /* One dial carries both tanks: the outer arc is the dirty tank filling, the
     inner is the clean water draining, each keyed by its tank icon and its own
     reading in the middle. The battery ring it replaced said "100%" every time
     the card was looked at — progress and a low battery ride the status line,
     the only moments either is news. Rooms and parts fold like the options
     line; mileage lives with the parts. (v1.119.0) */
  _skVacuum(v) {
    const h = this._hass;
    const st = pcState(h, v.entity) || "unavailable";
    const busy = psVacBusy(st);
    const bat = pcNum(h, v.battery), prog = pcNum(h, v.progress);
    const room = pcState(h, v.current_room);
    const sib = (suffix) => {
      const base = v.cleaning_mode ? v.cleaning_mode.replace(/cleaning_mode$/, "") : null;
      return base && h.states[base + suffix] ? base + suffix : null;
    };
    const dirty = pcNum(h, v.dirty_water), clean = pcNum(h, v.clean_water);
    const sel = v.room_select && h.states[v.room_select];
    const pick = sel ? String(sel.state).replace(/^\S+ - /, "") : "";
    const go = v.room_multi && sel && v.room_script ? this._crewGoMulti(v) : null;
    const aside = busy && prog != null ? ` · ${Math.round(prog)}%`
      : !busy && bat != null && bat < 100 && (v.dirty_water || v.clean_water) ? ` · battery ${Math.round(bat)}%` : "";
    const rooms = this._crewRooms(v);
    return `<div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-good)"><ha-icon icon="mdi:robot-vacuum"></ha-icon></span><span class="sk-hn">${psEsc(v.name || "Vacuum")}</span>
        <span class="sk-status ${busy ? "good" : st === "error" ? "bad" : ""}">${psEsc(this._humanize(st))}${room && room !== "unknown" ? ` · ${psEsc(room)}` : ""}${psEsc(aside)}</span></div>
      <div class="sk-vtop">
        ${v.dirty_water || v.clean_water ? this._skTankDial(dirty, clean)
          : `<div class="sk-vring">${this._skRing(bat, 104, 10, "var(--ps-good)")}<div><b>${bat == null ? "—" : Math.round(bat)}<small>%</small></b><span>battery</span></div></div>`}
        <div class="sk-ctiles one">${this._skTonightTile(v)}${this._skDeepTile(v)}</div>
      </div>
      ${this._skVacOpts(v, sib)}
      ${rooms ? this._skVacFold("rooms", "mdi:floor-plan", "Rooms", `<div class="sk-vrooms">${rooms}</div>`) : ""}
      <button class="sk-bigbtn pri wide vac" type="button" data-crewgo="${psEsc(v.entity)}" data-script="${psEsc(v.room_script || "")}"${go ? go.attrs : ""}>
        <ha-icon icon="${busy ? "mdi:pause" : "mdi:play"}"></ha-icon>${busy ? "Pause" : go ? psEsc(go.text) : pick ? `Clean ${psEsc(pick)}` : "Start cleaning"}</button>
      <div class="sk-btnrow three">
        ${v.map_sheet ? `<button class="sk-bigbtn" type="button" data-sheet="${psEsc(v.map_sheet)}"><ha-icon icon="mdi:map-marker-radius"></ha-icon>Map</button>` : ""}
        <button class="sk-bigbtn" type="button" data-crewact="vacuum.return_to_base" data-target="${psEsc(v.entity)}"><ha-icon icon="mdi:home-import-outline"></ha-icon>Dock</button>
        ${v.emptied_button ? `<button class="sk-bigbtn" type="button" data-crewact="input_button.press" data-target="${psEsc(v.emptied_button)}"><ha-icon icon="mdi:cup-water"></ha-icon>Emptied</button>` : ""}
      </div>
      ${this._skVacParts(v)}`;
  },

  /* A missing tank draws no arc and "—"; an empty one draws no arc and "0%". */
  _skTankDial(dirty, clean) {
    const arc = (val, r, cls) => {
      const C = 2 * Math.PI * r;
      return `<circle cx="52" cy="52" r="${r}" class="tr"/>${val != null && val > 0
        ? `<circle cx="52" cy="52" r="${r}" class="${cls}" stroke-dasharray="${(C * skClamp(val / 100)).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 52 52)"/>` : ""}`;
    };
    const line = (val, icon, cls, name) => `<span class="sk-tdl ${cls}" aria-label="${name} ${val == null ? "no reading" : Math.round(val) + "%"}"><ha-icon icon="${icon}"></ha-icon><b>${val == null ? "—" : `${Math.round(val)}<small>%</small>`}</b></span>`;
    return `<div class="sk-vring sk-tdial"><svg viewBox="0 0 104 104" width="104" height="104" aria-hidden="true">${arc(dirty, 47, "d")}${arc(clean, 35, "c")}</svg>
        <div>${line(dirty, "mdi:bucket-outline", "d", "Dirty tank")}${line(clean, "mdi:cup-water", "c", "Clean water")}</div></div>`;
  },

  /* Tonight as a tile: it shows what tonight IS and a tap flips it — the
     shell's radio handler, handed the other value. While the bedtime run is
     going the flag already describes tomorrow, so the tile says Running and
     takes no tap; an unreadable flag says "—", never Sweep. */
  _skTonightTile(v) {
    const n = v.nightly || {};
    if (!n.mop_flag) return "";
    const h = this._hass;
    const flag = pcState(h, n.mop_flag);
    const running = n.active ? pcState(h, n.active) === "on" : false;
    if (running) return `<div class="st3"><b>Running</b><span>Tonight</span></div>`;
    if (flag !== "on" && flag !== "off") return `<div class="st3"><b>—</b><span>Tonight</span></div>`;
    const mop = flag === "on";
    const padOff = mop && psCrewWater(h, v).mopPad === false;
    return `<button class="st3 sk-ttap" type="button" data-crewmop="${psEsc(n.mop_flag)}" data-want="${mop ? "sweep" : "mop"}" aria-label="Tonight: ${mop ? "sweep and mop" : "sweep"}. Tap to switch">
        <b>${mop ? "Mop" : "Sweep"}</b><span class="${padOff ? "warn" : ""}">${padOff ? "Pad off · sweeps" : "Tonight"}</span></button>`;
  },

  /* The deep clean keeps the shell's two-tap arm (cw:deep): an hours-long
     carpet pass is not something to land on by scrolling. */
  _skDeepTile(v) {
    const d = v.deep_clean || {};
    if (!d.automation) return "";
    const last = psParseTs(pcState(this._hass, d.last));
    const days = last == null ? null : Math.floor((this._nowMs() - last) / 86400000);
    const armed = this._armed === "cw:deep";
    const age = last == null ? "Never" : days <= 0 ? "Today" : `${days}<small>d</small>`;
    return `<button class="st3 sk-ttap ${armed ? "armed" : ""}" type="button" data-arm="cw:deep">
        <b>${armed ? "Start?" : age}</b><span>${armed ? "Tap again" : "Deep clean"}</span></button>`;
  },

  _skVacFold(key, icon, label, body) {
    const open = !!(this._skVacFolds && this._skVacFolds[key]);
    return `<div class="sk-opts ${open ? "open" : ""}">
        <button class="sk-optsum" type="button" data-skvacfold="${key}" aria-expanded="${open}">
          <ha-icon icon="${icon}"></ha-icon><span class="ps-grow">${label}</span><ha-icon icon="${open ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon></button>
        ${open ? body : ""}
      </div>`;
  },

  /* Parts fold to the one that matters — the lowest — and open to the rings,
     which still hold to the part sheet. Mileage rides in here. */
  _skVacParts(v) {
    const h = this._hass;
    const wear = (v.wear || []).map((w) => ({ ...w, v: pcNum(h, w.entity) }));
    const mi = v.mileage || {};
    const area = pcNum(h, mi.area), runs = pcNum(h, mi.runs);
    const miles = area != null && mi.path_width_m ? (area * 0.092903 / mi.path_width_m) / 1609.34 : null;
    if (!wear.length && miles == null) return "";
    const lim = (w) => (w.warn_below == null ? 20 : w.warn_below);
    const read = wear.filter((w) => w.v != null).sort((a, b) => a.v - b.v);
    const low = read[0];
    const label = !wear.length ? "Lifetime" : low
      ? `Parts · <span class="${low.v <= lim(low) ? "sk-warntx" : ""}">${psEsc(low.label)} ${Math.round(low.v)}%</span>`
      : "Parts · no readings";
    const rings = wear.length ? `<div class="sk-wear" style="--n:${wear.length}">${wear.map((w, i) => `<div class="sk-wr${w.v != null && w.v <= lim(w) ? " due" : ""}"
          data-skpart="${i}" role="button" tabindex="0" aria-label="${psEsc(w.label)} ${w.v == null ? "no reading" : Math.round(w.v) + "%"}, hold to clean">
          <span class="r">${w.v == null ? `<span class="hatch"></span>` : this._skRing(w.v, 44, 5, w.v <= lim(w) ? "var(--ps-warn)" : "var(--ps-good)")}<b>${w.v == null ? "—" : Math.round(w.v) + "%"}</b></span>
          <span>${psEsc(w.label)}</span></div>`).join("")}</div>` : "";
    const life = miles == null ? "" : `<div class="sk-st3" style="--n:2;margin-top:4px"><div class="st3"><b>≈${miles.toFixed(1)}<small>mi</small></b><span>Lifetime</span></div><div class="st3"><b>${runs == null ? "—" : Math.round(runs)}</b><span>Runs</span></div></div>`;
    return this._skVacFold("parts", "mdi:tune-variant", label, rings + life);
  },

  /* The four selects are set once and read every day, so at rest they are ONE
     line of what is chosen, and the segmented rows open in place on a tap.
     Four stacked selectors were most of the card's height. */
  _skVacOpts(v, sib) {
    /* Each value carries its noun except the mode, which names itself —
       "Standard · Standard" was suction and route, and said neither. */
    const ids = [[v.cleaning_mode, "Mode", ""], [v.suction, "Suction", "suction"], [sib("mop_pad_humidity"), "Mop water", "water"], [sib("cleaning_route"), "Route", "route"]]
      .filter(([id]) => this._skSelSeg(id, ""));
    if (!ids.length) return "";
    const open = !!this._skVacOpen;
    const now = ids.map(([id, , noun]) => { const st = this._hass.states[id].state; const w = SK_SHORT[st] || psCrewWords(st) || st; return noun ? `${w} ${noun}` : w; });
    return `<div class="sk-opts ${open ? "open" : ""}">
        <button class="sk-optsum" type="button" data-skvacopts aria-expanded="${open}">
          <ha-icon icon="mdi:tune-variant"></ha-icon><span class="ps-grow">${now.map(psEsc).join(" · ")}</span><ha-icon icon="${open ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon></button>
        ${open ? ids.map(([id, label]) => this._skSelSeg(id, label)).join("") : ""}
      </div>`;
  },

  /* The part sheet, opened by holding a wear ring: how to clean that part and
     the vacuum's own reset for it. Holding is the gesture because the rings
     sit in a scrolling card — a tap on one would be one stray thumb away from
     resetting a counter. The sheet IS the confirmation, so its button needs
     no second arm. `reset:` names the Dreame button per part; a part without
     one still gets the instructions, and says it cannot be marked done here. */
  _skPartSheet() {
    const crew = this._skSec("crew");
    const v = crew && crew.vacuum;
    const w = v && (v.wear || [])[this._skPart];
    if (!w) return "";
    const h = this._hass;
    const val = pcNum(h, w.entity);
    const lim = w.warn_below == null ? 20 : w.warn_below;
    const due = val != null && val <= lim;
    const how = w.how || SK_PART_HOW[String(w.label || "").toLowerCase()] || "Clean it, then mark it done here.";
    const reset = w.reset && h.states[w.reset] ? w.reset : null;
    const close = `<button class="ps-x" type="button" id="ps-close" aria-label="Close">
        <svg viewBox="0 0 24 24" class="ps-ico"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet">
        <div class="ps-sheeth"><span class="ps-lbl">${psEsc(v.name || "Vacuum")} · ${psEsc(w.label)}</span>${close}</div>
        <div class="sk-part">
          <span class="r">${val == null ? `<span class="hatch"></span>` : this._skRing(val, 96, 9, due ? "var(--ps-warn)" : "var(--ps-good)")}<b class="${due ? "due" : ""}">${val == null ? "—" : Math.round(val) + "%"}</b></span>
          <p>${psEsc(how)}</p>
          ${reset ? `<button class="sk-bigbtn pri wide" type="button" data-skpartdone="${psEsc(reset)}"><ha-icon icon="mdi:check"></ha-icon>Cleaned · reset to 100%</button>`
            : `<div class="sk-empty">This part has no reset button configured.</div>`}
        </div>
      </div>`;
  },

  _skLitter(l) {
    const h = this._hass;
    const st = pcState(h, l.entity) || "unavailable";
    const dr = pcNum(h, l.waste_drawer), lv = pcNum(h, l.litter_level);
    const pet = l.pet || {};
    const w = pcNum(h, pet.weight), visits = pcNum(h, pet.visits), scoops = pcNum(h, pet.scoops);
    const err = st === "error";
    const tank = (v, cls, name) => `<span class="sk-tankw"><span class="sk-tankb ${cls}${v == null ? " none" : ""}"><i style="height:${v == null ? 0 : skClamp(v / 100) * 100}%"></i></span>
        <span class="tl"><span>${name}</span><b>${v == null ? "—" : `${Math.round(v)}<small>%</small>`}</b></span></span>`;
    /* The card is the door to the stats sheet (88g): everything above the
       Reset button is one tap target. */
    return `<button class="sk-ltopen" type="button" data-sheet="litter" aria-label="${psEsc(l.name || "Litter box")}: stats">
      <span class="sk-hd"><span class="sk-ico" style="--c:var(--sk-litter)"><ha-icon icon="mdi:cat"></ha-icon></span><span class="sk-hn">${psEsc(l.name || "Litter box")}</span>
        <span class="sk-status ${err ? "bad" : ""}">${psEsc(this._humanize(st))}</span><ha-icon class="sk-ltgo" icon="mdi:chevron-right"></ha-icon></span>
      <span class="sk-tanks2">${tank(dr, "dr", "Drawer")}${tank(lv, "lv", "Litter")}</span>
      <span class="sk-st3">
        <span class="st3"><b>${w == null ? "—" : w.toFixed(1)}<small>lb</small></b><span>${psEsc(pet.name || "Cat")}</span></span>
        <span class="st3"><b>${visits == null ? "—" : Math.round(visits)}</b><span>Visits today</span></span>
        <span class="st3"><b>${scoops == null ? "—" : Math.round(scoops).toLocaleString()}</b><span>Cycles</span></span>
      </span></button>
      ${l.reset_button ? `<button class="sk-bigbtn wide ${err ? "pri" : ""} ${this._skArmed === "lr" ? "armed" : ""}" type="button" data-skarm="lr" data-skpress="${psEsc(l.reset_button)}">
          <ha-icon icon="mdi:restart"></ha-icon>${this._skArmed === "lr" ? "Tap again to reset" : err ? "Reset after clearing it" : "Reset"}</button>` : ""}`;
  },

  /* The washer as a House tile: how long since the last load, or what it is
     doing now. Keeps the card's id so Home's running-washer tile still
     scrolls here. */
  _skWasherTile(w) {
    const h = this._hass;
    const st = String(pcState(h, w.entity) || "unknown");
    const started = w.start_time && h.states[w.start_time] ? h.states[w.start_time].state : null;
    const d = started ? new Date(started.replace(" ", "T")) : null;
    const done = /done|finish|complete/i.test(st), run = /run|wash|spin|rinse/i.test(st);
    const ago = d && !isNaN(d) ? (Date.now() - d.getTime()) / 3600000 : null;
    const tv = run || done ? `<b>${psEsc(this._humanize(st))}</b>`
      : ago == null ? `<b class="ps-nodata">—</b>`
      : ago < 24 ? `<b>${Math.max(0, Math.round(ago))}</b><small>h ago</small>` : `<b>${Math.round(ago / 24)}</b><small>d ago</small>`;
    return `<button class="sk-tile" type="button" id="sk-c-washer" data-skc="washer" data-info="${psEsc(w.entity)}" aria-label="${psEsc(w.name || "Washer")}, ${psEsc(this._humanize(st))}">
        <span class="sk-trow"><span class="sk-ico" style="--c:var(--ps-cool)"><ha-icon icon="${psEsc(w.icon || "mdi:washing-machine")}"></ha-icon></span>${done ? `<span class="sk-warn"></span>` : ""}</span>
        <span class="sk-tv">${tv}</span>
        <span class="sk-tlab">${psEsc(w.name || "Washer")} · ${psEsc(run || done ? "now" : this._humanize(st))}</span></button>`;
  },

  _skWasher(w) {
    const h = this._hass;
    const st = String(pcState(h, w.entity) || "unknown");
    const started = w.start_time && h.states[w.start_time] ? h.states[w.start_time].state : null;
    const d = started ? new Date(started.replace(" ", "T")) : null;
    const done = /done|finish|complete/i.test(st), run = /run|wash|spin|rinse/i.test(st);
    return `<div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-cool)"><ha-icon icon="${psEsc(w.icon || "mdi:washing-machine")}"></ha-icon></span><span class="sk-hn">${psEsc(w.name || "Washer")}</span>
        <span class="sk-status ${done ? "warn" : run ? "good" : ""}">${psEsc(this._humanize(st))}</span></div>
      ${d && !isNaN(d) ? `<div class="sk-line"><span>${run ? "Started" : "Last run"} ${psEsc(d.toLocaleDateString([], { month: "short", day: "numeric" }))} · ${psEsc(skClk(d.getTime()))}</span></div>` : ""}`;
  },

  /* ============================================================= SERVER === */

  _skSysPage() {
    const pages = this._sysPages ? this._sysPages() : [];
    const want = this._page || "overview";
    return (pages.find((p) => p.key === want) || pages[0] || { key: "overview", name: "Overview" });
  },

  _skSys(faults) {
    const s = this._sysCfg();
    if (!s) return this._skTitle("Server");
    const page = this._skSysPage();
    const pages = this._sysPages();
    const r = pcReading(this._hass, s.status);
    const online = r.ok && String(r.st.state).toLowerCase() === "online";
    const up = pcState(this._hass, s.uptime);
    const tabs = `<div class="sk-subtabs"><div class="sk-seg sm">${pages.map((p) => `<button type="button" data-sksys="${psEsc(p.key)}" aria-selected="${p.key === page.key}">${psEsc(p.name)}</button>`).join("")}</div></div>`;
    const body = {
      overview: () => this._skSysOverview(s),
      docker: () => this._skSysDocker(s),
      storage: () => this._skSysStorage(s),
      perf: () => this._skSysPerf(s),
      alerts: () => this._skSysAlerts(s),
    }[page.key];
    /* The back link names where it goes: on the phone, the tab you came from. */
    const backTo = this._skHas("tab") ? "House" : ((SK_TABS.find((t) => t.key === (this._skTab || "home")) || SK_TABS[0]).name);
    return `<button class="sk-back" type="button" data-skback="1"><ha-icon icon="mdi:chevron-left"></ha-icon>${psEsc(backTo)}</button>
      ${this._skTitle(s.name || "Server", `<span class="sk-status big ${online ? "good" : "bad"}">${online ? `Up ${psEsc(up && up !== "unknown" ? up : "")}` : r.ok ? psEsc(String(r.st.state)) : "No data"}</span>`)}
      ${tabs}${body ? (this._skHas("tab") ? `<div class="sk-sysbody pg-${psEsc(page.key)}">${body()}</div>` : body()) : ""}`;
  },

  _skSysOverview(s) {
    const h = this._hass;
    const meters = (s.meters || []).map((m) => ({ ...m, v: pcNum(h, m.entity) }));
    const arr = meters[0];
    const disks = this._syDisks().filter((d) => d.present && d.hasUsage && /^disk\d/.test(d.key));
    const sizes = disks.map((d) => skTB(d.total));
    const R = 66, C = 2 * Math.PI * R;
    let ring = `<circle cx="78" cy="78" r="${R}" fill="none" stroke="var(--ps-track)" stroke-width="14"/>`;
    const totalT = sizes.every((x) => x) ? sizes.reduce((a, b) => a + b, 0) : null;
    if (totalT) {
      let off = 0;
      disks.forEach((d, i) => {
        const a = off / totalT, b = (off + sizes[i] * (d.usage || 0) / 100) / totalT;
        ring += `<circle cx="78" cy="78" r="${R}" fill="none" stroke="var(--sk-nas)" stroke-width="14" opacity="${.6 + .4 * (i / Math.max(1, disks.length - 1))}"
          stroke-dasharray="${(C * (b - a)).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-C * a).toFixed(1)}" transform="rotate(-90 78 78)"/>`;
        off += sizes[i];
      });
    } else if (arr && arr.v != null) {
      ring += `<circle cx="78" cy="78" r="${R}" fill="none" stroke="var(--sk-nas)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${(C * arr.v / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 78 78)"/>`;
    }
    const stats = (s.stats || []).map((x) => {
      const v = pcNum(h, x.entity);
      return `<div class="st3"><b>${v == null ? "—" : (x.digits != null ? Number(v).toFixed(x.digits) : Math.round(v))}${v != null && x.unit ? `<small>${psEsc(x.unit)}</small>` : ""}</b><span>${psEsc(x.label)}</span></div>`;
    }).join("");
    return `<div class="sk-card sk-pad">
        <div class="sk-ovtop"><div class="sk-ovring"><svg viewBox="0 0 156 156" role="img" aria-label="${psEsc(arr ? arr.label : "Array")} ${arr && arr.v != null ? arr.v + "%" : "no reading"}">${ring}</svg>
          <div><b>${arr && arr.v != null ? `${arr.v.toFixed(1)}<small>%</small>` : "—"}</b><span>${psEsc(arr ? arr.label : "Array")}</span></div></div>
          <div class="sk-meters col">${meters.slice(1).map((m) => `<div class="sk-meter${m.v == null ? "" : m.critical_above != null && m.v >= m.critical_above ? " bad" : m.warn_above != null && m.v >= m.warn_above ? " warn" : ""}"><span>${psEsc(m.label)}</span><span class="sk-mbar${m.v == null ? " none" : ""}"><i style="width:${m.v == null ? 0 : m.v}%"></i></span><b>${m.v == null ? "—" : psPct(m.v)}</b></div>`).join("")}</div></div>
        ${stats ? `<div class="sk-stats" style="padding:12px 0 0">${stats}</div>` : ""}
      </div>
      <div class="sk-card sk-pad sk-shellpage">${this._syParity(s)}${this._syPower(s)}</div>`;
  },

  _skSysPerf(s) { return `<div class="sk-card sk-pad sk-shellpage">${this._syPerf(s)}</div>`; },
  _skSysAlerts(s) { return `<div class="sk-card sk-pad sk-shellpage">${this._syAlerts(s)}</div>`; },

  _skSysDocker(s) {
    const all = this._syContainers().slice().sort((a, b) => (b.on - a.on) || a.name.localeCompare(b.name));
    const vms = this._syVms();
    const cols = ["var(--sk-nas)", "var(--ps-deep)", "var(--sk-media)", "var(--ps-good)", "var(--ps-heat)", "var(--ps-light)"];
    const run = all.filter((c) => c.on).length;
    return `<div class="sk-dsum"><span class="ps-chip good"><span class="ps-dot"></span>${run} running</span><span class="ps-chip">${all.length - run} stopped</span></div>`
      + vms.map((v) => `<div class="sk-ct vm"><span class="av" style="--c:var(--ps-light)"><ha-icon icon="mdi:lock-outline"></ha-icon></span>
          <span class="nm">${psEsc(v.name)}<small>Virtual machine · locked here</small></span><span></span><span class="sk-dotst ${v.on ? "on" : ""}">${v.on ? "On" : "Off"}</span></div>`).join("")
      + all.map((c, i) => `<div class="sk-ct${c.on ? "" : " off"}"><span class="av" style="--c:${cols[i % cols.length]}"><ha-icon icon="${psEsc(c.icon)}"></ha-icon></span>
          <span class="nm">${c.url ? `<button type="button" class="sk-ctlink" data-syurl="${psEsc(c.url)}">${psEsc(c.name)} ↗</button>` : psEsc(c.name)}<small>${psEsc(c.image)}${c.image && c.port ? " · " : ""}${psEsc(c.port)}</small></span>
          ${c.on && c.restart ? `<button class="sk-rst" type="button" data-sybtn="${psEsc(c.restart)}" aria-label="Restart ${psEsc(c.name)}"><ha-icon icon="mdi:restart"></ha-icon></button>` : `<span></span>`}
          <button class="sk-tog" type="button" data-sysw="${psEsc(c.id)}" aria-pressed="${c.on}" aria-label="${psEsc(c.name)}"></button></div>`).join("");
  },

  _skSysStorage(s) {
    const disks = this._syDisks();
    const tempC = (d) => {
      if (d.temp != null && Number.isFinite(d.temp)) return /F/i.test(d.tempUnit || "") ? (d.temp - 32) / 1.8 : d.temp;
      const t = d.tempAttr;
      if (t == null) return null;
      const n = typeof t === "number" ? t : parseFloat(t);
      return Number.isFinite(n) ? n : null;
    };
    const row = (d, sub) => {
      const t = tempC(d);
      const name = d.key.replace(/^disk/, "Disk ").replace(/_/g, " ").replace(/\b([a-z])/g, (m) => m.toUpperCase());
      const bar = !d.present ? `<span class="sk-mbar empty"></span>`
        : d.hasUsage ? `<span class="sk-mbar${d.usage == null ? " none" : s.disk_warn != null && d.usage >= s.disk_warn ? " hot" : ""}"><i style="width:${d.usage || 0}%"></i></span>`
          : `<span class="sk-dhl ${/PASS/i.test(d.health) ? "good" : "bad"}">${psEsc(this._humanize(String(d.health).toLowerCase()))}</span>`;
      return `<div class="sk-dsk"><span class="nm">${psEsc(name)}<small>${psEsc(sub(d))}</small></span>${bar}<span class="tp${t != null && t >= 45 ? " hot" : ""}">${!d.present ? "—" : t == null ? "" : Math.round(t) + "°C"}</span></div>`;
    };
    const data = disks.filter((d) => /^disk\d/.test(d.key));
    const parity = disks.filter((d) => /parity/.test(d.key));
    const pools = disks.filter((d) => !/^disk\d/.test(d.key) && !/parity/.test(d.key));
    const sz = (d) => (d.used && d.total ? `${d.used} of ${d.total}` : d.hasUsage ? (d.usage == null ? "no reading" : psPct(d.usage)) : "");
    const shares = this._syShares();
    return `<div class="sk-card sk-pad"><div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-nas)"><ha-icon icon="mdi:harddisk"></ha-icon></span><span class="sk-hn">Array</span></div>
        ${data.map((d) => row(d, sz)).join("")}${parity.map((d) => row(d, (x) => (!x.present ? "Not installed" : "Health only"))).join("")}</div>
      ${pools.length ? `<div class="sk-card sk-pad"><div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-nas)"><ha-icon icon="mdi:database-outline"></ha-icon></span><span class="sk-hn">Pools</span></div>${pools.map((d) => row(d, sz)).join("")}</div>` : ""}
      ${shares.length ? `<div class="sk-card sk-pad"><div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-nas)"><ha-icon icon="mdi:folder-network-outline"></ha-icon></span><span class="sk-hn">Shares</span><span class="ps-chip">${shares.length}</span></div>
        <div class="sk-shares">${shares.map((x) => `<span>${psEsc(x.name)}<small>${psPct(x.v)}</small></span>`).join("")}</div></div>` : ""}`;
  },
});

/* Temperature colour for the week capsules: colour is data here. */
function skTempCol(t) {
  const st = [[20, [77, 171, 247]], [50, [165, 216, 255]], [62, [255, 212, 160]], [80, [255, 146, 43]], [95, [240, 62, 62]]];
  let a = st[0], b = st[st.length - 1];
  for (let i = 0; i < st.length - 1; i++) if (t >= st[i][0] && t <= st[i + 1][0]) { a = st[i]; b = st[i + 1]; }
  if (t < st[0][0]) { a = b = st[0]; }
  const f = skClamp((t - a[0]) / ((b[0] - a[0]) || 1));
  return `rgb(${a[1].map((v, i) => Math.round(v + (b[1][i] - v) * f)).join(",")})`;
}

/* "6.4 TB" / "465.8 GB" to terabytes, or null — the disk sizes ride on the
   usage sensor as text. */
function skTB(str) {
  const m = /([\d.]+)\s*([KMGT])i?B/i.exec(String(str || ""));
  if (!m) return null;
  const n = parseFloat(m[1]);
  return n * ({ K: 1e-9, M: 1e-6, G: 1e-3, T: 1 }[m[2].toUpperCase()]);
}

/* One line on cleaning each part, keyed by its label. Config `how:` wins. */
const SK_PART_HOW = {
  "filter": "Tap the dust out over a bin. Replace it if it is torn or still clogged.",
  "side brush": "Pull off wrapped hair. Replace it if the bristles are bent.",
  "main brush": "Lift it out, cut away the hair, and clear both end caps.",
  "wheel": "Wipe the wheels and pull out any hair around the axles.",
  "sensors": "Wipe the cliff and wall sensors with a dry cloth.",
};

/* Short words for the vacuum's select options, so a segmented row fits a phone. */
const SK_SHORT = {
  sweeping: "Vacuum", mopping: "Mop", sweeping_and_mopping: "Both", mopping_after_sweeping: "Mop after",
  slightly_dry: "Dry", moist: "Moist", wet: "Wet", quick: "Quick", standard: "Standard",
  quiet: "Quiet", strong: "Strong", turbo: "Turbo",
};
