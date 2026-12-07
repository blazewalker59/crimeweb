/* Red string: draws a sagging string between the pins of linked case files.
   Markup contract: a container [data-strings] holding elements with
   data-file="id", and a JSON list of links in [data-links] on the container:
   [{ "a": "id", "b": "id", "label": "Massachusetts", "kind": "place" }]. */
(function () {
  const NS = "http://www.w3.org/2000/svg";

  function pinPoint(el, box) {
    const r = el.getBoundingClientRect();
    return { x: r.left - box.left + r.width / 2, y: r.top - box.top + 2 };
  }

  function draw(container) {
    const links = JSON.parse(container.getAttribute("data-links") || "[]");
    let svg = container.querySelector(":scope > svg.strings");
    if (!svg) {
      svg = document.createElementNS(NS, "svg");
      svg.setAttribute("class", "strings");
      svg.setAttribute("aria-hidden", "true");
      container.prepend(svg);
    }
    const box = container.getBoundingClientRect();
    svg.setAttribute("width", String(box.width));
    svg.setAttribute("height", String(box.height));
    svg.innerHTML = "";
    container.querySelectorAll(":scope > .string-tag").forEach((n) => n.remove());

    const visible = (el) => el && el.offsetParent !== null;

    for (const link of links) {
      const a = container.querySelector(`[data-file="${link.a}"]`);
      const b = container.querySelector(`[data-file="${link.b}"]`);
      if (!visible(a) || !visible(b)) continue;
      const p = pinPoint(a, box);
      const q = pinPoint(b, box);
      const dist = Math.hypot(q.x - p.x, q.y - p.y);
      const sag = Math.min(54, 16 + dist * 0.07);
      const mx = (p.x + q.x) / 2;
      const my = (p.y + q.y) / 2 + sag;
      const d = `M${p.x},${p.y} Q${mx},${my} ${q.x},${q.y}`;

      const shadow = document.createElementNS(NS, "path");
      shadow.setAttribute("d", d);
      shadow.setAttribute("class", "string-shadow");
      shadow.setAttribute("transform", "translate(3,5)");
      svg.appendChild(shadow);

      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("class", `string string--${link.kind || "place"}`);
      path.dataset.a = link.a;
      path.dataset.b = link.b;
      svg.appendChild(path);

      if (link.label) {
        const tag = document.createElement("span");
        tag.className = `string-tag string-tag--${link.kind || "place"}`;
        tag.dataset.a = link.a;
        tag.dataset.b = link.b;
        // midpoint of the quadratic curve at t = 0.5
        const tx = 0.25 * p.x + 0.5 * mx + 0.25 * q.x;
        const ty = 0.25 * p.y + 0.5 * my + 0.25 * q.y;
        tag.style.left = `${tx}px`;
        tag.style.top = `${ty}px`;
        tag.textContent = link.label;
        container.appendChild(tag);
      }
    }
  }

  function drawAll() {
    document.querySelectorAll("[data-strings]").forEach(draw);
  }

  window.addEventListener("load", drawAll);
  window.addEventListener("resize", drawAll);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawAll);
  window.redrawStrings = drawAll;
})();
