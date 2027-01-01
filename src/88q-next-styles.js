/* Skylight, next: its paint. Loaded after SK_STYLES, so an equal selector here
   wins. Everything sits under :host([data-nx]) only where it must outrank a
   tier or theme rule. No backticks in here. */
const NX_STYLES = `
      :host { --nx-line: #2a3344; --nx-dim: #93A0B4; --nx-al: #FFB547; --nx-albg: #2b2317; --nx-bad: #FF8A80; --nx-badbg: #35191c; --nx-rain: #6CC0FF; --nx-snow: #8fd0ff; --nx-solid: #EDF1F7; --nx-onsolid: #0A0E17; }
      :host([data-sk-theme="light"]) { --nx-line: #dfe4ec; --nx-dim: #5B6577; --nx-al: #8a4f00; --nx-albg: #ffecc9; --nx-bad: #a3161f; --nx-badbg: #ffdfe0; --nx-rain: #1d6fc4; --nx-snow: #1f78b0; --nx-solid: #111827; --nx-onsolid: #ffffff; }

      /* surfaces: flat, no hairlines, one radius */
      :host([data-nx]) .sk-card { border: 0; border-radius: 24px; box-shadow: none; }
      :host([data-nx]) .sk-pm { width: 44px; height: 44px; border-radius: 50%; border: 0; background: var(--sk-card2); color: var(--sk-ink); box-shadow: none; display: grid; place-items: center; }

      /* hero */
      :host([data-nx]) .nx-hero { padding: 0 16px 96px 20px; gap: 0; }
      :host([data-nx]) .nx-player > .sk-transport { grid-column: 1 / -1; justify-content: center; gap: 24px; }
      .nx-player .sk-transport button { flex: none; }
      .nx-htop { display: flex; align-items: center; justify-content: space-between; min-height: 48px; margin-top: -56px; }
      :host([data-nx][data-sk-menu]:not([data-sk-rapps])) .sk-view:not([data-v="home"]) > .sk-stack > :first-child { margin-left: 0; }
      .nx-hi { font-size: var(--pc-fs-xl); font-weight: 550; letter-spacing: -.01em; }
      :host([data-nx]) .nx-temp { align-items: center; gap: 22px; margin-top: 2px; }
      .nx-tn { font-size: var(--pc-fs-6xl); font-weight: 600; letter-spacing: -.055em; line-height: 1.05; font-variant-numeric: tabular-nums; }
      .nx-cond, .nx-cond > span { display: flex; align-items: center; gap: 8px; } .nx-cond b { white-space: nowrap; }
      .nx-cond.two { flex-direction: column; align-items: flex-start; gap: 10px; }
      .nx-cond ha-icon { --mdc-icon-size: 30px; }
      .nx-cond b { font-size: var(--pc-fs-xl); font-weight: 700; }
      .nx-range { display: flex; align-items: center; gap: 10px; margin-top: 6px; font-size: var(--pc-fs-lg); font-weight: 600; font-variant-numeric: tabular-nums; }
      .nx-track { position: relative; width: 110px; height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--si) 32%, transparent); }
      .nx-track i { position: absolute; top: -4px; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%; background: var(--si); }

      /* the strip */
      .nx-strip { display: flex; width: 100%; min-height: 76px; padding: 12px 6px; border: 0; border-radius: 24px; background: var(--nx-albg); color: var(--nx-al); font: inherit; cursor: pointer; box-sizing: border-box; }
      .nx-si { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 5px; padding: 0 4px; text-align: center; }
      .nx-si ha-icon { --mdc-icon-size: 26px; }
      .nx-si b { font-size: var(--pc-fs-md); font-weight: 700; line-height: 1.2; text-wrap: balance; overflow-wrap: anywhere; }
      .nx-si strong { font-size: var(--pc-fs-2xl); line-height: 26px; }
      .nx-si.bad { color: var(--nx-bad); }

      /* climate */
      .nx-chd { display: flex; align-items: center; justify-content: space-between; padding: 14px 14px 12px 18px; }
      .nx-chd small { display: block; font-size: var(--pc-fs-lg); color: var(--nx-dim); }
      .nx-chd > div:first-child b { font-size: var(--pc-fs-2xl); font-weight: 700; }
      .nx-goal { display: flex; align-items: center; gap: 12px; }
      .nx-goal b { min-width: 48px; text-align: center; font-size: var(--pc-fs-2xl); font-weight: 700; font-variant-numeric: tabular-nums; }
      .nx-goal b.heat { color: var(--ps-heat); } .nx-goal b.cool { color: var(--ps-cool); }
      .nx-rooms { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 0 14px 14px; }
      .nx-room { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 2px; align-items: baseline; min-height: 74px; padding: 9px 9px 4px 10px; box-sizing: border-box; border-radius: 16px; background: var(--sk-card2); }
      .nx-room .nm { font-size: var(--pc-fs-md); color: var(--nx-dim); letter-spacing: -.01em; line-height: 1.2; }
      .nx-room b { font-size: var(--pc-fs-xl); font-weight: 700; font-variant-numeric: tabular-nums; }
      .nx-spk { grid-column: 1 / -1; display: block; width: 100%; height: 34px; color: var(--sk-ink); overflow: visible; }
      .nx-spk polyline { fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; opacity: .75; }
      .nx-spk circle { fill: currentColor; }
      .nx-room em { grid-column: 1 / -1; font-style: normal; font-size: var(--pc-fs-sm); color: var(--nx-dim); }
      .nx-room.off { background: transparent; box-shadow: inset 0 0 0 1.5px var(--nx-line); }

      /* the live card's header, dial and plan, on the new ground */
      :host([data-nx]) .nx-clim .nx-rooms { padding: 0; margin-top: 12px; }
      :host([data-nx]) .nx-clim .nx-room { border: 0; font: inherit; color: var(--sk-ink); text-align: left; cursor: pointer; }
      :host([data-nx]) .nx-clim .nx-room .nx-spk { color: var(--c, var(--sk-ink)); } :host([data-nx]) .nx-clim .nx-room .nx-spk polyline { opacity: 1; stroke-width: 2.25; }

      /* happening now */
      .nx-nows { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 10px; }
      .nx-hap { display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; align-items: center; gap: 14px; min-height: 72px; padding: 10px 20px 10px 12px; border: 0; border-radius: 24px; background: var(--sk-card); color: var(--sk-ink); font: inherit; text-align: left; cursor: pointer; box-sizing: border-box; min-width: 0; }
      .nx-nr { position: relative; width: 48px; height: 48px; display: grid; place-items: center; } .nx-nr ha-icon { --mdc-icon-size: 22px; }
      .nx-nr svg { position: absolute; inset: 0; transform: rotate(-90deg); } .nx-nr circle { fill: none; stroke-width: 4; stroke-linecap: round; } .nx-nr .tr { stroke: var(--nx-line); } .nx-nr .fl { stroke: var(--ps-cool); }
      .nx-hap.sit .nx-nr .fl { stroke: var(--sk-ink); } .nx-hap.sit.live .nx-nr .fl { stroke: var(--ps-good); }
      :host([data-nx]) .nx-hap .sk-tnart { width: 48px; height: 48px; }
      .nx-nn { font-size: var(--pc-fs-lg); font-weight: 650; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.2; }
      .nx-nv { display: flex; align-items: baseline; gap: 5px; white-space: nowrap; } .nx-nv b { font-size: var(--pc-fs-2xl); font-weight: 700; font-variant-numeric: tabular-nums; } .nx-nv small { font-size: var(--pc-fs-md); color: var(--nx-dim); }
      .nx-hap.still .nx-nv b { font-size: var(--pc-fs-lg); color: var(--nx-dim); }
      :host([data-nx]:not([data-sk-w~="tab"])) .nx-nows:not([style*="--n:1"]) .nx-hap { grid-template-columns: 48px minmax(0, 1fr); row-gap: 2px; column-gap: 10px; padding: 10px 12px; } 
      :host([data-nx]:not([data-sk-w~="tab"])) .nx-nows:not([style*="--n:1"]) .nx-hap > :first-child { grid-row: 1 / 3; }
      :host([data-nx]:not([data-sk-w~="tab"])) .nx-nows:not([style*="--n:1"]) .nx-nn { -webkit-line-clamp: 1; font-size: var(--pc-fs-md); align-self: end; } :host([data-nx]:not([data-sk-w~="tab"])) .nx-nows:not([style*="--n:1"]) .nx-nv { align-self: start; } :host([data-nx]:not([data-sk-w~="tab"])) .nx-nows:not([style*="--n:1"]) .nx-nv b { font-size: var(--pc-fs-xl); }
      :host([data-nx]:not([data-sk-w~="tab"])) .nx-nows[style*="--n:3"] { grid-template-columns: repeat(2, minmax(0, 1fr)); } :host([data-nx]:not([data-sk-w~="tab"])) .nx-nows[style*="--n:3"] > :first-child { grid-column: 1 / -1; }

      /* the level, on the water. The sun's times are gone from the sky. */
      :host([data-nx]) .sk-hero .sk-st { display: none; }
      :host([data-nx]) .nx-lkm { position: absolute; z-index: 3; left: 16px; bottom: 31px; display: flex; align-items: center; gap: 6px; height: 38px; padding: 0 14px 0 12px; border: 0; border-radius: 19px; background: rgba(6, 18, 36, .42); color: #fff; font: inherit; cursor: pointer; }
      .nx-lkm::after { content: ""; position: absolute; inset: -6px -8px; } .nx-lkm ha-icon { --mdc-icon-size: 20px; } .nx-lkm b { font-size: var(--pc-fs-lg); font-weight: 700; font-variant-numeric: tabular-nums; } .nx-lkm small { font-size: var(--pc-fs-md); opacity: .85; margin-left: -2px; } .nx-lkm .dir { --mdc-icon-size: 18px; margin-left: 2px; }

      :host([data-nx][data-sk-w~="tab"]:not([data-sk-w~="desk"])) .nx-lkm { bottom: 48px; left: 28px; }
      /* HA lives in the Apps tray here, so the sky keeps no menu button. */
      :host([data-nx][data-sk-menu]) .sk-barrow > .sk-menu { display: none; }
      .nx-gn { position: absolute; top: -3px; right: -5px; min-width: 20px; height: 20px; padding: 0 5px; box-sizing: border-box; border-radius: 10px; background: var(--sk-ink); color: var(--sk-bg); font-style: normal; font-size: var(--pc-fs-sm); font-weight: 700; line-height: 20px; text-align: center; }

      /* cars */
      .nx-carg { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); }
      .nx-car { display: flex; flex-direction: column; align-items: stretch; padding: 8px 16px 16px; border: 0; background: none; color: var(--sk-ink); font: inherit; text-align: left; cursor: pointer; min-width: 0; }
      .nx-car + .nx-car { box-shadow: inset 1px 0 0 var(--nx-line); }
      :host([data-nx]) .nx-car .sk-vart { width: 100%; max-width: 150px; height: 88px; min-height: 0; margin: 0 auto; aspect-ratio: auto; border: 0; background: none; box-shadow: none; }
      .nx-odo { font-size: var(--pc-fs-md); color: var(--nx-dim); } .nx-odo b { font-size: var(--pc-fs-2xl); font-weight: 700; color: var(--sk-ink); letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
      .nx-gas { display: flex; align-items: center; gap: 5px; margin: 5px 0 7px; font-size: var(--pc-fs-md); color: var(--nx-dim); white-space: nowrap; }
      .nx-gas ha-icon { --mdc-icon-size: 16px; } .nx-gas b { color: var(--sk-ink); } .nx-gas span { margin-left: auto; }
      .nx-bar { position: relative; height: 6px; border-radius: 3px; background: var(--nx-line); overflow: hidden; }
      .nx-bar i { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--sk-ink); }
      .nx-bar.none { background: repeating-linear-gradient(115deg, var(--nx-line) 0 3px, transparent 3px 7px); }
      .nx-car.low .nx-bar i { background: var(--nx-al); } .nx-car.low .nx-gas b { color: var(--nx-al); }

      /* glyphs */
      .nx-glyphs { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); padding: 4px 0; }
      .nx-g { display: flex; flex-direction: column; align-items: center; border: 0; padding: 4px 0; background: none; color: var(--sk-ink); font: inherit; cursor: pointer; min-width: 0; }
      .nx-gc { position: relative; width: 48px; height: 48px; margin-bottom: 7px; border-radius: 50%; display: grid; place-items: center; background: var(--sk-card); }
      .nx-gc ha-icon { --mdc-icon-size: 22px; }
      .nx-gc svg { position: absolute; inset: 0; transform: rotate(-90deg); }
      .nx-gc circle { fill: none; stroke-width: 3; stroke-linecap: round; } .nx-gc .tr { stroke: var(--nx-line); } .nx-gc .fl { stroke: var(--sk-ink); }
      .nx-gc .fl[stroke-dasharray^="0.0 "] { stroke: none; }
      .nx-g.lit .nx-gc { background: var(--sk-lamp); color: #2a1c00; } .nx-g.lit .nx-gc .fl { stroke: #2a1c00; } .nx-g.lit .nx-gc .tr { stroke: #2a1c0033; }
      .nx-g b { font-size: var(--pc-fs-lg); font-weight: 700; } .nx-g small { font-size: var(--pc-fs-sm); color: var(--nx-dim); }

      /* dock + media bar: one piece */
      :host([data-nx]:not([data-sk-w~="tab"])) .sk-foot { gap: 0; }
      :host([data-nx]:not([data-sk-w~="tab"])) .sk-dock { height: 64px; padding: 4px 6px; border: 0; border-radius: 28px; background: var(--sk-card); }
      :host([data-nx]:not([data-sk-w~="tab"])) .sk-lens { display: none; }
      :host([data-nx]) .sk-db { font-size: var(--pc-fs-sm); color: var(--nx-dim); }
      :host([data-nx]) .sk-db ha-icon { --mdc-icon-size: 24px; }
      :host([data-nx]) .sk-db.on { color: var(--sk-ink); }
      :host([data-nx]:not([data-sk-w~="tab"])) .sk-mini:not(:empty) + .sk-fanx ~ .sk-dock, :host([data-nx]:not([data-sk-w~="tab"])) .sk-mini:not(:empty):not(.slim) ~ .sk-dock { border-radius: 0 0 28px 28px; }
      :host([data-nx]:not([data-sk-w~="tab"])) .sk-mini.slim ~ .sk-dock { border-radius: 28px; }
      :host([data-nx]) .sk-mini .nx-mini { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 6px 0 18px; box-sizing: border-box; border: 0; border-radius: 28px 28px 0 0; background: var(--sk-card); box-shadow: inset 0 -1px 0 var(--nx-line); color: var(--sk-ink); }
      .nx-mini > ha-icon { --mdc-icon-size: 20px; flex: none; } .nx-mini > ha-icon:last-child { margin-right: 12px; color: var(--nx-dim); }
      .nx-mt { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
      .nx-mt b { font-size: var(--pc-fs-lg); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .nx-mt small { font-size: var(--pc-fs-md); color: var(--nx-dim); white-space: nowrap; }
      :host([data-nx]) .nx-mini .ps-mb { width: 44px; height: 44px; border: 0; background: none; color: inherit; }

      .nx-mt.st { flex-direction: column; gap: 0; align-items: stretch; } .nx-mt.st b, .nx-mt.st small { line-height: 1.25; overflow: hidden; text-overflow: ellipsis; }
      :host([data-nx]) .sk-mini .nx-mini { min-height: 56px; } :host([data-nx]) .sk-mini .nx-mini + .nx-mini { border-radius: 0; }
      :host([data-nx][data-sk-w~="tab"]:not([data-sk-w~="desk"])) .sk-mini { border-radius: 28px; overflow: hidden; }
      .nx-tvv { flex: none; min-width: 26px; text-align: center; font-style: normal; font-size: var(--pc-fs-lg); font-weight: 700; font-variant-numeric: tabular-nums; } .nx-tvb .ps-mb { flex: none; }
      :host([data-nx]) .nx-tvb { gap: 6px; } :host([data-nx]) .nx-tvb > ha-icon { margin-right: 6px; }

      /* trays */
      :host([data-nx]) .sk-fan { border: 0; border-radius: 28px; background: var(--sk-bg); padding: 12px; gap: 10px; box-shadow: 0 24px 60px rgba(0,0,0,.45); }
      :host([data-nx]) .sk-appfan { padding: 20px 18px 18px; gap: 14px 12px; border-radius: 32px; --hn-ground: var(--sk-bg); --ink: var(--sk-ink); }
      :host([data-nx]) .sk-appfan .hn-c { display: block; padding: 0; border-radius: 26px; color: var(--sk-ink); background: none; }

      /* sheets */
      :host([data-nx]) .ps-sheet { border: 0; border-radius: 28px; background: var(--sk-bg); }
      :host([data-nx]) .ps-sheeth .ps-lbl { font-size: var(--pc-fs-2xl); font-weight: 720; letter-spacing: -.02em; text-transform: none; color: var(--sk-ink); }
      :host([data-nx]) .sk-ltc { border: 0; border-radius: 22px; box-shadow: none; background: var(--sk-card); }
      .nx-needl { display: grid; gap: 8px; }
      .nx-need { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 10px 12px 10px 14px; box-sizing: border-box; border-radius: 20px; background: var(--nx-albg); color: var(--nx-al); }
      .nx-need.bad { background: var(--nx-badbg); color: var(--nx-bad); }
      .nx-ni ha-icon { --mdc-icon-size: 26px; } .nx-nt { flex: 1; min-width: 0; }
      .nx-nt b { display: block; font-size: var(--pc-fs-lg); font-weight: 700; } .nx-nt small { display: block; margin-top: 1px; font-size: var(--pc-fs-md); color: var(--sk-ink); opacity: .75; }
      .nx-do { flex: none; min-height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: currentColor; font: inherit; font-size: var(--pc-fs-md); font-weight: 700; cursor: pointer; color: var(--nx-al); -webkit-text-fill-color: var(--nx-albg); }
      .nx-x { flex: none; width: 44px; height: 44px; margin: 0 -8px; border: 0; background: none; color: inherit; cursor: pointer; } .nx-x ha-icon { --mdc-icon-size: 20px; }
      .nx-need.bad .nx-do { color: var(--nx-bad); -webkit-text-fill-color: var(--nx-badbg); }
      .nx-cap { padding: 10px 6px 0; font-size: var(--pc-fs-md); font-weight: 600; color: var(--nx-dim); }
      .nx-all { display: block; width: 100%; min-height: 44px; border: 0; background: none; color: var(--sk-ink); font: inherit; font-size: var(--pc-fs-md); font-weight: 650; cursor: pointer; }
      .nx-clear { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 34px 0; font-size: var(--pc-fs-xl); } .nx-clear ha-icon { --mdc-icon-size: 40px; color: var(--ps-good); }

      /* the Ledger */
      .nx-ledger { padding: 2px 0; }
      .nx-day { display: grid; grid-template-columns: 52px 26px 34px minmax(0, 1fr) 36px 38px; align-items: center; gap: 8px; min-height: 46px; font-size: var(--pc-fs-lg); font-variant-numeric: tabular-nums; }
      .nx-day + .nx-day { box-shadow: inset 0 1px 0 var(--nx-line); }
      .nx-day > b { font-weight: 600; } .nx-day ha-icon { --mdc-icon-size: 22px; color: var(--sk-ink); }
      .nx-day .lo { color: var(--nx-dim); text-align: right; } .nx-day .hi { font-weight: 700; } .nx-day .pop { color: var(--nx-rain); font-size: var(--pc-fs-md); font-weight: 700; text-align: right; white-space: nowrap; } .nx-day .pop.snow { color: var(--nx-snow); }
      .nx-lt { position: relative; height: 8px; border-radius: 4px; background: var(--nx-line); }
      .nx-lt i { position: absolute; inset: 0; background: linear-gradient(90deg, #46b6d6, #62c98a); }
      .nx-lt.none { background: repeating-linear-gradient(115deg, var(--nx-line) 0 3px, transparent 3px 7px); }
      .nx-lt u { position: absolute; top: -3px; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%; box-sizing: border-box; background: #fff; box-shadow: 0 0 0 3px var(--sk-card), 0 0 0 4px var(--nx-line); }
      :host([data-nx]) .nx-old .sk-ntt small { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }

      /* weather */
      .nx-wnow { display: flex; align-items: center; justify-content: space-between; padding: 0 8px; }
      .nx-wnow b { font-size: var(--pc-fs-5xl); font-weight: 600; letter-spacing: -.05em; line-height: 1; }
      .nx-wnow span { display: flex; align-items: center; gap: 8px; font-size: var(--pc-fs-xl); font-weight: 650; } .nx-wnow ha-icon { --mdc-icon-size: 28px; }
      :host([data-nx]) .sk-wxh .ln { stroke: var(--sk-ink); stroke-width: 2.5; } :host([data-nx]) .sk-wxh .area { fill: none; } :host([data-nx]) .sk-wxh .dot { fill: var(--sk-ink); } :host([data-nx]) .sk-wxh .rn { fill: var(--nx-rain); opacity: .8; } :host([data-nx]) .sk-wxh .tk { stroke: var(--nx-line); }
      .nx-seg { margin-bottom: 8px; } :host([data-nx]) .nx-seg.sk-seg { display: grid; grid-template-columns: 1fr 1fr; width: 100%; }
      .nx-facts { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); padding: 4px 0; }
      .nx-fact { display: flex; flex-direction: column; align-items: center; gap: 3px; } .nx-fact ha-icon { --mdc-icon-size: 24px; color: var(--nx-dim); } .nx-fact b { font-size: var(--pc-fs-xl); font-weight: 700; } .nx-fact small { font-size: var(--pc-fs-sm); color: var(--nx-dim); }
      .nx-lake > * { width: 100%; }

      /* headings everywhere: a word, no coloured tile behind an icon */
      .nx-sh { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 28px; margin-bottom: 10px; } .nx-sh > b { font-size: var(--pc-fs-xl); font-weight: 700; letter-spacing: -.01em; }
      :host([data-nx]) .sk-ico { background: none; box-shadow: none; border: 0; }
      :host([data-nx]) .sk-seg { border: 0; background: var(--sk-card2); }
      :host([data-nx]) .sk-seg button[aria-selected="true"], :host([data-nx]) .sk-seg .on { background: var(--nx-solid); color: var(--nx-onsolid); box-shadow: none; }

      /* ---- the pages behind Home ---- */
      :host([data-nx]) { --nx-tank: #7f9cff; }
      :host([data-nx]) .sk-num, :host([data-nx]) .sk-dialc b, :host([data-nx]) .sk-goalrow .g b, :host([data-nx]) .sk-ntnow b { font-weight: 650; letter-spacing: -.02em; }
      :host([data-nx]) .ps-lbl, :host([data-nx]) .ps-syq, :host([data-nx]) .sk-dialc span { text-transform: none; letter-spacing: 0; }
      .nx-tanks { display: flex; gap: 12px; }
      .nx-tank { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 8px; }
      .nx-tkb { position: relative; width: 100%; height: 118px; border-radius: var(--pc-r-xl); background: var(--sk-card2); overflow: hidden; }
      .nx-tkb i { position: absolute; left: 0; right: 0; bottom: 0; background: var(--c); opacity: .55; }
      .nx-tkb b { position: absolute; left: 0; right: 0; bottom: 10px; text-align: center; font-size: var(--pc-fs-2xl); font-weight: 700; color: var(--sk-ink); }
      .nx-tkb b small { font-size: var(--pc-fs-sm); font-weight: 600; margin-left: 1px; }
      .nx-tkl { font-size: var(--pc-fs-md); font-weight: 600; color: var(--nx-dim); }
      .nx-tank.none .nx-tkb { background: none; border: 1.5px dashed var(--nx-line); }
      .nx-tank.low { --c: var(--nx-al) !important; } .nx-tank.low .nx-tkl { color: var(--nx-al); }
      .nx-go { width: 100%; height: 52px; margin-top: 16px; border: 0; border-radius: var(--pc-r-pill); background: var(--nx-solid); color: var(--nx-onsolid); font: inherit; font-size: var(--pc-fs-lg); font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
      .nx-go ha-icon { --mdc-icon-size: 22px; }
      .nx-acts { display: flex; gap: 8px; margin-top: 8px; }
      .nx-acts button { flex: 1; min-width: 0; height: 44px; border: 0; border-radius: var(--pc-r-pill); background: var(--sk-card2); color: var(--sk-ink); font: inherit; font-size: var(--pc-fs-md); font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; }
      .nx-acts ha-icon { --mdc-icon-size: 18px; color: var(--nx-dim); }
      :host([data-nx]) .nx-ctwo { margin-top: 12px; }
      .nx-folds { margin-top: 6px; }
      :host([data-nx]) .ps-sheet .sk-st3[style="--n:4"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .nx-row { width: 100%; display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 0 18px; border: 0; border-radius: var(--pc-r-2xl); background: var(--sk-card); color: var(--sk-ink); font: inherit; text-align: left; cursor: pointer; }
      .nx-row ha-icon { color: var(--nx-dim); } .nx-row span { flex: 1; font-size: var(--pc-fs-lg); font-weight: 600; } .nx-row b { font-size: var(--pc-fs-lg); font-weight: 700; }
      .nx-row.done { background: var(--nx-albg); color: var(--nx-al); } .nx-row.done ha-icon { color: inherit; }
      :host([data-nx]) .sk-housetiles { display: block; }

      .nx-tbtns { margin-left: auto; display: flex; gap: 10px; }
      .nx-tb { position: relative; width: 48px; height: 48px; border: 0; border-radius: 50%; background: var(--sk-card); color: var(--sk-ink); display: grid; place-items: center; cursor: pointer; }
      .nx-tb.on { background: var(--nx-solid); color: var(--nx-onsolid); }
      .nx-tb i { position: absolute; top: 3px; right: 3px; width: 10px; height: 10px; border-radius: 50%; background: var(--ps-good); border: 2px solid var(--sk-bg); }
      .nx-lists { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
      .nx-ls { position: relative; min-width: 0; } .nx-lists.ed .nx-ls { transition: transform .16s; } .nx-lists.ed .nx-ls.lift { transition: none; z-index: 3; filter: drop-shadow(0 10px 18px rgba(0,0,0,.35)); }
      .nx-list { width: 100%; height: 92px; padding: 11px 12px; border: 0; border-radius: 20px; background: var(--c); color: #10131a; font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: space-between; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
      .nx-list:active { transform: scale(.98); }
      .nx-list ha-icon { --mdc-icon-size: 26px; } .nx-list img { width: 32px; height: 32px; border-radius: 8px; object-fit: cover; pointer-events: none; }
      .nx-list span { font-size: var(--pc-fs-md); font-weight: 700; line-height: 1.12; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
      .nx-lists.ed .nx-list { touch-action: none; box-shadow: inset 0 0 0 2px rgba(16,19,26,.28); }
      .nx-lists.ed .nx-list.add { background: none; box-shadow: none; border: 2px dashed var(--nx-line); color: var(--sk-ink); align-items: center; justify-content: center; }
      .nx-lx { position: absolute; top: -7px; right: -7px; width: 30px; height: 30px; padding: 0; border: 3px solid var(--sk-bg); border-radius: 50%; background: var(--nx-solid); color: var(--nx-onsolid); display: grid; place-items: center; cursor: pointer; } .nx-lx::after { content: ""; position: absolute; inset: -8px; } .nx-lx ha-icon { --mdc-icon-size: 16px; }
      .nx-ldone { grid-column: 1 / -1; padding: 0; text-align: center; min-height: 46px; border: 0; border-radius: var(--pc-r-pill); background: var(--nx-solid); color: var(--nx-onsolid); font: inherit; font-size: var(--pc-fs-md); font-weight: 700; cursor: pointer; }
      .nx-shelfp .ps-miq, .nx-shelfp .ps-note { display: none; } .nx-shelfp .nx-opts .ps-note { display: block; }
      .nx-opts { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; margin-top: 14px; }
      .nx-opt { display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 56px; padding: 6px 10px 6px 6px; border: 0; border-radius: var(--pc-r-lg); background: var(--sk-card2); color: var(--sk-ink); font: inherit; font-size: var(--pc-fs-sm); font-weight: 600; line-height: 1.2; text-align: left; cursor: pointer; }
      .nx-opt img, .nx-opt i { width: 44px; height: 44px; flex: none; border-radius: var(--pc-r-md); object-fit: cover; display: grid; place-items: center; background: var(--sk-card); } .nx-opt span { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
      .nx-tnr { width: 100%; display: flex; align-items: center; gap: 12px; padding: 10px 16px 10px 12px; border: 0; color: var(--sk-ink); font: inherit; text-align: left; cursor: pointer; } .nx-tnr > :first-child { width: 44px; height: 44px; flex: none; } .nx-tnr b { flex: 1; min-width: 0; font-size: var(--pc-fs-md); } .nx-tnr em { font-style: normal; font-weight: 700; color: var(--nx-dim); } .nx-tnr > ha-icon { color: var(--nx-dim); --mdc-icon-size: 18px; }
      .nx-vols { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 8px; }
      .nx-vc { display: flex; flex-direction: column; align-items: center; gap: 8px; min-width: 0; }
      .nx-vb { position: relative; width: 100%; max-width: 50px; height: 200px; padding: 0; border: 0; border-radius: var(--pc-r-lg); background: var(--sk-card2); overflow: hidden; cursor: pointer; font: inherit; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: pan-y; }
      .nx-vb i { position: absolute; left: 0; right: 0; bottom: 0; background: var(--nx-vfill, #56627a); }
      .nx-vb b { position: absolute; left: 0; right: 0; bottom: 9px; font-size: var(--pc-fs-lg); font-weight: 700; color: var(--sk-ink); pointer-events: none; }
      .nx-vc.on .nx-vb i { background: var(--nx-solid); } .nx-vc.on .nx-vb b { color: var(--nx-onsolid); }
      .nx-vc.on .nx-vb[aria-valuenow="0"] b { color: var(--sk-ink); }
      .nx-vc.joined .nx-vb i { background: var(--sk-media); }
      .nx-vc.none .nx-vb { background: none; border: 1.5px dashed var(--nx-line); }
      .nx-vb.grab { box-shadow: 0 0 0 3px var(--nx-solid); }
      .nx-vn { min-height: 30px; padding: 0; border: 0; background: none; color: var(--nx-dim); font: inherit; font-size: var(--pc-fs-sm); font-weight: 600; line-height: 1.2; text-align: center; cursor: pointer; }
      .nx-vc.on .nx-vn { color: var(--sk-ink); font-weight: 700; }
      .nx-vj { width: 34px; height: 34px; padding: 0; border: 0; border-radius: 50%; background: var(--sk-card2); color: var(--nx-dim); display: grid; place-items: center; cursor: pointer; } .nx-vj ha-icon { --mdc-icon-size: 18px; }
      .nx-vj.me { background: none; } .nx-vj[aria-pressed="true"] { background: var(--sk-media); color: #10131a; }
      .nx-now { display: flex; align-items: center; gap: 14px; } .nx-now .sk-art { flex: none; width: 72px; height: 72px; margin: 0; border-radius: var(--pc-r-lg); overflow: hidden; } .nx-now .sk-trk { flex: 1; min-width: 0; margin: 0; }

      .nx-zones .nx-fact.on b { color: var(--sk-ink); }
      .nx-rbtn { border: 0; padding: 0; background: none; color: inherit; font: inherit; text-align: left; min-width: 0; cursor: pointer; }
      .nx-word { display: flex; align-items: center; gap: 14px; padding: 14px 18px; }
      .nx-play { flex: none; width: 48px; height: 48px; border: 0; border-radius: 50%; background: var(--nx-solid); color: var(--nx-onsolid); display: grid; place-items: center; cursor: pointer; } .nx-play:disabled { background: var(--sk-card2); color: var(--nx-dim); cursor: default; }
      .nx-wtxt { flex: 1; display: flex; align-items: baseline; justify-content: space-between; gap: 10px; min-height: 44px; border: 0; padding: 0; background: none; color: var(--sk-ink); font: inherit; align-items: center; cursor: pointer; }
      .nx-wtxt b { font-size: var(--pc-fs-2xl); font-weight: 700; } .nx-wtxt span { font-size: var(--pc-fs-md); font-weight: 600; color: var(--nx-dim); }

      .nx-cts .nx-ct { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; }
      .nx-cts .nx-ct > ha-icon { color: var(--nx-dim); --mdc-icon-size: 20px; } .nx-cts .nm { flex: 1; min-width: 0; font-size: var(--pc-fs-lg); font-weight: 600; } .nx-cts .nm button { font: inherit; }
      .nx-cts .off .nm, .nx-cts .off b { color: var(--nx-dim); }
      .nx-in { padding: 0; margin: 18px 0 0; }
      .nx-fans { margin-top: 14px; } .nx-fan, .nx-nio { width: 100%; display: flex; align-items: center; gap: 12px; min-height: 40px; border: 0; padding: 0; background: none; color: var(--sk-ink); font: inherit; font-size: var(--pc-fs-md); }
      .nx-fan > span:first-child { width: 44px; text-align: left; font-weight: 600; } .nx-fan .nx-bar { flex: 1; } .nx-fan b { width: 58px; text-align: right; font-weight: 600; color: var(--nx-dim); }
      .nx-nio span { flex: 1; font-weight: 600; }

      /* the Internet page */
      .nx-nup .sk-ntsv { margin-left: auto; } :host([data-nx]) .sk-ntap .sk-ico ha-icon { --mdc-icon-size: 26px; }
      .nx-ndays { position: relative; display: flex; gap: 3px; height: 52px; margin-top: 12px; touch-action: pan-y; }
      .nx-ndays i { flex: 1; min-width: 0; border-radius: 3px; background: var(--ps-good); opacity: .85; }
      .nx-ndays i.none { opacity: .4; background: repeating-linear-gradient(135deg, var(--ps-dim) 0 1px, transparent 1px 5px); }
      .nx-ndays i.some { background: var(--ps-warn); opacity: 1; } .nx-ndays i.bad { background: var(--ps-bad); opacity: 1; }
      .nx-ndays .ps-cross { background: var(--ps-text); opacity: .5; }
      .nx-nmini { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px 12px; }
      .nx-nln { grid-column: 1 / -1; display: block; width: 100%; height: 56px; overflow: visible; } .nx-nln polyline { fill: none; stroke: var(--sk-net); stroke-width: 2.25; stroke-linejoin: round; stroke-linecap: round; }
      .nx-nsp .sk-ntbars { height: 64px; margin-top: 12px; gap: 4px; } .nx-nspv { display: flex; align-items: baseline; gap: 12px; } .nx-nspv .sk-ntup { margin: 0; font-size: var(--pc-fs-lg); }
      .nx-npair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: inherit; }
      .nx-non { margin-left: auto; font-size: var(--pc-fs-lg); font-weight: 650; color: var(--ps-dim); font-variant-numeric: tabular-nums; } .nx-non + .sk-ntgo { margin-left: 12px; }

      /* the server's pages */
      .sk-mbar.hot i { background: var(--ps-warn); }
      .nx-ev { display: flex; align-items: center; gap: 12px; min-height: 56px; border-top: 1px solid var(--nx-line); } .nx-evs { margin-top: 10px; }
      .nx-ev > ha-icon { --mdc-icon-size: 20px; color: var(--nx-dim); } .nx-ev .nm { flex: 1; min-width: 0; } .nx-ev .nm b { display: block; font-size: var(--pc-fs-lg); font-weight: 600; }
      .nx-ev .nm small { display: block; margin-top: 1px; font-size: var(--pc-fs-sm); color: var(--nx-dim); } .nx-ev .v { font-size: var(--pc-fs-lg); font-weight: 650; font-variant-numeric: tabular-nums; } .nx-ev .v small { margin-left: 3px; font-size: var(--pc-fs-sm); font-weight: 600; color: var(--nx-dim); }
      .nx-off { padding: 4px 18px; } .nx-fold { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 0; border: 0; background: none; color: var(--sk-ink); font: inherit; font-size: var(--pc-fs-lg); font-weight: 680; text-align: left; cursor: pointer; }
      .nx-fold b { margin-left: auto; font-size: var(--pc-fs-lg); font-weight: 650; } .nx-fold ha-icon { --mdc-icon-size: 22px; color: var(--nx-dim); }
      .nx-pick, .nx-pf { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; } .nx-pick { flex: 1; min-width: 0; display: flex; }
      .nx-pick[aria-pressed="true"] .nx-tkb { box-shadow: 0 0 0 2px var(--sk-card), 0 0 0 4px var(--sk-ink); } .nx-pick[aria-pressed="true"] .nx-tkl { color: var(--sk-ink); }
      .nx-picks { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-top: 16px; }
      .nx-pf { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 60px; border-radius: var(--pc-r-xl); }
      .nx-pf b { font-size: var(--pc-fs-xl); font-weight: 650; font-variant-numeric: tabular-nums; } .nx-pf b small { margin-left: 2px; font-size: var(--pc-fs-sm); font-weight: 600; } .nx-pf span { font-size: var(--pc-fs-sm); font-weight: 600; color: var(--nx-dim); }
      .nx-pf[aria-pressed="true"] { background: var(--nx-solid); color: var(--nx-onsolid); } .nx-pf[aria-pressed="true"] span { color: inherit; opacity: .8; }
      .nx-pgr { margin: 20px 0 18px; } .nx-gv .tm { margin-right: 6px; font-size: var(--pc-fs-md); }
      .nx-gr { position: relative; height: 110px; margin-top: 10px; touch-action: pan-y; } .nx-gr svg { display: block; width: 100%; height: 100%; } .nx-gr .a { fill: var(--ps-cool); opacity: .16; }
      .nx-gr .l { fill: none; stroke: var(--ps-cool); stroke-width: 2; stroke-linejoin: round; vector-effect: non-scaling-stroke; } .nx-gr .ps-cross { background: var(--ps-text); opacity: .5; }
      .nx-gr.none { display: grid; place-items: center; font-size: var(--pc-fs-md); color: var(--nx-dim); }
      .sk-ntd .wh { margin-top: -5px; font-size: var(--pc-fs-sm); color: var(--ps-dim); line-height: 1.2; text-align: center; }
      :host([data-nx]) .sk-ntd .nm { color: var(--sk-ink); font-weight: 600; } :host([data-nx]) .sk-ntd.off .nm { color: var(--ps-dim); }
      .sk-ntgrp.fresh { box-shadow: inset 0 0 0 2px var(--nx-al); } .sk-ntgrp.fresh .sk-hn { color: var(--nx-al); }
      .nx-nall { justify-self: center; align-self: center; min-height: 44px; padding: 0 22px; border: 0; border-radius: 22px; background: var(--sk-card2); color: var(--sk-ink); font: inherit; font-weight: 650; cursor: pointer; }
      .nx-nwide { display: grid; grid-template-columns: minmax(380px, 5fr) minmax(0, 7fr); gap: 16px; align-items: start; }
      .nx-ngrps { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; align-items: start; }
      :host([data-nx]) .nx-ngrps .sk-ntgrid { grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); }
      .nx-ngrps .nx-nall { grid-column: 1 / -1; }

      /* lights: a level is the fill itself, with no outline and no glow */
      :host([data-nx]) .pl-row { background: var(--sk-card2); border: 0; box-shadow: none !important; border-radius: var(--pc-r-xl); }
      :host([data-nx]) .pl-moods { display: grid; grid-template-columns: repeat(auto-fit, minmax(60px, 1fr)); gap: 8px; }
      :host([data-nx]) .pl-mood { min-height: 72px; padding: 0 2px; justify-content: center; align-items: center; min-width: 0; border: 0; border-radius: var(--pc-r-xl); background: var(--sk-card2); color: var(--sk-ink); box-shadow: none; }
      :host([data-nx]) .pl-mood span { font-size: var(--pc-fs-sm); font-weight: 600; text-transform: none; letter-spacing: 0; }
      :host([data-nx]) .pl-mood.on { background: var(--sk-lamp); color: #1a1204; }
      :host([data-nx]) .pl-t1 { font-size: var(--pc-fs-lg); font-weight: 650; } :host([data-nx]) .pl-t2 { font-size: var(--pc-fs-sm); }
      :host([data-nx]) .pl-row.na { opacity: 1; background: none; border: 1.5px dashed var(--nx-line); } :host([data-nx]) .pl-row.na .pl-t1, :host([data-nx]) .pl-row.na .pl-t2 { color: var(--nx-dim); }

      /* nothing on a card is boxed a second time */
      :host([data-nx]) .sk-ctile, :host([data-nx]) .sk-vacfold, :host([data-nx]) .ps-sycard, :host([data-nx]) .sk-bigbtn, :host([data-nx]) .ps-chip, :host([data-nx]) .sk-subtabs, :host([data-nx]) .sk-subtabs button, :host([data-nx]) .sk-sched > * { border-color: transparent; box-shadow: none; }
      :host([data-nx]) .sk-subtabs button { text-transform: none; }
      :host([data-nx]) .sk-remotecard .hint, :host([data-nx]) .ps-syhint { display: none; }
      :host([data-nx]) .sk-view:not([data-v="home"]) > .sk-stack > .sk-ttl:first-child { padding-right: 0; align-items: center; }
      .nx-vb b { text-align: center; } .nx-vn { font-size: var(--pc-fs-xs); letter-spacing: -.02em; }
      .nx-roomcard .nx-rooms { padding: 0; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
      .nx-rbtn .nx-room { height: 100%; }
      .sk-card.nx-facts:not(.nx-in) { padding: 16px 8px; }
      .nx-fact > span { font-size: var(--pc-fs-md); font-weight: 600; color: var(--nx-dim); }
      :host([data-nx]) .ps-sstrip, :host([data-nx]) .nx-sys .ps-sycard { background: none; border: 0; padding: 0; box-shadow: none; }
      :host([data-nx]) .nx-sys .ps-lbl { font-size: var(--pc-fs-lg); font-weight: 650; color: var(--sk-ink); }
      :host([data-nx]) .ps-smini i { background: var(--ps-heat); }
      :host([data-nx]) .sk-wave polygon { display: none; }
      :host([data-nx]) .sk-jwn b { font-weight: 650; } :host([data-nx]) .sk-jwn span { font-size: var(--pc-fs-md); }
      :host([data-nx]) .ps-sygraph + .ps-sysub { display: none; }
      :host([data-nx]) .sk-shares { gap: 6px; }
      /* Every numeral is bold in the new look; the old hairlines are gone. */
      :host([data-nx]) :is(.ps-stat h2, .ps-rv b, .ps-goal b, .ps-vv, .ps-sbt b, .ps-sstep b, .ps-wxbig, .sk-bnum, .sk-tn, .sk-tn sup, .sk-vnum b, .sk-sitring b, .sk-tv b, .sk-num, .sk-dialc b, .sk-dialc.big b, .sk-goalrow .g b, .sk-room .sk-rv, .sk-vring b, .sk-tankw .tl b, .sk-ovring b, .sk-jltimer, .sk-ntnow b, .sk-ntap b) { font-weight: 700; }
      :host([data-nx]) .ps-sl2, :host([data-nx]) .ps-sfoot, :host([data-nx]) .ps-sheet .ps-note { display: none; }
      :host([data-nx]) .ps-skbox, :host([data-nx]) .ps-schedbox { background: none; border: 0; padding: 0; }
      :host([data-nx]) .nx-tanks { margin-top: 12px; }
      :host([data-nx]) .sk-shellpage .ps-sycard { background: none; border: 0; padding: 0; } :host([data-nx]) .sk-shellpage .ps-sysub { display: none; }
      /* A sub-page keeps its way back, as one round chevron where the menu was. */
      :host([data-nx]:not([data-sk-w~="tab"])) .sk-back { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 6px 0 -60px 50px; padding: 0; line-height: 0; border-radius: 22px; background: var(--sk-card); font-size: 0; gap: 0; color: var(--sk-ink); position: relative; z-index: 2; align-self: flex-start; }
      :host([data-nx]:not([data-sk-w~="tab"])) .sk-back ha-icon { --mdc-icon-size: 24px; display: block; line-height: 0; } :host([data-nx]:not([data-sk-w~="tab"])) .sk-back .ps-ico { width: 24px; height: 24px; }
      :host([data-nx]:not([data-sk-w~="tab"])) .sk-back + .sk-ttl { margin-left: 104px; min-height: 50px; align-items: center; }

      /* ================= the desk: one screen, nothing to scroll ========= */
      :host([data-nx][data-sk-w~="desk"]) { --sk-railw: 120px; --sk-gut: 16px; --sk-maxw: 1560px; --sk-dbh: clamp(44px, calc((100dvh - 96px) / 12), 66px); }
      :host([data-nx][data-sk-w~="desk"]) .sk-foot { padding: 16px; justify-content: center; } :host([data-nx][data-sk-w~="desk"]) .sk-foot::before { inset: 16px; border: 0; background: var(--sk-card); box-shadow: none; }
      :host([data-nx][data-sk-w~="desk"]) .sk-brand, :host([data-nx][data-sk-w~="desk"]) .sk-foot .sk-mini, :host([data-nx][data-sk-w~="desk"]) .sk-rlbl, :host([data-nx][data-sk-w~="desk"]) .sk-dv { display: none; }
      :host([data-nx][data-sk-w~="desk"]) .sk-dock { padding: 0 8px; } :host([data-nx][data-sk-w~="desk"]) .sk-rapps:not(:empty) { padding: 0 8px; } :host([data-nx][data-sk-w~="desk"]) .sk-rapps::before { margin: 8px 20px; }
      :host([data-nx][data-sk-w~="desk"]) .sk-lens { top: 0; left: 8px; right: 8px; border-radius: 20px; background: var(--sk-card2); box-shadow: none; border: 0; }
      :host([data-nx][data-sk-w~="desk"]) .sk-db { flex-direction: column; justify-content: center; align-items: center; gap: 4px; padding: 0; height: var(--sk-dbh); font-size: var(--pc-fs-sm); font-weight: 600; border-radius: 20px; }
      :host([data-nx][data-sk-w~="desk"]) .sk-db > span:not(.sk-dv) { font-size: var(--pc-fs-sm); flex: none; text-align: center; white-space: nowrap; }
      :host([data-nx][data-sk-w~="desk"]) .sk-db ha-icon { --mdc-icon-size: 24px; } :host([data-nx][data-sk-w~="desk"]) .sk-rapp ha-icon { color: inherit; }
      :host([data-nx][data-sk-w~="desk"]) .sk-barrow { padding: 0 16px; }

      :host([data-nx][data-sk-w~="desk"]) .sk-view[data-v="home"].on { padding: 0; margin-top: 0; display: flex; flex-direction: column; height: calc(100dvh - var(--sk-barh)); box-sizing: border-box; }
      :host([data-nx][data-sk-w~="desk"]) .sk-view[data-v="home"].on > :not(.sk-hero) { flex-shrink: 0; }
      :host([data-nx][data-sk-w~="desk"]) .sk-hero { flex: 0 1 auto; min-height: 192px; height: clamp(250px, 37dvh, 420px); margin-left: -120px; padding-left: 120px; box-sizing: border-box; }
      :host([data-nx][data-sk-w~="desk"]) .nx-hero.sk-heroin { display: block; position: relative; height: 100%; padding: 0 16px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-htop { min-height: 64px; padding: 0 0 0 16px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-tn { font-size: clamp(96px, 15dvh, 136px); }
      :host([data-nx][data-sk-w~="desk"]) .nx-temp { padding-left: 14px; } :host([data-nx][data-sk-w~="desk"]) .nx-range { display: none; }
      :host([data-nx][data-sk-w~="desk"]) .nx-week { position: absolute; top: -52px; right: 212px; width: min(43%, 540px); display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); padding: 0; border: 0; background: none; color: var(--si); font: inherit; cursor: pointer; }
      .nx-wd { display: flex; flex-direction: column; align-items: center; } .nx-wb { position: relative; width: 100%; height: 106px; }
      .nx-wb b, .nx-wb em { position: absolute; left: 0; right: 0; text-align: center; font-size: var(--pc-fs-lg); font-weight: 650; font-style: normal; line-height: 20px; font-variant-numeric: tabular-nums; }
      .nx-wb i { position: absolute; left: 50%; width: 12px; margin-left: -6px; border-radius: 6px; background: linear-gradient(0deg, #45b7d8, #5fcf80); }
      .nx-wb u { position: absolute; left: 0; width: 12px; height: 12px; margin-bottom: -6px; border-radius: 6px; background: #fff; box-shadow: 0 0 0 2.5px #101827; }
      .nx-wd strong { font-size: var(--pc-fs-lg); font-weight: 650; line-height: 20px; margin-top: 4px; } .nx-wd small { height: 18px; font-size: var(--pc-fs-md); font-weight: 650; color: var(--si2); }

      :host([data-nx][data-sk-w~="desk"]) .sk-homecards { flex: 1; width: 100%; box-sizing: border-box; max-width: none; margin: 4px 0 0; padding: 0 16px 16px; gap: 12px 16px; grid-template-columns: minmax(0, 1.37fr) minmax(0, 1fr); grid-template-rows: auto minmax(300px, 1fr) auto; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > .nx-top { grid-column: 1 / -1; grid-row: 1; order: 0; display: flex; gap: 16px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-strip { flex: 1; min-height: 64px; padding: 0 12px; } :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-si { flex-direction: row; justify-content: center; gap: 12px; } :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-si b { font-size: var(--pc-fs-lg); } :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-si ha-icon { --mdc-icon-size: 26px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-mini { flex: 0 0 344px; min-width: 0; display: flex; align-items: center; gap: 14px; height: 64px; padding: 0 8px 0 22px; box-sizing: border-box; border: 0; border-radius: 24px; background: var(--sk-card); box-shadow: none; cursor: pointer; }
      :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-mini:only-child { flex: 1; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-baby { grid-column: 1; grid-row: 2; } :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim { grid-column: 2; grid-row: 2; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-truck { grid-column: 1; grid-row: 3; } :host([data-nx][data-sk-w~="desk"]) .sk-homecards > .nx-glyphs { grid-column: 2; grid-row: 3; align-self: center; }
      :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jwkp { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; margin-top: 10px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jwkp > div { border: 0; border-radius: 20px; background: var(--sk-card2); padding: 10px 14px; display: flex; flex-direction: column; justify-content: center; min-width: 0; }
      :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jnr.ax, :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jngrid { display: none; } :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jnaps { display: grid; gap: 3px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-clim .nx-rooms { flex: 1; grid-auto-rows: minmax(0, 1fr); } :host([data-nx][data-sk-w~="desk"]) .nx-clim .nx-room { grid-template-rows: auto minmax(0, 1fr); padding: 12px 14px 8px; } :host([data-nx][data-sk-w~="desk"]) .nx-room .nx-spk { height: 100%; min-height: 34px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-carg { height: 124px; } :host([data-nx][data-sk-w~="desk"]) .nx-car { display: grid; grid-template-columns: 150px minmax(0, 1fr); grid-template-rows: 1fr auto auto; column-gap: 18px; align-items: end; padding: 14px 20px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-car .sk-vart { grid-row: 1 / -1; align-self: center; } :host([data-nx][data-sk-w~="desk"]) .nx-car .nx-odo { align-self: center; }

      :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-nows { display: flex; flex: none; gap: 16px; } :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-hap { min-height: 64px; height: 64px; padding: 8px 20px 8px 10px; max-width: 260px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-lkm { left: 140px; bottom: 20px; }
      @media (max-height: 780px) { :host([data-nx][data-sk-w~="desk"]) .nx-lkm { left: 330px; bottom: 14px; } }
      /* the desk's Climate: dial beside goal and plan, rooms under both */
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim { display: grid; grid-template-columns: 124px minmax(0, 1fr); grid-template-rows: auto 60px 52px minmax(0, 1fr); column-gap: 24px; align-items: center; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .sk-hd, :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .nx-rooms { grid-column: 1 / 3; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .nx-rooms { align-self: stretch; margin-top: 8px; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .sk-climrow { display: contents; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .sk-dialsm { grid-column: 1; grid-row: 2 / 4; margin: 0; width: 118px; height: 112px; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .sk-goalrow { grid-column: 2; grid-row: 2; margin: 0; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .sk-hstrip { grid-column: 2; grid-row: 3; margin: 0; padding: 0; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .ps-hold { position: absolute; right: 48px; top: 14px; margin: 0; padding: 6px 12px; width: auto; left: auto; }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .sk-dialc b { font-size: var(--pc-fs-xl); }
      :host([data-nx][data-sk-w~="desk"]) .sk-homecards > #sk-c-clim .sk-dialsm { width: 124px; height: 118px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-top.busy .nx-strip { flex: none; width: auto; padding: 0 20px; gap: 18px; } :host([data-nx][data-sk-w~="desk"]) .nx-top.busy .nx-si b { display: none; }
      :host([data-nx][data-sk-w~="desk"]) .nx-top.busy .nx-mini.nx-tvb { flex: 0 0 336px; padding-left: 18px; gap: 0; } :host([data-nx][data-sk-w~="desk"]) .nx-top.busy .nx-tvb > ha-icon { display: none; } :host([data-nx][data-sk-w~="tab"]) .nx-nows[style*="--n:3"] .nx-nn { display: none; }
      :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-nows[style*="--n:3"] .nx-hap { padding-right: 16px; } :host([data-nx][data-sk-w~="desk"]) .nx-top .nx-nows[style*="--n:3"] .nx-nn { display: none; }
      :host([data-nx][data-sk-w~="desk"]) .nx-top.busy .nx-mini { flex: 1 1 0; }
      /* the other pages, at the desk */
      :host([data-nx][data-sk-w~="desk"]) .sk-view:not([data-v="home"]) { padding-bottom: 24px; } :host([data-nx][data-sk-w~="desk"]) .sk-view:not([data-v="home"]) > .sk-stack { gap: 12px; }
      :host([data-nx][data-sk-w~="desk"]) .sk-cols { gap: 12px 16px; } :host([data-nx][data-sk-w~="desk"]) .sk-col { gap: 12px; } :host([data-nx][data-sk-w~="desk"]) .sk-ttl { min-height: 56px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-baby { padding-bottom: 14px; } :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-railbox { margin-top: 4px; } :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-big { margin-top: 0; }
      :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jwkp > div { padding: 6px 14px; cursor: pointer; } :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jnr { min-height: 0; height: 15px; } :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jbars { height: 116px; min-height: 0; align-items: flex-end; } :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-javg { display: none; } :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jbar .w { display: none; }
      :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jnt { height: 9px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-room { min-height: 0; } :host([data-nx][data-sk-w~="desk"]) .nx-room .nx-spk { min-height: 0; height: 100%; }
      :host([data-nx][data-sk-w~="desk"]) .nx-carg { height: 116px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-railbox { margin: -4px 0 0; }
      :host([data-nx][data-sk-w~="desk"]) .sk-mediacols > .sk-col:last-child { display: flex; flex-direction: column; height: calc(100dvh - 94px); min-height: 640px; }
      :host([data-nx][data-sk-w~="desk"]) .sk-mediacols > .sk-col:last-child > * { flex: none; } :host([data-nx][data-sk-w~="desk"]) .sk-mediacols > .sk-col:last-child > :last-child { flex: 1 1 0; min-height: 0; overflow-y: auto; }
      .nx-bell { flex: none; width: 64px; height: 64px; margin-left: auto; border: 0; border-radius: 24px; background: var(--sk-card); color: var(--nx-dim); display: grid; place-items: center; cursor: pointer; }
      :host([data-nx][data-sk-w~="desk"]) .sk-mediacols .nx-list { height: 78px; }
      :host([data-nx][data-sk-w~="desk"]) .nx-roomcard .nx-rooms { grid-template-columns: repeat(5, minmax(0, 1fr)); }
      /* A popup covers the dimmed dock instead of stopping above it. */
      :host([data-nx]:not([data-sk-w~="tab"])) .ps-sheet, :host([data-nx]:not([data-sk-w~="tab"])) .ps-sheet.tall { --ps-sheetbot: calc(14px + env(safe-area-inset-bottom, 0px)); max-height: min(84dvh, calc(var(--ps-sheettop) - 24px)); }
      :host([data-nx][data-sk-theme="light"]) .nx-vb { --nx-vfill: #b3bed2; }
      :host([data-nx]) .ps-skbox:has(> .ps-sgrid) { display: none; }
      :host([data-nx]) .ps-syn { display: flex; align-items: center; gap: 14px; min-height: 48px; padding: 0; border-top: 1px solid var(--nx-line); }
      :host([data-nx]) .ps-syn:first-child { border-top: 0; }
      :host([data-nx]) .ps-syn ha-icon { --mdc-icon-size: 20px; color: var(--nx-dim); } :host([data-nx]) .ps-syn ha-icon.warn { color: var(--nx-al); } :host([data-nx]) .ps-syn ha-icon.bad { color: var(--nx-bad); }
      :host([data-nx]) .ps-synt { font-size: var(--pc-fs-lg); font-weight: 600; color: var(--sk-ink); }
      :host([data-nx]) .pg-alerts > .sk-card { max-width: 760px; }
      :host([data-nx][data-sk-w~="desk"]) .pg-docker > .nx-cts { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 40px; }
      :host([data-nx][data-sk-w~="desk"]) .pg-docker > .nx-facts { grid-column: 1 / -1; }
      :host([data-nx]) .pg-docker > .nx-needl, :host([data-nx]) .pg-docker > .nx-cts, :host([data-nx]) .pg-docker .sk-hd, :host([data-nx]) .pg-docker .nx-fold { grid-column: 1 / -1; }
      :host([data-nx]) .pg-alerts > .nx-needl { max-width: 760px; } :host([data-nx][data-sk-w~="desk"]) .nx-gr { height: 200px; }
      @media (max-height: 860px) {
        :host([data-nx][data-sk-w~="desk"]) .sk-hero { height: clamp(192px, calc(100dvh - 590px), 318px); }
        :host([data-nx][data-sk-w~="desk"]) .nx-tn { font-size: var(--pc-fs-6xl); }
        :host([data-nx][data-sk-w~="desk"]) .sk-hero .sk-st { display: none; } :host([data-nx][data-sk-w~="desk"]) .pl-row, :host([data-nx][data-sk-w~="desk"]) .pl-face { height: 46px; min-height: 0; }
        :host([data-nx][data-sk-w~="desk"]) .nx-tkb { height: 72px; } :host([data-nx][data-sk-w~="desk"]) .sk-ttl { min-height: 44px; }
      }
      /* A big monitor: Baby's two charts grow into their boxes. */
      @media (min-height: 1000px) {
        :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jnr { height: 28px; }
        :host([data-nx][data-sk-w~="desk"]) .nx-baby .sk-jbars { --jb: 2.2; height: 214px; }
      }
      /* A short laptop window: Rooms and Parts share a row while both are shut, so House fits without a scroll. */
      :host([data-nx][data-sk-w~="desk"]) .sk-calcol { min-height: max(260px, calc(100vh - 470px)); }
      :host([data-nx][data-sk-w~="desk"]) .sk-calpage { min-height: calc(100vh - 90px); }
      :host([data-nx][data-sk-w~="desk"]) #sk-sys .nx-facts { align-self: stretch; height: auto; align-items: center; align-content: center; }
      :host([data-nx][data-sk-w~="desk"]) #sk-sys .nx-facts .nx-fact b { font-size: var(--pc-fs-3xl); font-weight: 600; }
      :host([data-nx][data-sk-w~="desk"]) #sk-sys .nx-tkb { height: 150px; }
      @media (max-height: 800px) {
        :host([data-nx][data-sk-w~="desk"]) .sk-view:not([data-v="home"]) { padding-bottom: 14px; }
        :host([data-nx][data-sk-w~="desk"]) .sk-mediacols > .sk-col:last-child { height: calc(100dvh - 86px); min-height: 0; }
        :host([data-nx][data-sk-w~="desk"]) .nx-fans { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 32px; }
        :host([data-nx][data-sk-w~="desk"]) .nx-folds { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 8px; }
        :host([data-nx][data-sk-w~="desk"]) .nx-folds > :first-child, :host([data-nx][data-sk-w~="desk"]) .nx-folds > .open { grid-column: 1 / -1; }
        :host([data-nx][data-sk-w~="desk"]) .sk-housecols .nx-tkb { height: 56px; } :host([data-nx][data-sk-w~="desk"]) .sk-housecols .nx-go { height: 44px; margin-top: 10px; }
      }
`;
