/** Pure helpers renderers and agents share: style resolution, bounds, GeoJSON checks and formatting. */
import { CUSTOM_STYLE_PATTERN, LIMITS, MAP_STYLES, STANDARD_STYLES, type MapStyleName } from "./constants.ts";
import type { GeoJsonObject, LngLat } from "./types.ts";

export type StyleResolution =
  { ok: true; url: string; standard: boolean; name: string } | { ok: false; reason: string };

const customStyle = new RegExp(CUSTOM_STYLE_PATTERN);

/**
 * Resolves a payload's style to a style URL. Custom styles load only when their owner is allowed, because a
 * style decides which tile and sprite hosts the map contacts.
 */
export function resolveStyle(
  style: unknown,
  allowedOwners: readonly string[] = [],
  fallback: MapStyleName = "standard",
): StyleResolution {
  const value = style === undefined || style === null || style === "" ? fallback : style;
  if (typeof value !== "string") return { ok: false, reason: "style must be a string" };
  if (Object.hasOwn(MAP_STYLES, value)) {
    const name = value as MapStyleName;
    return { ok: true, url: MAP_STYLES[name], standard: STANDARD_STYLES.includes(name), name };
  }
  if (customStyle.test(value)) {
    const owner = value.split("/")[3]!;
    if (allowedOwners.includes(owner)) return { ok: true, url: value, standard: false, name: value };
    return { ok: false, reason: `styles owned by '${owner}' are not allowed by this renderer` };
  }
  return { ok: false, reason: `unknown style '${value}'` };
}

export const isLngLat = (value: unknown): value is LngLat =>
  typeof value === "object" &&
  value !== null &&
  Number.isFinite((value as LngLat).lng) &&
  Number.isFinite((value as LngLat).lat) &&
  Math.abs((value as LngLat).lng) <= 180 &&
  Math.abs((value as LngLat).lat) <= 90;

/** [west, south, east, north] around the points, or undefined when there are none. */
export function boundsOf(points: Iterable<LngLat>): [number, number, number, number] | undefined {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const p of points) {
    if (!isLngLat(p)) continue;
    west = Math.min(west, p.lng);
    east = Math.max(east, p.lng);
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
  }
  return Number.isFinite(west) ? [west, south, east, north] : undefined;
}

const GEOMETRY_TYPES = new Set([
  "Point",
  "MultiPoint",
  "LineString",
  "MultiLineString",
  "Polygon",
  "MultiPolygon",
  "GeometryCollection",
]);

export type GeoJsonCheck =
  { ok: true; coordinates: number; points: LngLat[] } | { ok: false; reason: string };

/**
 * Checks inline GeoJSON before it is drawn: known types, numeric positions in range, and at most
 * `limit` positions in all. Returns the positions, for fitting the map to the layer.
 */
export function checkGeoJson(data: unknown, limit: number = LIMITS.layerCoordinates): GeoJsonCheck {
  const points: LngLat[] = [];
  const fail = (reason: string): GeoJsonCheck => ({ ok: false, reason });

  const positions = (value: unknown, depth: number): string | undefined => {
    if (!Array.isArray(value)) return "coordinates must be arrays";
    if (depth === 0) {
      const [lng, lat] = value as unknown[];
      if (typeof lng !== "number" || typeof lat !== "number") return "a position must hold two numbers";
      if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return `position ${lng},${lat} is out of range`;
      if (points.length >= limit) return `more than ${limit} positions`;
      points.push({ lng, lat });
      return undefined;
    }
    for (const item of value) {
      const problem = positions(item, depth - 1);
      if (problem) return problem;
    }
    return undefined;
  };

  const depthOf: Record<string, number> = {
    Point: 0,
    MultiPoint: 1,
    LineString: 1,
    MultiLineString: 2,
    Polygon: 2,
    MultiPolygon: 3,
  };

  const geometry = (value: unknown, nesting: number): string | undefined => {
    if (value === null) return undefined;
    if (typeof value !== "object") return "geometry must be an object";
    const { type } = value as GeoJsonObject;
    if (!GEOMETRY_TYPES.has(type)) return `unknown geometry type '${String(type)}'`;
    if (type === "GeometryCollection") {
      if (nesting > 2) return "geometry collections nest too deeply";
      const geometries = (value as { geometries?: unknown }).geometries;
      if (!Array.isArray(geometries)) return "a GeometryCollection needs geometries";
      for (const item of geometries) {
        const problem = geometry(item, nesting + 1);
        if (problem) return problem;
      }
      return undefined;
    }
    return positions((value as { coordinates?: unknown }).coordinates, depthOf[type]!);
  };

  const feature = (value: unknown): string | undefined => {
    if (typeof value !== "object" || value === null || (value as GeoJsonObject).type !== "Feature") {
      return "features must be GeoJSON Features";
    }
    const { properties } = value as { properties?: unknown };
    if (properties !== undefined && properties !== null && typeof properties !== "object") {
      return "feature properties must be an object";
    }
    return geometry((value as { geometry?: unknown }).geometry, 0);
  };

  if (typeof data !== "object" || data === null) return fail("data must be a GeoJSON object");
  const { type } = data as GeoJsonObject;
  let problem: string | undefined;
  if (type === "FeatureCollection") {
    const features = (data as { features?: unknown }).features;
    if (!Array.isArray(features)) return fail("a FeatureCollection needs features");
    for (const item of features) {
      problem = feature(item);
      if (problem) break;
    }
  } else if (type === "Feature") {
    problem = feature(data);
  } else {
    problem = geometry(data, 0);
  }
  return problem ? fail(problem) : { ok: true, coordinates: points.length, points };
}

/** Wraps any GeoJSON object in a FeatureCollection, the shape a GeoJSON source holds. */
export function toFeatureCollection(data: GeoJsonObject): GeoJsonObject {
  if (data.type === "FeatureCollection") return data;
  if (data.type === "Feature") return { type: "FeatureCollection", features: [data] };
  return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: data }] };
}

const IMPERIAL_REGIONS = new Set(["US", "LR", "MM", "GB"]);

function prefersImperial(locale: string): boolean {
  try {
    const region = new Intl.Locale(locale).maximize().region;
    return region !== undefined && IMPERIAL_REGIONS.has(region);
  } catch {
    return false;
  }
}

/** '850 m', '12.4 km', or in imperial units '0.5 mi' and '320 ft'. */
export function formatDistance(
  meters: number,
  units?: "metric" | "imperial",
  locale = defaultLocale(),
): string {
  if (!Number.isFinite(meters)) return "";
  const system = units ?? (prefersImperial(locale) ? "imperial" : "metric");
  const number = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  if (system === "imperial") {
    const miles = meters / 1609.344;
    if (miles < 0.1) return `${number(Math.round(meters * 3.28084), 0)} ft`;
    return `${number(miles, miles < 10 ? 1 : 0)} mi`;
  }
  if (meters < 1000) return `${number(Math.round(meters / 10) * 10, 0)} m`;
  const km = meters / 1000;
  return `${number(km, km < 10 ? 1 : 0)} km`;
}

/** '45 s', '25 min', '1 h 5 min', '2 d 3 h'. */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
  const days = Math.floor(hours / 24);
  return hours % 24 === 0 ? `${days} d` : `${days} d ${hours % 24} h`;
}

function defaultLocale(): string {
  return typeof navigator !== "undefined" && navigator.language ? navigator.language : "en-US";
}
