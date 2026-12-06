/**
 * Colours the map draws with come from CSS custom properties on the map's container, so a host themes the
 * catalog with CSS alone. WebGL layers need concrete colours, so the properties are resolved to rgb() here,
 * and again whenever the page theme may have changed.
 */
import { useEffect, useState, type RefObject } from "react";
import type { ColorScheme, MapboxRendererOptions } from "./options.ts";

export interface ThemeColors {
  scheme: ColorScheme;
  accent: string;
  /** Colours for second and later routes, isochrones and layers. */
  series: string[];
  surface: string;
  text: string;
}

const FALLBACK: ThemeColors = {
  scheme: "light",
  accent: "rgb(66, 100, 251)",
  series: ["rgb(66, 100, 251)", "rgb(229, 94, 94)", "rgb(59, 178, 208)", "rgb(251, 176, 59)"],
  surface: "rgb(255, 255, 255)",
  text: "rgb(31, 35, 40)",
};

let probe: CanvasRenderingContext2D | null | undefined;

/** Resolves any CSS colour, oklch() and color-mix() included, to rgb() or rgba() by painting one pixel. */
export function toRgb(color: string, fallback: string): string {
  const value = color.trim();
  if (!value) return fallback;
  if (probe === undefined) {
    probe =
      typeof document === "undefined"
        ? null
        : document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return fallback;
  if (!CSS.supports("color", value)) return fallback;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#000";
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  return a === 255
    ? `rgb(${r}, ${g}, ${b})`
    : `rgba(${r}, ${g}, ${b}, ${Math.round(((a ?? 0) / 255) * 100) / 100})`;
}

function readColors(element: HTMLElement, options: MapboxRendererOptions): ThemeColors {
  // A probe inside the container resolves var(), light-dark() and the container's color-scheme the way the
  // browser would for the container's own text.
  const probeElement = document.createElement("span");
  probeElement.style.display = "none";
  element.append(probeElement);
  const read = (name: string, fallback: string) => {
    probeElement.style.color = "";
    probeElement.style.color = `var(${name})`;
    const value = probeElement.style.color ? getComputedStyle(probeElement).color : "";
    return toRgb(value, fallback);
  };
  const style = getComputedStyle(element);
  const configured = typeof options.colorScheme === "function" ? options.colorScheme() : options.colorScheme;
  const scheme: ColorScheme =
    configured ??
    (style.colorScheme.includes("dark") && !style.colorScheme.includes("light") ? "dark" : "light");
  const accent = read("--mbx-a2ui-accent", FALLBACK.accent);
  const colors: ThemeColors = {
    scheme,
    accent,
    series: [
      accent,
      read("--mbx-a2ui-series-2", FALLBACK.series[1]!),
      read("--mbx-a2ui-series-3", FALLBACK.series[2]!),
      read("--mbx-a2ui-series-4", FALLBACK.series[3]!),
    ],
    surface: read("--mbx-a2ui-surface", FALLBACK.surface),
    text: read("--mbx-a2ui-text", FALLBACK.text),
  };
  probeElement.remove();
  return colors;
}

const same = (a: ThemeColors, b: ThemeColors) => JSON.stringify(a) === JSON.stringify(b);

/** The container's theme colours, kept current as the page's theme attributes or colour scheme change. */
export function useThemeColors(
  ref: RefObject<HTMLElement | null>,
  options: MapboxRendererOptions,
): ThemeColors {
  const [colors, setColors] = useState<ThemeColors>(FALLBACK);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const next = readColors(element, options);
      setColors((current) => (same(current, next) ? current : next));
    };
    update();
    const observer = new MutationObserver(update);
    for (const node of [document.documentElement, document.body]) {
      observer.observe(node, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    }
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    media?.addEventListener("change", update);
    return () => {
      observer.disconnect();
      media?.removeEventListener("change", update);
    };
  }, [ref, options]);
  return colors;
}
