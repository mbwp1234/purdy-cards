/* ============================================================================
 * purdy-weather-card — the radar (v1.146.0)
 *
 * A small map of its own: the US Geological Survey's map (public domain, no key) under the National Weather
 * Service's own mosaic, thirteen frames over the last two hours. Pictures are
 * fetched for the view on screen, so a drag moves what is there and the new
 * ground fills in when the finger lifts.
 * ==========================================================================*/

const WX_NWS_WMS = "https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?service=WMS&version=1.3.0&request=GetMap&layers=conus_bref_qcd&styles=&format=image/png&transparent=true&crs=EPSG:3857";
const WX_FRAMES = 13;
const WX_R = 20037508.342789;
const wxMx = (lon, z) => ((lon + 180) / 360) * 256 * 2 ** z;
const wxMy = (lat, z) => { const s = Math.sin((lat * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };
const wxLatLon = (x, y, z) => { const n = 256 * 2 ** z, a = Math.PI * (1 - (2 * y) / n); return [(Math.atan(Math.sinh(a)) * 180) / Math.PI, (x / n) * 360 - 180]; };

Object.assign(PurdyWeatherCard.prototype, {
  _pRadar() {
    return `<div class="map" aria-label="Radar map"></div>
      <div class="zm"><button type="button" data-z="1" aria-label="Zoom in">${wxIco("plus")}</button><button type="button" data-z="-1" aria-label="Zoom out">${wxIco("minus")}</button><button type="button" data-z="0" aria-label="Back to the place">${wxIco("pin")}</button></div>
      <div class="rb2"><button type="button" class="go" aria-label="Play">${wxIco("play")}</button><input type="range" min="0" max="${WX_FRAMES - 1}" value="${WX_FRAMES - 1}" aria-label="Time"><b></b><i class="lg"></i><span class="lgt"><span>Light</span><span>Moderate</span><span>Heavy</span></span></div>
      <span class="att">USGS · NWS</span>`;
  },

  _radar(F) {
    const R = this.shadowRoot, box = R.querySelector(".map");
    if (!box) return;
    this._pause();
    const M = (this._map = { box, z: this._mz || 7, lat: F.p.lat, lon: F.p.lon, p: F.p, dx: 0, dy: 0, f: WX_FRAMES - 1, dark: this._dark(), imgs: [] });
    const end = Math.floor((Date.now() - 4 * 60000) / 600000) * 600000;
    M.times = Array.from({ length: WX_FRAMES }, (_, i) => end - (WX_FRAMES - 1 - i) * 600000);
    this._mapDraw();
    const zoom = (d) => { M.z = d ? Math.max(4, Math.min(10, M.z + d)) : 7; if (!d) { M.lat = M.p.lat; M.lon = M.p.lon; } this._mz = M.z; this._mapDraw(); };
    R.querySelectorAll("[data-z]").forEach((b) => b.addEventListener("click", () => zoom(Number(b.dataset.z))));
    R.querySelector(".rb2 .go").addEventListener("click", () => (M.timer ? this._pause() : this._play()));
    R.querySelector(".rb2 input").addEventListener("input", (e) => { this._pause(); this._frame(Number(e.target.value)); });
    const pts = new Map();
    let gap = 0;
    const settle = () => {
      const cx = wxMx(M.lon, M.z) - M.dx, cy = wxMy(M.lat, M.z) - M.dy;
      [M.lat, M.lon] = wxLatLon(cx, cy, M.z);
      this._mapDraw();
    };
    box.addEventListener("pointerdown", (e) => { if (!pts.size) follow(1); pts.set(e.pointerId, [e.clientX, e.clientY]); box.classList.add("drag"); gap = 0; });
    const move = (e) => {
      const o = pts.get(e.pointerId);
      if (!o) return;
      const n = [e.clientX, e.clientY];
      pts.set(e.pointerId, n);
      if (pts.size === 1) { M.dx += n[0] - o[0]; M.dy += n[1] - o[1]; this._mapMove(1); }
      else {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (!gap) gap = d;
        this._mapMove(M.scale = d / gap);
      }
    };
    const up = (e) => {
      if (!pts.delete(e.pointerId) || pts.size) return;
      follow(0);
      box.classList.remove("drag");
      const s = M.scale || 1;
      M.scale = 1;
      if (M.dx || M.dy) settle();
      if (s > 1.35) zoom(s > 2.8 ? 2 : 1); else if (s < 0.74) zoom(s < 0.36 ? -2 : -1); else if (s !== 1) this._mapMove(1);
    };
    /* A finger that slides off the map still ends its drag. */
    const follow = (on) => [["pointermove", move], ["pointerup", up], ["pointercancel", up]].forEach(([k, f]) => window[on ? "addEventListener" : "removeEventListener"](k, f));
    let wt = 0;
    box.addEventListener("wheel", (e) => { e.preventDefault(); if (Date.now() - wt < 260 || Math.abs(e.deltaY) < 4) return; wt = Date.now(); zoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  },

  _mapMove(s) {
    const M = this._map;
    M.box.firstElementChild.style.transform = `translate(${M.dx}px,${M.dy}px) scale(${s || 1})`;
  },

  _mapDraw() {
    const M = this._map, r = M.box.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height), n = 2 ** M.z;
    if (!w || !h) return;
    M.dx = M.dy = 0;
    const pl = parseFloat(getComputedStyle(this.shadowRoot.querySelector(".w")).paddingLeft) - 16;
    const x0 = wxMx(M.lon, M.z) - (w + Math.max(0, pl)) / 2, y0 = wxMy(M.lat, M.z) - h / 2;
    let t = "";
    for (let x = Math.floor(x0 / 256); x * 256 < x0 + w; x += 1) for (let y = Math.max(0, Math.floor(y0 / 256)); y * 256 < y0 + h && y < n; y += 1) t += `<img class="ti" alt="" draggable="false" src="https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/${M.z}/${y}/${((x % n) + n) % n}"@2x" : ""}.png" style="left:${(x * 256 - x0).toFixed(1)}px;top:${(y * 256 - y0).toFixed(1)}px;width:256px;height:256px">`;
    const m = (WX_R * 2) / (256 * n), bb = [x0 * m - WX_R, WX_R - (y0 + h) * m, (x0 + w) * m - WX_R, WX_R - y0 * m].map((v) => v.toFixed(0)).join(",");
    const url = (ms) => `${WX_NWS_WMS}&width=${w}&height=${h}&bbox=${bb}&time=${new Date(ms).toISOString().slice(0, 19)}Z`;
    M.box.innerHTML = `<div style="position:absolute;inset:0;transform-origin:${w / 2}px ${h / 2}px">${t}${M.times.map((ms) => `<img class="ra" alt="" draggable="false" data-src="${url(ms)}" style="inset:0;width:${w}px;height:${h}px">`).join("")}<b class="pinp" style="left:${(wxMx(M.p.lon, M.z) - x0).toFixed(1)}px;top:${(wxMy(M.p.lat, M.z) - y0).toFixed(1)}px"></b></div>`;
    M.imgs = [...M.box.querySelectorAll(".ra")];
    this._frame(M.f);
    if (M.timer) this._fill();
  },

  _need(i) { const M = this._map, g = M && M.imgs[i]; if (g && !g.src) { g.onload = () => { g._ok = true; if (this._map === M && M.f === i && M.imgs[i] === g) this._frame(i); }; g.onerror = () => { g._bad = true; }; g.src = g.dataset.src; } return g; },
  _fill() { for (let i = 0; i < WX_FRAMES; i += 1) this._need(i); },

  _frame(i) {
    const M = this._map, g = this._need(i), R = this.shadowRoot;
    if (!M) return;
    M.f = i;
    if (!g) return;
    if (g._ok) M.imgs.forEach((x, k) => x.classList.toggle("on", k === i));
    const s = R.querySelector(".rb2 input"), b = R.querySelector(".rb2 b");
    if (!s || !b) return;
    s.value = i;
    b.textContent = new Date(M.times[i]).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  },

  _play() {
    const M = this._map, b = this.shadowRoot.querySelector(".rb2 .go");
    this._fill();
    b.innerHTML = wxIco("pause"); b.setAttribute("aria-label", "Pause");
    let hold = 0;
    M.timer = setInterval(() => {
      if (hold > 0) { hold -= 1; return; }
      let n = (M.f + 1) % WX_FRAMES, k = 0;
      while (M.imgs[n] && M.imgs[n]._bad && k < WX_FRAMES) { n = (n + 1) % WX_FRAMES; k += 1; }
      if (!M.imgs[n] || !M.imgs[n]._ok) return;
      this._frame(n);
      if (n === WX_FRAMES - 1) hold = 3;
    }, 380);
  },
  _pause() {
    const M = this._map;
    if (!M || !M.timer) return;
    clearInterval(M.timer); M.timer = null;
    const b = this.shadowRoot && this.shadowRoot.querySelector(".rb2 .go");
    if (b) { b.innerHTML = wxIco("play"); b.setAttribute("aria-label", "Play"); }
  },
  _stopRadar() { this._pause(); this._map = null; },
});
