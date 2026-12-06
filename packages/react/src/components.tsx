/** PlaceList, LocationCard and StaticMap: plain DOM, no WebGL. */
import { useRef, useState, type KeyboardEvent } from "react";
import { LIMITS, staticMapUrl, type Place } from "@mapbox/a2ui-catalog";
import type { MapboxRendererOptions } from "./options.ts";
import { clamp, toBoolean, toLngLat, toNumber, toPlace, toPlaces, toText } from "./sanitize.ts";

type Setter = (value: unknown) => void;
type Action = () => Promise<void>;

export interface PlaceListProps {
  places?: unknown;
  selected?: unknown;
  numbered?: unknown;
  emptyText?: unknown;
  setSelected?: Setter;
  onSelect?: Action;
  accessibility?: { label?: string };
}

export function PlaceList({ props }: { props: PlaceListProps }) {
  const places = toPlaces(props.places);
  const selected = typeof props.selected === "string" ? props.selected : "";
  const numbered = toBoolean(props.numbered, true);
  const listRef = useRef<HTMLOListElement>(null);

  const pick = (id: string) => {
    props.setSelected?.(id);
    void props.onSelect?.();
  };

  // Arrow keys move between items, as in a listbox; Enter and Space select through the button itself.
  const onKeyDown = (event: KeyboardEvent<HTMLOListElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : clamp(current + (event.key === "ArrowDown" ? 1 : -1), 0, buttons.length - 1);
    buttons[next]?.focus();
    event.preventDefault();
  };

  if (places.length === 0) {
    return (
      <p className="mbx-a2ui mbx-a2ui-list__empty" data-testid="mapbox-place-list">
        {toText(props.emptyText) ?? "No places to show."}
      </p>
    );
  }

  return (
    <ol
      ref={listRef}
      className="mbx-a2ui mbx-a2ui-list"
      aria-label={toText(props.accessibility?.label) ?? "Places"}
      onKeyDown={onKeyDown}
      data-testid="mapbox-place-list"
    >
      {places.map((place, index) => {
        const on = place.id === selected;
        return (
          <li key={place.id}>
            <button
              type="button"
              className={`mbx-a2ui-list__item${on ? " mbx-a2ui-list__item--selected" : ""}`}
              aria-pressed={on}
              data-place-id={place.id}
              onClick={() => pick(place.id)}
            >
              {numbered && (
                <span
                  className="mbx-a2ui-list__badge"
                  style={place.color ? { background: place.color } : undefined}
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
              )}
              <span className="mbx-a2ui-list__text">
                <span className="mbx-a2ui-list__name">{place.name}</span>
                {(place.category || place.address) && (
                  <span className="mbx-a2ui-list__meta">
                    {[place.category, place.address].filter(Boolean).join(" · ")}
                  </span>
                )}
                {place.description && on && (
                  <span className="mbx-a2ui-list__description">{place.description}</span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export interface LocationCardProps {
  place?: unknown;
  showMap?: unknown;
  style?: unknown;
  selected?: unknown;
  actionLabel?: unknown;
  action?: Action;
  setSelected?: Setter;
}

export function LocationCard({
  props,
  options,
}: {
  props: LocationCardProps;
  options: MapboxRendererOptions;
}) {
  const place = toPlace(props.place);
  if (!place) {
    return (
      <div className="mbx-a2ui mbx-a2ui-card mbx-a2ui-card--empty" data-testid="mapbox-location-card">
        Place unavailable.
      </div>
    );
  }
  const selectable = typeof props.setSelected === "function" && typeof props.selected === "string";
  const on = selectable && props.selected === place.id;
  const actionLabel = toText(props.actionLabel, 40);
  return (
    <article
      className={`mbx-a2ui mbx-a2ui-card${on ? " mbx-a2ui-card--selected" : ""}`}
      aria-label={place.name}
      data-testid="mapbox-location-card"
      data-place-id={place.id}
    >
      {toBoolean(props.showMap, true) && (
        <StaticImage
          options={options}
          places={[place]}
          style={props.style}
          width={480}
          height={200}
          alt={`Map of ${place.name}`}
          className="mbx-a2ui-card__map"
          zoom={14}
          centerOn={place}
        />
      )}
      <div className="mbx-a2ui-card__body">
        {selectable ? (
          <button
            type="button"
            className="mbx-a2ui-card__title mbx-a2ui-card__title--button"
            aria-pressed={on}
            onClick={() => props.setSelected?.(place.id)}
          >
            {place.name}
          </button>
        ) : (
          <p className="mbx-a2ui-card__title">{place.name}</p>
        )}
        {(place.category || place.address) && (
          <p className="mbx-a2ui-card__meta">{[place.category, place.address].filter(Boolean).join(" · ")}</p>
        )}
        {place.description && <p className="mbx-a2ui-card__description">{place.description}</p>}
        {actionLabel && props.action && (
          <button type="button" className="mbx-a2ui-button" onClick={() => void props.action?.()}>
            {actionLabel}
          </button>
        )}
      </div>
    </article>
  );
}

export interface StaticMapProps {
  alt?: unknown;
  places?: unknown;
  center?: unknown;
  zoom?: unknown;
  bearing?: unknown;
  pitch?: unknown;
  style?: unknown;
  width?: unknown;
  height?: unknown;
}

export function StaticMap({ props, options }: { props: StaticMapProps; options: MapboxRendererOptions }) {
  return (
    <StaticImage
      options={options}
      places={toPlaces(props.places).slice(0, LIMITS.staticMapPins)}
      style={props.style}
      alt={toText(props.alt) ?? "Map"}
      center={props.center}
      zoom={toNumber(props.zoom)}
      bearing={toNumber(props.bearing)}
      pitch={toNumber(props.pitch)}
      width={toNumber(props.width) ?? 600}
      height={toNumber(props.height) ?? 400}
      numbered
      className="mbx-a2ui mbx-a2ui-static"
      testId="mapbox-static-map"
    />
  );
}

function StaticImage({
  options,
  places,
  style,
  alt,
  center,
  centerOn,
  zoom,
  bearing,
  pitch,
  width,
  height,
  numbered = false,
  className,
  testId,
}: {
  options: MapboxRendererOptions;
  places: Place[];
  style: unknown;
  alt: string;
  center?: unknown;
  centerOn?: Place;
  zoom?: number;
  bearing?: number;
  pitch?: number;
  width: number;
  height: number;
  numbered?: boolean;
  className: string;
  testId?: string;
}) {
  const [failed, setFailed] = useState<string | undefined>();
  const result = staticMapUrl({
    accessToken: options.accessToken ?? "",
    places,
    center: toLngLat(center) ?? (centerOn ? { lng: centerOn.lng, lat: centerOn.lat } : undefined),
    zoom,
    bearing,
    pitch,
    style: typeof style === "string" ? style : undefined,
    width,
    height,
    numbered,
    allowedStyleOwners: options.allowedStyleOwners,
    apiBaseUrl: options.apiBaseUrl,
  });
  const ratio = result.ok ? `${result.width} / ${result.height}` : `${width} / ${height}`;
  const reason = result.ok ? failed : result.reason;
  if (reason) {
    return (
      <div
        className={`${className} mbx-a2ui-static--unavailable`}
        style={{ aspectRatio: ratio, maxWidth: result.ok ? result.width : width }}
        role="img"
        aria-label={alt}
        data-testid={testId}
        data-state="error"
      >
        <span>Map unavailable: {reason}.</span>
      </div>
    );
  }
  if (!result.ok) return null;
  return (
    <img
      className={className}
      src={result.url}
      alt={alt}
      width={result.width}
      height={result.height}
      style={{ aspectRatio: ratio }}
      loading="lazy"
      decoding="async"
      referrerPolicy="strict-origin-when-cross-origin"
      onError={() => setFailed("the image could not be loaded")}
      data-testid={testId}
      data-state="ready"
    />
  );
}
