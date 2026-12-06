/**
 * Values bound to the data model are not checked against the catalog schema, and agents can write anything
 * there. Every prop is therefore read through these functions, which keep what is valid and drop the rest.
 */
import {
  GEOJSON_LAYER_TYPES,
  ISOCHRONE_PROFILES,
  LIGHT_PRESETS,
  LIMITS,
  MAP_CONTROLS,
  ROUTE_PROFILES,
  checkGeoJson,
  isLngLat,
  type GeoJsonLayerSpec,
  type IsochroneSpec,
  type LightPreset,
  type LngLat,
  type MapControl,
  type Place,
  type RouteSpec,
  type Waypoint,
} from "@mapbox/a2ui-catalog";

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const text = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, max) : undefined;

const color = (value: unknown): string | undefined =>
  typeof value === "string" && HEX.test(value) ? value : undefined;

const oneOf = <T extends string>(values: readonly T[], value: unknown): T | undefined =>
  values.includes(value as T) ? (value as T) : undefined;

export const toNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

export const toBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

export const toText = (value: unknown, max: number = LIMITS.text) => text(value, max);

export const toLngLat = (value: unknown): LngLat | undefined =>
  isLngLat(value) ? { lng: value.lng, lat: value.lat } : undefined;

export function toPlace(value: unknown): Place | undefined {
  if (!isLngLat(value)) return undefined;
  const raw = value as unknown as Record<string, unknown>;
  const id = text(raw.id, 64);
  const name = text(raw.name, LIMITS.name);
  if (!id || !name) return undefined;
  const place: Place = { id, name, lng: value.lng, lat: value.lat };
  const description = text(raw.description, LIMITS.text);
  const address = text(raw.address, LIMITS.text);
  const category = text(raw.category, 40);
  const marker = color(raw.color);
  if (description) place.description = description;
  if (address) place.address = address;
  if (category) place.category = category;
  if (marker) place.color = marker;
  return place;
}

export function toPlaces(value: unknown): Place[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const places: Place[] = [];
  for (const item of value) {
    const place = toPlace(item);
    if (!place || seen.has(place.id)) continue;
    seen.add(place.id);
    places.push(place);
    if (places.length >= LIMITS.places) break;
  }
  return places;
}

function toWaypoint(value: unknown): Waypoint | undefined {
  if (!isLngLat(value)) return undefined;
  const name = text((value as unknown as Record<string, unknown>).name, LIMITS.name);
  return name ? { lng: value.lng, lat: value.lat, name } : { lng: value.lng, lat: value.lat };
}

export function toRoute(value: unknown, index: number): RouteSpec | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  const waypoints = Array.isArray(raw.waypoints)
    ? raw.waypoints
        .map(toWaypoint)
        .filter((w): w is Waypoint => w !== undefined)
        .slice(0, LIMITS.waypoints)
    : [];
  if (waypoints.length < 2) return undefined;
  return {
    id: text(raw.id, 64) ?? `route_${index + 1}`,
    profile: oneOf(ROUTE_PROFILES, raw.profile) ?? "driving",
    waypoints,
    ...(color(raw.color) ? { color: color(raw.color) } : {}),
  };
}

export const toRoutes = (value: unknown): RouteSpec[] =>
  (Array.isArray(value) ? value : [])
    .map(toRoute)
    .filter((r): r is RouteSpec => r !== undefined)
    .slice(0, LIMITS.routes);

export function toIsochrones(value: unknown): IsochroneSpec[] {
  if (!Array.isArray(value)) return [];
  const result: IsochroneSpec[] = [];
  for (const [index, item] of value.entries()) {
    if (typeof item !== "object" || item === null) continue;
    const raw = item as Record<string, unknown>;
    const center = toLngLat(raw.center);
    const minutes = Array.isArray(raw.minutes)
      ? raw.minutes
          .filter((m): m is number => Number.isInteger(m) && m >= 1 && m <= 60)
          .slice(0, LIMITS.contours)
      : [];
    if (!center || minutes.length === 0) continue;
    result.push({
      id: text(raw.id, 64) ?? `isochrone_${index + 1}`,
      center,
      profile: oneOf(ISOCHRONE_PROFILES, raw.profile) ?? "driving",
      minutes,
      ...(color(raw.color) ? { color: color(raw.color) } : {}),
    });
    if (result.length >= LIMITS.isochrones) break;
  }
  return result;
}

export interface CheckedLayer extends GeoJsonLayerSpec {
  points: LngLat[];
}

export function toLayers(value: unknown, onInvalid: (id: string, reason: string) => void): CheckedLayer[] {
  if (!Array.isArray(value)) return [];
  const result: CheckedLayer[] = [];
  const seen = new Set<string>();
  for (const item of value.slice(0, LIMITS.layers)) {
    if (typeof item !== "object" || item === null) continue;
    const raw = item as Record<string, unknown>;
    const id = text(raw.id, 64);
    const type = oneOf(GEOJSON_LAYER_TYPES, raw.type);
    if (!id || !type || seen.has(id)) continue;
    const checked = checkGeoJson(raw.data);
    if (!checked.ok) {
      onInvalid(id, checked.reason);
      continue;
    }
    seen.add(id);
    const opacity = toNumber(raw.opacity);
    result.push({
      id,
      type,
      data: raw.data as GeoJsonLayerSpec["data"],
      points: checked.points,
      ...(color(raw.color) ? { color: color(raw.color) } : {}),
      ...(opacity !== undefined ? { opacity: Math.min(1, Math.max(0, opacity)) } : {}),
      ...(text(raw.labelProperty, 64) ? { labelProperty: text(raw.labelProperty, 64) } : {}),
    });
  }
  return result;
}

export const toControls = (value: unknown): MapControl[] =>
  Array.isArray(value)
    ? [...new Set(value.filter((c): c is MapControl => MAP_CONTROLS.includes(c)))]
    : ["navigation"];

export const toLightPreset = (value: unknown): LightPreset | undefined => oneOf(LIGHT_PRESETS, value);

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
