/**
 * Complete A2UI 1.0 payloads that use the catalog, each on a surface whose default catalog is the A2UI basic
 * catalog, with the Mapbox components named through `@catalogId`. They document the catalog, serve as few-shot
 * examples for agents, and are the fixtures of the tests.
 */
import { A2UI_PROTOCOL_VERSION as V, MAPBOX_CATALOG_ID } from "./constants.ts";

export const BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

export interface CatalogExample {
  name: string;
  description: string;
  messages: Record<string, unknown>[];
}

const mapbox = { "@catalogId": MAPBOX_CATALOG_ID };

const surface = (
  surfaceId: string,
  components: Record<string, unknown>[],
  dataModel?: Record<string, unknown>,
): Record<string, unknown>[] => [
  { version: V, createSurface: { surfaceId, catalogId: BASIC_CATALOG_ID } },
  { version: V, updateComponents: { surfaceId, components } },
  ...(dataModel ? [{ version: V, updateDataModel: { surfaceId, path: "/", value: dataModel } }] : []),
];

export const PARIS_MUSEUMS = [
  {
    id: "louvre",
    name: "Musée du Louvre",
    category: "Museum",
    lng: 2.3376,
    lat: 48.8606,
    address: "Rue de Rivoli, 75001 Paris",
    description: "The world's most visited museum, home of the Mona Lisa.",
  },
  {
    id: "orsay",
    name: "Musée d'Orsay",
    category: "Museum",
    lng: 2.3266,
    lat: 48.86,
    address: "1 Rue de la Légion d'Honneur, 75007 Paris",
    description: "Impressionist masterpieces in a former railway station.",
  },
  {
    id: "pompidou",
    name: "Centre Pompidou",
    category: "Museum",
    lng: 2.3522,
    lat: 48.8607,
    address: "Place Georges-Pompidou, 75004 Paris",
    description: "Modern and contemporary art.",
  },
  {
    id: "rodin",
    name: "Musée Rodin",
    category: "Museum",
    lng: 2.3158,
    lat: 48.8553,
    address: "77 Rue de Varenne, 75007 Paris",
    description: "Sculptures in a mansion and its garden.",
  },
];

export const examples: CatalogExample[] = [
  {
    name: "place-picker",
    description: "A numbered list and a map that share one selection, and report it to the agent.",
    messages: surface(
      "place-picker",
      [
        { id: "root", component: "Column", children: ["title", "row"] },
        { id: "title", component: "Text", text: "Museums in Paris" },
        { id: "row", component: "Row", children: ["list", "map"] },
        {
          id: "list",
          component: "PlaceList",
          ...mapbox,
          places: { "@path": "/places" },
          selected: { "@path": "/selection/placeId" },
          onSelect: {
            event: { name: "place_selected", context: { placeId: { "@path": "/selection/placeId" } } },
          },
        },
        {
          id: "map",
          component: "MapView",
          ...mapbox,
          places: { "@path": "/places" },
          selected: { "@path": "/selection/placeId" },
          numbered: true,
          height: 420,
          controls: ["navigation", "scale"],
          label: "Map of museums in Paris",
          onSelect: {
            event: { name: "place_selected", context: { placeId: { "@path": "/selection/placeId" } } },
          },
        },
      ],
      { places: PARIS_MUSEUMS, selection: { placeId: "" } },
    ),
  },
  {
    name: "walking-route",
    description: "A walking route fetched by the renderer, with its distance and time bound into text.",
    messages: surface(
      "walking-route",
      [
        { id: "root", component: "Column", children: ["route", "facts"] },
        {
          id: "route",
          component: "RouteMap",
          ...mapbox,
          route: {
            id: "eiffel-louvre",
            profile: "walking",
            waypoints: [
              { lng: 2.2945, lat: 48.8584, name: "Eiffel Tower" },
              { lng: 2.3376, lat: 48.8606, name: "Louvre" },
            ],
          },
          summary: { "@path": "/route" },
          height: 400,
          label: "Walking route from the Eiffel Tower to the Louvre",
        },
        { id: "facts", component: "Row", children: ["distance", "duration"] },
        {
          id: "distance",
          component: "Text",
          text: {
            "@call": "formatDistance",
            catalogId: MAPBOX_CATALOG_ID,
            args: { meters: { "@path": "/route/distanceMeters" } },
          },
        },
        {
          id: "duration",
          component: "Text",
          text: {
            "@call": "formatDuration",
            catalogId: MAPBOX_CATALOG_ID,
            args: { seconds: { "@path": "/route/durationSeconds" } },
          },
        },
      ],
      { route: {} },
    ),
  },
  {
    name: "reachable-area",
    description: "Areas reachable on foot within 10, 20 and 30 minutes.",
    messages: surface("reachable-area", [
      {
        id: "root",
        component: "MapView",
        ...mapbox,
        style: "light",
        places: [{ id: "start", name: "Amsterdam Centraal", lng: 4.9003, lat: 52.3791 }],
        isochrones: [
          { id: "walk", center: { lng: 4.9003, lat: 52.3791 }, profile: "walking", minutes: [10, 20, 30] },
        ],
        height: 420,
        label: "Areas within 10, 20 and 30 minutes' walk of Amsterdam Centraal",
      },
    ]),
  },
  {
    name: "geojson-layers",
    description: "Inline GeoJSON: a polygon, a line and points, each clickable for its label.",
    messages: surface("geojson-layers", [
      {
        id: "root",
        component: "MapView",
        ...mapbox,
        style: "outdoors",
        projection: "mercator",
        height: 420,
        label: "Central Park with a loop path and two landmarks",
        layers: [
          {
            id: "park",
            type: "fill",
            color: "#2e7d32",
            opacity: 0.35,
            labelProperty: "name",
            data: {
              type: "Feature",
              properties: { name: "Central Park" },
              geometry: {
                type: "Polygon",
                coordinates: [
                  [
                    [-73.9819, 40.7681],
                    [-73.958, 40.8006],
                    [-73.9493, 40.7969],
                    [-73.9732, 40.7644],
                    [-73.9819, 40.7681],
                  ],
                ],
              },
            },
          },
          {
            id: "loop",
            type: "line",
            color: "#d84315",
            labelProperty: "name",
            data: {
              type: "Feature",
              properties: { name: "Reservoir loop" },
              geometry: {
                type: "LineString",
                coordinates: [
                  [-73.9665, 40.7851],
                  [-73.9592, 40.7887],
                  [-73.9586, 40.7843],
                  [-73.9648, 40.7818],
                  [-73.9665, 40.7851],
                ],
              },
            },
          },
          {
            id: "landmarks",
            type: "circle",
            color: "#6a1b9a",
            labelProperty: "name",
            data: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: { name: "Bethesda Fountain" },
                  geometry: { type: "Point", coordinates: [-73.9708, 40.7741] },
                },
                {
                  type: "Feature",
                  properties: { name: "Belvedere Castle" },
                  geometry: { type: "Point", coordinates: [-73.9691, 40.7794] },
                },
              ],
            },
          },
        ],
      },
    ]),
  },
  {
    name: "viewport-binding",
    description:
      "A map whose centre and zoom live in the data model, so the agent can move it and read it back.",
    messages: surface(
      "viewport-binding",
      [
        { id: "root", component: "Column", children: ["map", "where"] },
        {
          id: "map",
          component: "MapView",
          ...mapbox,
          center: { "@path": "/viewport/center" },
          zoom: { "@path": "/viewport/zoom" },
          height: 360,
          label: "Map you can move",
          onViewportChange: {
            event: {
              name: "viewport_changed",
              context: { center: { "@path": "/viewport/center" }, zoom: { "@path": "/viewport/zoom" } },
            },
          },
        },
        {
          id: "where",
          component: "Text",
          variant: "caption",
          text: {
            "@call": "formatString",
            args: { value: "Zoom level ${/viewport/zoom}" },
          },
        },
      ],
      { viewport: { center: { lng: -0.1276, lat: 51.5072 }, zoom: 10 } },
    ),
  },
  {
    name: "location-cards",
    description: "Location cards with a static map and an action, selected together with a map.",
    messages: surface(
      "location-cards",
      [
        { id: "root", component: "Row", children: ["cards", "map"] },
        { id: "cards", component: "Column", children: ["card_louvre", "card_orsay"] },
        {
          id: "card_louvre",
          component: "LocationCard",
          ...mapbox,
          place: { "@path": "/places/0" },
          selected: { "@path": "/selection/placeId" },
          actionLabel: "Plan a visit",
          action: { event: { name: "plan_visit", context: { placeId: "louvre" } } },
        },
        {
          id: "card_orsay",
          component: "LocationCard",
          ...mapbox,
          place: { "@path": "/places/1" },
          selected: { "@path": "/selection/placeId" },
          actionLabel: "Plan a visit",
          action: { event: { name: "plan_visit", context: { placeId: "orsay" } } },
        },
        {
          id: "map",
          component: "MapView",
          ...mapbox,
          places: { "@path": "/places" },
          selected: { "@path": "/selection/placeId" },
          height: 480,
        },
      ],
      { places: PARIS_MUSEUMS.slice(0, 2), selection: { placeId: "" } },
    ),
  },
  {
    name: "static-preview",
    description: "A static map image with numbered pins.",
    messages: surface("static-preview", [
      {
        id: "root",
        component: "StaticMap",
        ...mapbox,
        alt: "Four museums in central Paris",
        places: PARIS_MUSEUMS,
        width: 640,
        height: 360,
      },
    ]),
  },
];

export const findExample = (name: string): CatalogExample | undefined =>
  examples.find((e) => e.name === name);
