/* CrimeWeb · The Atlas — mock-up renderer.
   Draws the survey map and time scrubber from the baked data in atlas-data.js.
   Static mock-up: no network, no backend. */
(function () {
  const A = window.ATLAS;
  const NS = "http://www.w3.org/2000/svg";
  const DAY = 86400000;
  const day = (s) => Math.floor(Date.parse(`${s}T00:00:00Z`) / DAY);
  const SRC_COLOR = { DL: "#f2c230", TT: "#4fd1c5", FH: "#a78bfa", F48: "#ff7a1a", SN: "#f472b6" };
  const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  const fmt = (s) => {
    const [y, m, d] = s.split("-");
    return `${d} ${MONTHS[+m - 1]} ${y}`;
  };
  const fmtShort = (s) => {
    const [, m, d] = s.split("-");
    return `${d} ${MONTHS[+m - 1]}`;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function heatAt(cov, t) {
    const T = day(t);
    const past = cov.filter((c) => day(c[1]) <= T);
    if (!past.length) return 0;
    const last = Math.max(...past.map((c) => day(c[1])));
    const recent = new Set(past.filter((c) => T - day(c[1]) <= 90).map((c) => c[0])).size;
    return (1 + 2 * recent) * Math.exp(-(T - last) / 90);
  }

  function haversineMi(a, b) {
    const R = 3958.8, r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /** Aggregate coverage by place at time t. */
  function placesAt(t, filter) {
    const T = day(t);
    const out = new Map();
    for (const c of A.cases) {
      if (!c.p || (filter && !filter(c))) continue;
      const cov = c.cov.filter((x) => day(x[1]) <= T);
      const prop = (c.proposed || []).filter((x) => day(x[1]) <= T);
      if (!cov.length && !prop.length) continue;
      const pl = A.places[c.p];
      const agg = out.get(c.p) || { pl, items: 0, heat: 0, cases: [], flare: 0, last: null, unconfirmed: 0 };
      agg.items += cov.length;
      agg.unconfirmed += prop.length;
      agg.heat += heatAt(c.cov, t);
      agg.cases.push(c);
      for (const conv of c.converged) {
        const d = T - day(conv);
        if (d >= 0 && d <= 45) agg.flare = Math.max(agg.flare, 1 - d / 60);
      }
      for (const x of cov) if (!agg.last || x[1] > agg.last) agg.last = x[1];
      out.set(c.p, agg);
    }
    return out;
  }

  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function contourPaths() {
    const centers = [[250, 260, 11], [640, 430, 9], [470, 150, 8], [820, 200, 7]];
    const ds = [];
    centers.forEach(([cx, cy, n], ci) => {
      for (let k = 1; k <= n; k++) {
        const base = 18 * k + 6;
        let d = "";
        for (let i = 0; i <= 72; i++) {
          const th = (i / 72) * Math.PI * 2;
          const r = base * (1 + 0.11 * Math.sin(3 * th + k * 0.7 + ci) + 0.06 * Math.sin(5 * th + k * 1.3) + 0.04 * Math.cos(2 * th + ci));
          d += `${i ? "L" : "M"}${(cx + r * Math.cos(th) * 1.35).toFixed(1)},${(cy + r * Math.sin(th)).toFixed(1)}`;
        }
        ds.push(d + "Z");
      }
    });
    return ds;
  }

  function tagShape(g, x, y, text, opts) {
    const o = Object.assign({ k: 1, tone: "bone", dir: 1 }, opts);
    const fs = 9.2 * o.k;
    const w = text.length * fs * 0.6 + 16 * o.k;
    const h = 15 * o.k;
    const gx = x + 10 * o.k * o.dir;
    const tg = el("g", { class: "tag-g" }, g);
    el("line", { x1: x, y1: y, x2: gx, y2: y - h * 0.9, stroke: o.tone === "red" ? "#ff3b30" : "#cfc3a6", "stroke-width": 0.7 * o.k, opacity: 0.7 }, tg);
    const tx = o.dir > 0 ? gx : gx - w;
    const ty = y - h * 0.9 - h / 2;
    const notch = 6 * o.k;
    const pts = o.dir > 0
      ? `${tx},${ty + h / 2} ${tx + notch},${ty} ${tx + w},${ty} ${tx + w},${ty + h} ${tx + notch},${ty + h}`
      : `${tx},${ty} ${tx + w - notch},${ty} ${tx + w},${ty + h / 2} ${tx + w - notch},${ty + h} ${tx},${ty + h}`;
    const fill = o.tone === "red" ? "#ff3b30" : o.tone === "amber" ? "#ffb020" : o.tone === "ghost" ? "#18212c" : "#e9dfc7";
    const ink = o.tone === "red" ? "#fff" : o.tone === "ghost" ? "#cfc3a6" : "#231d12";
    el("polygon", { points: pts, fill, opacity: 0.96 }, tg);
    el("circle", { cx: o.dir > 0 ? tx + notch + 1.5 * o.k : tx + w - notch - 1.5 * o.k, cy: ty + h / 2, r: 1.6 * o.k, fill: "#06080b" }, tg);
    const t = el("text", { x: o.dir > 0 ? tx + notch + 5 * o.k : tx + 5 * o.k, y: ty + h / 2 + fs * 0.36, fill: ink, "font-size": fs, "font-family": "American Typewriter, Courier New, monospace" }, tg);
    t.textContent = text;
    return tg;
  }

  /**
   * renderMap(container, opts)
   *  t: YYYY-MM-DD        view: [x0,y0,x1,y1]       mode: "heat" | "climate"
   *  labels: number | string[]   focus: state abbr   trail: case id   you: place key
   *  filter: fn(case)     grid: bool                 ring: {place, miles}
   */
  function renderMap(container, opts) {
    const o = Object.assign({ t: A.NOW, view: [0, 0, 975, 610], mode: "heat", labels: 8, grid: true, flares: true }, opts);
    const [vx0, vy0, vx1, vy1] = o.view;
    const k = o.k || (vx1 - vx0) / 975;
    const svg = el("svg", { viewBox: `${vx0} ${vy0} ${vx1 - vx0} ${vy1 - vy0}`, class: "map-svg", role: "img", "aria-label": o.aria || "Map of the United States with true crime cases pinned by place" });
    container.appendChild(svg);

    const defs = el("defs", {}, svg);
    const glow = el("filter", { id: "glow", x: "-100%", y: "-100%", width: "300%", height: "300%" }, defs);
    el("feGaussianBlur", { stdDeviation: 3.2 * k }, glow);
    const glowS = el("filter", { id: "glowS", x: "-100%", y: "-100%", width: "300%", height: "300%" }, defs);
    el("feGaussianBlur", { stdDeviation: 1.2 * k }, glowS);
    const hatch = el("pattern", { id: "hatch", width: 5 * k, height: 5 * k, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 5 * k, stroke: "#1f2a36", "stroke-width": 1.1 * k }, hatch);
    const rg = el("radialGradient", { id: "heatG" }, defs);
    el("stop", { offset: "0%", "stop-color": "#ffd27a", "stop-opacity": 0.95 }, rg);
    el("stop", { offset: "45%", "stop-color": "#ff9a1a", "stop-opacity": 0.45 }, rg);
    el("stop", { offset: "100%", "stop-color": "#ff7a1a", "stop-opacity": 0 }, rg);
    const clip = el("clipPath", { id: "land" }, defs);
    el("path", { d: A.nation }, clip);
    const mk = el("marker", { id: "arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: "auto-start-reverse" }, defs);
    el("path", { d: "M0,0 L10,5 L0,10 z", fill: "#ff3b30" }, mk);

    // Grid reference (A–L × 1–8), like a survey sheet
    if (o.grid) {
      const gg = el("g", { opacity: 0.9 }, svg);
      for (let i = 0; i <= 12; i++) el("line", { x1: (975 / 12) * i, y1: -20, x2: (975 / 12) * i, y2: 640, stroke: "#101820", "stroke-width": 0.6 * k }, gg);
      for (let j = 0; j <= 8; j++) el("line", { x1: -20, y1: (610 / 8) * j, x2: 1000, y2: (610 / 8) * j, stroke: "#101820", "stroke-width": 0.6 * k }, gg);
      for (let i = 0; i < 12; i++) {
        const t = el("text", { x: (975 / 12) * (i + 0.5), y: vy0 + 11 * k, "font-size": 8 * k, fill: "#2b3846", "text-anchor": "middle", "font-family": "SF Mono, Menlo, monospace" }, gg);
        t.textContent = "ABCDEFGHIJKL"[i];
      }
      for (let j = 0; j < 8; j++) {
        const t = el("text", { x: vx0 + 6 * k, y: (610 / 8) * (j + 0.5), "font-size": 8 * k, fill: "#2b3846", "font-family": "SF Mono, Menlo, monospace" }, gg);
        t.textContent = String(j + 1);
      }
    }

    // States
    const climate = Object.fromEntries(A.climate.map((c) => [c.st, c]));
    const sg = el("g", {}, svg);
    for (const s of A.states) {
      const c = climate[s.abbr];
      let fill = "#0d141b";
      if (o.mode === "climate") {
        if (!c.items) fill = "url(#hatch)";
        else {
          const v = Math.min(1, Math.log2(1 + c.index) / Math.log2(13));
          fill = `rgba(255,${Math.round(176 - v * 90)},32,${(0.08 + v * 0.55).toFixed(2)})`;
        }
      } else if (!c.items) fill = "url(#hatch)";
      const dim = o.focus && s.abbr !== o.focus;
      const p = el("path", { d: s.d, fill, stroke: "none", opacity: dim ? 0.45 : 1 }, sg);
      const ti = el("title", {}, p);
      ti.textContent = `${s.name}: ${c.items} items, ${c.cases} cases`;
    }
    // Contours inside the land
    const cg = el("g", { "clip-path": "url(#land)", opacity: o.mode === "climate" ? 0.45 : 1 }, svg);
    contourPaths().forEach((d, i) => el("path", { d, fill: "none", stroke: i % 5 === 0 ? "#1a4440" : "#12302e", "stroke-width": (i % 5 === 0 ? 0.9 : 0.55) * k }, cg));
    el("path", { d: A.borders, fill: "none", stroke: "#2b3846", "stroke-width": 0.6 * k, "stroke-dasharray": `${2 * k} ${1.5 * k}` }, svg);
    el("path", { d: A.nation, fill: "none", stroke: "#4a5a6a", "stroke-width": 1.1 * k }, svg);
    el("path", { d: A.nation, fill: "none", stroke: "#4a5a6a", "stroke-width": 0.4 * k, transform: `translate(${2.5 * k},${2.5 * k})`, opacity: 0.4 }, svg);
    if (o.focus) {
      const s = A.states.find((x) => x.abbr === o.focus);
      el("path", { d: s.d, fill: "none", stroke: "#e9dfc7", "stroke-width": 1.4 * k }, svg);
    }

    // Proximity ring
    if (o.ring) {
      const pl = A.places[o.ring.place];
      // Local miles-per-unit, measured against nearby gazetteer places
      const ratios = Object.values(A.places)
        .filter((q) => q.lat && q.key !== pl.key)
        .map((q) => ({ mi: haversineMi(pl, q), px: Math.hypot(q.x - pl.x, q.y - pl.y) }))
        .filter((q) => q.mi < 700 && q.px > 0)
        .map((q) => q.mi / q.px)
        .sort((a, b) => a - b);
      const r = o.ring.miles / (ratios[Math.floor(ratios.length / 2)] || 3.95);
      el("circle", { cx: pl.x, cy: pl.y, r, fill: "rgba(79,209,197,.05)", stroke: "#4fd1c5", "stroke-width": 0.8 * k, "stroke-dasharray": `${4 * k} ${3 * k}` }, svg);
      const t = el("text", { x: pl.x + r * 0.72, y: pl.y - r * 0.72, fill: "#4fd1c5", "font-size": 8.5 * k, "font-family": "SF Mono, Menlo, monospace" }, svg);
      t.textContent = `${o.ring.miles} MI`;
    }

    // Pins
    const agg = [...placesAt(o.t, o.filter).values()].sort((a, b) => a.heat - b.heat);
    const pg = el("g", {}, svg);
    for (const a of agg) {
      const { x, y } = a.pl;
      const r = (2.2 + Math.sqrt(a.items || 0.5) * 1.9) * Math.max(k, 0.45);
      const hot = Math.min(1, a.heat / 4);
      const approx = a.pl.precision !== "city";
      const dim = o.focus && a.pl.st !== o.focus;
      const g = el("g", { opacity: o.pinOpacity != null ? o.pinOpacity : dim ? 0.35 : 1 }, pg);
      if (hot > 0.04) el("circle", { cx: x, cy: y, r: r * (1.6 + hot * 3.2), fill: "url(#heatG)", opacity: 0.25 + hot * 0.75 }, g);
      if (o.flares && a.flare > 0) {
        el("circle", { cx: x, cy: y, r: r * 2.6, fill: "none", stroke: "#ff3b30", "stroke-width": 1.4 * k, opacity: a.flare }, g);
        el("circle", { cx: x, cy: y, r: r * 4.2, fill: "none", stroke: "#ff3b30", "stroke-width": 0.8 * k, opacity: a.flare * 0.55 }, g);
        el("circle", { cx: x, cy: y, r: r * 6, fill: "none", stroke: "#ff3b30", "stroke-width": 0.5 * k, opacity: a.flare * 0.3, class: "pulse" }, g);
      }
      const cold = hot <= 0.04;
      const fill = a.items === 0 ? "none" : cold ? "#8f8770" : `rgb(255,${Math.round(150 + hot * 60)},${Math.round(40 + hot * 80)})`;
      const pin = el("circle", {
        cx: x, cy: y, r, fill: approx ? "rgba(79,209,197,.08)" : fill,
        stroke: approx ? "#4fd1c5" : a.items === 0 ? "#cfc3a6" : "#06080b",
        "stroke-width": (approx ? 1 : 0.8) * Math.max(k, 0.5),
        "stroke-dasharray": approx || a.items === 0 ? `${2 * k} ${1.6 * k}` : "none",
        tabindex: 0,
      }, g);
      if (approx) el("circle", { cx: x, cy: y, r: 1.3 * k, fill: "#4fd1c5" }, g);
      const ti = el("title", {}, pin);
      ti.textContent = `${a.pl.label}, ${a.pl.st}: ${a.cases.length} cases, ${a.items} items${approx ? " (approximate place)" : ""}`;
    }

    // Labels
    const labelKeys = Array.isArray(o.labels)
      ? o.labels
      : agg.slice().sort((a, b) => b.items + b.heat * 2 - (a.items + a.heat * 2)).slice(0, o.labels).map((a) => a.pl.key);
    const lg = el("g", {}, svg);
    for (const key of labelKeys) {
      const a = agg.find((x) => x.pl.key === key);
      const pl = A.places[key];
      if (!pl) continue;
      const txt = (o.labelText && o.labelText(pl, a)) || (pl.precision === "city" ? `${pl.label.toUpperCase()}, ${pl.st} · ${a ? a.items : 0}` : `${pl.label.toUpperCase()} ≈ · ${a ? a.items : 0}`);
      const dir = (o.labelDir && o.labelDir[key]) || (pl.x > (vx0 + vx1) / 2 + (vx1 - vx0) * 0.25 ? -1 : 1);
      tagShape(lg, pl.x, pl.y, txt, { k: o.labelK || Math.max(k, 0.42), tone: a && a.flare > 0 ? "red" : key === o.highlight ? "amber" : "bone", dir });
    }

    // Trail
    if (o.trail) {
      const c = A.cases.find((x) => x.id === o.trail);
      const stops = c.trail.map(([p, role, note]) => ({ pl: A.places[p], role, note }));
      const tg = el("g", {}, svg);
      for (let i = 1; i < stops.length; i++) {
        const a = stops[i - 1].pl, b = stops[i].pl;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const bend = Math.min(80, len * 0.22) * (i % 2 ? 1 : -1);
        const cx = mx - (dy / len) * bend, cy = my + (dx / len) * bend;
        el("path", { d: `M${a.x},${a.y} Q${cx},${cy} ${b.x},${b.y}`, fill: "none", stroke: "#ff3b30", "stroke-width": 3.5 * k, opacity: 0.18, filter: "url(#glowS)" }, tg);
        el("path", { d: `M${a.x},${a.y} Q${cx},${cy} ${b.x},${b.y}`, fill: "none", stroke: "#ff3b30", "stroke-width": 1.3 * k, "stroke-dasharray": `${5 * k} ${3 * k}`, "marker-end": "url(#arrow)" }, tg);
        if (a.lat && b.lat) {
          const mi = Math.round(haversineMi(a, b));
          const qx = 0.25 * a.x + 0.5 * cx + 0.25 * b.x, qy = 0.25 * a.y + 0.5 * cy + 0.25 * b.y;
          const t = el("text", { x: qx, y: qy - 4 * k, fill: "#ff8a80", "font-size": 8.5 * k, "text-anchor": "middle", "font-family": "SF Mono, Menlo, monospace" }, tg);
          t.textContent = `${mi.toLocaleString()} MI`;
        }
      }
      stops.forEach((s, i) => {
        el("circle", { cx: s.pl.x, cy: s.pl.y, r: 9 * k, fill: "#06080b", stroke: "#ff3b30", "stroke-width": 1.4 * k }, tg);
        const t = el("text", { x: s.pl.x, y: s.pl.y + 3.4 * k, fill: "#fff", "font-size": 9.5 * k, "font-weight": 700, "text-anchor": "middle", "font-family": "SF Mono, Menlo, monospace" }, tg);
        t.textContent = "ABCDEFG"[i];
        if (o.trailLabels !== false) {
          const lab = `${"ABCDEFG"[i]} · ${s.pl.label.toUpperCase()}, ${s.pl.st} · ${s.role.toUpperCase()}`;
          tagShape(tg, s.pl.x + 6 * k, s.pl.y - 4 * k, lab, { k: k * 1.05, tone: i === 0 ? "red" : "bone", dir: s.pl.x > (vx0 + vx1) / 2 ? -1 : 1 });
        }
      });
    }

    // You-are-here
    if (o.you) {
      const pl = A.places[o.you];
      el("circle", { cx: pl.x, cy: pl.y, r: 10 * k, fill: "rgba(79,209,197,.15)", stroke: "#4fd1c5", "stroke-width": 0.8 * k }, svg);
      el("circle", { cx: pl.x, cy: pl.y, r: 3.2 * k, fill: "#4fd1c5", stroke: "#06080b", "stroke-width": 1 * k }, svg);
      el("path", { d: `M${pl.x - 16 * k},${pl.y}H${pl.x - 11 * k}M${pl.x + 11 * k},${pl.y}H${pl.x + 16 * k}M${pl.x},${pl.y - 16 * k}V${pl.y - 11 * k}M${pl.x},${pl.y + 11 * k}V${pl.y + 16 * k}`, stroke: "#4fd1c5", "stroke-width": 1 * k }, svg);
    }
    return { svg, agg };
  }

  /** Time scrubber: monthly coverage histogram, convergence ticks, playhead and decay window. */
  function renderScrub(container, opts) {
    const o = Object.assign({ t: A.NOW, playing: false }, opts);
    const W = 760, H = 92, pad = 4;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", height: "100%", preserveAspectRatio: "none", role: "img", "aria-label": "Coverage per month, May 2024 to March 2026" });
    container.appendChild(svg);
    const ms = A.months;
    const t0 = day(`${ms[0].m}-01`), t1 = day(A.NOW) + 6;
    const X = (d) => pad + ((day(d) - t0) / (t1 - t0)) * (W - pad * 2);
    const max = Math.max(...ms.map((m) => m.n));
    const base = 64;
    const T = day(o.t);
    // decay window
    const wx0 = X(new Date((T - 90) * DAY).toISOString().slice(0, 10)), wx1 = X(o.t);
    el("rect", { x: wx0, y: 2, width: wx1 - wx0, height: base - 2, fill: "rgba(255,176,32,.07)" }, svg);
    el("path", { d: `M${wx0},8V2H${wx1}V8`, fill: "none", stroke: "#ffb020", "stroke-width": 0.8, opacity: 0.7 }, svg);
    const wt = el("text", { x: (wx0 + wx1) / 2, y: 13, "font-size": 7, fill: "#ffb020", "text-anchor": "middle", "font-family": "SF Mono, Menlo, monospace", opacity: 0.85 }, svg);
    wt.textContent = "90-DAY DECAY WINDOW";
    // weekly bars from raw coverage
    const weeks = new Map();
    for (const c of A.cases) for (const x of c.cov) {
      const w = Math.floor((day(x[1]) - t0) / 7);
      weeks.set(w, (weeks.get(w) || 0) + 1);
    }
    const wmax = Math.max(...weeks.values());
    const bw = ((W - pad * 2) / ((t1 - t0) / 7)) * 0.72;
    for (const [w, n] of weeks) {
      const x = pad + ((w * 7) / (t1 - t0)) * (W - pad * 2);
      const past = t0 + w * 7 <= T;
      const h = (n / wmax) * (base - 22);
      el("rect", { x, y: base - h, width: bw, height: h, fill: past ? "#cfc3a6" : "#2b3846", opacity: past ? 0.75 : 1 }, svg);
    }
    // convergence ticks
    for (const c of A.cases) for (const cv of c.converged) {
      const x = X(cv);
      const past = day(cv) <= T;
      el("path", { d: `M${x},${base + 3}l3.2,6h-6.4z`, fill: past ? "#ff3b30" : "#7a1d18" }, svg);
    }
    el("line", { x1: pad, y1: base + 0.5, x2: W - pad, y2: base + 0.5, stroke: "#2b3846" }, svg);
    // month ticks
    ms.forEach((m, i) => {
      const x = X(`${m.m}-01`);
      el("line", { x1: x, y1: base, x2: x, y2: base + (m.m.endsWith("-01") ? 22 : 13), stroke: "#2b3846", "stroke-width": m.m.endsWith("-01") ? 1 : 0.5 }, svg);
      if (i % 2 === 0 || m.m.endsWith("-01")) {
        const tx = el("text", { x: x + 2.5, y: base + 20, "font-size": 7, fill: m.m.endsWith("-01") ? "#cfc3a6" : "#56626f", "font-family": "SF Mono, Menlo, monospace" }, svg);
        tx.textContent = m.m.endsWith("-01") ? m.m.slice(0, 4) : MONTHS[+m.m.slice(5) - 1];
      }
    });
    // playhead
    const px = X(o.t);
    el("line", { x1: px, y1: 0, x2: px, y2: H, stroke: "#ffb020", "stroke-width": 1.4 }, svg);
    el("path", { d: `M${px - 5},0h10l-5,6z`, fill: "#ffb020" }, svg);
    if (o.t !== A.NOW) {
      const nx = X(A.NOW);
      el("line", { x1: nx, y1: 0, x2: nx, y2: base, stroke: "#56626f", "stroke-width": 0.8, "stroke-dasharray": "2 2" }, svg);
    }
    return svg;
  }

  function nearest(placeKey, n, maxMi) {
    const from = A.places[placeKey];
    const rows = [];
    for (const c of A.cases) {
      if (!c.p) continue;
      const pl = A.places[c.p];
      if (!pl.lat || c.p === placeKey) continue;
      const mi = haversineMi(from, pl);
      if (mi <= maxMi) rows.push({ c, pl, mi });
    }
    return rows.sort((a, b) => a.mi - b.mi).slice(0, n);
  }

  window.AtlasUI = { renderMap, renderScrub, placesAt, heatAt, haversineMi, nearest, fmt, fmtShort, esc, SRC_COLOR, day };
})();
