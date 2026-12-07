/* Shared top bar for the Atlas mock-ups. */
window.atlasTopbar = function (active, opts) {
  const o = Object.assign({ view: "map" }, opts);
  const A = window.ATLAS;
  const placed = A.cases.filter((c) => c.p).length;
  const items = A.cases.reduce((n, c) => n + c.cov.length, 0);
  const nav = [
    ["atlas", "Atlas", "atlas.html"],
    ["gazetteer", "Gazetteer", "gazetteer.html"],
    ["watch", "Watch desk", "atlas.html#watch", 4],
    ["briefing", "Flares", "atlas-scrub.html"],
    ["review", "Review", "#"],
  ];
  return `
  <header class="topbar">
    <a class="brand" href="index.html">
      <span class="mark">Crime<b>Web</b> · Atlas</span>
      <span class="sub">a forensic atlas of true crime coverage</span>
    </a>
    <nav class="nav" aria-label="Primary">
      ${nav.map(([k, l, h, n]) => `<a href="${h}" class="${k === active ? "on" : ""}" ${k === active ? 'aria-current="page"' : ""}>${l}${n ? `<span class="count">${n}</span>` : ""}</a>`).join("")}
    </nav>
    <div class="spacer"></div>
    <div class="viewtoggle" role="group" aria-label="View">
      <a href="atlas.html" class="${o.view === "map" ? "on" : ""}">Map</a>
      <a href="gazetteer.html" class="${o.view === "list" ? "on" : ""}">List</a>
    </div>
    <div class="survey-stamp">SURVEY <b>08 MAR 2026</b><br>${items} ITEMS · ${placed} PLACED CASES · 5 SOURCES</div>
    <div class="avatar" aria-label="Signed in as an invited editor">ED</div>
  </header>`;
};
