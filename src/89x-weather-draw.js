/* ============================================================================
 * purdy-weather-card — what it draws (v1.146.0)
 *
 * Its own icons, because a forecast drawn in one grey glyph set has to be read
 * and this one can be seen. Charts are an SVG stretched to its box with the
 * words laid over in HTML, so a phone and a desk draw the same thing at any
 * width and no label is ever squashed.
 * ==========================================================================*/

const WX_CLOUD = "M27 47a12 12 0 0 1-1.500-23.900 16 16 0 0 1 30.700-2.600A13.500 13.500 0 0 1 55 47z";
function wxGlyph(kind, night, cls) {
  const sun = (x, y, r) => `<g class="wg-sun"><circle cx="${x}" cy="${y}" r="${r}"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) =>
    `<path d="M${x} ${y - r - 4}v-${(r * 0.32).toFixed(1)}" transform="rotate(${a} ${x} ${y})"/>`).join("")}</g>`;
  const moon = (x, y, s) => `<path class="wg-moon" transform="translate(${x} ${y}) scale(${s})" d="M4-13A13.500 13.500 0 1 0 13 6 11 11 0 0 1 4-13z"/>`;
  const orb = (x, y, r) => (night ? moon(x, y, r / 11) : sun(x, y, r));
  const cl = (c) => `<path class="wg-cl ${c || ""}" d="${WX_CLOUD}"/>`;
  const drops = (n, l) => `<g class="wg-rain">${[30, 41, 52].slice(0, n).map((x) => `<path d="M${x} 52l-${l / 3} ${l}"/>`).join("")}</g>`;
  const inner = {
    clear: orb(32, 32, 13),
    partly: orb(24, 23, 10) + `<g transform="translate(4 7)">${cl()}</g>`,
    cloud: `<g transform="translate(9 -4) scale(.82)">${cl("bk")}</g><g transform="translate(-5 6)">${cl()}</g>`,
    fog: `<g transform="translate(-6 -4)">${cl()}</g><g class="wg-fog"><path d="M14 50h36M20 57h28"/></g>`,
    drizzle: `<g transform="translate(-8 -4)">${cl()}</g><g transform="translate(-8 -3)">${drops(2, 6)}</g>`,
    rain: `<g transform="translate(-8 -6)">${cl("dk")}</g><g transform="translate(-8 -5)">${drops(3, 11)}</g>`,
    snow: `<g transform="translate(-8 -6)">${cl()}</g><g class="wg-snow"><circle cx="22" cy="49" r="2.600"/><circle cx="33" cy="54" r="2.600"/><circle cx="44" cy="49" r="2.600"/></g>`,
    flurries: `<g transform="translate(-8 -6)">${cl()}</g><g class="wg-snow"><circle cx="25" cy="50" r="2.200"/><circle cx="40" cy="54" r="2.200"/></g>`,
    storm: `<g transform="translate(-8 -7)">${cl("dk")}</g><path class="wg-bolt" d="M34 38l-9 13h7l-3 10 11-14h-7l4-9z"/>`,
  }[kind];
  return `<svg class="wg ${cls || ""}" viewBox="0 0 64 64" aria-hidden="true">${inner || ""}</svg>`;
}

const WX_ART = {
  tee: '<path d="M22 14l-13 8 6 11 6-3v23h22V30l6 3 6-11-13-8c-3 5-17 5-20 0z" fill="#4CB3E8"/><path d="M22 14c3 5 17 5 20 0" fill="none" stroke="#fff" stroke-width="2" opacity=".6"/>',
  sweater: '<path d="M23 12L10 20 5 48l8 2 6-20v24h26V30l6 20 8-2-5-28-13-8c-3 5-15 5-18 0z" fill="#58B47C"/><path d="M19 49h26" stroke="#fff" stroke-width="2.500" opacity=".55"/><path d="M23 12c3 6 15 6 18 0" fill="none" stroke="#fff" stroke-width="2.500" opacity=".55"/>',
  jacket: '<path d="M23 11L10 19 5 48l8 2 6-20v24h26V30l6 20 8-2-5-29-13-8-9 6z" fill="#E08A2E"/><path d="M32 17v37" stroke="#fff" stroke-width="2" opacity=".7"/><path d="M23 11l9 6 9-6 2 8-11 5-11-5z" fill="#fff" opacity=".35"/><path d="M23 42h5M36 42h5" stroke="#fff" stroke-width="2" opacity=".6"/>',
  coat: '<path d="M23 9L9 18 4 46l9 2 5-18v29h28V30l5 18 9-2-5-28-14-9-9 5z" fill="#4D63C9"/><path d="M32 16v43" stroke="#fff" stroke-width="2" opacity=".6"/><path d="M22 9l10 6 10-6 3 10-13 5-13-5z" fill="#F4E9D8"/><g fill="#fff" opacity=".85"><circle cx="36.500" cy="31" r="1.500"/><circle cx="36.500" cy="39" r="1.500"/><circle cx="36.500" cy="47" r="1.500"/></g><path d="M4 45.500l9 2M60 45.500l-9 2" stroke="#F4E9D8" stroke-width="4"/>',
  umbrella: '<path d="M32 10v6M32 32v20a6 6 0 0 0 11 0" fill="none" stroke="#8C98AA" stroke-width="4" stroke-linecap="round"/><path d="M7 36a25 23 0 0 1 50 0c-4-5-12-5-16 0-4-5-14-5-18 0-4-5-12-5-16 0z" fill="#3E86E8"/>',
  hat: '<circle cx="32" cy="12" r="6" fill="#F4E9D8"/><path d="M13 42c0-16 8-25 19-25s19 9 19 25z" fill="#D8485B"/><rect x="9" y="39" width="46" height="13" rx="6.500" fill="#F4E9D8"/>',
  shades: '<path d="M6 26h52" stroke="#2C3648" stroke-width="4" stroke-linecap="round"/><path d="M8 27h21v7a10 10 0 0 1-21 0zM35 27h21v7a10 10 0 0 1-21 0z" fill="#2C3648"/><path d="M13 31l5 8M40 31l5 8" stroke="#fff" stroke-width="2.500" opacity=".5"/>',
  boots: '<path d="M20 10h18v26c8 4 16 4 17 14H18c0-14 2-26 2-40z" fill="#9C6B43"/><rect x="16" y="49" width="41" height="6" rx="3" fill="#2C3648"/><rect x="18" y="9" width="22" height="7" rx="3.500" fill="#F4E9D8"/>',
};
const wxArt = (k, cls) => `<svg class="wa ${cls || ""}" viewBox="0 0 64 64" aria-hidden="true">${WX_ART[k] || ""}</svg>`;

const wxPath = (p) => p.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join("");

/* One measure over a stretch of time. Returns the box, and the hours behind it
   go in the caller's store so a finger can read them back. */
/* The chance of rain, a bar a day, with the number on the likeliest. A day
   with no reading is a dash, never an empty bar. No `.pl`: there are no hours
   here for a finger to read. */
function wxOdds(m, o) {
  const D = m.days.slice(0, 10), known = D.filter((d) => d.pop != null);
  if (!known.length) return "";
  const top = known.reduce((a, d) => (d.pop > a.pop ? d : a)), mx = Math.max(60, top.pop);
  const say = D.map((d, i) => `${i ? wxDow(d.t, m.off) : "Today"} ${d.pop == null ? "no reading" : `${Math.round(d.pop)}%`}`).join(", ");
  return `<div class="pld" role="img" aria-label="Chance of rain: ${say}" style="--ph:${o.h || 150}px;--n:${D.length}"><div class="pdb">${D.map((d) => (d.pop == null ? "<span>–</span>"
    : `<span>${d === top ? `<b>${Math.round(d.pop)}%</b>` : ""}<i class="${d.pop < 5 ? "z" : ""}" style="height:${Math.max(2, (d.pop / mx) * 84).toFixed(1)}%"></i></span>`)).join("")}</div><div class="pda">${D.map((d) => `<span>${wxDow(d.t, m.off).slice(0, 1)}</span>`).join("")}</div></div>`;
}

const WX_KEYS = [["temp", "Temp"], ["rain", "Rain"], ["wind", "Wind"], ["hum", "Humidity"], ["uv", "UV"]];
function wxPlot(m, t0, t1, key, o) {
  const H = m.H.filter((x) => x.t >= t0 && x.t <= t1);
  if (H.length < 3) return "";
  const off = m.off, X = (t) => ((t - t0) / (t1 - t0)) * 100, W = 1000, HH = 300, sx = (t) => X(t) * 10;
  const every = (o && o.every) || 6;
  let body = "", tags = "", defs = "";
  const nights = [];
  m.days.forEach((d, i) => {
    if (!d.rise || !d.set) return;
    if (i === 0) nights.push([t0, d.rise]);
    nights.push([d.set, m.days[i + 1] && m.days[i + 1].rise ? m.days[i + 1].rise : d.end]);
  });
  nights.forEach(([a, b]) => {
    const l = Math.max(a, t0), r = Math.min(b, t1);
    if (r > l) body += `<rect class="nt" x="${sx(l).toFixed(1)}" y="0" width="${(sx(r) - sx(l)).toFixed(1)}" height="${HH}"/>`;
  });
  const tag = (x, y, t, c) => `<span class="tg ${c || ""}" style="left:${Math.min(96, Math.max(4, x)).toFixed(1)}%;top:${((y / HH) * 100).toFixed(1)}%">${t}</span>`;
  const id = `wg${key}${Math.round(t0)}`;
  if (key === "temp") {
    let lo = Math.min(...H.map((x) => x.lo)), hi = Math.max(...H.map((x) => x.hi));
    if (hi - lo < 16) { const c = (hi + lo) / 2; lo = c - 8; hi = c + 8; }
    const Y = (v) => 262 - ((v - lo) / (hi - lo)) * 212;
    defs = `<linearGradient id="${id}" x1="0" x2="${W}" y1="0" y2="0" gradientUnits="userSpaceOnUse">${H.filter((_, i) => i % 2 === 0).map((x) => `<stop offset="${X(x.t).toFixed(1)}%" stop-color="${wxHeat(x.T)}"/>`).join("")}</linearGradient>
      <linearGradient id="${id}m" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="${id}k"><rect width="${W}" height="${HH}" fill="url(#${id}m)"/></mask>`;
    const line = H.map((x) => [sx(x.t), Y(x.T)]);
    body += `<path d="${wxPath(line)}L${W} ${HH}L0 ${HH}Z" fill="url(#${id})" mask="url(#${id}k)" opacity=".55"/>`;
    body += `<path class="bd" d="${wxPath(H.map((x) => [sx(x.t), Y(x.hi)]))}${wxPath(H.slice().reverse().map((x) => [sx(x.t), Y(x.lo)])).replace("M", "L")}Z" fill="url(#${id})"/>`;
    body += `<path class="ln" d="${wxPath(line)}" stroke="url(#${id})"/>`;
    m.days.forEach((d) => {
      const hs = d.hs.filter((x) => x.t >= t0 && x.t <= t1);
      if (hs.length < 8) return;
      const a = hs.reduce((p, x) => (x.T > p.T ? x : p)), b = hs.reduce((p, x) => (x.T < p.T ? x : p));
      if (X(a.t) > 3 && X(a.t) < 97) tags += tag(X(a.t), Y(a.hi) - 4, `${Math.round(a.T)}°`, "up");
      if (X(b.t) > 3 && X(b.t) < 97 && Math.abs(X(a.t) - X(b.t)) > 5) tags += tag(X(b.t), Y(b.lo) + 4, `${Math.round(b.T)}°`, "dn");
    });
  } else if (key === "rain") {
    const mx = Math.max(0.08, ...H.map((x) => x.R || 0)), bw = (W / ((t1 - t0) / 3600)) * 0.72, Y = (v) => (v / mx) * 220;
    const known = H.some((x) => x.R != null), any = H.some((x) => (x.R || 0) >= 0.005);
    H.forEach((x) => {
      if (x.R == null) return;
      if (x.R < 0.004) return;
      const hh = Math.max(4, Y(x.R)), sn = (x.snow || 0) / 7 > x.R * 0.5;
      body += `<rect class="${sn ? "sb" : "rb"}" x="${(sx(x.t) + bw * 0.14).toFixed(1)}" y="${(HH - hh).toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" opacity="${(0.35 + 0.65 * Math.min(1, (x.pop == null ? 60 : x.pop) / 80)).toFixed(2)}"/>`;
    });
    const top = H.reduce((a, x) => ((x.R || 0) > (a.R || 0) ? x : a), H[0]);
    if (any && top.R >= 0.01) tags += tag(X(top.t), HH - Y(top.R) - 4, `${wxIn(top.R)}<small>/h</small>`, "up");
    /* A dry stretch has nothing to draw by the hour; the days ahead do. */
    const odds = !any && known && o && o.dry ? wxOdds(m, o) : "";
    if (odds) return odds;
    if (!any) tags += `<span class="none">${known ? "Dry" : "No reading"}</span>`;
  } else if (key === "wind") {
    const mx = Math.max(20, ...H.map((x) => Math.max(x.gust || 0, x.wind || 0))) * 1.12, Y = (v) => 270 - (v / mx) * 240, hs = H.filter((x) => x.wind != null);
    const line = hs.map((x) => [sx(x.t), Y(x.wind)]);
    body += `<path class="gs" d="${wxPath(hs.map((x) => [sx(x.t), Y(x.gust == null ? x.wind : x.gust)]))}${wxPath(line.slice().reverse()).replace("M", "L")}Z"/><path class="ln wd" d="${wxPath(line)}"/>`;
    const g = hs.reduce((a, x) => ((x.gust || 0) > (a.gust || 0) ? x : a), hs[0]);
    if (g && g.gust) tags += tag(X(g.t), Y(g.gust) - 4, `${Math.round(g.gust)}`, "up");
  } else if (key === "hum") {
    const Y = (v) => 285 - (v / 100) * 265, hs = H.filter((x) => x.hum != null), line = hs.map((x) => [sx(x.t), Y(x.hum)]);
    if (line.length) body += `<path class="hf" d="${wxPath(line)}L${line[line.length - 1][0]} ${HH}L${line[0][0]} ${HH}Z"/><path class="ln hu" d="${wxPath(line)}"/>`;
    const a = hs.reduce((p, x) => (x.hum > p.hum ? x : p), hs[0]), b = hs.reduce((p, x) => (x.hum < p.hum ? x : p), hs[0]);
    if (a) tags += tag(X(a.t), Y(a.hum) - 4, `${Math.round(a.hum)}%`, "up") + (Math.abs(X(a.t) - X(b.t)) > 6 ? tag(X(b.t), Y(b.hum) + 4, `${Math.round(b.hum)}%`, "dn") : "");
  } else {
    const hs = H.filter((x) => x.uv != null), mx = Math.max(8, ...hs.map((x) => x.uv)), bw = (W / ((t1 - t0) / 3600)) * 0.72;
    hs.forEach((x) => {
      if (x.uv < 0.1) return;
      const hh = (x.uv / mx) * 230;
      body += `<rect x="${(sx(x.t) + bw * 0.14).toFixed(1)}" y="${(HH - hh).toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" fill="${wxBand(WX_UV, x.uv)[2]}"/>`;
    });
    const a = hs.reduce((p, x) => (x.uv > p.uv ? x : p), hs[0]);
    if (a && a.uv >= 0.5) tags += tag(X(a.t), HH - (a.uv / mx) * 230 - 4, `${Math.round(a.uv)}`, "up");
    if (!hs.length) tags += '<span class="none">No reading</span>';
  }
  let ax = "", gl = "";
  H.forEach((x) => {
    const hr = wxLocal(x.t, off).getUTCHours(), px = X(x.t);
    if (hr % every || px < 2 || px > 98) return;
    ax += `<i class="${hr ? "" : "d"}" style="left:${px.toFixed(2)}%">${hr ? wxHour(x.t, off) : wxDow(x.t, off)}</i>`;
    if (hr === 0) body += `<path class="md" d="M${sx(x.t).toFixed(1)} 0V${HH}"/>`;
    const dir = key === "wind" && x.dir != null ? `<svg class="wg ar" viewBox="0 0 64 64" style="transform:rotate(${Math.round(x.dir + 180)}deg)"><path d="M32 12l13 38-13-9-13 9z"/></svg>` : "";
    gl += `<i style="left:${px.toFixed(2)}%">${key === "wind" ? dir : m.now.h && x.t === m.now.h.t && m.now.kind ? wxGlyph(m.now.kind, !m.now.day) : wxGlyph(wxKind(x.code), !x.day)}</i>`;
  });
  return `<div class="pl" data-k="${key}" data-t0="${t0}" data-t1="${t1}" style="--ph:${(o && o.h) || 150}px">
    <div class="pg">${gl}</div>
    <div class="pb"><svg viewBox="0 0 ${W} ${HH}" preserveAspectRatio="none"><defs>${defs}</defs>${body}</svg>${tags}<b class="cr" hidden></b></div>
    <div class="pa">${ax}</div><div class="rd" hidden></div></div>`;
}

function wxRead(m, x, key) {
  const when = `${wxDow(x.t, m.off)} ${wxHour(x.t, m.off)}`;
  const v = {
    temp: () => [`${Math.round(x.T)}°`, x.hi - x.lo >= 2 ? `${Math.round(x.lo)}–${Math.round(x.hi)}°` : `feels ${Math.round(x.feels)}°`],
    rain: () => [x.R == null ? "—" : wxIn(x.R), x.pop == null ? "" : `${x.pop}%`],
    wind: () => [x.wind == null ? "—" : `${Math.round(x.wind)} mph`, `${wxPt(x.dir)}${x.gust ? ` · gust ${Math.round(x.gust)}` : ""}`],
    hum: () => [x.hum == null ? "—" : `${Math.round(x.hum)}%`, x.dew == null ? "" : `dew ${Math.round(x.dew)}°`],
    uv: () => [x.uv == null ? "—" : `${x.uv.toFixed(0)}`, x.uv == null ? "" : wxBand(WX_UV, x.uv)[1]],
  }[key]();
  return `<span>${when}</span><b>${v[0]}</b><span>${v[1]}</span>`;
}

/* A ten-day row's bar: where the day sits in the stretch's whole range, with
   the faint ends reaching as far as the sources disagree. */
function wxBar(d, lo, hi) {
  const P = (v) => (((v - lo) / (hi - lo || 1)) * 100).toFixed(1), a = d.loR ? Math.min(d.loR[0], d.lo) : d.lo, b = d.hiR ? Math.max(d.hiR[1], d.hi) : d.hi;
  const stops = [0, 0.25, 0.5, 0.75, 1].map((k) => wxHeat(d.lo + (d.hi - d.lo) * k)).join(",");
  return `<span class="br"><i class="sp" style="left:${P(a)}%;right:${(100 - P(b)).toFixed(1)}%;background:linear-gradient(90deg,${stops})"></i><i style="left:${P(d.lo)}%;right:${(100 - P(d.hi)).toFixed(1)}%;background:linear-gradient(90deg,${stops})"></i></span>`;
}
const wxFlakes = (v) => (v < 0.75 ? "<1″" : `${Math.round(v)}″`);
const wxSay = (d) => (snLikely(d.sn) ? snIn(d.sn) : d.say === "amount" ? `${d.snowy ? wxFlakes(d.held ? 0 : d.snow) : wxIn(d.rain)}` : d.say === "chance" ? `${d.pop}%` : "");

/* Every source's own answer as a dot on one line, the average as the ring. */
function wxDots(d, k, cls) {
  const L = Object.entries(d.by).filter(([, v]) => v[k] != null).map(([m, v]) => [m, v[k]]);
  if (L.length < 2) return "";
  const vs = L.map((x) => x[1]), sn = k === "snow", rain = k === "rain" || sn;
  let lo = rain ? 0 : Math.min(...vs) - 1, sure = sn && snLikely(d.sn), hi = Math.max(...vs, sure ? d.sn.hi : -99) + (rain ? 0.05 : 1);
  if (!rain && hi - lo < 10) { const c = (hi + lo) / 2; lo = c - 5; hi = c + 5; }
  if (rain && hi < 0.25) hi = 0.25;
  const P = (v) => (4 + ((v - lo) / (hi - lo)) * 92).toFixed(1), avg = k === "hi" ? d.hi : k === "lo" ? d.lo : sn ? (d.snow != null ? d.snow : vs.reduce((x, y) => x + y, 0) / vs.length) : d.rain;
  const f = (v) => (sn ? `${v.toFixed(1)}″` : rain ? wxIn(v) : `${Math.round(v)}°`);
  return `<div class="dt ${sn ? "snr" : ""} ${cls || ""}"><span>${{ hi: "High", lo: "Low", rain: "Rain", snow: "Snow" }[k]}</span><em>${sure ? `<s style="left:${P(d.sn.lo)}%;right:${(100 - P(d.sn.hi)).toFixed(1)}%"></s>` : ""}${L.map(([m, v]) => `<i title="${WX_NAMES[m]} ${f(v)}" style="left:${P(v)}%;background:${sn ? "var(--wx-snow)" : rain ? "var(--wx-rain)" : wxHeat(v)}"></i>`).join("")}${sn ? "" : `<u style="left:${P(Math.min(hi, Math.max(lo, avg)))}%"></u>`}</em><b>${sure ? snIn(d.sn) : f(avg)}</b></div>`;
}
