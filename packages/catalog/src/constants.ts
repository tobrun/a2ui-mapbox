/** The A2UI protocol version this catalog is written for. */
export const A2UI_PROTOCOL_VERSION = "1.0";

/**
 * Semantic version of the catalog. Minor and patch releases only add optional properties, components or
 * functions, so a payload written for 1.0.0 stays valid for every 1.x. A breaking change gets a new catalog id.
 */
export const MAPBOX_CATALOG_VERSION = "1.0.0";

/**
 * The id renderers advertise in `supportedCatalogIds` and agents name in `createSurface` or `@catalogId`. It is
 * also where the catalog is served: `catalogs/maps/v1/catalog.json` in this repository, kept in step with the
 * source by the build and checked by the unit tests. It never changes within v1.
 */
export const MAPBOX_CATALOG_ID =
  "https://raw.githubusercontent.com/tobrun/a2ui-mapbox/main/catalogs/maps/v1/catalog.json";

/** Ready-made Mapbox styles, by the short name a payload uses. */
export const MAP_STYLES = {
  standard: "mapbox://styles/mapbox/standard",
  "standard-satellite": "mapbox://styles/mapbox/standard-satellite",
  streets: "mapbox://styles/mapbox/streets-v12",
  outdoors: "mapbox://styles/mapbox/outdoors-v12",
  light: "mapbox://styles/mapbox/light-v11",
  dark: "mapbox://styles/mapbox/dark-v11",
  satellite: "mapbox://styles/mapbox/satellite-v9",
  "satellite-streets": "mapbox://styles/mapbox/satellite-streets-v12",
  "navigation-day": "mapbox://styles/mapbox/navigation-day-v1",
  "navigation-night": "mapbox://styles/mapbox/navigation-night-v1",
} as const;

export type MapStyleName = keyof typeof MAP_STYLES;
export const MAP_STYLE_NAMES = Object.keys(MAP_STYLES) as MapStyleName[];

/** Styles built on Mapbox Standard, which take a light preset and place custom layers in slots. */
export const STANDARD_STYLES: readonly MapStyleName[] = ["standard", "standard-satellite"];

/** A custom style a payload may name, such as `mapbox://styles/acme/clx0abc`. Renderers allow its owner first. */
export const CUSTOM_STYLE_PATTERN = "^mapbox://styles/[A-Za-z0-9_-]{1,64}/[A-Za-z0-9]{1,64}$";

export const LIGHT_PRESETS = ["day", "dawn", "dusk", "night"] as const;
export type LightPreset = (typeof LIGHT_PRESETS)[number];

export const ROUTE_PROFILES = ["driving", "driving-traffic", "walking", "cycling"] as const;
export type RouteProfile = (typeof ROUTE_PROFILES)[number];

export const ISOCHRONE_PROFILES = ["driving", "walking", "cycling"] as const;
export type IsochroneProfile = (typeof ISOCHRONE_PROFILES)[number];

export const MAP_CONTROLS = ["navigation", "fullscreen", "scale"] as const;
export type MapControl = (typeof MAP_CONTROLS)[number];

export const GEOJSON_LAYER_TYPES = ["circle", "line", "fill", "heatmap"] as const;
export type GeoJsonLayerType = (typeof GEOJSON_LAYER_TYPES)[number];

/** Bounds a payload is held to, so one message can never make a renderer do unbounded work. */
export const LIMITS = {
  places: 200,
  routes: 4,
  waypoints: 25,
  isochrones: 4,
  contours: 4,
  layers: 8,
  /** Coordinates across every feature of one GeoJSON layer. */
  layerCoordinates: 50_000,
  staticMapPins: 50,
  text: 280,
  name: 120,
  minHeight: 120,
  maxHeight: 1200,
  staticMaxSize: 1280,
} as const;
