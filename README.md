# a2ui-mapbox

An [A2UI](https://a2ui.org) 1.0 catalog of Mapbox components, and a React renderer for it.
An agent describes a map, a route, a reachable area or a list of places as A2UI messages, and any surface that registers this catalog draws them with Mapbox GL JS.
The agent never writes markup or code: it sends data, which the renderer checks before it draws anything.

## Screenshots

Rendered by the browser tests from the example payloads, against Mapbox.

| | |
|---|---|
| ![A PlaceList and a MapView sharing one selection, with the selected museum's popup open](docs/screenshots/place-picker.png) | ![The same place picker on a dark page, with the Standard style's night light preset](docs/screenshots/place-picker-dark.png) |
| `PlaceList` and `MapView` share one selection path. | On a dark page, maps switch to the night light preset. |
| ![A walking RouteMap from the Eiffel Tower to the Louvre with its distance and time](docs/screenshots/walking-route.png) | ![Areas reachable on foot from Amsterdam Centraal within 10, 20 and 30 minutes](docs/screenshots/reachable-area.png) |
| `RouteMap` fetches a walking route and writes its summary to the data model. | Isochrones of 10, 20 and 30 minutes on foot. |
| ![GeoJSON fill, line and circle layers in Central Park](docs/screenshots/geojson-layers.png) | ![Two LocationCards with static map thumbnails next to a MapView](docs/screenshots/location-cards.png) |
| Inline GeoJSON layers, each feature clickable for its label. | `LocationCard`s with Static Images thumbnails and an action. |
| ![A MapView whose center and zoom are bound to the data model, over London](docs/screenshots/viewport-binding.png) | ![A StaticMap of four numbered museums in Paris](docs/screenshots/static-preview.png) |
| Center and zoom bound to the data model, both ways. | `StaticMap`: a Static Images API picture, no WebGL. |

## Packages

| Package | Contents |
|---|---|
| `@mapbox/a2ui-catalog` | The catalog document, its agent instructions, TypeScript types, geometry helpers, a Static Images URL builder and example payloads. No runtime dependencies. |
| `@mapbox/a2ui-react` | `createMapboxCatalog(options)`, the renderer for `@a2ui/react`, and `styles.css`. |
| `apps/playground` | Every example rendered as a host app would, next to a stand-in for the agent. |
| `e2e` | Browser tests against Mapbox, with the playground. |

## Components

| Component | What it shows | Writes back | Actions |
|---|---|---|---|
| `MapView` | Interactive map with places, routes, isochrones and GeoJSON layers | `selected`, `center`, `zoom`, `bearing`, `pitch` | `onSelect`, `onViewportChange` |
| `RouteMap` | One route along streets between waypoints, with its distance and time | `selected`, `summary` | `onSelect`, `onViewportChange` |
| `PlaceList` | Numbered list of places that shares its selection with a map | `selected` | `onSelect` |
| `LocationCard` | One place with a static map thumbnail and an optional button | | `action` |
| `StaticMap` | A Static Images API picture, for previews and places where WebGL is unwelcome | | |

The catalog also defines two functions, `formatDistance` and `formatDuration`, for `Text` components that show a route summary from the data model.
Props that take data accept a literal or a `{"@path": ...}` binding, so a map, a list and a card can share one selection path.

## Catalog id and composition

The catalog id is `https://raw.githubusercontent.com/tobrun/a2ui-mapbox/main/catalogs/maps/v1/catalog.json`, exported as `MAPBOX_CATALOG_ID`.
Surfaces keep their own default catalog, such as the A2UI basic catalog, and name this one per component with `@catalogId`:

```json
{
  "version": "1.0",
  "updateComponents": {
    "surfaceId": "trip",
    "components": [
      { "id": "root", "component": "Row", "children": ["list", "map"] },
      {
        "id": "list",
        "@catalogId": "https://raw.githubusercontent.com/tobrun/a2ui-mapbox/main/catalogs/maps/v1/catalog.json",
        "component": "PlaceList",
        "places": { "@path": "/places" },
        "selected": { "@path": "/selection/placeId" }
      },
      {
        "id": "map",
        "@catalogId": "https://raw.githubusercontent.com/tobrun/a2ui-mapbox/main/catalogs/maps/v1/catalog.json",
        "component": "MapView",
        "places": { "@path": "/places" },
        "selected": { "@path": "/selection/placeId" },
        "onSelect": {
          "event": { "name": "place_selected", "context": { "placeId": { "@path": "/selection/placeId" } } }
        }
      }
    ]
  }
}
```

The id is also where the catalog is served from: [`catalogs/maps/v1/catalog.json`](catalogs/maps/v1/catalog.json) on `main`.
`pnpm build` rewrites that file from the source, and a unit test fails when the committed copy is out of date.
Within v1 the catalog only gains optional properties, components and functions; a breaking change gets a new path and id.
In code, the catalog is `mapboxCatalogDocument()`, also exported as `@mapbox/a2ui-catalog/catalog.json`.
`CATALOG_INSTRUCTIONS` is prompt text for the agent that describes the components, their limits and one worked example.

## Agent side

Validate what the agent produces against both catalogs before sending it:

```ts
import { InMemoryCatalogProvider, validatePayload } from "@a2ui/agent";
import { mapboxCatalogDocument } from "@mapbox/a2ui-catalog";

const mapbox = new InMemoryCatalogProvider(mapboxCatalogDocument()).load();
validatePayload([basicCatalog, mapbox], messages);
```

## Renderer

```tsx
import "mapbox-gl/dist/mapbox-gl.css";
import "@mapbox/a2ui-react/styles.css";
import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { createMapboxCatalog } from "@mapbox/a2ui-react";

const maps = createMapboxCatalog({ accessToken: "pk...." });
const processor = new MessageProcessor([basicCatalog, maps.catalog]);
```

`@a2ui/react`, `@a2ui/web_core`, `mapbox-gl` and `react` are peer dependencies: a page must have one copy of each.
`mapbox-gl` is loaded with a dynamic import the first time a map is drawn, unless the host passes its own module as `mapboxgl`.

| Option | Default | Purpose |
|---|---|---|
| `accessToken` | none | A public token. Without one, maps list their places as text. |
| `mapboxgl` | `import("mapbox-gl")` | The module, or a function that loads it. |
| `allowedStyleOwners` | none | Owners whose `mapbox://styles/<owner>/<id>` styles a payload may name. |
| `apiBaseUrl` | `https://api.mapbox.com` | For a proxy. |
| `services` | both on | Turns the renderer's Directions or Isochrone requests off. |
| `colorScheme` | the container's `color-scheme` | Picks the `day` or `night` light preset. |
| `cooperativeGestures` | `true` | Embedded maps never trap page scrolling. |
| `locale` | the browser's | Units for distances, and map label language. |
| `onMapCreated` | | Receives each map instance, and may return a cleanup. |
| `onError` | | Receives problems the UI already shows in place, with a code. |
| `fetch` | global `fetch` | For Directions and Isochrone requests. |

## Theming

Components draw with CSS custom properties, so a host themes them with CSS alone.
Set any of these on an ancestor of the surface:

`--mbx-a2ui-accent`, `--mbx-a2ui-on-accent`, `--mbx-a2ui-series-2`, `--mbx-a2ui-series-3`, `--mbx-a2ui-series-4`, `--mbx-a2ui-surface`, `--mbx-a2ui-surface-2`, `--mbx-a2ui-text`, `--mbx-a2ui-muted`, `--mbx-a2ui-border`, `--mbx-a2ui-radius`, `--mbx-a2ui-font`.

The defaults follow the page's `color-scheme` through `light-dark()`.
Routes, isochrones and layers resolve these properties to concrete colours, and follow theme changes on the page.
They keep full brightness under the Standard style's night light preset.

## Safety

- Every value is checked when it is drawn, because values bound to the data model are never checked against the catalog schema.
- Invalid places, waypoints and layers are dropped, and the rest still render.
- Names, descriptions and labels are only ever set as text, never parsed as markup.
- Payloads choose from named styles; a `mapbox://` style is drawn only when the host allows its owner.
- Sizes are bounded: 200 places, 4 routes of up to 25 waypoints, 4 isochrones, 8 GeoJSON layers with up to 50,000 coordinates, and 1280 pixel static images.
- The token comes from the host, never from a payload, and is not written into the data model or actions.
- Directions and Isochrone results are cached and cancelled when no longer needed.

## Development

```sh
pnpm install
cp .env.example .env   # set MAPBOX_ACCESS_TOKEN to a public token
pnpm dev               # the playground, on http://localhost:5180
pnpm build             # both packages, into their dist folders
pnpm test              # unit tests
pnpm typecheck
pnpm lint
pnpm --filter @mapbox/a2ui-e2e exec playwright install chromium   # once
pnpm e2e               # browser tests, against Mapbox
```

The playground reads the packages from source.
Apps that link these packages, such as [genui](../genui), read `dist`, so run `pnpm build` after a change.

`pnpm screenshots` regenerates the images in `docs/screenshots` once every map, route and image has loaded.
The playground takes query parameters for testing: `example=<name>`, `token=none`, `scheme=dark` and `cooperative=off`.

## Open items

- The packages are not published to npm yet.
