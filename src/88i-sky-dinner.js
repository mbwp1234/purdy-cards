/* ==========================================================================
 * Tonight's dinner — a Home tile showing the dish Week Kitchen draws.
 *
 * `dinner: {entity, tomorrow, app, after}` (top-level). `entity` is the app's
 * sensor.week_kitchen_tonight; `tomorrow` is sensor.week_kitchen_tomorrow
 * (derived from `entity` when it ends in _tonight). `app` is the path a tap
 * opens; `after` is the hour the tile turns to tomorrow (default 20).
 *
 * THE PICTURE COMES FROM THE APP, FINISHED. Week Kitchen 0.6+ renders each
 * dish with its own dish.js and publishes the SVG as the sensor's `svg`. The
 * card does not draw dishes: v1.126.0 carried a copy of the renderer, and a
 * new meal gets a new shape almost every time — a copy is wrong by the next
 * recipe. The SVG is checked before it is inserted (no script, no handlers,
 * no external references); one that fails, or a dish with no art, draws the
 * fork-and-knife glyph instead of a picture.
 *
 * States, one tile:
 *   tonight      dish · cook time · short name
 *   made         + a check, once "We made this" is tapped
 *   tomorrow     after `after` o'clock, or once made: tomorrow's dish, dimmed
 *   nothing      a dotted empty plate · nights planned in the next 7 days
 *   no reading   the app has not reported today (down, or the sensor is a
 *                day old): a dash, never "nothing planned" — an app that is
 *                off and a week nobody planned must not look the same.
 * ========================================================================== */

/* Only what dish.js produces gets through: one <svg>, no script, no event
   handlers, no links or embedded documents. */
function skDinSvg(svg) {
  const s = typeof svg === "string" ? svg.trim() : "";
  if (!/^<svg[\s>]/.test(s) || !/<\/svg>$/.test(s) || s.length > 16000) return null;
  if (/<(script|foreignObject|iframe|image|use|a|animate|set)\b|\son[a-z]+\s*=|javascript:|href\s*=|url\(\s*['"]?(?!#)/i.test(s)) return null;
  return s;
}

function skDinTime(t) {
  const s = String(t || "");
  const h = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i), m = s.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (!h && !m) return null;
  return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
}

function skLocalIso(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

Object.assign(PurdySkyCard.prototype, {

  _skDinCfg() {
    const c = this._config.dinner;
    if (!c || typeof c !== "object" || !c.entity) return null;
    const tomorrow = c.tomorrow || (/_tonight$/.test(c.entity) ? c.entity.replace(/_tonight$/, "_tomorrow") : null);
    return { ...c, tomorrow };
  },

  /* What the tile shows, decided once so the tile and its aria label agree. */
  _skDinner(now) {
    const c = this._skDinCfg();
    if (!c) return null;
    const st = this._hass && this._hass.states[c.entity];
    const A = (st && st.attributes) || {};
    const at = now || new Date(this._nowMs());
    if (!st || /^(unavailable|unknown)$/.test(st.state) || A.date !== skLocalIso(at)) return { kind: "none" };
    const after = Number.isFinite(Number(c.after)) ? Number(c.after) : 20;
    const T = A.tomorrow && typeof A.tomorrow === "object" && A.tomorrow.recipe ? A.tomorrow : null;
    if (T && (A.cooked || at.getHours() >= after)) {
      /* The picture is on tomorrow's own sensor; it must be about the same dish. */
      const ts = c.tomorrow && this._hass.states[c.tomorrow];
      const svg = ts && ts.attributes && ts.attributes.recipe === T.recipe ? ts.attributes.svg : null;
      return { kind: "tomorrow", dish: { ...T, svg } };
    }
    if (A.recipe) return { kind: A.cooked ? "made" : "tonight",
      dish: { recipe: A.recipe, name: st.state, short: A.short, time: A.time, svg: A.svg } };
    const planned = Number.isFinite(Number(A.planned)) ? Number(A.planned) : null;
    return { kind: "nothing", planned };
  },

  _skDinnerTile() {
    const c = this._skDinCfg();
    const D = this._skDinner();
    if (!D) return "";
    const go = c.app ? ` data-sknav="${psEsc(String(c.app))}"` : "";
    if (D.kind === "none" || D.kind === "nothing") {
      const none = D.kind === "none";
      const plate = `<svg class="sk-dnplate" viewBox="0 0 200 156" aria-hidden="true">
          <ellipse cx="100" cy="112" rx="84" ry="24"/><ellipse class="in" cx="100" cy="108" rx="58" ry="14"/>
          <path d="M60 54 v26 M54 54 v12 q0 8 6 8 q6 0 6 -8 v-12 M140 54 q10 6 10 20 h-10 v22"/></svg>`;
      const n = none || D.planned == null ? `<b class="ps-nodata">—</b>` : `<b>${D.planned}</b><small>planned</small>`;
      const lab = none ? "Kitchen · no reading" : D.planned ? "Nothing tonight" : "Plan the week";
      return `<button class="sk-tile sk-dntile empty" type="button"${go} aria-label="${psEsc(none ? "Dinner, no reading from the kitchen" : `${lab}, ${D.planned || 0} nights planned`)}">
          <span class="sk-dnart">${plate}</span><span class="sk-trow"></span>
          <span class="sk-tv">${n}</span><span class="sk-tlab">${lab}</span></button>`;
    }
    const d = D.dish;
    const mins = skDinTime(d.time);
    const name = d.short || d.name || d.recipe;
    const later = D.kind === "tomorrow";
    const svg = skDinSvg(d.svg);
    const aria = `${later ? "Tomorrow" : "Tonight"}: ${d.name || name}${mins == null ? "" : `, ${mins} minutes`}${D.kind === "made" ? ", made" : ""}`;
    return `<button class="sk-tile sk-dntile ${D.kind}" type="button"${go} aria-label="${psEsc(aria)}">
        ${svg ? `<span class="sk-dnart">${svg}</span>` : ""}
        <span class="sk-trow">${svg ? "" : `<span class="sk-ico" style="--c:var(--hot)"><ha-icon icon="mdi:silverware-fork-knife"></ha-icon></span>`}${later ? `<span class="sk-dnchip">Tomorrow</span>` : ""}${D.kind === "made" ? `<span class="sk-dnck"><ha-icon icon="mdi:check-bold"></ha-icon></span>` : ""}</span>
        <span class="sk-tv">${mins == null ? `<b class="ps-nodata">—</b>` : `<b>${mins}</b><small>min</small>`}</span>
        <span class="sk-tlab">${psEsc(name)}</span></button>`;
  },
});
