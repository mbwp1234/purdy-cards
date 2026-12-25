/* house-drawer v1 BEGIN — canonical copy lives in purdy-cards/house/house-drawer.js.
 * Every house app pastes this block verbatim; edit it there and re-sync.
 *
 * The desktop ☰ in the house apps. Skylight's rail, as a drawer: the same
 * tabs, the same apps, the current app tinted, and "Home Assistant" last for
 * HA's own sidebar. Skylight publishes the list to localStorage
 * ("purdy-house-nav"); every app is same-origin, so panels and ingress frames
 * both read it. Nothing published yet (Skylight never opened in this
 * browser) → open() returns false and the caller opens HA's drawer instead,
 * so the button can never strand anyone.
 *
 *   PurdyHouseDrawer.open({ hass?, dark?, onHA })  → true when it drew
 */
(function () {
  "use strict";
  var W = typeof window !== "undefined" ? window : null;
  if (!W || (W.PurdyHouseDrawer && W.PurdyHouseDrawer.v >= 2)) return;
  var KEY = "purdy-house-nav";
  var FRESH_MS = 15 * 60 * 1000;
  var ICONS = {"mdi:home-variant-outline":"M9,13H15V19H18V10L12,5.5L6,10V19H9V13M4,21V9L12,3L20,9V21H4Z","mdi:weather-night":"M17.75,4.09L15.22,6.03L16.13,9.09L13.5,7.28L10.87,9.09L11.78,6.03L9.25,4.09L12.44,4L13.5,1L14.56,4L17.75,4.09M21.25,11L19.61,12.25L20.2,14.23L18.5,13.06L16.8,14.23L17.39,12.25L15.75,11L17.81,10.95L18.5,9L19.19,10.95L21.25,11M18.97,15.95C19.8,15.87 20.69,17.05 20.16,17.8C19.84,18.25 19.5,18.67 19.08,19.07C15.17,23 8.84,23 4.94,19.07C1.03,15.17 1.03,8.83 4.94,4.93C5.34,4.53 5.76,4.17 6.21,3.85C6.96,3.32 8.14,4.21 8.06,5.04C7.79,7.9 8.75,10.87 10.95,13.06C13.14,15.26 16.1,16.22 18.97,15.95M17.33,17.97C14.5,17.81 11.7,16.64 9.53,14.5C7.36,12.31 6.2,9.5 6.04,6.68C3.23,9.82 3.34,14.64 6.35,17.66C9.37,20.67 14.19,20.78 17.33,17.97Z","mdi:thermostat":"M16.95,16.95L14.83,14.83C15.55,14.1 16,13.1 16,12C16,11.26 15.79,10.57 15.43,10L17.6,7.81C18.5,9 19,10.43 19,12C19,13.93 18.22,15.68 16.95,16.95M12,5C13.57,5 15,5.5 16.19,6.4L14,8.56C13.43,8.21 12.74,8 12,8A4,4 0 0,0 8,12C8,13.1 8.45,14.1 9.17,14.83L7.05,16.95C5.78,15.68 5,13.93 5,12A7,7 0 0,1 12,5M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12C22,6.47 17.5,2 12,2Z","mdi:play-box-outline":"M19,19H5V5H19M19,3H5A2,2 0 0,0 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3M10,8V16L15,12L10,8Z","mdi:view-grid-outline":"M3 11H11V3H3M5 5H9V9H5M13 21H21V13H13M15 15H19V19H15M3 21H11V13H3M5 15H9V19H5M13 3V11H21V3M19 9H15V5H19Z","mdi:chef-hat":"M12.5,1.5C10.73,1.5 9.17,2.67 8.67,4.37C8.14,4.13 7.58,4 7,4A4,4 0 0,0 3,8C3,9.82 4.24,11.41 6,11.87V19H19V11.87C20.76,11.41 22,9.82 22,8A4,4 0 0,0 18,4C17.42,4 16.86,4.13 16.33,4.37C15.83,2.67 14.27,1.5 12.5,1.5M12,10.5H13V17.5H12V10.5M9,12.5H10V17.5H9V12.5M15,12.5H16V17.5H15V12.5M6,20V21A1,1 0 0,0 7,22H18A1,1 0 0,0 19,21V20H6Z","mdi:car-wrench":"M20.96 16.45C20.97 16.3 21 16.15 21 16V16.5L20.96 16.45M11 16C11 16.71 11.15 17.39 11.42 18H6V19C6 19.55 5.55 20 5 20H4C3.45 20 3 19.55 3 19V11L5.08 5C5.28 4.42 5.84 4 6.5 4H17.5C18.16 4 18.72 4.42 18.92 5L21 11V16C21 13.24 18.76 11 16 11S11 13.24 11 16M8 13.5C8 12.67 7.33 12 6.5 12S5 12.67 5 13.5 5.67 15 6.5 15 8 14.33 8 13.5M19 10L17.5 5.5H6.5L5 10H19M22.87 21.19L18.76 17.08C19.17 16.04 18.94 14.82 18.08 13.97C17.18 13.06 15.83 12.88 14.74 13.38L16.68 15.32L15.33 16.68L13.34 14.73C12.8 15.82 13.05 17.17 13.93 18.08C14.79 18.94 16 19.16 17.05 18.76L21.16 22.86C21.34 23.05 21.61 23.05 21.79 22.86L22.83 21.83C23.05 21.65 23.05 21.33 22.87 21.19Z","mdi:account-voice":"M9,5A4,4 0 0,1 13,9A4,4 0 0,1 9,13A4,4 0 0,1 5,9A4,4 0 0,1 9,5M9,15C11.67,15 17,16.34 17,19V21H1V19C1,16.34 6.33,15 9,15M16.76,5.36C18.78,7.56 18.78,10.61 16.76,12.63L15.08,10.94C15.92,9.76 15.92,8.23 15.08,7.05L16.76,5.36M20.07,2C24,6.05 23.97,12.11 20.07,16L18.44,14.37C21.21,11.19 21.21,6.65 18.44,3.63L20.07,2Z","mdi:bell-ring-outline":"M10,21H14A2,2 0 0,1 12,23A2,2 0 0,1 10,21M21,19V20H3V19L5,17V11C5,7.9 7.03,5.17 10,4.29C10,4.19 10,4.1 10,4A2,2 0 0,1 12,2A2,2 0 0,1 14,4C14,4.1 14,4.19 14,4.29C16.97,5.17 19,7.9 19,11V17L21,19M17,11A5,5 0 0,0 12,6A5,5 0 0,0 7,11V18H17V11M19.75,3.19L18.33,4.61C20.04,6.3 21,8.6 21,11H23C23,8.07 21.84,5.25 19.75,3.19M1,11H3C3,8.6 3.96,6.3 5.67,4.61L4.25,3.19C2.16,5.25 1,8.07 1,11Z","mdi:home-assistant":"M21.8,13H20V21H13V17.67L15.79,14.88L16.5,15C17.66,15 18.6,14.06 18.6,12.9C18.6,11.74 17.66,10.8 16.5,10.8A2.1,2.1 0 0,0 14.4,12.9L14.5,13.61L13,15.13V9.65C13.66,9.29 14.1,8.6 14.1,7.8A2.1,2.1 0 0,0 12,5.7A2.1,2.1 0 0,0 9.9,7.8C9.9,8.6 10.34,9.29 11,9.65V15.13L9.5,13.61L9.6,12.9A2.1,2.1 0 0,0 7.5,10.8A2.1,2.1 0 0,0 5.4,12.9A2.1,2.1 0 0,0 7.5,15L8.21,14.88L11,17.67V21H4V13H2.25C1.83,13 1.42,13 1.42,12.79C1.43,12.57 1.85,12.15 2.28,11.72L11,3C11.33,2.67 11.67,2.33 12,2.33C12.33,2.33 12.67,2.67 13,3L17,7V6H19V9L21.78,11.78C22.18,12.18 22.59,12.59 22.6,12.8C22.6,13 22.2,13 21.8,13M7.5,12A0.9,0.9 0 0,1 8.4,12.9A0.9,0.9 0 0,1 7.5,13.8A0.9,0.9 0 0,1 6.6,12.9A0.9,0.9 0 0,1 7.5,12M16.5,12C17,12 17.4,12.4 17.4,12.9C17.4,13.4 17,13.8 16.5,13.8A0.9,0.9 0 0,1 15.6,12.9A0.9,0.9 0 0,1 16.5,12M12,6.9C12.5,6.9 12.9,7.3 12.9,7.8C12.9,8.3 12.5,8.7 12,8.7C11.5,8.7 11.1,8.3 11.1,7.8C11.1,7.3 11.5,6.9 12,6.9Z","mdi:application-outline":"M21 2H3C1.9 2 1 2.9 1 4V20C1 21.1 1.9 22 3 22H21C22.1 22 23 21.1 23 20V4C23 2.9 22.1 2 21 2M21 20H3V6H21V20Z","mdi:close":"M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z"};
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function read() {
    try { var j = JSON.parse(W.localStorage.getItem(KEY)); return j && j.v === 1 && Array.isArray(j.apps) ? j : null; } catch (e) { return null; }
  }
  /* Where an app's Home button goes: the dashboard last open in this browser,
     on the page it was left on. The page is dropped after two hours. */
  function homePath() {
    try {
      var j = JSON.parse(W.localStorage.getItem("purdy-house-home"));
      if (j && /^\/[\w-]+(\/[\w-]+)?(#[\w~-]+)?$/.test(j.path)) return Date.now() - j.at < 7200000 ? j.path : j.path.split("#")[0];
    } catch (e) {}
    return "/skylight-phone";
  }
  function topWin() { try { if (W.top && W.top.document) return W.top; } catch (e) {} return W; }
  /* In an ingress frame the parent is same-origin, so HA's live hass is one
     property away: the hints stay live there too. */
  function liveHass(h) {
    if (h && h.states) return h;
    try { var ha = topWin().document.querySelector("home-assistant"); return ha && ha.hass && ha.hass.states ? ha.hass : null; } catch (e) { return null; }
  }
  /* Skylight's _skAppHint, restated: a thermostat's goal, a positive count
     with its unit, an attribute, else the state. A missing reading is "". */
  function hint(a, H) {
    if (!a.hint || !H) return null;
    var st = [].concat(a.hint).map(function (id) { return H.states[id]; }).filter(function (s) { return s && !/^(unknown|unavailable)$/.test(s.state); });
    if (!st.length) return "";
    if (a.hint_attr) { var v = st[0].attributes ? st[0].attributes[a.hint_attr] : null; return v === null || v === undefined ? "" : String(v).trim(); }
    var cl = st.filter(function (s) { return s.entity_id.indexOf("climate.") === 0; })[0];
    if (cl) { var t = Number(cl.attributes.temperature); return isFinite(t) && cl.attributes.temperature !== null ? Math.round(t) + "°" + (a.hint_unit || "") : ""; }
    var nums = st.map(function (s) { return Number(s.state); });
    if (nums.every(function (x) { return isFinite(x); })) { var sum = nums.reduce(function (p, x) { return p + x; }, 0); return sum > 0 ? Math.round(sum) + (a.hint_unit || "") : ""; }
    var s = String(st[0].state).trim();
    return /^(none|nothing\b.*|)$/i.test(s) ? "" : s;
  }
  function clock() {
    var d = new Date();
    try { return d.toLocaleDateString([], { weekday: "short" }) + " · " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; }
  }
  function icon(name, color) {
    var p = ICONS[name];
    if (p) return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="' + esc(color) + '" d="' + p + '"></path></svg>';
    if (W.customElements && W.customElements.get("ha-icon")) return '<ha-icon icon="' + esc(name) + '" style="color:' + esc(color) + '"></ha-icon>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="' + esc(color) + '"></circle></svg>';
  }
  /* Panels move HA's router; an ingress frame moves its parent's. */
  function go(path) {
    var T = topWin();
    try {
      T.history.pushState(null, "", path);
      var ev = new T.Event("location-changed", { bubbles: true, composed: true });
      ev.detail = { replace: false };
      T.dispatchEvent(ev);
    } catch (e) { try { T.location.href = path; } catch (e2) { W.location.href = path; } }
  }
  var CSS = ":host{all:initial;position:fixed;inset:0;z-index:2147483000;font-family:Inter,-apple-system,'SF Pro Text',system-ui,sans-serif;-webkit-font-smoothing:antialiased}"
    + ".scrim{position:absolute;inset:0;background:rgba(20,26,36,.38);opacity:0;transition:opacity .18s}"
    + "nav:focus{outline:none}nav{position:absolute;top:12px;left:12px;bottom:12px;width:236px;box-sizing:border-box;padding:16px 10px;background:var(--bg);color:var(--ink);border-radius:26px;box-shadow:0 24px 60px rgba(20,26,36,.28);display:flex;flex-direction:column;gap:2px;overflow:auto;transform:translateX(-24px);opacity:0;transition:transform .2s cubic-bezier(.2,.8,.2,1),opacity .18s}"
    + ":host(.in) .scrim{opacity:1}:host(.in) nav{transform:none;opacity:1}"
    + "@media (prefers-reduced-motion:reduce){nav,.scrim{transition:none}}"
    + ".hd{display:flex;align-items:center;gap:12px;padding:4px 8px 14px}"
    + ".orb{width:42px;height:42px;border-radius:14px;background:linear-gradient(160deg,#9cc8f2,#dfeefc);display:flex;align-items:center;justify-content:center;flex:none}.orb i{width:13px;height:13px;border-radius:50%;background:#f5a524}"
    + ".hd b{display:block;font-size:15px}.hd small{display:block;font-size:12px;font-weight:600;color:var(--dim)}"
    + ".x{margin-left:auto;width:34px;height:34px;border-radius:50%;border:0;background:var(--fill);display:flex;align-items:center;justify-content:center;cursor:pointer;flex:none}.x svg{width:18px;height:18px}"
    + "a,button.r{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:14px;min-height:46px;padding:0 14px;border-radius:14px;font-size:14px;font-weight:600;color:var(--ink);cursor:pointer}"
    + "a:hover,button.r:hover{background:var(--fill)}a:focus-visible,button:focus-visible{outline:2px solid var(--acc);outline-offset:-2px}"
    + "a[aria-current]{background:var(--cur);color:var(--acc)}"
    + "a svg,button.r svg,a ha-icon,button.r ha-icon{width:20px;height:20px;flex:none;--mdc-icon-size:20px}"
    + "a span,button.r span{flex:1;min-width:0}a em{font-style:normal;font-size:12px;font-weight:500;color:var(--dim);text-align:right;max-width:96px;line-height:1.2}"
    + ".lbl{font-size:11px;font-weight:700;letter-spacing:.08em;color:var(--dim);padding:6px 14px 2px}"
    + ".hr{height:1px;background:var(--line);margin:8px 14px;flex:none}.sp{flex:1}";
  var host = null, prevFocus = null;
  function close() {
    if (!host) return;
    var h = host; host = null;
    W.removeEventListener("keydown", onKey, true);
    h.classList.remove("in");
    setTimeout(function () { if (h.parentNode) h.parentNode.removeChild(h); }, 200);
    try { if (prevFocus && prevFocus.focus) prevFocus.focus(); } catch (e) {}
  }
  function onKey(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }
  function open(o) {
    o = o || {};
    var nav = read();
    if (!nav) return false;
    if (host) { close(); return true; }
    var H = liveHass(o.hass);
    var dark = o.dark != null ? !!o.dark : !!(H && H.themes && H.themes.darkMode);
    var fresh = Date.now() - (Number(nav.at) || 0) < FRESH_MS;
    var here = "";
    try { here = topWin().location.pathname; } catch (e) { here = W.location.pathname; }
    var row = function (href, name, ic, color, v, cur, attr) {
      return '<a href="' + esc(href) + '"' + (cur ? ' aria-current="page"' : "") + (attr || "") + ">" + icon(ic, cur ? "var(--acc)" : color) + "<span>" + esc(name) + "</span>" + (v ? "<em>" + esc(v) + "</em>" : "") + "</a>";
    };
    var home = String(nav.home || "/");
    var html = '<div class="scrim"></div><nav aria-label="House"><div class="hd"><span class="orb"><i></i></span><span><b>' + esc(nav.title || "Home") + "</b>" + "<small>" + esc(nav.sub || clock()) + "</small>" + '</span><button class="x" type="button" aria-label="Close">' + icon("mdi:close", "var(--dim)") + "</button></div>";
    (nav.tabs || []).forEach(function (t) {
      html += row(home + (t.key === "home" ? "" : "#" + t.key), t.name, t.icon, "var(--dim)", fresh ? t.hint : "", false);
    });
    html += '<div class="hr"></div><div class="lbl">APPS</div>';
    nav.apps.forEach(function (a) {
      var cur = here === a.path || here.indexOf(a.path + "/") === 0;
      var live = hint(a, H);
      html += row(a.path, a.name, a.icon || "mdi:application-outline", a.color || "var(--dim)", live !== null ? live : fresh ? a.cached : "", cur);
    });
    html += '<div class="sp"></div><div class="hr"></div><button class="r" type="button" data-ha>' + icon("mdi:home-assistant", "#41BDF5") + "<span>Home Assistant</span></button></nav>";
    host = W.document.createElement("purdy-house-drawer");
    var root = host.attachShadow({ mode: "open" });
    var pal = dark
      ? "--bg:#1c212b;--ink:#e8ecf2;--dim:#9aa5b4;--fill:rgba(255,255,255,.06);--line:rgba(255,255,255,.08);--cur:rgba(150,130,255,.18);--acc:#b3a4ff"
      : "--bg:#fff;--ink:#1d2430;--dim:#5f6b7a;--fill:#f1f3f7;--line:#e3e7ee;--cur:#ece8fd;--acc:#6b4fe0";
    root.innerHTML = "<style>" + CSS + ":host{" + pal + "}</style>" + html;
    root.querySelector(".scrim").addEventListener("click", close);
    root.querySelector(".x").addEventListener("click", close);
    root.querySelector("[data-ha]").addEventListener("click", function () { close(); if (o.onHA) o.onHA(); });
    Array.prototype.forEach.call(root.querySelectorAll("a"), function (el) {
      el.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
        e.preventDefault();
        var p = el.getAttribute("href");
        close();
        if (!el.hasAttribute("aria-current")) go(p);
      });
    });
    prevFocus = W.document.activeElement;
    W.document.body.appendChild(host);
    W.addEventListener("keydown", onKey, true);
    host.getBoundingClientRect();
    host.classList.add("in");
    /* Focus goes to the drawer, not a row: Tab reaches the rows, Esc closes,
       and nothing wears a focus ring the mouse did not ask for. */
    var nv = root.querySelector("nav");
    nv.setAttribute("tabindex", "-1");
    nv.focus({ preventScroll: true });
    return true;
  }
  W.PurdyHouseDrawer = { v: 2, home: homePath, open: open, close: close, available: function () { return !!read(); } };
})();
/* house-drawer v1 END */
