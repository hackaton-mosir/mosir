"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Coords } from "@/lib/portal/location";
import { cn } from "@/lib/utils";
import { boundsOf, type Place } from "./places";

/** Free vector tiles, no API key; attribution stays visible via the compact control. */
const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
/** Copied from node_modules/maplibre-gl/dist; bump together with the package version. */
const WORKER_URL = "/vendor/maplibre-gl-worker-6.19.0.mjs";
const LUBLIN: [number, number] = [22.5684, 51.2465];
/** Clears the search overlay (~112px) + marker height on top, the card rail at the bottom, half a marker sideways. */
export const FIT_PADDING: Padding = { top: 176, bottom: 196, left: 72, right: 72 };
const MAX_FIT_ZOOM = 14.5;
/** Never zoom out on focus; only bring a distant overview closer. */
const FOCUS_ZOOM = 13;

export interface Padding { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number }
const HANDLERS = ["dragPan", "scrollZoom", "touchZoomRotate", "doubleClickZoom", "keyboard", "boxZoom"] as const;

export interface FacilityMapProps {
  readonly places: readonly Place[];
  readonly selectedKey?: string;
  readonly user?: Coords;
  readonly renderMarker: (place: Place, selected: boolean) => ReactNode;
  readonly onSelect: (key: string) => void;
  readonly className?: string;
  /** false = static preview (home hero): no gestures, no zoom buttons. */
  readonly interactive?: boolean;
  /** Space covered by overlays; the view refits whenever it changes. */
  readonly padding?: Padding;
}

type Status = "loading" | "ready" | "failed";

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** MapLibre is loaded on demand; markers are React portals so they share the portal design tokens. */
export function FacilityMap({ places, selectedKey, user, renderMarker, onSelect, className, interactive = true, padding = FIT_PADDING }: FacilityMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<typeof import("maplibre-gl") | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [hosts, setHosts] = useState<ReadonlyMap<string, HTMLElement>>(new Map());

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | undefined;
    (async () => {
      try {
        const lib = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;
        lib.setWorkerUrl(WORKER_URL);
        libRef.current = lib;
        const bounds = boundsOf(places);
        map = new lib.Map({
          container: containerRef.current,
          style: STYLE_URL,
          center: LUBLIN,
          zoom: 12,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          ...(bounds && { bounds, fitBoundsOptions: { padding, maxZoom: MAX_FIT_ZOOM } }),
        });
        map.touchZoomRotate.disableRotation();
        map.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
        map.addControl(new lib.AttributionControl({ compact: true }), "bottom-right");
        map.on("load", () => {
          if (cancelled || !map) return;
          // Compact attribution starts expanded; keep it as the (i) toggle so it never covers markers.
          map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
          setStatus("ready");
        });
        // Tile hiccups are tolerated; only a style that never loads is fatal (shown in the UI).
        map.on("error", () => { if (!map?.isStyleLoaded() && !cancelled) setStatus((current) => current === "ready" ? current : "failed"); });
        mapRef.current = map;
      } catch {
        // No WebGL or blocked chunk: the rail below still lists every facility.
        if (!cancelled) setStatus("failed");
      }
    })();
    return () => { cancelled = true; map?.remove(); mapRef.current = null; };
    // The map instance lives for the page; place changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current, lib = libRef.current;
    if (status !== "ready" || !map || !lib) return;
    const markers: Marker[] = [];
    const next = new Map<string, HTMLElement>();
    for (const place of places) {
      const element = document.createElement("div");
      element.className = "facility-marker-host";
      markers.push(new lib.Marker({ element, anchor: "bottom" }).setLngLat([place.lng, place.lat]).addTo(map));
      next.set(place.key, element);
    }
    setHosts(next);
    return () => markers.forEach((marker) => marker.remove());
  }, [places, status]);

  const fittedPadding = useRef(padding);
  useEffect(() => {
    const map = mapRef.current;
    if (status !== "ready" || !map) return;
    map.resize(); // the container may have just switched between preview and full screen
    // easeTo({ padding }) persists on the camera; a stale full-screen padding would not fit the preview.
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    // A layout switch refits instantly: a late resize would otherwise stop the camera animation.
    const instant = fittedPadding.current !== padding || prefersReducedMotion();
    fittedPadding.current = padding;
    const bounds = boundsOf(places);
    if (bounds) map.fitBounds(bounds, { padding, maxZoom: MAX_FIT_ZOOM, duration: instant ? 0 : 600 });
    else map.jumpTo({ center: LUBLIN, zoom: 12 });
  }, [places, padding, status]);

  useEffect(() => {
    const map = mapRef.current;
    if (status !== "ready" || !map) return;
    for (const name of HANDLERS) {
      if (interactive) map[name].enable(); else map[name].disable();
    }
    if (interactive) map.touchZoomRotate.disableRotation();
  }, [interactive, status]);

  useEffect(() => {
    const map = mapRef.current;
    const place = places.find((p) => p.key === selectedKey);
    if (status !== "ready" || !map || !place) return;
    map.easeTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), FOCUS_ZOOM), padding, duration: prefersReducedMotion() ? 0 : 500 });
  // Refocus only on a new selection, not when the padding changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, places, status]);

  useEffect(() => {
    const map = mapRef.current, lib = libRef.current;
    if (status !== "ready" || !map || !lib || !user) return;
    const element = document.createElement("div");
    element.className = "map-user-dot";
    element.setAttribute("aria-label", "Twoja lokalizacja");
    const marker = new lib.Marker({ element }).setLngLat([user.lng, user.lat]).addTo(map);
    map.flyTo({ center: [user.lng, user.lat], zoom: Math.max(map.getZoom(), 13), padding, duration: prefersReducedMotion() ? 0 : 900 });
    return () => { marker.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, status]);

  return (
    <div className={cn("facility-map relative size-full bg-[var(--mk-map-land)]", className)} data-static={interactive ? undefined : ""}>
      <div ref={containerRef} className="size-full" role="region" aria-label="Mapa obiektów sportowych w Lublinie" />
      {status === "loading" && <div className="map-loading absolute inset-0" aria-hidden />}
      {status === "failed" && (
        <p role="status" className="absolute inset-x-4 top-1/3 mx-auto max-w-sm rounded-2xl bg-background p-4 text-center text-sm shadow-lg">
          Nie udało się wczytać mapy. Lista obiektów poniżej działa normalnie.
        </p>
      )}
      {places.map((place) => {
        const host = hosts.get(place.key);
        if (!host) return null;
        const selected = place.key === selectedKey;
        return createPortal(
          <button type="button" onClick={() => onSelect(place.key)} aria-pressed={selected} aria-label={place.label}
            className="facility-marker group block focus-visible:outline-none" data-selected={selected || undefined}>
            {renderMarker(place, selected)}
          </button>,
          host,
          place.key,
        );
      })}
    </div>
  );
}
