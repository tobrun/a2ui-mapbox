/**
 * Draws routes, isochrones and GeoJSON layers into a map. Every source and layer the renderer adds is named
 * with a prefix per overlay kind, so each kind can be replaced on its own and the basemap is never touched.
 */
import { toFeatureCollection, type GeoJsonObject } from "@mapbox/a2ui-catalog";
import type { MapInstance } from "../options.ts";
import type { CheckedLayer } from "../sanitize.ts";
import type { IsochroneResult, RouteResult } from "../services.ts";

export const PREFIX = "mbx-a2ui";

export interface Placement {
  /** Mapbox Standard: custom layers go in its middle slot, under labels and 3D buildings. */
  standard: boolean;
}

type AnyLayer = Parameters<MapInstance["addLayer"]>[0];

/**
 * Runs `draw` once the map's style can take sources and layers: now, or when the style finishes (re)loading.
 * Returns a cleanup that cancels a pending run, or undoes a finished one with the cleanup `draw` returned.
 */
export function whenStyleReady(map: MapInstance, draw: () => void | (() => void)): () => void {
  let cancelled = false;
  let undo: void | (() => void);
  const attempt = () => {
    if (cancelled || !map.isStyleLoaded()) return;
    map.off("styledata", attempt);
    map.off("idle", attempt);
    undo = draw();
  };
  if (map.isStyleLoaded()) undo = draw();
  else {
    map.on("styledata", attempt);
    map.on("idle", attempt);
  }
  return () => {
    cancelled = true;
    map.off("styledata", attempt);
    map.off("idle", attempt);
    if (typeof undo === "function") undo();
  };
}

/** Removes every layer and source whose id starts with `prefix`. */
export function clearOverlay(map: MapInstance, prefix: string): void {
  if (!map.getStyle()) return;
  for (const layer of [...(map.getStyle().layers ?? [])].reverse()) {
    if (layer.id.startsWith(prefix)) map.removeLayer(layer.id);
  }
  for (const id of Object.keys(map.getStyle().sources ?? {})) {
    if (id.startsWith(prefix)) map.removeSource(id);
  }
}

/** In classic styles, the first symbol layer, so overlays draw under the labels. */
function beforeLabels(map: MapInstance): string | undefined {
  return map.getStyle().layers?.find((layer) => layer.type === "symbol" && !layer.id.startsWith(PREFIX))?.id;
}

const EMISSIVE: Partial<Record<string, string>> = {
  line: "line-emissive-strength",
  fill: "fill-emissive-strength",
  circle: "circle-emissive-strength",
};

/**
 * Adds an overlay layer at full brightness: the Standard style's light presets would otherwise darken it with
 * the basemap, and a route drawn in the theme's accent would turn near black at night.
 */
function add(map: MapInstance, layer: AnyLayer, placement: Placement): void {
  const emissive = EMISSIVE[layer.type];
  const lit = (
    emissive ? { ...layer, paint: { ...(layer as { paint?: object }).paint, [emissive]: 1 } } : layer
  ) as AnyLayer;
  if (placement.standard) map.addLayer({ ...lit, slot: "middle" } as AnyLayer);
  else map.addLayer(lit, beforeLabels(map));
}

const LINE_WIDTH = 6;
const CASING_WIDTH = 9;
const DOT_SPACING = 12;

export function drawRoutes(
  map: MapInstance,
  routes: { result: RouteResult; color: string }[],
  casing: string,
  placement: Placement,
): void {
  const prefix = `${PREFIX}-route`;
  clearOverlay(map, prefix);
  routes.forEach(({ result, color }, index) => {
    const id = `${prefix}-${index}`;
    map.addSource(id, { type: "geojson", data: toFeatureCollection(result.geometry) as never });
    // Walking routes are dotted: round caps on zero-length dashes make dots, and the casing's dots sit under
    // the line's because both repeat every DOT_SPACING pixels.
    const dotted = result.profile === "walking";
    add(
      map,
      {
        id: `${id}-casing`,
        type: "line",
        source: id,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": casing,
          "line-width": CASING_WIDTH,
          "line-opacity": 0.9,
          ...(dotted ? { "line-dasharray": [0, DOT_SPACING / CASING_WIDTH] } : {}),
        },
      },
      placement,
    );
    add(
      map,
      {
        id: `${id}-line`,
        type: "line",
        source: id,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": color,
          "line-width": LINE_WIDTH,
          ...(dotted ? { "line-dasharray": [0, DOT_SPACING / LINE_WIDTH] } : {}),
        },
      },
      placement,
    );
  });
}

export function drawIsochrones(
  map: MapInstance,
  isochrones: { result: IsochroneResult; color: string }[],
  placement: Placement,
): void {
  const prefix = `${PREFIX}-isochrone`;
  clearOverlay(map, prefix);
  isochrones.forEach(({ result, color }, index) => {
    const id = `${prefix}-${index}`;
    map.addSource(id, { type: "geojson", data: result.features as never });
    add(
      map,
      {
        id: `${id}-fill`,
        type: "fill",
        source: id,
        paint: { "fill-color": color, "fill-opacity": 0.16 },
      },
      placement,
    );
    add(
      map,
      {
        id: `${id}-outline`,
        type: "line",
        source: id,
        paint: { "line-color": color, "line-width": 1.5, "line-opacity": 0.85 },
      },
      placement,
    );
  });
}

/** Draws GeoJSON layers and returns the ids of the layers that answer clicks. */
export function drawLayers(
  map: MapInstance,
  layers: { layer: CheckedLayer; color: string }[],
  placement: Placement,
): string[] {
  const prefix = `${PREFIX}-layer`;
  clearOverlay(map, prefix);
  const clickable: string[] = [];
  layers.forEach(({ layer, color }, index) => {
    const id = `${prefix}-${index}`;
    const opacity = layer.opacity;
    map.addSource(id, { type: "geojson", data: toFeatureCollection(layer.data as GeoJsonObject) as never });
    const style: AnyLayer =
      layer.type === "fill"
        ? {
            id: `${id}-fill`,
            type: "fill",
            source: id,
            paint: { "fill-color": color, "fill-opacity": opacity ?? 0.35 },
          }
        : layer.type === "line"
          ? {
              id: `${id}-line`,
              type: "line",
              source: id,
              layout: { "line-join": "round", "line-cap": "round" },
              paint: { "line-color": color, "line-width": 3, "line-opacity": opacity ?? 1 },
            }
          : layer.type === "circle"
            ? {
                id: `${id}-circle`,
                type: "circle",
                source: id,
                paint: {
                  "circle-color": color,
                  "circle-radius": 7,
                  "circle-stroke-width": 2,
                  "circle-stroke-color": "#ffffff",
                  "circle-opacity": opacity ?? 1,
                },
              }
            : {
                id: `${id}-heatmap`,
                type: "heatmap",
                source: id,
                paint: { "heatmap-opacity": opacity ?? 0.8, "heatmap-radius": 24 },
              };
    add(map, style, placement);
    if (layer.type === "fill") {
      // A fill alone has no edge to see against busy imagery.
      add(
        map,
        { id: `${id}-outline`, type: "line", source: id, paint: { "line-color": color, "line-width": 1.5 } },
        placement,
      );
    }
    if (layer.labelProperty && layer.type !== "heatmap") clickable.push(style.id);
  });
  return clickable;
}

/** The label a clicked feature shows, from the layer's `labelProperty`. */
export function featureLabel(
  layers: CheckedLayer[],
  layerId: string,
  properties: unknown,
): string | undefined {
  const index = Number(layerId.slice(`${PREFIX}-layer-`.length).split("-")[0]);
  const property = layers[index]?.labelProperty;
  if (!property || typeof properties !== "object" || properties === null) return undefined;
  const value = (properties as Record<string, unknown>)[property];
  return typeof value === "string" || typeof value === "number" ? String(value).slice(0, 280) : undefined;
}
