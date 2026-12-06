/**
 * The Mapbox A2UI 1.0 catalog document. This object is the contract: renderers implement it, agents are
 * prompted and validated with it, and `dist/catalog.json` is this object written out.
 */
import {
  A2UI_PROTOCOL_VERSION,
  CUSTOM_STYLE_PATTERN,
  GEOJSON_LAYER_TYPES,
  ISOCHRONE_PROFILES,
  LIGHT_PRESETS,
  LIMITS,
  MAP_CONTROLS,
  MAP_STYLE_NAMES,
  MAPBOX_CATALOG_ID,
  MAPBOX_CATALOG_VERSION,
  ROUTE_PROFILES,
} from "./constants.ts";
import { CATALOG_INSTRUCTIONS } from "./instructions.ts";

export type JsonSchema = { [key: string]: unknown };

const common = (name: string) => ({ $ref: `common_types.json#/$defs/${name}` });
const local = (name: string) => ({ $ref: `#/$defs/${name}` });
const bindable = (literal: JsonSchema, description: string): JsonSchema => ({
  description,
  oneOf: [literal, common("DataBinding")],
});

const HEX_COLOR = "^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$";
const color = (what: string): JsonSchema => ({
  type: "string",
  pattern: HEX_COLOR,
  description: `${what} as #rgb or #rrggbb. Leave out to use the renderer's theme.`,
});

const defs: Record<string, JsonSchema> = {
  LngLat: {
    type: "object",
    description: "A position in WGS84 degrees.",
    properties: {
      lng: { type: "number", minimum: -180, maximum: 180, description: "Longitude in degrees." },
      lat: { type: "number", minimum: -90, maximum: 90, description: "Latitude in degrees." },
    },
    required: ["lng", "lat"],
    additionalProperties: false,
  },
  Place: {
    type: "object",
    description: "A named place shown as a marker, a list item or a card.",
    properties: {
      id: {
        type: "string",
        minLength: 1,
        maxLength: 64,
        description: "Stable id, unique within the list. Selection reports this id.",
      },
      name: { type: "string", minLength: 1, maxLength: LIMITS.name },
      lng: { type: "number", minimum: -180, maximum: 180, description: "Longitude in degrees." },
      lat: { type: "number", minimum: -90, maximum: 90, description: "Latitude in degrees." },
      description: { type: "string", maxLength: LIMITS.text, description: "One or two plain sentences." },
      address: { type: "string", maxLength: LIMITS.text },
      category: { type: "string", maxLength: 40, description: 'Short category label, such as "Museum".' },
      color: color("Marker colour"),
    },
    required: ["id", "name", "lng", "lat"],
    additionalProperties: false,
  },
  Waypoint: {
    type: "object",
    properties: {
      lng: { type: "number", minimum: -180, maximum: 180 },
      lat: { type: "number", minimum: -90, maximum: 90 },
      name: { type: "string", maxLength: LIMITS.name },
    },
    required: ["lng", "lat"],
    additionalProperties: false,
  },
  Route: {
    type: "object",
    description:
      "A route through two or more waypoints. The renderer requests it from the Mapbox Directions API, so the agent only supplies the stops.",
    properties: {
      id: { type: "string", maxLength: 64 },
      profile: { enum: [...ROUTE_PROFILES], default: "driving", description: "How the route is travelled." },
      waypoints: { type: "array", minItems: 2, maxItems: LIMITS.waypoints, items: local("Waypoint") },
      color: color("Line colour"),
    },
    required: ["waypoints"],
    additionalProperties: false,
  },
  Isochrone: {
    type: "object",
    description:
      "Areas reachable from a point within the given minutes, requested from the Mapbox Isochrone API by the renderer.",
    properties: {
      id: { type: "string", maxLength: 64 },
      center: local("LngLat"),
      profile: { enum: [...ISOCHRONE_PROFILES], default: "driving" },
      minutes: {
        type: "array",
        minItems: 1,
        maxItems: LIMITS.contours,
        items: { type: "integer", minimum: 1, maximum: 60 },
        description: "Travel times in minutes, such as [10, 20, 30].",
      },
      color: color("Fill colour"),
    },
    required: ["center", "minutes"],
    additionalProperties: false,
  },
  GeoJsonLayer: {
    type: "object",
    description: "Inline GeoJSON drawn as one layer. Remote data URLs are not accepted.",
    properties: {
      id: { type: "string", minLength: 1, maxLength: 64 },
      type: { enum: [...GEOJSON_LAYER_TYPES], description: "How the features are drawn." },
      data: {
        type: "object",
        description: "A GeoJSON FeatureCollection, Feature or Geometry (RFC 7946).",
        properties: {
          type: {
            enum: [
              "FeatureCollection",
              "Feature",
              "Point",
              "MultiPoint",
              "LineString",
              "MultiLineString",
              "Polygon",
              "MultiPolygon",
              "GeometryCollection",
            ],
          },
        },
        required: ["type"],
      },
      color: color("Layer colour"),
      opacity: { type: "number", minimum: 0, maximum: 1 },
      labelProperty: {
        type: "string",
        maxLength: 64,
        description: "Feature property shown when a feature is clicked.",
      },
    },
    required: ["id", "type", "data"],
    additionalProperties: false,
  },
  MapStyle: {
    description: `A Mapbox style: one of ${MAP_STYLE_NAMES.join(", ")}, or a mapbox://styles/<owner>/<id> URL the renderer allows.`,
    anyOf: [{ enum: [...MAP_STYLE_NAMES] }, { type: "string", pattern: CUSTOM_STYLE_PATTERN }],
  },
  DynamicLngLat: bindable(local("LngLat"), "A position, or a binding to one in the data model."),
  DynamicPlace: bindable(local("Place"), "A place, or a binding to one in the data model."),
  DynamicPlaceList: bindable(
    { type: "array", maxItems: LIMITS.places, items: local("Place") },
    "Places, or a binding to a list of them in the data model.",
  ),
  DynamicRoute: bindable(local("Route"), "A route, or a binding to one in the data model."),
  DynamicRouteList: bindable(
    { type: "array", maxItems: LIMITS.routes, items: local("Route") },
    "Routes, or a binding to a list of them.",
  ),
  DynamicIsochroneList: bindable(
    { type: "array", maxItems: LIMITS.isochrones, items: local("Isochrone") },
    "Isochrones, or a binding to a list of them.",
  ),
  DynamicGeoJsonLayerList: bindable(
    { type: "array", maxItems: LIMITS.layers, items: local("GeoJsonLayer") },
    "GeoJSON layers, or a binding to a list of them.",
  ),
};

/** Properties MapView and RouteMap share: what the map shows, how it looks, and how it reports back. */
const mapProperties: Record<string, JsonSchema> = {
  places: { ...local("DynamicPlaceList"), description: "Places drawn as markers." },
  center: {
    ...local("DynamicLngLat"),
    description:
      "Map centre. Leave out to fit the map to its content. When bound to the data model, the renderer writes the centre back after the user moves the map.",
  },
  zoom: {
    ...common("DynamicNumber"),
    description: "Zoom level from 0 (world) to 22 (building). Bound values are written back like center.",
  },
  bearing: { ...common("DynamicNumber"), description: "Rotation in degrees clockwise from north." },
  pitch: { ...common("DynamicNumber"), description: "Tilt in degrees, 0 to 85." },
  style: { ...local("MapStyle"), default: "standard" },
  lightPreset: {
    enum: [...LIGHT_PRESETS],
    description: "Time-of-day lighting for the standard styles. Leave out to follow the renderer's theme.",
  },
  projection: { enum: ["globe", "mercator"], default: "globe" },
  height: {
    type: "number",
    minimum: LIMITS.minHeight,
    maximum: LIMITS.maxHeight,
    default: 360,
    description: "Height in CSS pixels; the map fills the available width.",
  },
  interactive: {
    type: "boolean",
    default: true,
    description: "False shows a fixed map the user cannot move.",
  },
  controls: {
    type: "array",
    items: { enum: [...MAP_CONTROLS] },
    uniqueItems: true,
    default: ["navigation"],
  },
  numbered: {
    type: "boolean",
    default: false,
    description: "Label markers 1, 2, 3 in list order, to match a numbered PlaceList.",
  },
  selected: {
    ...common("DynamicString"),
    description:
      "Id of the selected place. Bind it to a data model path, and share the path with a PlaceList, so selecting in one selects in the other.",
  },
  isochrones: { ...local("DynamicIsochroneList"), description: "Reachable areas to draw." },
  layers: { ...local("DynamicGeoJsonLayerList"), description: "Inline GeoJSON layers to draw." },
  label: {
    ...common("DynamicString"),
    description: "Accessible name of the map, such as 'Map of museums in Paris'.",
  },
  onSelect: {
    ...common("Action"),
    description:
      "Runs after the user selects a place, once `selected` holds its id. Put {'@path': <the selected path>} in the event context to report which.",
  },
  onViewportChange: {
    ...common("Action"),
    description:
      "Runs after the user finishes moving the map, once bound center and zoom hold the new viewport.",
  },
};

function component(
  name: string,
  description: string,
  properties: Record<string, JsonSchema>,
  required: string[] = [],
): JsonSchema {
  return {
    type: "object",
    description,
    allOf: [
      common("ComponentCommon"),
      {
        type: "object",
        properties: { component: { const: name }, ...properties },
        required: ["component", ...required],
      },
    ],
    unevaluatedProperties: false,
  };
}

const components: Record<string, JsonSchema> = {
  MapView: component(
    "MapView",
    "An interactive Mapbox map with place markers, routes, isochrones and GeoJSON layers.",
    { ...mapProperties, routes: { ...local("DynamicRouteList"), description: "Routes to draw." } },
  ),
  RouteMap: component(
    "RouteMap",
    "A map built around one route, with its distance and travel time shown on the map.",
    {
      ...mapProperties,
      route: local("DynamicRoute"),
      summary: {
        ...common("DataBinding"),
        description:
          "Data model path the renderer writes {distanceMeters, durationSeconds, profile} to once the route is known.",
      },
    },
    ["route"],
  ),
  LocationCard: component(
    "LocationCard",
    "A card for one place: name, category, address, description and a small map.",
    {
      place: local("DynamicPlace"),
      showMap: { type: "boolean", default: true, description: "Show a small static map of the place." },
      style: { ...local("MapStyle"), default: "streets" },
      selected: {
        ...common("DynamicString"),
        description:
          "Selection path shared with a map or list; the card is highlighted when it holds this place's id.",
      },
      actionLabel: { ...common("DynamicString"), description: "Label of the card's button." },
      action: { ...common("Action"), description: "Runs when the card's button is pressed." },
    },
    ["place"],
  ),
  PlaceList: component(
    "PlaceList",
    "A selectable list of places, to pair with a MapView through a shared selection path.",
    {
      places: local("DynamicPlaceList"),
      selected: {
        ...common("DynamicString"),
        description: "Id of the selected place, written when the user picks one.",
      },
      numbered: { type: "boolean", default: true },
      emptyText: { ...common("DynamicString"), description: "Shown when there are no places." },
      onSelect: { ...common("Action"), description: "Runs after the user picks a place." },
    },
    ["places"],
  ),
  StaticMap: component(
    "StaticMap",
    "A map image from the Mapbox Static Images API, for previews, print and places without WebGL.",
    {
      alt: { ...common("DynamicString"), description: "Text alternative describing what the map shows." },
      places: {
        ...local("DynamicPlaceList"),
        description: `Places drawn as pins, at most ${LIMITS.staticMapPins}.`,
      },
      center: { ...local("DynamicLngLat"), description: "Map centre. Leave out to fit the pins." },
      zoom: common("DynamicNumber"),
      bearing: common("DynamicNumber"),
      pitch: common("DynamicNumber"),
      style: { ...local("MapStyle"), default: "streets" },
      width: { type: "integer", minimum: 1, maximum: LIMITS.staticMaxSize, default: 600 },
      height: { type: "integer", minimum: 1, maximum: LIMITS.staticMaxSize, default: 400 },
    },
    ["alt"],
  ),
};

function formatter(description: string, args: Record<string, JsonSchema>, required: string[]): JsonSchema {
  return {
    type: "object",
    description,
    returnType: "string",
    properties: {
      "@call": {},
      args: { type: "object", properties: args, required, unevaluatedProperties: false },
    },
    required: ["@call", "args"],
  };
}

const functions: Record<string, JsonSchema> = {
  formatDistance: formatter(
    "Formats a distance in metres for reading, such as '850 m' or '12.4 km', in the user's locale.",
    {
      meters: common("DynamicNumber"),
      units: { enum: ["metric", "imperial"], description: "Defaults to the user's locale." },
    },
    ["meters"],
  ),
  formatDuration: formatter(
    "Formats a duration in seconds for reading, such as '25 min' or '1 h 5 min'.",
    { seconds: common("DynamicNumber") },
    ["seconds"],
  ),
};
for (const [name, definition] of Object.entries(functions)) {
  (definition.properties as Record<string, JsonSchema>)["@call"] = { const: name };
}

/** The A2UI 1.0 catalog document. Call it for a fresh copy that the caller may change. */
export function mapboxCatalogDocument(): JsonSchema {
  return structuredClone({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: MAPBOX_CATALOG_ID,
    protocolVersion: A2UI_PROTOCOL_VERSION,
    catalogId: MAPBOX_CATALOG_ID,
    title: "Mapbox maps catalog",
    description:
      "Interactive Mapbox maps, routes, isochrones, place lists, location cards and static maps for agent-generated UI.",
    metadata: { extensions: { mapbox_catalog_version: MAPBOX_CATALOG_VERSION } },
    instructions: CATALOG_INSTRUCTIONS,
    components,
    functions,
    $defs: {
      ...defs,
      anyComponent: {
        oneOf: Object.keys(components).map((name) => ({ $ref: `#/components/${name}` })),
        discriminator: { propertyName: "component" },
      },
      anyFunction: { oneOf: Object.keys(functions).map((name) => ({ $ref: `#/functions/${name}` })) },
    },
  });
}

export const MAPBOX_COMPONENT_NAMES = Object.keys(components);
export const MAPBOX_FUNCTION_NAMES = Object.keys(functions);
