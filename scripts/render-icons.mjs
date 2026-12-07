/**
 * Render the raster app icons from the SVG mark (public/icon-512.svg):
 * icon-192.png, icon-512.png and apple-touch-icon.png (180). iOS home screens
 * and Hark avatars need PNGs. The PNGs are committed; re-run this only when
 * the mark changes. Needs Playwright's Chromium, which is not a dependency:
 *
 *   bunx -p playwright node scripts/render-icons.mjs public/icon-512.svg public
 */
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
const [svgPath, outDir] = process.argv.slice(2);
const svg = readFileSync(svgPath, "utf8");
const browser = await chromium.launch();
for (const [name, size] of [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
]) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  await page.setContent(
    `<html><body style="margin:0;background:#0b0a09">${svg.replace(/width="512" height="512"/, `width="${size}" height="${size}"`)}</body></html>`,
  );
  await page.screenshot({
    path: `${outDir}/${name}`,
    clip: { x: 0, y: 0, width: size, height: size },
    omitBackground: false,
  });
  await page.close();
}
await browser.close();
