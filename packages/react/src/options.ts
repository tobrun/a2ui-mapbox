import type MapboxGl from "mapbox-gl";

/** The mapbox-gl default export. */
export type MapboxModule = typeof MapboxGl;
export type MapInstance = InstanceType<MapboxModule["Map"]>;
export type ColorScheme = "light" | "dark";

export interface MapInfo {
  surfaceId: string;
  componentId: string;
  component: "MapView" | "RouteMap";
}

/** How a host configures the renderer. Nothing here can be set by a payload. */
export interface MapboxRendererOptions {
  /**
   * A public access token (pk.*). Restrict it to your app's URLs in your Mapbox account. Without one, maps
   * render a text fallback that lists their places.
   */
  accessToken?: string;
  /**
   * The mapbox-gl module, when the host already imports it. Otherwise it is loaded on first use with
   * `import("mapbox-gl")`, so pages without a map never download it.
   */
  mapboxgl?: MapboxModule | (() => Promise<MapboxModule | { default: MapboxModule }>);
  /** Owners whose `mapbox://styles/<owner>/<id>` styles a payload may name. None by default. */
  allowedStyleOwners?: readonly string[];
  /** Base URL of the Mapbox APIs, for a proxy. Defaults to https://api.mapbox.com. */
  apiBaseUrl?: string;
  /** Turns off the renderer's own Directions and Isochrone requests. Routes and isochrones then show as unavailable. */
  services?: { directions?: boolean; isochrone?: boolean };
  /**
   * Light or dark, to pick a default light preset and marker colours. A function is read whenever the page
   * theme may have changed. Defaults to the `color-scheme` of the map's container.
   */
  colorScheme?: ColorScheme | (() => ColorScheme);
  /**
   * Require Ctrl or ⌘ to zoom with the wheel, and two fingers to pan on touch, so a map embedded in a page
   * never traps scrolling. On by default.
   */
  cooperativeGestures?: boolean;
  /** Locale for distances, durations and map labels. Defaults to the browser's. */
  locale?: string;
  /** Called with each map once it is created; return a function to run when it is removed. */
  onMapCreated?: (map: MapInstance, info: MapInfo) => void | (() => void);
  /** Called with problems a payload or the network caused, which the UI already shows in place. */
  onError?: (error: MapboxRendererError) => void;
  /** Used for Directions and Isochrone requests. Defaults to the global fetch. */
  fetch?: typeof fetch;
}

export interface MapboxRendererError {
  code: "NO_TOKEN" | "WEBGL" | "STYLE" | "MAP" | "DIRECTIONS" | "ISOCHRONE" | "LAYER";
  message: string;
  surfaceId?: string;
  componentId?: string;
}

export const DEFAULT_API_BASE_URL = "https://api.mapbox.com";
