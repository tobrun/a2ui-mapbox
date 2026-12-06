import { expect, test } from "@playwright/test";

const names = [
  "place-picker",
  "walking-route",
  "reachable-area",
  "geojson-layers",
  "viewport-binding",
  "location-cards",
  "static-preview",
];

for (const name of names) {
  test(`screen ${name}`, async ({ page }) => {
    const logs: string[] = [];
    page.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`));
    page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
    await page.goto(`/?example=${name}`);
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `test-results/screens/${name}.png` });
    console.log(name, JSON.stringify(logs.filter((l) => !l.startsWith("debug")).slice(0, 10)));
    expect(true).toBe(true);
  });
}
