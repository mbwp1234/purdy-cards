/* ============================================================================
 * purdy-sky-card — the Toniebox (v1.142.0)
 *
 * Off the approved "Toniebox on Skylight" canvas: a Home tile that is the
 * figure in a ring, and a sheet that is the same thing large with controls.
 *
 * THE RING AND THE NUMBER CHANGE JOBS TOGETHER. While a chapter plays (or is
 * paused) they are the chapter: how far through, and the time left. Otherwise
 * they are the battery. The number is never one thing and the ring the other.
 *
 * A BOX THAT IS OFF IS ASLEEP, NOT BROKEN. It cannot be woken from here, nor a
 * figure started: someone has to put one on. So an asleep sheet carries no
 * transport — a play button that cannot play is a lie.
 *
 * THE POSITION IS EXTRAPOLATED: the box reports where it is only when something
 * changes, with the time it said so. A one-second timer writes the countdown
 * onto surviving nodes and never renders. With no position reported the tile
 * says which chapter it is, and draws no progress.
 *
 * THE VOLUME HAS TWELVE LEVELS, and the box reports them as a percentage on a
 * curve (level 4 reads 22%), so a reading is matched to the nearest rung of
 * that curve. HA-Toniebox 4.1.0 turns 0–1 back into a level over THIRTEEN
 * (its issue #68); skTonieVol picks a value that lands on the same level
 * whether it divides by 13 or, once fixed, by 12. Level 0 is not offered.
 *
 * The kitchen iPad picks its tiles by key and does not pick this one, which is
 * also what keeps it off the nanny's face.
 *
 * `tonie: {entity, name, image, battery: [now, last known]}`
 * ========================================================================== */

const SK_TONIE_CURVE = [5, 8, 14, 22, 30, 40, 50, 60, 70, 80, 90, 100];

function skTonieLevel(v) {
  if (v == null || !Number.isFinite(Number(v))) return null;
  const p = Number(v) * 100;
  if (p < 2.5) return 0;
  let best = 0;
  SK_TONIE_CURVE.forEach((x, i) => { if (Math.abs(x - p) < Math.abs(SK_TONIE_CURVE[best] - p)) best = i; });
  return best + 1;
}

const skTonieVol = (level) => ((level - 0.5) / 12 + (level + 0.5) / 13) / 2;

const skTonieClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

Object.assign(PurdySkyCard.prototype, {

  _skTonieCfg() {
    const c = this._config && this._config.tonie;
    return c && typeof c === "object" && c.entity ? c : null;
  },

  _skTonieWatch() {
    const c = this._skTonieCfg();
    return c ? [c.entity, c.image].concat(c.battery || []).filter(Boolean) : [];
  },

  /* The figure, the chapter and the volume are ATTRIBUTES: swapping one figure
     for another can leave the state on "playing" throughout. */
  _skTonieSig(hass) {
    const c = this._skTonieCfg();
    const st = c && hass && hass.states[c.entity];
    if (!st) return "";
    const a = st.attributes || {};
    return `|tn:${[a.media_artist, a.media_title, a.entity_picture, a.media_duration, a.media_position_updated_at, a.volume_level].join("~")}`;
  },

  /* Everything the tile and the sheet draw, decided once. */
  _skTonie() {
    const c = this._skTonieCfg();
    if (!c) return null;
    const h = this._hass;
    const st = h.states[c.entity];
    const a = (st && st.attributes) || {};
    const s = st ? st.state : "unavailable";
    const gone = s === "unavailable" || s === "unknown";
    const asleep = s === "off";
    const figure = gone || asleep ? null : a.media_artist || null;
    const live = !!figure && (s === "playing" || s === "paused");
    const img = c.image && h.states[c.image];
    const bat = [].concat(c.battery || []).map((id) => pcNum(h, id)).find((v) => v != null);
    const T = { c, gone, asleep, figure, live, playing: live && s === "playing", name: c.name || "Toniebox",
      art: figure ? a.entity_picture || null : null, box: (img && img.attributes && img.attributes.entity_picture) || null,
      bat: bat == null ? null : bat, level: skTonieLevel(a.volume_level),
      chapter: a.current_chapter == null ? null : a.current_chapter, title: figure ? a.media_title || null : null, left: null, frac: null };
    if (live) Object.assign(T, this._skTonieAt());
    if (!live && T.bat != null) T.frac = skClamp(T.bat / 100);
    return T;
  },

  /* Where the chapter is now. A paused one stands where it was. */
  _skTonieAt() {
    const c = this._skTonieCfg();
    const st = c && this._hass.states[c.entity];
    const a = (st && st.attributes) || {};
    if (a.media_position == null || a.media_duration == null) return { left: null, frac: null };
    const dur = Number(a.media_duration), pos = Number(a.media_position);
    if (!(dur > 0) || !Number.isFinite(pos)) return { left: null, frac: null };
    const at = Date.parse(a.media_position_updated_at);
    const run = st.state === "playing" && Number.isFinite(at) ? Math.max(0, (Date.now() - at) / 1000) : 0;
    const p = Math.max(0, Math.min(dur, pos + run));
    return { left: dur - p, frac: p / dur };
  },

  _skTonieArt(T) {
    const C = 2 * Math.PI * 47;
    const src = T.art || T.box;
    return `<span class="sk-tnart${T.live || T.figure ? "" : " idle"}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="tr" cx="50" cy="50" r="47"/>${
      T.frac == null ? "" : `<circle class="fl" cx="50" cy="50" r="47" data-tnring stroke-dasharray="${(C * T.frac).toFixed(1)} ${C.toFixed(1)}"/>`}</svg>${
      src ? `<img src="${psEsc(src)}" alt=""/>` : `<ha-icon icon="mdi:music-box-outline"></ha-icon>`}</span>`;
  },

  _skTonieTile() {
    const T = this._skTonie();
    if (!T) return "";
    const val = T.live
      ? T.left != null ? `<b data-tnleft>${skTonieClock(T.left)}</b><small>left</small>`
        : T.chapter != null ? `<b>${psEsc(String(T.chapter))}</b><small>chapter</small>` : `<b class="ps-nodata">—</b>`
      : T.bat == null ? `<b class="ps-nodata">—</b>` : `<b>${Math.round(T.bat)}</b><small>%</small>`;
    const mark = T.gone ? "mdi:wifi-off" : T.asleep ? "mdi:sleep" : T.live && !T.playing ? "mdi:pause" : "";
    const say = T.gone ? "offline" : T.asleep ? "asleep" : T.live ? `${T.playing ? "playing" : "paused"}, ${T.figure}` : T.figure || "no figure";
    return `<button class="sk-tile sk-tntile" type="button" data-sheet="tonie" aria-label="${psEsc(`${T.name}, ${say}`)}">
        <span class="sk-trow">${this._skTonieArt(T)}${mark ? `<span class="sk-ico" style="--c:var(--ps-dim)"><ha-icon icon="${mark}"></ha-icon></span>` : ""}</span>
        <span class="sk-tv">${val}</span>
        <span class="sk-tlab">${psEsc(T.figure || T.name)}</span></button>`;
  },

  _skTonieSheet() {
    const T = this._skTonie();
    if (!T) return "";
    const id = psEsc(T.c.entity);
    const close = `<button class="ps-x" type="button" id="ps-close" aria-label="Close">
        <svg viewBox="0 0 24 24" class="ps-ico"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
    const awake = !T.gone && !T.asleep;
    const sub = T.gone ? "Offline" : T.asleep ? "Asleep" : T.figure ? (T.title && T.title !== T.figure ? T.title : "") : "No figure";
    const btn = (svc, icon, label) => `<button type="button" data-mpc="${svc}" data-entity="${id}" aria-label="${label}"><ha-icon icon="${icon}"></ha-icon></button>`;
    const lv = T.level;
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet tall">
        <div class="ps-sheeth"><span class="ps-lbl">${psEsc(T.name)}</span>${close}</div>
        <div class="sk-tnbody">
          ${this._skTonieArt(T)}
          <div class="sk-tntt"><b>${psEsc(T.figure || T.name)}</b>${sub ? `<small>${psEsc(sub)}</small>` : ""}</div>
          ${T.live ? `<div class="sk-transport">${btn("media_previous_track", "mdi:skip-previous", "Previous chapter")}
            <button class="pp" type="button" data-mp="playpause" data-entity="${id}" aria-label="${T.playing ? "Pause" : "Play"}"><ha-icon icon="${T.playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
            ${btn("media_next_track", "mdi:skip-next", "Next chapter")}</div>` : ""}
          ${awake && lv != null ? `<div class="sk-volrow"><ha-icon icon="mdi:volume-high"></ha-icon>
            <div class="sk-tnvol" id="sk-tnvol" data-entity="${id}" role="slider" aria-label="Volume" aria-valuemin="1" aria-valuemax="12" aria-valuenow="${lv}" tabindex="0">${
              SK_TONIE_CURVE.map((x, i) => `<i class="${i < lv ? "on" : ""}"></i>`).join("")}</div></div>` : ""}
          <div class="sk-tnfoot"><span class="ps-chip"><ha-icon icon="mdi:battery"></ha-icon>${T.bat == null ? "—" : `${Math.round(T.bat)}%`}</span>
            ${awake ? `<button class="sk-bigbtn" type="button" data-mpc="turn_off" data-entity="${id}"><ha-icon icon="mdi:sleep"></ha-icon>Sleep</button>` : ""}</div>
        </div></div>`;
  },

  /* One timer, only while a countdown is on screen and running. */
  _skTonieBind() {
    const c = this._skTonieCfg();
    const st = c && this._hass.states[c.entity];
    const run = !!(st && st.state === "playing" && this.shadowRoot.querySelector("[data-tnring]"));
    if (run && !this._skTnT) this._skTnT = setInterval(() => this._skTonieTick(), 1000);
    if (!run) this._skTonieStop();
    this._each("#sk-tnvol", (el) => el.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      this._skTonieSet(el.dataset.entity, Number(el.getAttribute("aria-valuenow")) + d);
    }));
  },

  _skTonieSet(entity, level) {
    const l = Math.max(1, Math.min(12, Math.round(level)));
    this._hass.callService("media_player", "volume_set", { entity_id: entity, volume_level: skTonieVol(l) });
  },

  _skTonieStop() {
    if (this._skTnT) clearInterval(this._skTnT);
    this._skTnT = null;
  },

  _skTonieTick() {
    const root = this.shadowRoot;
    const rings = this.isConnected && root ? Array.from(root.querySelectorAll("[data-tnring]")) : [];
    const at = rings.length ? this._skTonieAt() : null;
    if (!at || at.left == null) { this._skTonieStop(); return; }
    const C = 2 * Math.PI * 47;
    rings.forEach((el) => el.setAttribute("stroke-dasharray", `${(C * at.frac).toFixed(1)} ${C.toFixed(1)}`));
    root.querySelectorAll("[data-tnleft]").forEach((el) => { el.textContent = skTonieClock(at.left); });
  },
});
