/**
 * MapView and RouteMap: one Mapbox GL JS map per component, kept in step with its props. Props that are bound
 * to the data model flow both ways: the agent moves the map by writing the model, and the user's selection and
 * camera are written back before the component's actions run.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  LIMITS,
  boundsOf,
  formatDistance,
  formatDuration,
  resolveStyle,
  type LngLat,
  type Place,
  type RouteSpec,
} from "@mapbox/a2ui-catalog";
import type { MapboxModule, MapboxRendererOptions, MapInstance, MapboxRendererError } from "../options.ts";
import {
  clamp,
  toBoolean,
  toControls,
  toIsochrones,
  toLayers,
  toLightPreset,
  toLngLat,
  toNumber,
  toPlaces,
  toRoute,
  toRoutes,
  toText,
  type CheckedLayer,
} from "../sanitize.ts";
import { fetchIsochrone, fetchRoute, type IsochroneResult, type RouteResult } from "../services.ts";
import { useThemeColors } from "../theme.ts";
import { useMapboxModule } from "./load.ts";
import { drawIsochrones, drawLayers, drawRoutes, featureLabel, whenStyleReady } from "./overlays.ts";

type Setter = (value: unknown) => void;
type Action = () => Promise<void>;

export interface MapCanvasProps {
  places?: unknown;
  center?: unknown;
  zoom?: unknown;
  bearing?: unknown;
  pitch?: unknown;
  style?: unknown;
  lightPreset?: unknown;
  projection?: unknown;
  height?: unknown;
  interactive?: unknown;
  controls?: unknown;
  numbered?: unknown;
  selected?: unknown;
  isochrones?: unknown;
  layers?: unknown;
  label?: unknown;
  routes?: unknown;
  route?: unknown;
  setSelected?: Setter;
  setCenter?: Setter;
  setZoom?: Setter;
  setBearing?: Setter;
  setPitch?: Setter;
  setSummary?: Setter;
  onSelect?: Action;
  onViewportChange?: Action;
  accessibility?: { label?: string; description?: string };
}

export interface MapIdentity {
  surfaceId: string;
  componentId: string;
  component: "MapView" | "RouteMap";
}

type Status = { state: "loading" } | { state: "ready" } | { state: "error"; message: string };

type Fetched<T> = { key: string; items: ({ ok: true; value: T } | { ok: false; message: string })[] };

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

const PROFILE_LABEL: Record<string, string> = {
  driving: "by car",
  "driving-traffic": "by car, with traffic",
  walking: "on foot",
  cycling: "by bike",
};

export function MapCanvas({
  props,
  options,
  identity,
}: {
  props: MapCanvasProps;
  options: MapboxRendererOptions;
  identity: MapIdentity;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const [status, setStatus] = useState<Status>({ state: "loading" });
  /** Bumped each time a style finishes loading, since a new style drops every custom layer. */
  const [styleEpoch, setStyleEpoch] = useState(0);
  const colors = useThemeColors(frameRef, options);

  const report = useCallback(
    (code: MapboxRendererError["code"], message: string) =>
      options.onError?.({ code, message, surfaceId: identity.surfaceId, componentId: identity.componentId }),
    [options, identity.surfaceId, identity.componentId],
  );

  // ---- Props, read through sanitizers: bound values come straight from the data model. ----
  const places = useStableValue(toPlaces(props.places));
  const routes = useStableValue(
    identity.component === "RouteMap"
      ? [toRoute(props.route, 0)].filter((r): r is RouteSpec => r !== undefined)
      : toRoutes(props.routes),
  );
  const isochrones = useStableValue(toIsochrones(props.isochrones));
  const invalidLayers: string[] = [];
  const layers = useStableValue(
    toLayers(props.layers, (id, reason) => invalidLayers.push(`layer '${id}' was not drawn: ${reason}`)),
  );
  const invalidKey = JSON.stringify(invalidLayers);
  useEffect(() => {
    for (const message of JSON.parse(invalidKey) as string[]) report("LAYER", message);
  }, [invalidKey, report]);
  const center = useStableValue(toLngLat(props.center));
  const zoom = toNumber(props.zoom);
  const bearing = toNumber(props.bearing);
  const pitch = toNumber(props.pitch);
  const selected = typeof props.selected === "string" ? props.selected : "";
  const numbered = toBoolean(props.numbered, false);
  const interactive = toBoolean(props.interactive, true);
  const controls = useStableValue(toControls(props.controls));
  const height = clamp(toNumber(props.height) ?? 360, LIMITS.minHeight, LIMITS.maxHeight);
  const projection = props.projection === "mercator" ? "mercator" : "globe";
  const style = useMemo(
    () => resolveStyle(props.style, options.allowedStyleOwners, "standard"),
    [props.style, options.allowedStyleOwners],
  );
  const lightPreset = toLightPreset(props.lightPreset) ?? (colors.scheme === "dark" ? "night" : "day");
  const label =
    toText(props.label) ??
    toText(props.accessibility?.label) ??
    (identity.component === "RouteMap" ? "Route map" : "Map");

  // Latest values for event handlers registered once.
  const latest = useRef({ props, places, selected, layers });
  useEffect(() => {
    latest.current = { props, places, selected, layers };
  });

  const token = options.accessToken ?? "";
  const loaded = useMapboxModule(options, token !== "" && style.ok);

  // What stops a map from being created at all is known before one exists.
  const blocked: { code: MapboxRendererError["code"]; detail: string; message: string } | undefined = !token
    ? {
        code: "NO_TOKEN",
        detail: "no access token is configured",
        message: "Map unavailable: no Mapbox access token is configured.",
      }
    : !style.ok
      ? { code: "STYLE", detail: style.reason, message: `Map unavailable: ${style.reason}.` }
      : loaded.status === "error"
        ? { code: "MAP", detail: loaded.message, message: loaded.message }
        : undefined;
  const blockedKey = blocked && `${blocked.code}:${blocked.detail}`;
  useEffect(() => {
    if (blocked) report(blocked.code, blocked.detail);
    // `blockedKey` stands for `blocked`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockedKey, report]);
  const shown: Status = blocked ? { state: "error", message: blocked.message } : status;

  // ---- The map itself: created once per module, style validity and token. ----
  useEffect(() => {
    if (blocked || !style.ok || loaded.status !== "ready" || !containerRef.current) return;
    const { mapboxgl } = loaded;
    const initial = latest.current;
    const content = contentPoints(initial.places, routes, isochrones, layers, [], []);
    const bounds = boundsOf(content);

    let map: MapInstance;
    try {
      map = new mapboxgl.Map({
        container: containerRef.current,
        accessToken: token,
        style: style.url,
        projection,
        interactive,
        cooperativeGestures: options.cooperativeGestures ?? true,
        attributionControl: true,
        ...(options.locale ? { language: options.locale.split("-")[0] } : {}),
        ...(style.standard ? { config: { basemap: { lightPreset } } } : {}),
        ...(center
          ? { center: [center.lng, center.lat] as [number, number], zoom: zoom ?? 12 }
          : bounds
            ? singlePoint(bounds)
              ? { center: [bounds[0], bounds[1]] as [number, number], zoom: zoom ?? 13 }
              : { bounds, fitBoundsOptions: { padding: 48, maxZoom: 15 } }
            : { center: [0, 20] as [number, number], zoom: zoom ?? 1 }),
        bearing: bearing ?? 0,
        pitch: clamp(pitch ?? 0, 0, 85),
      });
    } catch (error) {
      const message = String((error as Error)?.message ?? error);
      const webgl = /webgl/i.test(message);
      // Only constructing the map tells whether this browser can draw one.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus({
        state: "error",
        message: webgl
          ? "Map unavailable: this browser cannot draw WebGL maps."
          : `Map unavailable: ${message}`,
      });
      report(webgl ? "WEBGL" : "MAP", message);
      return;
    }
    mapRef.current = map;

    let ready = false;
    map.on("load", () => {
      ready = true;
      setStatus({ state: "ready" });
    });
    map.on("style.load", () => setStyleEpoch((n) => n + 1));
    map.on("error", (event: { error?: { status?: number; message?: string } }) => {
      const status = event.error?.status;
      const message = event.error?.message ?? "the map could not load";
      if (!ready && (status === 401 || status === 403)) {
        setStatus({ state: "error", message: "Map unavailable: Mapbox did not accept the access token." });
        report("NO_TOKEN", message);
      } else if (!ready && status === 404) {
        setStatus({ state: "error", message: "Map unavailable: the map style was not found." });
        report("STYLE", message);
      } else {
        report("MAP", message);
      }
    });
    const contextLost = () => {
      setStatus({ state: "error", message: "Map unavailable: the browser lost its WebGL context." });
      report("WEBGL", "WebGL context lost");
    };
    const canvas = map.getCanvas();
    canvas.addEventListener("webglcontextlost", contextLost);

    const resize = new ResizeObserver(() => map.resize());
    resize.observe(containerRef.current);
    const cleanup = options.onMapCreated?.(map, identity);

    return () => {
      if (typeof cleanup === "function") cleanup();
      resize.disconnect();
      // Removing a map releases its WebGL context on purpose; that is not a failure.
      canvas.removeEventListener("webglcontextlost", contextLost);
      map.remove();
      mapRef.current = null;
      setStatus({ state: "loading" });
    };
    // The map is created once; every other prop is applied to it by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, token, style.ok, options]);

  // ---- Style, light preset, projection and interactivity. ----
  const applied = useRef<{ url: string; lightPreset: string } | undefined>(undefined);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready" || !style.ok) return;
    // The map was created with the style and preset of the first render.
    applied.current ??= { url: style.url, lightPreset };
    if (applied.current.url !== style.url) {
      applied.current = { url: style.url, lightPreset };
      map.setStyle(
        style.url,
        (style.standard ? { config: { basemap: { lightPreset } } } : undefined) as never,
      );
    } else if (style.standard && applied.current.lightPreset !== lightPreset) {
      applied.current = { url: style.url, lightPreset };
      return whenStyleReady(map, () => {
        try {
          map.setConfigProperty("basemap", "lightPreset", lightPreset);
        } catch {
          // the style has no basemap import
        }
      });
    }
  }, [status.state, style, lightPreset]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready") return;
    map.setProjection(projection);
  }, [status.state, projection]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready") return;
    const handlers = [
      map.dragPan,
      map.scrollZoom,
      map.boxZoom,
      map.dragRotate,
      map.keyboard,
      map.doubleClickZoom,
      map.touchZoomRotate,
      map.touchPitch,
    ];
    for (const handler of handlers) {
      if (interactive) handler?.enable();
      else handler?.disable();
    }
  }, [status.state, interactive]);

  // ---- Controls. ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready" || loaded.status !== "ready") return;
    const { mapboxgl } = loaded;
    const added = controls.map((control) =>
      control === "navigation"
        ? new mapboxgl.NavigationControl({ visualizePitch: true })
        : control === "fullscreen"
          ? new mapboxgl.FullscreenControl()
          : new mapboxgl.ScaleControl({ unit: "metric" }),
    );
    controls.forEach((control, index) =>
      map.addControl(added[index]!, control === "scale" ? "bottom-left" : "top-right"),
    );
    return () => {
      for (const control of added) map.removeControl(control);
    };
  }, [status.state, loaded, controls]);

  // ---- Routes and isochrones, requested from Mapbox APIs. ----
  const routeResults = useFetched(
    routes,
    (route, signal) => fetchRoute(route, options, signal),
    options.services?.directions !== false && shown.state !== "error" && token !== "",
    (message) => report("DIRECTIONS", message),
  );
  const isochroneResults = useFetched(
    isochrones,
    (isochrone, signal) => fetchIsochrone(isochrone, options, signal),
    options.services?.isochrone !== false && shown.state !== "error" && token !== "",
    (message) => report("ISOCHRONE", message),
  );

  const setSummary = props.setSummary;
  const firstRoute = routeResults?.items[0];
  useEffect(() => {
    if (identity.component !== "RouteMap" || !setSummary || !firstRoute?.ok) return;
    const { distanceMeters, durationSeconds, profile } = firstRoute.value;
    setSummary({ distanceMeters, durationSeconds, profile });
  }, [identity.component, setSummary, firstRoute]);

  const placement = useMemo(() => ({ standard: style.ok && style.standard }), [style]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready") return;
    const drawn = (routeResults?.items ?? []).flatMap((item, index) =>
      item.ok ? [{ result: item.value, color: routeColor(routes[index], index, colors.series) }] : [],
    );
    return whenStyleReady(map, () => drawRoutes(map, drawn, colors.surface, placement));
  }, [status.state, styleEpoch, routeResults, routes, colors, placement]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready") return;
    const drawn = (isochroneResults?.items ?? []).flatMap((item, index) =>
      item.ok
        ? [{ result: item.value, color: isochrones[index]?.color ?? colors.series[(index + 1) % 4]! }]
        : [],
    );
    return whenStyleReady(map, () => drawIsochrones(map, drawn, placement));
  }, [status.state, styleEpoch, isochroneResults, isochrones, colors, placement]);

  // ---- GeoJSON layers, with a popup for the clicked feature's label. ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready" || loaded.status !== "ready") return;
    const { mapboxgl } = loaded;
    return whenStyleReady(map, () => {
      const clickable = drawLayers(
        map,
        layers.map((layer, index) => ({ layer, color: layer.color ?? colors.series[index % 4]! })),
        placement,
      );
      const popup = new mapboxgl.Popup({ closeButton: true, offset: 8, maxWidth: "260px" });
      const onClick = (event: {
        features?: { layer?: { id: string }; properties?: unknown }[];
        lngLat: { lng: number; lat: number };
      }) => {
        const feature = event.features?.[0];
        const text =
          feature?.layer && featureLabel(latest.current.layers, feature.layer.id, feature.properties);
        if (!text) return;
        popup.setLngLat(event.lngLat).setDOMContent(textNode(text)).addTo(map);
      };
      const enter = () => (map.getCanvas().style.cursor = "pointer");
      const leave = () => (map.getCanvas().style.cursor = "");
      for (const id of clickable) {
        map.on("click", id, onClick as never);
        map.on("mouseenter", id, enter);
        map.on("mouseleave", id, leave);
      }
      return () => {
        popup.remove();
        for (const id of clickable) {
          map.off("click", id, onClick as never);
          map.off("mouseenter", id, enter);
          map.off("mouseleave", id, leave);
        }
      };
    });
  }, [status.state, styleEpoch, layers, colors, placement, loaded]);

  // ---- Markers: DOM buttons, so they are focusable and announced by name. ----
  const select = useCallback((id: string) => {
    const { props } = latest.current;
    props.setSelected?.(id);
    void props.onSelect?.();
  }, []);

  const markers = useRef(
    new Map<string, { marker: InstanceType<MapboxGlMarker>; element: HTMLButtonElement }>(),
  );
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready" || loaded.status !== "ready") return;
    const existing = markers.current;
    const keep = new Set<string>();
    places.forEach((place, index) => {
      keep.add(place.id);
      let entry = existing.get(place.id);
      if (!entry) {
        const element = document.createElement("button");
        element.type = "button";
        // Mapbox GL gives a marker without a role the role img, which would hide that it is a button.
        element.setAttribute("role", "button");
        element.className = "mbx-a2ui-marker";
        element.addEventListener("click", (event) => {
          event.stopPropagation();
          select(place.id);
        });
        const marker = new loaded.mapboxgl.Marker({ element, anchor: "center" })
          .setLngLat([place.lng, place.lat])
          .addTo(map);
        entry = { marker, element };
        existing.set(place.id, entry);
      }
      entry.marker.setLngLat([place.lng, place.lat]);
      const number = numbered ? `${index + 1}` : "";
      entry.element.textContent = number;
      entry.element.dataset.placeId = place.id;
      entry.element.classList.toggle("mbx-a2ui-marker--numbered", numbered);
      entry.element.setAttribute("aria-label", numbered ? `${number}. ${place.name}` : place.name);
      entry.element.title = place.name;
      entry.element.style.setProperty("--mbx-a2ui-marker-color", place.color ?? "var(--mbx-a2ui-accent)");
    });
    for (const [id, entry] of existing) {
      if (!keep.has(id)) {
        entry.marker.remove();
        existing.delete(id);
      }
    }
  }, [status.state, loaded, places, numbered, select]);

  useEffect(
    () => () => {
      for (const entry of markers.current.values()) entry.marker.remove();
      markers.current.clear();
    },
    [],
  );

  // Waypoint markers for routes: A, B, C, labelled with the stop's name.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready" || loaded.status !== "ready") return;
    const created = routes.flatMap((route) =>
      route.waypoints.map((waypoint, index) => {
        const element = document.createElement("div");
        element.className = "mbx-a2ui-waypoint";
        const letter = String.fromCharCode(65 + (index % 26));
        element.textContent = letter;
        const role = index === 0 ? "Start" : index === route.waypoints.length - 1 ? "End" : `Stop ${letter}`;
        element.setAttribute("role", "img");
        element.setAttribute("aria-label", waypoint.name ? `${role}: ${waypoint.name}` : role);
        if (waypoint.name) element.title = waypoint.name;
        return new loaded.mapboxgl.Marker({ element, anchor: "center" })
          .setLngLat([waypoint.lng, waypoint.lat])
          .addTo(map);
      }),
    );
    return () => created.forEach((marker) => marker.remove());
  }, [status.state, loaded, routes]);

  // ---- Selection: marker state, a popup, and keeping the selected place in view. ----
  const popupRef = useRef<InstanceType<MapboxGlPopup> | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready" || loaded.status !== "ready") return;
    for (const [id, entry] of markers.current) {
      const on = id === selected;
      entry.element.classList.toggle("mbx-a2ui-marker--selected", on);
      entry.element.setAttribute("aria-pressed", String(on));
      entry.element.style.setProperty("z-index", on ? "2" : "");
    }
    popupRef.current?.remove();
    popupRef.current = null;
    const place = places.find((p) => p.id === selected);
    if (!place) return;
    const popup = new loaded.mapboxgl.Popup({
      closeButton: true,
      offset: 18,
      maxWidth: "260px",
      focusAfterOpen: false,
    })
      .setLngLat([place.lng, place.lat])
      .setDOMContent(placeContent(place))
      .addTo(map);
    popup.on("close", () => {
      if (popupRef.current === popup && latest.current.selected === place.id)
        latest.current.props.setSelected?.("");
    });
    popupRef.current = popup;
    if (!map.getBounds()?.contains([place.lng, place.lat])) {
      map.easeTo({ center: [place.lng, place.lat], duration: reducedMotion() ? 0 : 600 });
    }
  }, [status.state, loaded, selected, places]);

  useEffect(
    () => () => {
      popupRef.current?.remove();
    },
    [],
  );

  // ---- Camera: follow bound center and zoom, write back what the user does, or fit the content. ----
  const userMoved = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready") return;
    const onMoveEnd = (event: { originalEvent?: unknown }) => {
      if (!event.originalEvent) return;
      userMoved.current = true;
      const { props } = latest.current;
      const c = map.getCenter();
      props.setCenter?.({ lng: round(c.lng, 6), lat: round(c.lat, 6) });
      props.setZoom?.(round(map.getZoom(), 2));
      props.setBearing?.(round(map.getBearing(), 1));
      props.setPitch?.(round(map.getPitch(), 1));
      void props.onViewportChange?.();
    };
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
    };
  }, [status.state]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready" || !center) return;
    const now = map.getCenter();
    const moved =
      Math.abs(now.lng - center.lng) > 1e-5 ||
      Math.abs(now.lat - center.lat) > 1e-5 ||
      (zoom !== undefined && Math.abs(map.getZoom() - zoom) > 0.01) ||
      (bearing !== undefined && Math.abs(map.getBearing() - bearing) > 0.1) ||
      (pitch !== undefined && Math.abs(map.getPitch() - pitch) > 0.1);
    if (!moved) return;
    map.easeTo({
      center: [center.lng, center.lat],
      ...(zoom !== undefined ? { zoom: clamp(zoom, 0, 22) } : {}),
      ...(bearing !== undefined ? { bearing } : {}),
      ...(pitch !== undefined ? { pitch: clamp(pitch, 0, 85) } : {}),
      duration: reducedMotion() ? 0 : 800,
    });
  }, [status.state, center, zoom, bearing, pitch]);

  // Without a center, fit the content, again whenever the content changes, unless the user has since moved.
  const geometries = useMemo(
    () => ({
      routes: (routeResults?.items ?? []).flatMap((item) => (item.ok ? [item.value] : [])),
      isochrones: (isochroneResults?.items ?? []).flatMap((item) => (item.ok ? [item.value] : [])),
    }),
    [routeResults, isochroneResults],
  );
  const contentKey = JSON.stringify([
    places.map((p) => [p.lng, p.lat]),
    routes,
    isochrones,
    layers.map((l) => l.id),
  ]);
  const lastContent = useRef(contentKey);
  useEffect(() => {
    if (lastContent.current !== contentKey) {
      lastContent.current = contentKey;
      userMoved.current = false;
    }
  }, [contentKey]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status.state !== "ready" || center || userMoved.current) return;
    const bounds = boundsOf(
      contentPoints(places, routes, isochrones, layers, geometries.routes, geometries.isochrones),
    );
    if (!bounds) return;
    const duration = reducedMotion() ? 0 : 600;
    if (singlePoint(bounds))
      map.easeTo({ center: [bounds[0], bounds[1]], zoom: zoom ?? Math.max(map.getZoom(), 13), duration });
    else map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration });
  }, [status.state, contentKey, geometries, center, zoom, places, routes, isochrones, layers]);

  // ---- Render. ----
  const failures = [
    ...(routeResults?.items ?? []).flatMap((item) => (item.ok ? [] : [`Route unavailable: ${item.message}`])),
    ...(isochroneResults?.items ?? []).flatMap((item) =>
      item.ok ? [] : [`Area unavailable: ${item.message}`],
    ),
  ];
  if (
    (routes.length > 0 && options.services?.directions === false) ||
    (isochrones.length > 0 && options.services?.isochrone === false)
  ) {
    failures.push("Routes and areas are turned off in this app.");
  }
  const summaries = (routeResults?.items ?? []).flatMap((item, index) =>
    item.ok ? [{ index, color: routeColor(routes[index], index, colors.series), ...item.value }] : [],
  );
  const loadingRoutes = routes.length > 0 && routeResults?.key !== keyOf(routes) && shown.state === "ready";

  const frameStyle = { "--mbx-a2ui-map-height": `${height}px` } as CSSProperties;

  return (
    <div
      ref={frameRef}
      className="mbx-a2ui mbx-a2ui-map"
      style={frameStyle}
      data-state={shown.state}
      data-component={identity.component}
      data-testid="mapbox-map"
    >
      {shown.state === "error" ? (
        <MapFallback message={shown.message} places={places} routes={routes} />
      ) : (
        <div
          ref={containerRef}
          className="mbx-a2ui-map__canvas"
          role="region"
          aria-label={label}
          aria-description={toText(props.accessibility?.description)}
          aria-busy={shown.state === "loading"}
        />
      )}
      {shown.state !== "error" && (summaries.length > 0 || loadingRoutes || failures.length > 0) && (
        <div className="mbx-a2ui-map__info" aria-live="polite">
          {loadingRoutes && <p className="mbx-a2ui-map__note">Finding the route…</p>}
          {summaries.map((summary) => (
            <p key={summary.index} className="mbx-a2ui-map__summary" data-testid="route-summary">
              <span
                className="mbx-a2ui-map__swatch"
                style={{ background: summary.color }}
                aria-hidden="true"
              />
              <strong>{formatDistance(summary.distanceMeters, undefined, options.locale)}</strong>
              <span>{formatDuration(summary.durationSeconds)}</span>
              <span className="mbx-a2ui-muted">{PROFILE_LABEL[summary.profile]}</span>
            </p>
          ))}
          {failures.map((failure) => (
            <p key={failure} className="mbx-a2ui-map__note mbx-a2ui-map__note--error" role="status">
              {failure}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

type MapboxGlMarker = MapboxModule["Marker"];
type MapboxGlPopup = MapboxModule["Popup"];

function MapFallback({ message, places, routes }: { message: string; places: Place[]; routes: RouteSpec[] }) {
  const stops = routes.flatMap((route) => route.waypoints.map((w) => w.name).filter(Boolean));
  return (
    <div className="mbx-a2ui-map__fallback" role="group" aria-label="Map unavailable">
      <p className="mbx-a2ui-map__fallback-message">{message}</p>
      {places.length > 0 && (
        <ol className="mbx-a2ui-map__fallback-list">
          {places.map((place) => (
            <li key={place.id}>
              <strong>{place.name}</strong>
              <span className="mbx-a2ui-muted">
                {" "}
                {place.lat.toFixed(4)}, {place.lng.toFixed(4)}
              </span>
            </li>
          ))}
        </ol>
      )}
      {stops.length > 0 && <p className="mbx-a2ui-muted">Route: {stops.join(" → ")}</p>}
    </div>
  );
}

function textNode(text: string): HTMLElement {
  const element = document.createElement("p");
  element.className = "mbx-a2ui-popup__title";
  element.textContent = text;
  return element;
}

/** Popup content built from text nodes only: payload text is never parsed as HTML. */
function placeContent(place: Place): HTMLElement {
  const root = document.createElement("div");
  root.className = "mbx-a2ui mbx-a2ui-popup";
  const title = document.createElement("p");
  title.className = "mbx-a2ui-popup__title";
  title.textContent = place.name;
  root.append(title);
  for (const [value, className] of [
    [place.category, "mbx-a2ui-popup__meta"],
    [place.address, "mbx-a2ui-popup__meta"],
    [place.description, "mbx-a2ui-popup__body"],
  ] as const) {
    if (!value) continue;
    const line = document.createElement("p");
    line.className = className;
    line.textContent = value;
    root.append(line);
  }
  return root;
}

const routeColor = (route: RouteSpec | undefined, index: number, series: string[]) =>
  route?.color ?? series[index % series.length]!;

const singlePoint = (bounds: [number, number, number, number]) =>
  Math.abs(bounds[2] - bounds[0]) < 1e-6 && Math.abs(bounds[3] - bounds[1]) < 1e-6;

function contentPoints(
  places: Place[],
  routes: RouteSpec[],
  isochrones: { center: LngLat }[],
  layers: CheckedLayer[],
  routeGeometries: RouteResult[],
  isochroneGeometries: IsochroneResult[],
): LngLat[] {
  const points: LngLat[] = [
    ...places,
    ...routes.flatMap((r) => r.waypoints),
    ...isochrones.map((i) => i.center),
  ];
  for (const layer of layers) points.push(...layer.points);
  for (const route of routeGeometries) {
    const coordinates = (route.geometry as { coordinates?: [number, number][] }).coordinates ?? [];
    for (const [lng, lat] of coordinates) points.push({ lng, lat });
  }
  for (const isochrone of isochroneGeometries) {
    const features =
      (isochrone.features as { features?: { geometry?: { coordinates?: [number, number][][] } }[] })
        .features ?? [];
    for (const ring of features[0]?.geometry?.coordinates ?? [])
      for (const [lng, lat] of ring) points.push({ lng, lat });
  }
  return points;
}

/** Keeps the previous reference while the value is deep-equal, so effects only run on real changes. */
function useStableValue<T>(value: T): T {
  const key = JSON.stringify(value);
  const [stable, setStable] = useState({ key, value });
  // Storing information from previous renders: https://react.dev/reference/react/useState#storing-information-from-previous-renders
  if (stable.key !== key) {
    setStable({ key, value });
    return value;
  }
  return stable.value;
}

const keyOf = (items: unknown[]) => JSON.stringify(items);

/** Requests one result per item whenever the items change, and cancels requests that are no longer needed. */
function useFetched<Item, Result>(
  items: Item[],
  request: (item: Item, signal: AbortSignal) => Promise<Result>,
  enabled: boolean,
  onFailure: (message: string) => void,
): Fetched<Result> | undefined {
  const [state, setState] = useState<Fetched<Result>>();
  const requestRef = useRef(request);
  const failureRef = useRef(onFailure);
  useEffect(() => {
    requestRef.current = request;
    failureRef.current = onFailure;
  });
  const key = keyOf(items);
  const active = enabled && items.length > 0;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void Promise.all(
      items.map((item) =>
        requestRef.current(item, controller.signal).then(
          (value) => ({ ok: true as const, value }),
          (error: unknown) => ({ ok: false as const, message: String((error as Error)?.message ?? error) }),
        ),
      ),
    ).then((results) => {
      if (controller.signal.aborted) return;
      for (const result of results) if (!result.ok) failureRef.current(result.message);
      setState({ key, items: results });
    });
    return () => controller.abort();
    // `key` stands for `items`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, active]);
  return active && state?.key === key ? state : undefined;
}
