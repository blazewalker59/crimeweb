// CrimeWeb Dispatch mock-ups — light interaction only.
// 1. A wire clock that ticks from a fixed mock "now".
// 2. Filter chips that toggle aria-pressed and filter rows by data attributes.
// 3. Number keys 1–7 jump between screens, like function keys on a terminal.

(function () {
  const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const MONTHS = [
    "JAN",
    "FEB",
    "MAR",
    "APR",
    "MAY",
    "JUN",
    "JUL",
    "AUG",
    "SEP",
    "OCT",
    "NOV",
    "DEC",
  ];
  const pad = (n) => String(n).padStart(2, "0");

  document.querySelectorAll("time[data-clock]").forEach((el) => {
    const start = new Date(el.dataset.clock);
    const t0 = Date.now();
    const tick = () => {
      const d = new Date(start.getTime() + (Date.now() - t0));
      el.dataset.short = `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())} ET`;
      el.textContent = `${DAYS[d.getDay()]} ${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    };
    tick();
    setInterval(tick, 1000);
  });

  // Filter chips: <button class="chip" data-filter="pri" data-value="urgent">
  const table = document.querySelector("[data-wire]");
  const state = {};
  function apply() {
    if (!table) return;
    table.querySelectorAll("tr[data-pri]").forEach((tr) => {
      const ok = Object.entries(state).every(
        ([k, v]) =>
          !v || v === "all" || tr.dataset[k] === v || (k === "beat" && tr.dataset.beat === "1"),
      );
      tr.hidden = !ok;
    });
  }
  document.querySelectorAll(".chip[data-filter]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const key = chip.dataset.filter;
      document
        .querySelectorAll(`.chip[data-filter="${key}"]`)
        .forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      state[key] = chip.dataset.value;
      apply();
    });
  });

  // Beat toggles: <button data-beat-toggle>
  document.querySelectorAll("[data-beat-toggle]").forEach((b) => {
    b.addEventListener("click", () => {
      const on = b.getAttribute("aria-pressed") === "true";
      b.setAttribute("aria-pressed", String(!on));
      b.querySelector("[data-label]").textContent = on ? b.dataset.off : b.dataset.on;
    });
  });

  const KEYS = {
    1: "wire.html",
    2: "docket.html",
    3: "story.html",
    4: "story.html",
    5: "beats.html",
  };
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (KEYS[e.key]) location.href = KEYS[e.key];
  });
})();
