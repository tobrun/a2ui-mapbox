import { useEffect, useState } from "react";
import type { MapboxModule, MapboxRendererOptions } from "../options.ts";

const loads = new WeakMap<object, Promise<MapboxModule>>();
let defaultLoad: Promise<MapboxModule> | undefined;

const unwrap = (module: MapboxModule | { default: MapboxModule }): MapboxModule =>
  "Map" in module ? module : module.default;

/** Loads mapbox-gl once per options object, from the host's module or with a dynamic import. */
export function loadMapbox(options: MapboxRendererOptions): Promise<MapboxModule> {
  const source = options.mapboxgl;
  if (source && typeof source === "object") return Promise.resolve(unwrap(source));
  if (typeof source === "function") {
    let load = loads.get(source);
    if (!load) {
      load = source().then(unwrap);
      loads.set(source, load);
    }
    return load;
  }
  defaultLoad ??= import("mapbox-gl").then((module) => unwrap(module as never));
  return defaultLoad;
}

export type LoadState =
  { status: "loading" } | { status: "ready"; mapboxgl: MapboxModule } | { status: "error"; message: string };

export function useMapboxModule(options: MapboxRendererOptions, enabled: boolean): LoadState {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadMapbox(options).then(
      (mapboxgl) => live && setState({ status: "ready", mapboxgl }),
      (error: unknown) =>
        live && setState({ status: "error", message: `Mapbox GL JS could not be loaded: ${String(error)}` }),
    );
    return () => {
      live = false;
    };
  }, [options, enabled]);
  return state;
}
