/* SKYLIGHT NEXT, the pages behind Home.
 *
 * Same data and the same data-* handlers as Skylight; new markup. A level is
 * a tank, a room is a small white line, a playlist is a coloured tile, and a
 * page never explains itself in a sentence.
 *
 * Mixed onto PurdyNextCard, so `super` is spelled NXS here. */
const NXS = PurdySkyCard.prototype;

Object.assign(PurdyNextCard.prototype, {

  _nxEarlier: "Open",

  /* A tank: how full, as a height. No reading is a dashed outline and a dash,
     never an empty tank. */
  _nxTank(o) {
    const none = o.v == null || !Number.isFinite(o.v);
    const p = none ? 0 : Math.max(0, Math.min(100, o.v));
    return `<div class="nx-tank${none ? " none" : ""}${o.cls ? ` ${o.cls}` : ""}" style="--c:${o.col || "var(--nx-solid)"}" role="img" aria-label="${psEsc(o.label)}, ${none ? "no reading" : `${Math.round(p)} percent`}">
        <span class="nx-tkb"><i style="height:${p.toFixed(1)}%"></i><b>${none ? "—" : `${Math.round(p)}<small>%</small>`}</b></span><span class="nx-tkl">${psEsc(o.label)}</span></div>`;
  },

  /* ------------------------------------------------------------ calendar --- */

  /* Seven columns are a desk. On a phone it is a strip of days, the day you
     picked, and the reminders. */
  _skCalPage() {
    if (this._skHas("tab")) return NXS._skCalPage.call(this);
    if (!this._skCalCfg()) return "";
    this._skCalTick();
    const lens = this._skCalLens();
    const d = new Date(this._skNow());
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + Math.max(0, Math.min(6, this._skCalDayIx())));
    return this._skTitle("Calendar") + `<div class="sk-calbody nx-calp">${this._skCalSeg()}${this._skCalReconnect()}${this._skCalStrip(lens)}
        ${this._skCalAgenda(lens, d.getTime())}${this._skTodoBlock(lens)}${this._skCalToast()}</div>`;
  },

  /* --------------------------------------------------------------- media --- */

  _skMedia() {
    if (this._skHas("desk")) return NXS._skMedia.call(this);
    const face = this._skFaceNow();
    const live = this._mediaLive ? this._mediaLive() : { tv: false, music: false };
    const other = face === "watch" ? "listen" : "watch";
    const on = face === "watch" ? live.music : live.tv;
    const btns = `<span class="nx-tbtns">
        <button class="nx-tb" type="button" data-skface="${other}" aria-label="${other === "watch" ? "Watch" : "Listen"}"><ha-icon icon="${other === "watch" ? "mdi:television" : "mdi:music-note"}"></ha-icon>${on ? `<i></i>` : ""}</button>
        ${face === "listen" ? `<button class="nx-tb${this._nxSearch ? " on" : ""}" type="button" data-nxsearch="1" aria-label="Search music" aria-pressed="${!!this._nxSearch}"><ha-icon icon="mdi:magnify"></ha-icon></button>` : ""}</span>`;
    const title = this._skTitle(face === "watch" ? "Watch" : "Listen", btns);
    if (face === "listen") return title + this._skListen();
    const sheets = this._config.sheets || {};
    const spec = (sheets.media && sheets.media.card) ? sheets.media : sheets.tv;
    return title + (spec && spec.card
      ? `<div class="sk-card sk-remotecard"><div class="ps-host" id="sk-remote"></div></div>`
      : `<div class="sk-card sk-pad"><div class="sk-empty">No television</div></div>`);
  },

  /* Playlists first, because that is what the page is opened for; then the
     rooms as columns of volume; the player only while there is one. */
  _skListen() {
    const sec = this._skSec("music");
    if (!sec) return NXS._skListen.call(this);
    const h = this._hass;
    const target = this._activePlayer();
    const tst = target && h.states[target];
    const tm = this._liveMusic(tst);
    const a = (tm && tm.attributes) || {};
    const playing = !!(tm && tst.state === "playing");
    const np = this._nowPlaying();
    const elsewhere = np && target && np.entity !== target && !tm;
    const groupIds = this._groupOf(target);
    const muted = !!(tst && tst.attributes.is_volume_muted);

    const player = tm || elsewhere || this._note ? `<div class="sk-card sk-player nx-player">
        ${tm ? `<div class="nx-now"><div class="sk-art" id="sk-art">${a.entity_picture_local ? `<img src="${psEsc(a.entity_picture_local)}" alt=""/>` : `<ha-icon icon="mdi:music-note"></ha-icon>`}</div>
          <div class="sk-trk"><div><b>${psEsc(a.media_title || "Music")}</b><small>${psEsc(a.media_artist || "")}</small></div>${this._pinBtn()}</div></div>
        <div class="sk-transport">
          <button class="${muted ? "on" : ""}" type="button" data-mute="${psEsc(target || "")}" data-muted="${muted}" aria-label="Mute"><ha-icon icon="${muted ? "mdi:volume-off" : "mdi:volume-high"}"></ha-icon></button>
          <button type="button" data-mpc="media_previous_track" data-all="1" data-entity="${psEsc(target || "")}" aria-label="Previous"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
          <button class="pp" type="button" data-mp="playpause" data-entity="${psEsc(target || "")}" aria-label="${playing ? "Pause" : "Play"}"><ha-icon icon="${playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
          <button type="button" data-mpc="media_next_track" data-all="1" data-entity="${psEsc(target || "")}" aria-label="Next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
        </div>` : ""}
        ${elsewhere ? `<button class="ps-move" type="button" id="ps-move"><ha-icon icon="mdi:arrow-right"></ha-icon>Move ${psEsc(np.name)} here</button>` : ""}
        ${tm ? this._queueHtml() : ""}
        ${this._note ? `<div class="ps-toast">${psEsc(this._note)}</div>` : ""}</div>` : "";

    const find = this._nxSearch || this._query ? `<div class="sk-card sk-pad nx-find"><div class="ps-sbox"><ha-icon icon="mdi:magnify"></ha-icon>
          <input id="ps-q" type="search" placeholder="Search" value="${psEsc(this._query || "")}" aria-label="Search music" />
          ${this._query ? `<button class="ps-sclear" type="button" id="ps-qclear" aria-label="Clear"><ha-icon icon="mdi:close"></ha-icon></button>` : ""}</div>
        <div id="ps-res">${this._resultsHtml()}</div></div>` : "";

    const tiles = (sec.presets || []).length ? `<div class="nx-lists">${(sec.presets || []).map((p, i) =>
      `<button class="nx-list" type="button" data-preset="${i}" style="--c:${p.color || NX_LIST_COL[i % NX_LIST_COL.length]}"><ha-icon icon="${psEsc(p.icon || "mdi:playlist-music")}"></ha-icon><span>${psEsc(p.name)}</span></button>`).join("")}</div>` : "";

    const cols = (sec.players || []).map((p) => {
      const st = h.states[p.entity];
      const pv = st && st.attributes.volume_level != null ? Math.round(st.attributes.volume_level * 100) : null;
      const act = p.entity === target, joined = groupIds.indexOf(p.entity) >= 0;
      return `<div class="nx-vc${act ? " on" : ""}${joined ? " joined" : ""}${pv == null ? " none" : ""}">
          <button class="nx-vb" type="button" ${pv == null ? "" : `data-nxvol="${psEsc(p.entity)}"`} data-nxpick="${psEsc(p.entity)}" role="slider" aria-label="${psEsc(p.name)} volume" aria-valuemin="0" aria-valuemax="100"${pv == null ? "" : ` aria-valuenow="${pv}"`}>
            <i style="height:${pv == null ? 0 : pv}%"></i><b>${pv == null ? "–" : pv}</b></button>
          <button class="nx-vn" type="button" data-pick="${psEsc(p.entity)}" aria-pressed="${act}">${psEsc(p.name)}</button>
          ${act ? `<span class="nx-vj me">${st && st.state === "playing" ? `<i class="sk-live"></i>` : ""}</span>` : `<button class="nx-vj" type="button" data-join="${psEsc(p.entity)}" aria-pressed="${joined}" aria-label="${joined ? "Remove" : "Add"} ${psEsc(p.name)} ${joined ? "from" : "to"} the group"><ha-icon icon="${joined ? "mdi:check" : "mdi:plus"}"></ha-icon></button>`}</div>`;
    }).join("");

    const pins = this._pinsHtml(), recent = this._recentHtml();
    return `${find}${player}<!--sk-player-end-->${tiles}
      <div class="sk-card sk-pad nx-vols" style="--n:${(sec.players || []).length || 1}">${cols}</div>
      ${pins || recent ? `<div class="sk-card sk-pad nx-recent">${pins}${recent}</div>` : ""}`;
  },

  /* ----------------------------------------------------------- the crew --- */

  _nxVacTanks(v) {
    const h = this._hass;
    const bat = pcNum(h, v.battery), dirty = pcNum(h, v.dirty_water), clean = pcNum(h, v.clean_water);
    return `<div class="nx-tanks">${[
      v.battery ? this._nxTank({ v: bat, label: "Battery", col: "var(--ps-good)", cls: bat != null && bat < 20 ? "low" : "" }) : "",
      v.clean_water ? this._nxTank({ v: clean, label: "Clean", col: "#6cc0ff", cls: clean != null && clean <= 10 ? "low" : "" }) : "",
      v.dirty_water ? this._nxTank({ v: dirty, label: "Dirty", col: "#b08d62", cls: dirty != null && dirty >= 90 ? "low" : "" }) : "",
    ].join("")}</div>`;
  },

  _skVacuum(v) {
    const h = this._hass;
    const st = pcState(h, v.entity) || "unavailable";
    const busy = psVacBusy(st);
    const prog = pcNum(h, v.progress);
    const room = pcState(h, v.current_room);
    const sib = (suffix) => {
      const base = v.cleaning_mode ? v.cleaning_mode.replace(/cleaning_mode$/, "") : null;
      return base && h.states[base + suffix] ? base + suffix : null;
    };
    const sel = v.room_select && h.states[v.room_select];
    const pick = sel ? String(sel.state).replace(/^\S+ - /, "") : "";
    const go = v.room_multi && sel && v.room_script ? this._crewGoMulti(v) : null;
    const rooms = this._crewRooms(v);
    const where = busy && room && room !== "unknown" && room !== "unavailable" ? room : this._humanize(st);
    return `<div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-ink)"><ha-icon icon="mdi:robot-vacuum"></ha-icon></span><span class="sk-hn">${psEsc(v.name || "Vacuum")}</span>
        <span class="sk-status ${busy ? "good" : st === "error" ? "bad" : ""}">${psEsc(where)}${busy && prog != null ? ` · ${Math.round(prog)}%` : ""}</span></div>
      ${this._nxVacTanks(v)}
      <button class="nx-go" type="button" data-crewgo="${psEsc(v.entity)}" data-script="${psEsc(v.room_script || "")}"${go ? go.attrs : ""}>
        <ha-icon icon="${busy ? "mdi:pause" : "mdi:play"}"></ha-icon>${busy ? "Pause" : go ? psEsc(go.text) : pick ? `Clean ${psEsc(pick)}` : "Clean all"}</button>
      <div class="nx-acts">
        ${v.map_sheet ? `<button type="button" data-sheet="${psEsc(v.map_sheet)}"><ha-icon icon="mdi:map-outline"></ha-icon>Map</button>` : ""}
        <button type="button" data-crewact="vacuum.return_to_base" data-target="${psEsc(v.entity)}"><ha-icon icon="mdi:home-import-outline"></ha-icon>Dock</button>
        ${v.emptied_button ? `<button type="button" data-crewact="input_button.press" data-target="${psEsc(v.emptied_button)}"><ha-icon icon="mdi:cup-water"></ha-icon>Emptied</button>` : ""}
      </div>
      <div class="sk-ctiles nx-ctwo">${this._skTonightTile(v)}${this._skDeepTile(v)}</div>
      <div class="nx-folds">${this._skVacOpts(v, sib)}
      ${rooms ? this._skVacFold("rooms", "mdi:floor-plan", "Rooms", `<div class="sk-vrooms">${rooms}</div>`) : ""}
      ${this._skVacParts(v)}</div>`;
  },

  _nxCrewSheet() {
    const crew = this._skSec("crew");
    if (!crew || !crew.vacuum) return NXS._sheetHtml.call(this, []);
    return this._nxSheet(crew.vacuum.name || "Vacuum", this._skVacuum(crew.vacuum).replace(/^<div class="sk-hd">[\s\S]*?<\/div>/, ""));
  },

  _nxLightsSheet() {
    const sec = this._skSec("lights");
    if (!sec) return NXS._sheetHtml.call(this, []);
    return this._nxSheet("Lights", this._lightsBody(sec, this._lightList(sec)));
  },

  _nxSheet(title, body) {
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet tall"><div class="ps-sheeth"><span class="ps-lbl">${psEsc(title)}</span>${this._skSheetClose()}</div>
        <div class="sk-lt"><div class="sk-ltc">${body}</div></div></div>`;
  },

  _lightRow(...args) {
    return NXS._lightRow.apply(this, args).replace(/>(unavailable|Unavailable)</g, ">Offline<");
  },

  /* One slim row: the machine, and when it last ran. */
  _skWasherTile(w) {
    const h = this._hass;
    const st = String(pcState(h, w.entity) || "unknown");
    const started = w.start_time && h.states[w.start_time] ? h.states[w.start_time].state : null;
    const d = started ? new Date(started.replace(" ", "T")) : null;
    const done = /done|finish|complete/i.test(st), run = /run|wash|spin|rinse/i.test(st);
    const ago = d && !isNaN(d) ? (Date.now() - d.getTime()) / 3600000 : null;
    const val = run || done ? this._humanize(st) : ago == null ? "—" : ago < 24 ? `${Math.max(0, Math.round(ago))}h ago` : `${Math.round(ago / 24)}d ago`;
    return `<button class="nx-row${done ? " done" : ""}" type="button" id="sk-c-washer" data-skc="washer" data-info="${psEsc(w.entity)}">
        <ha-icon icon="${psEsc(w.icon || "mdi:washing-machine")}"></ha-icon><span>${psEsc(w.name || "Washer")}</span><b>${psEsc(val)}</b></button>`;
  },

  /* ------------------------------------------------------------- climate --- */

  _skClimate() {
    const C = this._skClim();
    if (!C) return NXS._skClimate.call(this);
    const { sec, cur, goal, band, action, mode, outside, rooms } = C;
    const busy = action === "heating" || action === "cooling";
    const zc = sec.zones || {};
    const zones = (zc.options || []).map((z) => ({ label: z.label || z.option, t: pcNum(this._hass, z.temp), on: pcState(this._hass, zc.select) === z.option }));
    const title = this._skTitle(sec.title || "Climate", busy ? `<span class="sk-status big ${action === "heating" ? "heat" : "cool"}">${psEsc(this._humanize(action))}</span>` : "");
    const dial = `<div class="sk-card sk-pad sk-dialcard">
        <div class="sk-dial">${this._skGauge(280, 18, { inside: cur, goal, mode, ticks: false, active: busy })}
          <div class="sk-dialc big"><b>${cur == null ? "—" : Math.round(cur)}<sup>°</sup></b><span>${psEsc(this._climateSource(sec, cur))}</span></div></div>
        <div class="sk-goalrow">
          <button class="sk-pm" type="button" data-step="-1" aria-label="Lower goal"><ha-icon icon="mdi:minus"></ha-icon></button>
          <div class="g"><b>${band ? `${band[0]}–${band[1]}°` : goal == null ? "—" : goal + "°"}</b></div>
          <button class="sk-pm" type="button" data-step="1" aria-label="Raise goal"><ha-icon icon="mdi:plus"></ha-icon></button>
        </div>
        <div class="sk-ctlrows">${this._seasonHtml(sec)}${this._planHtml(sec)}${this._holdHtml(sec)}</div></div>`;
    const strip = sec.schedule ? this._schedStripHtml(sec) : "";
    const sched = strip ? `<div class="sk-card sk-pad sk-sched">${strip}</div>` : "";
    const cells = zones.map((z) => ({ label: z.label, t: z.t, on: z.on })).concat(outside == null ? [] : [{ label: "Outside", t: outside }]);
    const zoneRow = cells.length ? `<div class="sk-card nx-facts nx-zones">${cells.map((z) => `<div class="nx-fact${z.on ? " on" : ""}"><b>${z.t == null ? "—" : `${Math.round(z.t)}°`}</b><span>${psEsc(z.label)}</span></div>`).join("")}</div>` : "";
    const list = rooms.length ? `<div class="sk-card sk-pad nx-roomcard"><div class="nx-rooms">${rooms.map((x) =>
      `<button class="nx-rbtn" type="button" data-info="${psEsc(x.r.temp)}">${this._nxRoom(x)}</button>`).join("")}</div></div>` : "";
    const wave = sec.graph ? this._skWaveCard(sec) : "";
    if (this._skHas("split")) return title + this._skCols([[dial, zoneRow], [list, sched, wave]], "sk-climcols");
    return title + dial + sched + zoneRow + list + wave;
  },

  /* ---------------------------------------------------------------- joel --- */

  /* The newest word, and his voice saying it. The recording is fetched once
     when the page opens, so the tap plays inside its own gesture. */
  _nxWord() {
    const w = this._config.words;
    const st = w && w.entity && this._hass.states[w.entity];
    const word = st && st.attributes.newest_word;
    if (!word) return "";
    this._nxWordLoad(word);
    const clip = this._nxClip && this._nxClip.word === word && this._nxClip.url;
    const n = Number(st.state);
    const app = this._skApps().findIndex((a) => w.path && a.path === w.path);
    return `<div class="sk-card nx-word"><button class="nx-play" type="button" data-nxword="1"${clip ? "" : " disabled"} aria-label="Play ${psEsc(word)}"><ha-icon icon="${this._nxSaying ? "mdi:volume-high" : clip ? "mdi:play" : "mdi:account-voice"}"></ha-icon></button>
        <button class="nx-wtxt" type="button"${app < 0 ? "" : ` data-skapp="${app}"`}><b>${psEsc(word)}</b><span>${Number.isFinite(n) ? `${n} words` : "—"}</span></button></div>`;
  },

  _nxWordLoad(word) {
    const w = this._config.words, h = this._hass;
    if (!w.api || !h || typeof h.fetchWithAuth !== "function") return;
    if (this._nxClip && this._nxClip.word === word) return;
    this._nxClip = { word, url: null };
    const mine = this._nxClip;
    (async () => {
      const r = await h.fetchWithAuth(`${w.api}/words`);
      if (!r || !r.ok) return;
      const all = ((await r.json()) || {}).words || [];
      const hit = all.filter((x) => x.word === word && x.audioFile).pop();
      if (!hit) return;
      const f = await h.fetchWithAuth(`${w.api}/audio/${encodeURIComponent(hit.id)}`);
      if (!f || !f.ok) return;
      mine.url = URL.createObjectURL(await f.blob());
      this._render();
    })().catch(() => {});
  },

  _skJoelMain(N) {
    const html = NXS._skJoelMain.call(this, N);
    const word = this._nxWord();
    if (!word) return html;
    if (!this._skHas("split")) return html + word;
    const at = html.lastIndexOf("</div></div>");
    return at < 0 ? html + word : html.slice(0, at) + word + html.slice(at);
  },

  /* -------------------------------------------------------------- server --- */

  _skSysOverview(s) {
    const h = this._hass;
    const tanks = (s.meters || []).map((m) => {
      const v = pcNum(h, m.entity);
      const hot = v != null && ((m.critical_above != null && v >= m.critical_above) || (m.warn_above != null && v >= m.warn_above));
      return this._nxTank({ v, label: m.label, col: "var(--nx-tank)", cls: hot ? "low" : "" });
    }).join("");
    const stats = (s.stats || []).map((x) => {
      const v = pcNum(h, x.entity);
      return `<div class="nx-fact"><b>${v == null ? "—" : (x.digits != null ? Number(v).toFixed(x.digits) : Math.round(v))}${v != null && x.unit ? `<small>${psEsc(x.unit)}</small>` : ""}</b><span>${psEsc(x.label)}</span></div>`;
    }).join("");
    return `<div class="sk-card sk-pad"><div class="nx-tanks">${tanks}</div></div>
      ${stats ? `<div class="sk-card nx-facts">${stats}</div>` : ""}
      <div class="sk-card sk-pad sk-shellpage nx-sys">${this._syParity(s)}</div>
      <div class="sk-card sk-pad sk-shellpage nx-sys">${this._syPower(s)}</div>`;
  },

  _skSysDocker(s) {
    const all = this._syContainers().slice().sort((a, b) => (b.on - a.on) || a.name.localeCompare(b.name));
    const run = all.filter((c) => c.on).length;
    const vms = this._syVms().map((v) => `<div class="nx-ct${v.on ? "" : " off"}"><ha-icon icon="mdi:lock-outline"></ha-icon><span class="nm">${psEsc(v.name)}</span><b>${v.on ? "On" : "Off"}</b></div>`).join("");
    const rows = all.map((c) => `<div class="nx-ct${c.on ? "" : " off"}"><ha-icon icon="${psEsc(c.icon)}"></ha-icon>
        <span class="nm">${c.url ? `<button type="button" class="sk-ctlink" data-syurl="${psEsc(c.url)}">${psEsc(c.name)}</button>` : psEsc(c.name)}</span>
        ${c.on && c.restart ? `<button class="sk-rst" type="button" data-sybtn="${psEsc(c.restart)}" aria-label="Restart ${psEsc(c.name)}"><ha-icon icon="mdi:restart"></ha-icon></button>` : ""}
        <button class="sk-tog" type="button" data-sysw="${psEsc(c.id)}" aria-pressed="${c.on}" aria-label="${psEsc(c.name)}"></button></div>`).join("");
    return `<div class="sk-card nx-facts"><div class="nx-fact"><b>${run}</b><span>Running</span></div><div class="nx-fact"><b>${all.length - run}</b><span>Stopped</span></div></div>
      <div class="sk-card sk-pad nx-cts">${vms}${rows}</div>`;
  },

  /* Unraid's own log: the level is the icon's colour, so the row is the subject. */
  _syAlerts(s) {
    const html = NXS._syAlerts.call(this, s);
    return html.replace(/<span class="ps-dotc (\w+)"><\/span>/g, (m, c) => `<ha-icon class="${c}" icon="${c === "info" ? "mdi:information-outline" : "mdi:alert-outline"}"></ha-icon>`)
      .replace(/<span class="ps-symeta">[^<]*<\/span>/g, "").replace(/<div class="ps-sysub">[^<]*<\/div>/g, "").replace(/ ↗/g, "");
  },

  /* Shares sit on a pool, so twelve of them only ever say two numbers. The
     pool's own bar already says it; what is left is their names. */
  _skSysStorage(s) {
    return NXS._skSysStorage.call(this, s).replace(/(<div class="sk-shares">)([\s\S]*?)(<\/div>)/, (m, a, b, c) => a + b.replace(/<small>[^<]*<\/small>/g, "") + c)
      .replace(/([\d.]+) ([GT]B) of ([\d.]+) \2/g, (m, a, u, b) => (u === "GB" ? `${Math.round(a)} of ${Math.round(b)} GB` : `${a} of ${b} ${u}`));
  },

  _syPerf(s) {
    const h = this._hass, pf = s.perf || {};
    const num = (id) => (id ? pcNum(h, id) : null);
    const cpu = num(pf.cpu), ram = num(pf.ram), gpu = num(pf.gpu_util);
    const fact = (v, u, l) => (v == null ? "" : `<div class="nx-fact"><b>${Math.round(v)}<small>${u}</small></b><span>${l}</span></div>`);
    const unit = (id) => { const st = h.states[id]; return (st && st.attributes.unit_of_measurement) || ""; };
    const pw = pf.power || {};
    const facts = [fact(num(pf.gpu_temp), unit(pf.gpu_temp), "GPU"), fact(num(pf.board_temp), unit(pf.board_temp), "Board"),
      fact(num(pw.watts), " W", "Power")].join("");
    const fans = (pf.fans || []).map((id, i) => {
      const v = pcNum(h, id);
      if (v == null) return "";
      const st = h.states[id], rpm = Number(st.attributes.rpm);
      return `<button class="nx-fan" type="button" data-info="${psEsc(id)}"><span>Fan ${i + 1}</span><span class="nx-bar"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></span><b>${rpm > 0 ? `${rpm}` : v > 0 ? "no tach" : "off"}</b></button>`;
    }).join("");
    const seen = [];
    const net = (pf.network || []).map((n) => {
      const rx = pcNum(h, n.rx), tx = pcNum(h, n.tx);
      if (rx == null && tx == null) return "";
      const key = `${Math.round(rx)}/${Math.round(tx)}`;
      if (seen.includes(key)) return "";
      seen.push(key);
      return `<div class="nx-nio"><span>${psEsc(n.name)}</span><b>↓ ${rx == null ? "—" : Math.round(rx)}</b><b>↑ ${tx == null ? "—" : Math.round(tx)}</b></div>`;
    }).join("");
    return `<div class="nx-tanks">${this._nxTank({ v: cpu, label: "Processor", col: "var(--nx-tank)", cls: cpu >= 90 ? "low" : "" })}${this._nxTank({ v: ram, label: "Memory", col: "var(--nx-tank)", cls: ram >= 90 ? "low" : "" })}${pf.gpu_util ? this._nxTank({ v: gpu, label: "Graphics", col: "var(--nx-tank)" }) : ""}</div>
      ${facts ? `<div class="nx-facts nx-in">${facts}</div>` : ""}
      ${this._syCpuGraph ? this._syCpuGraph(pf) : ""}
      <div class="nx-fans">${fans}</div>${net}`;
  },

  /* ------------------------------------------------------------ gestures --- */

  /* A volume column stands in a page that scrolls the same way it slides, so
     a finger has to HOLD (still, 170ms) before the column is its own; until
     then the page owns the touch. A tap picks the room. A mouse may drag at
     once. Nothing is sent until the finger lifts, and a cancel puts the old
     level back. */
  _nxBind() {
    const root = this.shadowRoot;
    const rem = root.getElementById("sk-remote");
    const rc = rem && rem.firstElementChild;
    if (rc && !rc.hasAttribute("data-nx")) { rc.setAttribute("data-nx", ""); if (rc._render && rc._hass) rc._render(); }
    root.querySelectorAll("[data-nxsearch]").forEach((b) => {
      if (b._nx) return; b._nx = 1;
      b.addEventListener("click", () => {
        this._nxSearch = !this._nxSearch;
        if (!this._nxSearch) { this._query = ""; this._results = null; }
        this._render();
        const q = this._nxSearch && root.getElementById("ps-q");
        if (q) q.focus();
      });
    });
    root.querySelectorAll("[data-nxword]").forEach((b) => {
      if (b._nx) return; b._nx = 1;
      b.addEventListener("click", () => {
        const u = this._nxClip && this._nxClip.url;
        if (!u) return;
        const au = this._nxAudio || (this._nxAudio = new Audio());
        au.src = u;
        const done = () => { this._nxSaying = false; this._render(); };
        au.onended = done; au.onerror = done;
        this._nxSaying = true;
        const p = au.play();
        if (p && p.catch) p.catch(done);
        this._render();
      });
    });
    root.querySelectorAll("[data-nxpick]").forEach((b) => { if (!b._nx) { b._nx = 1; this._nxVolBind(b); } });
  },

  _nxVolBind(el) {
    const ent = el.dataset.nxvol, pick = el.dataset.nxpick;
    const fill = el.querySelector("i"), num = el.querySelector("b");
    const was = Number(el.getAttribute("aria-valuenow"));
    let y0 = 0, x0 = 0, armed = false, live = false, moved = false, v = was, timer = null;
    const paint = (n) => { fill.style.height = `${n}%`; num.textContent = String(n); el.setAttribute("aria-valuenow", n); };
    const at = (y) => { const r = el.getBoundingClientRect(); return Math.round(Math.max(0, Math.min(1, (r.bottom - y) / r.height)) * 100); };
    const send = (n) => this._hass.callService("media_player", "volume_set", { entity_id: ent, volume_level: n / 100 });
    const arm = () => { armed = true; this._dragging = true; el.classList.add("grab"); };
    const end = (keep) => {
      clearTimeout(timer);
      if (!live) return;
      live = false;
      el.classList.remove("grab");
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("pointermove", move);
      if (armed) this._dragging = false;
      if (armed && moved && keep) send(v);
      else if (armed && !keep) paint(was);
      else if (keep && !moved) this._nxPick(pick);
      armed = false;
    };
    const move = (e) => {
      const dy = Math.abs(e.clientY - y0), dx = Math.abs(e.clientX - x0);
      if (!armed) {
        if (dy < 8 && dx < 8) return;
        moved = true;
        if (e.pointerType === "mouse" && dy > dx && ent) arm();
        else { end(false); return; }
      }
      if (dy > 3) moved = true;
      if (moved) { v = at(e.clientY); paint(v); }
    };
    const up = () => end(true), cancel = () => end(false);
    el.addEventListener("pointerdown", (e) => {
      if (e.button || live) return;
      live = true; armed = false; moved = false; v = was; y0 = e.clientY; x0 = e.clientX;
      if (ent && e.pointerType !== "mouse") timer = setTimeout(arm, 170);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
    });
    /* once held, the page must stop scrolling: only a non-passive touchmove can say so */
    el.addEventListener("touchmove", (e) => { if (armed && e.cancelable) e.preventDefault(); }, { passive: false });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("keydown", (e) => {
      const step = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key];
      if (step && ent) { e.preventDefault(); v = Math.max(0, Math.min(100, Number(el.getAttribute("aria-valuenow")) + step)); paint(v); send(v); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this._nxPick(pick); }
    });
  },

  _nxPick(entity) {
    const b = [...this.shadowRoot.querySelectorAll("[data-pick]")].find((x) => x.dataset.pick === entity);
    if (b) b.click();
  },
});
