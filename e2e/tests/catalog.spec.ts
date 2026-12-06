/**
 * The catalog in a real browser against real Mapbox services: every component renders, user input reaches the
 * agent as A2UI actions, agent messages reach the map through the data model, and bad input degrades in place.
 */
import { expect, test, type Page } from "@playwright/test";

const pageErrors: string[] = [];

test.beforeEach(({ page }) => {
  pageErrors.length = 0;
  page.on("pageerror", (error) => pageErrors.push(error.message));
});

test.afterEach(async ({ page }, testInfo) => {
  await page.screenshot({ path: `test-results/screens/${testInfo.title.replace(/\W+/g, "-")}.png` });
  expect(pageErrors).toEqual([]);
});

async function open(page: Page, example: string, query = "") {
  await page.goto(`/?example=${example}${query}`);
}

/** Waits for a map to finish loading its style and first tiles. */
async function mapReady(page: Page, componentId: string) {
  await expect(page.locator(`[data-testid="mapbox-map"][data-state="ready"]`).first()).toBeVisible();
  await page.waitForFunction((id) => window.__maps[id]?.loaded() === true, componentId);
}

const actions = async (page: Page) =>
  (await page.getByTestId("action-log").locator("code").allTextContents()).map((text) => JSON.parse(text));

const dataModel = async (page: Page) =>
  JSON.parse((await page.getByTestId("data-model").textContent()) ?? "null");

const mbxLayers = (page: Page, componentId: string) =>
  page.evaluate(
    (id) =>
      window.__maps[id]!.getStyle()
        .layers.filter((layer) => layer.id.startsWith("mbx-a2ui"))
        .map((layer) => layer.id),
    componentId,
  );

const rendererErrors = (page: Page) => page.evaluate(() => window.__rendererErrors.map((e) => e.code));

test.describe("MapView and PlaceList", () => {
  test("draw numbered markers that share one selection with the list", async ({ page }) => {
    await open(page, "place-picker");
    await mapReady(page, "map");
    const map = page.getByRole("region", { name: "Map of museums in Paris" });
    await expect(map).toBeVisible();
    const markers = page.locator(".mbx-a2ui-marker");
    await expect(markers).toHaveCount(4);
    await expect(page.getByRole("button", { name: "2. Musée d'Orsay" })).toBeVisible();

    // Selecting in the list selects on the map, opens the popup, and tells the agent which place.
    await page
      .getByTestId("mapbox-place-list")
      .getByRole("button", { name: /Musée d'Orsay/ })
      .click();
    await expect(page.getByRole("button", { name: "2. Musée d'Orsay" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator(".mapboxgl-popup")).toContainText("Impressionist masterpieces");
    expect((await dataModel(page)).selection.placeId).toBe("orsay");
    await expect
      .poll(() => actions(page))
      .toEqual([
        {
          name: "place_selected",
          surfaceId: "place-picker",
          sourceComponentId: "list",
          context: { placeId: "orsay" },
        },
      ]);

    // Selecting on the map selects in the list.
    await page.getByRole("button", { name: "3. Centre Pompidou" }).click();
    await expect(
      page.getByTestId("mapbox-place-list").getByRole("button", { name: /Centre Pompidou/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(async () => (await actions(page)).at(-1))
      .toEqual({
        name: "place_selected",
        surfaceId: "place-picker",
        sourceComponentId: "map",
        context: { placeId: "pompidou" },
      });

    // Closing the popup clears the selection everywhere.
    await page.locator(".mapboxgl-popup-close-button").click();
    await expect.poll(async () => (await dataModel(page)).selection.placeId).toBe("");
    await expect(page.locator('.mbx-a2ui-marker[aria-pressed="true"]')).toHaveCount(0);
  });

  test("follow the agent's data model updates without reporting them back", async ({ page }) => {
    await open(page, "place-picker");
    await mapReady(page, "map");
    await page.getByRole("button", { name: "Select Musée d'Orsay" }).click();
    await expect(page.getByRole("button", { name: "2. Musée d'Orsay" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "Add the Orangerie" }).click();
    await expect(page.locator(".mbx-a2ui-marker")).toHaveCount(5);
    await expect(page.getByRole("button", { name: "5. Musée de l'Orangerie" })).toBeVisible();
    await expect(page.getByTestId("mapbox-place-list").getByRole("listitem")).toHaveCount(5);
    expect(await actions(page)).toEqual([]);
  });

  test("let the keyboard move through the list and select", async ({ page }) => {
    await open(page, "place-picker");
    await mapReady(page, "map");
    const list = page.getByTestId("mapbox-place-list");
    await list.getByRole("button", { name: /Musée du Louvre/ }).focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(list.getByRole("button", { name: /Centre Pompidou/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "3. Centre Pompidou" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

test.describe("RouteMap", () => {
  test("requests the route, draws it, and writes its summary into the data model", async ({ page }) => {
    await open(page, "walking-route");
    await mapReady(page, "route");
    await expect(page.getByTestId("route-summary")).toContainText("on foot");
    await expect
      .poll(() => mbxLayers(page, "route"))
      .toEqual(["mbx-a2ui-route-0-casing", "mbx-a2ui-route-0-line"]);
    await expect(page.getByRole("img", { name: "Start: Eiffel Tower" })).toBeVisible();
    await expect(page.getByRole("img", { name: "End: Louvre" })).toBeVisible();
    const summary = (await dataModel(page)).route;
    expect(summary.profile).toBe("walking");
    expect(summary.distanceMeters).toBeGreaterThan(3000);
    expect(summary.distanceMeters).toBeLessThan(6000);
    expect(summary.durationSeconds).toBeGreaterThan(30 * 60);
    // The basic catalog's Text reads the summary through the catalog's formatting functions.
    await expect(page.getByTestId("surface")).toContainText(/\d+(\.\d)? mi/);
    await expect(page.getByTestId("surface")).toContainText(/\d+ min/);
  });

  test("redraws when the agent replaces the route", async ({ page }) => {
    await open(page, "walking-route");
    await mapReady(page, "route");
    await expect(page.getByTestId("route-summary")).toContainText("on foot");
    await page.getByRole("button", { name: "Cycle instead" }).click();
    await expect(page.getByTestId("route-summary")).toContainText("by bike");
    await expect.poll(async () => (await dataModel(page)).route.profile).toBe("cycling");
    await expect(
      page.getByRole("region", { name: "Cycling route from the Eiffel Tower to the Louvre" }),
    ).toBeVisible();
  });
});

test.describe("overlays", () => {
  test("isochrones are requested and drawn as reachable areas", async ({ page }) => {
    await open(page, "reachable-area");
    await mapReady(page, "root");
    await expect
      .poll(() => mbxLayers(page, "root"))
      .toEqual(["mbx-a2ui-isochrone-0-fill", "mbx-a2ui-isochrone-0-outline"]);
    const contours = await page.evaluate(
      () =>
        (
          window.__maps.root!.getSource("mbx-a2ui-isochrone-0") as unknown as {
            _data: { features: unknown[] };
          }
        )._data.features.length,
    );
    expect(contours).toBe(3);
  });

  test("GeoJSON layers are drawn and show a feature's label when clicked", async ({ page }) => {
    await open(page, "geojson-layers");
    await mapReady(page, "root");
    await expect
      .poll(() => mbxLayers(page, "root"))
      .toEqual([
        "mbx-a2ui-layer-0-fill",
        "mbx-a2ui-layer-0-outline",
        "mbx-a2ui-layer-1-line",
        "mbx-a2ui-layer-2-circle",
      ]);
    await page.waitForFunction(() => window.__maps.root!.areTilesLoaded());
    const point = await page.evaluate(() => window.__maps.root!.project([-73.9708, 40.7741]));
    await page.locator(".mapboxgl-canvas").click({ position: { x: point.x, y: point.y } });
    await expect(page.locator(".mapboxgl-popup")).toContainText("Bethesda Fountain");
  });
});

test.describe("viewport binding", () => {
  test("the agent moves the map by writing the data model", async ({ page }) => {
    await open(page, "viewport-binding");
    await mapReady(page, "map");
    await page.getByRole("button", { name: "Fly to Tokyo" }).click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.__maps
            .map!.getCenter()
            .toArray()
            .map((n) => Math.round(n)),
        ),
      )
      .toEqual([140, 36]);
    await expect.poll(() => page.evaluate(() => Math.round(window.__maps.map!.getZoom()))).toBe(11);
    await expect(page.getByTestId("surface")).toContainText("Zoom level 11");
    expect(await actions(page)).toEqual([]);
  });

  test("the user's moves are written back and reported", async ({ page }) => {
    await open(page, "viewport-binding", "&cooperative=off");
    await mapReady(page, "map");
    const canvas = page.locator(".mapboxgl-canvas");
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 200, box.y + box.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect.poll(async () => (await actions(page)).length).toBeGreaterThan(0);
    const [action] = await actions(page);
    expect(action.name).toBe("viewport_changed");
    expect(action.context.zoom).toBe(10);
    // Dragged east: the centre moved east of London.
    expect(action.context.center.lng).toBeGreaterThan(-0.1276);
    expect((await dataModel(page)).viewport.center).toEqual(action.context.center);
  });
});

test.describe("LocationCard and StaticMap", () => {
  test("cards show a static map, select with the map, and send their action", async ({ page }) => {
    await open(page, "location-cards");
    await mapReady(page, "map");
    const cards = page.getByTestId("mapbox-location-card");
    await expect(cards).toHaveCount(2);
    for (const image of await cards.locator("img").all()) {
      await expect(image).toHaveJSProperty("complete", true);
      expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(960);
    }
    await cards.nth(1).getByRole("button", { name: "Musée d'Orsay" }).click();
    await expect(cards.nth(1)).toHaveClass(/mbx-a2ui-card--selected/);
    await expect(page.locator('.mbx-a2ui-marker[data-place-id="orsay"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await cards.nth(0).getByRole("button", { name: "Plan a visit" }).click();
    await expect
      .poll(() => actions(page))
      .toEqual([
        {
          name: "plan_visit",
          surfaceId: "location-cards",
          sourceComponentId: "card_louvre",
          context: { placeId: "louvre" },
        },
      ]);
  });

  test("a static map loads as an image with its alt text", async ({ page }) => {
    await open(page, "static-preview");
    const image = page.getByRole("img", { name: "Four museums in central Paris" });
    await expect(image).toHaveJSProperty("complete", true);
    expect(await image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([
      1280, 720,
    ]);
    expect(await image.getAttribute("src")).toContain("pin-s-1+4264fb(2.3376,48.8606)");
  });
});

test.describe("failure handling", () => {
  test("without a token, maps fall back to text and static maps say why", async ({ page }) => {
    await open(page, "location-cards", "&token=none");
    await expect(page.getByTestId("mapbox-map")).toHaveAttribute("data-state", "error");
    await expect(page.getByTestId("mapbox-map")).toContainText("no Mapbox access token is configured");
    await expect(page.getByTestId("mapbox-map")).toContainText("Musée du Louvre");
    await expect(page.getByTestId("mapbox-location-card").first()).toContainText(
      "Map unavailable: no access token",
    );
    expect(await rendererErrors(page)).toContain("NO_TOKEN");
  });

  test("a rejected token is reported in place", async ({ page }) => {
    await open(page, "place-picker", "&token=pk.eyJ1Ijoibm9ib2R5IiwiYSI6Im5vcGUifQ.invalid");
    await expect(page.getByTestId("mapbox-map")).toContainText("Mapbox did not accept the access token");
    await expect(page.getByTestId("mapbox-place-list")).toBeVisible();
  });

  test("text from the agent is never parsed as markup, and invalid places are dropped", async ({ page }) => {
    await open(page, "place-picker");
    await mapReady(page, "map");
    await page.evaluate(() =>
      window.__process([
        {
          version: "1.0",
          updateDataModel: {
            surfaceId: "place-picker",
            path: "/places",
            value: [
              {
                id: "x",
                name: '<img src=x onerror="window.__pwned=1">',
                description: "<script>window.__pwned=2</script>",
                lng: 2.35,
                lat: 48.86,
              },
              { id: "bad-lng", name: "Nowhere", lng: 500, lat: 0 },
              { id: "no-name", lng: 2.3, lat: 48.8 },
              "not a place",
            ],
          },
        },
        {
          version: "1.0",
          updateDataModel: { surfaceId: "place-picker", path: "/selection/placeId", value: "x" },
        },
      ]),
    );
    await expect(page.locator(".mbx-a2ui-marker")).toHaveCount(1);
    await expect(page.locator(".mapboxgl-popup")).toContainText('<img src=x onerror="window.__pwned=1">');
    await expect(page.getByTestId("mapbox-place-list")).toContainText("<img src=x");
    expect(await page.locator(".mapboxgl-popup img, .mbx-a2ui-list img").count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  });

  test("a custom style whose owner the host has not allowed is refused in place", async ({ page }) => {
    await open(page, "reachable-area");
    await mapReady(page, "root");
    await page.evaluate(() =>
      window.__process([
        {
          version: "1.0",
          updateComponents: {
            surfaceId: "reachable-area",
            components: [
              {
                id: "root",
                component: "MapView",
                "@catalogId":
                  "https://raw.githubusercontent.com/tobrun/a2ui-mapbox/main/catalogs/maps/v1/catalog.json",
                style: "mapbox://styles/someone/abc123",
                places: [{ id: "a", name: "Amsterdam Centraal", lng: 4.9003, lat: 52.3791 }],
              },
            ],
          },
        },
      ]),
    );
    await expect(page.getByTestId("mapbox-map")).toContainText(
      "Map unavailable: styles owned by 'someone' are not allowed by this renderer.",
    );
    await expect(page.getByTestId("mapbox-map")).toContainText("Amsterdam Centraal");
    expect(await rendererErrors(page)).toContain("STYLE");
  });

  test("a route that cannot be found is reported on the map", async ({ page }) => {
    await open(page, "walking-route");
    await mapReady(page, "route");
    await page.evaluate(() =>
      window.__process([
        {
          version: "1.0",
          updateComponents: {
            surfaceId: "walking-route",
            components: [
              {
                id: "route",
                component: "RouteMap",
                "@catalogId":
                  "https://raw.githubusercontent.com/tobrun/a2ui-mapbox/main/catalogs/maps/v1/catalog.json",
                // Paris to New York cannot be walked.
                route: {
                  profile: "walking",
                  waypoints: [
                    { lng: 2.29, lat: 48.85 },
                    { lng: -74, lat: 40.7 },
                  ],
                },
              },
            ],
          },
        },
      ]),
    );
    await expect(page.getByTestId("mapbox-map")).toContainText("Route unavailable");
    expect(await rendererErrors(page)).toContain("DIRECTIONS");
  });
});

test.describe("theming", () => {
  test("a dark page gets the night light preset and dark components", async ({ page }) => {
    await open(page, "place-picker", "&scheme=dark");
    await mapReady(page, "map");
    expect(await page.evaluate(() => window.__maps.map!.getConfigProperty("basemap", "lightPreset"))).toBe(
      "night",
    );
    const background = await page
      .getByTestId("mapbox-place-list")
      .getByRole("button", { name: /Musée du Louvre/ })
      .evaluate((el) => getComputedStyle(el).color);
    expect(background).toBe("rgb(236, 238, 241)");
  });
});
