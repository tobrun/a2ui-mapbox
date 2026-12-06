/**
 * Screenshots of every example once it has fully rendered: maps loaded with their tiles, routes and areas
 * fetched, images decoded. With UPDATE_SCREENSHOTS=1 they replace the README's, in docs/screenshots.
 */
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const target = process.env.UPDATE_SCREENSHOTS
  ? fileURLToPath(new URL("../../docs/screenshots/", import.meta.url))
  : "test-results/screens/";

const screens: { example: string; file: string; dark?: boolean; prepare?: (page: Page) => Promise<void> }[] =
  [
    {
      example: "place-picker",
      file: "place-picker",
      prepare: (page) => page.getByTestId("mapbox-place-list").getByRole("button", { name: /Orsay/ }).click(),
    },
    {
      example: "place-picker",
      file: "place-picker-dark",
      dark: true,
      prepare: (page) => page.getByTestId("mapbox-place-list").getByRole("button", { name: /Rodin/ }).click(),
    },
    { example: "walking-route", file: "walking-route" },
    { example: "reachable-area", file: "reachable-area" },
    { example: "geojson-layers", file: "geojson-layers" },
    { example: "viewport-binding", file: "viewport-binding" },
    { example: "location-cards", file: "location-cards" },
    { example: "static-preview", file: "static-preview" },
  ];

/** Waits until nothing on the surface is still loading. */
async function settled(page: Page) {
  const surface = page.getByTestId("surface");
  for (const map of await surface.getByTestId("mapbox-map").all()) {
    await expect(map).toHaveAttribute("data-state", "ready");
  }
  await expect(surface.getByText("Finding the route…")).toHaveCount(0);
  await page.waitForFunction(() =>
    Object.values(window.__maps).every((map) => map.loaded() && map.areTilesLoaded() && !map.isMoving()),
  );
  await page.waitForFunction(() =>
    [...document.querySelectorAll<HTMLImageElement>("[data-testid=surface] img")].every(
      (img) => img.complete && img.naturalWidth > 0,
    ),
  );
  // Marker size transitions.
  await page.waitForTimeout(300);
}

for (const screen of screens) {
  test(`screenshot ${screen.file}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/?example=${screen.example}${screen.dark ? "&scheme=dark" : ""}`);
    await settled(page);
    if (screen.prepare) {
      await screen.prepare(page);
      await settled(page);
    }
    const box = (await page.getByTestId("surface").boundingBox())!;
    const pad = 16;
    await page.screenshot({
      path: `${target}${screen.file}.png`,
      clip: { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 },
    });
    expect(errors).toEqual([]);
  });
}
