/* ---------------------------------------------------------------------------
 * The sleep editor: a day of naps, or a night and its wake-ups, on one page.
 *
 * It replaces the long-press sheet for anything already finished. That sheet
 * edits ONE session; the things people came to fix are about a day: he only
 * woke three times, those two naps were one, that nap never happened.
 *
 * Everything is edited on a DRAFT (`_skEd`), snapshotted when the page opens
 * and written once by Save, one write per store. Times in the draft are
 * minutes from the local midnight of the draft's own day, so a night runs past
 * 1440. A night is filed under the evening it began.
 *
 * `ids` says which recorded sessions an item stands for: none for a nap added
 * here, several for naps joined into one.
 *
 * Still on the old sheet: a session in progress, and a hand-logged night that
 * holds a remembered COUNT instead of wake-ups.
 * ------------------------------------------------------------------------- */

const SED_NEAR = 180000;
const sedBase = (key) => Math.round(skjMid(key) / 60000);
const sedMin = (ms, key) => Math.floor(ms / 60000) - sedBase(key);
const sedMs = (m, key) => (sedBase(key) + m) * 60000;
const sedDay = (key, d) => { const x = new Date(skjMid(key)); x.setDate(x.getDate() + d); return psDayKey(x); };
const sedShort = (ms) => skClk(ms).replace(/\s*[AP]M$/i, "");
const sedLen = (m) => (m == null ? "–" : skHMHtml(m));
const sedIco = (d, w) => `<svg viewBox="0 0 24 24" width="${w || 20}" height="${w || 20}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const SED_I = {
  x: "M6 6l12 12M18 6L6 18", prev: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3", minus: "M5 12h14", plus: "M5 12h14M12 5v14",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  pen: "M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z",
};
const SED_AXIS = {
  nap: [[480, "8a"], [600, "10a"], [720, "12p"], [840, "2p"], [960, "4p"], [1080, "6p"]],
  night: [[1080, "6p"], [1260, "9p"], [1440, "12a"], [1620, "3a"], [1800, "6a"]],
};

/* One recorded session as a draft item. `raws` finds the sessions a joined one
   was made from, which is how far it may be stretched. */
function sedItem(s, key, raws) {
  const ids = [s.from].concat(s.joined || []).map((t) => {
    const r = (raws || []).find((x) => Math.abs(x.from - t) <= SED_NEAR);
    return { t: r ? r.from : t, e: r ? r.to : s.to, m: !!s.manual };
  }).sort((a, b) => a.t - b.t);
  const it = {
    a: sedMin(s.settledAt == null ? s.from : s.settledAt, key), b: sedMin(psWokeAt(s), key),
    ids, doors: (s.doorAt || []).map((t) => sedMin(t, key)), edited: !!s.edited,
  };
  if (!s.night) return it;
  const wakes = s.wakeLog && s.wakeLog.length ? s.wakeLog.map((w) => ({ a: sedMin(w.at, key), b: w.back == null ? null : sedMin(w.back, key) }))
    : (s.events || []).map((t, i, all) => {
      /* The door says when they went in; the next time it opens is them
         coming out, if that is soon enough to be the same visit. */
      const out = (s.doorAt || []).find((d) => d > t + 60000 && d - t <= 1800000 && (all[i + 1] == null || d < all[i + 1]));
      return { a: sedMin(t, key), b: out == null ? null : sedMin(out, key) };
    });
  return Object.assign(it, {
    w: wakes.concat((s.checks || []).map((t) => ({ a: sedMin(t, key), b: null, c: true }))).sort((a, b) => a.a - b.a),
    n: s.interventions == null ? null : s.interventions,
    plus: !!(s.blindMin || s.wakesPlus), manual: !!s.manual, set: !!s.wakesSet,
  });
}

const sedCount = (N) => (N.w || []).filter((w) => !w.c).length;
/* A night whose count was remembered, not logged: there are no times to edit. */
const sedLocked = (N) => !!(N && N.manual && !N.touched && !N.w.length && N.n != null);
/* The minutes an item occupies in the record, not only the ones he slept. */
const sedLo = (it) => Math.min(it.a, ...it.ids.map((x) => x.lo));
const sedHi = (it) => Math.max(it.b, ...it.ids.map((x) => x.hi));
const sedSame = (x, y) => JSON.stringify(Object.assign({}, x, { edited: 0 })) === JSON.stringify(Object.assign({}, y, { edited: 0 }));

Object.assign(PurdySkyCard.prototype, {
  _skEdCan() {
    const sec = this._nurserySection();
    return !!(sec && this._nursery && this._napEditStore(sec));
  },

  /* `day` is a local day key; `start` picks the item that began then. */
  _skEdOpen(mode, day, start) {
    if (!this._skEdCan()) return;
    const sec = this._nurserySection(), now = this._nowMs();
    const raw = this._nurseryRaw(sec), all = this._nurserySessions(sec);
    const build = (list) => {
      const naps = {}, nights = {};
      list.filter((s) => !s.active).sort((a, b) => a.from - b.from).forEach((s) => {
        const it = sedItem(s, s.day, raw);
        it.ids.forEach((x) => { x.lo = sedMin(x.t, s.day); x.hi = sedMin(x.e, s.day); });
        if (!s.night) (naps[s.day] = naps[s.day] || []).push(it);
        else if (!nights[s.day] || it.b - it.a > nights[s.day].b - nights[s.day].a) nights[s.day] = it;
      });
      return { naps, nights };
    };
    const cur = build(all), rawB = build(raw), today = psDayKey(new Date(now));
    const days = raw.map((s) => s.day).sort();
    const live = raw.find((s) => s.active);
    this._skEd = {
      mode: mode === "night" ? "night" : "nap", day, sel: mode === "night" ? -1 : 0, hist: [],
      naps: cur.naps, nights: cur.nights, orig: JSON.stringify(cur), raw: rawB,
      today, last: sedDay(today, -1), oldest: days[0] || today, now, live: live ? live.from : null, scroll: 0,
    };
    const st = this._skEd;
    const top = st.mode === "night" ? st.last : today;
    st.day = !day || day > top ? top : day < st.oldest ? st.oldest : day;
    if (start != null && st.mode === "nap") {
      const i = this._skEdList().findIndex((x) => x.ids.some((d) => Math.abs(d.t - start) <= SED_NEAR));
      if (i > 0) st.sel = i;
    }
    this._skEdPick();
    pcHaptic("light");
    this._sheet = "sksleep";
    this._last = null;
    this._render();
  },

  _openNapEdit(start) {
    const sec = this._nurserySection();
    const s = sec && this._nurserySessions(sec).find((x) => x.from === start);
    const counted = s && s.manual && s.night && !(s.wakeLog || []).length;
    if (!s || s.active || counted || !this._skEdCan()) return PurdyShellCard.prototype._openNapEdit.call(this, start);
    this._skEdOpen(s.night ? "night" : "nap", s.day, start);
  },

  _skEdNight() { const st = this._skEd; return st.nights[st.day] || null; },
  _skEdList() {
    const st = this._skEd;
    if (st.mode === "nap") return st.naps[st.day] || [];
    const N = this._skEdNight();
    return N ? N.w : [];
  },
  _skEdPick() {
    const st = this._skEd, n = this._skEdList().length;
    st.sel = Math.max(st.mode === "night" ? -1 : 0, Math.min(n - 1, st.sel));
  },
  _skEdCur() {
    const st = this._skEd;
    return st.mode === "night" && st.sel < 0 ? this._skEdNight() : this._skEdList()[st.sel] || null;
  },

  /* The day's own ends: the strip's range, and how far an item may go. */
  _skEdSpan() {
    const st = this._skEd, night = st.mode === "night", N = this._skEdNight(), list = this._skEdList();
    let lo = night ? 1080 : 420, hi = night ? 1920 : 1140;
    const xs = night ? (N ? [N.a, N.b] : []) : list.reduce((a, x) => a.concat([x.a, x.b]), []);
    xs.forEach((m) => { while (m < lo + 5) lo -= 60; while (m > hi - 5) hi += 60; });
    let from = lo, to = Math.min(hi, sedMin(st.now, st.day));
    if (st.live != null) to = Math.min(to, sedMin(st.live, st.day) - 1);
    if (night) {
      const naps = st.naps[st.day] || [], next = st.naps[sedDay(st.day, 1)] || [];
      if (naps.length) from = Math.max(from, naps[naps.length - 1].b + 1);
      if (next.length) to = Math.min(to, sedLo(next[0]) + 1440 - 1);
    } else if (N) to = Math.min(to, sedLo(N) - 1);
    return { lo, hi, from, to };
  },

  /* What one end of the selected item may be set to: one answer for the
     steppers, the drag and the added item. */
  _skEdLim(k, it) {
    const st = this._skEd, night = st.mode === "night", whole = night && st.sel < 0;
    const list = this._skEdList(), sp = this._skEdSpan();
    let lo = sp.from, hi = sp.to;
    if (night && !whole) {
      const N = this._skEdNight(), p = list[st.sel - 1], n = list[st.sel + 1];
      lo = p ? (p.b == null ? p.a : p.b) + 1 : N.a + 1;
      hi = n ? n.a - 1 : N.b - 1;
    } else {
      const own = !it.ids.length || it.ids.some((x) => x.m);
      if (!whole) {
        const p = list[st.sel - 1], n = list[st.sel + 1];
        /* A logged nap REPLACES a recorded one it overlaps, so it stays off
           the whole recording, not only the sleep in it. */
        if (p) lo = Math.max(lo, (own ? sedHi(p) : p.b) + 1);
        if (n) hi = Math.min(hi, (own ? sedLo(n) : n.a) - 1);
      }
      if (!own) {
        const ed = (this._nurserySection() || {}).edits || {};
        const set = (ed[night ? "night" : "nap"] || {}).reach_min || ed.reach_min;
        const reach = it.ids.length > 1 ? 720 : set || (night ? 180 : 60);
        lo = Math.max(lo, Math.min(...it.ids.map((x) => x.lo)) - reach);
        hi = Math.min(hi, Math.max(...it.ids.map((x) => x.hi)) + reach);
      }
    }
    const e = it.b == null ? hi + 1 : it.b;
    return k === "a" ? [Math.min(lo, it.a), Math.max(Math.min(hi, e - 1), it.a)]
      : [it.a + 1, Math.max(hi, it.b == null ? it.a + 1 : it.b)];
  },

  _skEdDoors() {
    const st = this._skEd, N = this._skEdNight(), it = this._skEdCur();
    return ((st.mode === "night" ? N && N.doors : it && it.doors) || []);
  },

  _skEdState() { const s = this._skEd; return JSON.stringify({ naps: s.naps, nights: s.nights, sel: s.sel, day: s.day, mode: s.mode }); },
  _skEdDirty() { const s = this._skEd; return !!s && JSON.stringify({ naps: s.naps, nights: s.nights }) !== s.orig; },

  /* Every change goes through here: remember, replace the day, redraw. */
  _skEdCommit(list, sel, patch) {
    const st = this._skEd;
    st.hist.push(this._skEdState());
    if (st.mode === "nap") st.naps = Object.assign({}, st.naps, { [st.day]: list });
    else st.nights = Object.assign({}, st.nights, { [st.day]: Object.assign({}, this._skEdNight(), { w: list }, patch) });
    st.sel = sel;
    this._skEdPick();
    this._skEdDraw();
  },
  _skEdDraw() { this._last = null; this._render(); },

  _skEdSet(k, v) {
    const st = this._skEd, it = this._skEdCur(), list = this._skEdList();
    if (!it) return;
    const [lo, hi] = this._skEdLim(k, it);
    const val = Math.max(lo, Math.min(hi, v));
    if (val === it[k]) { this._skEdDraw(); return; }
    if (st.mode === "night" && st.sel < 0) {
      const n = { a: it.a, b: it.b, [k]: val };
      this._skEdCommit(list.filter((w) => w.a > n.a && w.a < n.b)
        .map((w) => (w.b != null && w.b >= n.b ? Object.assign({}, w, { b: null }) : w)), -1, n);
      return;
    }
    this._skEdCommit(list.map((x, i) => (i === st.sel ? Object.assign({}, x, { [k]: val }) : x)), st.sel,
      st.mode === "night" ? { touched: true } : null);
  },

  /* Five minutes at a time on the clock's own grid, stopping on a door trip
     rather than stepping over it. */
  _skEdNudge(k, d) {
    const it = this._skEdCur();
    if (!it) return;
    const from = it[k] == null ? it.a : it[k];
    let v = d > 0 ? (Math.floor(from / 5) + 1) * 5 : (Math.ceil(from / 5) - 1) * 5;
    const hit = this._skEdDoors().filter((x) => (d > 0 ? x > from && x < v : x < from && x > v)).sort((a, b) => a - b);
    if (hit.length) v = d > 0 ? hit[0] : hit[hit.length - 1];
    pcHaptic("selection");
    this._skEdSet(k, v);
  },

  _skEdJoin(i) {
    const st = this._skEd, list = this._skEdList(), x = list[i], y = list[i + 1];
    if (!x || !y) return;
    const night = st.mode === "night";
    const one = night ? { a: x.a, b: y.b == null ? y.a : y.b }
      : { a: x.a, b: y.b, ids: x.ids.concat(y.ids).sort((a, b) => a.t - b.t), doors: x.doors.concat(y.doors), edited: false };
    this._skEdCommit(list.slice(0, i).concat([one], list.slice(i + 2)), i, night ? { touched: true } : null);
  },

  _skEdFewer() {
    const list = this._skEdList(), idx = list.map((x, i) => i).filter((i) => !list[i].c);
    if (!idx.length) return;
    if (idx.length === 1) { this._skEdCommit(list.filter((x) => x.c), -1, { touched: true }); return; }
    let best = null;
    idx.slice(1).forEach((j, n) => {
      const i = idx[n], g = list[j].a - (list[i].b == null ? list[i].a : list[i].b);
      if (!best || g < best.g) best = { g, i, j };
    });
    const x = list[best.i], y = list[best.j];
    const next = list.slice(0, best.i).concat([{ a: x.a, b: y.b == null ? y.a : y.b }], list.slice(best.j + 1));
    this._skEdCommit(next, best.i, { touched: true });
  },

  _skEdCanAdd() {
    const st = this._skEd, sec = this._nurserySection();
    if (st.mode === "night") { const N = this._skEdNight(); return !!N && !sedLocked(N); }
    return !!this._manualStore(sec);
  },
  _skEdAdd(at) {
    const st = this._skEd, night = st.mode === "night", list = this._skEdList(), N = this._skEdNight();
    if (!this._skEdCanAdd()) return;
    const L = night ? 10 : 45, sp = this._skEdSpan();
    const cuts = night ? [[null, N.a]].concat(list.map((w) => [w.a, w.b == null ? w.a : w.b]), [[N.b, null]])
      : [[null, sp.from]].concat(list.map((x) => [sedLo(x), sedHi(x)]), [[sp.to, null]]);
    const gaps = cuts.slice(1).map((c, i) => ({ a: cuts[i][1], b: c[0] })).filter((g) => g.b - g.a >= L + 4);
    const best = at != null ? gaps.find((g) => at >= g.a && at <= g.b) : gaps.slice().sort((x, y) => (y.b - y.a) - (x.b - x.a))[0];
    if (!best) return;
    const last = list[list.length - 1];
    let a = (at != null ? at : (best.a + best.b) / 2) - L / 2;
    if (at == null && !night && last && best.b === sp.to && sp.to - last.b > 150) a = last.b + 90;
    a = Math.max(best.a + 2, Math.min(best.b - L - 2, Math.round(a / 5) * 5));
    const it = night ? { a, b: a + L } : { a, b: a + L, ids: [], doors: [], edited: false };
    const next = list.concat([it]).sort((x, y) => x.a - y.a);
    pcHaptic("light");
    this._skEdCommit(next, next.indexOf(it), night ? { touched: true } : null);
  },

  _skEdRemove() {
    const st = this._skEd, list = this._skEdList();
    if (st.mode === "night" && st.sel < 0) {
      st.hist.push(this._skEdState());
      st.nights = Object.assign({}, st.nights);
      delete st.nights[st.day];
      this._skEdDraw();
      return;
    }
    const next = list.filter((x, i) => i !== st.sel);
    this._skEdCommit(next, st.mode === "night" && !next.length ? -1 : Math.max(0, st.sel - 1), st.mode === "night" ? { touched: true } : null);
  },

  /* What the sensors said, for the selected nap or the whole night. A joined
     nap comes apart again. */
  _skEdRaw() {
    const st = this._skEd, it = this._skEdCur();
    if (!it || !it.ids || !it.ids.length || it.ids.some((x) => x.m)) return null;
    const pool = st.mode === "night" ? [st.raw.nights[st.day]].filter(Boolean) : st.raw.naps[st.day] || [];
    const got = pool.filter((r) => r.ids.some((d) => it.ids.some((x) => x.t === d.t)));
    return got.length && !(got.length === 1 && sedSame(got[0], it)) ? got : null;
  },
  _skEdRevert() {
    const st = this._skEd, raw = this._skEdRaw();
    if (!raw) return;
    if (st.mode === "nap") {
      const list = this._skEdList();
      this._skEdCommit(list.slice(0, st.sel).concat(raw, list.slice(st.sel + 1)), st.sel);
      return;
    }
    st.hist.push(this._skEdState());
    st.nights = Object.assign({}, st.nights, { [st.day]: raw[0] });
    this._skEdDraw();
  },

  /* ---- writing ---------------------------------------------------------- */

  _skEdSave() {
    const st = this._skEd, sec = this._nurserySection(), store = sec && this._napEditStore(sec);
    if (!st || !store || !this._hass || !this._skEdDirty()) return;
    const was = JSON.parse(st.orig), sess = this._nurserySessions(sec), raws = this._nurseryRaw(sec);
    const floor = this._nowMs() - ((sec.days || 7) + 1) * 86400000;
    const had = this._napEdits(sec);
    let edits = had.filter((e) => e.start >= floor), manual = this._manualEntries(sec).slice();
    const hadE = JSON.stringify(edits), hadM = JSON.stringify(manual), forget = [];
    const free = (t) => { edits = edits.filter((e) => Math.abs(e.start - t) > SED_NEAR); };
    const unlog = (t) => { manual = manual.filter((e) => Math.abs(e.start - t) > 60000); };
    const find = (list, t) => list.find((s) => Math.abs(s.from - t) <= SED_NEAR);
    const drop = (id) => {
      forget.push(id.t);
      free(id.t);
      if (id.m) unlog(id.t); else edits.push({ start: id.t, del: true });
    };
    const off = (m, key, t) => sedBase(key) + m - Math.floor(t / 60000);
    const log = (it, key, kind, wakes, count) => {
      const start = sedMs(it.a, key);
      free(start);
      manual.push({ start, dur: it.b - it.a, kind, wakes: wakes && wakes.length ? wakes : null, count: count || null });
    };

    const keys = Object.keys(Object.assign({}, was.naps, st.naps));
    keys.forEach((key) => {
      const old = was.naps[key] || [], now = st.naps[key] || [];
      const left = new Set(now.reduce((a, x) => a.concat(x.ids.map((d) => d.t)), []));
      old.forEach((x) => x.ids.forEach((d) => { if (!left.has(d.t)) drop(d); }));
      now.filter((x) => !old.some((y) => JSON.stringify(y) === JSON.stringify(x))).forEach((x) => {
        if (!x.ids.length) { log(x, key, "p"); return; }
        if (x.ids.some((d) => d.m) || x.ids.some((d) => !find(raws, d.t))) {
          const was1 = x.ids.length === 1 ? manual.find((e) => Math.abs(e.start - x.ids[0].t) <= 60000) : null;
          x.ids.forEach((d) => drop(d));
          log(x, key, was1 ? was1.kind : "p");
          return;
        }
        x.ids.forEach((d) => free(d.t));
        if (x.ids.length > 1) x.ids.slice(1).forEach((d) => forget.push(d.t));
        const raw = (st.raw.naps[key] || []).find((r) => r.ids[0].t === x.ids[0].t);
        if (x.ids.length === 1 && raw && sedSame(raw, x)) return;
        const t = x.ids[0].t, s = find(sess, t) || find(raws, t);
        const checks = (s.checks || []).map((c) => Math.round((c - s.from) / 60000));
        edits.push(Object.assign({ start: t, checks, from: off(x.a, key, t), to: off(x.b, key, t) },
          this._napKeep(s, { checks }),
          { join: x.ids.length > 1 ? x.ids.slice(1).map((d) => Math.round((d.t - t) / 60000)) : null }));
      });
    });

    Object.keys(was.nights).forEach((key) => {
      const o = was.nights[key], N = st.nights[key];
      if (!N) { o.ids.forEach((d) => drop(d)); return; }
      if (JSON.stringify(o) === JSON.stringify(N)) return;
      const t = N.ids[0].t, s = find(sess, t) || find(raws, t);
      if (N.manual) {
        const old = manual.find((e) => Math.abs(e.start - t) <= 60000) || {};
        unlog(t);
        if (sedMs(N.a, key) !== t) forget.push(t);
        const wk = N.w.map((w) => [w.a - N.a, w.b == null ? null : w.b - w.a]);
        log(N, key, old.kind || "n", wk, N.touched ? null : old.count);
        return;
      }
      if (s.interventions != null) this._napRecapDelta(s, sedCount(N) - s.interventions);
      free(t);
      const raw = st.raw.nights[key];
      if (raw && sedSame(raw, N)) return;
      const e = { start: t, from: off(N.a, key, t), to: off(N.b, key, t),
        checks: N.w.filter((w) => w.c).map((w) => off(w.a, key, t)) };
      if (N.touched || N.set) e.wakes = N.w.filter((w) => !w.c).map((w) => [off(w.a, key, t), w.b == null ? null : w.b - w.a]);
      edits.push(e);
    });

    /* A correction is matched on its start, so one left within reach of a
       logged session would be applied to that instead. */
    edits = edits.filter((e) => !manual.some((m) => Math.abs(m.start - e.start) <= SED_NEAR));
    if (forget.length) this._logForget(forget);
    if (JSON.stringify(edits) !== hadE) {
      this._hass.callService("input_text", "set_value", { entity_id: store, value: psWriteNapEdits(edits) });
    }
    this._sheet = null;
    this._skEd = null;
    pcHaptic("success");
    if (JSON.stringify(manual) !== hadM) this._manualWrite(sec, manual);
    this._last = null;
    this._render();
  },

  /* ---- drawing ---------------------------------------------------------- */

  /* The first day the recorder still answers for. An older one comes from the
     permanent log, which nothing edits, so it gets no way in. */
  _skEdOldest() {
    const sec = this._nurserySection();
    const days = sec ? this._nurseryRaw(sec).map((s) => s.day).sort() : [];
    return days[0] || psDayKey(new Date(this._nowMs()));
  },

  _skEdPencil(mode, day, label) {
    return this._skEdCan() && day >= this._skEdOldest() ? `<button class="sed-pen" type="button" data-sedopen="${mode}|${psEsc(day)}" aria-label="${psEsc(label)}">${sedIco(SED_I.pen, 18)}</button>` : "";
  },

  _skEdWin(it, whole) {
    const st = this._skEd, e = it.b == null ? it.a : it.b, id = [st.mode, st.day, st.sel, this._skEdList().length].join();
    if (st.win && st.win.id === id && it.a >= st.win.lo && e <= st.win.hi) return st.win;
    const pad = whole || st.mode === "night" ? 30 : 60;
    st.win = { id, lo: it.a - pad, hi: Math.max(e, it.a + 10) + pad };
    return st.win;
  },

  _skEdSheet() {
    const st = this._skEd;
    if (!st) return "";
    const night = st.mode === "night", list = this._skEdList(), N = this._skEdNight(), key = st.day;
    const sp = this._skEdSpan(), it = this._skEdCur(), whole = night && st.sel < 0;
    const pc = (m) => skjPct(m, sp.lo, sp.hi), clk = (m) => psEsc(skClk(sedMs(m, key)));
    const top = night ? st.last : st.today;
    const title = key === top ? (night ? "Last night" : "Today")
      : new Date(skjMid(key)).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    const btn = (act, icon, label, cls, dis) => `<button class="sed-rb ${cls || ""}" type="button" data-sed="${act}" aria-label="${label}"${dis ? " disabled" : ""}>${sedIco(SED_I[icon])}</button>`;

    let hero;
    if (night) {
      const lock = sedLocked(N), c = !N ? null : lock || (N.manual && !N.touched && !N.w.length) ? N.n : sedCount(N);
      hero = `<div class="sed-hero n">${btn("fewer", "minus", "One fewer wake-up", "lg", !N || lock || !sedCount(N))}
        <div class="sed-c"><div class="sed-big">${c == null ? "–" : c}${N && N.plus && !N.touched && c != null ? "<small>+</small>" : ""}</div>
        <div class="sed-lab">${!N ? "no night" : c === 1 ? "wake-up" : "wake-ups"}</div></div>
        ${btn("add", "plus", "Add a wake-up", "lg", !this._skEdCanAdd())}</div>`;
    } else {
      const sum = list.reduce((t, x) => t + x.b - x.a, 0);
      hero = `<div class="sed-hero"><div><div class="sed-big">${list.length ? sedLen(sum) : "–"}</div>
        <div class="sed-lab">${list.length === 1 ? "1 nap" : list.length ? `${list.length} naps` : "no naps"}</div></div>
        ${btn("add", "plus", "Add a nap", "lg", !this._skEdCanAdd())}</div>`;
    }
    const blk = (a, b, cls) => `<i class="${cls}" style="left:${pc(a)}%;width:${(Number(pc(b)) - Number(pc(a))).toFixed(2)}%"></i>`;
    const strip = (night ? (N ? blk(N.a, N.b, `blk n${whole ? " on" : ""}`) : "") + list.map((w, i) => blk(w.a, w.b == null ? w.a : w.b, `wk${w.c ? " c" : ""}${i === st.sel ? " on" : ""}`)).join("")
      : list.map((x, i) => blk(x.a, x.b, `blk${i === st.sel ? " on" : ""}`)).join(""));
    const axis = SED_AXIS[st.mode].map(([m, t]) => `<span style="left:${Math.max(2, Number(pc(m)))}%">${t}</span>`).join("");
    const chips = (night && N ? `<button type="button" data-sed="sel:-1" class="${whole ? "on" : ""}" aria-label="Whole night">${sedIco(SED_I.moon, 18)}</button>` : "")
      + list.map((x, i) => `<button type="button" data-sed="sel:${i}" class="${i === st.sel ? "on" : ""}">${psEsc(sedShort(sedMs(x.a, key)))}</button>`).join("");

    let detail = "";
    if (it) {
      const w = this._skEdWin(it, whole), pw = (m) => skjPct(m, w.lo, w.hi);
      const shown = it.b == null ? it.a + 6 : it.b;
      const nth = list.slice(0, st.sel + 1).filter((x) => !x.c).length;
      const lab = whole ? "Whole night" : night ? (it.c ? "Check-in" : `Wake-up ${nth}`) : `Nap ${st.sel + 1}`;
      const well = (k, name) => `<div class="sed-well"><div class="sed-lab">${name}</div><div class="sed-t" data-sedt="${k}">${it[k] == null ? "–" : clk(it[k])}</div>
        <div class="sed-st"><button type="button" data-sed="step:${k}:-1" aria-label="${name} earlier">${sedIco(SED_I.minus)}</button><button type="button" data-sed="step:${k}:1" aria-label="${name} later">${sedIco(SED_I.plus)}</button></div></div>`;
      const gap = (i) => list[i + 1].a - (list[i].b == null ? list[i].a : list[i].b);
      const near = whole || list.length < 2 || it.c ? -1 : st.sel === 0 ? 0 : st.sel === list.length - 1 ? st.sel - 1 : gap(st.sel) <= gap(st.sel - 1) ? st.sel : st.sel - 1;
      const mate = near < 0 ? null : list[near === st.sel ? st.sel + 1 : near];
      const acts = [
        mate && !mate.c ? `<button type="button" class="j" data-sed="join:${near}">Join ${psEsc(sedShort(sedMs(mate.a, key)))}</button>` : "",
        night && !whole && !N.manual ? `<button type="button" class="${it.c ? "k" : ""}" data-sed="check" aria-pressed="${!!it.c}">Just a check</button>` : "",
        this._skEdRaw() ? `<button type="button" data-sed="revert">Undo edit</button>` : "",
        `<button type="button" class="r" data-sed="remove">Remove</button>`,
      ].join("");
      detail = `<div class="sed-card"><div class="sed-ph"><div class="sed-mid">${sedLen(it.b == null ? null : it.b - it.a)}</div><div class="sed-lab">${lab}</div></div>
        <div class="sed-det ${night ? (whole ? "n" : "w") : ""}"><i class="trk"></i><i class="fill" style="left:${pw(it.a)}%;width:${(Number(pw(shown)) - Number(pw(it.a))).toFixed(2)}%"></i>
          ${this._skEdDoors().filter((d) => d > w.lo && d < w.hi).map((d) => `<i class="dr" style="left:${pw(d)}%"></i>`).join("")}
          <b data-sedh="a" style="left:${pw(it.a)}%"><i></i></b><b data-sedh="b" style="left:${pw(shown)}%"><i></i></b></div>
        <div class="sed-wells">${night && !whole ? well("a", "Woke") + well("b", "Back down") : well("a", "Asleep") + well("b", "Woke")}</div>
        <div class="sed-acts">${acts}</div></div>`;
    }
    const seg = (m, t) => `<button type="button" data-sed="mode:${m}" class="${st.mode === m ? "on" : ""}" aria-pressed="${st.mode === m}">${t}</button>`;
    return `<div class="sed-w" id="sk-ed"><div class="sed-scrim" data-sed="scrim"></div>
      <div class="sed" role="dialog" aria-modal="true" aria-label="Edit sleep"><div class="sed-sc">
        <div class="sed-top">${btn("close", "x", "Close", "cd")}<div class="sed-nav">${btn("day:-1", "prev", "Day before", "", key <= st.oldest)}<span>${psEsc(title)}</span>${btn("day:1", "next", "Day after", "", key >= top)}</div>${btn("undo", "undo", "Undo", "cd", !st.hist.length)}</div>
        <div class="sed-seg">${seg("nap", "Naps")}${seg("night", "Night")}</div>
        <div class="sed-card">${hero}<div class="sed-strip" data-sedstrip="1"><i class="trk"></i>${strip}</div><div class="sed-ax">${axis}</div>${chips ? `<div class="sed-chips">${chips}</div>` : ""}</div>
        ${detail}</div>
        <button class="sed-save" type="button" data-sed="save"${this._skEdDirty() ? "" : " disabled"}>Save</button></div></div>`;
  },

  /* ---- touch ------------------------------------------------------------ */

  _skEdAct(a) {
    const st = this._skEd, p = a.split(":");
    if (!st) return;
    const move = (mode, day) => {
      const top = mode === "night" ? st.last : st.today;
      st.mode = mode; st.day = day > top ? top : day < st.oldest ? st.oldest : day; st.sel = 0; st.scroll = 0;
      this._skEdPick(); pcHaptic("selection"); this._skEdDraw();
    };
    if (p[0] === "close" || (p[0] === "scrim" && !this._skEdDirty())) { this._sheet = null; this._skEd = null; this._skEdDraw(); }
    else if (p[0] === "day") move(st.mode, sedDay(st.day, Number(p[1])));
    else if (p[0] === "mode" && p[1] !== st.mode) move(p[1], p[1] === "nap" && st.day === st.last ? st.today : st.day);
    else if (p[0] === "sel") { st.sel = Number(p[1]); pcHaptic("selection"); this._skEdDraw(); }
    else if (p[0] === "step") this._skEdNudge(p[1], Number(p[2]));
    else if (p[0] === "undo" && st.hist.length) { Object.assign(st, JSON.parse(st.hist.pop())); pcHaptic("light"); this._skEdDraw(); }
    else if (p[0] === "add") this._skEdAdd();
    else if (p[0] === "fewer") { pcHaptic("light"); this._skEdFewer(); }
    else if (p[0] === "join") { pcHaptic("light"); this._skEdJoin(Number(p[1])); }
    else if (p[0] === "remove") { pcHaptic("light"); this._skEdRemove(); }
    else if (p[0] === "revert") { pcHaptic("light"); this._skEdRevert(); }
    else if (p[0] === "check") {
      pcHaptic("selection");
      this._skEdCommit(this._skEdList().map((w, i) => (i !== st.sel ? w : w.c ? { a: w.a, b: w.b } : { a: w.a, b: w.b, c: true })), st.sel, { touched: true });
    } else if (p[0] === "save") this._skEdSave();
  },

  _skEdStrip(el, x) {
    const st = this._skEd, box = el.getBoundingClientRect(), sp = this._skEdSpan(), list = this._skEdList();
    const per = (sp.hi - sp.lo) / (box.width || 1), m = sp.lo + (x - box.left) * per;
    let best = null;
    list.forEach((it, i) => {
      const b = it.b == null ? it.a : it.b, d = m < it.a ? it.a - m : m > b ? m - b : 0;
      if (d <= 16 * per && (!best || d < best.d)) best = { d, i };
    });
    if (best) { st.sel = best.i; pcHaptic("selection"); this._skEdDraw(); }
    else if (st.mode === "night") { if (this._skEdNight()) { st.sel = -1; pcHaptic("selection"); this._skEdDraw(); } }
    else this._skEdAdd(m);
  },

  _skEdBind() {
    this._each("[data-sedopen]", (el) => el.addEventListener("click", (e) => {
      e.stopPropagation();
      const p = el.dataset.sedopen.split("|");
      this._skEdOpen(p[0], p[1]);
    }));
    this._one("sk-ed", (root) => {
      const sc = root.querySelector(".sed-sc");
      if (sc && this._skEd) {
        sc.scrollTop = this._skEd.scroll;
        sc.addEventListener("scroll", () => { if (this._skEd) this._skEd.scroll = sc.scrollTop; }, { passive: true });
      }
      root.addEventListener("click", (e) => {
        const b = e.target.closest("[data-sed]");
        if (b) { if (!b.disabled) this._skEdAct(b.dataset.sed); return; }
        const s = e.target.closest("[data-sedstrip]");
        if (s) this._skEdStrip(s, e.clientX);
      });
      root.querySelectorAll("[data-sedh]").forEach((h) => h.addEventListener("pointerdown", (e) => this._skEdDrag(h, e, root)));
    });
  },

  /* The handle is moved in place and committed on release: a redraw here
     would replace the node the finger is on. */
  _skEdDrag(h, e, root) {
    const st = this._skEd, it = this._skEdCur();
    if (!st || !it || this._dragging) return;
    const k = h.dataset.sedh, det = h.parentNode, w = st.win, night = st.mode === "night", whole = night && st.sel < 0;
    const per = (w.hi - w.lo) / (det.getBoundingClientRect().width || 1), at = it[k] == null ? it.a + 6 : it[k];
    const lim = this._skEdLim(k, it), lo = Math.max(lim[0], w.lo), hi = Math.min(lim[1], w.hi), doors = this._skEdDoors();
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
    let on = false, val = null;
    const paint = (v) => {
      const p = { a: it.a, b: it.b == null ? it.a + 6 : it.b, [k]: v }, pw = (m) => skjPct(m, w.lo, w.hi);
      const fill = det.querySelector(".fill");
      h.style.left = pw(v) + "%";
      fill.style.left = pw(p.a) + "%";
      fill.style.width = (Number(pw(p.b)) - Number(pw(p.a))).toFixed(2) + "%";
      root.querySelector(`[data-sedt="${k}"]`).textContent = skClk(sedMs(v, st.day));
      root.querySelector(".sed-mid").innerHTML = sedLen(k === "a" && it.b == null ? null : p.b - p.a);
    };
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!on) {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { end(); return; }
        if (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy)) return;
        on = true; this._dragging = true;
      }
      if (ev.cancelable) ev.preventDefault();
      let v = at + dx * per;
      const d = doors.filter((m) => Math.abs(m - v) <= 2).sort((m, n) => Math.abs(m - v) - Math.abs(n - v))[0];
      v = d != null ? d : whole ? Math.round(v / 5) * 5 : Math.round(v);
      v = Math.max(lo, Math.min(hi, v));
      if (v === val) return;
      if (d != null && v === d) pcHaptic("selection");
      val = v;
      paint(v);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      if (on) this._dragging = false;
    };
    const up = (ev) => { if (ev.pointerId !== id) return; end(); if (on && val != null && this._skEd === st) this._skEdSet(k, val); };
    const cancel = (ev) => { if (ev.pointerId !== id) return; end(); if (on) this._skEdDraw(); };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  },
});

const SK_SLEEPED_STYLES = `
  .sed-w { --sed-visit: var(--sk-visit, #E67700); --sed-nap: #9775FA; --sed-tint: #ece7fd; --sed-bad: #a3161f; --sed-solid: var(--sk-ink); --sed-on: #fff; --sed-trk: rgba(var(--sk-fg), .10); }
  :host(:not([data-sk-theme="light"])) .sed-w { --sed-visit: #FFA94D; --sed-nap: #C0A8FF; --sed-tint: #2a2344; --sed-bad: #FF8A80; --sed-on: #0A0E17; --sed-trk: rgba(var(--sk-fg), .12); }
  .sed-scrim { display: none; }
  .sed { position: fixed; inset: 0; z-index: 42; background: var(--sk-bg); color: var(--sk-ink); display: flex; flex-direction: column; touch-action: manipulation; -webkit-user-select: none; user-select: none; }
  .sed button { font: inherit; color: inherit; border: 0; background: none; padding: 0; margin: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .sed button:disabled { cursor: default; }
  .sed button:focus-visible, .sed-pen:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .sed-sc { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: calc(env(safe-area-inset-top, 0px) + 12px) 16px 16px; display: flex; flex-direction: column; gap: 12px; }
  .sed-sc > * { flex: none; }
  .sed-top { display: flex; align-items: center; justify-content: space-between; }
  .sed-nav { display: flex; align-items: center; }
  .sed-nav span { min-width: 132px; text-align: center; font-size: var(--pc-fs-xl); font-weight: 650; }
  .sed .sed-rb { width: 44px; height: 44px; border-radius: 22px; display: grid; place-items: center; }
  .sed .sed-rb.cd { background: var(--sk-card); }
  .sed .sed-rb.lg { width: 56px; height: 56px; border-radius: 28px; background: var(--sk-card2); }
  .sed .sed-rb:disabled { opacity: .3; }
  .sed-seg { display: flex; padding: 3px; border-radius: 25px; background: var(--sed-trk); }
  .sed .sed-seg button { text-align: center; flex: 1; height: 44px; border-radius: 22px; font-size: var(--pc-fs-lg); font-weight: 600; color: var(--ps-dim); }
  .sed .sed-seg button.on { background: var(--sk-card); color: var(--sk-ink); }
  .sed-card { background: var(--sk-card); border-radius: 24px; padding: 18px; }
  .sed-hero { display: flex; align-items: center; justify-content: space-between; min-height: 64px; }
  .sed-hero.n { text-align: center; }
  .sed-big { font-size: calc(var(--pc-fs-4xl) * 2); line-height: 64px; font-weight: 300; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
  .sed-big small, .sed-big i { font-size: var(--pc-fs-2xl); font-weight: 400; font-style: normal; letter-spacing: 0; line-height: 0; color: var(--ps-dim); margin: 0 7px 0 2px; }
  .sed-mid { font-size: var(--pc-fs-3xl); line-height: 44px; font-weight: 300; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
  .sed-mid small, .sed-mid i { font-size: var(--pc-fs-lg); font-weight: 400; font-style: normal; letter-spacing: 0; line-height: 0; color: var(--ps-dim); margin: 0 6px 0 2px; }
  .sed-lab { font-size: var(--pc-fs-md); font-weight: 600; color: var(--ps-dim); }
  .sed-strip { position: relative; height: 56px; margin-top: 14px; cursor: pointer; }
  .sed-strip i { position: absolute; }
  .sed-strip .trk { left: 0; right: 0; top: 16px; height: 24px; border-radius: 12px; background: var(--sed-trk); }
  .sed-strip .blk { top: 16px; height: 24px; border-radius: 12px; background: var(--sed-nap); min-width: 8px; }
  .sed-strip .blk.n { background: var(--ps-deep); }
  .sed-strip .wk { top: 10px; height: 36px; border-radius: 4px; background: var(--sed-visit); min-width: 7px; box-sizing: border-box; }
  .sed-strip .wk.c { background: var(--sk-card); border: 2px solid var(--sed-visit); }
  .sed-strip .on { box-shadow: 0 0 0 3px var(--sk-card), 0 0 0 5px var(--sk-ink); z-index: 1; }
  .sed-strip .blk.n.on { z-index: auto; }
  .sed-ax { position: relative; height: 14px; }
  .sed-ax span { position: absolute; transform: translateX(-50%); font-size: var(--pc-fs-xs); font-weight: 600; color: var(--ps-dim); line-height: 14px; }
  .sed-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
  .sed .sed-chips button { flex: 1 1 0; min-width: 48px; height: 44px; border-radius: 22px; background: var(--sk-card2); font-size: var(--pc-fs-md); font-weight: 600; white-space: nowrap; display: grid; place-items: center; font-variant-numeric: tabular-nums; }
  .sed .sed-chips button.on { background: var(--sed-solid); color: var(--sed-on); }
  .sed-ph { display: flex; align-items: baseline; justify-content: space-between; }
  .sed-det { position: relative; height: 52px; margin: 12px 14px 4px; }
  .sed-det > i { position: absolute; }
  .sed-det .trk { left: -14px; right: -14px; top: 12px; height: 28px; border-radius: 14px; background: var(--sed-trk); }
  .sed-det .fill { top: 12px; height: 28px; background: var(--sed-nap); }
  .sed-det.n .fill { background: var(--ps-deep); }
  .sed-det.w .fill { background: var(--sed-visit); }
  .sed-det .dr { width: 2px; height: 44px; top: 4px; margin-left: -1px; background: var(--sed-visit); }
  .sed-det b { position: absolute; top: 0; width: 44px; height: 52px; margin-left: -22px; display: grid; place-items: center; touch-action: pan-y; cursor: ew-resize; }
  .sed-det b i { width: 28px; height: 40px; border-radius: 14px; box-sizing: border-box; background: var(--sk-card); border: 2px solid var(--sk-ink); }
  .sed-wells { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
  .sed-well { background: var(--sk-card2); border-radius: 20px; padding: 10px 0 4px; text-align: center; }
  .sed-t { font-size: var(--pc-fs-xl); font-weight: 600; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .sed-st { display: flex; justify-content: space-between; padding: 0 14px; }
  .sed .sed-st button { width: 44px; height: 44px; display: grid; place-items: center; }
  .sed-acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .sed .sed-acts button { text-align: center; flex: 1 1 auto; height: 44px; border-radius: 22px; padding: 0 12px; background: var(--sk-card2); font-size: var(--pc-fs-md); font-weight: 600; white-space: nowrap; }
  .sed .sed-acts .j { background: var(--sed-tint); color: var(--ps-deep); }
  .sed .sed-acts .k { background: var(--sed-visit); color: var(--sk-card); }
  .sed .sed-acts .r { color: var(--sed-bad); }
  .sed .sed-save { text-align: center; flex: none; height: 52px; margin: 8px 16px calc(env(safe-area-inset-bottom, 0px) + 16px); border-radius: 26px; background: var(--sed-solid); color: var(--sed-on); font-size: var(--pc-fs-lg); font-weight: 650; }
  .sed .sed-save:disabled { background: var(--sed-trk); color: var(--ps-dim); }
  :host([data-sk-w~="tab"]) .sed-scrim { display: block; position: fixed; inset: 0; z-index: 41; background: rgba(0, 0, 0, .45); }
  :host([data-sk-w~="tab"]) .sed { inset: 50% auto auto 50%; transform: translate(-50%, -50%); width: 480px; max-height: calc(100dvh - 48px); border-radius: 32px; overflow: hidden; }
  .sed-pen { width: 44px; height: 44px; border-radius: 22px; margin: -10px -6px -10px auto; flex: none; border: 0; padding: 0; background: var(--sk-card2); color: var(--sk-ink); display: grid; place-items: center; cursor: pointer; }
  .sk-hd > .ps-chip ~ .sed-pen { margin-left: 2px; }
  button.sk-nap { font: inherit; color: inherit; border: 0; background: none; padding: 0; margin: 0; width: 100%; text-align: left; cursor: pointer; }
`;
