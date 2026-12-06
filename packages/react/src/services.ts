/** Directions and Isochrone requests the renderer makes on behalf of a payload, cached and cancellable. */
import {
  isLngLat,
  type GeoJsonObject,
  type IsochroneSpec,
  type RouteProfile,
  type RouteSpec,
} from "@mapbox/a2ui-catalog";
import { DEFAULT_API_BASE_URL, type MapboxRendererOptions } from "./options.ts";

export interface RouteResult {
  geometry: GeoJsonObject;
  distanceMeters: number;
  durationSeconds: number;
  profile: RouteProfile;
}

export interface IsochroneResult {
  /** One polygon feature per contour, largest first, each with a `minutes` property. */
  features: GeoJsonObject;
}

const MAX_CACHE = 64;
const cache = new Map<string, unknown>();

function remember<T>(key: string, value: T): T {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
  return value;
}

const round = (value: number) => Math.round(value * 1e6) / 1e6;

export class ServiceError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function getJson(url: URL, options: MapboxRendererOptions, signal: AbortSignal): Promise<unknown> {
  const response = await (options.fetch ?? fetch)(url, { signal });
  if (!response.ok) {
    let detail = "";
    try {
      detail = ((await response.json()) as { message?: string }).message ?? "";
    } catch {
      // the body is not JSON
    }
    throw new ServiceError(detail || `request failed with status ${response.status}`, response.status);
  }
  return response.json();
}

function endpoint(options: MapboxRendererOptions, path: string): URL {
  const base = (options.apiBaseUrl ?? DEFAULT_API_BASE_URL).replace(/\/+$/, "");
  const url = new URL(`${base}${path}`);
  url.searchParams.set("access_token", options.accessToken ?? "");
  return url;
}

export async function fetchRoute(
  route: RouteSpec,
  options: MapboxRendererOptions,
  signal: AbortSignal,
): Promise<RouteResult> {
  const profile = route.profile ?? "driving";
  const stops = route.waypoints.filter(isLngLat);
  if (stops.length < 2) throw new ServiceError("a route needs at least two valid waypoints");
  const coordinates = stops.map((p) => `${round(p.lng)},${round(p.lat)}`).join(";");
  const key = `route:${options.apiBaseUrl ?? ""}:${profile}:${coordinates}`;
  const cached = cache.get(key) as RouteResult | undefined;
  if (cached) return remember(key, cached);

  const url = endpoint(options, `/directions/v5/mapbox/${profile}/${coordinates}`);
  url.searchParams.set("geometries", "geojson");
  url.searchParams.set("overview", "full");
  url.searchParams.set("steps", "false");
  const body = (await getJson(url, options, signal)) as {
    code?: string;
    message?: string;
    routes?: { geometry: GeoJsonObject; distance: number; duration: number }[];
  };
  const best = body.routes?.[0];
  if (body.code !== "Ok" || !best)
    throw new ServiceError(body.message ?? `no route found (${body.code ?? "unknown"})`);
  return remember(key, {
    geometry: best.geometry,
    distanceMeters: best.distance,
    durationSeconds: best.duration,
    profile,
  });
}

export async function fetchIsochrone(
  isochrone: IsochroneSpec,
  options: MapboxRendererOptions,
  signal: AbortSignal,
): Promise<IsochroneResult> {
  if (!isLngLat(isochrone.center)) throw new ServiceError("an isochrone needs a valid center");
  const profile = isochrone.profile ?? "driving";
  const minutes = [...new Set(isochrone.minutes.filter((m) => Number.isInteger(m) && m >= 1 && m <= 60))]
    .sort((a, b) => a - b)
    .slice(0, 4);
  if (minutes.length === 0) throw new ServiceError("an isochrone needs travel times from 1 to 60 minutes");
  const center = `${round(isochrone.center.lng)},${round(isochrone.center.lat)}`;
  const key = `isochrone:${options.apiBaseUrl ?? ""}:${profile}:${center}:${minutes.join(",")}`;
  const cached = cache.get(key) as IsochroneResult | undefined;
  if (cached) return remember(key, cached);

  const url = endpoint(options, `/isochrone/v1/mapbox/${profile}/${center}`);
  url.searchParams.set("contours_minutes", minutes.join(","));
  url.searchParams.set("polygons", "true");
  url.searchParams.set("denoise", "1");
  const body = (await getJson(url, options, signal)) as {
    features?: { properties?: { contour?: number } }[];
  };
  if (!Array.isArray(body.features)) throw new ServiceError("the isochrone response holds no areas");
  const features = body.features.map((feature) => ({
    ...feature,
    properties: { minutes: feature.properties?.contour ?? 0 },
  }));
  features.sort((a, b) => b.properties.minutes - a.properties.minutes);
  return remember(key, { features: { type: "FeatureCollection", features } });
}

/** For tests. */
export const clearServiceCache = () => cache.clear();
