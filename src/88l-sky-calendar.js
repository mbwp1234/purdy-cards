/* ==========================================================================
 * Calendar + reminders on Skylight (v1.140.0).
 *
 * Picked from a board of real renders (2026-12-12). Every calendar the house
 * has, and a set of reminder lists that Siri can write to, drawn the
 * Skylight way: one graphic and one number a tile, nothing that shouts.
 *
 *   calendar:
 *     days: 14
 *     people: {b: {name, person}, t: {name, person}}
 *     calendars: [{entity, who: b|t|family, kind: personal|shared|work|birthday|holiday}]
 *     lists:     [{entity, who: b|t|house, work?: true}]
 *     workday:   binary_sensor.workday_sensor
 *     work_zones: [zone.work, ...]
 *
 * Surfaces:
 *   hero chip   only when something starts within 3h or is happening now,
 *               and it carries the COUNTDOWN — the tile below has the clock
 *               time, and a chip must not repeat the line beside it.
 *   two tiles   Calendar (today as a ribbon, the next time, its title) and
 *               Reminders (one dot per owner with their count).
 *   week dots   under each day of the weather week, up to three.
 *   sheet "cal" a week strip, the picked day's agenda, the reminders.
 *   sheet "todoedit"  list · when · where (+ arriving/leaving, who is alerted)
 *               · repeat. Writes the same description tags the Siri script
 *               (script.house_reminder) and the location automation use:
 *               "place:<zone> arrive|leave · alert:b|t|first · repeat:dy|wk|mo|yr".
 *   desk page   the sidebar's Calendar: seven columns and the reminders.
 *   pad         the morning face's "Today" lanes; the day face's tile.
 *
 * THE CALM RULES. Work never shows on Home: it is a lens (Home | Work) the
 * sheet opens on by itself only for someone standing in a work zone on a
 * workday. Nothing is ever red: a reminder that slipped rolls forward to
 * Today rather than turning "Overdue". Home carries three reminders at most.
 *
 * Events are read-only here — the calendars are Google's. Reminders are the
 * house's own (local_todo), so they can be added, ticked, edited and removed.
 *
 * MISSING IS NOT EMPTY. A day with no events says "Free" only once every
 * calendar has answered; a calendar that will not answer, or whose entity is
 * unavailable, turns the tile amber and hatched and names "Reconnect", with a
 * route to the integration. A list that has not loaded is a dash, not a 0.
 *
 * The same event on two calendars (the shared one and someone's own) is
 * drawn once with a merged mark: starts within 5 minutes, one of them on a
 * SHARED calendar, and the titles share a real word ("Sam's 3rd Birthday
 * Party" / "Sam's Bday Party"). Two people's own calendars never merge —
 * both going is two facts.
 * ========================================================================== */

const SK_CAL_COL = { b: "var(--sk-nas)", t: "var(--sk-media)", family: "var(--sk-lamp)", house: "var(--sk-litter)" };
const SK_CAL_REP = { dy: "Daily", wk: "Weekly", mo: "Monthly", yr: "Yearly" };
const SK_CAL_DAY = 864e5;

function skCalT(s) {
  const v = String(s || "");
  return new Date(v.length <= 10 ? v + "T00:00:00" : v).getTime();
}

function skCalEvent(ev, cal) {
  const s = ev && ev.start && (ev.start.dateTime || ev.start.date);
  if (!s) return null;
  const allDay = !ev.start.dateTime;
  const t0 = skCalT(s);
  if (!Number.isFinite(t0)) return null;
  const e = ev.end && (ev.end.dateTime || ev.end.date);
  let t1 = e ? skCalT(e) : NaN;
  if (!(t1 > t0)) t1 = t0 + (allDay ? SK_CAL_DAY : 36e5);
  const who = cal.who || "family";
  const kind = cal.kind || (who === "family" ? "shared" : "personal");
  return { title: pcEvTitle(ev.summary || "Busy"), t0, t1, allDay, who, kind, cals: [cal.entity], loc: ev.location || "", merged: false };
}

function skCalWords(t) {
  return new Set(String(t || "").toLowerCase().replace(/['’]s\b/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
}

function skCalShare(a, b) {
  const A = skCalWords(a);
  for (const w of skCalWords(b)) if (A.has(w)) return true;
  return false;
}

function skCalMerge(evs) {
  const list = evs.slice().sort((a, b) => a.t0 - b.t0 || (b.t1 - b.t0) - (a.t1 - a.t0));
  const out = [];
  list.forEach((e) => {
    const twin = out.find((o) => o.allDay === e.allDay && Math.abs(o.t0 - e.t0) <= 5 * 60e3 &&
      o.kind !== "work" && e.kind !== "work" && (o.kind === "shared" || e.kind === "shared") && skCalShare(o.title, e.title));
    if (twin) {
      twin.cals = twin.cals.concat(e.cals);
      twin.merged = true;
      twin.t1 = Math.max(twin.t1, e.t1);
      if (e.kind === "shared" && twin.kind !== "shared") { twin.title = e.title; twin.kind = "shared"; twin.who = "family"; }
      return;
    }
    out.push({ ...e });
  });
  return out;
}

/* A reminder, read back from local_todo. The tags ride the description. */
function skTodoItem(it, L) {
  const toks = String((it && it.description) || "").split(" · ").map((s) => s.trim()).filter(Boolean);
  const tag = (k) => { const t = toks.find((x) => x.indexOf(k + ":") === 0); return t ? t.slice(k.length + 1).trim() : null; };
  const pl = (tag("place") || "").split(/\s+/);
  return {
    list: L.entity, who: L.who || "house", work: !!L.work, uid: it.uid, title: it.summary || "",
    done: it.status === "completed", due: it.due || null,
    zone: /^zone\./.test(pl[0] || "") ? pl[0] : null, mode: pl[1] === "leave" ? "leave" : "arrive",
    alert: tag("alert"), rep: SK_CAL_REP[tag("repeat")] ? tag("repeat") : null,
    note: toks.filter((x) => !/^(place|alert|repeat|sent):/.test(x)).join(" · "),
  };
}

/* The description back out of a draft. "sent:" is the automation's own stamp
   and is dropped on any edit, so a moved reminder can alert again. */
function skTodoDesc(d) {
  const p = [];
  if (d.zone) p.push(`place:${d.zone} ${d.mode === "leave" ? "leave" : "arrive"}`, `alert:${d.alert || "first"}`);
  if (d.rep && SK_CAL_REP[d.rep]) p.push(`repeat:${d.rep}`);
  if (d.note) p.push(d.note);
  return p.join(" · ");
}

function skTodoDueMs(due) {
  if (!due) return null;
  const t = skCalT(due);
  return Number.isFinite(t) ? t : null;
}

/* One period on from the due date — or from today, when it slipped or had
   none: a weekly chore done late is due a week from when it was done. */
function skTodoNext(due, rep, nowMs) {
  const today = new Date(nowMs); today.setHours(0, 0, 0, 0);
  const dm = skTodoDueMs(due);
  const b = new Date(dm != null && dm > today.getTime() ? dm : today.getTime());
  b.setHours(0, 0, 0, 0);
  const day = b.getDate();
  if (rep === "dy") b.setDate(day + 1);
  else if (rep === "wk") b.setDate(day + 7);
  else if (rep === "mo") { b.setDate(1); b.setMonth(b.getMonth() + 1); b.setDate(Math.min(day, 28)); }
  else if (rep === "yr") { b.setDate(1); b.setFullYear(b.getFullYear() + 1); b.setDate(Math.min(day, 28)); }
  else return null;
  return pcDayKey(b.getTime());
}

function skCalClock(ms, withMin) {
  const d = new Date(ms);
  const h = d.getHours() % 12 || 12, m = d.getMinutes();
  return { n: m || withMin ? `${h}:${String(m).padStart(2, "0")}` : String(h), ap: d.getHours() < 12 ? "am" : "pm" };
}

function skCalSpan(min) {
  const m = Math.max(1, Math.round(min));
  return m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
}

Object.assign(PurdySkyCard.prototype, {

  _skNow() { return this._nowMs ? this._nowMs() : Date.now(); },

  _skCalCfg() {
    const c = this._config && this._config.calendar;
    if (!c || typeof c !== "object") return null;
    const norm = (x) => (typeof x === "string" ? { entity: x } : x);
    const cals = (Array.isArray(c.calendars) ? c.calendars : []).map(norm).filter((x) => x && /^calendar\./.test(x.entity || ""));
    const lists = (Array.isArray(c.lists) ? c.lists : []).map(norm).filter((x) => x && /^todo\./.test(x.entity || ""));
    if (!cals.length && !lists.length) return null;
    const days = Number(c.days);
    return {
      cals, lists, people: c.people && typeof c.people === "object" ? c.people : {},
      days: Number.isFinite(days) ? Math.max(7, Math.min(31, Math.round(days))) : 14,
      workday: c.workday || null, work_zones: Array.isArray(c.work_zones) ? c.work_zones : [],
    };
  },

  /* ------------------------------------------------------------- data --- */

  /* Rides the clock the card already ticks: the calendars every 15 minutes,
     the lists whenever a list's own state moves (its open count) and every 5. */
  _skCalTick() {
    const C = this._skCalCfg();
    if (!C || !this._hass) return;
    const now = this._skNow();
    if (C.cals.length && !this._skCalBusy && (!this._skCalAt || now - this._skCalAt > 15 * 60e3)) this._skCalLoad();
    const sig = C.lists.map((l) => { const st = this._hass.states[l.entity]; return st ? st.state + "@" + st.last_updated : "~"; }).join("|");
    if (C.lists.length && !this._skTdBusy && (sig !== this._skTdSig || !this._skTdAt || now - this._skTdAt > 5 * 60e3)) {
      this._skTdSig = sig;
      this._skTodoLoad();
    }
  },

  async _skCalLoad() {
    const C = this._skCalCfg();
    if (!C || !this._hass || !this._hass.callApi) return;
    this._skCalBusy = true;
    this._skCalAt = this._skNow();
    const start = new Date(this._skCalAt); start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + C.days * SK_CAL_DAY);
    const evs = [], err = {};
    await Promise.all(C.cals.map(async (cal) => {
      try {
        const res = await this._hass.callApi("GET", `calendars/${cal.entity}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`);
        (Array.isArray(res) ? res : []).forEach((ev) => { const e = skCalEvent(ev, cal); if (e) evs.push(e); });
      } catch (e) { err[cal.entity] = true; }
    }));
    this._skCalEv = skCalMerge(evs);
    this._skCalErr = err;
    this._skCalBusy = false;
    this._last = null;
    this._render();
  },

  async _skTodoLoad() {
    const C = this._skCalCfg();
    if (!C || !this._hass || !this._hass.callWS) return;
    this._skTdBusy = true;
    this._skTdAt = this._skNow();
    const out = {}, err = {};
    await Promise.all(C.lists.map(async (L) => {
      try {
        const r = await this._hass.callWS({ type: "todo/item/list", entity_id: L.entity });
        out[L.entity] = ((r && r.items) || []).map((it) => skTodoItem(it, L));
      } catch (e) { err[L.entity] = true; }
    }));
    this._skTd = out;
    this._skTdErr = err;
    this._skTdBusy = false;
    this._last = null;
    this._render();
  },

  /* Broken = would not answer, or the entity itself is unavailable (Google
     wants the sign-in again). A calendar that answered with nothing is fine. */
  _skCalBroken() {
    const C = this._skCalCfg();
    if (!C) return [];
    const h = this._hass;
    return C.cals.filter((c) => (this._skCalErr || {})[c.entity] || (h && h.states[c.entity] && h.states[c.entity].state === "unavailable"));
  },

  _skCalLens() {
    if (this._skCalLensPick) return this._skCalLensPick;
    return this._skCalAutoWork() ? "work" : "home";
  },

  /* The sheet opens on Work by itself only for the person looking at it,
     standing in a work zone, on a workday. Everyone else gets Home. */
  _skCalAutoWork() {
    const C = this._skCalCfg(), h = this._hass;
    if (!C || !h || !C.work_zones.length) return false;
    if (C.workday && pcState(h, C.workday) !== "on") return false;
    const uid = h.user && h.user.id;
    const me = Object.values(C.people).map((p) => p && h.states[p.person]).find((st) => st && st.attributes && st.attributes.user_id === uid);
    if (!me) return false;
    const names = C.work_zones.map((z) => h.states[z] && h.states[z].attributes.friendly_name).filter(Boolean);
    return names.indexOf(me.state) >= 0;
  },

  _skCalEvents(lens) {
    const L = lens || "home";
    return (this._skCalEv || []).filter((e) => (L === "work" ? e.kind === "work" : e.kind !== "work"));
  },

  _skCalDay(ms, lens) {
    const a = new Date(ms); a.setHours(0, 0, 0, 0);
    const t0 = a.getTime(), t1 = t0 + SK_CAL_DAY;
    return this._skCalEvents(lens).filter((e) => e.t0 < t1 && e.t1 > t0)
      .sort((x, y) => (y.allDay - x.allDay) || x.t0 - y.t0);
  },

  /* What is happening now, else the next thing today, among timed events. */
  _skCalNext(now) {
    const end = new Date(now); end.setHours(24, 0, 0, 0);
    const ev = this._skCalEvents("home").filter((e) => !e.allDay && e.t1 > now && e.t0 < end.getTime());
    const cur = ev.find((e) => e.t0 <= now);
    return cur ? { e: cur, now: true } : ev.length ? { e: ev[0], now: false } : null;
  },

  _skTodos(lens, who) {
    const C = this._skCalCfg();
    if (!C || !this._skTd) return null;
    const hide = this._skTdHide || {};
    const all = [];
    C.lists.forEach((L) => {
      if ((lens === "work") !== !!L.work) return;
      if (who && who !== "all" && (L.who || "house") !== who) return;
      (this._skTd[L.entity] || []).forEach((it) => { if (!it.done && !hide[it.uid]) all.push(it); });
    });
    return all.sort((a, b) => {
      const x = skTodoDueMs(a.due), y = skTodoDueMs(b.due);
      if ((x == null) !== (y == null)) return x == null ? 1 : -1;
      return (x == null ? 0 : x - y) || a.title.localeCompare(b.title);
    });
  },

  _skCalWho(who) { return SK_CAL_COL[who] || SK_CAL_COL.family; },

  /* A face for an owner: their photo, a house glyph, or a shared dot. */
  _skCalFace(who, cls) {
    const C = this._skCalCfg() || { people: {} };
    const p = C.people[who];
    const st = p && this._hass && this._hass.states[p.person];
    const pic = st && st.attributes && st.attributes.entity_picture;
    const c = this._skCalWho(who);
    if (pic) return `<span class="sk-calface ${cls || ""}" style="--c:${c}"><img src="${psEsc(pic)}" alt=""/></span>`;
    if (p) return `<span class="sk-calface ${cls || ""}" style="--c:${c}"><b>${psEsc(String(p.name || who).charAt(0))}</b></span>`;
    if (who === "house") return `<span class="sk-calface glyph ${cls || ""}" style="--c:${c}"><ha-icon icon="mdi:home-variant"></ha-icon></span>`;
    return `<span class="sk-calface dot ${cls || ""}" style="--c:${c}"></span>`;
  },

  _skCalWhoName(who) {
    const C = this._skCalCfg() || { people: {} };
    const p = C.people[who];
    return p && p.name ? p.name : who === "house" ? "House" : "Family";
  },

  /* -------------------------------------------------------- home: chip --- */

  _skCalChip() {
    if (!this._skCalCfg()) return "";
    this._skCalTick();
    const now = this._skNow();
    const n = this._skCalNext(now);
    if (!n) return "";
    const mins = n.now ? (n.e.t1 - now) / 60e3 : (n.e.t0 - now) / 60e3;
    if (!n.now && mins > 180) return "";
    const txt = n.now ? `${skCalSpan(mins)} left` : `in ${skCalSpan(mins)}`;
    return `<button class="ps-chip sk-ichip sk-calchip" type="button" data-sheet="cal" aria-label="${psEsc(n.e.title)}, ${psEsc(txt)}"><ha-icon icon="mdi:calendar-clock"></ha-icon><span>${psEsc(txt)}</span></button>`;
  },

  /* ------------------------------------------------------- home: tiles --- */

  /* Today from 7am to 10pm as one strip: a block per timed event in its
     owner's colour, and the now tick. Before 7 or after 10 the strip still
     shows the day; the tick just sits at its end. */
  _skCalRibbon(now) {
    const a = new Date(now); a.setHours(7, 0, 0, 0);
    const t0 = a.getTime(), span = 15 * 36e5;
    const x = (t) => Math.max(0, Math.min(100, ((t - t0) / span) * 100));
    const blocks = this._skCalDay(now, "home").filter((e) => !e.allDay).map((e) => {
      const l = x(e.t0), w = Math.max(3, x(e.t1) - l);
      return `<rect x="${l.toFixed(1)}" y="2" width="${w.toFixed(1)}" height="10" rx="3" style="fill:${this._skCalWho(e.who)}" class="${e.t1 <= now ? "past" : ""}"/>`;
    }).join("");
    return `<svg class="sk-calrib" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true"><rect x="0" y="5" width="100" height="4" rx="2" class="trk"/>${blocks}<rect x="${(x(now) - 0.6).toFixed(1)}" y="0" width="1.2" height="14" class="now"/></svg>`;
  },

  _skCalTile() {
    const C = this._skCalCfg();
    if (!C || !C.cals.length) return "";
    this._skCalTick();
    const now = this._skNow();
    const broken = this._skCalBroken();
    const ico = `<span class="sk-ico" style="--c:var(--sk-lamp)"><ha-icon icon="mdi:calendar-clock"></ha-icon></span>`;
    if (broken.length && broken.length === C.cals.length) {
      return `<button class="sk-tile sk-caltile err" type="button" data-sheet="cal" aria-label="Calendar needs reconnecting">
          <span class="sk-trow">${ico}<span class="sk-calhatch"></span></span>
          <span class="sk-tv"><b class="ps-nodata">—</b></span><span class="sk-tlab">Reconnect calendar</span></button>`;
    }
    if (!this._skCalEv) {
      return `<button class="sk-tile sk-caltile" type="button" data-sheet="cal" aria-label="Calendar, loading">
          <span class="sk-trow">${ico}</span><span class="sk-tv"><b class="ps-nodata">—</b></span><span class="sk-tlab">Calendar</span></button>`;
    }
    const n = this._skCalNext(now);
    let tv, lab, aria;
    if (n && n.now) {
      tv = `<b>${psEsc(skCalSpan((n.e.t1 - now) / 60e3))}</b><small>left</small>`;
      lab = n.e.title; aria = `Now: ${n.e.title}`;
    } else if (n) {
      const k = skCalClock(n.e.t0);
      tv = `<b>${k.n}</b><small>${k.ap}</small>`;
      lab = n.e.title; aria = `Next: ${n.e.title} at ${k.n}${k.ap}`;
    } else {
      const tom = new Date(now); tom.setHours(24, 0, 0, 0);
      const t = this._skCalDay(tom.getTime(), "home").filter((e) => !e.allDay)[0];
      tv = `<b>Free</b>`;
      lab = t ? `Tomorrow ${skCalClock(t.t0).n}${skCalClock(t.t0).ap} · ${t.title}` : "Rest of today";
      aria = `Free the rest of today${t ? `, tomorrow ${t.title}` : ""}`;
    }
    return `<button class="sk-tile sk-caltile${broken.length ? " part" : ""}" type="button" data-sheet="cal" aria-label="${psEsc(aria)}">
        <span class="sk-trow">${ico}${this._skCalRibbon(now)}</span>
        <span class="sk-tv">${tv}</span><span class="sk-tlab">${psEsc(lab)}</span></button>`;
  },

  _skTodoTile() {
    const C = this._skCalCfg();
    if (!C || !C.lists.length) return "";
    this._skCalTick();
    const items = this._skTodos("home", "all");
    const ico = `<span class="sk-ico" style="--c:var(--sk-litter)"><ha-icon icon="mdi:check-circle"></ha-icon></span>`;
    if (!items) {
      return `<button class="sk-tile sk-tdtile" type="button" data-sheet="cal" aria-label="Reminders, loading">
          <span class="sk-trow">${ico}</span><span class="sk-tv"><b class="ps-nodata">—</b></span><span class="sk-tlab">Reminders</span></button>`;
    }
    const by = {};
    items.forEach((it) => { by[it.who] = by[it.who] ? by[it.who] + 1 : 1; });
    const dots = ["b", "t", "house"].filter((w) => by[w]).map((w) => `<i style="--c:${this._skCalWho(w)}" title="${psEsc(this._skCalWhoName(w))}">${by[w]}</i>`).join("");
    return `<button class="sk-tile sk-tdtile" type="button" data-sheet="cal" aria-label="${items.length} reminders">
        <span class="sk-trow">${ico}<span class="sk-tddots">${dots}</span></span>
        <span class="sk-tv"><b>${items.length}</b><small>to do</small></span>
        <span class="sk-tlab">${psEsc(items.length ? items[0].title : "All clear")}</span></button>`;
  },

  /* Up to three dots for a day of the weather week, in owners' colours. */
  _skCalDots(ms) {
    if (!this._skCalCfg() || !this._skCalEv) return [];
    return this._skCalDay(ms, "home").filter((e) => e.kind !== "holiday").slice(0, 3).map((e) => this._skCalWho(e.who));
  },

  /* ------------------------------------------------------ the cal sheet --- */

  /* Which of the strip's seven days is picked: today unless a day was tapped. */
  _skCalDayIx() { const n = Number(this._skCalPick); return Number.isFinite(n) ? n : 0; },

  _skCalSeg() {
    const lens = this._skCalLens();
    return `<div class="sk-seg sm sk-calseg" role="tablist">${[["home", "Home"], ["work", "Work"]].map(([k, l]) =>
      `<button type="button" role="tab" data-skcallens="${k}" aria-selected="${k === lens}">${l}</button>`).join("")}</div>`;
  },

  _skCalStrip(lens) {
    const now = this._skNow();
    const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
    const pick = Math.max(0, Math.min(6, this._skCalDayIx()));
    return `<div class="sk-calstrip">${Array.from({ length: 7 }, (_, i) => {
      const t = new Date(d0); t.setDate(d0.getDate() + i);
      const ev = this._skCalDay(t.getTime(), lens).filter((e) => e.kind !== "holiday").slice(0, 3);
      return `<button type="button" data-skcalday="${i}" class="${i === pick ? "on" : ""}${i === 0 ? " td" : ""}" aria-pressed="${i === pick}">
          <small>${psEsc(i === 0 ? "Today" : t.toLocaleDateString([], { weekday: "short" }))}</small><b>${t.getDate()}</b>
          <span class="dots">${ev.map((e) => `<i style="background:${this._skCalWho(e.who)}"></i>`).join("")}</span></button>`;
    }).join("")}</div>`;
  },

  _skCalRow(e, now) {
    const past = e.t1 <= now, cur = !e.allDay && e.t0 <= now && e.t1 > now;
    const k = skCalClock(e.t0);
    const tm = e.allDay ? `<span class="tm ad">All day</span>` : `<span class="tm">${k.n}<small>${k.ap}</small></span>`;
    const end = skCalClock(e.t1);
    const sub = e.allDay ? (e.kind === "birthday" ? "Birthday" : e.kind === "holiday" ? "Holiday" : "")
      : cur ? `${skCalSpan((e.t1 - now) / 60e3)} left` : `until ${end.n}${end.ap}`;
    const loc = e.loc ? String(e.loc).split(",")[0] : "";
    const glyph = e.kind === "birthday" ? `<ha-icon class="kg" icon="mdi:cake-variant"></ha-icon>` : "";
    return `<div class="sk-calev${past ? " past" : ""}${cur ? " now" : ""}" style="--c:${this._skCalWho(e.who)}">
        ${tm}<i class="bar"></i><span class="tx"><b>${glyph}${psEsc(e.title)}</b>${sub || loc ? `<small>${psEsc([sub, loc].filter(Boolean).join(" · "))}</small>` : ""}</span>
        ${e.merged ? `<ha-icon class="mg" icon="mdi:link-variant" title="On ${e.cals.length} calendars"></ha-icon>` : ""}${e.who === "family" ? "" : this._skCalFace(e.who, "sm")}</div>`;
  },

  _skTodoWhen(it, now) {
    const dm = skTodoDueMs(it.due);
    const parts = [];
    if (dm != null) {
      const today = new Date(now); today.setHours(0, 0, 0, 0);
      const days = Math.round((new Date(dm).setHours(0, 0, 0, 0) - today.getTime()) / SK_CAL_DAY);
      /* Slipped rolls forward: yesterday's reminder is today's, never "overdue". */
      parts.push(days <= 0 ? "Today" : days === 1 ? "Tomorrow" : days < 7 ? new Date(dm).toLocaleDateString([], { weekday: "short" })
        : new Date(dm).toLocaleDateString([], { month: "short", day: "numeric" }));
    }
    if (it.zone) {
      const z = this._hass && this._hass.states[it.zone];
      parts.push(`${it.mode === "leave" ? "leaving" : "at"} ${z ? z.attributes.friendly_name : it.zone.replace(/^zone\./, "")}`);
    }
    return parts.join(" · ");
  },

  _skTodoRow(it, now) {
    const id = `${it.list}|${it.uid}`;
    const sub = this._skTodoWhen(it, now);
    return `<div class="sk-tdrow" style="--c:${this._skCalWho(it.who)}">
        <button class="ck" type="button" data-sktddone="${psEsc(id)}" aria-label="Done: ${psEsc(it.title)}"><ha-icon icon="mdi:check"></ha-icon></button>
        <button class="tx" type="button" data-sktdedit="${psEsc(id)}"><b>${psEsc(it.title)}</b>${sub || it.rep ? `<small>${psEsc(sub)}${it.rep ? `${sub ? " " : ""}<ha-icon icon="mdi:repeat"></ha-icon>` : ""}</small>` : ""}</button>
        ${this._skCalFace(it.who, "sm")}</div>`;
  },

  _skTodoChips(lens) {
    const C = this._skCalCfg();
    const owners = [];
    C.lists.forEach((L) => { if ((lens === "work") === !!L.work && owners.indexOf(L.who || "house") < 0) owners.push(L.who || "house"); });
    const pick = owners.indexOf(this._skTdWho) >= 0 ? this._skTdWho : "all";
    if (owners.length < 2) return "";
    return `<div class="sk-tdchips">${["all"].concat(owners).map((w) =>
      `<button type="button" class="ps-chip${w === pick ? " on" : ""}" data-sktdwho="${w}" aria-pressed="${w === pick}">${w === "all" ? "All" : psEsc(this._skCalWhoName(w))}</button>`).join("")}</div>`;
  },

  _skTodoBlock(lens, max) {
    const C = this._skCalCfg();
    if (!C || !C.lists.length) return "";
    const now = this._skNow();
    const owners = C.lists.filter((L) => (lens === "work") === !!L.work).map((L) => L.who || "house");
    const who = owners.indexOf(this._skTdWho) >= 0 ? this._skTdWho : "all";
    const items = this._skTodos(lens, who);
    const add = `<button class="sk-caladd" type="button" data-sktdnew="1" aria-label="Add a reminder"><ha-icon icon="mdi:plus"></ha-icon></button>`;
    const head = `<div class="sk-calsub"><span>Reminders</span>${add}</div>${this._skTodoChips(lens)}`;
    if (!items) return `${head}<div class="sk-empty">${Object.keys(this._skTdErr || {}).length ? "The reminder lists would not load" : "Reading the lists…"}</div>`;
    if (!items.length) return `${head}<div class="sk-calfree"><ha-icon icon="mdi:check-circle"></ha-icon><span>All clear</span></div>`;
    const shown = max ? items.slice(0, max) : items;
    return `${head}<div class="sk-tdlist">${shown.map((it) => this._skTodoRow(it, now)).join("")}</div>${
      max && items.length > max ? `<button class="sk-calmore" type="button" data-sheet="cal">${items.length - max} more</button>` : ""}`;
  },

  _skCalToast() {
    const u = this._skUndo;
    if (!u || this._skNow() - u.at > 5000) return "";
    return `<div class="sk-caltoast" role="status"><ha-icon icon="mdi:check-circle"></ha-icon><span>${psEsc(u.it.rep ? "Next one set" : "Done")}</span><button type="button" data-sktdundo="1">Undo</button></div>`;
  },

  _skCalReconnect() {
    const b = this._skCalBroken();
    if (!b.length) return "";
    return `<a class="sk-calrecon" href="/config/integrations/integration/google" target="_top"><span class="sk-calhatch"></span><span><b>${b.length === 1 ? psEsc(pcName(this._hass, b[0].entity)) : `${b.length} calendars`}</b><small>Not answering · tap to reconnect</small></span><ha-icon icon="mdi:chevron-right"></ha-icon></a>`;
  },

  _skCalAgenda(lens, ms) {
    const now = this._skNow();
    if (!this._skCalEv) return `<div class="sk-empty">Reading the calendars…</div>`;
    const evs = this._skCalDay(ms, lens);
    if (!evs.length) {
      const C = this._skCalCfg();
      const allOk = this._skCalBroken().length === 0 || this._skCalBroken().length < C.cals.length;
      return allOk ? `<div class="sk-calfree"><ha-icon icon="mdi:weather-sunny"></ha-icon><span>Free</span></div>` : "";
    }
    return `<div class="sk-callist">${evs.map((e) => this._skCalRow(e, now)).join("")}</div>`;
  },

  _skCalSheet() {
    if (!this._skCalCfg()) return "";
    this._skCalTick();
    const lens = this._skCalLens();
    const now = this._skNow();
    const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + Math.max(0, Math.min(6, this._skCalDayIx())));
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet tall sk-calsheet">
        <div class="ps-sheeth"><span class="ps-lbl">Calendar</span>${this._skCalSeg()}${this._skSheetClose()}</div>
        <div class="sk-calbody">
          ${this._skCalReconnect()}
          ${this._skCalStrip(lens)}
          ${this._skCalAgenda(lens, d.getTime())}
          ${this._skTodoBlock(lens)}
          ${this._skCalToast()}
        </div>
      </div>`;
  },

  /* ------------------------------------------------------- edit sheet --- */

  _skTdOpen(list, uid) {
    const C = this._skCalCfg();
    if (!C) return;
    const it = uid ? ((this._skTd || {})[list] || []).find((x) => x.uid === uid) : null;
    const lens = this._skCalLens();
    const def = C.lists.find((L) => (lens === "work") === !!L.work && L.who === this._skCalMe()) ||
      C.lists.find((L) => (lens === "work") === !!L.work) || C.lists[0];
    const L = C.lists.find((x) => x.entity === (it ? it.list : def.entity)) || def;
    this._skTdD = it
      ? { list: it.list, uid: it.uid, title: it.title, due: it.due ? String(it.due).slice(0, 10) : "", zone: it.zone, mode: it.mode, alert: it.alert || (L.who === "b" || L.who === "t" ? L.who : "first"), rep: it.rep, note: it.note }
      : { list: L.entity, uid: null, title: "", due: "", zone: null, mode: "arrive", alert: L.who === "b" || L.who === "t" ? L.who : "first", rep: null, note: "" };
    this._sheet = "todoedit";
    this._render();
  },

  /* Who is looking: the person whose HA user this is. */
  _skCalMe() {
    const C = this._skCalCfg(), h = this._hass;
    if (!C || !h || !h.user) return null;
    const k = Object.keys(C.people).find((w) => { const st = h.states[(C.people[w] || {}).person]; return st && st.attributes.user_id === h.user.id; });
    return k || null;
  },

  _skTdSync() {
    const el = this.shadowRoot && this.shadowRoot.getElementById("sk-tdtitle");
    if (el && this._skTdD) this._skTdD.title = el.value;
  },

  _skTodoEditSheet() {
    const C = this._skCalCfg(), D = this._skTdD;
    if (!C || !D) return "";
    const h = this._hass;
    const chip = (attr, val, on, label) => `<button type="button" class="ps-chip${on ? " on" : ""}" data-${attr}="${psEsc(val)}" aria-pressed="${!!on}">${label}</button>`;
    const lists = C.lists.map((L) => chip("sktdlist", L.entity, L.entity === D.list,
      `${psEsc(pcName(h, L.entity, L.name))}`)).join("");
    const now = this._skNow();
    const today = pcDayKey(now), tom = pcDayKey(now + SK_CAL_DAY);
    const other = D.due && D.due !== today && D.due !== tom;
    const when = chip("sktddue", "", !D.due, "None") + chip("sktddue", today, D.due === today, "Today") + chip("sktddue", tom, D.due === tom, "Tomorrow") +
      `<label class="ps-chip sk-tddate${other ? " on" : ""}"><ha-icon icon="mdi:calendar"></ha-icon><input type="date" id="sk-tddate" value="${psEsc(other ? D.due : "")}" aria-label="Pick a date"/>${other ? psEsc(new Date(skCalT(D.due)).toLocaleDateString([], { month: "short", day: "numeric" })) : "Date"}</label>`;
    /* Places are the zones; two zones sharing a name (two "Work"s) are one place. */
    const seen = {};
    const zones = Object.keys(h.states).filter((id) => /^zone\./.test(id)).filter((id) => {
      const n = h.states[id].attributes.friendly_name || id;
      if (seen[n]) return false; seen[n] = 1; return true;
    });
    const where = chip("sktdzone", "", !D.zone, "None") + zones.map((z) => chip("sktdzone", z, D.zone === z, psEsc(h.states[z].attributes.friendly_name || z))).join("");
    const mode = D.zone ? `<div class="sk-seg sm sk-tdmode">${[["arrive", "Arriving"], ["leave", "Leaving"]].map(([k, l]) =>
      `<button type="button" data-sktdmode="${k}" aria-selected="${D.mode === k}">${l}</button>`).join("")}</div>` : "";
    const alerts = D.zone ? `<div class="sk-tdf"><span>Alert</span><div class="sk-tdopts">${
      Object.keys(C.people).map((w) => chip("sktdalert", w, D.alert === w, psEsc(this._skCalWhoName(w)))).join("")}${chip("sktdalert", "first", D.alert === "first", "First there")}</div></div>` : "";
    const rep = chip("sktdrep", "", !D.rep, "Never") + Object.keys(SK_CAL_REP).map((k) => chip("sktdrep", k, D.rep === k, SK_CAL_REP[k])).join("");
    return `<div class="ps-scrim" id="ps-scrim"></div>
      <div class="ps-sheet tall sk-calsheet sk-tdedit">
        <div class="ps-sheeth"><button class="sk-tdback" type="button" data-sheet="cal" aria-label="Back"><ha-icon icon="mdi:chevron-left"></ha-icon></button><span class="ps-lbl">${D.uid ? "Reminder" : "New reminder"}</span>${this._skSheetClose()}</div>
        <div class="sk-calbody">
          <input class="sk-tdin" id="sk-tdtitle" type="text" enterkeyhint="done" autocomplete="off" placeholder="Remind me to…" value="${psEsc(D.title)}"/>
          <div class="sk-tdf"><span>List</span><div class="sk-tdopts">${lists}</div></div>
          <div class="sk-tdf"><span>When</span><div class="sk-tdopts">${when}</div></div>
          <div class="sk-tdf"><span>Where</span><div class="sk-tdopts">${where}</div>${mode}</div>
          ${alerts}
          <div class="sk-tdf"><span>Repeat</span><div class="sk-tdopts">${rep}</div></div>
          <button class="sk-btn sk-tdsave" type="button" data-sktdsave="1"><ha-icon icon="mdi:check"></ha-icon>${D.uid ? "Save" : "Add"}</button>
          ${D.uid ? `<button class="sk-tddel" type="button" data-sktddel="1">${this._skTdArm ? "Tap again to delete" : "Delete"}</button>` : ""}
        </div>
      </div>`;
  },

  async _skTdSave() {
    this._skTdSync();
    const D = this._skTdD, h = this._hass;
    const title = String((D && D.title) || "").trim();
    if (!D || !title || !h) return;
    const desc = skTodoDesc(D);
    const was = D.uid ? ((this._skTd || {})[this._skTdFrom || D.list] || []).find((x) => x.uid === D.uid) : null;
    try {
      if (D.uid && was && was.list === D.list) {
        const data = { item: D.uid, rename: title, description: desc, due_date: D.due || null };
        await h.callService("todo", "update_item", data, { entity_id: D.list });
      } else {
        const data = { item: title, description: desc };
        if (D.due) data.due_date = D.due;
        await h.callService("todo", "add_item", data, { entity_id: D.list });
        if (D.uid && was) await h.callService("todo", "remove_item", { item: D.uid }, { entity_id: was.list });
      }
      pcHaptic("light");
    } catch (e) { /* HA shows its own toast for a refused service */ }
    this._skTdD = null;
    this._sheet = "cal";
    this._skTodoLoad();
    this._render();
  },

  async _skTdDelete() {
    const D = this._skTdD;
    if (!D || !D.uid) return;
    if (!this._skTdArm) {
      this._skTdArm = true;
      clearTimeout(this._skTdArmT);
      this._skTdArmT = setTimeout(() => { this._skTdArm = false; this._render(); }, 5000);
      this._render();
      return;
    }
    this._skTdArm = false;
    try { await this._hass.callService("todo", "remove_item", { item: D.uid }, { entity_id: D.list }); } catch (e) { /* refused */ }
    this._skTdD = null;
    this._sheet = "cal";
    this._skTodoLoad();
    this._render();
  },

  /* Ticking off writes at once and offers Undo for five seconds. A repeating
     reminder is not completed: its due date moves on one period, exactly as
     the notification's Done does. */
  async _skTdDone(list, uid) {
    const it = ((this._skTd || {})[list] || []).find((x) => x.uid === uid);
    if (!it || !this._hass) return;
    pcHaptic("light");
    this._skTdHide = { ...(this._skTdHide || {}), [uid]: 1 };
    this._skUndo = { it, at: this._skNow() };
    clearTimeout(this._skUndoT);
    this._skUndoT = setTimeout(() => { this._skUndo = null; this._render(); }, 5100);
    this._render();
    try {
      if (it.rep) {
        await this._hass.callService("todo", "update_item",
          { item: uid, due_date: skTodoNext(it.due, it.rep, this._skNow()), description: skTodoDesc(it) }, { entity_id: list });
      } else {
        await this._hass.callService("todo", "update_item", { item: uid, status: "completed" }, { entity_id: list });
      }
    } catch (e) { /* refused: the reload below puts it back */ }
    await this._skTodoLoad();
    if (this._skTdHide) delete this._skTdHide[uid];
  },

  async _skTdUndo() {
    const u = this._skUndo;
    if (!u || !this._hass) return;
    this._skUndo = null;
    const it = u.it;
    try {
      if (it.rep) await this._hass.callService("todo", "update_item", { item: it.uid, due_date: it.due ? String(it.due).slice(0, 10) : null }, { entity_id: it.list });
      else await this._hass.callService("todo", "update_item", { item: it.uid, status: "needs_action" }, { entity_id: it.list });
    } catch (e) { /* refused */ }
    this._skTodoLoad();
    this._render();
  },

  /* ------------------------------------------------------------- taps --- */

  _skCalBind() {
    const on = (sel, fn) => this._each(sel, (el) => el.addEventListener("click", (e) => { e.stopPropagation(); fn(el); }));
    const pair = (v) => { const i = String(v || "").indexOf("|"); return i < 0 ? [null, null] : [v.slice(0, i), v.slice(i + 1)]; };
    on("[data-skcallens]", (el) => { this._skCalLensPick = el.dataset.skcallens === "work" ? "work" : "home"; this._skTdWho = null; this._render(); });
    on("[data-skcalday]", (el) => { this._skCalPick = Number(el.dataset.skcalday) || 0; this._render(); });
    on("[data-sktdwho]", (el) => { this._skTdWho = el.dataset.sktdwho; this._render(); });
    on("[data-sktddone]", (el) => { const [l, u] = pair(el.dataset.sktddone); if (u) this._skTdDone(l, u); });
    on("[data-sktdedit]", (el) => { const [l, u] = pair(el.dataset.sktdedit); this._skTdFrom = l; if (u) this._skTdOpen(l, u); });
    on("[data-sktdnew]", () => { this._skTdFrom = null; this._skTdOpen(null, null); });
    on("[data-sktdundo]", () => this._skTdUndo());
    const set = (k, v) => { this._skTdSync(); if (this._skTdD) { this._skTdD[k] = v; this._skTdArm = false; } this._render(); };
    on("[data-sktdlist]", (el) => {
      const C = this._skCalCfg(), D = this._skTdD;
      const L = C && C.lists.find((x) => x.entity === el.dataset.sktdlist);
      if (!L || !D) return;
      /* An alert that only followed the old owner follows the new one. */
      const was = C.lists.find((x) => x.entity === D.list);
      if (!D.alert || (was && D.alert === was.who)) D.alert = L.who === "b" || L.who === "t" ? L.who : "first";
      set("list", L.entity);
    });
    on("[data-sktddue]", (el) => set("due", el.dataset.sktddue || ""));
    on("[data-sktdzone]", (el) => set("zone", el.dataset.sktdzone || null));
    on("[data-sktdmode]", (el) => set("mode", el.dataset.sktdmode === "leave" ? "leave" : "arrive"));
    on("[data-sktdalert]", (el) => set("alert", el.dataset.sktdalert));
    on("[data-sktdrep]", (el) => set("rep", el.dataset.sktdrep || null));
    on("[data-sktdsave]", () => this._skTdSave());
    on("[data-sktddel]", () => this._skTdDelete());
    this._each("#sk-tddate", (el) => el.addEventListener("change", () => { if (el.value) set("due", el.value); }));
    this._each("#sk-tdtitle", (el) => el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); this._skTdSave(); } }));
  },

  /* --------------------------------------------------------- desk page --- */

  _skCalPage() {
    const C = this._skCalCfg();
    if (!C) return "";
    this._skCalTick();
    const lens = this._skCalLens();
    const now = this._skNow();
    const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
    const cols = Array.from({ length: 7 }, (_, i) => {
      const t = new Date(d0); t.setDate(d0.getDate() + i);
      const evs = this._skCalEv ? this._skCalDay(t.getTime(), lens) : null;
      const body = !evs ? `<div class="sk-empty">…</div>` : !evs.length ? `<div class="sk-calcolfree">Free</div>`
        : evs.map((e) => {
          const k = skCalClock(e.t0);
          return `<div class="sk-calpill${e.t1 <= now ? " past" : ""}" style="--c:${this._skCalWho(e.who)}"><small>${e.allDay ? "All day" : `${k.n}${k.ap}`}</small><b>${psEsc(e.title)}</b>${e.merged ? `<ha-icon icon="mdi:link-variant"></ha-icon>` : ""}</div>`;
        }).join("");
      return `<div class="sk-calcol${i === 0 ? " td" : ""}"><div class="sk-calch"><small>${psEsc(i === 0 ? "Today" : t.toLocaleDateString([], { weekday: "short" }))}</small><b>${t.getDate()}</b></div>${body}</div>`;
    }).join("");
    return `${this._skTitle("Calendar", this._skCalSeg())}<div class="sk-card sk-calpage" id="sk-c-calpage">
        ${this._skCalReconnect()}
        <div class="sk-calgrid"><div class="sk-calweek">${cols}</div>
          <div class="sk-calside">${this._skTodoBlock(lens)}${this._skCalToast()}</div></div>
      </div>`;
  },

  /* --------------------------------------------------------------- pad --- */

  /* The kitchen's morning: one lane per person from 7am to 9pm. Their own
     events in their colour; a work calendar draws only as a hatched "Out" —
     the kitchen needs to know they are gone, not what the meeting is. The
     family lane carries shared events. Then what is due today, and
     birthdays as a chip. */
  _pdToday() {
    const C = this._skCalCfg();
    if (!C) return "";
    this._skCalTick();
    const now = this._skNow();
    const a = new Date(now); a.setHours(7, 0, 0, 0);
    const t0 = a.getTime(), span = 14 * 36e5;
    const x = (t) => Math.max(0, Math.min(100, ((t - t0) / span) * 100));
    const day = this._skCalEv ? this._skCalDay(now, "home").concat(this._skCalDay(now, "work")) : [];
    const lanes = Object.keys(C.people).concat(["family"]).map((w) => {
      const evs = day.filter((e) => e.who === w && !e.allDay);
      const blocks = evs.map((e) => {
        const l = x(e.t0), wd = Math.max(4, x(e.t1) - l);
        return e.kind === "work"
          ? `<span class="pd-lnb out" style="left:${l.toFixed(1)}%;width:${wd.toFixed(1)}%"><b>Out</b></span>`
          : `<span class="pd-lnb" style="left:${l.toFixed(1)}%;width:${wd.toFixed(1)}%;--c:${this._skCalWho(w)}">${wd >= 30 ? `<b>${psEsc(e.title)}</b>` : ""}</span>`;
      }).join("");
      return `<div class="pd-lane">${this._skCalFace(w)}<div class="pd-lnt">${blocks}${evs.length ? "" : `<span class="pd-lnfree">Free</span>`}</div></div>`;
    }).join("");
    const ticks = [9, 12, 15, 18].map((hr) => `<span style="left:${x(t0 + (hr - 7) * 36e5).toFixed(1)}%">${hr > 12 ? hr - 12 : hr}${hr >= 12 ? "p" : "a"}</span>`).join("");
    const nowx = x(now);
    const bdays = this._skCalDay(now, "home").filter((e) => e.kind === "birthday");
    /* What is still to come, in words: a lane block is a shape, and a short
       event's block has no room for its name. Birthdays ride the header. */
    const rest = this._skCalDay(now, "home").filter((e) => e.kind !== "birthday" && e.kind !== "holiday" && (e.allDay || e.t1 > now)).slice(0, 4);
    const due = (this._skTodos("home", "all") || []).filter((it) => { const dm = skTodoDueMs(it.due); return dm != null && dm < t0 - 7 * 36e5 + SK_CAL_DAY; }).slice(0, 3);
    const hd = `<div class="sk-hd"><span class="sk-ico" style="--c:var(--sk-lamp)"><ha-icon icon="mdi:calendar-clock"></ha-icon></span><span class="sk-hn">Today</span>${
      bdays.map((e) => `<span class="ps-chip pd-bday"><ha-icon icon="mdi:cake-variant"></ha-icon>${psEsc(e.title)}</span>`).join("")}<ha-icon class="pd-chev" icon="mdi:chevron-right"></ha-icon></div>`;
    return `<div class="sk-card sk-pad pd-card pd-agenda" id="sk-c-today" data-skc="today" data-sheet="cal" role="button" tabindex="0">${hd}
        <div class="pd-lanes">${lanes}<div class="pd-lnax">${ticks}</div>${nowx > 0 && nowx < 100 ? `<i class="pd-lnnow" style="left:calc(44px + (100% - 44px) * ${(nowx / 100).toFixed(3)})"></i>` : ""}</div>
        ${rest.length ? `<div class="pd-agl">${rest.map((e) => { const k = skCalClock(e.t0); return `<div class="pd-agr" style="--c:${this._skCalWho(e.who)}"><span>${e.allDay ? "All day" : `${k.n}<small>${k.ap}</small>`}</span><i></i><b>${psEsc(e.title)}</b></div>`; }).join("")}</div>` : ""}
        ${due.length ? `<div class="pd-due"><span class="ps-lbl">Due today</span>${due.map((it) => `<span class="pd-duei" style="--c:${this._skCalWho(it.who)}"><i></i>${psEsc(it.title)}</span>`).join("")}</div>` : ""}
      </div>`;
  },
});

const SK_CAL_STYLES = `
      /* ---- calendar + reminders ---- */
      .sk-calrib { flex: 1; min-width: 0; height: 14px; margin-left: 10px; }
      .sk-calrib .trk { fill: var(--sk-card2); }
      .sk-calrib rect.past { opacity: .35; }
      .sk-calrib .now { fill: var(--ps-text); }
      .sk-caltile .sk-tlab, .sk-tdtile .sk-tlab { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
      .sk-calhatch { flex: 1; height: 14px; margin-left: 10px; border-radius: var(--pc-r-xs);
                     background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--ps-warn) 55%, transparent) 0 4px, transparent 4px 8px); }
      .sk-caltile.err .sk-tlab { color: var(--ps-warn); }
      .sk-tddots { display: flex; gap: 5px; margin-left: auto; }
      .sk-tddots i { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; font-style: normal; font-weight: 700; font-size: var(--pc-fs-xs);
                     display: inline-flex; align-items: center; justify-content: center; color: var(--c); background: color-mix(in srgb, var(--c) 16%, transparent); }
      .sk-calchip ha-icon { color: var(--sk-lamp); }

      .sk-calface { width: 30px; height: 30px; border-radius: 50%; flex: none; display: inline-flex; align-items: center; justify-content: center; overflow: hidden;
                    box-shadow: 0 0 0 2px var(--c); background: color-mix(in srgb, var(--c) 18%, transparent); color: var(--c); }
      .sk-calface img { width: 100%; height: 100%; object-fit: cover; }
      .sk-calface b { font-size: var(--pc-fs-md); font-weight: 700; }
      .sk-calface ha-icon { --mdc-icon-size: 16px; }
      .sk-calface.sm { width: 24px; height: 24px; }
      .sk-calface.sm ha-icon { --mdc-icon-size: 14px; }
      .sk-calface.dot { box-shadow: none; background: var(--c); width: 12px; height: 12px; margin: 0 9px; }

      .sk-calsheet .ps-sheeth { gap: 10px; }
      .sk-calseg { width: 168px; }
      .sk-calseg button, .sk-tdmode button { height: 32px; font-size: var(--pc-fs-md); }
      .sk-calbody { display: flex; flex-direction: column; gap: 12px; padding-bottom: 12px; }
      .sk-calstrip { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
      .sk-calstrip button { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 0 7px; border-radius: var(--pc-r-lg); color: var(--ps-dim); }
      .sk-calstrip button small { font-size: var(--pc-fs-xs); font-weight: 650; }
      .sk-calstrip button b { font-size: var(--pc-fs-xl); font-weight: 600; color: var(--ps-text); }
      .sk-calstrip button.on { background: var(--sk-card); box-shadow: var(--sk-shadow); }
      .sk-calstrip button.td small { color: var(--ps-text); }
      .sk-calstrip .dots { display: flex; gap: 3px; height: 6px; }
      .sk-calstrip .dots i { width: 6px; height: 6px; border-radius: 3px; }

      .sk-callist, .sk-tdlist { display: flex; flex-direction: column; background: var(--sk-card); border-radius: var(--pc-r-xl); overflow: hidden; }
      .sk-calev { display: flex; align-items: center; gap: 12px; padding: 12px 14px; min-height: 54px; }
      .sk-calev + .sk-calev, .sk-tdrow + .sk-tdrow { border-top: 1px solid var(--sk-edge); }
      .sk-calev .tm { width: 54px; flex: none; font-size: var(--pc-fs-lg); font-weight: 600; text-align: right; }
      .sk-calev .tm small { font-size: var(--pc-fs-xs); color: var(--ps-dim); margin-left: 2px; }
      .sk-calev .tm.ad { font-size: var(--pc-fs-sm); color: var(--ps-dim); }
      .sk-calev .bar { width: 4px; align-self: stretch; border-radius: 2px; background: var(--c); flex: none; }
      .sk-calev .tx, .sk-tdrow .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; text-align: left; }
      .sk-calev .tx b, .sk-tdrow .tx b { font-size: var(--pc-fs-lg); font-weight: 600; overflow-wrap: break-word; }
      .sk-calev .tx small, .sk-tdrow .tx small { font-size: var(--pc-fs-sm); color: var(--ps-dim); display: inline-flex; align-items: center; gap: 4px; }
      .sk-tdrow .tx small ha-icon { --mdc-icon-size: 13px; }
      .sk-calev .kg { --mdc-icon-size: 15px; color: var(--sk-media); margin-right: 5px; vertical-align: -2px; }
      .sk-calev .mg { --mdc-icon-size: 16px; color: var(--ps-dim); }
      .sk-calev.past { opacity: .45; }
      .sk-calev.now { background: color-mix(in srgb, var(--c) 9%, transparent); }
      .sk-calev.now .tx small { color: var(--ps-text); font-weight: 600; }
      .sk-calfree { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 18px; border-radius: var(--pc-r-xl);
                    background: var(--sk-card); color: var(--ps-dim); font-weight: 600; font-size: var(--pc-fs-lg); }
      .sk-calfree ha-icon { --mdc-icon-size: 20px; color: var(--sk-lamp); }

      .sk-calsub { display: flex; align-items: center; justify-content: space-between; margin-top: 6px; }
      .sk-calsub span { font-size: var(--pc-fs-xl); font-weight: 650; }
      .sk-caladd { width: 36px; height: 36px; border-radius: 18px; display: inline-flex; align-items: center; justify-content: center;
                   background: var(--sk-litter); color: #fff; position: relative; }
      .sk-caladd::after { content: ""; position: absolute; inset: -6px; }
      .sk-tdchips { display: flex; flex-wrap: wrap; gap: 6px; }
      .sk-tdchips .ps-chip, .sk-tdopts .ps-chip { height: 32px; padding: 0 12px; font-size: var(--pc-fs-md); background: var(--sk-card2); border: 0; color: var(--ps-muted); }
      .sk-tdchips .ps-chip.on, .sk-tdopts .ps-chip.on { background: var(--ps-text); color: var(--sk-card); }
      .sk-tdrow { display: flex; align-items: center; gap: 10px; padding: 8px 14px 8px 10px; min-height: 54px; }
      .sk-tdrow .ck { width: 28px; height: 28px; flex: none; border-radius: 50%; border: 2px solid var(--c); position: relative;
                      display: inline-flex; align-items: center; justify-content: center; color: transparent; }
      .sk-tdrow .ck ha-icon { --mdc-icon-size: 16px; }
      .sk-tdrow .ck::after { content: ""; position: absolute; inset: -11px -4px; }
      .sk-tdrow .ck:active { background: var(--c); color: #fff; }
      .sk-tdrow .tx { padding: 4px 0; }
      .sk-calmore { align-self: center; height: 32px; padding: 0 14px; border-radius: 16px; color: var(--ps-dim); font-weight: 600; font-size: var(--pc-fs-md); }
      .sk-caltoast { position: sticky; bottom: 8px; align-self: center; display: inline-flex; align-items: center; gap: 10px; padding: 8px 8px 8px 14px;
                     border-radius: var(--pc-r-pill); background: var(--ps-text); color: var(--sk-card); font-weight: 600; font-size: var(--pc-fs-md); box-shadow: var(--sk-shadow); }
      .sk-caltoast ha-icon { --mdc-icon-size: 18px; color: var(--sk-litter); }
      .sk-caltoast button { height: 30px; padding: 0 12px; border-radius: 15px; color: var(--sk-card); font-weight: 700; background: color-mix(in srgb, var(--sk-card) 18%, transparent); }
      .sk-calrecon { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--pc-r-xl); background: var(--sk-card);
                     color: var(--ps-text); text-decoration: none; }
      .sk-calrecon .sk-calhatch { flex: none; width: 34px; height: 34px; margin: 0; border-radius: var(--pc-r-md); }
      .sk-calrecon > span:nth-child(2) { flex: 1; display: flex; flex-direction: column; }
      .sk-calrecon b { font-weight: 650; font-size: var(--pc-fs-lg); }
      .sk-calrecon small { color: var(--ps-warn); font-size: var(--pc-fs-sm); font-weight: 600; }

      .sk-tdback { width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 16px; color: var(--ps-dim); margin-left: -6px; }
      .sk-tdin { width: 100%; box-sizing: border-box; height: 52px; padding: 0 16px; border-radius: var(--pc-r-lg); border: 1px solid var(--sk-edge);
                 background: var(--sk-card); color: var(--ps-text); font: inherit; font-size: max(16px, var(--pc-fs-lg)); font-weight: 600; outline: none; }
      .sk-tdin:focus { box-shadow: 0 0 0 2px var(--sk-litter); }
      .sk-tdf { display: flex; flex-direction: column; gap: 8px; }
      .sk-tdf > span { font-size: var(--pc-fs-micro); letter-spacing: .14em; text-transform: uppercase; color: var(--ps-dim); font-weight: 700; }
      .sk-tdopts { display: flex; flex-wrap: wrap; gap: 6px; }
      .sk-tddate { position: relative; gap: 5px; display: inline-flex; align-items: center; }
      .sk-tddate ha-icon { --mdc-icon-size: 15px; }
      .sk-tddate input { position: absolute; inset: 0; opacity: 0; width: 100%; font-size: max(16px, var(--pc-fs-lg)); }
      .sk-tdmode { margin-top: 2px; }
      .sk-tdsave { margin: 6px 0 0; width: 100%; background: var(--sk-litter); }
      .sk-tddel { align-self: center; height: 36px; padding: 0 16px; color: var(--ps-dim); font-weight: 650; font-size: var(--pc-fs-md); }

      /* desk page */
      .sk-calpage { padding: 18px 20px 20px; }
      .sk-ttl .sk-calseg { margin-left: auto; align-self: center; }
      /* The week takes the full width; seven columns beside a reminders panel
         were ~100px each and broke names mid-word. Side by side only where
         the screen is wide enough for both. */
      .sk-calgrid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; align-items: start; }
      :host([data-sk-w~="wide"]) .sk-calgrid { grid-template-columns: minmax(0, 1fr) 340px; }
      .sk-calside .sk-tdlist { max-width: 720px; }
      .sk-calweek { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
      .sk-calcol { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 10px 8px; border-radius: var(--pc-r-xl); background: var(--sk-card2); min-height: 220px; }
      .sk-calcol.td { box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ps-text) 18%, transparent); }
      .sk-calch { display: flex; align-items: baseline; gap: 6px; padding: 0 4px 4px; }
      .sk-calch small { font-size: var(--pc-fs-sm); color: var(--ps-dim); font-weight: 650; }
      .sk-calch b { font-size: var(--pc-fs-xl); font-weight: 600; }
      .sk-calpill { position: relative; padding: 7px 8px 7px 11px; border-radius: var(--pc-r-md); background: var(--sk-card); display: flex; flex-direction: column; gap: 1px; }
      .sk-calpill::before { content: ""; position: absolute; left: 4px; top: 7px; bottom: 7px; width: 3px; border-radius: 2px; background: var(--c); }
      .sk-calpill small { font-size: var(--pc-fs-xs); color: var(--ps-dim); font-weight: 600; }
      .sk-calpill b { font-size: var(--pc-fs-md); font-weight: 600; overflow-wrap: break-word; hyphens: auto; }
      .sk-calpill ha-icon { position: absolute; right: 6px; top: 6px; --mdc-icon-size: 13px; color: var(--ps-dim); }
      .sk-calpill.past { opacity: .45; }
      .sk-calcolfree { color: var(--ps-dim); font-size: var(--pc-fs-sm); font-weight: 600; padding: 6px 4px; }
      .sk-calside { display: flex; flex-direction: column; gap: 10px; }
      .sk-calside .sk-tdlist { background: var(--sk-card2); }

      /* pad: today lanes */
      .pd-agenda .sk-hd { gap: 8px; }
      .pd-bday { height: 28px; gap: 5px; display: inline-flex; align-items: center; font-size: var(--pc-fs-md); }
      .pd-bday ha-icon { --mdc-icon-size: 15px; color: var(--sk-media); }
      .pd-lanes { position: relative; display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }
      .pd-lane { display: flex; align-items: center; gap: 14px; }
      .pd-lane .sk-calface.dot { margin: 0 9px; }
      .pd-lnt { position: relative; flex: 1; height: 40px; border-radius: var(--pc-r-md); background: var(--sk-card2); }
      .pd-lnb { position: absolute; top: 3px; bottom: 3px; border-radius: var(--pc-r-sm); background: color-mix(in srgb, var(--c) 26%, var(--sk-card));
                box-shadow: inset 3px 0 0 var(--c); overflow: hidden; display: flex; align-items: center; padding: 0 8px; }
      .pd-lnb b { font-size: var(--pc-fs-sm); font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: clip; }
      .pd-lnb.out { background: repeating-linear-gradient(135deg, var(--sk-card) 0 5px, transparent 5px 10px); box-shadow: inset 0 0 0 1px var(--sk-edge); }
      .pd-lnb.out b { color: var(--ps-dim); }
      .pd-lnfree { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); font-size: var(--pc-fs-sm); color: var(--ps-dim); font-weight: 600; }
      .pd-lnax { position: relative; height: 14px; margin-left: 44px; }
      .pd-lnax span { position: absolute; transform: translateX(-50%); font-size: var(--pc-fs-xs); color: var(--ps-dim); font-weight: 600; }
      .pd-lnnow { position: absolute; top: 0; bottom: 14px; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--ps-text); }
      .pd-agl { display: flex; flex-direction: column; margin-top: 14px; border-top: 1px solid var(--sk-edge); }
      .pd-agr { display: flex; align-items: center; gap: 10px; padding: 10px 2px; border-bottom: 1px solid var(--sk-edge); }
      .pd-agr span { width: 58px; flex: none; text-align: right; font-weight: 600; font-size: var(--pc-fs-lg); }
      .pd-agr span small { font-size: var(--pc-fs-xs); color: var(--ps-dim); margin-left: 2px; }
      .pd-agr i { width: 4px; height: 22px; border-radius: 2px; background: var(--c); flex: none; }
      .pd-agr b { font-size: var(--pc-fs-lg); font-weight: 600; min-width: 0; overflow-wrap: break-word; }
      .pd-due { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 14px; }
      .pd-due .ps-lbl { width: 100%; }
      .pd-duei { display: inline-flex; align-items: center; gap: 7px; font-size: var(--pc-fs-lg); font-weight: 600; }
      .pd-duei i { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--c); }
`;
