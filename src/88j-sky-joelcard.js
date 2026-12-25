/* =====================================================================
 * The Joel card on Skylight's Home, by time of day (v1.128.0).
 *
 * The card used to say "last night" all day — by two in the afternoon a
 * seven-hour-old fact. Picked from a canvas of seven faces (2026-12-02),
 * folded to the five Brian kept:
 *
 *   up       — just woken from the night: last night leads, on its rail
 *   awake    — up, with a nap still to come: the wake window, today's rail,
 *              a dashed "?" where his next nap usually lands
 *   napping  — a nap running: its minutes, live, and his usual length dashed
 *   bed      — up after the day's naps: the wake window, bedtime dashed
 *   asleep   — the night running (settling included): its rail and wake-ups
 *
 * No countdowns. "Nap in ~35m" is a guess stated as a number, and his first
 * nap moved between 9:59 and 11:32 in one week — the dashed block on the
 * rail says where the usual time is without promising it.
 *
 * Under every face, Nap and Night buttons open quick sheets. Each carries a
 * small picture rather than a number (the nap timing of the last four days,
 * the last seven nights as bars), so neither repeats the big number above.
 * ===================================================================== */

/* Median of a list, or null below two samples — one value is an anecdote. */
function skjMedian(xs) {
  if (!xs || xs.length < 2) return null;
  const v = xs.slice().sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

/* Which face the card wears. Pure, so the smoke test can drive it. */
function skjFace(m, opts) {
  const o = opts || {};
  const now = o.now == null ? Date.now() : o.now;
  const nightAfter = o.nightAfter == null ? 18 : o.nightAfter;
  const upMin = o.upMin == null ? 90 : o.upMin;
  const live = m.live;
  if (live) return live.night ? "asleep" : "napping";
  /* An away day records no naps, so the wake window measured from last
     night would grow all day and call for a nap that already happened in
     somebody else's house. The night is the one thing we know. */
  if (m.away) return "up";
  const st = m.stats || {};
  if (st.wakeWindowMin == null) return "up";
  const ended = (m.sessions || []).filter((s) => !s.active);
  const last = ended.length ? ended[ended.length - 1] : null;
  if (last && last.night && st.wakeWindowMin < upMin) return "up";
  const hour = new Date(now).getHours();
  const naps = (m.todayNaps || []).filter((s) => !s.active).length;
  const dueH = st.napDueAt == null ? null : new Date(st.napDueAt).getHours();
  /* Bed is coming once the next "nap" would land in the evening, after his
     second nap, or late in the afternoon whatever the arithmetic says — the
     same boundary that decides whether a session is a nap or the night. */
  const bed = naps >= 2 || hour >= nightAfter - 2 || (dueH != null && dueH >= nightAfter - 1)
    || (naps >= 1 && dueH == null && hour >= 14);
  return bed ? "bed" : "awake";
}

Object.assign(PurdySkyCard.prototype, {

  /* His usual nap length: the median of the recent finished naps' spans. */
  _skjNapLen(m) {
    const naps = (m.sessions || []).filter((s) => !s.night && !s.active).slice(-14);
    return skjMedian(naps.map((s) => Math.round((psWokeAt(s) - s.from) / 60000)).filter((x) => x > 0));
  },

  /* Today, 6a to 8p: last night's tail, today's naps, now, and one dashed
     ghost for what usually comes next. The night rail's geometry, so the two
     faces read as the same instrument with a different window. */
  _skjDayRail(m, ghost) {
    const wideW = this._skHas && this._skHas("tab");
    const W = this._nxRailW || (wideW ? 440 : 340), th = 14, y = 24, H = 58, id = "skjd" + (++skUid);
    const now = this._nowMs();
    const d0 = new Date(now); d0.setHours(6, 0, 0, 0);
    const T0 = d0.getTime(), T1 = T0 + 14 * 3600000;
    const x = (t) => skClamp((t - T0) / (T1 - T0)) * W;
    let out = `<svg class="sk-rail big sk-jday" viewBox="0 0 ${W} ${H}" role="img" aria-label="Today">
      <defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="var(--sk-j2)"/><stop offset="1" stop-color="var(--ps-deep)"/></linearGradient></defs>
      <rect x="0" y="${y}" width="${W}" height="${th}" rx="${th / 2}" class="trk"/>`;
    (m.sessions || []).forEach((s) => {
      const end = s.active ? now : psWokeAt(s);
      if (end <= T0 || s.from >= T1) return;
      if (s.night) {
        if (s.from < T0) out += `<rect x="0" y="${y}" width="${Math.max(th, x(end)).toFixed(1)}" height="${th}" rx="${th / 2}" class="tail"/>`;
        return;
      }
      const xs = x(s.from), xa = x(s.settledAt != null ? s.settledAt : s.from), xe = x(end);
      if (xa > xs) out += `<rect x="${xs.toFixed(1)}" y="${y}" width="${Math.max(th, xa - xs + th / 2).toFixed(1)}" height="${th}" rx="${th / 2}" class="set"/>`;
      out += `<rect x="${xa.toFixed(1)}" y="${y}" width="${Math.max(th, xe - xa).toFixed(1)}" height="${th}" rx="${th / 2}" fill="url(#${id})"${s.active ? ` class="live"` : ""}/>`;
      (s.events || []).forEach((t) => {
        out += `<rect x="${(x(t) - 1.5).toFixed(1)}" y="${y}" width="3" height="${th}" class="vis"/>`;
      });
    });
    if (ghost && ghost.to > ghost.from && ghost.to > T0 && ghost.from < T1) {
      const gx = x(Math.max(ghost.from, T0)), gw = Math.max(th, x(ghost.to) - gx);
      out += `<rect x="${(gx + .75).toFixed(1)}" y="${y + .75}" width="${(gw - 1.5).toFixed(1)}" height="${th - 1.5}" rx="${(th - 1.5) / 2}" class="gh"/>`;
      if (ghost.q && gw >= 18) out += `<text x="${(gx + gw / 2).toFixed(1)}" y="${y + th - 3.5}" text-anchor="middle" class="ghq">?</text>`;
    }
    if (now > T0 && now < T1) {
      const xn = x(now);
      out += `<line x1="${xn.toFixed(1)}" x2="${xn.toFixed(1)}" y1="${y - 6}" y2="${y + th + 6}" class="now"/>`;
    }
    [[0, "6a"], [4, "10a"], [8, "2p"], [12, "6p"]].forEach(([hh, l]) => {
      const xv = x(T0 + hh * 3600000);
      out += `<text x="${Math.max(2, xv).toFixed(1)}" y="${H - 2}" text-anchor="${hh === 0 ? "start" : "middle"}" class="ax">${l}</text>`;
    });
    return out + `</svg>`;
  },

  /* The Nap and Night buttons. The one that matters next is lit. */
  _skjDoors(m, face) {
    const now = this._nowMs();
    const bare = this._skHas("desk");
    const past = (m.sessions || []).filter((s) => s.night && !s.active).slice(-7);
    const vals = past.map((s) => s.asleepMinutes).filter((v) => v != null);
    const lo = vals.length ? Math.min(...vals) - 60 : 0, hi = vals.length ? Math.max(...vals) : 1;
    const spark = past.map((s, i) => `<i class="${s.manual ? "man" : ""}${i === past.length - 1 ? " last" : ""}" style="height:${
      s.asleepMinutes == null ? 3 : (4 + skClamp((s.asleepMinutes - lo) / Math.max(1, hi - lo)) * 16).toFixed(1)}px"></i>`).join("");
    const dots = [];
    for (let k = 4; k >= 1; k--) {
      const d = new Date(now); d.setDate(d.getDate() - k);
      const key = psDayKey(d);
      const d7 = new Date(d); d7.setHours(7, 0, 0, 0);
      const t0 = d7.getTime(), span = 10 * 3600000;
      const segs = (m.all || m.sessions || []).filter((s) => !s.night && s.day === key).map((s) => {
        const a = skClamp((s.from - t0) / span) * 100, b = skClamp((psWokeAt(s) - t0) / span) * 100;
        return `<b style="left:${a.toFixed(1)}%;width:${Math.max(4, b - a).toFixed(1)}%"></b>`;
      }).join("");
      dots.push(`<i>${segs}</i>`);
    }
    const nightHot = face === "asleep" || face === "bed";
    return `<div class="sk-jdoors">
        <button class="sk-jdoor${nightHot ? "" : " hot"}" type="button" data-sheet="sknap" aria-label="Naps">
          <ha-icon icon="mdi:white-balance-sunny"></ha-icon><span>Nap</span>${bare ? "" : `<span class="sk-jdots" aria-hidden="true">${dots.join("")}</span>`}</button>
        <button class="sk-jdoor${nightHot ? " hot" : ""}" type="button" data-sheet="sknight" aria-label="Nights">
          <ha-icon icon="mdi:weather-night"></ha-icon><span>Night</span>${bare ? "" : `<span class="sk-jspark" aria-hidden="true">${spark}</span>`}</button>
      </div>
      ${bare ? this._skjWeekPanels(m) : ""}`;
  },

  /* Desk only (v1.129.0): the card stands as tall as Climate beside it, so
     each door carries its own week underneath — the naps' timing under Nap,
     the nights' lengths under Night. The same drawings the sheets open with. */
  _skjWeekPanels(m) {
    const N = this._skNurse();
    const naps = this._skjNapRows(N ? N.sec : {}, m);
    const week = (N ? N.past : []).slice(-7);
    const bars = this._skjNightBars(week, week.length ? week[week.length - 1].from : null);
    return `<div class="sk-jwkp"><div>${naps.html}</div><div>${bars}</div></div>`;
  },

  _skJoelHome() {
    const N = this._skNurse();
    if (!N) return "";
    const { sec, m, past } = N;
    const now = this._nowMs();
    const nightAfter = sec.night_after_hour == null ? 18 : sec.night_after_hour;
    const face = skjFace(m, { now, nightAfter, upMin: sec.up_min });
    const st = m.stats || {};
    const live = m.live;
    const FACE = {
      up: { icon: "mdi:weather-sunset-up", col: "var(--ps-heat)" },
      awake: { icon: "mdi:white-balance-sunny", col: "var(--ps-cool)" },
      napping: { icon: "mdi:sleep", col: "var(--ps-deep)" },
      bed: { icon: "mdi:weather-sunset-down", col: "var(--sk-visit)" },
      asleep: { icon: "mdi:weather-night", col: "var(--ps-deep)" },
    }[face];
    const head = (chip) => `<div class="sk-hd"><span class="sk-ico" style="--c:${FACE.col}"><ha-icon icon="${FACE.icon}"></ha-icon></span>
        <span class="sk-hn">${psEsc(sec.name || sec.title || "Joel")}</span>${chip || ""}</div>`;
    const wash = `<div class="sk-jwash ${face}" aria-hidden="true"></div>`;
    const big = (mins, cap, wakes) => `<div class="sk-big"><span class="sk-num">${skHMHtml(mins)}</span>
        ${wakes || ""}<span class="sk-cap2">${psEsc(cap)}</span></div>`;
    const wk = (s) => `<span class="sk-wk ${s.interventions == null ? "q" : ""}"><ha-icon icon="mdi:door-open"></ha-icon>${skjWakes(s)}</span>`;
    const doors = this._skjDoors(m, face);

    if (face === "up" || face === "asleep") {
      const n = face === "asleep" ? live : m.lastNight;
      if (!n) {
        return `${wash}${head()}<div class="sk-empty">${m.loaded ? "No night recorded yet" : "Loading the nights…"}</div>${doors}`;
      }
      const settling = n.active && !n.hadExit;
      const rail = this._skRail(n, true);
      return `${wash}${head(n.active ? "" : this._skNightDelta(n, past))}
        ${big(settling ? n.minutes : n.asleepMinutes, settling ? "settling" : n.active ? "asleep" : "last night", wk(n))}
        <div class="sk-railbox">${rail.svg}</div>
        ${doors}`;
    }

    const napLen = this._skjNapLen(m);
    if (face === "napping") {
      const settling = !live.hadExit;
      const ghost = napLen == null ? null : { from: now, to: live.from + napLen * 60000 };
      return `${wash}${head()}
        ${big(settling ? live.minutes : live.asleepMinutes, settling ? "settling" : "napping")}
        <div class="sk-railbox">${this._skjDayRail(m, ghost)}</div>
        ${doors}`;
    }

    let ghost = null;
    if (face === "awake" && st.napDueAt != null && napLen != null) {
      const from = Math.max(st.napDueAt, now);
      ghost = { from, to: from + napLen * 60000, q: true };
    } else if (face === "bed" && st.bedMean != null) {
      const b = new Date(now); b.setHours(0, 0, 0, 0);
      const from = b.getTime() + st.bedMean * 60000;
      ghost = { from, to: from + 3 * 3600000, q: true };
    }
    return `${wash}${head()}
      ${big(st.wakeWindowMin, "awake")}
      <div class="sk-railbox">${this._skjDayRail(m, ghost)}</div>
      ${doors}`;
  },


  /* The week of nights as bars, a dashed line at their average, wake-ups as
     dots under each, a hand-logged night outlined with "?". */
  _skjNightBars(week, selFrom) {
    if (!week.length) return "";
    const vals = week.map((s) => s.asleepMinutes).filter((v) => v != null);
    const avg = skAvg(vals);
    const lo = vals.length ? Math.min(...vals, avg) - 90 : 0, hi = vals.length ? Math.max(...vals) : 1;
    const hOf = (v) => 6 + skClamp((v - lo) / Math.max(1, hi - lo)) * 72;
    const bars = week.map((s) => {
      const w = s.interventions;
      const dots = w == null ? `<s>?</s>` : w > 3 ? `<u></u><u></u><u></u><s>+</s>` : `<u></u>`.repeat(w);
      return `<span class="sk-jbar"><i class="${s.manual ? "man" : ""}${s.from === selFrom ? " sel" : ""}" style="height:calc(var(--jb, 1) * ${hOf(s.asleepMinutes).toFixed(0)}px)"></i>
          <span class="w">${dots}</span><b>${psEsc(skDayName(s.from, true).slice(0, 2))}</b></span>`;
    }).join("");
    const avgLine = avg == null || week.length < 2 ? "" : `<span class="sk-javg" style="bottom:calc(40px + var(--jb, 1) * ${hOf(avg).toFixed(0)}px)"></span>`;
    return `<div class="sk-jbars" aria-label="The last ${week.length} nights">${avgLine}${bars}</div>`;
  },

  /* The last seven days' naps, one 7a–5p line each, so their TIMING compares
     down the column; a dashed line at the usual first nap. */
  _skjNapRows(sec, m) {
    const now = this._nowMs();
    const src = m.all || m.sessions || [];
    const naps = src.filter((s) => !s.night);
    const rows = [];
    const firsts = [], totals = [];
    for (let k = 6; k >= 0; k--) {
      const d = new Date(now); d.setDate(d.getDate() - k);
      const key = psDayKey(d);
      const d7 = new Date(d); d7.setHours(7, 0, 0, 0);
      const t0 = d7.getTime(), span = 10 * 3600000;
      const day = naps.filter((s) => s.day === key);
      const away = this._isAwayDay(sec, key);
      const segs = day.map((s) => {
        const end = s.active ? now : psWokeAt(s);
        const a = skClamp((s.from - t0) / span) * 100, b = skClamp((end - t0) / span) * 100;
        return `<b class="${s.active ? "live" : ""}${s.manual ? " man" : ""}" style="left:${a.toFixed(1)}%;width:${Math.max(2, b - a).toFixed(1)}%"></b>`;
      }).join("");
      const tot = day.reduce((a, s) => a + (s.asleepMinutes || 0), 0);
      if (k > 0 && day.length) {
        const f = new Date(day[0].from); firsts.push(f.getHours() * 60 + f.getMinutes());
        totals.push(tot);
      }
      /* No nap on record is not a zero: the sensors only see his own room. */
      const cls = day.length ? "" : away ? " away" : " hatch";
      const right = day.length ? psHM(tot) : away ? "away" : "—";
      rows.push(`<div class="sk-jnr${k === 0 ? " td" : ""}"><em>${k === 0 ? "Today" : psEsc(d.toLocaleDateString([], { weekday: "short" }).slice(0, 2))}</em>
          <span class="sk-jnt${cls}">${segs}</span><b class="${day.length ? "" : "q"}">${psEsc(right)}</b></div>`);
    }
    const first = skjMedian(firsts);
    const perDay = totals.length >= 2 ? Math.round(skAvg(totals)) : null;
    const gl = first == null ? "" : `<span class="sk-jng" style="left:calc(${((first - 420) / 600 * 100).toFixed(1)}% )"></span>`;
    const html = `<div class="sk-jnaps" aria-label="Naps, the last seven days">
        <div class="sk-jngrid">${gl}</div>
        ${rows.join("")}
        <div class="sk-jnr ax"><em></em><span class="sk-jnax"><i style="left:0">7a</i><i style="left:30%">10a</i><i style="left:60%">1p</i><i style="left:100%">5p</i></span><b></b></div>
      </div>`;
    return { html, first, perDay };
  },

  /* ============================================================ SHEETS === */

  _skjSheetFrame(icon, title, body) {
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet tall">
        <div class="ps-sheeth"><span class="ps-lbl">${psEsc(title)}</span>${this._skSheetClose()}</div>
        <div class="sk-jsh">${body}</div>
      </div>`;
  },

  /* Night: tonight while it runs, otherwise last night — then the week. */
  _skJoelNightSheet() {
    const N = this._skNurse();
    if (!N) return "";
    const { m, past } = N;
    const n = m.live && m.live.night ? m.live : m.lastNight;
    if (!n) return this._skjSheetFrame("mdi:weather-night", "Night", `<div class="sk-empty">${m.loaded ? "No night recorded yet" : "Loading the nights…"}</div>`);
    const rail = this._skRail(n, true);
    const longest = n.interventions > 0 && !n.blindMin && n.longestStretch != null && n.longestStretch !== n.asleepMinutes;
    const tiles = [
      `<div class="st3"><b>${skClkHtml(n.from)}</b><span>Put down</span></div>`,
      n.manual || (n.active && !n.hadExit) ? "" : `<div class="st3"><b>${skClkHtml(n.settledAt)}</b><span>Settled</span></div>`,
      longest ? `<div class="st3"><b>${psHM(n.longestStretch)}</b><span>Longest</span></div>` : "",
      n.active ? "" : `<div class="st3"><b>${skClkHtml(n.wokeAt || n.to)}</b><span>Up</span></div>`,
    ].filter(Boolean);
    const week = past.slice(-7);
    const body = `
      <div class="sk-big"><span class="sk-num">${skHMHtml(n.active && !n.hadExit ? n.minutes : n.asleepMinutes)}</span>
        <span class="sk-wk ${n.interventions == null ? "q" : ""}"><ha-icon icon="mdi:door-open"></ha-icon>${skjWakes(n)}</span>
        <span class="sk-cap2">${n.active ? (n.hadExit ? "asleep" : "settling") : "asleep"}</span></div>
      <div class="sk-railbox">${rail.svg}</div>
      <div class="sk-st3" style="--n:${tiles.length}">${tiles.join("")}</div>
      ${this._skjNightBars(week, n.from)}`;
    return this._skjSheetFrame("mdi:weather-night", n.active ? "Tonight" : "Last night", body);
  },

  /* Naps: today's total, then the week's naps on one 7a–5p line each, so
     their TIMING compares down the column (never squeezed onto a whole day). */
  _skJoelNapSheet() {
    const N = this._skNurse();
    if (!N) return "";
    const { sec, m } = N;
    const { html, first, perDay } = this._skjNapRows(sec, m);
    const today = m.todayNaps || [];
    const tMins = today.reduce((a, s) => a + (s.asleepMinutes || 0), 0);
    const live = m.live && !m.live.night ? m.live : null;
    const cap = live ? "napping" : today.length ? "today" : m.away ? (m.awayLabel || "away") : "no nap yet";
    const tiles = [
      first == null ? "" : `<div class="st3"><b>${skClkHtml(new Date(2000, 0, 1, 0, first).getTime())}</b><span>First nap</span></div>`,
      perDay == null ? "" : `<div class="st3"><b>${psHM(perDay)}</b><span>Per day</span></div>`,
    ].filter(Boolean);
    const body = `
      <div class="sk-big"><span class="sk-num">${today.length ? skHMHtml(tMins) : `<span class="ps-nodata">—</span>`}</span>
        <span class="sk-cap2">${psEsc(cap)}</span></div>
      ${html}
      ${tiles.length ? `<div class="sk-st3" style="--n:${tiles.length}">${tiles.join("")}</div>` : ""}`;
    return this._skjSheetFrame("mdi:white-balance-sunny", "Naps", body);
  },
});

const SK_JCARD_STYLES = `
      #sk-c-joel > *:not(.sk-jwash) { position: relative; }
      .sk-jwash { position: absolute; left: 0; right: 0; top: 0; height: 128px; pointer-events: none; opacity: .5; }
      .sk-jwash.up { background: linear-gradient(180deg, rgba(255, 170, 110, .55), rgba(255, 200, 160, .22) 50%, transparent); }
      .sk-jwash.awake { background: linear-gradient(180deg, rgba(110, 170, 255, .45), rgba(150, 200, 255, .18) 50%, transparent); }
      .sk-jwash.napping { background: linear-gradient(180deg, rgba(151, 117, 250, .45), rgba(190, 170, 255, .18) 50%, transparent); }
      .sk-jwash.bed { background: linear-gradient(180deg, rgba(255, 150, 80, .45), rgba(170, 110, 200, .2) 55%, transparent); }
      .sk-jwash.asleep { background: linear-gradient(180deg, rgba(80, 60, 160, .5), rgba(80, 60, 160, .16) 55%, transparent); }
      .sk-rail .tail { fill: color-mix(in srgb, var(--ps-deep) 28%, var(--ps-track)); }
      .sk-rail .gh { fill: none; stroke: var(--ps-dim); stroke-width: 1.5; stroke-dasharray: 4 3; }
      .sk-rail .ghq { font-size: var(--pc-fs-xs); font-weight: 700; fill: var(--ps-dim); }
      .sk-rail .now { stroke: var(--ps-text); stroke-width: 2; stroke-linecap: round; }
      .sk-rail rect.live { animation: sk-jpulse 2.4s ease-in-out infinite; }
      @keyframes sk-jpulse { 50% { opacity: .55; } }
      .sk-jdoors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
      .sk-jdoor { position: relative; height: 50px; border-radius: 18px; border: 0; background: var(--sk-card2); color: var(--ps-text);
                  display: flex; align-items: center; gap: 8px; padding: 0 12px 0 14px; font: inherit; font-size: var(--pc-fs-md); font-weight: 620; cursor: pointer; }
      .sk-jdoor ha-icon { --mdc-icon-size: 18px; color: var(--ps-dim); }
      .sk-jdoor.hot { background: color-mix(in srgb, var(--ps-deep) 14%, var(--sk-card2)); color: var(--ps-deep); }
      .sk-jdoor.hot ha-icon { color: var(--ps-deep); }
      .sk-jspark { margin-left: auto; display: flex; align-items: flex-end; gap: 2px; height: 20px; }
      .sk-jspark i { display: block; width: 4px; border-radius: 2px; background: color-mix(in srgb, var(--ps-deep) 50%, var(--ps-track)); }
      .sk-jspark i.man { background: none; box-shadow: inset 0 0 0 1.2px color-mix(in srgb, var(--ps-deep) 55%, var(--ps-track)); }
      .sk-jspark i.last { background: var(--ps-deep); }
      .sk-jdots { margin-left: auto; display: flex; flex-direction: column; gap: 2px; width: 44px; }
      .sk-jdots i { position: relative; display: block; height: 3px; border-radius: 2px; background: var(--ps-track); }
      .sk-jdots b { position: absolute; top: 0; bottom: 0; border-radius: 2px; background: var(--sk-j2); }
      .sk-jwkp { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 10px; }
      .sk-jwkp > div { min-width: 0; background: var(--sk-card2); border-radius: 18px; padding: 14px 14px 12px; }
      .sk-jwkp .sk-jbars { height: 118px; }
      .sk-jwkp .sk-jnr { grid-template-columns: 34px minmax(0, 1fr) 46px; gap: 8px; }
      .sk-jwkp .sk-jngrid { left: 42px; right: 54px; }
      .sk-jsh { display: flex; flex-direction: column; gap: 14px; padding: 4px 2px 12px; }
      .sk-jsh .sk-big { margin-top: 0; }
      .sk-jsh .sk-st3 { margin-top: 0; }
      .sk-jbars { position: relative; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; align-items: end; height: 126px; }
      .sk-jbar { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 6px; height: 100%; }
      .sk-jbar i { display: block; width: 100%; border-radius: 8px; background: color-mix(in srgb, var(--ps-deep) 40%, var(--ps-track)); }
      .sk-jbar i.man { background: none; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--ps-deep) 55%, var(--ps-track)); }
      .sk-jbar i.sel { background: var(--ps-deep); }
      .sk-jbar .w { height: 14px; display: flex; gap: 2px; align-items: center; }
      .sk-jbar .w u { display: block; width: 5px; height: 5px; border-radius: 3px; background: var(--sk-visit); }
      .sk-jbar .w s { text-decoration: none; font-size: var(--pc-fs-xs); font-weight: 700; color: var(--ps-dim); }
      .sk-jbar b { font-size: var(--pc-fs-xs); font-weight: 650; color: var(--ps-dim); height: 14px; }
      .sk-javg { position: absolute; left: 0; right: 0; border-top: 1.5px dashed var(--ps-dim); opacity: .6; pointer-events: none; }
      .sk-jnaps { position: relative; display: flex; flex-direction: column; gap: 9px; }
      .sk-jngrid { position: absolute; top: -4px; bottom: 18px; left: 42px; right: 62px; pointer-events: none; }
      .sk-jng { position: absolute; top: 0; bottom: 0; border-left: 1.5px dashed var(--ps-dim); opacity: .55; }
      .sk-jnr { display: grid; grid-template-columns: 32px minmax(0, 1fr) 52px; align-items: center; gap: 10px; }
      .sk-jnr em { font-style: normal; font-size: var(--pc-fs-xs); font-weight: 650; color: var(--ps-dim); }
      .sk-jnr.td em { color: var(--ps-deep); }
      .sk-jnr > b { font-size: var(--pc-fs-sm); font-weight: 620; text-align: right; color: var(--ps-muted); }
      .sk-jnr > b.q { color: var(--ps-dim); }
      .sk-jnt { position: relative; display: block; height: 12px; border-radius: 6px; background: var(--ps-track); }
      .sk-jnt.hatch { background: repeating-linear-gradient(135deg, var(--ps-track) 0 2px, transparent 2px 7px); }
      .sk-jnt.away { background: none; box-shadow: inset 0 0 0 1.5px var(--ps-track); }
      .sk-jnt b { position: absolute; top: 0; bottom: 0; border-radius: 6px; background: linear-gradient(90deg, var(--sk-j2), var(--ps-deep)); }
      .sk-jnt b.man { background: none; box-shadow: inset 0 0 0 2px var(--sk-j2); }
      .sk-jnt b.live { animation: sk-jpulse 2.4s ease-in-out infinite; }
      .sk-jnax { position: relative; display: block; height: 14px; }
      .sk-jnax i { position: absolute; transform: translateX(-50%); font-style: normal; font-size: var(--pc-fs-xs); font-weight: 600; color: var(--ps-dim); white-space: nowrap; }
      .sk-jnax i:first-child { transform: none; }
      .sk-jnax i:last-child { transform: translateX(-100%); }
`;
