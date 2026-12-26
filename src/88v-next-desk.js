/* =============================================================================
   Skylight Next, the desk pages: House, Joel and Media on one frame.

   Each is a grid that is exactly as tall as the window (or as its content, if
   that is taller), so the columns end together and nothing is left hanging.
   What grows is always a drawing: light rows, tanks, the traffic bars, the
   nights, the naps, the room volumes. Every number and button is the phone's.
   ========================================================================== */

/* A week of a statistic is a bar only when there was something to average. */
function nxWeekBars(weeks, lo, hi) {
  return weeks.map((v, i) => `<i class="${v == null ? "none" : ""}${i === weeks.length - 1 ? " now" : ""}"${v == null ? "" : ` style="height:${(8 + skClamp((v - lo) / (hi - lo)) * 92).toFixed(0)}%"`}></i>`).join("");
}

Object.assign(PurdyNextCard.prototype, {
  _nxDeskCols(cols, cls) {
    if (!this._skHas("desk")) return null;
    if (cls === "sk-housecols" && cols.length === 3 && cols[2].length === 4) {
      const [[lights, litter], [vac], [nas, net, sit, tiles]] = cols;
      return [[lights, sit, tiles], [vac, net], [litter, nas]];
    }
    if (cls === "sk-mediacols" && cols.length === 2) {
      /* The rooms go under the television: that is where the space is, and the
         playlists and songs get the other column to themselves. */
      const [[wh, watch], [lh, listen]] = cols;
      const a = listen.indexOf("<!--nx-rooms-->"), b = listen.indexOf("<!--/nx-rooms-->");
      if (a < 0 || b < a) return cols;
      return [[wh, watch, listen.slice(a, b)], [lh, listen.slice(0, a) + listen.slice(b)]];
    }
    return null;
  },

  /* Nights over nights and days over days: tonight beside the controls, the
     week's nights beside the week's naps, and the long view along the foot. */
  _nxJoelDesk(cols) {
    const f = cols.flat(), at = (id) => f.find((h) => h && h.indexOf(`id="${id}"`) >= 0) || "";
    const naps = at("sk-c-naps"), weeks = at("sk-c-jweeks");
    const today = cols[0][0] || "", night = cols[1][0] || "";
    return `<div class="nx-jgrid">${night}${today}${this._nxNights()}${naps}${weeks ? this._nxWeeks() : ""}${this._nxWord()}</div>`;
  },

  _nxNights() {
    const N = this._skNurse(), week = N ? N.past.slice(-7) : [];
    if (!week.length) return "";
    const vals = week.map((s) => s.asleepMinutes).filter((v) => v != null);
    const lo = vals.length ? Math.min(...vals) - 90 : 0, hi = vals.length ? Math.max(...vals) : 1, avg = skAvg(vals);
    const p = (v) => (12 + skClamp((v - lo) / Math.max(1, hi - lo)) * 88).toFixed(1);
    const cols = week.map((s, i) => {
      const v = s.asleepMinutes, w = s.interventions;
      const dots = w == null ? "<s>?</s>" : w > 5 ? `<s>${w}</s>` : "<u></u>".repeat(w);
      return `<span class="nx-nc${i === week.length - 1 ? " on" : ""}"><span class="t">${v == null ? `<i class="none"></i>` : `<i class="${s.manual ? "man" : ""}" style="height:${p(v)}%"><b>${psHM(v)}</b></i>`}</span><span class="w">${dots}</span><em>${psEsc(skDayName(s.from, true).slice(0, 3))}</em></span>`;
    }).join("");
    return `<div class="sk-card sk-pad sk-tap nx-nights" data-sheet="sknight" role="button" tabindex="0" aria-label="The last ${week.length} nights">
        <div class="sk-hd"><span class="sk-ico" style="--c:var(--ps-deep)"><ha-icon icon="mdi:chart-bar"></ha-icon></span><span class="sk-hn">Nights</span></div>
        <div class="nx-ngraph">${avg == null || vals.length < 2 ? "" : `<span class="avg"><i style="bottom:${p(avg)}%"></i></span>`}${cols}</div></div>`;
  },

  /* A page as wide as the desk: the weeks sit two across. */
  _skJoelWeeks(N) {
    const h = NXS._skJoelWeeks.call(this, N), a = this._skHas("desk") ? h.search(/<div class="sk-card sk-pad sk-jwk/) : -1;
    return a < 0 ? h : `${h.slice(0, a)}<div class="nx-jwks">${h.slice(a)}</div>`;
  },

  /* The server's three meters as tanks, like every other level on the page. */
  _skNasCard(s) {
    const html = NXS._skNasCard.call(this, s), h = this._hass;
    if (!this._skHas("desk") || !(s.meters || []).length) return html;
    const tanks = s.meters.map((m) => {
      const v = pcNum(h, m.entity);
      const hot = v != null && ((m.critical_above != null && v >= m.critical_above) || (m.warn_above != null && v >= m.warn_above));
      return this._nxTank({ v, label: m.label, col: "var(--nx-tank)", cls: hot ? "low" : "" });
    }).join("");
    const a = html.indexOf('<div class="sk-meters">'), b = html.indexOf('<div class="sk-stats">'), c = b < 0 ? html.indexOf('<button class="sk-btn"') : b;
    return a < 0 || c < a ? html : `${html.slice(0, a)}<div class="nx-tanks">${tanks}</div>${html.slice(c)}`;
  },

  /* Eight weeks of the three numbers the page is opened to compare. */
  _nxWeeks() {
    const N = this._skNurse();
    if (!N) return "";
    const m = N.m, wk0 = skjWeek(this._nowMs()), n = (m.archive || []).length ? 8 : 4;
    const weeks = Array.from({ length: n }, (_, i) => this._skJWeekDays(m, i === n - 1 ? wk0 : skjPrevWk(wk0, n - 1 - i)));
    const cell = (k, label, lo, hi, cls) => {
      const v = weeks.map((d) => this._skJWeekStat(d, k)), now = v[n - 1];
      return `<button class="nx-jw ${cls}" type="button" data-skjp="weeks" data-nxjwk="${k}" aria-label="${label}, by week"><span class="n"><b>${now == null ? "—" : k === "wakes" ? now.toFixed(1) : skHMHtml(Math.round(now))}</b><span>${label}</span></span><span class="g" aria-hidden="true">${nxWeekBars(v, lo, hi)}</span></button>`;
    };
    return `<div class="sk-card nx-jweeks" id="sk-c-jweeks">${cell("night", "nights", 540, 780, "")}${cell("naps", "naps", 0, 240, "")}${cell("wakes", "wakes", 0, 6, "v")}</div>`;
  },
});

const NX_DESK_STYLES = `
      :host([data-nx][data-sk-w~="desk"]) { --nx-ph: min(calc(100dvh - 94px), 1000px); }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols, :host([data-nx][data-sk-w~="desk"]) .sk-mediacols { align-items: stretch; min-height: var(--nx-ph); }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .sk-card { box-sizing: border-box; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols > .sk-col > :has(.sk-lights) { flex: 1; display: flex; flex-direction: column; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .sk-lights { flex: 1; display: flex; flex-direction: column; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .pl-rows { flex: 1; grid-auto-rows: minmax(46px, 1fr); }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .pl-row, :host([data-nx][data-sk-w~="desk"]) .sk-housecols .pl-face { height: 100%; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c2 > .sk-card { flex: 1 1 auto; display: flex; flex-direction: column; justify-content: space-between; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c2 .nx-tanks { flex: 1; align-items: stretch; } :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c2 .nx-tank { display: flex; flex-direction: column; } :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c2 .nx-tkb { flex: 1; min-height: 56px; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c1 > :last-child { flex: 1; display: flex; flex-direction: column; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c1 .sk-ntrow { flex: 1; align-items: stretch; } :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c1 .sk-ntrow .sk-tv { align-self: flex-end; } :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c1 .sk-ntrow .sk-ntbars { height: auto; min-height: 48px; }

      :host([data-nx][data-sk-w~="desk"]) .sk-mediacols .nx-vols { flex: 1; min-height: 176px; align-items: stretch; }
      :host([data-nx][data-sk-w~="desk"]) .sk-mediacols .nx-vc { display: flex; flex-direction: column; align-items: center; }
      :host([data-nx][data-sk-w~="desk"]) .sk-mediacols .nx-vb { flex: 1; height: auto; min-height: 72px; }

      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .sk-lights.two .pl-rows > .pl-row.half { grid-column: 1 / -1; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .sk-ltopen { flex: 1; display: flex; flex-direction: column; } :host([data-nx][data-sk-w~="desk"]) .sk-housecols .sk-tanks2 { flex: 1; } :host([data-nx][data-sk-w~="desk"]) .sk-housecols .sk-tankb { flex: 1; min-height: 56px; }
      :host([data-nx][data-sk-w~="desk"]) .sk-housecols .sk-ltopen .sk-st3 { margin-bottom: 12px; } :host([data-nx][data-sk-w~="desk"]) .sk-housecols .c2 .nx-tanks { margin: 12px 18px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-jgrid #sk-c-jtoday .sk-btnrow { flex: 1; align-items: stretch; } :host([data-nx][data-sk-w~="desk"]) .nx-jgrid #sk-c-jtoday .sk-bigbtn { height: auto; min-height: 50px; border-radius: 26px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-jgrid > :nth-child(2) { display: flex; flex-direction: column; }

      :host([data-nx]) .sk-lights.two .pl-rows { grid-auto-flow: dense; } :host([data-nx]) .sk-lights.two .pl-row.na { order: 9; }
      .nx-jwks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; } .nx-jwks > * { margin: 0; }
      :host([data-nx][data-sk-w~="desk"]) .sk-nightwrap { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); grid-template-rows: auto 1fr; gap: 12px 24px; align-items: start; } :host([data-nx][data-sk-w~="desk"]) .sk-nightwrap > * { margin: 0; } :host([data-nx][data-sk-w~="desk"]) .sk-nightwrap > .sk-evs { grid-column: 2; grid-row: 1 / 3; }
      :host([data-nx]:not([data-sk-w~="desk"])) .sk-lights.two .pl-rows > .pl-row.na { grid-column: auto; }
      .nx-jgrid { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); grid-template-rows: auto minmax(0, 1fr) auto; gap: 12px 16px; min-height: var(--nx-ph); }
      .nx-jgrid > * { margin: 0; box-sizing: border-box; width: 100%; min-width: 0; }
      .nx-jgrid > .nx-word { display: flex; align-items: center; }
      .nx-jgrid #sk-c-jnight { display: flex; flex-direction: column; justify-content: space-between; }
      .nx-jgrid #sk-c-naps { display: flex; flex-direction: column; } .nx-jgrid .sk-naps { flex: 1; width: 100%; justify-content: space-between; }
      .nx-jgrid .sk-nap:not(.ax) { flex: 1; max-height: 52px; } .nx-jgrid .sk-nap:not(.ax) .sk-napbar { height: min(100%, 26px); border-radius: 13px; align-self: center; } .nx-jgrid .sk-napbar .g { top: -28px; bottom: -28px; } .nx-jgrid .sk-napbar .seg { border-radius: 13px; }
      .nx-nights { display: flex; flex-direction: column; }
      .nx-ngraph { position: relative; flex: 1; min-height: 170px; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
      .nx-ngraph .avg { position: absolute; left: 0; right: 0; top: 0; bottom: 42px; pointer-events: none; z-index: 1; } .nx-ngraph .avg i { position: absolute; left: 0; right: 0; border-top: 1.5px dashed var(--sk-ink); opacity: .35; }
      .nx-nc { display: flex; flex-direction: column; min-width: 0; text-align: center; } .nx-nc .t { position: relative; flex: 1; }
      .nx-nc .t i { position: absolute; left: 0; right: 0; bottom: 0; border-radius: var(--pc-r-md); background: color-mix(in srgb, var(--sk-j2) 42%, var(--sk-card)); } .nx-nc.on .t i { background: var(--sk-j2); }
      .nx-nc .t i.none { height: 12%; background: repeating-linear-gradient(135deg, var(--ps-track) 0 2px, transparent 2px 7px); } .nx-nc .t i.man { box-shadow: inset 0 0 0 1.5px var(--sk-j2); }
      .nx-nc .t b { position: absolute; left: 0; right: 0; bottom: 10px; font-style: normal; font-size: var(--pc-fs-md); font-weight: 700; color: var(--sk-ink); white-space: nowrap; } .nx-nc.on .t b { color: #fff; }
      .nx-nc .w { height: 20px; display: flex; align-items: center; justify-content: center; gap: 3px; } .nx-nc .w u { width: 6px; height: 6px; border-radius: 50%; background: var(--ps-warn); } .nx-nc .w s { text-decoration: none; font-size: var(--pc-fs-sm); font-weight: 700; color: var(--ps-warn); }
      .nx-nc em { height: 22px; line-height: 22px; font-style: normal; font-size: var(--pc-fs-sm); font-weight: 650; color: var(--ps-dim); } .nx-nc.on em { color: var(--sk-ink); }
      .nx-jweeks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 0; overflow: hidden; }
      .nx-jw { display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; padding: 18px 20px; border: 0; background: none; color: var(--sk-ink); font: inherit; text-align: left; cursor: pointer; --b: var(--sk-j2); } .nx-jw.v { --b: var(--ps-warn); }
      .nx-jw + .nx-jw { border-left: 1px solid var(--nx-line); }
      .nx-jw .n { display: grid; gap: 2px; white-space: nowrap; } .nx-jw .n b { font-size: var(--pc-fs-2xl); font-weight: 700; line-height: 1.1; } .nx-jw .n > span { font-size: var(--pc-fs-md); font-weight: 600; color: var(--ps-dim); }
      .nx-jw .g { flex: 1; max-width: 110px; height: 52px; display: flex; align-items: flex-end; gap: 3px; } .nx-jw .g i { flex: 1; min-width: 0; border-radius: 3px; background: var(--b); opacity: .38; } .nx-jw .g i.now { opacity: 1; } .nx-jw .g i.none { height: 3px; background: var(--ps-dim); opacity: .3; }
      @media (max-height: 800px) { :host([data-nx][data-sk-w~="desk"]) { --nx-ph: calc(100dvh - 86px); } .nx-ngraph { min-height: 130px; } }
`;
