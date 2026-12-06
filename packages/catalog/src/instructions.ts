import { LIMITS, MAP_STYLE_NAMES } from "./constants.ts";

/** Guidance for the model writing payloads, carried in the catalog's `instructions` field. */
export const CATALOG_INSTRUCTIONS = `
Use these components to show places, routes and areas on a Mapbox map.

- Coordinates are WGS84 degrees with separate \`lng\` and \`lat\` numbers, never a [lat, lng] pair. Longitude comes first in GeoJSON only.
- Give every place a short stable \`id\` (such as "louvre") and a \`name\`. Use only coordinates you know or were given; do not guess.
- Leave out \`center\` and \`zoom\` to let the map fit its places, routes and areas. Set them only to show a specific view.
- For directions, give a \`RouteMap\` the stops as waypoints; the renderer fetches the road geometry, distance and duration. Do not invent route geometry.
- For "what can I reach in N minutes", add an isochrone with the start point and up to ${LIMITS.contours} travel times.
- To let the user pick a place, bind \`selected\` of a MapView and a PlaceList to the same data model path, such as {"@path": "/selection/placeId"}, and give onSelect an event whose context reads that path.
- Bind \`center\` and \`zoom\` to the data model when you want to move the map later with updateDataModel, or read where the user moved it.
- Styles: ${MAP_STYLE_NAMES.join(", ")}. The default "standard" suits most maps; use "standard-satellite" for imagery and "outdoors" for terrain.
- Prefer StaticMap for a small preview that does not need interaction.
- At most ${LIMITS.places} places per map, ${LIMITS.routes} routes and ${LIMITS.layers} GeoJSON layers. Text is plain; markup is shown as written.

Example, a list and a map that select together:
[
  {"id": "root", "component": "Row", "children": ["list", "map"]},
  {"id": "list", "component": "PlaceList", "places": {"@path": "/places"}, "selected": {"@path": "/selection/placeId"}},
  {"id": "map", "component": "MapView", "places": {"@path": "/places"}, "selected": {"@path": "/selection/placeId"}, "numbered": true,
   "onSelect": {"event": {"name": "place_selected", "context": {"placeId": {"@path": "/selection/placeId"}}}}}
]
`.trim();
