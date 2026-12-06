/**
 * The Mapbox catalog for the A2UI React renderer. Component and function schemas come from the catalog
 * document itself, so the renderer accepts exactly what the published catalog describes.
 */
import type { FC } from "react";
import {
  createComponentImplementation,
  useA2uiSurface,
  type ReactComponentImplementation,
} from "@a2ui/react";
import { Catalog, createFunctionImplementation, type FunctionImplementation } from "@a2ui/web_core";
import {
  A2UI_PROTOCOL_VERSION,
  MAPBOX_CATALOG_ID,
  formatDistance,
  formatDuration,
  mapboxCatalogDocument,
} from "@mapbox/a2ui-catalog";
import { LocationCard, PlaceList, StaticMap } from "./components.tsx";
import { MapCanvas, type MapCanvasProps } from "./map/MapCanvas.tsx";
import type { MapboxRendererOptions } from "./options.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- props are resolved by the A2UI binder
type ResolvedProps = any;
type View = FC<{ props: ResolvedProps; context: { componentModel: { id: string } } }>;

/** The catalog document, loaded once: its components carry the schemas the binder resolves props with. */
let source: ReturnType<typeof Catalog.fromJson> | undefined;
const sourceCatalog = () => (source ??= Catalog.fromJson(mapboxCatalogDocument() as never));

export interface MapboxCatalog {
  /** Pass to `MessageProcessor` next to your other catalogs. */
  catalog: Catalog<ReactComponentImplementation>;
  /** The implementations alone, to merge into a catalog of your own under another id. */
  components: ReactComponentImplementation[];
  functions: FunctionImplementation[];
}

/**
 * Creates the Mapbox catalog with the host's options. Create it once per set of options, outside render: maps
 * are recreated when the options object changes.
 */
export function createMapboxCatalog(options: MapboxRendererOptions = {}): MapboxCatalog {
  const api = sourceCatalog();

  const mapView = (name: "MapView" | "RouteMap"): View =>
    function MapComponent({ props, context }) {
      const surface = useA2uiSurface();
      return (
        <MapCanvas
          props={props as MapCanvasProps}
          options={options}
          identity={{ surfaceId: surface?.id ?? "", componentId: context.componentModel.id, component: name }}
        />
      );
    };

  const views: Record<string, View> = {
    MapView: mapView("MapView"),
    RouteMap: mapView("RouteMap"),
    LocationCard: ({ props }) => <LocationCard props={props} options={options} />,
    PlaceList: ({ props }) => <PlaceList props={props} />,
    StaticMap: ({ props }) => <StaticMap props={props} options={options} />,
  };

  const components = Object.entries(views).map(([name, View]) => {
    const component = api.components.get(name);
    if (!component) throw new Error(`The Mapbox catalog document has no component ${name}`);
    return createComponentImplementation({ name, schema: component.schema }, ({ props, context }) => (
      <View props={props} context={context as never} />
    ));
  });

  const fn = (name: string) => {
    const definition = api.functions.get(name);
    if (!definition) throw new Error(`The Mapbox catalog document has no function ${name}`);
    return { name, returnType: "string" as const, schema: definition.schema };
  };
  const functions = [
    createFunctionImplementation(fn("formatDistance"), (args: Record<string, unknown>) =>
      typeof args.meters === "number"
        ? formatDistance(
            args.meters,
            args.units === "imperial" || args.units === "metric" ? args.units : undefined,
            options.locale,
          )
        : "",
    ),
    createFunctionImplementation(fn("formatDuration"), (args: Record<string, unknown>) =>
      typeof args.seconds === "number" ? formatDuration(args.seconds) : "",
    ),
  ];

  return {
    catalog: new Catalog(MAPBOX_CATALOG_ID, A2UI_PROTOCOL_VERSION, components, functions),
    components,
    functions,
  };
}
