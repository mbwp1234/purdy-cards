/* Nursery — sleep derived from the Hatch and the door, not from a wearable.
 *
 * The Owlet sock guessed at sleep state and every consumer of it inherited the
 * guess: a settling stir counted as a wakeup, waking for the day counted as a
 * wakeup, and a three-minute dropout restarted the night. All three were
 * heuristics standing in for a fact nobody could observe.
 *
 * Here the facts are observable. The sound machine is only ever on when sleep
 * is intended — they sit in his room awake, but never with it running — so a
 * `playing` span IS the session, start and end both. The door is who went in.
 *
 * Nothing is persisted. Sessions, durations, start times and intervention
 * counts are all derived from recorder history of two entities, which means a
 * bug in the derivation is fixed by editing this file and the PAST recomputes.
 * That was never true of `input_number.baby_wakeups_last_night`.
 */

/* Local YYYY-MM-DD. Not toISOString(), which is UTC and rolls the day over at
   the wrong moment for anyone west of Greenwich — an 8pm bedtime would file
   itself under tomorrow. */
function psDayKey(d) {
  const p = (n) => (n < 10 ? "0" + n : "" + n);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function psHM(mins) {
  if (mins == null || !Number.isFinite(mins)) return "—";
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

function psClock(t) {
  if (t == null) return "—";
  return new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/* Derive sessions from the Hatch's playing spans, and interventions from door
   opens that fall inside them.
 *
 * Every threshold here earns its place against observed data:
 *
 *  - merge_gap_min   The Hatch can auto-off or be bumped mid-night. Two spans
 *                    separated by less than this are one night, not two. A
 *                    momentary `unavailable` closes a span too, so this also
 *                    absorbs connectivity blips. **A gap containing a door
 *                    event is never merged**, however short — that is someone
 *                    getting him up, which is a real boundary. Without that,
 *                    a 20-minute nap, twelve minutes awake and the next nap
 *                    fused into one bogus 50-minute session.
 *  - min_session_min Drops a Hatch switched on and straight off again. A run
 *                    that is STILL going is never dropped, however short — that
 *                    is a session in progress, not a stray.
 *  - door_min_sec    Mounting the sensor produced ten transitions in 34
 *                    seconds, five of them under 300ms. A magnet settling is
 *                    not a person; a person holds a door open for seconds.
 *  - door_merge_sec  A bounce guard for while someone is IN the room: an open
 *                    this soon after the door shut is the same door movement —
 *                    swung, bumped, or pulled back open to be propped — not
 *                    them leaving. It does not discard the open — discarding
 *                    one flips the entry/exit parity of every open after it
 *                    (see below).
 *  - reentry_sec     The same idea from outside: an open this soon after the
 *                    one that closed a visit is them stepping back in, so it
 *                    RESUMES that visit rather than opening a new one. Longer
 *                    than `door_merge_sec` because walking out, fetching
 *                    something and returning takes longer than a door swinging
 *                    — and they cannot be one number: 60 leaves a real 79s
 *                    return reading as a second wake-up, while 120 applied to a
 *                    bounce would swallow a genuine 97s step-out as one.
 *  - visit_max_min   Going in and coming out is one visit, and a visit lasts as
 *                    long as you stay. The open that follows a counted entry
 *                    inside this window is that visit's exit, not a new
 *                    intervention. Absorbs exactly one open, never a chain.
 *  - exit_window_min The put-down. Someone has to be IN the room to start the
 *                    Hatch, so the first door-open of a session is almost
 *                    always them leaving — and counting it made every session
 *                    read one intervention high, which is the sock's settling
 *                    stir wearing a different hat. It is not discarded: the
 *                    door closing behind them is the moment he is actually
 *                    alone, so it becomes `settledAt`, and the gap from bedtime
 *                    to it is settling time. Bounded, because a first entry
 *                    three hours in is a real intervention, not an exit.
 *                    The window runs from the LAST visit, not from the session
 *                    start — a put-down is several trips, not one exit.
 *  - settle_max_min  The brake on that chain. Without a ceiling, a visit every
 *                    twenty minutes would make a whole night read as settling.
 *  - wake_open_min   A door that opens and STAYS open is him being got up, and
 *                    it ends the session whether or not anyone remembered the
 *                    sound machine. Switching the Hatch on is unambiguous
 *                    intent; switching it off is a chore that gets forgotten,
 *                    and one forgotten nap read as 5h54m. See step 3b for the
 *                    measured gap the threshold sits in.
 */
function psNurserySessions(hatch, door, opts) {
  const o = opts || {};
  const doorMin = (o.door_min_sec == null ? 2 : o.door_min_sec) * 1000;
  const doorMerge = (o.door_merge_sec == null ? 60 : o.door_merge_sec) * 1000;
  const reentry = (o.reentry_sec == null ? 120 : o.reentry_sec) * 1000;
  /* Going in to GET HIM is not an intervention. The door opens moments before
     the sound machine stops — six seconds, on the 10:58 nap — so an event this
     close to the end is the retrieval: the far more precise cousin of the
     sock's hour-wide wake-for-the-day guess. Finished sessions only; a run
     still going has no end to be near. */
  const retrieval = (o.retrieval_window_min == null ? 5 : o.retrieval_window_min) * 60000;
  const nightAfter = o.night_after_hour == null ? 18 : o.night_after_hour;
  const morning = o.morning_hour == null ? 5 : o.morning_hour;
  const now = o.now == null ? Date.now() : o.now;

  /* Setting a contact sensor up, and switching the sound machine on to see
     what it reports, both look exactly like sleep to this function — the
     commissioning session read as a 40-minute nap with three interventions
     and would have skewed a week of averages. `ignore_before` draws a line
     under that without purging the recorder, which is destructive and takes
     the real data with it. Useful again any time a sensor is re-sited.
     An unparseable value is ignored rather than silently hiding everything. */
  const cut = o.ignore_before == null ? null : (() => {
    const v = typeof o.ignore_before === "number"
      ? o.ignore_before : Date.parse(o.ignore_before);
    return Number.isFinite(v) ? v : null;
  })();

  /* A nap and a night are not the same event at different lengths — they need
     their own numbers. Naps here run as short as twenty minutes, so a single
     45-minute exit window was longer than the whole nap: every door open would
     have been swallowed as the put-down and a short nap could never report an
     intervention at all. One set of thresholds cannot serve both. */
  const NAP = { min_session_min: 8, exit_window_min: 25, merge_gap_min: 5,
    settle_max_min: 30, visit_max_min: 20, wake_open_min: 30 };
  const NIGHT = { min_session_min: 20, exit_window_min: 30, merge_gap_min: 20,
    settle_max_min: 60, visit_max_min: 30, wake_open_min: 45 };
  const isNight = (t) => {
    const hr = new Date(t).getHours();
    return hr >= nightAfter || hr < morning;
  };
  /* Per-kind config wins, then a flat top-level override, then the default —
     so `nap: {exit_window_min: 4}` tunes one without disturbing the other. */
  const rule = (t, key) => {
    const kind = isNight(t) ? "night" : "nap";
    const scoped = o[kind] || {};
    const base = kind === "night" ? NIGHT : NAP;
    const v = scoped[key] != null ? scoped[key] : (o[key] != null ? o[key] : base[key]);
    return v * 60000;
  };

  /* 1 — door opens first: the merge step needs them */
  const opens = [];
  let dOpen = null;
  (door || []).forEach((p) => {
    if (p.s === "on") {
      if (dOpen == null) dOpen = p.t;
    } else if (dOpen != null) {
      opens.push({ from: dOpen, to: p.t });
      dOpen = null;
    }
  });
  if (dOpen != null) opens.push({ from: dOpen, to: now, held: true });
  const realOpens = opens.filter((op) => op.held || op.to - op.from >= doorMin);

  /* 2 — raw playing spans, and the stretches where HA could not see the Hatch
   * at all. `idle` and `unavailable` both end a playing span, but they are not
   * the same claim: `idle` is the speaker saying it stopped, `unavailable` is
   * us admitting we cannot hear it. The sound machine kept running through the
   * server reset on 2026-08-22 — the recorder simply stopped writing — so the
   * blind stretch has to be tracked separately from the states around it. */
  const spans = [];
  const blind = [];
  let openAt = null;
  let blindAt = null;
  (hatch || []).forEach((p) => {
    const gone = p.s === "unavailable" || p.s === "unknown";
    if (blindAt != null && !gone) { blind.push({ from: blindAt, to: p.t }); blindAt = null; }
    if (gone && blindAt == null) blindAt = p.t;
    if (p.s === "playing") {
      if (openAt == null) openAt = p.t;
    } else if (openAt != null) {
      spans.push({ from: openAt, to: p.t });
      openAt = null;
    }
  });
  if (blindAt != null) blind.push({ from: blindAt, to: now });
  if (openAt != null) spans.push({ from: openAt, to: now, active: true });

  /* 3 — merge across short gaps, but NEVER across a door event. Someone going
     in is the boundary: the Hatch stopping on its own with nobody entering is
     one session interrupted, whereas a door open in the gap means he was got
     up. Judging the gap by time alone fused a nap, twelve minutes awake and
     the next nap into one session. */
  /* A gap the recorder was BLIND through is bridged however long it is, up to
   * `outage_max_min`. The server was reset at 21:23 on 2026-08-22, two hours
   * into the night, and came back at 23:26 with the Hatch still playing; the
   * gap is six times `merge_gap_min`, so the night split in two and the later
   * half — starting after 18:00 — became the night. His bedtime was reported
   * as 11:26 PM instead of 7:27 PM. Time alone cannot judge this gap, because
   * the length of the gap is a fact about the SERVER, not about the room.
   * The evidence is the same evidence the merge rule already trusts: the Hatch
   * was playing before and playing after, and nobody opened the door in
   * between, so nobody got him up and it never stopped. Beyond the cap there
   * is too little night left either side to be claiming anything about it. */
  const outageMax = (o.outage_max_min == null ? 240 : o.outage_max_min) * 60000;
  const blindFor = (a, b) => {
    const hole = blind.find((u) => u.from <= a + 1000 && u.to >= b - 1000);
    return hole ? b - a : 0;
  };
  const merged = [];
  spans.forEach((s) => {
    const last = merged[merged.length - 1];
    const gap = last ? s.from - last.to : Infinity;
    const entered = last && realOpens.some((op) => op.from >= last.to && op.from <= s.from);
    const outage = last ? blindFor(last.to, s.from) : 0;
    const bridged = outage > 0 && outage <= outageMax;
    if (last && !entered && (gap < rule(s.from, "merge_gap_min") || bridged)) {
      /* Recorded as an interval, not just a total, because step 3b can split
         this span again and the blind minutes have to follow the piece they
         actually fell in — a lower-bound wake-up count attached to the wrong
         half is worse than none. */
      if (bridged) {
        last.blind = (last.blind || 0) + outage;
        last.holes = (last.holes || []).concat({ from: last.to, to: s.from });
      }
      last.to = s.to;
      if (s.active) last.active = true;
      last.splits = (last.splits || 1) + 1;
    } else {
      merged.push({ from: s.from, to: s.to, active: s.active, splits: 1 });
    }
  });

  /* 3b — a door left OPEN ends the session, even while the Hatch plays on.
   *
   * The sound machine is the boundary because switching it ON is unambiguous
   * sleep intent. Switching it OFF is not the mirror of that: it is a chore,
   * and a chore gets forgotten. On 2026-08-27 the Hatch ran 09:51 to 15:45 and
   * the card reported one 5h54m nap. The door says what actually happened —
   * shut at 09:51, opened at 11:34 and left open for two and a half hours,
   * shut again at 14:09 — which is two ordinary naps of 1h43m and 1h36m with
   * him awake in between. The nightlight agrees, coming back on 79 seconds
   * after that second door close. Nobody stands in a doorway for two hours.
   *
   * So: an open that STAYS open past `wake_open_min` is him being got up. The
   * session ends at the moment the door opened — the same instant the
   * retrieval rule already treats as the get-up — and a new session begins
   * when the door next shuts, which is when he was put down again.
   *
   * The threshold is not a guess. Across 2026-08-19..27, 82 door-opens fell
   * inside a session: 73 under 25 seconds, and the longest genuine one was
   * 21.3 minutes (04:52 on 08-25, propped while settling him; he slept on
   * until 07:19). During a NAP the longest was 9.4 minutes. Then nothing at
   * all until 154.9. So 30 for a nap and 45 for a night sit in an empty band
   * with a factor of three and a factor of two of margin respectively — and
   * the night number has to be the looser of the two, because a propped door
   * at four in the morning is a real thing and forgetting the machine at
   * bedtime is not: every night in that window ended cleanly, door open then
   * Hatch idle within fifteen seconds.
   *
   * A break that is STILL OPEN yields no trailing session. The Hatch playing
   * to a room whose door is standing open is not a nap in progress, and
   * reporting a zero-minute one that started the moment the door opened would
   * be the card inventing a put-down out of a get-up. */
  const splitAt = [];
  merged.forEach((s) => {
    const holes = s.holes || [];
    const piece = (from, to, extra) => {
      const blindIn = holes.reduce((n, u) =>
        n + Math.max(0, Math.min(u.to, to) - Math.max(u.from, from)), 0);
      splitAt.push(Object.assign({ from, to, splits: 1 }, extra,
        blindIn > 0 ? { blind: blindIn } : {}));
    };
    let from = s.from;
    let held = false;
    /* Bounded rather than `while (true)`: a run of breaks can only ever be
       as many as there are door opens, and a loop in the render path that
       depends on data is a loop that eventually meets data it did not expect. */
    for (let n = 0; n < realOpens.length + 1; n += 1) {
      const brk = realOpens.find((op) => op.from > from
        && op.from < s.to
        && Math.min(op.to, s.to) - op.from >= rule(from, "wake_open_min"));
      if (!brk) break;
      piece(from, brk.from);
      from = Math.min(brk.to, s.to);
      held = !!brk.held;
    }
    if (held) return;
    piece(from, s.to, { active: s.active, splits: s.splits || 1 });
  });

  /* 4 — drop strays, never drop a run in progress; then anything before the
     commissioning cut. A session STILL RUNNING is kept regardless — it is
     happening now, whatever the cut says about history. */
  const kept = splitAt
    .filter((s) => s.active || s.to - s.from >= rule(s.from, "min_session_min"))
    .filter((s) => s.active || cut == null || s.from >= cut);

  /* 5 — attach interventions and classify */
  return kept.map((s) => {
    const exitWindow = rule(s.from, "exit_window_min");
    /* Every door event inside the session that survives the chatter filter,
       before deciding which of them is the exit.
     *
     * An open that STRADDLES the start counts, clamped to it. The door is
     * often already cracked when the sound machine goes on, so that open
     * begins before the session and `from >= s.from` dropped it — and if the
     * parent simply pulls the cracked door shut on the way out, that close is
     * the only settling signal there is. Observed 2026-08-07: the door had
     * been open since before 12:30 and the Hatch started at 14:18:41.
     * The chatter filter still judges the door's REAL duration, not the
     * clamped one, so a straddling open can never look like a flicker. */
    const inside = realOpens
      .filter((op) => op.to > s.from && op.from <= s.to)
      .map((op) => (op.from < s.from ? { from: s.from, to: op.to, held: op.held } : op));

    /* The put-down: everything up to the LAST door event within the window is
     * settling, and its close is when he was left alone.
     *
     * Two earlier rules failed against real settles. "The first door-open is
     * them leaving" banked her ARRIVAL as the exit — the door was already open
     * when the Hatch went on and closed at 10:07:31 with her inside. Then
     * "settling ends at the first close followed by quiet" failed too: she sat
     * with him for fourteen silent minutes, and from door events alone that
     * quiet is indistinguishable from the quiet after she leaves. Only what
     * happens NEXT tells them apart, so no forward-looking gap rule works.
     *
     * The window swallows an intervention that lands inside it, and that is
     * deliberate rather than tolerated: an early intervention means he had not
     * started the nap yet, so it belongs to settling. Settling here typically
     * runs 10-20 minutes, hence the generous default.
     *
     * The window CHAINS off the last visit, it does not run from the session
     * start — a fixed window from bedtime assumes the put-down is one exit, and
     * it is not. On the 2026-08-07 night the Hatch went on at 19:06:19 and the
     * room was visited four times over 33 minutes; measured from the start, the
     * 30-minute window closed at 19:36:19 and the FOURTH visit missed it by two
     * and a half minutes. So the card marked him settled at 19:32 and called
     * the real final exit an intervention — and worse than a miscount, it
     * started `asleepMinutes` while someone was still in the room. Widening the
     * window to 40 would have fixed that night and broken on a 45-minute one;
     * chaining is the shape that scales.
     *
     * The chain runs from the CLOSE of the last visit, not its open: the question is
     * how long the room has been quiet since anyone was last in it.
     *
     * `settle_max_min` is the brake. Chaining alone is unbounded — a visit
     * every twenty minutes all night would make the entire night "settling" and
     * report zero interventions — so total settling is capped regardless of how
     * the chain runs. The nap cap is tight because swallowing thirty minutes of
     * a fifty-minute nap would be worse than the bug it fixes. */
    const settleMax = rule(s.from, "settle_max_min");
    let settledAt = s.from;
    let hadExit = false;
    let i = 0;
    let quietFrom = s.from;
    while (i < inside.length
           && inside[i].from - quietFrom <= exitWindow
           && inside[i].from - s.from <= settleMax) {
      settledAt = Math.min(inside[i].to, s.to);
      quietFrom = settledAt;
      hadExit = true;
      i += 1;
    }

    /* An intervention is a VISIT, and a visit is two door-opens: going in and
     * coming out again. Pairing them is the only way to count one.
     *
     * `door_merge_sec` was doing this job and could not. It merges opens within
     * 60 seconds of each other, which assumes the visit is over almost as soon
     * as it began — so any wake-up where someone actually settles him read as
     * two. Observed 2026-08-07: in at 22:05:13, out at 22:17:22, **12 minutes**
     * apart, counted twice. A visit is bounded by how long you STAY, not by how
     * fast you come back.
     *
     * So the first open is the entry and is counted; the next open within
     * `visit_max_min` is that visit's exit and is absorbed. It absorbs exactly
     * ONE open, never a chain — that is what keeps it from swallowing a whole
     * night the way an unbounded rule would, and it is the same asymmetry the
     * settle chain needed a cap for.
     *
     * The failure mode is now an UNDERCOUNT — a genuine second wake-up inside
     * the window reads as the first visit's exit. That is the better error:
     * visits longer than a minute are the norm, two wake-ups inside half an
     * hour are not.
     *
     * DROPPING an open breaks the pairing for everything after it, and that is
     * what `door_merge_sec` used to do. Observed 2026-08-10: in at 22:48:01,
     * out at 22:49:44, straight back in at 22:50:13, finally out at 23:05:15.
     * The bounce guard threw the 22:50:13 re-entry away as chatter — it fell 29
     * seconds after the previous open — which left 23:05:15 with nothing to
     * pair against, so it was read as a fresh entry and ONE wake-up was
     * reported as two, seventeen minutes apart. Parity is the whole mechanism
     * here: an odd number of discarded opens turns every later exit into an
     * entry, so the error does not stay local to the burst that caused it.
     *
     * So a bounce is no longer discarded — it RESUMES the visit it interrupted.
     * An open within `reentry_sec` of the one that just closed a visit is them
     * stepping back in, and `visit_max_min` keeps running from the original
     * entry so the resumed visit is still bounded.
     *
     * The mirror of that, from INSIDE the room, is the second half of the same
     * rule and was missing. An open within `door_merge_sec` of the moment the
     * door shut is the same door movement, not the exit — and it must be tested
     * BEFORE the exit branch, or it takes the exit's place and leaves the real
     * exit to be read as a fresh entry. Observed 2026-08-11: in at 00:19:30,
     * door shut at 00:19:35, pulled open again 1.3 seconds later and PROPPED
     * for eleven minutes, finally out at 00:34:33 — one wake-up reported as
     * two. There was already a test covering this shape and it passed, because
     * that night's stray second entry happened to be popped by the retrieval
     * rule; the bug only surfaces when the real exit is nowhere near the end of
     * the session.
     *
     * A bounce is measured from the previous open's CLOSE, so a chain of them
     * keeps extending the visit — `visit_max_min` from the original entry is
     * the brake, the same asymmetry every other rule here needed. Chatter now
     * nets out to ONE visit rather than two: the mounting burst is a single
     * continuous episode of the door being handled, which is what it was. */
    const visitMax = rule(s.from, "visit_max_min");
    const events = [];
    let lastOp = hadExit ? inside[i - 1].from : -Infinity;
    let lastTo = hadExit ? inside[i - 1].to : -Infinity;
    let entryAt = null;   /* set while someone is in the room */
    let exitAt = null;    /* the open that closed the last visit, if any */
    inside.slice(i).forEach((op) => {
      const sinceLast = op.from - lastOp;
      const sinceShut = op.from - lastTo;
      /* Picking him up. `retrieval_window_min` catches the usual shape — the
       * door opens seconds before the Hatch stops — but the surer signal is a
       * door that is never shut again: opened at 06:15:03 on 2026-08-10 and
       * still open when the Hatch stopped 21 minutes later, far outside any
       * window, so the morning get-up was counted as a fourth wake-up. Nobody
       * closes the door on their way out of a room they are carrying him from.
       * If they were already in the room when it happened, the entry that put
       * them there was part of the same get-up and comes back off the list. */
      if (!s.active && (s.to - op.from <= retrieval || op.to >= s.to)) {
        if (entryAt != null && op.from - entryAt <= visitMax
            && events[events.length - 1] === entryAt) events.pop();
        entryAt = null;
        return;
      }
      lastOp = op.from;
      lastTo = op.to;
      if (entryAt != null) {
        /* still in the room: the door swinging straight back open is the same
           movement, not them coming out */
        if (sinceShut < doorMerge && op.from - entryAt <= visitMax) return;
        /* in the room: this open is them coming out again */
        if (op.from - entryAt <= visitMax) { exitAt = op.from; entryAt = null; return; }
      } else if (exitAt != null && sinceLast < reentry && events.length) {
        /* straight back in — the same visit resuming, not a second one */
        entryAt = events[events.length - 1];
        exitAt = null;
        return;
      }
      entryAt = op.from;
      exitAt = null;
      events.push(op.from);
    });

    const started = new Date(s.from);
    const hr = started.getHours();
    const night = hr >= nightAfter || hr < morning;
    /* A night that began after midnight belongs to the evening it started
       from, or "last night" would point at the wrong date all morning. */
    const anchor = new Date(s.from);
    if (night && hr < morning) anchor.setDate(anchor.getDate() - 1);

    return {
      from: s.from,
      to: s.to,
      active: !!s.active,
      splits: s.splits || 1,
      minutes: Math.max(0, Math.round((s.to - s.from) / 60000)),
      /* Minutes of this session the recorder was blind through. The door was
         unwatched for exactly as long, so `interventions` over a session with
         a blind stretch is a LOWER BOUND and every surface that prints it has
         to say so — a wake-up nobody recorded and a night nobody was needed
         must not read the same. */
      blindMin: s.blind ? Math.round(s.blind / 60000) : 0,
      night,
      day: psDayKey(anchor),
      interventions: events.length,
      events,
      /* Every door open inside the session that survived the chatter filter,
         put-down trips included. `events` is the card's answer to "how many
         times did someone have to go in"; this is the raw evidence behind it,
         and the correction sheet draws it — which of these trips was the last
         of the put-down is exactly the judgement a person is being asked to
         make, so it must not be filtered by the guess being corrected. */
      doorAt: inside.map((op) => op.from),
      /* Three different quantities, kept apart because they answer different
         questions and only one of them is "how long did he sleep":
           minutes       the whole Hatch span — time in the sleep environment
           settleMinutes Hatch-on to the door shutting behind them
           asleepMinutes from being left alone to the end
         settledAt is when they LEFT, which is not exactly when he dropped off
         — he may well have gone under while they were still in the room — so
         asleepMinutes is a lower bound and minutes an upper one. The card
         shows the lower bound and names the settling beside it rather than
         quietly folding an ambiguous quarter of an hour into "slept". */
      settledAt,
      /* When he woke. Derived, this is always the end of the Hatch span — the
         sound machine stopping IS the wake. It is a named field rather than an
         implicit `to` because a human correction can move it in without also
         claiming the Hatch stopped earlier than it did. */
      wokeAt: s.to,
      settleMinutes: Math.max(0, Math.round((settledAt - s.from) / 60000)),
      asleepMinutes: Math.max(0, Math.round((s.to - settledAt) / 60000)),
      hadExit,
      /* The longest run nobody had to go in. For a night this is the number
         that says whether anyone else slept, and it is not derivable from the
         count — three wake-ups spread evenly is a very different night from
         three in the last hour. */
      longestStretch: (() => {
        const marks = [settledAt, ...events, s.to];
        let best = 0;
        for (let k = 1; k < marks.length; k += 1) {
          best = Math.max(best, marks[k] - marks[k - 1]);
        }
        return Math.max(0, Math.round(best / 60000));
      })(),
    };
  });
}

/* ---------------------------------------------------------------------------
 * Human corrections.
 *
 * The derivation is good and it is not always right. On 2026-08-10 the 8:52
 * nap reported 31 minutes asleep; he slept eleven. The Hatch ran 08:52–09:53
 * and the room was visited four times, the last at 09:42 — but the nap's
 * `settle_max_min` is 30 minutes, so the chain stopped at the third trip and
 * the fourth was filed as an intervention DURING sleep rather than as the end
 * of the put-down. Raising the cap would have fixed that morning and swallowed
 * the first fifty minutes of a genuinely long nap on another one, which this
 * file already records as the worse error. Some put-downs simply are not
 * decidable from two contact sensors, and the person who was in the room knows.
 *
 * So: an override, not a threshold change. It records the sleep WINDOW — when
 * he actually fell asleep and when he woke — rather than a corrected number of
 * minutes, because a typed duration would leave the nap's start time, its block
 * on the rail and its own length disagreeing with each other.
 *
 * Stored as `start~from~to` per entry, `start~d` for a session that never
 * happened: `start` is epoch MINUTES (eight digits, not thirteen) and the two
 * others are offsets in minutes from it, because the store is an input_text and
 * that helper truncates at 255 characters. The oldest entries fall off rather
 * than the write failing, exactly as the saved-playlist store does, and entries
 * older than the fetch window are dropped on write — an override for a session
 * the recorder no longer holds can never match anything again.
 *
 * Matched on start time within a tolerance, because the derivation's own merge
 * step can shift a session's start by a minute or two when a Hatch dropout
 * lands differently on the next fetch. An exact key would orphan the edit and
 * silently restore the wrong number. */
function psParseNapEdits(raw) {
  if (!raw || raw === "unknown" || raw === "unavailable") return [];
  return String(raw).split("|").map((chunk) => {
    const p = chunk.split("~");
    const start = parseInt(p[0], 10);
    if (!Number.isFinite(start) || start <= 0) return null;
    if (p[1] === "d") return { start: start * 60000, del: true };
    const from = parseInt(p[1], 10);
    const to = parseInt(p[2], 10);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
    /* `k12.590` — visits that were CHECK-INS, not wake-ups: minutes from the
       start, the same scale as the window. Read by prefix like the manual
       store's optional fields, so a token written before check-ins existed
       parses exactly as it did. */
    const k = p.slice(3).find((f) => /^k/.test(f));
    const checks = k ? k.slice(1).split(".").map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x)) : [];
    /* `w177+37.358+` — the night's wake-ups as a person set them: minutes from
       the start, then how long he was up, blank when nobody knows. Present, it
       REPLACES what the door says; present and empty, he did not wake.
       `j230` — sessions this one has taken in: he slept through the gap. */
    const w = p.slice(3).find((f) => /^w/.test(f));
    const j = p.slice(3).find((f) => /^j/.test(f));
    const out = { start: start * 60000, from, to, checks };
    if (w != null) {
      out.wakes = w.slice(1).split(".").map((x) => {
        const q = x.split("+");
        const at = parseInt(q[0], 10), up = parseInt(q[1], 10);
        return Number.isFinite(at) ? [at, Number.isFinite(up) ? up : null] : null;
      }).filter(Boolean);
    }
    if (j != null) {
      const join = j.slice(1).split(".").map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
      if (join.length) out.join = join;
    }
    return out;
  }).filter(Boolean);
}

function psWriteNapEdits(list) {
  let parts = (list || []).slice()
    .sort((a, b) => a.start - b.start)
    .map((e) => (e.del
      ? `${Math.round(e.start / 60000)}~d`
      : `${Math.round(e.start / 60000)}~${Math.round(e.from)}~${Math.round(e.to)}${
        e.checks && e.checks.length ? `~k${e.checks.map((x) => Math.round(x)).join(".")}` : ""}${
        e.wakes ? `~w${e.wakes.map((w) => `${Math.round(w[0])}+${w[1] == null ? "" : Math.round(w[1])}`).join(".")}` : ""}${
        e.join && e.join.length ? `~j${e.join.map((x) => Math.round(x)).join(".")}` : ""}`));
  while (parts.length && parts.join("|").length > 255) parts.shift();
  return parts.join("|");
}

/* How far outside its own Hatch span a session's sleep window may be pushed,
 * as absolute times. ONE function, read by the store's reader, the stepper's
 * clamp and the sheet's rail alike — three separate reckonings of the same
 * bound is how a control lets you set a value the reader then silently refuses.
 *
 * The neighbours win over `reach_min` wherever they are closer: a nap two
 * hours after this one caps the reach at two hours whatever the config says,
 * because minutes claimed by both sessions are counted twice by every total on
 * the card. A running session cannot be extended past now, for the same reason
 * nothing else here reports the future. */
function psNapEditLimits(s, all, opts) {
  const o = opts || {};
  const kind = s.night ? "night" : "nap";
  const scoped = o[kind] || {};
  const reach = (scoped.reach_min != null ? scoped.reach_min
    : o.reach_min != null ? o.reach_min : (s.night ? 180 : 60)) * 60000;
  const list = all || [s];
  let lo = s.from - reach;
  let hi = s.to + reach;
  list.forEach((x) => {
    if (x === s) return;
    const xEnd = x.wokeAt == null ? x.to : x.wokeAt;
    const xFrom = Math.min(x.from, x.settledAt == null ? x.from : x.settledAt);
    if (xEnd <= s.from) lo = Math.max(lo, xEnd);
    else if (xFrom >= s.to) hi = Math.min(hi, xFrom);
  });
  if (o.now != null) hi = Math.min(hi, o.now);
  lo = Math.min(lo, s.from);
  hi = Math.max(hi, s.to);
  return { lo, hi };
}

/* Apply the overrides on top of the derivation.
 *
 * An edited session keeps its Hatch span — that is measured and is not in
 * dispute — and gets a corrected `settledAt` / `wokeAt` pair. Everything
 * downstream of those is recomputed rather than patched: settling, asleep
 * minutes, the longest undisturbed stretch, and the intervention list, which
 * drops the trips that now fall outside the sleep window. That last one is the
 * point of the 2026-08-10 case: the 09:42 visit was the end of the put-down,
 * so once the window says so it stops being a wake-up too.
 *
 * `edited` rides along on the session because a corrected number and a measured
 * one must not render identically — the same rule as a zero and a missing
 * reading. Every surface that shows an edited session marks it.
 *
 * The window may run OUTSIDE the Hatch span, in both directions, and for a
 * while it could not: the pair was clamped to [start, end], so a correction
 * could only ever shorten a night. That is the wrong half of the problem to
 * solve. The sound machine is the session boundary because switching it on is
 * unambiguous sleep INTENT — it is not a claim about the minute he dropped off
 * or the minute he woke. He goes down in the car and the Hatch goes on when he
 * is carried in; the Hatch is switched off at the door while he sleeps another
 * forty minutes. Both are ordinary, both make the derived figure too small,
 * and a corrector that can only agree or subtract cannot say so.
 *
 * `minutes` still reports the measured Hatch span, untouched — that is the
 * point of keeping the three durations apart. Only `asleepMinutes` grows.
 *
 * Two brakes, because an unbounded override is a typo away from a thirty-hour
 * night: `reach_min` either side (180 for a night, 60 for a nap — a nap
 * corrected by three hours is not a nap), and the NEIGHBOURING sessions, since
 * a window that swallowed the next nap would count those minutes twice in
 * every total on the card. */
function psApplyNapEdits(sessions, edits, tolMin, opts) {
  const list = edits || [];
  if (!list.length) return sessions || [];
  const o = opts || {};
  const tol = (tolMin == null ? 3 : tolMin) * 60000;
  const editOf = (from) => {
    let best = null;
    list.forEach((e) => {
      const d = Math.abs(e.start - from);
      if (d <= tol && (!best || d < Math.abs(best.start - from))) best = e;
    });
    return best;
  };
  /* Joins first, because a joined pair is ONE session to everything below: the
     first keeps its start and takes in the others' span and door trips. */
  const gone = new Set();
  const joined = (sessions || []).map((s) => {
    const e = editOf(s.from);
    if (!e || e.del || !e.join) return s;
    const parts = (sessions || []).filter((x) => x !== s && !gone.has(x)
      && e.join.some((off) => Math.abs(e.start + off * 60000 - x.from) <= tol));
    if (!parts.length) return s;
    parts.forEach((x) => gone.add(x));
    const to = Math.max(s.to, ...parts.map((x) => x.to));
    const both = (k) => [s, ...parts].reduce((acc, x) => acc.concat(x[k] || []), []).sort((m, n) => m - n);
    return Object.assign({}, s, {
      to, minutes: Math.round((to - s.from) / 60000),
      active: s.active || parts.some((x) => x.active),
      events: both("events"), doorAt: both("doorAt"),
      joined: parts.map((x) => x.from),
    });
  }).filter((s) => !gone.has(s));
  /* A neighbour is where the CORRECTIONS put it, and a removed one is not
     there at all — or a nap given a neighbour's minutes back would be cut
     short by the span that neighbour no longer claims. */
  const all = joined.map((s) => {
    const e = editOf(s.from);
    if (!e) return s;
    return e.del ? null : Object.assign({}, s, { settledAt: s.from + e.from * 60000, wokeAt: s.from + e.to * 60000 });
  });
  const out = [];
  joined.forEach((s, at) => {
    const best = editOf(s.from);
    if (!best) { out.push(s); return; }
    if (best.del) return;

    /* A join is a statement about where he slept, so the typo brake is off
       for it; the neighbours still cap it. */
    const lim = psNapEditLimits(s, all.filter((x, i) => x && i !== at),
      best.join ? Object.assign({}, o, { nap: { reach_min: 720 }, night: { reach_min: 720 } }) : o);
    const settledAt = Math.max(lim.lo, Math.min(lim.hi, s.from + best.from * 60000));
    const wokeAt = Math.max(settledAt, Math.min(lim.hi, s.from + best.to * 60000));
    const inWin = (s.events || []).filter((t) => t > settledAt && t < wokeAt);
    /* A CHECK-IN is a visit somebody went in for without him having woken —
       the door cannot tell a parent looking in from a parent answering a cry,
       and the person who opened it can. It leaves the count and stops breaking
       the longest stretch, but it is KEPT as `checks`: the trip happened, and
       a rail that dropped it would be hiding evidence rather than reading it.
       Matched within 90s of the stored minute, which is rounded. A hand-logged
       session has no door behind it, so it has no check-ins to mark. */
    const ck = s.manual ? [] : (best.checks || []);
    const isCk = (t) => ck.some((o) => Math.abs(s.from + o * 60000 - t) <= 90000);
    /* Wake-ups set by hand replace the door's, whole: the person counted. A
       hand-logged session keeps its own in its own store. */
    const wakeLog = best.wakes && !s.manual ? best.wakes.map((w) => ({
      at: s.from + w[0] * 60000, back: w[1] == null ? null : Math.min(wokeAt, s.from + (w[0] + w[1]) * 60000),
    })).filter((w) => w.at > settledAt && w.at < wokeAt).sort((m, n) => m.at - n.at) : null;
    const checks = wakeLog
      ? ck.map((k) => s.from + k * 60000).filter((t) => t > settledAt && t < wokeAt).sort((m, n) => m - n)
      : inWin.filter(isCk);
    const events = wakeLog ? wakeLog.map((w) => w.at) : inWin.filter((t) => !isCk(t));
    let best2 = 0, prev = settledAt;
    (wakeLog || events.map((t) => ({ at: t, back: null }))).concat([{ at: wokeAt }]).forEach((w) => {
      best2 = Math.max(best2, w.at - prev);
      prev = w.back == null ? w.at : w.back;
    });

    out.push(Object.assign({}, s, {
      settledAt,
      wokeAt,
      hadExit: true,
      edited: true,
      settleMinutes: Math.max(0, Math.round((settledAt - s.from) / 60000)),
      asleepMinutes: Math.max(0, Math.round((wokeAt - settledAt) / 60000)),
      /* A hand-logged session has no door behind it, so narrowing its window
         cannot turn "nobody was watching" into "nobody went in". Recomputing
         these from an empty event list would hand back a confident zero — the
         one thing psManualSessions holds null on purpose. */
      interventions: s.manual ? null : events.length,
      events,
      checks,
      longestStretch: s.manual ? null : Math.max(0, Math.round(best2 / 60000)),
    }, wakeLog ? { wakeLog, wakesSet: true, blindMin: 0 } : null));
  });
  return out;
}

/* ---------------------------------------------------------------------------
 * Away from the sensors.
 *
 * Everything above derives sleep from two things bolted to one room: a sound
 * machine and a door magnet. Away from that room they report nothing, and the
 * card cannot tell "he did not sleep" from "he slept somewhere I cannot see" —
 * which is the same zero-versus-missing rule this file already turns on, one
 * level up. On a weekend away the section would read no naps, no night, a wake
 * window of eleven hours and a nap OVERDUE by six: five confident statements,
 * every one of them wrong, on the days a parent is least able to check.
 *
 * Two things fix it, and they are deliberately separate because they answer
 * different questions.
 *
 * A MANUAL SESSION is sleep a person watched and the house did not. It is
 * recorded rather than derived, so it is the one thing in this file that a
 * fetch cannot recompute — which is exactly why it carries `manual: true` and
 * why every surface marks it: a logged number and a measured one must never
 * look the same, for the same reason a corrected one may not.
 *
 * An AWAY DAY says he was not here. It records no sleep at all: the nanny is
 * not going to be asked to log naps, and a card that guessed at them would be
 * inventing data to avoid admitting it has none. What it does is stop the card
 * COMPLAINING — no missing naps, no overdue nap, no hatched night reading as a
 * fault. The absence stays visible and stops being an alarm, which is the
 * difference between "nothing recorded" and "nothing to record".
 *
 * Stored the same way the corrections are, and for the same reason: an
 * input_text truncates at 255 characters, so a session is `start~dur` with the
 * start in epoch MINUTES, and a day is its eight-digit key. The oldest entries
 * fall off rather than the write failing, and anything past the fetch window is
 * pruned on write — a session the recorder can no longer show has nowhere to
 * render, and a day older than the strip has nothing left to un-flag.
 */
function psParseManual(raw) {
  if (!raw || raw === "unknown" || raw === "unavailable") return [];
  return String(raw).split("|").map((chunk) => {
    const p = chunk.split("~");
    const start = parseInt(p[0], 10);
    if (!Number.isFinite(start) || start <= 0) return null;
    /* `a` is a session STILL RUNNING — started by hand and not yet ended. It
       cannot be stored as a duration, because the duration is whatever it has
       reached by the time somebody looks. */
    const dur = p[1] === "a" ? null : parseInt(p[1], 10);
    if (dur != null && (!Number.isFinite(dur) || dur < 0)) return null;
    /* Fields past the duration are read by their PREFIX, not their place, so a
       token written before wake-ups existed parses exactly as it always did and
       one written after can carry any of them:
         n | p           the kind, when the hour would guess it wrong
         w142+11.264+    wake-ups logged live: minutes from the start, then how
                         long he was up — blank while he still is
         c2 | c3+        wake-ups remembered afterwards, as a count */
    let kind = null, wakes = null, count = null;
    p.slice(2).forEach((f) => {
      if (f === "n" || f === "p") kind = f;
      else if (/^w/.test(f)) {
        wakes = f.slice(1).split(".").filter(Boolean).map((x) => {
          const q = x.split("+");
          const off = parseInt(q[0], 10);
          const aw = q[1] == null || q[1] === "" ? null : parseInt(q[1], 10);
          return Number.isFinite(off) && off >= 0 ? [off, Number.isFinite(aw) && aw >= 0 ? aw : null] : null;
        }).filter(Boolean);
      } else {
        const c = /^c(\d+)(\+?)$/.exec(f);
        if (c) count = { n: parseInt(c[1], 10), plus: !!c[2] };
      }
    });
    return { start: start * 60000, dur, kind, wakes, count };
  }).filter(Boolean);
}

function psWriteManual(list) {
  let parts = (list || []).slice()
    .sort((a, b) => a.start - b.start)
    .map((e) => `${Math.round(e.start / 60000)}~${e.dur == null ? "a" : Math.round(e.dur)}${
      e.kind ? `~${e.kind}` : ""}${
      e.wakes && e.wakes.length ? `~w${e.wakes.map((w) => `${Math.round(w[0])}+${w[1] == null ? "" : Math.round(w[1])}`).join(".")}` : ""}${
      e.count ? `~c${e.count.n}${e.count.plus ? "+" : ""}` : ""}`);
  while (parts.length && parts.join("|").length > 255) parts.shift();
  return parts.join("|");
}

/* The same session shape the derivation produces, so nothing downstream has to
   know which kind it is holding — with three fields that are deliberately NULL
   rather than zero.

   Nobody was watching a door. `interventions: 0` would be the card claiming an
   undisturbed night on the strength of having no sensor in the room, and the
   "Went in" meter would read a confident zero against his band — the best night
   of the week, invented. `longestStretch` falls with it, because it is the same
   claim measured differently. A null reaches `psHealthMeter` as a missing
   reading and draws the state that was designed for exactly this. */
function psManualSessions(entries, opts) {
  const o = opts || {};
  const now = o.now == null ? Date.now() : o.now;
  const nightAfter = o.night_after_hour == null ? 18 : o.night_after_hour;
  const morning = o.morning_hour == null ? 5 : o.morning_hour;

  return (entries || []).map((e) => {
    const from = e.start;
    const active = e.dur == null;
    const to = active ? Math.max(from, now) : from + e.dur * 60000;
    const hr = new Date(from).getHours();
    /* Kind is decided the same way a derived session's is — by the hour it
       started — with an explicit override for the case the clock gets wrong: a
       7pm nap in a different time zone, or an early night on a bad day. */
    const night = e.kind === "n" ? true
      : e.kind === "p" ? false : (hr >= nightAfter || hr < morning);
    const anchor = new Date(from);
    if (night && hr < morning) anchor.setDate(anchor.getDate() - 1);
    const mins = Math.max(0, Math.round((to - from) / 60000));

    /* Wake-ups LOGGED LIVE are a fact the person at the cot recorded, so they
       count exactly as a door trip would — and the minutes he was up come off
       the night. A COUNT remembered the next morning is a number with no times
       to it: it answers "how many" and nothing else, so it fills
       `interventions` and leaves `longestStretch` unknown. Neither present is
       still null: nobody said. */
    const wakeLog = (e.wakes || []).filter((w) => w[0] * 60000 <= to - from).map((w) => {
      const at = from + w[0] * 60000;
      const back = w[1] == null ? (active ? null : to) : Math.min(to, at + w[1] * 60000);
      return { at, back };
    });
    const awakeMin = wakeLog.reduce((a, w) => a + Math.max(0, Math.round(((w.back == null ? now : w.back) - w.at) / 60000)), 0);
    let longest = null;
    if (wakeLog.length && !active) {
      let prev = from;
      longest = 0;
      wakeLog.forEach((w) => { longest = Math.max(longest, Math.round((w.at - prev) / 60000)); prev = w.back; });
      longest = Math.max(longest, Math.round((to - prev) / 60000));
    }
    const interventions = wakeLog.length || e.wakes ? wakeLog.length
      : e.count ? e.count.n : null;

    return {
      from, to, active, splits: 1, minutes: mins,
      night, day: psDayKey(anchor),
      /* Not zero. See above. */
      interventions,
      wakesPlus: !!(e.count && e.count.plus),
      wakeLog,
      awakeNow: !!(active && wakeLog.length && wakeLog[wakeLog.length - 1].back == null),
      events: wakeLog.map((w) => w.at), doorAt: [],
      /* Logged asleep-to-awake, so there is no settling to report and none is
         claimed: `settledAt` is the start, and `settleMinutes` is a real zero
         because the window being recorded IS the sleep. */
      settledAt: from, wokeAt: to,
      settleMinutes: 0, asleepMinutes: Math.max(0, mins - awakeMin),
      hadExit: true,
      longestStretch: longest,
      manual: true,
      kind: e.kind || null,
    };
  });
}

/* A hand-logged session SUPERSEDES anything derived that overlaps it.
 *
 * The two sources can both be running — the Hatch travels, and a nap logged in
 * a car seat can land on top of a Hatch left playing in an empty room at home.
 * Two sessions over one span would double the day's nap total and produce a
 * third nap ring for a nap that happened once. The person who logged it was
 * there and the derivation was not, so the log wins, whole. */
function psMergeManual(derived, manual) {
  if (!manual || !manual.length) return derived || [];
  const keep = (derived || []).filter(
    (s) => !manual.some((m) => m.from < s.to && s.from < m.to));
  return keep.concat(manual).sort((a, b) => a.from - b.from);
}

/* Days he was not here, as eight-digit local day keys — the same key
   `psDayKey` produces, with the dashes taken out to fit the store. */
function psParseAway(raw) {
  if (!raw || raw === "unknown" || raw === "unavailable") return [];
  return String(raw).split("|")
    .map((k) => String(k).trim())
    .filter((k) => /^\d{8}$/.test(k))
    .map((k) => `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`);
}

function psWriteAway(days) {
  const seen = {};
  let parts = (days || []).filter((d) => {
    const k = String(d).replace(/-/g, "");
    if (!/^\d{8}$/.test(k) || seen[k]) return false;
    seen[k] = 1;
    return true;
  }).map((d) => String(d).replace(/-/g, "")).sort();
  while (parts.length && parts.join("|").length > 255) parts.shift();
  return parts.join("|");
}

/* When he WOKE, which is the end of the Hatch span unless a correction moved
 * it in. Every surface that prints a wake time, or measures from one, has to
 * go through this — otherwise a correction changes the asleep minutes and
 * leaves the clock time beside them still reading the Hatch, which is exactly
 * the "session's start, its block on the day rail and its length disagreeing"
 * that recording the WINDOW rather than a duration was supposed to prevent.
 *
 * Shipped that way from the start: the night rail alone read `wokeAt`, while
 * the night's "Down / up" row, the nap rows, the day rail and the awake-since
 * chip all read `to`. Reported as a corrected wake-up not moving anything on
 * the dashboard — and the chip is the loudest of them, since a wake time
 * pulled 25 minutes earlier is 25 minutes missing from the wake window that
 * decides when the next nap is due. */
function psWokeAt(s) {
  return s && s.wokeAt != null ? s.wokeAt : (s || {}).to;
}

/* Cross-session numbers: the ones worth having whether or not this card is
   what displays them.
 *
 *   wakeWindow      how long he has been up. For a baby this is what predicts
 *                   the next nap, and it is the difference between reporting
 *                   history and saying what happens next.
 *   longestStretch  per session above — surfaced here as the night's headline.
 *   bedtimeSpread   how consistent bedtime is across the window, as a ± in
 *                   minutes. Consistency is the thing sleep advice is actually
 *                   about, and a mean alone hides it.
 *
 * Bedtimes are shifted past midnight before averaging: a 00:20 bedtime is a
 * late night, not an early one, and treating it as minute 20 would drag the
 * mean back by eleven hours and report a wild spread on a settled week. */
function psNurseryStats(sessions, opts) {
  const o = opts || {};
  const now = o.now == null ? Date.now() : o.now;
  const all = sessions || [];

  const nights = all.filter((s) => s.night && !s.active).slice(-(o.days || 7));
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

  /* How long he slept is known for a hand-logged night; how many times somebody
     went in is not, and neither is the longest undisturbed run. Averaging a
     null in gives NaN, and defaulting it to zero would be worse — it would pull
     his intervention average down every time the family goes away. So the two
     door-derived averages are taken over the nights that HAD a door.

     A night the server was down through is out for the same reason: the door
     was unwatched for those hours, so its count is a lower bound and its
     longest stretch is inflated by however long nobody was looking. */
  const observed = nights.filter((s) => !s.manual && !s.blindMin);
  const avgNightMin = nights.length ? Math.round(mean(nights.map((s) => s.asleepMinutes))) : null;
  const avgIns = observed.length ? mean(observed.map((s) => s.interventions)) : null;
  const avgStretch = observed.length ? Math.round(mean(observed.map((s) => s.longestStretch))) : null;

  const beds = nights.map((s) => {
    const d = new Date(s.from);
    const m = d.getHours() * 60 + d.getMinutes();
    return m < 720 ? m + 1440 : m;      /* after midnight is late, not early */
  });
  const bedMean = beds.length ? Math.round(mean(beds)) % 1440 : null;
  const bedSpread = beds.length > 1
    ? Math.round(Math.sqrt(mean(beds.map((b) => (b - mean(beds)) ** 2))))
    : null;

  /* Awake since the last session ended — null while he is actually asleep,
     because "awake 0m" during a nap is a lie rather than a zero. */
  const live = all.find((s) => s.active);
  const ended = all.filter((s) => !s.active);
  const last = ended.length ? ended[ended.length - 1] : null;
  const wakeSince = live || !last ? null : psWokeAt(last);
  const wakeWindowMin = wakeSince == null ? null : Math.max(0, Math.round((now - wakeSince) / 60000));

  /* When the next nap is due — the question the wake window is the INPUT to.
   *
   * `wakeWindowMin` says how long he has been up, which is the number you then
   * do arithmetic on; the chip was spending itself on that and leaving the
   * answer to be worked out in your head. So: measure how long he is usually
   * up before he goes down again, and add it to when he actually woke.
   *
   * The window is OBSERVED, never configured. Every threshold in this file is
   * set from his own data for the same reason a fixed twelve-hour ring was
   * wrong — a number typed into config is a claim about a baby who is still
   * changing. Each ended session that is followed by another gives one sample:
   * the gap between the two. Nights are excluded as the FOLLOWING session — the
   * gap before bedtime is an afternoon, not a wake window — and as the leading
   * one, because the morning gap is set by when the night ended rather than by
   * how long he can stay up.
   *
   * The MEDIAN, not the mean. One 4h car-trip gap drags a mean of five samples
   * by nearly an hour, and the days he skips a nap are exactly the days that
   * produce the outliers. */
  const gaps = [];
  for (let i = 0; i < all.length - 1; i++) {
    const a = all[i];
    const b = all[i + 1];
    if (a.active || a.night || b.night) continue;
    const g = Math.round((b.from - a.to) / 60000);
    /* A gap that spans a night is not a wake window; nor is a re-settle that
       reads as two sessions minutes apart. */
    if (g >= 30 && g <= 8 * 60) gaps.push(g);
  }
  const median = (xs) => {
    const v = xs.slice().sort((x, y) => x - y);
    const m = v.length >> 1;
    return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
  };
  /* Two samples is the floor. One gap is an anecdote, and a prediction drawn
     from it would be stated with the same confidence as one drawn from a
     fortnight — so below the floor there is NO prediction, and the chip falls
     back to saying what it knows rather than inventing what it does not. */
  const napWindowMin = gaps.length >= 2 ? median(gaps) : null;
  const napDueAt = wakeSince != null && napWindowMin != null
    ? wakeSince + napWindowMin * 60000 : null;
  const napDueInMin = napDueAt == null ? null : Math.round((napDueAt - now) / 60000);

  return {
    nights: nights.length,
    avgNightMin, avgIns, avgStretch,
    bedMean, bedSpread,
    wakeSince, wakeWindowMin,
    napWindowMin, napDueAt, napDueInMin,
    napSamples: gaps.length,
  };
}

/* HIS OWN NORMAL, per metric — the bands the expanded face reads against.
 *
 * The expanded view used to explain how each number was DERIVED: settling
 * against asleep, the intervention list, the honest lower and upper bounds.
 * That precision is right and survives below, but it is aimed at a reader who
 * does not trust the number yet. The question actually being asked of this
 * section every morning is "is that normal for him, and is the week going the
 * right way" — which is the band-and-meter vocabulary from Body, pointed at
 * Baby. It costs nothing extra to compute: the sessions are already derived
 * from the seven-day fetch, so his normal is free where every Apple Health band
 * needs a template mirror and a nightly ring buffer.
 *
 * A ring would be the wrong unit here for the reason it was wrong in Body: a
 * ring shows a fraction of a goal, and nobody sets a goal for how long a baby
 * sleeps. The night ring on the collapsed face survives precisely because it is
 * already scaled to HIS OWN average rather than to a number somebody picked.
 *
 * Mean ± one standard deviation, over the completed nights in the window.
 *
 * TWO NIGHTS IS THE FLOOR, the same floor the nap prediction uses: a band drawn
 * from one night is a claim about a baby stated with the confidence of a
 * fortnight. Below it there is no band, and `psHealthMeter` then draws the value
 * with NO TRACK AT ALL — which is the designed state, not a broken one.
 *
 * Each band carries a minimum half-width. Two reasons, and the second is the
 * one that bites: a band narrower than the noise in the measurement claims a
 * precision the door sensor does not have, and a perfectly consistent week
 * would produce a ZERO-WIDTH band, which `psHmDomain` correctly refuses — so
 * the meter would silently lose its rail on exactly the weeks it had the most
 * to say. */
function psNurseryNorms(sessions, opts) {
  const o = opts || {};
  const nights = (sessions || []).filter((s) => s.night && !s.active).slice(-(o.days || 7));
  const observed = nights.filter((s) => !s.manual && !s.blindMin);

  /* Bedtimes are shifted past midnight before anything is done with them, for
     the same reason `psNurseryStats` shifts them: a 00:20 bedtime is a late
     night, not an early one, and treating it as minute 20 drags the mean back
     eleven hours and reports a wild spread on a settled week. The meter
     compares a shifted value against a shifted band, so the rail never sees a
     raw clock minute. */
  const bedOf = (s) => {
    const d = new Date(s.from);
    const m = d.getHours() * 60 + d.getMinutes();
    return m < 720 ? m + 1440 : m;
  };

  const band = (xs, floor) => {
    if (xs.length < 2) return null;
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    const half = Math.max(sd, floor);
    return { lo: m - half, hi: m + half, mean: m };
  };

  return {
    nights: nights.map((s) => ({
      day: s.day,
      from: s.from,
      asleep: s.asleepMinutes,
      bed: bedOf(s),
      longest: s.longestStretch,
      ins: s.interventions,
      edited: !!s.edited,
      manual: !!s.manual,
      blind: !!s.blindMin,
    })),
    asleep: band(nights.map((s) => s.asleepMinutes), 15),
    bed: band(nights.map(bedOf), 10),
    /* His naps, split by WHEN THEY FALL rather than by their index in the day.
       A band keyed to "the first nap" and a label reading "Morning" are two
       different rules answering the same question, and they disagree the first
       day he only naps once — the single afternoon nap becomes slot 0 and is
       judged against a week of morning naps. One rule: the clock decides both
       the bucket and the word, so the label always names the band behind it.
       The floor is 10 minutes because these are short — a band narrower than
       that claims a precision two contact sensors do not have. */
    naps: (() => {
      const keys = {};
      nights.forEach((s) => { keys[s.day] = 1; });
      const naps = (sessions || []).filter((s) => !s.night && !s.active && keys[s.day]);
      const at = (s) => new Date(s.from).getHours();
      return {
        am: band(naps.filter((s) => at(s) < 12).map((s) => s.asleepMinutes), 10),
        pm: band(naps.filter((s) => at(s) >= 12).map((s) => s.asleepMinutes), 10),
      };
    })(),
    /* Door-derived, so hand-logged nights are not in these two — see
       psNurseryStats. A band is a claim about his normal, and a night nobody
       measured cannot narrow it or widen it. */
    longest: band(observed.map((s) => s.longestStretch), 20),
    ins: band(observed.map((s) => s.interventions), 0.5),
    blindNights: nights.filter((s) => s.blindMin).length,
  };
}

/* ---- the permanent log ----------------------------------------------------
 *
 * The recorder keeps about ten days, so everything above is derived from a
 * window that slides: a night three weeks ago is not lost, it was never kept.
 * The log is a `todo` list (local_todo), one item per FINISHED session, written
 * by the card the first time it sees one. A to-do list because it is the one
 * store in Home Assistant a card can append to, read back in full and edit in
 * place, with no 255-character cap and no retention.
 *
 * Authority is split by age. While the recorder still holds a session the
 * derivation is the truth and the log item is kept in step with it — a
 * correction made on Tuesday rewrites Tuesday's item. Once the recorder has
 * forgotten it, the item IS the record, and the card reads it back as a
 * session of the same shape. Items are marked completed as they are written,
 * so the list reads as an archive rather than nine hundred open tasks.
 *
 * One item per session, keyed by its start minute. Two phones open at once can
 * both write the same night; reading keeps the newest per key, so a duplicate
 * costs a line in the list and nothing on screen.
 *
 * The description is "v1 " + JSON, in minutes, short keys:
 *   s start · e woke · k n|p · a asleep · st settle · w wake-ups (absent =
 *   unknown) · wp a floor · ev wake-ups as offsets from s · ls longest
 *   stretch · src h(atch)|m(anual) · ed corrected · pl a(way)
 */
function psLogEncode(s, opts) {
  const o = opts || {};
  const min = (t) => Math.round(t / 60000);
  const from = min(s.from), woke = min(psWokeAt(s));
  const d = { s: from, e: woke, k: s.night ? "n" : "p", a: s.asleepMinutes };
  if (s.settleMinutes) d.st = s.settleMinutes;
  if (s.interventions != null) d.w = s.interventions;
  if (s.blindMin || s.wakesPlus) d.wp = 1;
  if ((s.events || []).length) d.ev = s.events.map((t) => min(t) - from);
  if (s.longestStretch != null) d.ls = s.longestStretch;
  d.src = s.manual ? "m" : "h";
  if (s.edited) d.ed = 1;
  if (o.away) d.pl = "a";
  const when = new Date(s.from);
  const summary = `${s.night ? "Night" : "Nap"} · ${when.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${
    when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} · ${psHM(s.asleepMinutes)}`;
  return { key: from, summary, description: "v1 " + JSON.stringify(d), data: d };
}

/* An item back into a session the rest of the card already understands. What
   was never stored stays null — an archived night with no count is "?", never
   an undisturbed one. */
function psLogDecode(item, opts) {
  const desc = item && item.description;
  if (!desc || desc.slice(0, 3) !== "v1 ") return null;
  let d;
  try { d = JSON.parse(desc.slice(3)); } catch (e) { return null; }
  /* `x`: somebody removed this one. The item stays, the session does not. */
  if (!d || d.x || !Number.isFinite(d.s) || !Number.isFinite(d.e) || d.e < d.s) return null;
  const morning = ((opts || {}).morning_hour == null ? 5 : opts.morning_hour);
  const from = d.s * 60000, to = d.e * 60000;
  const night = d.k === "n";
  const anchor = new Date(from);
  if (night && anchor.getHours() < morning) anchor.setDate(anchor.getDate() - 1);
  const settle = Number.isFinite(d.st) ? d.st : 0;
  return {
    from, to, wokeAt: to, active: false, splits: 1,
    minutes: Math.round((to - from) / 60000),
    night, day: psDayKey(anchor),
    interventions: Number.isFinite(d.w) ? d.w : null,
    wakesPlus: !!d.wp,
    events: Array.isArray(d.ev) ? d.ev.map((m) => from + m * 60000) : [],
    doorAt: [],
    settledAt: from + settle * 60000, settleMinutes: settle,
    asleepMinutes: Number.isFinite(d.a) ? d.a : Math.round((to - from) / 60000) - settle,
    hadExit: true,
    longestStretch: Number.isFinite(d.ls) ? d.ls : null,
    manual: d.src === "m",
    edited: !!d.ed,
    away: d.pl === "a",
    archived: true,
    logKey: d.s,
  };
}

/* The newest item per start minute: a second phone's duplicate, or an item
   rewritten after a correction, never draws twice. */
function psLogIndex(items) {
  const by = {};
  (items || []).forEach((it) => {
    const s = psLogDecode(it);
    if (!s) return;
    const prev = by[s.logKey];
    if (!prev || String(it.uid) > String(prev.item.uid)) by[s.logKey] = { item: it, session: s };
  });
  return by;
}

/* Has a correction taken this start out of the record: removed outright, or
   joined into another session? The log remembers what it was told before that,
   so without this a removed nap came straight back out of the archive. */
function psEditHides(edits, from, tolMin) {
  const tol = (tolMin == null ? 3 : tolMin) * 60000;
  return (edits || []).some((e) => (e.del
    ? Math.abs(e.start - from) <= tol
    : (e.join || []).some((off) => Math.abs(e.start + off * 60000 - from) <= tol)));
}

/* A log item marked as removed. Its data stays readable in the list. */
function psLogBury(item) {
  let d;
  try { d = JSON.parse(String(item.description).slice(3)); } catch (e) { return null; }
  return { summary: `Removed · ${String(item.summary || "").replace(/^Removed · /, "")}`,
    description: "v1 " + JSON.stringify(Object.assign(d, { x: 1 })) };
}

/* Archived sessions the live window does not cover, joined to it. Anything
   that overlaps a live session gives way: the live one is the derivation. */
function psLogMerge(live, archived) {
  const add = (archived || []).filter((a) => !(live || []).some((l) => l.from < a.to && a.from < (l.active ? Infinity : psWokeAt(l))));
  return (live || []).concat(add).sort((a, b) => a.from - b.from);
}

Object.assign(PurdyShellCard.prototype, {

  /* A longer window than the shared 26h fetch, because this section is about
     comparing days. Kept as its own request rather than widening the shared
     one: the graphs and room sparklines have no use for a week of data, and
     two entities over seven days is a far smaller query than nine over one. */
  _nurserySection() {
    return (this._config.sections || []).find((s) => s.type === "nursery");
  },

  _startNursery() {
    const sec = this._nurserySection();
    if (!sec) return;
    const run = () => this._fetchNursery();
    run();
    if (this._nurseryTimer) clearInterval(this._nurseryTimer);
    this._nurseryTimer = setInterval(run, (this._config.history_refresh_minutes || 5) * 60 * 1000);
  },

  async _fetchNursery() {
    const sec = this._nurserySection();
    if (!sec || !this._hass || !this._hass.callApi) return;
    const ids = [sec.hatch, sec.door].filter(Boolean);
    if (!ids.length) return;
    const days = sec.days || 7;
    const start = new Date(Date.now() - days * 86400000).toISOString();
    try {
      const res = await this._hass.callApi(
        "GET",
        /* end_time is NOT optional. Without it the recorder defaults to
           start + 1 DAY, so a seven-day window would quietly stop six days
           ago and the newest sample would stretch to the right-hand edge.
           See pcNowIso() in 05-shared.js. */
        `history/period/${start}?filter_entity_id=${ids.join(",")}` +
        `&end_time=${encodeURIComponent(pcNowIso())}&minimal_response&no_attributes`
      );
      const hist = {};
      (res || []).forEach((series) => {
        if (!series || !series.length) return;
        const id = series[0].entity_id;
        if (!id) return;
        hist[id] = series
          .map((p) => ({ t: new Date(p.last_changed || p.last_updated).getTime(), s: p.state }))
          .filter((p) => Number.isFinite(p.t))
          .sort((a, b) => a.t - b.t);
      });
      this._nursery = hist;
      this._nurseryErr = null;
      this._last = null;
      this._render();
      /* Borrowed by the desk, which carries no log: guard rather than assume. */
      if (typeof this._fetchSleepLog === "function") this._fetchSleepLog();
    } catch (e) {
      this._nurseryErr = (e && e.message) || "recorder did not answer";
      this._last = null;
      this._render();
    }
  },

  /* --- the permanent log (see psLogEncode) --------------------------------- */
  _sleepLogEntity(sec) {
    const l = sec && sec.log;
    return typeof l === "string" ? l : (l && l.entity) || null;
  },

  async _fetchSleepLog() {
    const sec = this._nurserySection();
    const ent = this._sleepLogEntity(sec);
    if (!ent || !this._hass || !this._hass.callWS) return;
    try {
      const res = await this._hass.callWS({ type: "todo/item/list", entity_id: ent });
      this._sleepLog = { items: (res && res.items) || [], at: Date.now() };
      this._sleepLogIdx = psLogIndex(this._sleepLog.items);
      this._sleepLogErr = null;
      this._last = null;
      this._render();
      this._syncSleepLog();
    } catch (e) {
      this._sleepLogErr = (e && e.message) || "log did not answer";
    }
  },

  /* Archived sessions, decoded. Empty until the list has been read once. */
  _nurseryArchive() {
    const sec = this._nurserySection();
    const edits = this._napEdits(sec), tol = ((sec || {}).edits || {}).match_tolerance_min;
    return Object.values(this._sleepLogIdx || {}).map((x) => x.session)
      .filter((s) => !psEditHides(edits, s.from, tol));
  },

  /* Take sessions out of the permanent log, now rather than on the next pass:
     a hand-logged one leaves nothing behind in its own store to say it went. */
  async _logForget(starts) {
    const ent = this._sleepLogEntity(this._nurserySection());
    if (!ent || !this._hass || !this._hass.callService) return;
    const idx = this._sleepLogIdx || {};
    for (const t of starts || []) {
      const key = Math.round(t / 60000);
      const have = idx[key];
      const dead = have && psLogBury(have.item);
      if (!dead) continue;
      delete idx[key];
      try {
        await this._hass.callService("todo", "update_item", { entity_id: ent, item: have.item.uid,
          rename: dead.summary, description: dead.description, status: "completed" });
      } catch (e) { this._sleepLogErr = (e && e.message) || "log write failed"; }
    }
  },

  /* Write what the log is missing and correct what it has wrong, for every
     finished session the recorder still holds. One pass at a time; a write
     is followed by one re-read. A session must have been over for twenty
     minutes, so a nap whose Hatch is restarted after a short gap is not
     archived as two. */
  async _syncSleepLog() {
    const sec = this._nurserySection();
    const ent = this._sleepLogEntity(sec);
    if (!ent || !this._nursery || !this._sleepLog || this._sleepLogBusy || !this._hass || !this._hass.callService) return;
    this._sleepLogBusy = true;
    let wrote = 0;
    try {
      const now = this._nowMs();
      const idx = this._sleepLogIdx || {};
      const live = this._nurserySessions(sec).filter((s) => !s.active && psWokeAt(s) < now - 20 * 60000);
      for (const s of live) {
        if (wrote >= 40) break;
        const enc = psLogEncode(s, { away: this._isAwayDay(sec, s.day) });
        const have = idx[enc.key];
        if (!have) {
          await this._hass.callService("todo", "add_item", { entity_id: ent, item: enc.summary, description: enc.description });
          wrote++;
        } else if (have.item.description !== enc.description || have.item.summary !== enc.summary || have.item.status !== "completed") {
          await this._hass.callService("todo", "update_item", { entity_id: ent, item: have.item.uid, rename: enc.summary, description: enc.description, status: "completed" });
          wrote++;
        }
      }
      const edits = this._napEdits(sec), tol = (sec.edits || {}).match_tolerance_min;
      const dead = Object.values(idx).filter((x) => psEditHides(edits, x.session.from, tol)).map((x) => x.session.from);
      if (dead.length) { await this._logForget(dead); wrote += dead.length; }
      /* Anything left open — a write from this pass, or another phone's — is
         filed as done, so the list stays an archive. */
      for (const it of (this._sleepLog.items || [])) {
        if (wrote >= 80) break;
        if (it.status !== "completed" && psLogDecode(it)) {
          await this._hass.callService("todo", "update_item", { entity_id: ent, item: it.uid, status: "completed" });
          wrote++;
        }
      }
    } catch (e) {
      this._sleepLogErr = (e && e.message) || "log write failed";
    } finally {
      this._sleepLogBusy = false;
    }
    if (wrote) setTimeout(() => this._fetchSleepLog(), 1500);
  },

  /* One clock for the whole render path. Every nap fixture in the suite was
     anchored to `Date.now() - 3h`, which is a NAP in the afternoon and a NIGHT
     after nine — so six tests passed all day and failed every evening, and the
     suite could not be trusted at exactly the hour the nursery card matters
     most. An explicit seam is the fix; the fixtures set `_testNow`. */
  _nowMs() { return this._testNow == null ? Date.now() : this._testNow; },

  _nurserySessions(sec) {
    return psApplyNapEdits(this._nurseryRaw(sec),
      this._napEdits(sec), (sec.edits || {}).match_tolerance_min,
      Object.assign({}, sec.edits || {}, { now: this._nowMs() }));
  },

  /* Before the corrections: what the sensors and the hand log say. */
  _nurseryRaw(sec) {
    const h = this._nursery || {};
    const opts = Object.assign({}, sec, { now: this._nowMs() });
    const derived = psNurserySessions(h[sec.hatch], h[sec.door], opts);
    /* Hand-logged sessions join the derived ones BEFORE the corrections are
       applied, so one pipeline feeds every surface and the desk — which
       borrows this method — cannot end up showing a different set of sessions
       from the phone. A log supersedes anything derived that overlaps it. */
    const manual = psManualSessions(this._manualEntries(sec), opts);
    return psMergeManual(derived, manual);
  },

  /* --- corrections --------------------------------------------------------
     Read straight out of hass rather than fetched: the store is an ordinary
     entity, it is in the watched set, and a write repaints the section on the
     state change it causes. There is nothing to keep in sync. */
  _napEditStore(sec) {
    const s = sec || this._nurserySection();
    return s && s.edits && s.edits.store;
  },

  _napEdits(sec) {
    const store = this._napEditStore(sec);
    if (!store || !this._hass) return [];
    return psParseNapEdits(pcState(this._hass, store));
  },

  /* --- away from the sensors ----------------------------------------------
     Both stores are ordinary entities in the watched set, so a write repaints
     the section on the state change it causes — the same contract the
     corrections store has, and the reason neither of these is fetched. */
  _manualCfg(sec) {
    const s = sec || this._nurserySection();
    return (s && s.manual) || {};
  },

  _manualStore(sec) { return this._manualCfg(sec).store; },

  _manualEntries(sec) {
    const store = this._manualStore(sec);
    if (!store || !this._hass) return [];
    return psParseManual(pcState(this._hass, store));
  },

  _awayStore(sec) { return this._manualCfg(sec).away_store; },

  /* "Nanny day" by default because that is what these days are here. It is
     config rather than a constant so a week away reads as one. */
  _awayLabel(sec) { return this._manualCfg(sec).away_label || "Nanny day"; },

  _awayDays(sec) {
    const store = this._awayStore(sec);
    if (!store || !this._hass) return [];
    return psParseAway(pcState(this._hass, store));
  },

  _isAwayDay(sec, dayKey) {
    return this._awayDays(sec).indexOf(dayKey) !== -1;
  },

  /* One write path for both stores, so the pruning rule is stated once. Both
     are capped at 255 characters and both are pruned to the window the card
     can still draw: an entry outside it has nothing left to render onto. */
  _manualWrite(sec, entries) {
    const store = this._manualStore(sec);
    if (!store || !this._hass) return;
    const floor = this._nowMs() - ((sec.days || 7) + 1) * 86400000;
    const keep = (entries || []).filter((e) => e.dur == null || e.start >= floor);
    this._hass.callService("input_text", "set_value",
      { entity_id: store, value: psWriteManual(keep) });
    this._last = null;
    this._render();
  },

  _awayWrite(sec, days) {
    const store = this._awayStore(sec);
    if (!store || !this._hass) return;
    const floor = new Date(this._nowMs() - ((sec.days || 7) + 1) * 86400000);
    const cut = psDayKey(floor);
    this._hass.callService("input_text", "set_value",
      { entity_id: store, value: psWriteAway((days || []).filter((d) => d >= cut)) });
    this._last = null;
    this._render();
  },

  /* The running hand-logged session, if there is one. At most one: a second
     Start while one is open would leave two sessions running with no way to
     tell which the Stop belonged to. */
  _manualLive(sec) {
    return this._manualEntries(sec).find((e) => e.dur == null) || null;
  },

  _manualStart(kind) {
    const sec = this._nurserySection();
    if (!sec || !this._manualStore(sec) || this._manualLive(sec)) return;
    pcHaptic("medium");
    /* To the minute, because the store holds minutes — rounding it here rather
       than at the write is what keeps the elapsed figure on screen agreeing
       with the one that lands in the helper. */
    const start = Math.round(this._nowMs() / 60000) * 60000;
    this._manualWrite(sec, this._manualEntries(sec).concat([{ start, dur: null, kind: kind === "n" || kind === "p" ? kind : null }]));
  },

  /* Stopping is what records the session, so it is a completion rather than a
     destructive act and takes no arm — unlike stopping the Hatch, which ends
     the white noise in the room as well as the record. */
  _manualStop() {
    const sec = this._nurserySection();
    const live = sec && this._manualLive(sec);
    if (!live) return;
    pcHaptic("success");
    const dur = Math.max(0, Math.round((this._nowMs() - live.start) / 60000));
    this._manualWrite(sec, this._manualEntries(sec)
      .map((e) => (e.start === live.start ? Object.assign({}, e, { dur }) : e)));
  },

  /* --- a night logged live, away from home ---------------------------------
   *
   * The night logger's three buttons, written straight into the running
   * session's token: He woke stamps a wake-up and leaves it open, Back asleep
   * closes it with the minutes he was up, and Up for day ends the night. A
   * wake still OPEN when the night ends was the get-up itself — the night ends
   * there, rather than counting the morning as a wake-up. */
  _manualLiveEdit(fn) {
    const sec = this._nurserySection();
    const live = sec && this._manualLive(sec);
    if (!live) return;
    const next = fn(Object.assign({}, live, { wakes: (live.wakes || []).map((w) => w.slice()) }));
    if (!next) return;
    this._manualWrite(sec, this._manualEntries(sec).map((e) => (e.start === live.start ? next : e)));
  },

  _manualWoke() {
    pcHaptic("medium");
    const now = this._nowMs();
    this._manualLiveEdit((e) => {
      const last = e.wakes[e.wakes.length - 1];
      if (last && last[1] == null) return null;
      e.wakes.push([Math.max(0, Math.round((now - e.start) / 60000)), null]);
      return e;
    });
  },

  _manualBack() {
    pcHaptic("light");
    const now = this._nowMs();
    this._manualLiveEdit((e) => {
      const last = e.wakes[e.wakes.length - 1];
      if (!last || last[1] != null) return null;
      last[1] = Math.max(0, Math.round((now - e.start) / 60000) - last[0]);
      return e;
    });
  },

  /* One step back: an open wake-up is withdrawn, a closed one reopened. With
     nothing logged yet it withdraws the bedtime itself — the button pressed by
     mistake — which the logger guards with an arm. */
  _manualUndo() {
    pcHaptic("light");
    const sec = this._nurserySection();
    const live = sec && this._manualLive(sec);
    if (!live) return;
    if (!(live.wakes || []).length) { this._manualDrop(live.start); return; }
    this._manualLiveEdit((e) => {
      const last = e.wakes[e.wakes.length - 1];
      if (last[1] == null) e.wakes.pop(); else last[1] = null;
      return e;
    });
  },

  _manualUp() {
    pcHaptic("success");
    const now = this._nowMs();
    this._manualLiveEdit((e) => {
      const last = e.wakes[e.wakes.length - 1];
      if (last && last[1] == null) { e.wakes.pop(); e.dur = last[0]; }
      else e.dur = Math.max(0, Math.round((now - e.start) / 60000));
      if (!e.wakes.length) e.wakes = [];
      return e;
    });
  },

  /* How far the running session's start can move: never past now or the first
     wake-up logged in it, never back into the session before it, and no
     further back than half a day. */
  _manualStartLimits() {
    const sec = this._nurserySection();
    const live = sec && this._manualLive(sec);
    if (!live) return null;
    const M = 60000, first = (live.wakes || [])[0];
    const hi = first ? live.start + first[0] * M : Math.floor(this._nowMs() / M) * M;
    const prev = this._nurserySessions(sec)
      .filter((s) => !s.active && s.from < live.start)
      .map((s) => Math.ceil(Math.max(s.to, s.wokeAt == null ? s.to : s.wokeAt) / M) * M);
    const lo = Math.min(live.start, Math.max(live.start - 720 * M, ...prev));
    return { lo, hi: Math.max(hi, live.start) };
  },

  /* The bedtime of a session still running. The logged wake-ups are offsets
     from the start, so they shift the other way and keep their clock times. */
  _manualRestart(at) {
    const lim = this._manualStartLimits();
    if (!lim || !Number.isFinite(at)) return;
    const start = Math.max(lim.lo, Math.min(lim.hi, Math.round(at / 60000) * 60000));
    pcHaptic("success");
    this._manualLiveEdit((e) => {
      const d = Math.round((e.start - start) / 60000);
      if (!d) return null;
      e.wakes.forEach((w) => { w[0] += d; });
      e.start = start;
      return e;
    });
  },

  _manualAdd(from, to, kind) {
    const sec = this._nurserySection();
    if (!sec || !this._manualStore(sec)) return;
    const start = Math.round(from / 60000) * 60000;
    const dur = Math.max(0, Math.round((to - from) / 60000));
    pcHaptic("success");
    this._manualWrite(sec, this._manualEntries(sec)
      .filter((e) => Math.abs(e.start - start) > 60000)
      .concat([{ start, dur, kind: kind || null }]));
  },

  /* Matched on start within a minute rather than exactly, for the reason the
     corrections are: the session on screen carries the rounded start. */
  _manualDrop(start) {
    const sec = this._nurserySection();
    if (!sec || !this._manualStore(sec)) return;
    this._manualWrite(sec, this._manualEntries(sec)
      .filter((e) => Math.abs(e.start - start) > 60000));
  },

  /* Moving a session keeps what was logged inside it. Wake-ups are stored as
     minutes from the start, so a start pulled earlier pushes every offset out
     by the same amount — the wake-ups stay at the clock times they happened —
     and one the new window no longer covers is dropped with it. `extra`
     carries a remembered count, set from the correction sheet. */
  _manualSet(oldStart, from, to, kind, extra) {
    const sec = this._nurserySection();
    if (!sec || !this._manualStore(sec)) return;
    const start = Math.round(from / 60000) * 60000;
    const dur = Math.max(0, Math.round((to - from) / 60000));
    const old = this._manualEntries(sec).find((e) => Math.abs(e.start - oldStart) <= 60000) || {};
    const shift = Math.round(((old.start == null ? start : old.start) - start) / 60000);
    const wakes = (old.wakes || []).map((w) => [w[0] + shift, w[1]]).filter((w) => w[0] >= 0 && w[0] <= dur);
    const x = extra || {};
    const count = "count" in x ? x.count : old.count || null;
    this._manualWrite(sec, this._manualEntries(sec)
      .filter((e) => Math.abs(e.start - oldStart) > 60000 && Math.abs(e.start - start) > 60000)
      .concat([{ start, dur, kind: kind || null, wakes: wakes.length ? wakes : null, count: wakes.length ? null : count }]));
  },

  _awayToggle(dayKey) {
    const sec = this._nurserySection();
    if (!sec || !this._awayStore(sec)) return;
    const days = this._awayDays(sec);
    const on = days.indexOf(dayKey) !== -1;
    pcHaptic("selection");
    this._awayWrite(sec, on ? days.filter((d) => d !== dayKey) : days.concat([dayKey]));
  },

  /* --- the log sheet -------------------------------------------------------
   *
   * A sheet, like every other thing on this section you FIDDLE with rather than
   * read: it slides over the column instead of pushing the rings and the rail
   * down the screen while you count backwards to when he went down.
   *
   * Two ways in, because there are two situations. Away from home you press
   * Start when he goes down and Stop when he wakes, and the section behaves
   * exactly as it does at home — a live ring, a live chip, a bar on the day
   * rail. Coming back from an afternoon out you log the nap that already
   * happened, from two clock steppers.
   *
   * The steppers move in FIFTEEN minutes, where the correction sheet moves in
   * five. They are answering different questions: correcting a session is
   * reading a rail to decide which door trip ended the put-down, and logging
   * one is remembering roughly when he went down in somebody else's house.
   * Five-minute steps there would be false precision bought with three times
   * the taps.
   */
  _openNurseryLog() {
    const sec = this._nurserySection();
    if (!sec || !this._manualStore(sec)) return;
    const now = this._nowMs();
    const q = 15 * 60000;
    /* Defaults that are one nap wide and end now, because the overwhelmingly
       common case is logging the nap that has just finished. Quantised to the
       step so the first tap moves a round number rather than un-rounding one. */
    const to = Math.round(now / q) * q;
    this._log = { from: to - 90 * 60000, to, kind: null };
    this._sheet = "babylog";
    this._armed = null;
    this._last = null;
    this._render();
  },

  _logStep(field, delta) {
    const e = this._log;
    if (!e) return;
    const next = Object.assign({}, e);
    next[field] = e[field] + delta * 60000;
    /* Woke can never precede fell-asleep, and a session cannot be logged into
       the future — there is nothing to remember about sleep that has not
       happened. Pushing one field past the other carries the other with it
       rather than refusing the tap, exactly as the correction sheet does. */
    const cap = Math.round(this._nowMs() / 60000) * 60000;
    if (next.to > cap) next.to = cap;
    if (next.from > cap) next.from = cap;
    if (field === "from" && next.from > next.to) next.to = next.from;
    if (field === "to" && next.to < next.from) next.from = next.to;
    if (next.from !== e.from || next.to !== e.to) pcHaptic("selection");
    this._log = next;
    this._last = null;
    this._render();
  },

  _nurseryLogHtml() {
    const sec = this._nurserySection();
    const e = this._log;
    if (!sec || !this._manualStore(sec) || !e) return "";

    const now = this._nowMs();
    const live = this._manualLive(sec);
    const label = this._awayLabel(sec);
    const mins = Math.max(0, Math.round((e.to - e.from) / 60000));

    /* Whichever of the two is not the situation you are in is still worth
       seeing — the sheet says which one is live rather than hiding the other
       and leaving you to wonder where it went. */
    const running = live
      ? `<div class="ps-jlrun">
          <span class="ps-grow"><b>Logging since ${psEsc(psClock(live.start))}</b>
            <span class="ps-flat">${psEsc(psHM(Math.max(0, Math.round((now - live.start) / 60000))))} so far</span></span>
          <button class="ps-btn primary" type="button" id="ps-jlstop">Stop</button>
        </div>`
      : `<div class="ps-jlrun">
          <span class="ps-grow"><b>He is going down now</b>
            <span class="ps-flat">start the clock and stop it when he wakes</span></span>
          <button class="ps-btn primary" type="button" id="ps-jlstart">Start</button>
        </div>`;

    const steppers = ["from", "to"].map((f) => `<div class="ps-ner">
        <span class="ps-l">${f === "from" ? "Fell asleep" : "Woke"}</span>
        <button class="ps-step" type="button" data-logstep="${f}:-15"
          aria-label="${f === "from" ? "Fell asleep" : "Woke"} fifteen minutes earlier">
          <svg viewBox="0 0 24 24" class="ps-ico"><path d="M5 12h14"/></svg></button>
        <b>${psEsc(psClock(e[f]))}</b>
        <button class="ps-step" type="button" data-logstep="${f}:15"
          aria-label="${f === "from" ? "Fell asleep" : "Woke"} fifteen minutes later">
          <svg viewBox="0 0 24 24" class="ps-ico"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>`).join("");

    /* Today and yesterday, and no further back. A nanny day is marked either
       on the day or the morning after, and a date picker for a case nobody has
       is more surface than the thing it serves. */
    const dayRow = (offset, name) => {
      const d = new Date(now);
      d.setDate(d.getDate() - offset);
      const key = psDayKey(d);
      const on = this._isAwayDay(sec, key);
      return `<button class="ps-jlday${on ? " on" : ""}" type="button" data-away="${key}">
          <span>${psEsc(name)}</span><b>${on ? psEsc(label) : "Home"}</b></button>`;
    };
    const away = !this._awayStore(sec) ? "" : `<div class="ps-jlsec">Out of the house</div>
      <div class="ps-jldays">${dayRow(0, "Today")}${dayRow(1, "Yesterday")}</div>
      <div class="ps-note">Marks the day as spent elsewhere: no missing naps, no
        overdue nap window. It records no sleep — only that he was not here.</div>`;

    return `${running}
      <div class="ps-jlsec">Log a session that already happened</div>
      ${steppers}
      <div class="ps-nesum"><b>${psEsc(psHM(mins))}</b> asleep
        <span class="ps-flat">· ${psEsc(psClock(e.from))} – ${psEsc(psClock(e.to))}</span></div>
      <div class="ps-btns">
        <button class="ps-btn primary" type="button" id="ps-jladd"${
  mins <= 0 ? " disabled" : ""}>Add ${psEsc(this._logKindWord(sec, e))}</button>
      </div>
      <div class="ps-note">Hand-logged sleep is marked wherever it shows, and it
        reports no wake-ups — nobody was watching the door.</div>
      ${away}`;
  },

  /* Named for what it will become, so the button is not a promise the day rail
     then breaks. The rule is the derivation's own: the hour it started. */
  _logKindWord(sec, e) {
    const nightAfter = sec.night_after_hour == null ? 18 : sec.night_after_hour;
    const morning = sec.morning_hour == null ? 5 : sec.morning_hour;
    const hr = new Date(e.from).getHours();
    return hr >= nightAfter || hr < morning ? "night" : "nap";
  },

  _bindNurseryLog() {
    this._each("[data-jlog]", (el) => {
      el.addEventListener("click", (ev) => { ev.stopPropagation(); this._openNurseryLog(); });
    });
    this._each("[data-logstep]", (el) => {
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const p = String(el.dataset.logstep).split(":");
        this._logStep(p[0], parseInt(p[1], 10));
      });
    });
    this._each("[data-away]", (el) => {
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._awayToggle(el.dataset.away);
      });
    });
    this._one("ps-jlstart", (el) =>
      el.addEventListener("click", (ev) => { ev.stopPropagation(); this._manualStart(); }));
    this._one("ps-jlstop", (el) =>
      el.addEventListener("click", (ev) => { ev.stopPropagation(); this._manualStop(); }));
    this._one("ps-jladd", (el) => el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const e = this._log;
      if (!e || e.to <= e.from) return;
      this._manualAdd(e.from, e.to, e.kind);
      this._sheet = null;
      this._log = null;
      this._last = null;
      this._render();
    }));
  },

  _openNapEdit(start) {
    const sec = this._nurserySection();
    if (!sec) return;
    const s = this._nurserySessions(sec).find((x) => x.from === start);
    if (!s) return;
    /* A hand-logged session is corrected and removed in its OWN store, so the
       corrections helper is not what gates it. Asking for the wrong one here
       was invisible while the only way in was a long press on a row the same
       `editable` flag drew — a ring is drawn for every nap there is. */
    if (!(s.manual ? this._manualStore(sec) : this._napEditStore(sec))) return;
    /* The editor holds offsets in minutes from the session start, which is what
       the store holds too — so Save is a write and not a second derivation. */
    const d = this._napEditDefaults(s);
    this._napEdit = { start: s.from, from: d.from, to: d.to,
      checks: (s.checks || []).map((t) => Math.round((t - s.from) / 60000)) };
    this._sheet = "napedit";
    this._armed = null;
    this._render();
  },

  /* Where the editor opens, and the figure it is compared against — ONE
     derivation, read by the opener, the stepper's clamp and the renderer alike.
     Deriving them separately is how the sheet came up reading "34m asleep ·
     derived 33m" before anything had been touched: two roundings of the same
     pair of timestamps, disagreeing by a minute, presented as a correction the
     card had made by itself.

     The span is FLOORED because the clock labels drop seconds. Rounding a
     42m30s session up to 43 offers a wake time one minute AFTER the rail's own
     right-hand label — the card contradicting itself, on one screen, about when
     the sound machine stopped. */
  _napEditDefaults(s) {
    const span = Math.max(1, Math.floor((s.to - s.from) / 60000));
    /* NOT clamped to the span any more. A session already corrected outwards
       carries a `settledAt` before the Hatch went on or a `wokeAt` after it
       stopped, and clamping here would open the sheet showing a window the
       card is not actually using — the editor disagreeing with the row that
       opened it. `lo`/`hi` carry the reach instead, as offsets on the same
       scale as everything else in this sheet. */
    const off = (t) => Math.round((t - s.from) / 60000);
    const lim = this._napEditLimits(s);
    return {
      span,
      from: off(s.settledAt),
      to: off(s.wokeAt == null ? s.to : s.wokeAt),
      lo: Math.floor((lim.lo - s.from) / 60000),
      hi: Math.ceil((lim.hi - s.from) / 60000),
    };
  },

  /* The stepper's clamp and the reader's clamp are the SAME function — see
     psNapEditLimits. A control that lets you set a value the reader then
     silently pulls back is worse than one that stops: the number on screen at
     Save is not the number the card goes on to report. */
  _napEditLimits(s) {
    const sec = this._nurserySection() || {};
    return psNapEditLimits(s, this._nurserySessions(sec),
      Object.assign({}, sec.edits || {}, { now: this._nowMs() }));
  },

  _napEditSpan() {
    const sec = this._nurserySection();
    const e = this._napEdit;
    if (!sec || !e) return null;
    const s = this._nurserySessions(sec).find((x) => Math.abs(x.from - e.start) < 60000);
    return s || null;
  },

  /* The door trips the rail draws are the STEPPER'S DETENTS, because they are
     the only minutes in this sheet anybody actually knows. Five-minute steps
     are the right grain for a judgement made from a door magnet and a speaker,
     but the whole judgement is *which trip ended the put-down* — and a grid
     that starts wherever the Hatch happened to go on walks straight past the
     9:42 one and offers 9:40 and 9:45 instead. So a step that would cross a
     marker stops ON it.

     Rounded exactly as the tick is drawn, or the block would come to rest a
     hair off a marker it is meant to be sitting on. */
  _napSnap(s, cur, target, d) {
    const pts = (s.doorAt || []).map((t) => Math.round((t - s.from) / 60000))
      .filter((m) => m >= d.lo && m <= d.hi);
    const between = target > cur
      ? pts.filter((m) => m > cur && m < target)
      : pts.filter((m) => m < cur && m > target);
    if (!between.length) return null;
    return target > cur ? Math.min(...between) : Math.max(...between);
  },

  /* One step is five minutes. A finer step would be false precision — the
     inputs are a door magnet and a speaker, and nobody remembers the minute. */
  _napEditStep(field, delta) {
    const e = this._napEdit;
    const s = this._napEditSpan();
    if (!e || !s) return;
    const d = this._napEditDefaults(s);
    const cur = e[field];
    /* Leaving a detent RE-ALIGNS to the grid rather than carrying the marker's
       odd minute along with it — otherwise one snap offsets every step after
       it, and the sheet spends the rest of the correction on :42s. */
    const grid = delta > 0 ? Math.ceil(cur / 5) * 5 : Math.floor(cur / 5) * 5;
    const raw = Math.max(d.lo, Math.min(d.hi, grid === cur ? cur + delta : grid));
    const snap = this._napSnap(s, cur, raw, d);
    const next = Object.assign({}, e);
    next[field] = snap == null ? raw : snap;
    /* Woke can never precede fell-asleep. Pushing one past the other carries
       the other with it rather than refusing the tap, so the control keeps
       answering the thumb. */
    if (field === "from" && next.from > next.to) next.to = next.from;
    if (field === "to" && next.to < next.from) next.from = next.to;
    /* Only a step that MOVED gets a tick. Both fields clamp to the reach, so
       pressing on at either end is a control that has run out of room — and a
       buzz there would say the value changed when it did not. */
    if (next.from !== e.from || next.to !== e.to) pcHaptic("selection");
    this._napEdit = next;
    this._last = null;
    this._render();
  },

  _napEditWrite(entry) {
    const sec = this._nurserySection();
    const store = this._napEditStore(sec);
    if (!store || !this._hass) return;
    /* Prune anything older than the window the recorder is asked for: an
       override for a session that can no longer be derived will never match
       again, and it is only taking room in a 255-character store. */
    const floor = this._nowMs() - ((sec.days || 7) + 1) * 86400000;
    const keep = this._napEdits(sec)
      .filter((x) => x.start >= floor && Math.abs(x.start - entry.start) > 60000);
    const list = entry.drop ? keep : keep.concat([entry]);
    this._hass.callService("input_text", "set_value",
      { entity_id: store, value: psWriteNapEdits(list) });
    this._sheet = null;
    this._napEdit = null;
    this._armed = null;
    this._last = null;
    this._render();
  },

  _napEditSave() {
    const e = this._napEdit;
    if (!e) return;
    /* A hand-logged session is corrected where it LIVES. Writing an override
       into the corrections store instead would leave the log saying one thing
       and the override saying another, in two 255-character helpers, for a
       session that has no derivation to override in the first place. */
    const s = this._napEditSpan();
    if (s && s.manual) {
      this._manualSet(s.from, s.from + e.from * 60000, s.from + e.to * 60000, s.kind,
        "count" in e ? { count: e.count } : undefined);
      this._sheet = null;
      this._napEdit = null;
      this._armed = null;
      this._last = null;
      this._render();
      return;
    }
    /* `success` — the one place on the card that earns it. The correction has
       landed in the helper and every number downstream is about to be
       recomputed from it, which is a thing completing rather than a control
       being pressed. */
    pcHaptic("success");
    if (s) this._napRecapSync(s, e);
    this._napEditWrite({ start: e.start, from: e.from, to: e.to,
      checks: (e.checks || []).slice().sort((a, b) => a - b), ...this._napKeep(s, e) });
  },

  /* Wake-ups or a join set in the full editor survive a change made in the
     small sheet, which can draw neither. */
  _napKeep(s, e) {
    const out = {};
    const off = (m) => (e.checks || []).some((k) => Math.abs(k - m) <= 1);
    if (s && s.wakesSet) {
      const had = (s.wakeLog || []).map((w) => [Math.round((w.at - s.from) / 60000), w.back == null ? null : Math.round((w.back - w.at) / 60000)]);
      const freed = (s.checks || []).map((t) => Math.round((t - s.from) / 60000)).filter((m) => !off(m)).map((m) => [m, null]);
      out.wakes = had.filter((w) => !off(w[0])).concat(freed).sort((a, b) => a[0] - b[0]);
    }
    if (s && s.joined) out.join = s.joined.map((t) => Math.round((t - s.from) / 60000));
    return out;
  },

  /* Every visit the sheet can mark: the wake-ups and the check-ins together,
     in time order, as minutes from the start — the editor's own scale. Only
     the ones inside the window being set, since a trip outside it is part of
     the put-down or the get-up, not of the sleep. */
  _napVisits(s, e) {
    if (!s || s.manual) return [];
    const all = (s.events || []).concat(s.checks || []).sort((a, b) => a - b);
    return all.map((t) => Math.round((t - s.from) / 60000))
      .filter((m) => !e || (m > e.from && m < e.to));
  },

  _napCheckSet(min, on) {
    const e = this._napEdit;
    if (!e) return;
    const cur = (e.checks || []).filter((m) => Math.abs(m - min) > 1);
    this._napEdit = Object.assign({}, e, { checks: on ? cur.concat([min]) : cur });
    pcHaptic("selection");
    this._last = null;
    this._render();
  },

  /* The morning recap keeps its OWN record of each night's wake-ups — a ring
     buffer in an input_text, written once when the Hatch stops — and its
     seven-day average is read off that buffer. A check-in marked here has to
     reach it, or the recap and the card average two different weeks.

     Written as a DELTA on the recap's figure, never as the card's count: the
     two are separate implementations of the same rules (CLAUDE.md, "the drift
     risk to watch"), and replacing one with the other on every save would
     quietly move a night's number for reasons nobody asked about.

     Only the buffer's NEWEST entry, and only when it is this night's — the
     latest night that has ended, with the buffer written after it did. The
     recap writes nothing for a nap, so nothing in between can have pushed. */
  _napRecapSync(s, e) {
    const inWin = (m) => m > e.from && m < e.to;
    this._napRecapDelta(s, (s.checks || []).length - (e.checks || []).filter(inWin).length);
  },

  _napRecapDelta(s, delta) {
    const sec = this._nurserySection() || {};
    const id = (sec.edits || {}).recap_wakeups;
    if (!id || !this._hass || !s.night || s.manual || s.active) return;
    const st = this._hass.states[id];
    if (!st) return;
    const nights = this._nurserySessions(sec).filter((x) => x.night && !x.active && !x.manual);
    const latest = nights.reduce((a, x) => (!a || x.to > a.to ? x : a), null);
    if (!latest || Math.abs(latest.from - s.from) > 60000) return;
    if (Date.parse(st.last_changed) < s.to - 60000) return;
    if (!delta) return;
    const buf = String(st.state).split(",").filter((x) => /^[0-9]+$/.test(x));
    if (!buf.length) return;
    buf[buf.length - 1] = String(Math.max(0, parseInt(buf[buf.length - 1], 10) + delta));
    this._hass.callService("input_text", "set_value", { entity_id: id, value: buf.join(",") });
  },

  /* Back to what the derivation says. Not the same as deleting the session —
     this drops the correction, that records one. */
  _napEditReset() {
    const e = this._napEdit;
    if (!e) return;
    this._napEditWrite({ start: e.start, drop: true });
  },

  _napEditDelete() {
    const e = this._napEdit;
    if (!e) return;
    /* Removing a hand-logged session deletes the log. Recording a deletion of
       something that was only ever a record is two entries saying nothing. */
    const s = this._napEditSpan();
    if (s && s.manual) {
      this._manualDrop(s.from);
      this._logForget([s.from]);
      this._sheet = null;
      this._napEdit = null;
      this._armed = null;
      this._render();
      return;
    }
    this._napEditWrite({ start: e.start, del: true });
    this._logForget([e.start]);
  },

  /* The correction sheet.
   *
   * A sheet rather than an in-place expansion for the reason the schedule
   * editor is one: it slides over the column instead of pushing the list you
   * were reading down the screen. It draws the session it is editing at the
   * top — the Hatch span, the door trips, and the window being set over them —
   * because the trips are the evidence you are correcting against, and reading
   * them off a rail is the whole reason you know the 9:42 one was a re-settle.
   */
  _napEditHtml() {
    const sec = this._nurserySection();
    const e = this._napEdit;
    const s = this._napEditSpan();
    if (!sec || !e || !s) return "";

    const d = this._napEditDefaults(s);
    const span = d.span;
    const at = (m) => psClock(s.from + m * 60000);
    const derived = Math.max(0, d.to - d.from);
    const now = Math.max(0, e.to - e.from);

    /* The axis is the UNION of the measured span and the window being set, so
       pushing the window past either end of the Hatch span WIDENS the rail
       rather than running the block off the edge of the viewBox. The measured
       span keeps its own track inside that axis — which is the whole picture
       the correction is making: this is where the sound machine ran, and this
       is where he was actually asleep. */
    const PAD = 3;
    const dLo = Math.min(0, e.from);
    const dHi = Math.max(span, e.to);
    const dSpan = Math.max(1, dHi - dLo);
    const x = (m) => PAD + ((Math.max(dLo, Math.min(dHi, m)) - dLo) / dSpan) * (100 - PAD * 2);
    const fx = x(e.from);
    const tx = x(e.to);
    const hx = x(0);
    const hw = x(span) - hx;
    const ckd = (m) => (e.checks || []).some((c) => Math.abs(c - m) <= 1);
    const ticks = (s.doorAt || s.events || []).map((t) => {
      const m = Math.round((t - s.from) / 60000);
      const gx = x(m);
      /* a check-in keeps its tick, drawn faint: the trip happened */
      return `<rect x="${(gx - 0.32).toFixed(2)}" y="4" width="0.64" height="26" rx="0.3"
        fill="var(--ps-warn)"${ckd(m) ? ` opacity="0.3"` : ""}/>`;
    }).join("");
    const visits = this._napVisits(s, e);

    return `<div class="ps-neb">
        <div class="ps-railbox">
          ${/* Sized inline, like the day rail. An SVG with no width/height
                falls back to 300x150 and lands on top of the row below it —
                the section's own rails are sized by a `.ps-hyp svg` rule this
                sheet is not inside. */""}
          <svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"
            style="width:100%;height:34px;display:block">
            <rect x="${PAD}" y="13" width="${(100 - PAD * 2).toFixed(2)}" height="8" rx="2"
              fill="rgba(255,255,255,.04)"/>
            ${/* the Hatch span, named by the labels underneath */""}
            <rect x="${hx.toFixed(2)}" y="11" width="${Math.max(0.5, hw).toFixed(2)}" height="12"
              rx="2" fill="rgba(255,255,255,.08)"/>
            <rect x="${fx.toFixed(2)}" y="9" width="${Math.max(0.5, tx - fx).toFixed(2)}"
              height="16" rx="2" fill="var(--ps-deep)" opacity="0.9"/>
            ${ticks}
          </svg>
          ${/* The labels name the AXIS, which is the span plus whatever reach
                has been used — not the Hatch span, which no longer always
                reaches the ends. */""}
          <div class="ps-railticks"><span>${psEsc(at(dLo))}</span>
            <span>${psEsc(at(dHi))}</span></div>
        </div>
      </div>

      ${["from", "to"].map((f) => `<div class="ps-ner">
        <span class="ps-l">${f === "from" ? "Fell asleep" : "Woke"}</span>
        <button class="ps-step" type="button" data-napstep="${f}:-5"
          aria-label="${f === "from" ? "Fell asleep" : "Woke"} five minutes earlier">
          <svg viewBox="0 0 24 24" class="ps-ico"><path d="M5 12h14"/></svg></button>
        <b>${psEsc(at(e[f]))}</b>
        <button class="ps-step" type="button" data-napstep="${f}:5"
          aria-label="${f === "from" ? "Fell asleep" : "Woke"} five minutes later">
          <svg viewBox="0 0 24 24" class="ps-ico"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>`).join("")}

      ${/* The derived figure is named beside the corrected one, and only while
            they differ. A card that quietly replaced a measurement with a
            correction would be a card you could not check. */""}
      ${/* Named for what it actually is. On an unedited session the comparison
            figure is the derivation; on one already corrected, `s` carries the
            correction, so calling that "derived" would be a plain lie about
            where the number came from. */""}
      ${visits.map((m) => `<div class="ps-ner">
        <span class="ps-l">${psEsc(at(m))}</span>
        <button class="ps-btn${ckd(m) ? "" : " primary"}" type="button" data-napck="${m}:0" aria-pressed="${!ckd(m)}">Woke</button>
        <button class="ps-btn${ckd(m) ? " primary" : ""}" type="button" data-napck="${m}:1" aria-pressed="${ckd(m)}">Check</button>
      </div>`).join("")}

      <div class="ps-nesum"><b>${psEsc(psHM(now))}</b> asleep${
        now === derived ? "" : ` <span class="ps-flat">· ${
          s.manual ? "logged" : s.edited ? "saved" : "derived"} ${psEsc(psHM(derived))}</span>`}</div>

      <div class="ps-btns">
        <button class="ps-btn primary" type="button" id="ps-nesave">Save</button>
        ${/* "Didn't sleep" records a real zero over a derivation that claimed
              sleep. There is no derivation behind a hand-logged session, so the
              honest verb for one that should not be there is Remove — which is
              already on this row. */""}
        ${s.manual ? "" : `<button class="ps-btn" type="button" id="ps-nenone">Didn't sleep</button>`}
        ${s.edited && !s.manual ? `<button class="ps-btn" type="button" id="ps-nereset">Undo edit</button>` : ""}
        <button class="ps-btn danger ${this._armed === "napdel" ? "armed" : ""}" type="button"
          ${/* "Not a nap" reads wrong on a night, and "Didn't happen" is a
                hair from "Didn't sleep" beside it. Remove says what it does for
                both kinds. */""}
          data-arm="napdel">${this._armed === "napdel" ? "Tap again" : "Remove"}</button>
      </div>
      ${/* The note only says what is true of the buttons actually on screen —
            offering to undo an edit that does not exist is the same shape of
            noise as a caption under every meter that has no band. */""}
      <div class="ps-note">${s.manual
        ? (s.active
          ? "Hand-logged and still running. Saving a wake time ends it."
          : "Hand-logged. Saving rewrites the log itself — there is no derivation underneath.")
        : s.edited
          ? "Corrected by hand. Undo puts the derived times back."
          : "Correcting this changes what the card reports, not what the recorder holds."}</div>`;
  },

  /* Long press, not tap. The rows are a list you read far more often than you
     correct, and a tap target on every one of them would make scrolling past a
     mistake the likeliest interaction. 380ms matches the graph scrub and the
     light row, so there is exactly one press-and-hold on the card.
     Eight pixels of movement cancels it — a hold that starts a scroll is a
     scroll. */
  /* The rings are the naps and the night as OBJECTS, not as a list you scroll
     past, so here the gesture is a plain tap — and what it opens is the
     session it draws. It used to open the Hatch's more-info: a media player
     dialog, answering a question nobody asked of a ring that says "1h 19m".

     The hold keeps that route rather than orphaning it. Choosing a sound and
     setting the volume live nowhere else on this card, and the section's own
     button only starts and stops. Same 380ms and the same tap/hold split the
     avatars use, for the same reason. */
  _bindNapOpen() {
    this._each("[data-napopen]", (el) => {
      let hold = null, x0 = 0, y0 = 0, fired = false;
      const cancel = () => { if (hold) { clearTimeout(hold); hold = null; } };
      el.addEventListener("pointerdown", (ev) => {
        x0 = ev.clientX; y0 = ev.clientY; fired = false;
        cancel();
        if (!el.dataset.entity) return;
        hold = setTimeout(() => {
          hold = null; fired = true;
          pcHaptic("medium");
          pcMoreInfo(this, el.dataset.entity);
        }, 380);
      });
      el.addEventListener("pointermove", (ev) => {
        if (hold && (Math.abs(ev.clientX - x0) > 8 || Math.abs(ev.clientY - y0) > 8)) cancel();
      });
      el.addEventListener("pointerup", cancel);
      el.addEventListener("pointercancel", cancel);
      el.addEventListener("click", (ev) => {
        if (fired) { fired = false; return; }
        ev.stopPropagation();
        pcHaptic("light");
        this._openNapEdit(+el.dataset.napopen);
      });
      el.addEventListener("contextmenu", (ev) => ev.preventDefault());
    });
  },

  _bindNapEdit() {
    this._each("[data-napedit]", (el) => {
      let hold = null, x0 = 0, y0 = 0;
      const cancel = () => { if (hold) { clearTimeout(hold); hold = null; } };
      el.addEventListener("pointerdown", (ev) => {
        x0 = ev.clientX; y0 = ev.clientY;
        cancel();
        hold = setTimeout(() => {
          hold = null;
          /* The third of the three holds, and the one most in need of a tick:
             rows are read far more often than they are corrected, so nothing
             about a nap row suggests it can be held at all. */
          pcHaptic("medium");
          this._openNapEdit(+el.dataset.napedit);
        }, 380);
      });
      el.addEventListener("pointermove", (ev) => {
        if (hold && (Math.abs(ev.clientX - x0) > 8 || Math.abs(ev.clientY - y0) > 8)) cancel();
      });
      el.addEventListener("pointerup", cancel);
      el.addEventListener("pointercancel", cancel);
      el.addEventListener("contextmenu", (ev) => ev.preventDefault());
    });

    this._each("[data-napstep]", (el) => {
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const p = String(el.dataset.napstep).split(":");
        this._napEditStep(p[0], parseInt(p[1], 10));
      });
    });

    this._each("[data-napck]", (el) => {
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const p = String(el.dataset.napck).split(":");
        this._napCheckSet(parseInt(p[0], 10), p[1] === "1");
      });
    });

    this._one("ps-nesave", (el) =>
      el.addEventListener("click", (ev) => { ev.stopPropagation(); this._napEditSave(); }));
    this._one("ps-nereset", (el) =>
      el.addEventListener("click", (ev) => { ev.stopPropagation(); this._napEditReset(); }));
    /* Set, not sent: the values land in the editor and Save commits them, so
       the one destructive-looking button on the sheet is still reversible with
       a glance at the rail before you commit. */
    this._one("ps-nenone", (el) => el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const s = this._napEditSpan();
      if (!s || !this._napEdit) return;
      const span = Math.round((s.to - s.from) / 60000);
      this._napEdit = { start: this._napEdit.start, from: span, to: span };
      this._last = null;
      this._render();
    }));
  },

  /* The night, scrubbable.
   *
   * The sock card drew sleep stages; there are none here, so this draws the
   * shape of the night — settling at the head, the sleep itself, and a tick
   * wherever someone went in. Dragging it names the time under your finger,
   * which is the whole point: "what time was that 2am wake-up" becomes a swipe
   * rather than a memory test.
   *
   * It rides the shell's existing scrub (data-scrub / .ps-cross / data-readout),
   * so it inherits the parts that were hard to get right: a ~340ms press before
   * touch is claimed, so a vertical swipe still scrolls the page, and a readout
   * written straight to the DOM instead of through a repaint.
   *
   * Deliberately NOT folded into `_hypnoSvg`. Same size, both bars on a time
   * axis — but that one samples a state series and this one plots intervals
   * with point events over them. Merging would mean picking one model and
   * changing how the other view reads.
   */
  _nurseryRail(night, loaded, err) {
    if (!loaded || err || !night) {
      const msg = err ? "Recorder did not answer"
        : !loaded ? "Loading…" : "No night recorded yet";
      return `<div class="ps-hyp">
          <div class="ps-hypt"><span class="ps-lbl">Night</span></div>
          <div class="ps-nohist">${psEsc(msg)}</div>
        </div>`;
    }

    const PAD = 3;
    /* The axis is the Hatch span UNION the corrected sleep window. A hand
       correction may put him asleep before the sound machine went on or after
       it stopped, and an axis fixed to the span alone would run the asleep bar
       off the end of the viewBox — the rail silently disagreeing with the
       number printed above it. */
    const woke = night.wokeAt == null ? night.to : night.wokeAt;
    const from = Math.min(night.from, night.settledAt);
    const to = Math.max(night.to, woke);
    const span = Math.max(60000, to - from);
    const x = (t) => PAD + ((t - from) / span) * (100 - PAD * 2);
    this._nightData = { from, to, settledAt: night.settledAt, events: night.events };

    const sx = x(night.settledAt);
    /* The asleep bar ends where he WOKE. Time in the room after that is left as
       bare track rather than coloured asleep — drawing it as sleep is the same
       lie as reporting the minutes. Settling is drawn only when there IS any:
       corrected outwards, he was already asleep when the Hatch went on, and a
       settling bar of no width would still have painted a sliver. */
    const wx = x(woke);
    const hx = x(night.from);
    let bars = `${sx > hx + 0.2 ? `<rect x="${hx.toFixed(2)}" y="14"
        width="${(sx - hx).toFixed(2)}" height="18" rx="2"
        fill="var(--ps-light)" opacity="0.5"/>` : ""}
      <rect x="${sx.toFixed(2)}" y="10" width="${Math.max(0.4, wx - sx).toFixed(2)}"
        height="26" rx="2" fill="var(--ps-deep)" opacity="${night.active ? 0.95 : 0.8}"/>`;

    let ticks = "";
    night.events.forEach((t) => {
      ticks += `<rect x="${(x(t) - 0.32).toFixed(2)}" y="5" width="0.64" height="36"
        rx="0.3" fill="var(--ps-warn)"/>`;
    });
    /* A check-in stays on the rail, faint — somebody went in, he did not wake. */
    (night.checks || []).forEach((t) => {
      ticks += `<rect x="${(x(t) - 0.32).toFixed(2)}" y="5" width="0.64" height="36"
        rx="0.3" fill="var(--ps-warn)" opacity="0.3"/>`;
    });

    let grid = "";
    const hours = span / 3600000;
    const step = hours > 8 ? 2 : 1;
    for (let h = step; h < hours; h += step) {
      const gx = x(from + h * 3600000);
      grid += `<line x1="${gx.toFixed(2)}" y1="4" x2="${gx.toFixed(2)}" y2="42"
        stroke="var(--ps-edge)" stroke-width="0.25"/>`;
    }

    const fmt = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    /* Labelled at the hours the gridlines actually fall on, with the true ends
       either side — evenly spacing three captions across a rail whose axis is
       not evenly divided points every one of them at the wrong time. */
    const marks = [fmt(from)];
    for (let hh = step; hh < hours; hh += step) {
      const at = new Date(from + hh * 3600000);
      marks.push(at.toLocaleTimeString([], { hour: "numeric" }));
    }
    marks.push(night.active ? "now" : fmt(to));
    const hourLabels = marks.map((m) => `<span>${psEsc(m)}</span>`).join("");

    /* THE MOMENTS, LABELLED WHERE THEY HAPPENED (v1.79.0).
     *
     * "Put down 7:36 PM → left him 7:48 PM → woke 6:51 AM · went in at 10:22
     * PM, 2:56 AM" was two lines of prose restating four points that are all
     * already drawn on this axis. The ends are captioned by the tick row
     * underneath, so only the exit and the trips need a mark of their own —
     * and putting the time under the tick answers "were they spread or bunched"
     * in the same glance, which the sentence never could.
     *
     * The labels are HTML over the plot, not SVG text: the rail's viewBox is
     * 100 wide with preserveAspectRatio="none", so anything drawn as text in it
     * is stretched by whatever width the card happens to be.
     *
     * A label is dropped when it would collide with the one before it — the
     * tick stays, and the count in the caption above is what does not go away.
     * Losing a time is better than two overprinted times, which is a number
     * nobody can read at all. */
    /* A plot label takes the COMPACT meridiem — "7:48p", not "7:48 PM". It is
       four characters narrower on a rail where the labels are already fighting
       each other, and it cannot be misread: every one of them sits between two
       ends the tick row spells out in full, on an axis it is positioned on.
       The tick row keeps the long form, because those two are the only times
       here with nothing either side of them to place them. */
    const tiny = (t) => psClock(t).replace(/ (AM|PM)$/, (m, a) => a[0].toLowerCase());

    /* Collision is a question about WIDTH, not about position. Guarding on the
       gap between two marks alone let "left 7:48 PM" — anchored to the left
       edge, so growing rightwards from zero — run straight into the 10:22 trip
       twenty percent away, which is a gap the guard was perfectly happy with.
       So a label reserves the span it actually occupies, estimated from its
       length at the micro size, and the next one is dropped if it would land
       inside that. Dropping is right: the tick stays, and the count in the
       caption above is the thing that never goes away. */
    let lastRight = -99;
    let labels = "";
    const lbl = (t, text, cls) => {
      const at = x(t);
      const w = text.length * 1.65;
      const edge0 = at < 12;
      const left = edge0 ? 0 : at > 88 ? 100 - w : at - w / 2;
      if (left < lastRight + 1.5) return;
      lastRight = left + w;
      /* Centred on its mark everywhere but the ends, where half of it would sit
         outside the plot and anchoring to the edge keeps it readable. */
      labels += `<span class="ps-jnl${cls ? ` ${cls}` : ""}" style="left:${
        Math.max(0, Math.min(100 - w, left)).toFixed(2)}%">${psEsc(text)}</span>`;
    };
    /* A correction can put him asleep BEFORE the sound machine went on — he
       went down in the car and was carried in. The axis then starts at the
       sleep, so the PUT-DOWN is the thing that needs a mark of its own, and it
       is drawn in that order rather than the sentence telling the story
       backwards. */
    if (night.settledAt < night.from) lbl(night.from, `down ${tiny(night.from)}`, "exit");
    else if (!night.manual && night.hadExit && night.settledAt > night.from) {
      /* "left him" is the DERIVED wording and "fell asleep" the corrected one,
         shortened to fit a plot label but kept apart: settledAt is when the
         PARENT LEFT, a lower bound, and no derived wording may claim the card
         knows the moment he dropped off — while a correction IS a person
         answering that question, so hedging their own answer back at them is
         the same mistake pointing the other way. */
      lbl(night.settledAt, `${night.edited ? "asleep" : "left"} ${tiny(night.settledAt)}`, "exit");
    }
    night.events.forEach((t) => lbl(t, tiny(t), "in"));

    return `<div class="ps-hyp">
        <div class="ps-hypt" data-readout="night">
          <span class="ps-lbl">${night.active ? "Tonight" : "Last night"}</span>
          <span>${night.manual ? `<i style="background:var(--ps-deep)"></i>asleep`
    : `<i style="background:var(--ps-light);opacity:.5"></i>settling<i style="background:var(--ps-deep);margin-left:9px"></i>asleep`}</span>
          ${/* A hand-logged night has no door behind it. "0 in" would be a
                claim; naming the source is the honest thing in the same slot. */""}
          ${/* "0 in" needed you to already know it counted door visits. */""}
          <b>${night.manual ? "logged"
    : night.blindMin ? `${night.interventions}+ visits`
      : night.interventions === 0 ? "no visits"
        : `${night.interventions} visit${night.interventions === 1 ? "" : "s"}`}</b>
        </div>
        <div class="ps-railbox">
          <div class="ps-hypplot" data-scrub="night">
            <svg viewBox="0 0 100 46" preserveAspectRatio="none" aria-hidden="true">
              ${grid}${bars}${ticks}
            </svg>
            <div class="ps-cross" hidden></div>
          </div>
          ${labels ? `<div class="ps-jnls">${labels}</div>` : ""}
          <div class="ps-railticks">${hourLabels}</div>
        </div>
      </div>`;
  },

  /* ONE ROW PER DAY, ON A CLOCK — the week strip's successor.
   *
   * The strip answered one question well (how long, against his band) and was
   * mute on every other: when he went down, whether that is drifting, when the
   * naps fell, whether the wake-ups were spread or bunched. All of those are
   * positions on a time axis, and a column chart has no time axis.
   *
   * The row runs 9am to 9am, which is the boundary that makes a day of his life
   * CONTIGUOUS: morning nap, afternoon nap, night, and the morning wake lands
   * comfortably before the next row starts. Midnight-to-midnight splits every
   * night across two rows and the eye reads the split as two sleeps.
   *
   * The band behind the whole plot is his usual BEDTIME, because bedtime is the
   * one thing every row can be read against vertically — a night that starts
   * left of the band started early, and the eye does that comparison across
   * eight rows without a single number.
   *
   * A day with NOTHING recorded is hatched, exactly as the strip's missing
   * night was. A day with a night but no naps is drawn as it is, empty — the
   * sensors were plainly working, so "he did not nap here" is an observation
   * rather than a gap, and hatching it would invent a claim the card cannot
   * support. Zero versus missing, at an axis instead of a column.
   *
   * It does not scrub, for the reason the strip did not: the night rail below
   * is the plot with a shape you read along. */
  _nurseryRaster(sessions, norms, sec, awayDays) {
    if (!this._nursery) return "";
    const days = sec.days || 7;
    const isAway = (k) => (awayDays || []).indexOf(k) !== -1;

    /* Rows END TODAY, not yesterday. The strip stopped at yesterday because a
       part-day column is a short bar and reads as a bad night; a row on a clock
       has no such failure mode — today is drawn as far as it has got, and the
       now line says where that is.
       And there are `days` of them, NOT days + 1. An eighth row reaches back
       past the start of the fetch: `_fetchNursery` asks for `days` × 24h from
       now, so a row beginning at 09:00 that many days ago starts BEFORE the
       history does, and its naps — which happen in the morning — are simply not
       in the data. It drew as a night with no naps beside it, every single day,
       which is a missing reading wearing a zero's clothes at the one surface
       built to keep those two apart. At `days` rows the earliest one begins a
       clear 24 hours inside the window however early in the day it is read. */
    const midnight = new Date(this._nowMs());
    midnight.setHours(0, 0, 0, 0);
    const rows = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(midnight);
      d.setDate(d.getDate() - i);
      rows.push({ key: psDayKey(d), date: d, t0: d.getTime() + 9 * 3600000 });
    }
    const span = 24 * 3600000;
    const x = (t, t0) => Math.max(0, Math.min(100, ((t - t0) / span) * 100));

    const catnapUnder = sec.catnap_under_min == null ? 30 : sec.catnap_under_min;
    const now = this._nowMs();
    const todayKey = psDayKey(new Date(now));

    /* The bedtime band arrives in SHIFTED minutes (psNurseryNorms pushes an
       after-midnight bedtime past 24h) and the row axis starts at 09:00, so
       both ends come off the same subtraction. Drawn once, behind every row. */
    const bed = norms.bed;
    const bx = (m) => Math.max(0, Math.min(100, ((m - 540) / 1440) * 100));
    const bandEl = !bed ? "" : `<div class="ps-jrsband" style="left:${
      bx(bed.lo).toFixed(2)}%;width:${Math.max(0.6, bx(bed.hi) - bx(bed.lo)).toFixed(2)}%"></div>`;

    const grid = [12, 18, 24, 30].map((h) => `<div class="ps-jrsg" style="left:${
      (((h - 9) / 24) * 100).toFixed(2)}%"></div>`).join("");

    const body = rows.map((r) => {
      const t1 = r.t0 + span;
      const mine = (sessions || []).filter((s) => {
        const begin = Math.min(s.from, s.settledAt == null ? s.from : s.settledAt);
        const end = s.active ? now : psWokeAt(s);
        return end > r.t0 && begin < t1;
      });
      const away = isAway(r.key);
      const dow = psEsc(r.date.toLocaleDateString([], { weekday: "short" }));
      /* Nothing at all, on a day he was here: the recorder has a hole in it and
         the row says so rather than drawing a day he never slept.
         TODAY IS NEVER HATCHED. A day still in progress has nothing missing
         from it — at nine in the morning every row would open hatched and read
         as a broken sensor. It draws its empty lane with the now line on it,
         which says the same thing honestly. */
      if (!mine.length && r.key !== todayKey) {
        return `<div class="ps-jrsr${r.key === todayKey ? " today" : ""}">
            <span class="ps-jrsd">${dow}</span>
            <div class="ps-jrsl ${away ? "away" : "miss"}" title="${psEsc(away
    ? this._awayLabel(sec) : "Nothing recorded")}"></div></div>`;
      }
      const blocks = mine.map((s) => {
        const begin = Math.min(s.from, s.settledAt == null ? s.from : s.settledAt);
        const end = s.active ? now : psWokeAt(s);
        const a = x(begin, r.t0);
        const b = x(end, r.t0);
        const w = Math.max(0.7, b - a);
        const short = !s.night && !s.active && s.asleepMinutes < catnapUnder;
        const cls = s.night ? "n" : short ? "s" : "d";
        /* Settling is DRAWN — the pale head on the front of the block — which
           is what lets "23m to settle him" stop being typed underneath. */
        const sx = s.settledAt > begin ? Math.min(b, x(s.settledAt, r.t0)) : null;
        const inner = (v) => (((v - a) / w) * 100).toFixed(2);
        const ticks = (s.events || []).filter((t) => t >= r.t0 && t <= t1)
          .map((t) => `<i class="ps-jrst" style="left:${inner(x(t, r.t0))}%"></i>`).join("");
        return `<div class="ps-jrsb ${cls}${s.active ? " live" : ""}" style="left:${
          a.toFixed(2)}%;width:${w.toFixed(2)}%" title="${psEsc(psHM(s.asleepMinutes))}">${
          sx == null ? "" : `<i class="ps-jrss" style="width:${Math.max(0, Number(inner(sx))).toFixed(2)}%"></i>`
}${ticks}${s.manual ? `<i class="ps-edd rs hand"></i>`
    : s.edited ? `<i class="ps-edd rs"></i>` : ""}</div>`;
      }).join("");
      /* Today carries the two things only today has: where we are, and where
         bedtime is expected to land. The ghost is the ONLY forecast in this
         section, and it is drawn as a ghost so it cannot be read as a record. */
      const live = r.key !== todayKey ? "" : `${bed ? `<div class="ps-jrsgh" style="left:${
        bx(bed.mean).toFixed(2)}%"></div>` : ""}<div class="ps-jrsnow" style="left:${
        x(now, r.t0).toFixed(2)}%"></div>`;
      return `<div class="ps-jrsr${r.key === todayKey ? " today" : ""}">
          <span class="ps-jrsd">${dow}</span>
          <div class="ps-jrsl">${blocks}${live}</div></div>`;
    }).join("");

    /* The count describes THE PLOT, not the fetch. `norms.nights` holds the
       last seven nights on record and is what the bands are built from, but a
       night older than the first row is not drawn here — quoting it would have
       the caption claiming a night the reader cannot find. Today is out of the
       denominator too: its night has not happened yet, and counting it as
       missing would report a shortfall every day until bedtime.
       A week with days away is not a week with nights missing — the same
       correction the strip's count line carried, and for the same reason. */
    const nights = norms.nights;
    const past = rows.filter((r) => r.key !== todayKey);
    const drawn = past.filter((r) => nights.some((n) => n.day === r.key)).length;
    const awayN = past.filter((r) => isAway(r.key)
      && !nights.some((n) => n.day === r.key)).length;

    return `<div class="ps-hyp">
        <div class="ps-hypt">
          <span class="ps-lbl">His week</span>
          <span class="ps-grow"></span>
          <b>${drawn} of ${past.length - awayN} nights${awayN ? ` · ${awayN} away` : ""}</b>
        </div>
        <div class="ps-railbox">
          <div class="ps-jrsw">${bandEl}${grid}${body}</div>
          ${/* Labelled at the hours the gridlines actually fall on. Spread
                evenly with space-between — which is what the night rail's tick
                row does, correctly, because its marks ARE evenly divided — the
                five captions here land at 0/25/50/75/100% on an axis whose
                gridlines sit at 12.5/37.5/62.5/87.5, so every one of them
                points at the wrong time and the bedtime band appears to sit an
                hour and a half before his actual bedtime. */""}
          <div class="ps-jrsx">${[[9, "9a"], [12, "12p"], [18, "6p"], [24, "12a"], [30, "6a"]]
    .map(([hh, t], i) => `<i class="${i ? "" : "first"}" style="left:${
      (((hh - 9) / 24) * 100).toFixed(2)}%">${t}</i>`).join("")}</div>
          <div class="ps-jrslg">
            <span><i class="n"></i>night</span><span><i class="d"></i>nap</span>
            <span><i class="st"></i>settling</span><span><i class="tk"></i>went in</span>
            ${bed ? `<span><i class="bd"></i>usual bedtime</span>` : ""}
          </div>
        </div>
      </div>`;
  },
  /* Today at a glance: the tail of last night, each nap where it fell, now,
     and tonight's expected bedtime as a ghost. Answers "are we on schedule"
     without a single number.

     It moved to the COLLAPSED face (v1.79.0). The rings answer how much; this
     is the only thing on that face that answers WHEN, which is the question it
     actually gets asked in the afternoon — and it took the place of a sentence
     rather than adding a row. It is the same picture as one row of the week
     raster below, deliberately: the two faces then read as one language instead
     of two charts of the same day. */
  _nurseryDayRail(sessions, todayKey, bedMean, norms) {
    /* 6am to 10pm, not midnight to midnight: a whole-day axis spends a third
       of its width on hours nothing ever happens in, which squeezes the naps
       into slivers. The tail of last night and the head of tonight still land
       inside it. */
    const day = new Date(this._nowMs()); day.setHours(0, 0, 0, 0);
    const t0 = day.getTime() + 6 * 3600000;
    const t1 = day.getTime() + 22 * 3600000;
    const x = (t) => Math.max(0, Math.min(100, ((t - t0) / (t1 - t0)) * 100));

    /* EVERY radius on this rail is an ELLIPSE, because the viewBox is stretched
       (`preserveAspectRatio="none"`): 100 units across ~340px is ~3.4x
       horizontally against 1x vertically, so `rx="2"` drew a 7px horizontal
       radius on a 6px-tall bar. On a full-width bar that is a stretched
       lozenge; on a settling head a few pixels wide it collapsed into a
       floating lavender PILL that read as a mark of its own rather than the
       head of the bar under it. So radii are split — `rx` in axis units chosen
       to land near 3px, `ry` in the pixels it already is — and the head is
       CLIPPED to its bar, which gives it the bar's own rounded nose and a
       square inner edge for free. */
    const RX = 0.9;

    let clips = "";
    let bars = "";
    (sessions || []).forEach((s, i) => {
      const end = s.active ? this._nowMs() : psWokeAt(s);
      /* A correction can put the start of sleep before the Hatch went on, and
         the bar is the SLEEP, so it starts at whichever came first. */
      const begin = Math.min(s.from, s.settledAt == null ? s.from : s.settledAt);
      if (end < t0 || begin > t1) return;
      const a = x(begin);
      const b = x(end);
      const short = !s.night && !s.active && s.asleepMinutes < 30;
      const geom = `x="${a.toFixed(2)}" y="6" width="${Math.max(0.5, b - a).toFixed(2)}"
        height="6" rx="${RX}" ry="3"`;
      bars += `<rect ${geom}
        fill="${s.night ? "var(--ps-deep)" : short ? "var(--ps-warn)" : "var(--ps-light)"}"
        opacity="${s.night ? 0.75 : 1}"/>`;
      /* The settling head, drawn on the front of the block. It is the same mark
         the raster carries, and it is what lets the settling minutes stop being
         written out in a sentence underneath. A session corrected to start
         before the Hatch has no head to draw — he was already asleep. */
      if (s.settledAt > begin) {
        const sx = Math.min(b, x(s.settledAt));
        if (sx > a + 0.15) {
          const cid = `psdh${i}`;
          clips += `<clipPath id="${cid}"><rect ${geom}/></clipPath>`;
          bars += `<rect x="${a.toFixed(2)}" y="6" width="${(sx - a).toFixed(2)}"
            height="6" fill="rgba(255,255,255,.42)" clip-path="url(#${cid})"/>`;
        }
      }
    });

    /* His usual bedtime as a band, so it reads as the middle of a range rather
       than as a time the card is promising. It arrives in SHIFTED minutes, so a
       bedtime past midnight lands off the right-hand end and clamps there
       rather than wrapping back to breakfast. */
    const band = !norms || !norms.bed ? "" : (() => {
      const a = x(day.getTime() + norms.bed.lo * 60000);
      const b = x(day.getTime() + norms.bed.hi * 60000);
      if (b <= a) return "";
      return `<rect x="${a.toFixed(2)}" y="3.5" width="${(b - a).toFixed(2)}" height="11"
        rx="${RX}" ry="2.5" fill="rgba(170,120,255,.11)"/>`;
    })();

    /* The ghost is placed on the SAME axis as everything else on this rail.
       It was `(bedMean / 1440) * 100`, which is a position on a midnight-to-
       midnight axis — and this axis runs 6am to 10pm, so a 7:23 PM bedtime drew
       at 80.7% where it belongs at 83.6%: the expected bedtime marker sat half
       an hour early, every day, with nothing to give it away. Surfacing bedtime
       consistency as a metric is what made it visible.

       It is a HAIRLINE, and only where there is no band — the band's centre IS
       the mean, so drawing both is the chip repeating the line beside it, in
       the one place on the rail where it also collides with the night bar it is
       there to be compared against. As a 6-wide dashed box it was the loudest
       mark on the rail and the least legible: the dasharray stretches with the
       viewBox, so the horizontal dashes smeared to 5px while the verticals
       became 1.6px dots, around the exact spot the bedtime bar, the band and
       the now-line already meet. */
    const ghost = bedMean == null || band ? "" : (() => {
      const gx = Math.max(0, Math.min(100, x(day.getTime() + bedMean * 60000)));
      return `<rect x="${(gx - 0.15).toFixed(2)}" y="3.5" width="0.3" height="11" rx="0.15"
        fill="var(--ps-deep)" opacity="0.85"/>`;
    })();

    /* Now, at the width a hairline is: `stroke-width="0.8"` on a vertical line
       is 0.8 STRETCHED units — 2.7px of hard white through a 6px bar. */
    const nx = x(this._nowMs());
    return `<div class="ps-hyp">
        <div class="ps-hypt"><span class="ps-lbl">Today</span></div>
        <div class="ps-railbox">
          <svg viewBox="0 0 100 18" preserveAspectRatio="none" aria-hidden="true"
            style="width:100%;height:18px;display:block">
            ${clips ? `<defs>${clips}</defs>` : ""}
            <rect x="0" y="6" width="100" height="6" rx="${RX}" ry="3"
              fill="rgba(255,255,255,.05)"/>
            ${band}${bars}${ghost}
            <rect x="${(nx - 0.22).toFixed(2)}" y="3.5" width="0.44" height="11" rx="0.2"
              fill="var(--ps-text)" opacity="0.8"/>
          </svg>
          <div class="ps-railticks">
            <span>6 AM</span><span>10</span><span>2 PM</span><span>6</span><span>10 PM</span>
          </div>
        </div>
      </div>`;
  },

  /* THE NAPS: when, how long, and how long that is FOR HIM.
   *
   * The rows used to be three facts on one line — a clock span, a duration, and
   * the word "short" past a fixed threshold. The threshold was the weak part:
   * 30 minutes is a catnap for any baby, and says nothing about whether a
   * 66-minute morning nap is normal for THIS one. His own bands were already
   * being computed a few lines up for the meters, so the row gets the same
   * treatment the night gets — a track, his band, and a dot on it.
   *
   * The clock span leads, because that is what the row has always been read
   * for, and it is the one thing a bar cannot say. The bands are split by WHEN
   * the nap falls rather than by its index in the day; psNurseryNorms explains
   * why, and the label is taken from the same clock so it always names the band
   * drawn under it.
   *
   * THE GAPS ARE ROWS TOO. The wake window between two naps is what decided the
   * second put-down and it is written nowhere else on the card. The TRAILING
   * gap is drawn only when the chip is not already carrying it — the chip says
   * "Awake 1h 16m · since 3:43 PM" when it has no nap prediction to make, and
   * printing it again here is the chip repeating the line beside it. */
  _nurseryNaps(sec, naps, norms, stats, o) {
    const catnapUnder = sec.catnap_under_min == null ? 30 : sec.catnap_under_min;
    const canEdit = o.canEdit;
    const edd = o.edd;

    if (!naps.length) {
      const line = o.away
        ? `${o.awayLabel} — he was out, so no naps were recorded`
        : "No naps yet today";
      return `<div class="ps-jnaps"><div class="ps-jnapnone">${psEsc(line)}</div>${
        o.showAwake ? this._nurseryGap(stats.wakeWindowMin,
          `since ${psClock(stats.wakeSince)}`) : ""}</div>`;
    }

    let out = "";
    naps.forEach((s, i) => {
      const hour = new Date(s.from).getHours();
      const slot = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
      const band = (norms.naps || {})[hour < 12 ? "am" : "pm"];
      const short = !s.active && s.asleepMinutes < catnapUnder;
      const dom = s.asleepMinutes == null ? null : psHmDomain(band);
      /* A nap is a metric where MORE is better, so a nap past his usual sits
         above the band and must not draw amber — the same mirror `loOk` is for
         the wake-up count, pointing the other way. A running nap keeps its dot
         and its band (seeing that he is already past his usual is the reason to
         look mid-nap) but wears the unsettled grey, because the number is still
         a lower bound. */
      let track = "";
      if (dom) {
        const at = psHmPos(s.asleepMinutes, dom.lo, dom.hi);
        const bl = psHmPos(Number(band.lo), dom.lo, dom.hi);
        const bh = psHmPos(Number(band.hi), dom.lo, dom.hi);
        const cls = s.active ? "q" : s.asleepMinutes > band.hi ? "high"
          : s.asleepMinutes < band.lo ? "out" : "";
        track = `<div class="ps-hmt"><div class="ps-hmb" style="left:${bl.toFixed(1)}%;width:${
          Math.max(1, bh - bl).toFixed(1)}%"></div><div class="ps-hmd ${cls}" style="left:${
          at.toFixed(1)}%"></div></div>`;
      }
      out += `<div class="ps-jnap"${canEdit(s) ? ` data-napedit="${s.from}"` : ""}>
          <div class="ps-jnaph">
            <span class="ps-jnapk">${psEsc(slot)}</span>
            <span class="ps-jnapt">${edd(s)}${psClock(s.from)} – ${
        s.active ? "now" : psClock(psWokeAt(s))}</span>
            <span class="ps-grow"></span>
            <span class="ps-jnapv${short ? " short" : ""}">${psHM(s.asleepMinutes)}${
        s.active ? " so far" : ""}</span>
          </div>${track}</div>`;
      /* The gap to the NEXT nap. Measured from when he woke, not from when the
         Hatch stopped, so a session corrected past the machine reports the
         window a person would have felt. */
      const next = naps[i + 1];
      if (next && !s.active) {
        out += this._nurseryGap(Math.round((next.from - psWokeAt(s)) / 60000));
      }
    });
    if (o.showAwake) {
      out += this._nurseryGap(stats.wakeWindowMin, `since ${psClock(stats.wakeSince)}`);
    }
    return `<div class="ps-jnaps">${out}</div>`;
  },

  /* One awake window, drawn as a connector rather than a row: it is the space
     between two sleeps, and it should read as the space. A null is DROPPED —
     "awake 0m" between two naps would be a claim, and there is no such gap. */
  _nurseryGap(mins, note) {
    if (mins == null || !Number.isFinite(mins) || mins <= 0) return "";
    return `<div class="ps-jgap"><i></i><span>awake ${psEsc(psHM(mins))}${
      note ? ` · ${psEsc(note)}` : ""}</span><i></i></div>`;
  },
  /* Everything the nursery face KNOWS, apart from how it is drawn.
     Lifted out of _secNursery so the desk renders the same figures from the
     same derivation: a second copy of the chip or the ring scale is how the
     phone and the desk ended up disagreeing about one night (10h 45m against
     11h 11m) before. Pure reads — no markup here. */
  _nurseryModel(sec) {
    const h = this._hass;
    const playing = pcState(h, sec.hatch) === "playing";
    const doorOpen = pcState(h, sec.door) === "on";

    const loaded = !!this._nursery;
    const err = this._nurseryErr;
    const sessions = loaded ? this._nurserySessions(sec) : [];
    const stats = psNurseryStats(sessions, { now: this._nowMs(), days: sec.days || 7 });

    const live = sessions.find((s) => s.active);
    const past = sessions.filter((s) => !s.active);
    const lastNight = [...past].reverse().find((s) => s.night) || null;
    const nightSession = live && live.night ? live : lastNight;

    const todayKey = psDayKey(new Date(this._nowMs()));
    const todayNaps = sessions.filter((s) => !s.night && s.day === todayKey);
    const napMins = todayNaps.reduce((a, s) => a + s.asleepMinutes, 0);
    const catnapUnder = sec.catnap_under_min == null ? 30 : sec.catnap_under_min;
    const napTarget = (sec.nap_target_min == null ? 60 : sec.nap_target_min) * 1;

    /* A corrected figure must never look like a measured one — the same rule
       that keeps a zero apart from a missing reading, one level up. Every
       surface that can show an edited session carries the mark. */
    /* Which store answers depends on the session: a hand-logged one is
       corrected in the manual store, a derived one in the corrections store.
       One flag for both drew a gesture on every session an install had only
       half the helpers for, and the tap did nothing at all. */
    const canEdit = (s) => !!(s && s.manual ? this._manualStore(sec) : this._napEditStore(sec));
    const editable = !!this._napEditStore(sec) || !!this._manualStore(sec);
    /* Two marks, one rule. A CORRECTED figure is a filled dot; a HAND-LOGGED
       one is the same dot hollowed out. Both are the accent rather than a
       warning colour, because neither is a fault — one is a fact the sensors
       could not reach and the other is a fact they were not present for — and
       hollow reads as "there is nothing measured inside this" without needing
       a second hue on a card that already spends five. */
    const edd = (s) => (!s ? "" : s.manual
      ? `<span class="ps-edd hand" title="Hand-logged"></span>`
      : s.edited ? `<span class="ps-edd" title="Corrected"></span>` : "");

    /* A day he was not here. It records no sleep — the nanny is not going to
       be asked to log naps — so what it does is stop the card treating an
       absence as a fault: no missing naps, no overdue nap window, no hatched
       night reading like the recorder fell over. The absence stays on screen
       and stops being an alarm. */
    const away = this._isAwayDay(sec, todayKey);
    const awayLabel = this._awayLabel(sec);

    const wifiOk = !sec.hatch_wifi || pcState(h, sec.hatch_wifi) === "on";
    const clock = (m) => (m == null ? "—"
      : `${((Math.floor(m / 60) % 12) || 12)}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "AM" : "PM"}`);

    /* Chip - what is true right now, never what the history says.
     *
     * The door deliberately does NOT appear here. It is opened several times a
     * day for reasons nobody is tracking, and while it was a chip state it
     * displaced the one number that matters when he is up: how long he has
     * been awake and since when. That is what decides whether the next nap is
     * due, so that is what the chip carries. */
    let chipCls = "";
    let chipTxt = "Awake";
    /* Whether the CHIP ended up carrying the wake window. The naps block draws
       the trailing awake gap only when it did not — the chip has three readings
       and only one of them is the awake time, so "the chip already says it" is
       a fact to be read off the branch that ran, never assumed. */
    let chipAwake = false;
    if (playing && live) {
      chipCls = live.hadExit ? "deep" : "lt";
      /* During the NIGHT the ring under this chip already reads the same
         minutes — "Asleep 2h 51m" sat three centimetres above "2h 51m
         TONIGHT" all night, which is when you actually look at it. The rule
         had been applied to the awake case and missed here.
         So on the night the chip carries the thing the ring cannot: how many
         times somebody has had to go in. That is the number you want at 2am,
         and zero is worth saying out loud rather than leaving blank.
         A nap is different — the ring is showing last night, so the nap's own
         asleep time is new information and stays. */
      const isNight = !!(live === nightSession && nightSession.active);
      chipTxt = !live.hadExit ? `Settling ${psHM(live.minutes)}`
        : isNight ? (live.interventions
          ? `${live.interventions} wake-up${live.interventions > 1 ? "s" : ""}`
          : "Undisturbed")
          : `Asleep ${psHM(live.asleepMinutes)}`;
      if (isNight && live.interventions) chipCls = "lt";
    } else if (playing) {
      chipCls = "deep"; chipTxt = "Asleep";
    } else if (away) {
      /* The wake window is measured from a session that ENDED here, and on a
         day he spent somewhere else there is no such session — so "Nap overdue
         6h" is arithmetic on a number that was never a fact. The chip says
         where he is instead, which is the one thing that explains every empty
         slot underneath it. */
      chipTxt = awayLabel;
    } else if (stats.wakeWindowMin != null) {
      /* Awake: the chip answers WHEN THE NEXT NAP IS DUE.
       *
       * It used to read "Awake 2h 15m · since 3:15 PM" — both true, both
       * already available (the expanded list has "Awake for", and the wake
       * time is the end of the row above it), and neither of them the
       * question. The question is whether the next nap is due, and the wake
       * window is only the input to it.
       *
       * Three readings, because how you use this changes with how close it is.
       * Far out you are planning around it and want the clock time; close to
       * it, or past it, the clock time is noise and the urgency is the fact.
       * Past due is worth saying plainly — an overshot window is the thing
       * that makes the next put-down hard, so it is a warn.
       *
       * With too few samples to predict, this falls through to what it used to
       * say. A chip that asks for a value and does not get one is DROPPED
       * rather than filled with a placeholder — and here the honest fallback
       * is the awake time, which is a fact rather than a guess. */
      /* A prediction landing in the evening is not a nap, it is BEDTIME.
       *
       * After the last nap of the day the wake window runs into the night, and
       * the median gap would cheerfully report "Nap due ~7:45 PM" for what is
       * actually the put-down — inventing a fourth nap out of arithmetic, the
       * same mistake as drawing a ring for a nap that has not happened. The
       * night boundary is the one that decides it, exactly as it decides a
       * session's kind. The status line beside this already carries
       * "bedtime ~7:13 PM", so the chip must NOT say it a second time: past
       * the boundary it falls back to the awake time. */
      const nightAfter = sec.night_after_hour == null ? 18 : sec.night_after_hour;
      const dueIsNight = stats.napDueAt != null
        && new Date(stats.napDueAt).getHours() >= nightAfter;
      const due = dueIsNight ? null : stats.napDueInMin;
      if (due == null) {
        chipTxt = `Awake ${psHM(stats.wakeWindowMin)} · since ${psClock(stats.wakeSince)}`;
        chipAwake = true;
      } else if (due <= -10) {
        chipCls = "warn"; chipTxt = `Nap overdue ${psHM(-due)}`;
      } else if (due <= 10) {
        chipCls = "lt"; chipTxt = "Nap due now";
      } else {
        chipTxt = `Nap due ~${psClock(stats.napDueAt)}`;
      }
    }

    /* The horseshoe is scaled to HIS OWN seven-day average, not a made-up
       twelve hours: the marker sits at his normal and the reading is
       above/below it, which keeps meaning as he grows. The 1.25 headroom is so
       a better-than-usual night has somewhere to go. */
    const avg = stats.avgNightMin;
    const maxMins = avg ? Math.round(avg * 1.25) : ((sec.ring || {}).max_hours || 12) * 60;
    const nightMins = nightSession ? nightSession.asleepMinutes : 0;
    /* A night that has not happened and a night of no sleep are different
       facts. The ring read "0m LAST NIGHT" on a day with no recorded night at
       all — the exact shape the sock taught us to avoid. */
    const nightNoData = !loaded || !nightSession;
    const noData = !loaded || (!nightSession && !todayNaps.length);
    /* The Put down → left him dialect, one copy for every surface. */
    const statusL = live ? `Put down ${psClock(live.from)}` : "";
    const statusR = live
      ? (live.hadExit ? `left him ${psClock(live.settledAt)}` : "still settling…")
      : (stats.bedMean != null ? `bedtime ~${clock(stats.bedMean)}` : "");
    /* The archive reaches only the surfaces that look further back than the
       recorder (Skylight's Timeline and Weeks). Every live figure above —
       the predictions, the bands, the averages — stays on the live window. */
    const archive = this._nurseryArchive ? this._nurseryArchive() : [];
    const all = archive.length ? psLogMerge(sessions, archive) : sessions;
    return { h, playing, doorOpen, loaded, err, sessions, all, archive, stats, live, past, lastNight, nightSession, todayKey, todayNaps, napMins, catnapUnder, napTarget, canEdit, editable, edd, away, awayLabel, wifiOk, clock, chipCls, chipTxt, chipAwake, avg, maxMins, nightMins, nightNoData, noData, statusL, statusR };
  },

  /* The night against his own usual, in NUMBERS — what the meters place on
   * a band but never state: how long the put-down took against his average,
   * and when he usually first wakes. Each row only when both halves exist, so
   * every row is a comparison and never a restatement. Returns null when
   * there is nothing to compare. Shared by the phone's expanded section and
   * the desk's Baby drawer. */
  _nurseryVsUsual(m, N) {
    const { sessions, stats } = m;
    const ref = m.nightSession;
    const done = sessions.filter((x) => x.night && !x.active && x !== ref).slice(-N);
    const clockOf = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
    const settleObs = done.filter((x) => !x.manual && x.settleMinutes != null);
    const settleAvg = settleObs.length ? Math.round(settleObs.reduce((a, x) => a + x.settleMinutes, 0) / settleObs.length) : null;
    const firsts = done.filter((x) => !x.manual && x.events && x.events.length).map((x) => {
      const c = clockOf(x.events[0]); return c < 720 ? c + 1440 : c;
    });
    const firstAvg = firsts.length >= 2 ? Math.round(firsts.reduce((a, b) => a + b, 0) / firsts.length) % 1440 : null;
    const rows = [];
    if (ref && stats.bedMean != null) rows.push(["Put down", psClock(ref.from), `usual ${psMinsToClock(stats.bedMean)}`]);
    if (ref && !ref.manual && ref.hadExit && ref.settleMinutes != null && settleAvg != null) {
      rows.push(["Settled in", psHM(ref.settleMinutes), `usual ${psHM(settleAvg)}`]);
    }
    /* The night's own first wake against his usual one — a comparison, like
       the rows above. "6 of 6 nights" was only the size of the sample. A
       measured night nobody went in is "none", a real answer; a hand-logged
       or blind night, or a night still under way with no visit yet, has no
       answer to give and draws no row. */
    if (firstAvg != null && ref && !ref.manual) {
      const ev = ref.events || [];
      const first = ev.length ? psClock(ev[0]) : ref.active || ref.blindMin ? null : "none";
      if (first) rows.push(["First wake", first, `usual ${psMinsToClock(firstAvg)}`]);
    }
    if (!rows.length) return null;
    return { label: `${ref && ref.active ? "Tonight" : "Last night"} vs his usual`, rows };
  },

  _secNursery(sec, opts) {
    /* `omit` lets a surface that already draws a part leave it out here: the
       desk's Baby drawer sits beside a column that shows the day rail and the
       week raster, and drawing both twice made the drawer the column again. */
    const omit = new Set((opts && opts.omit) || []);
    const { h, playing, doorOpen, loaded, err, sessions, stats, live, past, lastNight, nightSession, todayKey, todayNaps, napMins, catnapUnder, napTarget, canEdit, editable, edd, away, awayLabel, wifiOk, clock, chipCls, chipTxt, chipAwake, avg, maxMins, nightMins, nightNoData, noData, statusL, statusR } = this._nurseryModel(sec);
    const ring = this._ringSvg(120, 9,
      [[nightMins / maxMins, "url(#ps-aur)"]],
      avg ? Math.min(1, avg / maxMins) : null);

    /* Nap rings. No slot is drawn for a nap that has not happened — two short
       naps make a third possible, but only going down a third time makes it
       real, and the card has no business claiming more than it can see. */
    /* 52px was sized against "36m". An hour-crossing nap reads "1h19m" and
       needs the room; there is width for three at 58 in the row beside the
       night ring, so only a fourth nap forces the smaller ring. */
    const ringPx = todayNaps.length > 3 ? 46 : 58;
    const stroke = todayNaps.length > 3 ? 4.5 : 5.5;
    const napRings = todayNaps.map((s) => {
      const short = !s.active && s.asleepMinutes < catnapUnder;
      const col = short ? "var(--ps-warn)" : "var(--ps-light)";
      const sub = s.active ? "now" : psClock(s.from);
      const subCol = s.active ? "var(--ps-light)" : short ? "var(--ps-warn)" : "var(--ps-dim)";
      const val = psHM(s.asleepMinutes).replace(" ", "");
      const fit = val.length >= 5 ? " sm5" : val.length === 4 ? " sm4" : "";
      return `<div class="ps-napr">
          <div class="ps-ring" style="width:${ringPx}px;height:${ringPx}px"${
  canEdit(s) ? ` data-napopen="${s.from}"` : ""} data-entity="${psEsc(sec.hatch)}">
            ${this._ringSvg(ringPx, stroke, [[s.asleepMinutes / napTarget, col]], null)}
            <div class="ps-rv sm${fit}"><b>${psEsc(val)}</b></div>
            ${s.manual ? `<span class="ps-edd ring hand" title="Hand-logged"></span>`
    : s.edited ? `<span class="ps-edd ring" title="Corrected"></span>` : ""}
          </div>
          <span style="color:${subCol}">${psEsc(sub)}</span>
        </div>`;
    }).join("");

    /* One line of live status, and nothing else. Predicted bedtime comes from
       his own average rather than a configured time. */
    /* The chip carries awake-and-since now, so this line must not repeat it. */
    /* Plain words here too, and the SAME words as the block below — "Down" and
       "settled" are the pair a stranger cannot tell apart, and fixing them only
       where there was room to explain them would leave the collapsed face, the
       face that is actually read every day, still speaking the old dialect. */

    /* His own bands, and the meters that read against them. Built here rather
       than inside the expanded block because a renderer that is only called
       from one place is still easier to reason about with its inputs named. */
    const norms = psNurseryNorms(sessions, { days: sec.days || 7 });
    const nb = nightSession && !nightSession.active ? nightSession : null;
    const bedOf = (s) => {
      const d = new Date(s.from);
      const m = d.getHours() * 60 + d.getMinutes();
      return m < 720 ? m + 1440 : m;
    };
    /* Three meters, not four. "Slept" is missing on purpose — the strip above
       is already that metric against that band, and putting it here as well is
       the chip restating the line beside it.
       LONGEST RUN is hiOk and WENT IN is loOk: a long undisturbed run and an
       undisturbed night both sit on the good side of his band, and drawing
       either of them amber would call the best night of the week a fault. */
    /* A stretch the recorder was blind through is not a stretch nobody went
       in: the server was down and the door was unwatched. So the count keeps
       its digits but wears a `+` and loses its rail — a lower bound has no
       business being placed against a band — and the reason is named, because
       a dash with no caption reads as a broken card. The longest undisturbed
       run is worse than a lower bound, it is INFLATED by the outage, so it
       goes to the missing-reading state outright. */
    const blindWhy = nb && nb.blindMin ? `Server down ${psHM(nb.blindMin)}` : null;
    const meters = !nb ? "" : `<div class="ps-hmg g3 ps-jmet">
        ${psHealthMeter({
    label: "Bedtime", value: bedOf(nb), band: norms.bed, text: psClock(nb.from),
  })}
        ${psHealthMeter({
    label: "Longest run", value: blindWhy ? null : nb.longestStretch, band: norms.longest,
    text: blindWhy || nb.longestStretch == null ? null : psHM(nb.longestStretch), hiOk: true,
    why: blindWhy || "Not measured",
  })}
        ${/* A hand-logged night has no door behind it, so both of these are
              NULL rather than zero, and psHealthMeter's missing-reading state
              is what draws them. Printing 0 against his band would show the
              best night of the week on a night nobody measured. `text` has to
              go null with the value, or the dash never appears. */""}
        ${psHealthMeter({
    label: "Went in", value: blindWhy ? null : nb.interventions, band: norms.ins,
    text: nb.interventions == null ? null
      : blindWhy ? `${nb.interventions}+` : String(nb.interventions),
    unit: "×", loOk: true, why: blindWhy || "Not measured",
  })}
      </div>`;

    return `
      ${this._head(sec, `<span class="ps-chip ${chipCls}"><span class="ps-dot"></span>${psEsc(chipTxt)}</span>`)}
      <div class="ps-jtop">
        <div class="ps-ring" style="width:120px;height:120px"${
  !nightNoData && canEdit(nightSession) ? ` data-napopen="${nightSession.from}"` : ""
} data-entity="${psEsc(sec.hatch)}">
          ${ring}
          <div class="ps-rv">${nightNoData
            ? `<b class="ps-nodata">—</b><small>${loaded ? "NO NIGHT YET" : "LOADING"}</small>`
            : `<b>${psHM(nightMins)}</b><small>${nightSession.active ? "TONIGHT" : "LAST NIGHT"}</small>`}</div>
        </div>
        <div class="ps-grow">
          <span class="ps-lbl">Naps${napMins ? ` · ${psHM(napMins)}` : ""}</span>
          <div class="ps-naps">${napRings || `<span class="ps-flat" style="font-size:var(--pc-fs-xs)">${
            !loaded ? "loading…" : err ? "recorder unavailable"
              : away ? psEsc(`${awayLabel.toLowerCase()} — not recorded today`) : "none yet"}</span>`}</div>
        </div>
      </div>
      ${/* THE DAY, on the collapsed face (v1.79.0).
            The rings answer how much; nothing here answered WHEN, and when is
            what decides whether the next nap is due and whether bedtime is
            drifting. It replaced a sentence rather than adding a row: the
            status line under it now carries only what the picture cannot.
            Drawn only once there is something to draw — an axis with no marks
            on it is a plot claiming a day nothing happened in. */""}
      ${omit.has("day") || !loaded || (!sessions.length && stats.bedMean == null) ? ""
    : this._nurseryDayRail(sessions, todayKey, stats.bedMean, norms)}
      ${/* The one thing done in this room every single day, and the card could
            not do it: start the Hatch to put him down, stop it to get him up.
            Both meant leaving for the media page. The sound machine IS the
            session boundary, so this control is also the thing that starts and
            ends the record the rest of the section is derived from.

            Stopping is guarded by a two-tap arm, the same as cancelling a hold
            or deleting a schedule window: an accidental tap while he is asleep
            ends the session in the data and the white noise in the room. */""}
      ${noData && !sec.hatch && !this._manualStore(sec) ? "" : `<div class="ps-jstat">
        <span>${psEsc(statusL)}</span>
        <span class="ps-grow"></span>
        <span>${psEsc(statusR)}</span>
        ${!this._manualStore(sec) ? "" : `<button class="ps-jhatch ${
          this._manualLive(sec) ? "on" : ""}" type="button" data-jlog="1"
          aria-label="Log sleep by hand">
          <svg viewBox="0 0 24 24" class="ps-ico"><path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8.4"/></svg>
        </button>`}
        ${!sec.hatch ? "" : `<button class="ps-jhatch ${playing ? "on" : ""} ${
          this._armed === "hatch" ? "armed" : ""}" type="button"
          data-arm="${playing ? "hatch" : ""}" data-hatch="${playing ? "" : "start"}"
          aria-label="${playing ? "Stop the Hatch" : "Start the Hatch"}">
          ${this._armed === "hatch"
            ? `<span class="ps-jhx">Stop?</span>`
            : `<svg viewBox="0 0 24 24" class="ps-ico">${playing
              ? `<rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/>`
              : `<path d="M7.5 4.8 19 12 7.5 19.2Z"/>`}</svg>`}
        </button>`}
      </div>`}
      ${wifiOk ? "" : `<div class="ps-chips"><span class="ps-chip bad">Hatch offline</span></div>`}

      <div class="ps-xtra">
        ${/* VERSUS HIS NORMAL FIRST; the derivation underneath as evidence.
              What was here answered "where did this number come from" — right,
              and still below, but aimed at a reader who does not trust the
              figure yet. The question asked of this section each morning is
              whether the night was normal for him and whether the week is going
              the right way, so that is what it opens with now.

              v1.79.0 turned that opening from a column chart into a raster of
              his days on a clock, and the sentence under it went with the
              change: the strip could only show how LONG, so a line naming the
              distance from his usual was the only way to say anything else.
              The raster draws bedtime, nap timing, the spread of the wake-ups
              and the days with nothing recorded, and the ring on the collapsed
              face is still the duration against his own average — so the
              sentence had nothing left that was not already drawn twice. */""}
        ${omit.has("raster") ? "" : this._nurseryRaster(sessions, norms, sec, this._awayDays(sec))}
        ${meters}
        ${omit.has("vs") ? "" : (() => {
    const vu = this._nurseryVsUsual({ sessions, stats, nightSession }, sec.days || 7);
    return !vu ? "" : `<div class="ps-jvs"><span class="ps-lbl">${psEsc(vu.label)}</span>
      ${vu.rows.map(([k, a, b]) => `<div><span>${psEsc(k)}</span><b>${psEsc(a)}</b><em>${psEsc(b)}</em></div>`).join("")}</div>`;
  })()}
        ${/* The night's own shape, with the moments marked ON it. What was here
              was two lines of prose — "Put down 7:36 PM → left him 7:48 PM →
              woke 6:51 AM", then the settling minutes and a list of the times
              somebody went in — every one of which is a point on the axis
              below. The rail labels the exit and the trips where they happened
              and the tick row already captions both ends, so the sequence reads
              itself; and the spread of the trips, which the sentence could
              never show, comes free.

              The caption survives ONLY for what the drawing cannot say. In the
              ordinary case it renders nothing at all. */""}
        ${this._nurseryRail(nightSession, loaded, err)}
        ${!nightSession ? "" : (() => {
    const bits = [];
    if (nightSession.manual) bits.push("Logged by hand · wake-ups are not known");
    else if (!nightSession.hadExit) bits.push("Still settling — nobody has left the room yet");
    else if (nightSession.settledAt < nightSession.from) {
      bits.push("Already asleep when the Hatch went on");
    }
    /* Where the correction runs past the measurement, say where the
       measurement stopped. The card is reporting a time the recorder does
       not hold, and the surface that shows it should say so. */
    if (!nightSession.manual && psWokeAt(nightSession) > nightSession.to) {
      bits.push(`Hatch stopped ${psClock(nightSession.to)}`);
    }
    if (nightSession.blindMin) {
      bits.push(`Server down ${psHM(nightSession.blindMin)} — the door was unwatched`);
    }
    return bits.length ? `<div class="ps-jstoryn">${psEsc(bits.join(" · "))}</div>` : "";
  })()}
        ${/* The naps: when, how long, and how long that is for HIM. The clock
              span leads because that is what the row is read for, and the day
              rail moved up to the collapsed face, so this is where nap timing
              is stated in numbers rather than drawn. */""}
        ${this._nurseryNaps(sec, todayNaps, norms, stats, {
    away,
    awayLabel,
    canEdit,
    edd,
    /* Suppressed on an away day for the reason the chip is: the wake window is
       measured from a session that ended HERE, and the naps that should have
       reset it happened somewhere else. And suppressed when the chip is already
       carrying it, which is the chip-must-not-repeat-the-line rule at the one
       surface where the two are three centimetres apart. */
    showAwake: !away && !chipAwake && stats.wakeWindowMin != null,
  })}
        ${/* A long press has no affordance of its own, so the list says it
              once. Only where there is somewhere to write the correction —
              without the store the gesture does nothing, and inviting it would
              be worse than not offering it. */""}
        ${editable && (todayNaps.length || nightSession)
    ? `<div class="ps-note">Press and hold a nap to correct when he actually slept — or tap a ring.</div>` : ""}
      </div>`;
  },
});
