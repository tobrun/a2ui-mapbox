/** Builds Mapbox Static Images API URLs from StaticMap and LocationCard props. */
import { LIMITS, MAP_STYLES, type MapStyleName } from "./constants.ts";
import { isLngLat, resolveStyle } from "./geo.ts";
import type { LngLat, Place } from "./types.ts";

export interface StaticMapRequest {
  accessToken: string;
  places?: readonly Place[];
  center?: LngLat;
  zoom?: number;
  bearing?: number;
  pitch?: number;
  style?: string;
  width?: number;
  height?: number;
  /** Pin colour without '#', used when a place has none. */
  pinColor?: string;
  numbered?: boolean;
  allowedStyleOwners?: readonly string[];
  /** Defaults to https://api.mapbox.com; point it at a proxy to keep requests on your own origin. */
  apiBaseUrl?: string;
}

export type StaticMapUrl =
  { ok: true; url: string; width: number; height: number } | { ok: false; reason: string };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 1e5) / 1e5;
const hex = (color: string | undefined) =>
  color && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color.slice(1) : undefined;

/** Static Images API URL, or the reason none can be built. The URL carries the access token. */
export function staticMapUrl(request: StaticMapRequest): StaticMapUrl {
  if (!request.accessToken) return { ok: false, reason: "no access token" };
  const style = resolveStyle(request.style, request.allowedStyleOwners, "streets");
  if (!style.ok) return style;
  const stylePath = style.url.replace("mapbox://styles/", "");

  const width = Math.round(clamp(request.width ?? 600, 1, LIMITS.staticMaxSize));
  const height = Math.round(clamp(request.height ?? 400, 1, LIMITS.staticMaxSize));
  const fallbackColor = hex(`#${request.pinColor ?? ""}`) ?? "4264fb";

  const places = (request.places ?? []).filter(isLngLat).slice(0, LIMITS.staticMapPins);
  const pins = places.map((place, index) => {
    const label = request.numbered && index < 99 ? `${index + 1}` : "";
    const marker = label ? `pin-s-${label}` : "pin-s";
    return `${marker}+${hex(place.color) ?? fallbackColor}(${round(place.lng)},${round(place.lat)})`;
  });

  let position: string;
  if (isLngLat(request.center)) {
    const zoom = clamp(request.zoom ?? 12, 0, 22);
    const parts = [round(request.center.lng), round(request.center.lat), round(zoom)];
    const bearing = request.bearing ?? 0;
    const pitch = clamp(request.pitch ?? 0, 0, 60);
    if (bearing || pitch) parts.push(round(((bearing % 360) + 360) % 360), round(pitch));
    position = parts.join(",");
  } else if (pins.length > 0) {
    position = "auto";
  } else {
    return { ok: false, reason: "a static map needs a center or at least one place" };
  }

  const overlay = pins.length > 0 ? `${pins.join(",")}/` : "";
  const base = (request.apiBaseUrl ?? "https://api.mapbox.com").replace(/\/+$/, "");
  const query = new URLSearchParams({ access_token: request.accessToken });
  if (position === "auto") query.set("padding", "40");
  const url = `${base}/styles/v1/${stylePath}/static/${overlay}${position}/${width}x${height}@2x?${query}`;
  return { ok: true, url, width, height };
}

export const isMapStyleName = (value: unknown): value is MapStyleName =>
  typeof value === "string" && Object.hasOwn(MAP_STYLES, value);
