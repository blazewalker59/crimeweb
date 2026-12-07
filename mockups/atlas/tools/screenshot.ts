import { chromium } from "playwright";
const [, , dir, out, ...pages] = process.argv;
const browser = await chromium.launch();
for (const spec of pages) {
  const [file, w, h, name, full] = spec.split(":");
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
  const errs: Array<string> = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await page.goto(`file://${dir}/${file}`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: full === "full" });
  console.log(name, errs.length ? errs : "ok");
  await page.close();
}
await browser.close();
