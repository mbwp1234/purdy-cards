/* Visual render harness for the purdy-cards bundle.
 *
 * WHY THIS EXISTS
 * The text harness (render each page to stripped text) catches data bugs and
 * has caught plenty. It cannot catch the other half: a label clipped to
 * "LIVIN...", a graph that eats a third of the screen, a contrast floor, a row
 * that wraps. Those shipped past 950 assertions AND past the text render, twice
 * (desk v1.48.1, nursery v1.39.1). This serves the real bundle to a real
 * browser at a real viewport so a screenshot can find them BEFORE a release.
 *
 * READ-ONLY BY CONSTRUCTION. It points at the live house, so it must never be
 * able to change it:
 *   - callService is refused in the page and never reaches the network.
 *   - the REST proxy allows GET only, on an allowlist of paths.
 *   - the websocket bridge allows an allowlist of read-only commands, so a
 *     stray _syncLog() cannot append to todo.notification_center.
 * Everything refused is logged, so a screenshot is never quietly missing data.
 *
 * No credentials live here: HOMEASSISTANT_URL / HOMEASSISTANT_TOKEN are read
 * from a .env found by walking up from cwd, and are never served to the page.
 *
 *   node dev/shoot/server.mjs [--port 8099] [--bundle path] [--env path] [--url https://…]
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const arg = (k, d) => {
  const i = process.argv.indexOf("--" + k);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};

/* fileURLToPath, not url.pathname: this project lives under a directory with a
 * space in it, and pathname keeps it percent-encoded ("Claude%20Home"), which
 * then fails to open with a 500 that looks like a missing file. */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(arg("port", 8099));

/* --- credentials: walk up for a .env that actually has them --------------- */
function findEnv(start) {
  let dir = path.resolve(start);
  for (let i = 0; i < 8; i++) {
    const p = path.join(dir, ".env");
    if (fs.existsSync(p) && /HOMEASSISTANT_URL/.test(fs.readFileSync(p, "utf8"))) return p;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}
const envPath = arg("env", findEnv(process.cwd()));
if (!envPath) {
  console.error("no .env with HOMEASSISTANT_URL found above " + process.cwd() + " — pass --env");
  process.exit(1);
}
const env = {};
for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
/* `--url` overrides the address only. `homeassistant.local` resolves on the
   home LAN and nowhere else, so away from home the harness needs a reachable
   URL — and the token stays in the .env rather than on a command line. */
const HA = (arg("url", null) || env.HOMEASSISTANT_URL || "").replace(/\/+$/, "");
const TOKEN = env.HOMEASSISTANT_TOKEN;
if (!HA || !TOKEN) { console.error("env is missing HOMEASSISTANT_URL or HOMEASSISTANT_TOKEN"); process.exit(1); }

/* --- bundle --------------------------------------------------------------- */
function findBundle() {
  const cli = arg("bundle", null);
  if (cli) return path.resolve(cli);
  for (const c of [path.join(process.cwd(), "purdy-cards.js"), path.resolve(HERE, "../../purdy-cards.js")])
    if (fs.existsSync(c)) return c;
  return null;
}
const BUNDLE = findBundle();
if (!BUNDLE) { console.error("purdy-cards.js not found — pass --bundle"); process.exit(1); }

/* --- what the harness is allowed to ask HA for ---------------------------- */
/* A screenshot needs to READ. Anything that writes is a bug in the harness,
 * not a feature of it, so the refusal is here rather than in the page. */
const REST_OK = [/^history\/period\//, /^calendars(\/|$)/, /^states$/, /^states\//, /^template$/];
const WS_OK = new Set([
  "lovelace/config",
  "gttc/get_schedule",
  "gttc/list_window_sensors",
  "todo/item/list",
  "config/entity_registry/list",
  "config/area_registry/list",
  /* Daily min/mean/max for the weather rail. A read, and a cheap one: eight
     rows where history/period would answer with every state change for a week. */
  "recorder/statistics_during_period",
  /* The Garage integration's snapshot: what is due, where, and when. A read. */
  "garage/get",
]);
/* Services that only ANSWER. music_assistant.search and get_queue are how the
 * music sheet gets its results and its up-next line, so refusing them would
 * photograph an empty sheet and call it a layout. They change nothing. */
const SERVICE_OK = new Set([
  "music_assistant.get_queue",
  "music_assistant.search",
  "music_assistant.get_library",
  "weather.get_forecasts",
  "calendar.get_events",
  "todo.get_items",
]);
const refused = [];
const noteRefusal = (what) => {
  refused.push(what);
  console.log("  refused (read-only harness): " + what);
};

/* --- config patches ------------------------------------------------------- */
/* A section that is not deployed yet cannot be photographed, and deploying it to
 * find out how it looks is the expensive loop this harness exists to replace.
 * So the fetched Lovelace config can be patched on the way to the page.
 *
 * The patch is a partial config in dev/shoot/patches/<name>.json. Plain keys are
 * assigned over the top; two dollar-keys handle the array that matters:
 *
 *   $insertSection  { index, section }   put one section at a position
 *   $appendSections [ ... ]              add sections at the end
 *   $mergeSections  [ { key, ... } ]     edit a section that is already there
 *
 * This changes NOTHING in Home Assistant — it rewrites the config in flight, on
 * its way into setConfig. */
/* A STATE that is not happening right now cannot be photographed either, and
 * waiting for it is the same loop the config patcher replaces. The volume
 * ladder is the case that forced it: the rail is drawn only for a television
 * that is ON, and a television is off for most of the day — so the feature was
 * verifiable only by switching on someone else's TV to look at it.
 *
 * `$states` in a patch file overlays entities onto the live dump on the way to
 * the page. Attributes MERGE into the live entity's so a fixture can move one
 * reading without having to restate a player's whole attribute set, and an
 * entity the house does not have is added outright. Nothing is written to HA;
 * this rewrites the response, exactly as patchConfig rewrites the config. */
function patchStates(text, name) {
  if (!name) return text;
  const patch = readPatch(name);
  if (!patch || !patch.$states) return text;
  let states;
  try { states = JSON.parse(text); } catch { return text; }
  if (!Array.isArray(states)) return text;
  const byId = new Map(states.map((e) => [e.entity_id, e]));
  Object.keys(patch.$states).forEach((id) => {
    const over = patch.$states[id] || {};
    const cur = byId.get(id);
    const next = {
      ...(cur || { entity_id: id, last_changed: new Date().toISOString() }),
      ...over,
      attributes: { ...((cur && cur.attributes) || {}), ...(over.attributes || {}) },
    };
    if (cur) states[states.indexOf(cur)] = next;
    else states.push(next);
  });
  console.log(`  patched ${Object.keys(patch.$states).length} states with ${name}`);
  return JSON.stringify(states);
}

/* One reader, because two copies of "which file, is it JSON" is how the two
   halves of a patch end up disagreeing about what a bad name is. */
function readPatch(name) {
  if (!/^[a-z0-9-]+$/i.test(name)) { console.log("  bad patch name: " + name); return null; }
  const file = path.join(HERE, "patches", name + ".json");
  if (!fs.existsSync(file)) { console.log("  no such patch: " + file); return null; }
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { console.log("  patch is not JSON: " + e.message); return null; }
}

function patchConfig(cfg, name) {
  if (!name) return cfg;
  const patch = readPatch(name);
  if (!patch) return cfg;

  const out = { ...cfg };
  Object.keys(patch).forEach((k) => { if (k[0] !== "$") out[k] = patch[k]; });
  /* A top-level block such as `server:` is long, and a patch that restates it
     to add one key goes stale. This lays keys two levels deep over the live one. */
  const plain = (v) => v && typeof v === "object" && !Array.isArray(v);
  Object.entries(patch.$merge || {}).forEach(([k, m]) => {
    const was = out[k] || {}, now = { ...was };
    Object.keys(m).forEach((i) => { now[i] = plain(m[i]) && plain(was[i]) ? { ...was[i], ...m[i] } : m[i]; });
    out[k] = now;
  });
  const sections = [...(out.sections || [])];
  if (patch.$insertSection) {
    const { index, section } = patch.$insertSection;
    sections.splice(index == null ? sections.length : index, 0, section);
  }
  if (Array.isArray(patch.$appendSections)) sections.push(...patch.$appendSections);
  /* Once a section is deployed, INSERTING it again is two of them. This edits
     the one that is already there, keyed by its `key`, which is how a config
     tweak (a wider window, a different provider) gets photographed against the
     live view without touching Home Assistant. */
  (patch.$mergeSections || []).forEach((m) => {
    const i = sections.findIndex((x) => x && x.key === m.key);
    if (i < 0) { console.log("  no section keyed " + m.key + " to merge into"); return; }
    sections[i] = { ...sections[i], ...m };
  });
  /* Re-ranking the screen is the commonest thing worth photographing and was
     the one thing the patcher could not do — a reorder had to be deployed to be
     seen, which is the loop this whole harness exists to replace. Keys not
     named keep their order, after the ones that are, so a partial list is a
     promotion rather than a silent truncation. An unknown key is called out:
     silently ignoring it would photograph the OLD order and look like the
     reorder simply had no effect. */
  let dropped = [];
  if (Array.isArray(patch.$dropSections)) {
    dropped = patch.$dropSections.filter((k) => sections.some((x) => x && x.key === k));
    patch.$dropSections.filter((k) => !dropped.includes(k))
      .forEach((k) => console.log("  no section keyed " + k + " to drop"));
  }
  let ordered = sections.filter((x) => !(x && dropped.includes(x.key)));
  if (Array.isArray(patch.$orderSections)) {
    patch.$orderSections.filter((k) => !ordered.some((x) => x && x.key === k))
      .forEach((k) => console.log("  no section keyed " + k + " to order"));
    const rank = (x) => {
      const i = patch.$orderSections.indexOf(x && x.key);
      return i < 0 ? patch.$orderSections.length + ordered.indexOf(x) : i;
    };
    ordered = [...ordered].sort((a, b) => rank(a) - rank(b));
  }
  /* A card that reads another dashboard (`from:`) has no sections of its own,
     and an empty list here would lie over the ones it is about to read. */
  if (cfg.sections || ordered.length) out.sections = ordered;
  /* WHO IS LOOKING. `visible_to:` drops a section for anyone else, so a section
     restricted to one person is unphotographable until the harness can say it
     is that person — the same problem `media=` and `wxrail=` solve for a face
     that depends on live state.
   *
     It rides the PATCH rather than a preset argument on purpose: a Home
     Assistant user id is exactly the kind of thing this repo is public about
     not carrying, and patches/*.json is already gitignored for naming real
     entities. The harness lifts it off and deletes it before setConfig. */
  if (patch.$user) out.__user = patch.$user;
  console.log(`  patched config with ${name} (${ordered.length} sections: ${
    ordered.map((x) => (x && x.key) || "?").join(", ")}${patch.$user ? "; as a named user" : ""})`);
  return out;
}

/* --- websocket bridge ----------------------------------------------------- */
/* One connection, multiplexed by id. HA's handshake is auth_required -> auth
 * -> auth_ok before any command is accepted. */
class HaWs {
  constructor() { this._id = 1; this._pending = new Map(); this._conn = null; }
  ready() { return (this._conn ||= this._connect()); }
  _connect() {
    const url = HA.replace(/^http/, "ws") + "/api/websocket";
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const fail = (e) => { this._conn = null; reject(e); };
      ws.addEventListener("error", fail);
      ws.addEventListener("close", () => { this._conn = null; });
      ws.addEventListener("message", (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.type === "auth_required") return ws.send(JSON.stringify({ type: "auth", access_token: TOKEN }));
        if (m.type === "auth_ok") { this.ws = ws; return resolve(ws); }
        if (m.type === "auth_invalid") return fail(new Error("HA rejected the token"));
        const p = this._pending.get(m.id);
        if (!p) return;
        this._pending.delete(m.id);
        m.success === false ? p.reject(new Error(m.error && m.error.message || "ws error")) : p.resolve(m.result);
      });
    });
  }
  async send(msg) {
    if (!WS_OK.has(msg.type)) { noteRefusal("ws " + msg.type); throw new Error("blocked by harness: " + msg.type); }
    const ws = await this.ready();
    const id = this._id++;
    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ ...msg, id }));
      setTimeout(() => { if (this._pending.delete(id)) reject(new Error("ws timeout: " + msg.type)); }, 15000);
    });
  }
}
const haws = new HaWs();

/* --- icons ---------------------------------------------------------------- */
/* <ha-icon> is HA's, so outside HA it is a zero-size unknown element and every
 * row measures too narrow. @mdi/js (dev-only, --no-save) supplies the real
 * paths; without it the page draws correctly-sized placeholders instead, which
 * keeps the layout honest even when the glyphs are not. */
let mdi = null, mdiTried = false;
async function iconMap(requested) {
  if (!mdiTried) {
    mdiTried = true;
    try { mdi = await import("@mdi/js"); }
    catch { console.log("  @mdi/js not installed — placeholder icons (npm i --no-save @mdi/js)"); }
  }
  /* The bundle hardcodes plenty of icons the config never mentions, so scan it
   * too rather than trusting the caller's list. */
  const fromBundle = fs.readFileSync(BUNDLE, "utf8").match(/mdi:[a-z0-9-]+/g) || [];
  const names = [...new Set([...(requested || []), ...fromBundle, "mdi:battery-alert-variant-outline"])].filter(Boolean);
  const icons = {}, missing = [];
  for (const n of names) {
    const key = "mdi" + n.slice(4).replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
    const d = mdi && mdi[key];
    d ? (icons[n] = d) : missing.push(n);
  }
  return { icons, missing, source: mdi ? "@mdi/js" : "none" };
}

/* --- helpers -------------------------------------------------------------- */
const send = (res, code, type, body) => {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
};
const json = (res, code, obj) => send(res, code, "application/json", JSON.stringify(obj));
const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });

async function haRest(method, apiPath) {
  const r = await fetch(`${HA}/api/${apiPath}`, { headers: { authorization: "Bearer " + TOKEN } });
  const text = await r.text();
  return { ok: r.ok, status: r.status, text };
}

/* Pull one card's config straight out of Lovelace, so the harness renders what
 * is actually deployed rather than a copy that can drift from it. */
async function cardConfig(view, tag, index, dash) {
  /* `dash=` names a dashboard other than the default (Skylight lives on
     skylight-phone); without it every shot silently reads the default one. */
  const cfg = await haws.send({ type: "lovelace/config", url_path: dash || null });
  const v = (cfg.views || []).find((x) => x.path === view) || (cfg.views || [])[Number(view) || 0];
  if (!v) throw new Error("no view " + view);
  const cards = v.cards || [];
  /* Skylight's live card has been both; the pads look it up by either name. */
  const same = ["custom:purdy-sky-card", "custom:purdy-next-card"];
  let hits = cards.filter((c) => c.type === tag);
  if (!hits.length && same.includes(tag)) hits = cards.filter((c) => same.includes(c.type));
  const picked = index != null ? cards[Number(index)] : hits[0];
  if (!picked) throw new Error(`no ${tag} in view ${view} (found: ${cards.map((c) => c.type).join(", ")})`);
  return picked;
}

/* --- routes --------------------------------------------------------------- */
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  try {
    if (u.pathname === "/" || u.pathname === "/index.html")
      return send(res, 200, "text/html; charset=utf-8", fs.readFileSync(path.join(HERE, "harness.html"), "utf8"));

    if (u.pathname === "/purdy-cards.js")
      return send(res, 200, "text/javascript; charset=utf-8", fs.readFileSync(BUNDLE, "utf8"));

    if (u.pathname === "/h/states") {
      const r = await haRest("GET", "states");
      const patched = patchStates(r.text, u.searchParams.get("patch"));
      return send(res, r.status, "application/json", patched);
    }

    if (u.pathname === "/h/config") {
      const cfg = await cardConfig(u.searchParams.get("view") || "phone2",
        u.searchParams.get("tag") || "custom:purdy-shell-card",
        u.searchParams.get("index"), u.searchParams.get("dash"));
      return json(res, 200, patchConfig(cfg, u.searchParams.get("patch")));
    }

    /* entity_picture_local is an absolute /api/... path, so the page requests it
     * from US, not from HA. Without this every avatar and every piece of album
     * art is a broken image -- and artwork is a big part of what a music or
     * people row LOOKS like, so the screenshot would be judging a layout that
     * does not exist. Images only, and GET only. */
    if (u.pathname.startsWith("/api/")) {
      const p = u.pathname.slice(5) + (u.search || "");
      const isImage = /^(image\/|image_proxy\/|media_player_proxy\/|camera_proxy\/|tts_proxy\/|person\/|garage\/[^/?]+\/image(\?night=1)?$)/.test(p);
      if (req.method !== "GET" || !isImage) { noteRefusal(`${req.method} /api/${p}`); return send(res, 403, "text/plain", "read-only harness"); }
      const r = await fetch(`${HA}/api/${p}`, { headers: { authorization: "Bearer " + TOKEN } });
      const buf = Buffer.from(await r.arrayBuffer());
      return send(res, r.status, r.headers.get("content-type") || "application/octet-stream", buf);
    }

    if (u.pathname === "/h/icons")
      return json(res, 200, await iconMap((u.searchParams.get("names") || "").split(",")));

    if (u.pathname === "/h/api" && req.method === "POST") {
      const { method = "GET", path: p = "" } = JSON.parse(await readBody(req) || "{}");
      if (method !== "GET") { noteRefusal(`${method} /api/${p}`); return json(res, 403, { error: "read-only harness" }); }
      if (!REST_OK.some((re) => re.test(p))) { noteRefusal("GET /api/" + p); return json(res, 403, { error: "path not allowlisted" }); }
      const r = await haRest("GET", p);
      return send(res, r.status, "application/json", r.text);
    }

    if (u.pathname === "/h/service" && req.method === "POST") {
      const { domain, service, data } = JSON.parse(await readBody(req) || "{}");
      const key = `${domain}.${service}`;
      if (!SERVICE_OK.has(key)) { noteRefusal("service " + key); return json(res, 403, { error: "not a read-only service" }); }
      const r = await fetch(`${HA}/api/services/${domain}/${service}?return_response`, {
        method: "POST",
        headers: { authorization: "Bearer " + TOKEN, "content-type": "application/json" },
        body: JSON.stringify(data || {}),
      });
      const out = await r.json().catch(() => ({}));
      return json(res, r.status, { response: out.service_response ?? out });
    }

    if (u.pathname === "/h/ws" && req.method === "POST") {
      const msg = JSON.parse(await readBody(req) || "{}");
      try { return json(res, 200, { result: await haws.send(msg) }); }
      catch (e) { return json(res, 200, { error: String(e.message || e) }); }
    }

    /* The page reports what it refused and what it could not draw, so the
     * console is one place to check a screenshot's provenance. */
    if (u.pathname === "/h/note" && req.method === "POST") {
      const b = JSON.parse(await readBody(req) || "{}");
      console.log("  page: " + (b.text || ""));
      return json(res, 200, { ok: true });
    }

    if (u.pathname === "/h/refused") return json(res, 200, { refused });

    /* Which bundle this server is serving. shoot.mjs compares it with the one
       it would have picked, because a server left running from another clone
       serves THAT clone's bundle and the shot looks like the change failing. */
    if (u.pathname === "/h/info") return json(res, 200, { bundle: BUNDLE, patches: path.join(HERE, "patches") });

    return send(res, 404, "text/plain", "not found");
  } catch (e) {
    console.error("  500 " + u.pathname + ": " + (e && e.stack || e));
    return json(res, 500, { error: String(e && e.message || e) });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`harness  http://127.0.0.1:${PORT}/`);
  console.log(`bundle   ${BUNDLE}`);
  console.log(`HA       ${HA.replace(/\/\/([^@/]*@)?/, "//")}  (read-only)`);
  console.log("");
  console.log(`  phone   http://127.0.0.1:${PORT}/?tag=custom:purdy-shell-card&view=phone2`);
  console.log(`  desk    http://127.0.0.1:${PORT}/?tag=custom:purdy-desk-card&view=desk`);
  console.log(`  systems http://127.0.0.1:${PORT}/?tag=custom:purdy-shell-card&view=phone2&mode=systems`);
  console.log("");
});
