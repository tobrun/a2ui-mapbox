import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { InMemoryCatalogProvider, validatePayload } from "@a2ui/agent";
import { Catalog, MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, test } from "vitest";
import {
  BASIC_CATALOG_ID,
  CATALOG_INSTRUCTIONS,
  MAPBOX_CATALOG_ID,
  MAPBOX_COMPONENT_NAMES,
  MAPBOX_FUNCTION_NAMES,
  examples,
  mapboxCatalogDocument,
} from "../src/index.ts";

const require = createRequire(import.meta.url);
const schemas = join(dirname(require.resolve("@a2ui/web_core")), "v1_0/schemas");
const readSchema = (name: string) => JSON.parse(readFileSync(join(schemas, name), "utf8"));

const mapbox = new InMemoryCatalogProvider(mapboxCatalogDocument()).load();
const basic = new InMemoryCatalogProvider(basicCatalog.toJson()).load();

const validate = (messages: unknown[]) => validatePayload([basic, mapbox], messages);

/** One surface on the basic catalog holding a single Mapbox component as its root. */
const withRoot = (component: Record<string, unknown>) => [
  { version: "1.0", createSurface: { surfaceId: "s", catalogId: BASIC_CATALOG_ID } },
  {
    version: "1.0",
    updateComponents: {
      surfaceId: "s",
      components: [{ id: "root", "@catalogId": MAPBOX_CATALOG_ID, ...component }],
    },
  },
];

describe("catalog document", () => {
  test("is served, up to date, at the path its id names", () => {
    const prefix = "https://raw.githubusercontent.com/tobrun/a2ui-mapbox/main/";
    expect(MAPBOX_CATALOG_ID.startsWith(prefix)).toBe(true);
    const served = new URL(`../../../${MAPBOX_CATALOG_ID.slice(prefix.length)}`, import.meta.url);
    // Run `pnpm build` to rewrite the served copy after changing the catalog.
    expect(JSON.parse(readFileSync(served, "utf8"))).toEqual(mapboxCatalogDocument());
    expect(readFileSync(served, "utf8")).toBe(`${JSON.stringify(mapboxCatalogDocument(), null, 2)}\n`);
  });

  test("is a valid A2UI 1.0 catalog definition", () => {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    ajv.addSchema(readSchema("common_types.json"), "common_types.json");
    const check = ajv.compile(readSchema("catalog_definition.json"));
    expect(check(mapboxCatalogDocument()), JSON.stringify(check.errors, null, 2)).toBe(true);
  });

  test("names its id, version and every component and function", () => {
    const doc = mapboxCatalogDocument();
    expect(doc.catalogId).toBe(MAPBOX_CATALOG_ID);
    expect(doc.protocolVersion).toBe("1.0");
    expect(Object.keys(doc.components as object)).toEqual(MAPBOX_COMPONENT_NAMES);
    expect(MAPBOX_COMPONENT_NAMES).toEqual(["MapView", "RouteMap", "LocationCard", "PlaceList", "StaticMap"]);
    expect(MAPBOX_FUNCTION_NAMES).toEqual(["formatDistance", "formatDuration"]);
    expect(doc.instructions).toBe(CATALOG_INSTRUCTIONS);
  });

  test("is returned as a fresh copy", () => {
    const doc = mapboxCatalogDocument();
    (doc.components as Record<string, unknown>).MapView = null;
    expect((mapboxCatalogDocument().components as Record<string, unknown>).MapView).not.toBeNull();
  });

  test("loads in the renderer core, with every component and function", () => {
    const catalog = Catalog.fromJson(mapboxCatalogDocument() as never);
    expect(catalog.id).toBe(MAPBOX_CATALOG_ID);
    expect([...catalog.components.keys()]).toEqual(MAPBOX_COMPONENT_NAMES);
    expect([...catalog.functions.keys()]).toEqual(MAPBOX_FUNCTION_NAMES);
  });

  test("matches the published dist/catalog.json when built", () => {
    const built = new URL("../dist/catalog.json", import.meta.url);
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(built, "utf8"));
    } catch {
      return; // not built yet; `pnpm build` writes it
    }
    expect(json).toEqual(mapboxCatalogDocument());
  });
});

describe("examples", () => {
  test.each(examples.map((e) => [e.name, e] as const))("%s is valid for the agent SDK", (_, example) => {
    expect(() => validate(example.messages)).not.toThrow();
  });

  test.each(examples.map((e) => [e.name, e] as const))(
    "%s is accepted by the renderer core",
    (_, example) => {
      const errors: unknown[] = [];
      const processor = new MessageProcessor(
        [basicCatalog as never, Catalog.fromJson(mapboxCatalogDocument() as never)],
        undefined,
        { version: "1.0", onError: (e: unknown) => errors.push(e) } as never,
      );
      processor.processMessages(example.messages as never);
      expect(errors).toEqual([]);
      const surface = [...processor.model.surfacesMap.values()][0]!;
      expect(surface.componentsModel.get("root")).toBeDefined();
    },
  );

  test("cover every component", () => {
    const used = new Set(
      examples.flatMap((e) =>
        e.messages.flatMap((m) => {
          const update = (m as { updateComponents?: { components: { component: string }[] } })
            .updateComponents;
          return update ? update.components.map((c) => c.component) : [];
        }),
      ),
    );
    for (const name of MAPBOX_COMPONENT_NAMES) expect(used).toContain(name);
  });
});

describe("validation rejects", () => {
  const cases: [string, Record<string, unknown>][] = [
    ["longitude out of range", { component: "MapView", center: { lng: 200, lat: 0 } }],
    ["a [lat, lng] pair", { component: "MapView", center: [48.8, 2.3] }],
    ["an unknown style", { component: "MapView", style: "https://evil.example/style.json" }],
    ["a place without an id", { component: "MapView", places: [{ name: "x", lng: 0, lat: 0 }] }],
    [
      "markup-free text that is too long",
      { component: "PlaceList", places: [{ id: "a", name: "x".repeat(500), lng: 0, lat: 0 }] },
    ],
    ["an unknown property", { component: "MapView", tiles: "https://example.com/{z}/{x}/{y}.png" }],
    ["a route with one waypoint", { component: "RouteMap", route: { waypoints: [{ lng: 0, lat: 0 }] } }],
    [
      "an unknown route profile",
      {
        component: "RouteMap",
        route: {
          profile: "flying",
          waypoints: [
            { lng: 0, lat: 0 },
            { lng: 1, lat: 1 },
          ],
        },
      },
    ],
    ["a RouteMap without a route", { component: "RouteMap" }],
    [
      "an isochrone over an hour",
      { component: "MapView", isochrones: [{ center: { lng: 0, lat: 0 }, minutes: [90] }] },
    ],
    [
      "a GeoJSON layer with an unknown type",
      {
        component: "MapView",
        layers: [{ id: "a", type: "raster", data: { type: "Point", coordinates: [0, 0] } }],
      },
    ],
    [
      "a GeoJSON layer that is a URL",
      { component: "MapView", layers: [{ id: "a", type: "line", data: "https://example.com/a.geojson" }] },
    ],
    [
      "a colour that is not hex",
      { component: "MapView", places: [{ id: "a", name: "x", lng: 0, lat: 0, color: "red" }] },
    ],
    ["a map that is too tall", { component: "MapView", height: 5000 }],
    ["a StaticMap without alt text", { component: "StaticMap", places: [] }],
    ["a LocationCard without a place", { component: "LocationCard" }],
  ];

  test.each(cases)("%s", (_, component) => {
    expect(() => validate(withRoot(component))).toThrow();
  });

  test("but accepts a custom style URL, which renderers allow per owner", () => {
    expect(() =>
      validate(withRoot({ component: "MapView", style: "mapbox://styles/acme/clx0abc123" })),
    ).not.toThrow();
  });

  test("and accepts bindings in place of every dynamic value", () => {
    expect(() =>
      validate(
        withRoot({
          component: "MapView",
          places: { "@path": "/p" },
          center: { "@path": "/c" },
          zoom: { "@path": "/z" },
          routes: { "@path": "/r" },
          isochrones: { "@path": "/i" },
          layers: { "@path": "/l" },
          selected: { "@path": "/s" },
        }),
      ),
    ).not.toThrow();
  });
});
