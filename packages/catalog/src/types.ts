/**
 * The props each component receives once its bindings are resolved. Wire payloads may bind any `Dynamic*`
 * property to the data model with `{"@path": "/pointer"}` instead of a literal; renderers see the value.
 */
import type {
  GeoJsonLayerType,
  IsochroneProfile,
  LightPreset,
  MapControl,
  MapStyleName,
  RouteProfile,
} from "./constants.ts";

export interface LngLat {
  lng: number;
  lat: number;
}

export interface Place extends LngLat {
  /** Stable id, used for selection. */
  id: string;
  name: string;
  description?: string;
  address?: string;
  /** Short category label, such as "Museum". */
  category?: string;
  /** Marker colour as #rgb or #rrggbb. */
  color?: string;
}

export interface Waypoint extends LngLat {
  name?: string;
}

export interface RouteSpec {
  id?: string;
  profile?: RouteProfile;
  waypoints: Waypoint[];
  color?: string;
}

export interface IsochroneSpec {
  id?: string;
  center: LngLat;
  profile?: IsochroneProfile;
  minutes: number[];
  color?: string;
}

export interface GeoJsonLayerSpec {
  id: string;
  type: GeoJsonLayerType;
  /** A GeoJSON FeatureCollection, Feature or Geometry. */
  data: GeoJsonObject;
  color?: string;
  opacity?: number;
  /** Feature property shown when a feature is clicked. */
  labelProperty?: string;
}

export interface GeoJsonObject {
  type: string;
  [key: string]: unknown;
}

/** A style short name or an allowed `mapbox://styles/<owner>/<id>` URL. */
export type MapStyle = MapStyleName | (string & {});

export interface RouteSummary {
  distanceMeters: number;
  durationSeconds: number;
  profile: RouteProfile;
}

interface MapCommonProps {
  places?: Place[];
  center?: LngLat;
  zoom?: number;
  bearing?: number;
  pitch?: number;
  style?: MapStyle;
  lightPreset?: LightPreset;
  projection?: "globe" | "mercator";
  height?: number;
  interactive?: boolean;
  controls?: MapControl[];
  numbered?: boolean;
  selected?: string;
  isochrones?: IsochroneSpec[];
  layers?: GeoJsonLayerSpec[];
  label?: string;
}

export interface MapViewProps extends MapCommonProps {
  routes?: RouteSpec[];
}

export interface RouteMapProps extends MapCommonProps {
  route: RouteSpec;
}

export interface LocationCardProps {
  place: Place;
  showMap?: boolean;
  style?: MapStyle;
  selected?: string;
  actionLabel?: string;
}

export interface PlaceListProps {
  places: Place[];
  selected?: string;
  numbered?: boolean;
  emptyText?: string;
}

export interface StaticMapProps {
  alt: string;
  places?: Place[];
  center?: LngLat;
  zoom?: number;
  bearing?: number;
  pitch?: number;
  style?: MapStyle;
  width?: number;
  height?: number;
}

export type MapboxComponentName = "MapView" | "RouteMap" | "LocationCard" | "PlaceList" | "StaticMap";
