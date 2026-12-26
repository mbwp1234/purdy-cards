/* SKYLIGHT NEXT, the shelf at the top of Listen: the playlists, albums and
 * stations the house keeps within reach, and the sheet that changes them.
 *
 * The cards live in a to-do list (`shelf: { store: todo.x }`), so every phone
 * shows the same ones. An item's summary is the name and its description is
 * JSON: u uri, k kind, i icon, m picture, c colour. An empty or unreadable
 * list shows the config's own presets; the first edit copies them in.
 *
 * Hold a card to edit. While editing: tap swaps, drag moves, the cross
 * removes. No store, no editing. */
const NX_KIND_ICON = { playlist: "mdi:playlist-music", album: "mdi:album", artist: "mdi:account-music", radio: "mdi:radio", track: "mdi:music-note" };

Object.assign(PurdyNextCard.prototype, {

  _nxShStore() {
    const s = this._config && this._config.shelf;
    return s && s.store && this._hass && this._hass.states[s.store] ? s.store : null;
  },

  _nxShPresets() {
    return ((this._skSec("music") || {}).presets || []).map((p, i) => ({
      name: p.name, uri: p.uri, kind: p.media_type || "playlist", icon: p.icon || "mdi:playlist-music", image: null,
      color: p.color || NX_LIST_COL[i % NX_LIST_COL.length] }));
  },

  _nxShParse(items) {
    return (items || []).filter((it) => it.status !== "completed").map((it, i) => {
      let d = null;
      try { d = JSON.parse(it.description || ""); } catch (e) { d = null; }
      return d && d.u ? { uid: it.uid, name: it.summary, uri: d.u, kind: d.k || "playlist", icon: d.i || NX_KIND_ICON[d.k] || "mdi:playlist-music",
        image: /^https:/.test(d.m || "") ? d.m : null, color: d.c || NX_LIST_COL[i % NX_LIST_COL.length] } : null;
    }).filter(Boolean);
  },

  _nxShCode(c) {
    const o = { u: c.uri, k: c.kind, i: c.icon, c: c.color };
    if (c.image) o.m = c.image;
    return JSON.stringify(o);
  },

  _nxShList() {
    const own = this._nxShStore() && this._nxSh;
    return own && own.length ? own : this._nxShPresets();
  },

  async _nxShFetch() {
    const r = await this._hass.callWS({ type: "todo/item/list", entity_id: this._nxShStore() });
    return this._nxShParse(r && r.items);
  },

  /* Read again when the list says it changed, and every five minutes: a move
     changes nothing Home Assistant announces. */
  _nxShLoad() {
    const store = this._nxShStore();
    if (!store || !this._hass.callWS || this._nxShBusy || this._nxEd) return;
    const key = this._hass.states[store].last_updated;
    if (this._nxShKey === key && Date.now() - this._nxShAt < 3e5) return;
    this._nxShKey = key; this._nxShAt = Date.now();
    this._nxShFetch().then((l) => {
      if (this._nxShBusy || this._nxEd) return;
      this._nxSh = l; this._last = null; this._render();
    }).catch(() => {});
  },

  /* Make the list say what the screen says. Edits queue up and only the
     newest one is written, one call at a time. */
  _nxShSave(list) {
    this._nxSh = list;
    this._nxShWant = list;
    if (this._nxShBusy) return this._nxShBusy;
    const store = this._nxShStore(), h = () => this._hass;
    const same = (a, b) => a.name === b.name && this._nxShCode(a) === this._nxShCode(b);
    const run = async () => {
      while (this._nxShWant) {
        const want = this._nxShWant; this._nxShWant = null;
        let have = await this._nxShFetch();
        for (const o of have) {
          if (!want.some((c) => c.uid === o.uid)) await h().callService("todo", "remove_item", { entity_id: store, item: o.uid });
        }
        for (const c of want) {
          const o = c.uid && have.find((x) => x.uid === c.uid);
          if (o && !same(o, c)) await h().callService("todo", "update_item", { entity_id: store, item: c.uid, rename: c.name, description: this._nxShCode(c) });
          if (!o) {
            await h().callService("todo", "add_item", { entity_id: store, item: c.name, description: this._nxShCode(c) });
            const now = await this._nxShFetch();
            const mine = now.filter((x) => !want.some((w) => w.uid === x.uid) && same(x, c)).pop();
            if (!mine) throw new Error("not stored");
            c.uid = mine.uid;
          }
        }
        have = await this._nxShFetch();
        const order = have.map((x) => x.uid);
        for (let i = 0; i < want.length; i++) {
          const uid = want[i].uid;
          if (order[i] === uid) continue;
          const msg = { type: "todo/item/move", entity_id: store, uid };
          if (i) msg.previous_uid = want[i - 1].uid;
          await h().callWS(msg);
          order.splice(order.indexOf(uid), 1); order.splice(i, 0, uid);
        }
      }
    };
    this._nxShBusy = run().catch(() => {
      this._nxShWant = null; this._nxEd = false; this._nxShKey = null;
      this._toast("Not saved");
    }).then(() => { this._nxShBusy = null; this._last = null; this._render(); });
    return this._nxShBusy;
  },

  _nxShHtml() {
    const list = this._nxShList();
    if (!list.length) return "";
    const ed = !!(this._nxEd && this._nxShStore());
    const face = (c) => `${c.image ? `<img src="${psEsc(c.image)}" alt="" draggable="false"/>` : `<ha-icon icon="${psEsc(c.icon)}"></ha-icon>`}<span>${psEsc(c.name)}</span>`;
    return `<div class="nx-lists${ed ? " ed" : ""}">${list.map((c, i) =>
      `<div class="nx-ls"><button class="nx-list" type="button" data-nxsh="${i}" style="--c:${psEsc(c.color)}"${ed ? ` aria-label="Change ${psEsc(c.name)}"` : ""}>${face(c)}</button>${
        ed && list.length > 1 ? `<button class="nx-lx" type="button" data-nxshx="${i}" aria-label="Remove ${psEsc(c.name)}"><ha-icon icon="mdi:close"></ha-icon></button>` : ""}</div>`).join("")}${
      ed ? `<div class="nx-ls"><button class="nx-list add" type="button" data-nxshadd="1" aria-label="Add a card"><ha-icon icon="mdi:plus"></ha-icon></button></div>
        <button class="nx-ldone" type="button" data-nxshdone="1">Done</button>` : ""}</div>`;
  },

  /* ---- the sheet that fills a card ---- */

  _nxShOpen(slot) {
    this._nxSlot = slot; this._sheet = "nxshelf"; this._query = ""; this._results = null;
    if (!this._nxLib) this._nxShLib();
    this._last = null; this._render();
  },

  _nxShLib() {
    const sec = this._skSec("music") || {};
    if (!sec.config_entry || !this._hass.callService) return;
    this._hass.callService("music_assistant", "get_library", { config_entry_id: sec.config_entry, media_type: "playlist", limit: 100 }, undefined, false, true).then((r) => {
      const items = (r && r.response && r.response.items) || [];
      this._nxLib = items.map((x) => ({ uri: x.uri, name: x.name, kind: x.media_type || "playlist", image: /^https:/.test(x.image || "") ? x.image : null }));
      this._last = null; this._render();
    }).catch(() => { this._nxLib = []; this._last = null; this._render(); });
  },

  _nxShSheet() {
    const old = this._nxShList()[this._nxSlot];
    const lib = this._nxLib, have = new Set(this._nxShList().map((c) => c.uri));
    const pins = (this._pins || []).map((p) => ({ uri: p.uri, name: p.name, kind: p.kind || (String(p.uri).match(/(album|artist|radio|track)/) || ["playlist"])[0], image: null }));
    this._nxOpts = pins.concat((lib || []).filter((x) => !pins.some((p) => p.uri === x.uri))).filter((x) => !have.has(x.uri));
    const rows = this._nxOpts.map((x, i) => `<button class="nx-opt" type="button" data-nxopt="${i}">${x.image ? `<img src="${psEsc(x.image)}" alt="" loading="lazy"/>` : `<i><ha-icon icon="${NX_KIND_ICON[x.kind] || "mdi:playlist-music"}"></ha-icon></i>`}<span>${psEsc(x.name)}</span></button>`).join("");
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet tall nx-shelfp">
        <div class="ps-sheeth"><span class="ps-lbl">${old ? `Swap ${psEsc(old.name)}` : "Add a card"}</span>${this._skSheetClose()}</div>
        <div class="ps-sbox"><ha-icon icon="mdi:magnify"></ha-icon><input id="ps-q" type="search" placeholder="Playlist, album, artist or station" value="${psEsc(this._query || "")}" aria-label="Search music" /></div>
        <div id="ps-res">${this._query ? this._resultsHtml() : ""}</div>
        <div class="nx-opts">${rows || `<div class="ps-note">${lib ? "No playlists" : "Loading"}</div>`}</div>
      </div>`;
  },

  _nxShPick(it) {
    const list = this._nxShList().slice(), at = this._nxSlot, old = list[at];
    const used = list.map((c) => c.color);
    const card = { name: it.name, uri: it.uri, kind: it.kind || "playlist", icon: NX_KIND_ICON[it.kind] || "mdi:playlist-music",
      image: /^https:/.test(it.image || "") ? it.image : null,
      color: old ? old.color : NX_LIST_COL.find((c) => used.indexOf(c) < 0) || NX_LIST_COL[list.length % NX_LIST_COL.length] };
    if (old && old.uid) card.uid = old.uid;
    if (old) list[at] = card; else list.push(card);
    this._nxSlot = null; this._sheet = null; this._query = ""; this._results = null; this._dragging = false;
    this._nxShSave(list); this._last = null; this._render();
  },

  /* A search row plays; while a card is being filled it fills it instead. */
  _playUri(uri, kind) {
    if (this._nxSlot == null || this._sheet !== "nxshelf") return NXS._playUri.call(this, uri, kind);
    const it = [].concat(this._results || [], this._recent || [], this._pins || []).find((x) => x.uri === uri);
    if (it) this._nxShPick({ uri, kind: kind || it.kind, name: it.name, image: it.image });
  },

  _nxShBind() {
    const root = this.shadowRoot;
    const on = (sel, fn) => root.querySelectorAll(sel).forEach((b) => { if (b._nxs) return; b._nxs = 1; fn(b); });
    const paint = () => { this._last = null; this._render(); };
    on("[data-nxshdone]", (b) => b.addEventListener("click", () => { this._nxEd = false; paint(); }));
    on("[data-nxshadd]", (b) => b.addEventListener("click", () => this._nxShOpen(this._nxShList().length)));
    on("[data-nxshx]", (b) => b.addEventListener("click", () => {
      const l = this._nxShList().slice(); l.splice(+b.dataset.nxshx, 1); this._nxShSave(l); paint();
    }));
    on("[data-nxopt]", (b) => b.addEventListener("click", () => this._nxShPick(this._nxOpts[+b.dataset.nxopt])));
    on("[data-nxsh]", (b) => {
      b.addEventListener("contextmenu", (e) => e.preventDefault());
      b.addEventListener("click", () => {
        if (this._nxShEat && Date.now() - this._nxShEat < 700) { this._nxShEat = 0; return; }
        const i = +b.dataset.nxsh, c = this._nxShList()[i];
        if (!c) return;
        if (this._nxEd) return this._nxShOpen(i);
        const target = this._activePlayer();
        if (target) this._hass.callService("music_assistant", "play_media", { entity_id: target, media_id: c.uri, media_type: c.kind });
      });
      b.addEventListener("pointerdown", (e) => this._nxShDown(e, b));
    });
  },

  /* Down does nothing. Still for half a second is a hold; while editing, eight
     pixels is a drag. Everything ends on the window, and a cancel puts the
     cards back. */
  _nxShDown(e, b) {
    if (e.button || !this._nxShStore() || this._nxShG) return;
    if (this._scrollAt && Date.now() - this._scrollAt < 150) return;
    const x0 = e.clientX, y0 = e.clientY, from = +b.dataset.nxsh, id = e.pointerId;
    const G = this._nxShG = { to: from, on: false };
    const cells = [...b.closest(".nx-lists").querySelectorAll(".nx-ls")].filter((c) => c.querySelector("[data-nxsh]"));
    const box = cells.map((c) => c.getBoundingClientRect());
    if (!this._nxEd) G.t = setTimeout(() => {
      end(); this._nxEd = true; this._nxShEat = Date.now(); this._last = null; this._render();
    }, 500);
    const lay = (dx, dy) => cells.forEach((c, i) => {
      let to = i;
      if (i === from) { c.style.transform = `translate(${dx}px,${dy}px) scale(1.05)`; return; }
      if (from < G.to && i > from && i <= G.to) to = i - 1;
      if (from > G.to && i >= G.to && i < from) to = i + 1;
      c.style.transform = to === i ? "" : `translate(${box[to].left - box[i].left}px,${box[to].top - box[i].top}px)`;
    });
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const dx = ev.clientX - x0, dy = ev.clientY - y0, far = Math.hypot(dx, dy);
      if (!this._nxEd) { if (far > 10) end(); return; }
      if (!G.on && far < 8) return;
      if (!G.on) { G.on = true; this._dragging = true; cells[from].classList.add("lift"); }
      const cx = box[from].left + box[from].width / 2 + dx, cy = box[from].top + box[from].height / 2 + dy;
      let best = Infinity;
      box.forEach((r, i) => { const d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy); if (d < best) { best = d; G.to = i; } });
      lay(dx, dy);
    };
    const end = () => {
      clearTimeout(G.t);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", off);
      if (G.on) { this._dragging = false; this._nxShEat = Date.now(); cells.forEach((c) => { c.style.transform = ""; c.classList.remove("lift"); }); }
      this._nxShG = null;
    };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      const moved = G.on && G.to !== from, to = G.to, was = G.on;
      end();
      if (moved) { const l = this._nxShList().slice(); l.splice(to, 0, l.splice(from, 1)[0]); this._nxShSave(l); }
      if (was) { this._last = null; this._render(); }
    };
    const off = (ev) => { if (ev.pointerId === id) { const was = G.on; end(); if (was) this._render(); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", off);
  },

  /* The Toniebox is a player too: it sits with the rooms and opens its own. */
  _nxTonieRow() {
    const T = this._skTonie && this._skTonie();
    if (!T) return "";
    const right = T.live && T.left != null ? skTonieClock(T.left) : T.bat == null ? "" : `${Math.round(T.bat)}%`;
    return `<button class="sk-card nx-tnr" type="button" data-sheet="tonie" aria-label="${psEsc(T.name)}">${this._skTonieArt(T)}<b>${psEsc(T.figure || T.name)}</b>
      ${T.live ? `<span class="nx-vj me">${T.playing ? `<i class="sk-live"></i>` : `<ha-icon icon="mdi:pause"></ha-icon>`}</span>` : T.gone ? `<ha-icon icon="mdi:wifi-off"></ha-icon>` : T.asleep ? `<ha-icon icon="mdi:sleep"></ha-icon>` : ""}<em>${right}</em></button>`;
  },
});
