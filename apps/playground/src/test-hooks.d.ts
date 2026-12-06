/** What the playground exposes to the end-to-end tests, which include this file too. */
import type { MapInstance, MapboxRendererError } from "@mapbox/a2ui-react";

declare global {
  interface Window {
    /** Maps by component id. */
    __maps: Record<string, MapInstance>;
    __rendererErrors: MapboxRendererError[];
    /** Sends agent messages to the surface. */
    __process: (messages: Record<string, unknown>[]) => void;
  }
}
