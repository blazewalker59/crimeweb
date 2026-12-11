/**
 * CrimeWeb's icons: two crossed strips of red crime-scene tape on deep black.
 *
 * Two drawings, one geometry:
 *   - small (favicon.svg, 16–48px): bold diagonal hatching on the tape, no
 *     text, so it stays crisp in a browser tab;
 *   - large (180px and up): "CRIMEWEB" printed on the top strip, text-like
 *     hatching on the one beneath.
 *
 * Writes the SVG sources (public/favicon.svg, scripts/icons/crimeweb-icon.svg)
 * and renders every raster from them: favicon.ico (16/32/48), icon-32.png,
 * apple-touch-icon.png (180), icon-192.png, icon-512.png and
 * icon-maskable-512.png (art inside the 80% safe zone). The rasters are
 * committed; re-run only when the mark changes. Needs Playwright's Chromium,
 * which is not a dependency. Point PLAYWRIGHT at an install of it (and
 * CHROMIUM at a browser binary if its own is missing):
 *
 *   PLAYWRIGHT=/path/to/node_modules/playwright/index.mjs node scripts/icons/make-icons.mjs
 *
 * The header's mark (BrandMark in src/components/broadcast.tsx) draws the
 * small geometry inline; keep the two in step.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RED = "#e10600";
const RED_UNDER = "#a30400";
const BLACK = "#0a0a0a";

/** Diagonal stripes along a strip, in the strip's own frame (x along, y across). */
function hatch(length, h, { every, width, slant, from = -length / 2, to = length / 2 }) {
  const out = [];
  for (let x = from; x < to; x += every) {
    out.push(`<path d="M${x} ${-h / 2}h${width}l${-slant} ${h}h${-width}z"/>`);
  }
  return out.join("");
}

/**
 * The small mark on a 32-unit grid. `bg`: draw the black tile; `rx` rounds it.
 */
export function smallSvg({ bg = true, rx = 7 } = {}) {
  // 45° strips and stripes that run square to the pixel grid stay crisp at 16px.
  const h = 10;
  const len = 52;
  const strip = (angle, fill) => `
  <g transform="translate(16 16) rotate(${angle})">
    <rect x="${-len / 2}" y="${-h / 2 - 1.5}" width="${len}" height="${h + 3}" fill="${BLACK}"/>
    <rect x="${-len / 2}" y="${-h / 2}" width="${len}" height="${h}" fill="${fill}"/>
    <g fill="${BLACK}">${hatch(len, h - 3.6, { every: 9, width: 3.4, slant: h - 3.6, from: -len / 2 + 3.5 })}</g>
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <!-- CrimeWeb: crossed crime-scene tape (scripts/icons/make-icons.mjs). -->
  ${bg ? `<rect width="32" height="32" rx="${rx}" fill="${BLACK}"/>` : ""}
  <clipPath id="c"><rect width="32" height="32" rx="${bg ? rx : 0}"/></clipPath>
  <g clip-path="url(#c)">${strip(45, "#c40500")}${strip(-45, RED)}
  </g>
</svg>
`;
}

/**
 * The large mark on a 512-unit grid. `scale` shrinks the art about the centre
 * (the maskable icon keeps it inside the safe zone); the tape still runs off
 * every edge.
 */
export function largeSvg({ scale = 1, rx = 0 } = {}) {
  const h = 132;
  const len = 1000;
  const edge = (y) => `<rect x="${-len / 2}" y="${y}" width="${len}" height="5" fill="${BLACK}"/>`;
  const under = `
  <g transform="rotate(32)">
    <rect x="${-len / 2}" y="${-h / 2 - 8}" width="${len}" height="${h + 16}" fill="${BLACK}"/>
    <rect x="${-len / 2}" y="${-h / 2}" width="${len}" height="${h}" fill="${RED_UNDER}"/>
    ${edge(-h / 2 + 12)}${edge(h / 2 - 17)}
    <g fill="${BLACK}" opacity="0.92">${textBlocks(len, 34)}</g>
  </g>`;
  const top = `
  <g transform="rotate(-32)">
    <rect x="${-len / 2}" y="${-h / 2 - 10}" width="${len}" height="${h + 20}" fill="${BLACK}" filter="url(#s)"/>
    <rect x="${-len / 2}" y="${-h / 2}" width="${len}" height="${h}" fill="${RED}"/>
    <rect x="${-len / 2}" y="${-h / 2}" width="${len}" height="${h}" fill="url(#sheen)"/>
    ${edge(-h / 2 + 12)}${edge(h / 2 - 17)}
    <g fill="${BLACK}" font-family="Barlow Condensed" font-weight="600" font-size="74" letter-spacing="7" text-anchor="middle">
      <text x="0" y="26">CRIMEWEB</text>
      <text x="-380" y="26">CRIMEWEB</text>
      <text x="380" y="26">CRIMEWEB</text>
    </g>
    <g fill="${BLACK}">
      <rect x="-200" y="-9" width="16" height="16"/><rect x="184" y="-9" width="16" height="16"/>
    </g>
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <!--
    CrimeWeb: crossed crime-scene tape (scripts/icons/make-icons.mjs).
    The text is Barlow Condensed 600; the script rasterizes this file with the
    font loaded, so the PNGs do not depend on the viewer's fonts.
  -->
  <defs>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.6">
      <stop offset="0" stop-color="${RED}" stop-opacity="0.32"/>
      <stop offset="1" stop-color="${RED}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.14"/>
      <stop offset="0.45" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.12"/>
    </linearGradient>
    <filter id="s" x="-10%" y="-50%" width="120%" height="200%">
      <feGaussianBlur stdDeviation="9"/>
    </filter>
    <clipPath id="c"><rect width="512" height="512" rx="${rx}"/></clipPath>
  </defs>
  <g clip-path="url(#c)">
    <rect width="512" height="512" fill="${BLACK}"/>
    <rect width="512" height="512" fill="url(#glow)"/>
    <g transform="translate(256 256) scale(${scale})">${under}${top}
    </g>
  </g>
</svg>
`;
}

/** Text-like hatching: word-shaped blocks of varying width, with gaps. */
function textBlocks(len, size) {
  const widths = [20, 14, 20, 17, 11, 20, 17, 0, 17, 20, 14, 20, 0];
  const out = [];
  let x = -len / 2;
  let i = 0;
  while (x < len / 2) {
    const w = widths[i++ % widths.length];
    if (w === 0) x += 28;
    else {
      out.push(`<rect x="${x}" y="${-size / 2}" width="${w}" height="${size}" rx="2"/>`);
      x += w + 6;
    }
  }
  return out.join("");
}

/** A Windows .ico holding PNGs (Vista and later read PNG entries). */
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

async function main() {
  const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");
  const font = readFileSync(
    join(
      ROOT,
      "node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2",
    ),
  ).toString("base64");

  const favicon = smallSvg();
  const large = largeSvg();
  writeFileSync(join(ROOT, "public/favicon.svg"), favicon);
  writeFileSync(join(ROOT, "scripts/icons/crimeweb-icon.svg"), large);

  const browser = await chromium.launch(
    process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
  );
  const render = async (svg, size) => {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<html><head><style>@font-face{font-family:"Barlow Condensed";font-weight:600;src:url(data:font/woff2;base64,${font}) format("woff2")}
      html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style></head>
      <body>${svg}</body></html>`,
    );
    await page.evaluate(() => document.fonts.ready);
    const data = await page.screenshot({
      clip: { x: 0, y: 0, width: size, height: size },
      omitBackground: true,
    });
    await page.close();
    return data;
  };

  // Square, full-bleed tiles: launchers and iOS round the corners themselves.
  const out = {
    "icon-32.png": await render(smallSvg({ rx: 0 }), 32),
    "apple-touch-icon.png": await render(large, 180),
    "icon-192.png": await render(large, 192),
    "icon-512.png": await render(large, 512),
    "icon-maskable-512.png": await render(largeSvg({ scale: 0.78 }), 512),
  };
  for (const [name, data] of Object.entries(out)) writeFileSync(join(ROOT, "public", name), data);
  const icoPngs = [];
  for (const size of [16, 32, 48]) icoPngs.push({ size, data: await render(favicon, size) });
  writeFileSync(join(ROOT, "public/favicon.ico"), ico(icoPngs));
  await browser.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
