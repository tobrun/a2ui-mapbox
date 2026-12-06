/**
 * Renders each catalog example the way a host app would, next to a stand-in for the agent: the actions the
 * surface sends, the surface's data model, and buttons that send the messages an agent would.
 */
import "mapbox-gl/dist/mapbox-gl.css";
import "@mapbox/a2ui-react/styles.css";
import "./playground.css";
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { A2uiSurface } from "@a2ui/react";
import { MessageProcessor, type SurfaceModel } from "@a2ui/web_core";
import { basicCatalog, injectBasicCatalogStyles } from "@a2ui/web_core/catalogs/basic/v1";
import mapboxgl from "mapbox-gl";
import { MAPBOX_CATALOG_ID, PARIS_MUSEUMS, examples, findExample } from "@mapbox/a2ui-catalog";
import { createMapboxCatalog } from "@mapbox/a2ui-react";

declare const __MAPBOX_ACCESS_TOKEN__: string;

window.__maps = {};
window.__rendererErrors = [];
injectBasicCatalogStyles();

const params = new URLSearchParams(location.search);
const exampleName = params.get("example") ?? examples[0]!.name;
const token = params.get("token") === "none" ? "" : (params.get("token") ?? __MAPBOX_ACCESS_TOKEN__);
const scheme = params.get("scheme") === "dark" ? "dark" : "light";
document.documentElement.style.colorScheme = scheme;
document.documentElement.dataset.scheme = scheme;

const mapbox = createMapboxCatalog({
  accessToken: token,
  mapboxgl,
  // Tests drive maps with synthetic wheel events, which cooperative gestures would ignore.
  cooperativeGestures: params.get("cooperative") !== "off",
  locale: "en-GB",
  onMapCreated: (map, info) => {
    window.__maps[info.componentId] = map;
    return () => delete window.__maps[info.componentId];
  },
  onError: (error) => window.__rendererErrors.push(error),
});

interface Step {
  label: string;
  messages: Record<string, unknown>[];
}

const V = "1.0";
const agentSteps: Record<string, Step[]> = {
  "place-picker": [
    {
      label: "Select Musée d'Orsay",
      messages: [
        {
          version: V,
          updateDataModel: { surfaceId: "place-picker", path: "/selection/placeId", value: "orsay" },
        },
      ],
    },
    {
      label: "Add the Orangerie",
      messages: [
        {
          version: V,
          updateDataModel: {
            surfaceId: "place-picker",
            path: "/places",
            value: [
              ...PARIS_MUSEUMS,
              {
                id: "orangerie",
                name: "Musée de l'Orangerie",
                category: "Museum",
                lng: 2.3226,
                lat: 48.8638,
              },
            ],
          },
        },
      ],
    },
  ],
  "viewport-binding": [
    {
      label: "Fly to Tokyo",
      messages: [
        {
          version: V,
          updateDataModel: {
            surfaceId: "viewport-binding",
            path: "/viewport",
            value: { center: { lng: 139.6917, lat: 35.6895 }, zoom: 11 },
          },
        },
      ],
    },
  ],
  "walking-route": [
    {
      label: "Cycle instead",
      messages: [
        {
          version: V,
          updateComponents: {
            surfaceId: "walking-route",
            components: [
              {
                id: "route",
                component: "RouteMap",
                "@catalogId": MAPBOX_CATALOG_ID,
                route: {
                  id: "eiffel-louvre",
                  profile: "cycling",
                  waypoints: [
                    { lng: 2.2945, lat: 48.8584, name: "Eiffel Tower" },
                    { lng: 2.3376, lat: 48.8606, name: "Louvre" },
                  ],
                },
                summary: { "@path": "/route" },
                height: 400,
                label: "Cycling route from the Eiffel Tower to the Louvre",
              },
            ],
          },
        },
      ],
    },
  ],
  "location-cards": [
    {
      label: "Select Musée d'Orsay",
      messages: [
        {
          version: V,
          updateDataModel: { surfaceId: "location-cards", path: "/selection/placeId", value: "orsay" },
        },
      ],
    },
  ],
};

function App() {
  const example = findExample(exampleName);
  const [actions, setActions] = useState<unknown[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [processor] = useState(() => {
    const instance = new MessageProcessor([basicCatalog, mapbox.catalog] as never, undefined, {
      version: V,
      onError: (error: unknown) => setErrors((list) => [...list, String((error as Error)?.message ?? error)]),
    } as never);
    instance.model.onAction.subscribe((action) => setActions((list) => [...list, action]));
    if (example) instance.processMessages(example.messages as never);
    return instance;
  });
  // In an effect: StrictMode runs state initializers twice and keeps one, which need not be the last.
  useEffect(() => {
    window.__process = (messages) => processor.processMessages(messages as never);
  }, [processor]);
  const surface = useMemo(
    () => [...processor.model.surfacesMap.values()][0] as SurfaceModel<never> | undefined,
    [processor],
  );
  const dataModel = useDataModel(surface);

  if (!example) return <p>Unknown example {exampleName}.</p>;
  return (
    <div className="pg">
      <nav className="pg-nav" aria-label="Examples">
        <h1>Mapbox A2UI</h1>
        <ul>
          {examples.map((e: { name: string }) => (
            <li key={e.name}>
              <a
                href={`?example=${e.name}${scheme === "dark" ? "&scheme=dark" : ""}`}
                aria-current={e.name === exampleName ? "page" : undefined}
              >
                {e.name}
              </a>
            </li>
          ))}
        </ul>
        <a className="pg-scheme" href={`?example=${exampleName}${scheme === "dark" ? "" : "&scheme=dark"}`}>
          {scheme === "dark" ? "Light" : "Dark"} scheme
        </a>
      </nav>
      <main className="pg-main">
        <header>
          <h2>{example.name}</h2>
          <p>{example.description}</p>
        </header>
        <div className="pg-surface" data-testid="surface">
          {surface && <A2uiSurface surface={surface as never} />}
        </div>
      </main>
      <aside className="pg-agent" aria-label="Agent">
        <h3>Agent</h3>
        <div className="pg-steps">
          {(agentSteps[example.name] ?? []).map((step) => (
            <button
              key={step.label}
              type="button"
              onClick={() => processor.processMessages(step.messages as never)}
            >
              {step.label}
            </button>
          ))}
        </div>
        <h3>Actions received</h3>
        <ol data-testid="action-log" className="pg-log">
          {actions.map((action, index) => (
            <li key={index}>
              <code>{JSON.stringify(withoutTimestamp(action))}</code>
            </li>
          ))}
        </ol>
        <h3>Data model</h3>
        <pre data-testid="data-model">{JSON.stringify(dataModel, null, 2)}</pre>
        {errors.length > 0 && (
          <>
            <h3>Renderer errors</h3>
            <ul data-testid="renderer-errors">
              {errors.map((error, index) => (
                <li key={index}>{error}</li>
              ))}
            </ul>
          </>
        )}
      </aside>
    </div>
  );
}

function withoutTimestamp(action: unknown) {
  const rest = { ...(action as Record<string, unknown>) };
  delete rest.timestamp;
  return rest;
}

function useDataModel(surface: SurfaceModel<never> | undefined) {
  const [value, setValue] = useState<unknown>(() => surface?.dataModel.get("/"));
  useEffect(() => {
    if (!surface) return;
    const subscription = surface.dataModel.subscribe("/", () =>
      setValue(structuredClone(surface.dataModel.get("/"))),
    );
    return () => subscription.unsubscribe();
  }, [surface]);
  return value;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
