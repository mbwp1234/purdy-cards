/* purdy-weather-card — styles. A template literal: no backticks in here. */
const WX_CSS = `
  :host { ${PC_TOKENS} }
  :host { display: block; --wx-hero: 104px; font-family: -apple-system, BlinkMacSystemFont, "Inter", "Roboto", system-ui, sans-serif; -webkit-tap-highlight-color: transparent; }
  * { box-sizing: border-box; }
  button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; text-align: inherit; }
  button:focus-visible, input:focus-visible { outline: 2px solid var(--on); outline-offset: 2px; }
  .w { position: relative; isolation: isolate; min-height: 100vh; min-height: 100dvh; color: var(--tx);
       padding: calc(env(safe-area-inset-top) + 12px) 16px calc(var(--house-b, 96px) + 20px) calc(var(--house-l, 0px) + 16px);
       display: flex; flex-direction: column; gap: 12px; font-variant-numeric: tabular-nums; }
  .light { --tx: #13233a; --dim: #50617a; --card: rgba(255,255,255,.82); --edge: rgba(19,35,58,.07); --fill: rgba(19,35,58,.07); --track: rgba(19,35,58,.12); --on: #1c6fe0; --wx-rain: #2f80ed; --wx-snow: #4aa6e0; --wx-snowt: #1f78b0; --warn: #b45f06; --sh: 0 1px 2px rgba(19,45,80,.06), 0 10px 26px rgba(19,45,80,.08); --night: rgba(30,50,110,.07); --solid: #fff; }
  .dark { --tx: #f1f5fb; --dim: #a5b3c7; --card: rgba(28,38,56,.72); --edge: rgba(255,255,255,.07); --fill: rgba(255,255,255,.08); --track: rgba(255,255,255,.13); --on: #6fb0ff; --wx-rain: #5aa6ff; --wx-snow: #8fd0ff; --wx-snowt: #8fd0ff; --warn: #ffb454; --sh: none; --night: rgba(0,0,0,.2); --solid: #1a2436; }
  .w { --ps-cool: var(--wx-rain); --ps-track: var(--track); --ps-dim: var(--dim); --ps-text: var(--tx); --ps-warn: var(--warn); --sk-card: var(--solid); --sk-card2: var(--fill); --sk-shadow: none; --ps-font: inherit; }

  .sky { position: fixed; inset: 0; z-index: -1; overflow: hidden; background: linear-gradient(180deg, var(--a), var(--b) 46%, var(--c)); }
  .light.is-day { --a: #8fc7f7; --b: #d3e9fb; --c: #eef3f8; }
  .light.is-night { --a: #a9b6e6; --b: #d5dcf3; --c: #eef1f8; }
  .light.k-cloud, .light.k-fog { --a: #b3c4d6; --b: #dbe4ec; --c: #eff3f7; }
  .light.k-rain, .light.k-drizzle, .light.k-storm { --a: #93abc4; --b: #cbd8e5; --c: #ebf0f5; }
  .light.k-snow { --a: #c6d8ea; --b: #e6eef6; --c: #f4f7fa; }
  .dark.is-day { --a: #1d4e80; --b: #17324f; --c: #0f1826; }
  .dark.is-night { --a: #17204a; --b: #111a35; --c: #0b111f; }
  .dark.k-cloud, .dark.k-fog { --a: #2b3a4d; --b: #1b2635; --c: #0e1520; }
  .dark.k-rain, .dark.k-drizzle, .dark.k-storm { --a: #22364c; --b: #162334; --c: #0c1420; }
  .dark.k-snow { --a: #34475d; --b: #202d3e; --c: #101824; }
  .sky i { position: absolute; }
  .st { width: var(--s); height: var(--s); border-radius: 50%; background: #fff; opacity: .7; animation: tw 5s ease-in-out var(--d) infinite; }
  .light .st { opacity: .8; }
  .dr { top: -8%; width: 1.5px; height: 46px; background: linear-gradient(transparent, currentColor); color: #7fb2e8; opacity: .4; transform: rotate(9deg); animation: fall var(--u) linear var(--d) infinite; }
  .fl { top: -3%; width: 6px; height: 6px; border-radius: 50%; background: #fff; opacity: .8; animation: drift calc(var(--u) * 11) linear calc(var(--d) * -4) infinite; }
  @keyframes tw { 50% { opacity: .15; } }
  @keyframes fall { to { transform: rotate(9deg) translateY(112vh); } }
  @keyframes drift { to { transform: translate(40px, 106vh); } }

  .wg { width: 28px; height: 28px; overflow: visible; flex: none; }
  .wg-sun circle { fill: #ffb52e; } .wg-sun path { stroke: #ffb52e; stroke-width: 4; stroke-linecap: round; }
  .wg-moon { fill: #f3cf6b; } .light .wg-moon { fill: #7e8fd6; }
  .wg-cl { fill: #fff; } .wg-cl.bk { fill: #cfdae8; } .wg-cl.dk { fill: #d8e2ee; }
  .light .wg-cl { fill: #8da2bb; } .light .wg-cl.bk { fill: #b6c5d6; } .light .wg-cl.dk { fill: #7289a5; }
  .wg-rain path { stroke: var(--wx-rain); stroke-width: 4.500; stroke-linecap: round; }
  .wg-fog path { stroke: var(--dim); stroke-width: 4; stroke-linecap: round; }
  .wg-snow circle { fill: #7cc4f5; } .wg-bolt { fill: #ffb52e; }
  .wa { width: 32px; height: 32px; flex: none; }
  .ic { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }

  .card { background: var(--card); border: 1px solid var(--edge); border-radius: 24px; box-shadow: var(--sh); padding: 14px; min-width: 0; -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }
  .sk { animation: tw 1.8s infinite; }
  .gone { display: flex; justify-content: space-between; align-items: center; font-size: var(--pc-fs-xl); } .gone button { color: var(--on); font-weight: 700; padding: 10px; }

  .one { display: flex; min-height: 42px; flex: none; padding-left: 6px; position: relative; z-index: 3; }
  .nm { display: flex; align-items: center; gap: 5px; min-height: 42px; min-width: 0; font-size: var(--pc-fs-2xl); font-weight: 700; line-height: 1.15; color: var(--tx); text-align: left; position: relative; }
  .nm::after { content: ""; position: absolute; inset: -4px -12px; } .nm .ic { color: var(--dim); stroke-width: 2.600; }

  .hero { position: relative; display: grid; grid-template-columns: 1fr auto; align-items: center; padding: 6px 6px 4px; }
  .big { font-size: var(--wx-hero); line-height: .9; font-weight: 700; letter-spacing: -.055em; display: block; margin-left: -4px; }
  .big sup { font-size: .42em; vertical-align: top; position: relative; top: .08em; font-weight: 600; letter-spacing: 0; }
  .hs { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; font-size: var(--pc-fs-xl); margin-top: 8px; } .hs span { font-size: var(--pc-fs-lg); color: var(--dim); font-weight: 600; }
  .hs .old { color: var(--warn); }
  .hh { display: flex; gap: 4px; align-items: center; font-size: var(--pc-fs-lg); font-weight: 700; margin-top: 4px; } .hh i { font-style: normal; font-size: var(--pc-fs-xs); } .hh i + i, .hh i:nth-of-type(2) { margin-left: 8px; }
  .hg { width: 142px; height: 142px; filter: drop-shadow(0 12px 20px rgba(20,50,90,.18)); }
  .hp { grid-column: 1 / -1; display: flex; gap: 8px; margin-top: 14px; }
  .pill { display: flex; align-items: center; gap: 6px; height: 48px; padding: 0 16px 0 10px; border-radius: var(--pc-r-pill); background: var(--card); border: 1px solid var(--edge); font-size: var(--pc-fs-lg); white-space: nowrap; }
  .pill.wr { padding: 0 12px; } .pill span { font-weight: 700; color: var(--wx-rain); }
  .alrt { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 8px 16px; border-radius: 18px; background: #ffb52e; color: #3a2400; font-size: var(--pc-fs-lg); width: 100%; } .alrt span { margin-left: auto; font-weight: 600; white-space: nowrap; }

  .seg { display: flex; background: var(--fill); border-radius: 13px; padding: 3px; margin-bottom: 10px; }
  .seg button { flex: 1 1 auto; text-align: center; height: 34px; border-radius: 10px; font-size: var(--pc-fs-md); font-weight: 600; color: var(--dim); position: relative; }
  .seg button::after { content: ""; position: absolute; inset: -7px 0; }
  .seg button[aria-selected=true] { background: var(--solid); color: var(--tx); font-weight: 700; box-shadow: 0 1px 4px rgba(10,30,60,.16); }
  .dark .seg button[aria-selected=true] { background: rgba(255,255,255,.16); box-shadow: none; }

  .pl { position: relative; user-select: none; -webkit-user-select: none; }
  .pg { position: relative; height: 30px; } .pg i { position: absolute; transform: translateX(-50%); } .pg .wg { width: 26px; height: 26px; } .pg .ar { width: 18px; height: 18px; margin-top: 5px; fill: var(--dim); }
  .pb { position: relative; height: var(--ph); touch-action: pan-y; cursor: crosshair; margin: 14px 0 6px; }
  .pb svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .pb path { vector-effect: non-scaling-stroke; } .pb .ln, .pb .md { fill: none; } .pb .ln { stroke-width: 3.500; stroke-linejoin: round; stroke-linecap: round; }
  .pb .bd { opacity: .28; } .pb .nt { fill: var(--night); } .pb .md { stroke: var(--track); stroke-width: 1; stroke-dasharray: 2 4; }
  .pb .rb { fill: var(--wx-rain); } .pb .sb { fill: #8fd0ff; } .light .pb .sb { fill: #62b4ee; }
  .pb .wd { stroke: #17a398; } .pb .gs { fill: #17a398; opacity: .22; } .pb .hu { stroke: #4d8ff0; } .pb .hf { fill: #4d8ff0; opacity: .16; }
  .tg { position: absolute; transform: translate(-50%, -100%); font-size: var(--pc-fs-lg); font-weight: 700; line-height: 1.1; pointer-events: none; white-space: nowrap; } .tg.dn { transform: translate(-50%, 0); color: var(--dim); } .tg small { font-size: var(--pc-fs-xs); }
  .none { position: absolute; inset: 0; display: grid; place-items: center; font-size: var(--pc-fs-xl); font-weight: 700; color: var(--dim); }
  .pld { padding-top: 14px; } .pdb, .pda { display: grid; grid-template-columns: repeat(var(--n), 1fr); gap: 6px; text-align: center; } .pdb { height: calc(var(--ph) + 30px); margin-bottom: 6px; }
  .pdb span { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 4px; min-width: 0; height: 100%; color: var(--dim); } .pdb i { flex: none; width: 100%; border-radius: 5px; background: var(--wx-rain); } .pdb .z { background: var(--track); } .pdb b { font-size: var(--pc-fs-lg); line-height: 1.1; color: var(--tx); }
  .pda { height: 16px; font-size: var(--pc-fs-sm); font-weight: 600; color: var(--dim); } .pda :first-child { color: var(--tx); font-weight: 700; }
  .cr { position: absolute; top: -4px; bottom: 0; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--tx); opacity: .6; pointer-events: none; }
  .pa { position: relative; height: 16px; } .pa i { position: absolute; transform: translateX(-50%); font-style: normal; font-size: var(--pc-fs-sm); font-weight: 600; color: var(--dim); white-space: nowrap; } .pa .d { color: var(--tx); font-weight: 700; }
  .rd { position: absolute; top: -6px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; align-items: baseline; padding: 8px 14px; border-radius: var(--pc-r-pill); background: var(--tx); color: var(--solid); font-size: var(--pc-fs-md); font-weight: 600; white-space: nowrap; pointer-events: none; z-index: 3; } .rd b { font-size: var(--pc-fs-xl); } .rd[hidden], .cr[hidden] { display: none; }

  .tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .tl { display: grid; grid-template-rows: 74px auto auto; justify-items: center; align-content: center; gap: 1px; padding: 12px 8px; text-align: center; width: 100%; }
  .tl.flat { border: 1px solid transparent; min-width: 0; }
  .tl .tn { display: flex; align-items: baseline; gap: 3px; margin-top: 4px; } .tn b { font-size: 28px; letter-spacing: -.03em; line-height: 1.1; } .tn small { font-size: var(--pc-fs-md); font-weight: 600; color: var(--dim); }
  .tk { font-size: var(--pc-fs-md); font-weight: 600; color: var(--dim); white-space: nowrap; }
  .dg { width: 78px; height: 78px; } .dg circle, .dg path { fill: none; } .dg .tr { stroke: var(--track); } .dg .tr, .dg .vl { stroke-width: 10; stroke-linecap: round; transform: rotate(135deg); transform-origin: 50px 52px; }
  .cmp .tck path { stroke: var(--dim); stroke-width: 2; opacity: .55; } .cmp text { font-size: 13px; font-weight: 700; text-anchor: middle; fill: var(--dim); } .cmp .ndl { fill: #17a398; } .cmp .tl2 { stroke: #17a398; stroke-width: 5; stroke-linecap: round; }
  .dg .tr2 { fill: var(--track); } .hw { fill: #4d8ff0; }
  .dg .arc { stroke: var(--track); stroke-width: 5; stroke-dasharray: 1 9; stroke-linecap: round; } .dg .hz { stroke: var(--track); stroke-width: 3; stroke-linecap: round; } .dg .sd { fill: #ffb52e; } .dg .mb { fill: var(--track); } .dg .ml { fill: #f3cf6b; } .light .dg .ml { fill: #7e8fd6; }
  .rn { display: flex; align-items: flex-end; gap: 3px; height: 58px; width: 100%; max-width: 150px; align-self: end; padding: 0 6px; } .rn i { flex: 1; border-radius: 3px; background: var(--wx-rain); min-height: 3px; } .rn i.f { opacity: .38; } .rn i.na { height: 3px; background: repeating-linear-gradient(90deg, var(--dim) 0 2px, transparent 2px 4px); } .rn u { width: 1.500px; height: 100%; background: var(--dim); opacity: .5; margin: 0 2px; }

  .rows { padding: 6px 14px; display: flex; flex-direction: column; }
  .dy { display: grid; grid-template-columns: 46px 30px 44px 30px 1fr 32px; align-items: center; gap: 6px; min-height: 48px; font-size: var(--pc-fs-lg); width: 100%; }
  .dy + .dy, .dm + .dy { border-top: 1px solid var(--edge); }
  .dy em { font-style: normal; font-weight: 700; color: var(--wx-rain); font-size: var(--pc-fs-md); } .dy em.sn { color: var(--wx-snowt); } .dy > span { text-align: right; font-weight: 600; color: var(--dim); } .dy .h { color: var(--tx); font-weight: 700; }
  .br { position: relative; height: 8px; border-radius: 4px; background: var(--fill); } .br i { position: absolute; top: 0; bottom: 0; border-radius: 4px; min-width: 8px; } .br .sp { opacity: .32; top: 1.500px; bottom: 1.500px; }
  .p-days .dy { min-height: 58px; } .p-days .dy .wg { width: 32px; height: 32px; }
  .dm { padding: 4px 0 14px; } .dm .hrs { background: none; border: 0; box-shadow: none; padding: 0; -webkit-backdrop-filter: none; backdrop-filter: none; }
  .dts { margin-top: 14px; display: grid; gap: 4px; } .dt { display: grid; grid-template-columns: 40px 1fr 52px; align-items: center; gap: 8px; height: 30px; font-size: var(--pc-fs-md); } .dt > span { color: var(--dim); font-weight: 600; } .dt b { text-align: right; font-size: var(--pc-fs-lg); }
  .dt em { position: relative; height: 4px; border-radius: 2px; background: var(--track); } .dt em i { position: absolute; top: 50%; width: 13px; height: 13px; margin: -6.500px; border-radius: 50%; opacity: .75; border: 2px solid var(--solid); } .dt em u { position: absolute; top: 50%; width: 4px; height: 24px; margin: -12px -2px; border-radius: 2px; background: var(--tx); }
  .dt em s { position: absolute; top: -6px; height: 16px; border-radius: 8px; background: rgba(74,166,224,.3); }
  .stk { display: grid; grid-template-columns: auto 1fr; gap: 20px; align-items: center; } .stk svg { width: 120px; height: 168px; display: block; }
  .stk .sf { fill: var(--wx-snow); } .stk .tr0 { fill: var(--track); } .stk .tk1 { stroke: var(--tx); stroke-width: 1.500; opacity: .55; fill: none; }
  .stk .t { fill: var(--dim); font-size: var(--pc-fs-md); font-weight: 600; } .stk .p { fill: var(--tx); font-size: var(--pc-fs-lg); font-weight: 700; }
  .snw .sh { font-size: var(--pc-fs-md); font-weight: 600; color: var(--dim); } .snw .sv { font-size: 40px; font-weight: 700; letter-spacing: -.03em; line-height: 1.1; white-space: nowrap; }
  .dk { font-size: var(--pc-fs-sm); color: var(--dim); font-weight: 600; }
  .who { display: grid; gap: 7px; margin-top: 16px; font-size: var(--pc-fs-md); } .who > div { display: grid; grid-template-columns: 82px 1fr 74px; gap: 10px; align-items: center; } .who > .wh { display: block; font-size: var(--pc-fs-sm); font-weight: 600; color: var(--dim); }
  .who span { font-weight: 600; color: var(--dim); } .who b { text-align: right; font-weight: 700; white-space: nowrap; } .who i { height: 8px; border-radius: var(--pc-r-pill); background: var(--track); overflow: hidden; } .who s { display: block; height: 100%; background: var(--wx-snow); } .who > .nw { grid-template-columns: 1fr auto; }
  .ds { display: flex; gap: 22px; margin-top: 12px; flex-wrap: wrap; } .ds span { display: grid; } .ds i { font-style: normal; color: var(--dim); font-size: var(--pc-fs-sm); font-weight: 600; } .ds b { font-size: var(--pc-fs-lg); }

  .lkh { font-size: 28px; letter-spacing: -.03em; padding: 4px 4px 0; line-height: 1.2; }
  .lv { display: flex; align-items: center; gap: 18px; } .post { width: 54px; height: 156px; flex: none; } .post .pt { fill: var(--track); } .post .pw { fill: var(--wx-rain); } .post .pf { stroke: var(--tx); stroke-width: 2.500; stroke-dasharray: 5 4; fill: none; }
  .lo { display: grid; } .lb { font-size: 62px; letter-spacing: -.05em; line-height: 1; } .lb small { font-size: var(--pc-fs-xl); letter-spacing: 0; margin-left: 5px; color: var(--dim); } .lo span { font-size: var(--pc-fs-lg); font-weight: 600; color: var(--dim); margin-top: 4px; }
  .lt em { font-style: normal; font-size: var(--pc-fs-lg); font-weight: 700; color: var(--wx-rain); display: block; margin-top: 8px; }
  .lkw { display: flex; align-items: center; gap: 12px; } .lkw .t { font-size: 40px; letter-spacing: -.04em; line-height: 1; } .g56 { width: 52px; height: 52px; } .lwr { display: grid; margin-left: auto; text-align: right; font-size: var(--pc-fs-lg); } .lwr span { font-weight: 600; color: var(--dim); font-size: var(--pc-fs-md); }
  .lkp { position: relative; } .sk-lkwrap { position: relative; touch-action: pan-y; cursor: crosshair; }
  .ps-cross { position: absolute; width: 2px; pointer-events: none; } .ps-cross[hidden] { display: none; }

  .scrim { position: fixed; inset: 0; background: rgba(5,12,24,.45); z-index: 95; }
  .sheet { position: fixed; z-index: 96; left: 0; right: 0; bottom: 0; max-height: 82vh; overflow: auto; background: var(--solid); border-radius: 28px 28px 0 0; padding: 18px 18px calc(env(safe-area-inset-bottom, 0px) + 24px); }
  .tab .sheet, .desk .sheet { left: 50%; right: auto; bottom: auto; top: 12vh; transform: translateX(-50%); width: 480px; border-radius: 28px; padding-bottom: 20px; }
  .shh { display: flex; justify-content: space-between; align-items: center; font-size: var(--pc-fs-2xl); margin-bottom: 12px; } .shh button, .pr button { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; }
  .sheet input { width: 100%; height: 50px; border-radius: 15px; border: 1px solid var(--edge); background: var(--fill); color: inherit; padding: 0 16px; font: 600 16px inherit; font-family: inherit; }
  .pr { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 54px; font-size: var(--pc-fs-lg); border-bottom: 1px solid var(--edge); } .pr span { color: var(--dim); font-weight: 600; } .pr > :last-child:not(span):not(b) { margin-left: auto; } .pr > .ic { margin-right: 12px; } .pr .at { flex: 1; width: auto; height: 54px; min-width: 0; display: flex; align-items: center; gap: 6px; border-radius: 0; text-align: left; font-weight: 700; }
  .plr { border-bottom: 0; width: auto; margin: 0 -6px; min-height: 58px; border-radius: var(--pc-r-lg); font-size: var(--pc-fs-xl); } .plr[aria-current] { background: var(--fill); } .sheet input + .plr { margin-top: 10px; }
  .plr .at { gap: 12px; min-height: 58px; height: auto; padding: 0 12px; } .plr .wg { width: 30px; height: 30px; } .plr b { flex: 1; min-width: 0; font-weight: 600; } .plr[aria-current] b { font-weight: 700; } .plr em { font-style: normal; font-weight: 700; font-variant-numeric: tabular-nums; }
  .txt { white-space: pre-wrap; font-size: var(--pc-fs-lg); line-height: 1.5; }

  .p-radar { height: 100vh; height: 100dvh; } .p-radar .one { padding-left: 0; }
  .map { position: absolute; inset: 0; overflow: hidden; touch-action: none; cursor: grab; background: #d5dde3; } .dark .map { background: #0e1116; } .map.drag { cursor: grabbing; }
  .map .ti { filter: saturate(.3) contrast(.7) brightness(1.18); } .dark .map .ti { filter: invert(1) grayscale(1) contrast(.62) brightness(.72); }
  .map .ti, .map .ra { position: absolute; max-width: none; pointer-events: none; user-select: none; } .map .ra { opacity: 0; transition: none; } .map .ra.on { opacity: .82; }
  .map .pinp { position: absolute; width: 18px; height: 18px; margin: -9px; border-radius: 50%; background: var(--on); border: 3px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,.4); z-index: 2; pointer-events: none; }
  .p-radar .nm { background: var(--solid); padding: 0 12px 0 16px; border-radius: var(--pc-r-pill); box-shadow: 0 2px 10px rgba(10,25,45,.2); font-size: var(--pc-fs-lg); }
  .zm { position: absolute; right: 16px; top: calc(env(safe-area-inset-top) + 70px); display: grid; border-radius: 16px; background: var(--solid); box-shadow: 0 2px 12px rgba(10,25,45,.22); z-index: 3; } .zm button { width: 46px; height: 46px; display: grid; place-items: center; }
  .rb2 { position: absolute; left: calc(var(--house-l, 0px) + 16px); right: 16px; bottom: calc(var(--house-b, 96px) + 26px); z-index: 3; background: var(--solid); border-radius: 22px; box-shadow: 0 4px 20px rgba(10,25,45,.24); padding: 10px 16px 12px 10px; display: grid; grid-template-columns: 50px 1fr auto; align-items: center; gap: 10px; }
  .desk .rb2, .tab .rb2 { left: 50%; right: auto; width: 560px; margin-left: calc(var(--house-l, 0px) / 2); transform: translateX(-50%); }
  .rb2 .go { width: 50px; height: 50px; border-radius: 50%; background: var(--on); color: var(--solid); display: grid; place-items: center; } .rb2 .go .ic { width: 24px; height: 24px; } .rb2 b { font-size: var(--pc-fs-xl); min-width: 82px; text-align: right; }
  .rb2 input { width: 100%; height: 34px; accent-color: var(--on); margin: 0; } .lg { grid-column: 2 / 4; height: 6px; border-radius: 3px; background: linear-gradient(90deg, #04e9e7, #0300f4, #02fd02, #008e00, #fdf802, #e5bc00, #fd0000, #bc0000, #f800fd); } .lgt { grid-column: 2 / 4; display: grid; grid-template-columns: 1fr 1fr 1fr; margin-top: 4px; font-size: var(--pc-fs-sm); font-weight: 600; line-height: 16px; color: var(--dim); } .lgt :nth-child(2) { text-align: center; } .lgt :last-child { text-align: right; }
  .att { position: absolute; right: 10px; bottom: calc(var(--house-b, 96px) + 6px); z-index: 3; font-size: var(--pc-fs-micro); color: var(--tx); background: color-mix(in srgb, var(--solid) 75%, transparent); padding: 2px 7px; border-radius: 6px; } .att a { color: inherit; }

  .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: stretch; }
  .tab .hero { grid-template-columns: 1fr auto; }
  .desk { padding-top: 16px; padding-right: 24px; padding-bottom: 24px; padding-left: calc(var(--house-l, 0px) + 24px); gap: 16px; }
  .desk .one { padding-left: 0; }
  .g3 { display: grid; grid-template-columns: minmax(270px, 23fr) minmax(0, 46fr) minmax(320px, 31fr); gap: 16px; flex: 1; min-height: 0; }
  .g3 > div, .gl > div { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .g3 .hero { grid-template-columns: 1fr; flex: 1; align-content: space-between; } .g3 .hg { width: min(100%, 230px); height: auto; justify-self: center; } .g3 .hp { flex-direction: column; align-items: stretch; } .g3 { --wx-hero: 132px; } .desk .pill { height: 56px; }
  .g3 .tiles { grid-template-columns: repeat(3, 1fr); flex: 1; gap: 16px; } .g3 .c3 .rows, .gl .c3 .rows { flex: 1; } .g3 .c3 .dy, .gl .c3 .dy { flex: 1; }
  .gd { display: grid; grid-template-columns: minmax(360px, 5fr) 8fr; gap: 16px; flex: 1; } .gd .dy { flex: 1; } .gd .dy[aria-current] { background: var(--fill); border-radius: 14px; margin: 0 -8px; padding: 0 8px; width: calc(100% + 16px); border-color: transparent; }
  .day { padding: 20px 24px; display: flex; flex-direction: column; } .dh { display: flex; align-items: center; justify-content: space-between; font-size: 28px; letter-spacing: -.02em; margin-bottom: 14px; } .g44 { width: 52px; height: 52px; } .day .dm { flex: 1; display: flex; flex-direction: column; justify-content: space-between; } .day .dts { gap: 10px; }
  .gl { display: grid; grid-template-columns: minmax(270px, 23fr) minmax(0, 46fr) minmax(320px, 31fr); gap: 16px; flex: 1; } .gl .lev { flex: 1; display: grid; align-content: center; } .gl .post { height: 330px; width: 100px; } .gl .lkc { flex: 1; } .also .tl { grid-template-rows: auto auto; } .also { display: grid; gap: 16px; } .gl .lkw { flex-wrap: wrap; } .gl .lwr { margin: 0; text-align: left; width: 100%; }
  @media (prefers-reduced-motion: reduce) { .sky i { animation: none; } }
`;
