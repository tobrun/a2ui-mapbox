import { describe, expect, test } from "vitest";
import {
  PARIS_MUSEUMS,
  boundsOf,
  checkGeoJson,
  formatDistance,
  formatDuration,
  resolveStyle,
  staticMapUrl,
  toFeatureCollection,
} from "../src/index.ts";

describe("resolveStyle", () => {
  test("maps short names to Mapbox style URLs", () => {
    expect(resolveStyle("streets")).toEqual({
      ok: true,
      url: "mapbox://styles/mapbox/streets-v12",
      standard: false,
      name: "streets",
    });
    expect(resolveStyle(undefined)).toMatchObject({
      ok: true,
      url: "mapbox://styles/mapbox/standard",
      standard: true,
    });
  });

  test("loads a custom style only when its owner is allowed", () => {
    expect(resolveStyle("mapbox://styles/acme/abc123")).toMatchObject({ ok: false });
    expect(resolveStyle("mapbox://styles/acme/abc123", ["acme"])).toMatchObject({ ok: true });
  });

  test("rejects anything else", () => {
    expect(resolveStyle("https://evil.example/style.json")).toMatchObject({ ok: false });
    expect(resolveStyle("toString")).toMatchObject({ ok: false });
    expect(resolveStyle(42)).toMatchObject({ ok: false });
  });
});

describe("boundsOf", () => {
  test("surrounds the valid points and skips the rest", () => {
    expect(
      boundsOf([
        { lng: 1, lat: 2 },
        { lng: -3, lat: 5 },
        { lng: 999, lat: 0 },
      ]),
    ).toEqual([-3, 2, 1, 5]);
    expect(boundsOf([])).toBeUndefined();
  });
});

describe("checkGeoJson", () => {
  test("accepts geometries, features and collections, and returns their positions", () => {
    expect(checkGeoJson({ type: "Point", coordinates: [1, 2] })).toEqual({
      ok: true,
      coordinates: 1,
      points: [{ lng: 1, lat: 2 }],
    });
    const polygon = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
        ],
      ],
    };
    expect(checkGeoJson({ type: "Feature", properties: { a: 1 }, geometry: polygon })).toMatchObject({
      ok: true,
      coordinates: 4,
    });
    expect(
      checkGeoJson({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: null,
            geometry: {
              type: "LineString",
              coordinates: [
                [0, 0],
                [2, 2],
              ],
            },
          },
        ],
      }),
    ).toMatchObject({ ok: true, coordinates: 2 });
  });

  test("rejects bad shapes, out-of-range positions and oversized data", () => {
    expect(checkGeoJson({ type: "Point", coordinates: [200, 0] })).toMatchObject({ ok: false });
    expect(checkGeoJson({ type: "Point", coordinates: ["1", 2] })).toMatchObject({ ok: false });
    expect(checkGeoJson({ type: "Polygon", coordinates: [0, 0] })).toMatchObject({ ok: false });
    expect(checkGeoJson({ type: "Topology" })).toMatchObject({ ok: false });
    expect(checkGeoJson({ type: "FeatureCollection", features: [{ type: "Point" }] })).toMatchObject({
      ok: false,
    });
    const many = { type: "MultiPoint", coordinates: Array.from({ length: 11 }, () => [0, 0]) };
    expect(checkGeoJson(many, 10)).toMatchObject({ ok: false, reason: "more than 10 positions" });
  });

  test("wraps anything into a FeatureCollection", () => {
    expect(toFeatureCollection({ type: "Point", coordinates: [0, 0] })).toEqual({
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } }],
    });
  });
});

describe("formatting", () => {
  test("distances in metric and imperial units", () => {
    expect(formatDistance(842, "metric", "en-GB")).toBe("840 m");
    expect(formatDistance(12_400, "metric", "en-GB")).toBe("12 km");
    expect(formatDistance(3_450, "metric", "en-GB")).toBe("3.5 km");
    expect(formatDistance(3_450, "metric", "de-DE")).toBe("3,5 km");
    expect(formatDistance(80, "imperial", "en-US")).toBe("262 ft");
    expect(formatDistance(5_000, undefined, "en-US")).toBe("3.1 mi");
    expect(formatDistance(Number.NaN)).toBe("");
  });

  test("durations", () => {
    expect(formatDuration(42)).toBe("42 s");
    expect(formatDuration(25 * 60)).toBe("25 min");
    expect(formatDuration(65 * 60)).toBe("1 h 5 min");
    expect(formatDuration(2 * 3600)).toBe("2 h");
    expect(formatDuration(27 * 3600)).toBe("1 d 3 h");
    expect(formatDuration(-1)).toBe("");
  });
});

describe("staticMapUrl", () => {
  test("fits numbered pins automatically", () => {
    const result = staticMapUrl({
      accessToken: "pk.test",
      places: PARIS_MUSEUMS.slice(0, 2),
      numbered: true,
    });
    expect(result).toEqual({
      ok: true,
      width: 600,
      height: 400,
      url:
        "https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/" +
        "pin-s-1+4264fb(2.3376,48.8606),pin-s-2+4264fb(2.3266,48.86)/auto/600x400@2x?access_token=pk.test&padding=40",
    });
  });

  test("centres on a point with bearing and pitch, clamps the size, and honours a proxy", () => {
    const result = staticMapUrl({
      accessToken: "pk.test",
      center: { lng: 1, lat: 2 },
      zoom: 30,
      bearing: -90,
      pitch: 45,
      width: 5000,
      height: 100,
      style: "dark",
      apiBaseUrl: "https://proxy.example/mapbox/",
    });
    expect(result).toMatchObject({
      ok: true,
      url: "https://proxy.example/mapbox/styles/v1/mapbox/dark-v11/static/1,2,22,270,45/1280x100@2x?access_token=pk.test",
    });
  });

  test("uses a place's own colour and ignores invalid ones", () => {
    const result = staticMapUrl({
      accessToken: "pk.test",
      places: [
        { id: "a", name: "A", lng: 0, lat: 0, color: "#ff0000" },
        { id: "b", name: "B", lng: 1, lat: 1, color: "red);evil" },
      ],
    });
    expect(result.ok && result.url).toContain("pin-s+ff0000(0,0),pin-s+4264fb(1,1)");
  });

  test("explains why no URL can be built", () => {
    expect(staticMapUrl({ accessToken: "", places: PARIS_MUSEUMS })).toEqual({
      ok: false,
      reason: "no access token",
    });
    expect(staticMapUrl({ accessToken: "pk.test" })).toMatchObject({ ok: false });
    expect(staticMapUrl({ accessToken: "pk.test", places: PARIS_MUSEUMS, style: "nope" })).toMatchObject({
      ok: false,
    });
  });
});
