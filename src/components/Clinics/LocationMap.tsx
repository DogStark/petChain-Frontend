import {
  MapPin,
  Phone,
  Mail,
  Navigation,
  Loader2,
  AlertTriangle,
  Map,
  Crosshair,
  ChevronDown,
  ChevronUp,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";

import SafeExternalLink from "@/components/SafeExternalLink";
import type { ClinicLocation, OperatingHours } from "@/types/clinic";
import { getClinicOpenStatus } from "@/utils/clinicHours";

interface LocationMapProps {
  locations: ClinicLocation[];
  hours?: OperatingHours[];
}

type MapState = "idle" | "loading" | "loaded" | "error" | "no-geolocation";

interface UserLocation {
  lat: number;
  lng: number;
}

interface MapView {
  centerLat: number;
  centerLng: number;
  zoom: number;
}

interface ClusterMarker {
  id: string;
  lat: number;
  lng: number;
  count: number;
  locations: ClinicLocation[];
}

const MIN_ZOOM = 8;
const MAX_ZOOM = 18;
const CLUSTER_PIXEL_RADIUS = 48;

function calculateDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)}m`;
  return `${km.toFixed(1)}km`;
}

function getMapBounds(
  locations: ClinicLocation[],
  userLocation?: UserLocation | null
): MapView {
  const coords = locations
    .filter((l) => l.coordinates)
    .map((l) => l.coordinates!);

  if (userLocation) {
    coords.push(userLocation);
  }

  if (coords.length === 0) {
    return { centerLat: 51.5072, centerLng: -0.1276, zoom: 12 };
  }

  const minLat = Math.min(...coords.map((c) => c.lat));
  const maxLat = Math.max(...coords.map((c) => c.lat));
  const minLng = Math.min(...coords.map((c) => c.lng));
  const maxLng = Math.max(...coords.map((c) => c.lng));

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  const latDiff = maxLat - minLat;
  const lngDiff = maxLng - minLng;
  const maxDiff = Math.max(latDiff, lngDiff);

  let zoom = 12;
  if (maxDiff > 0.5) zoom = 10;
  else if (maxDiff > 0.1) zoom = 11;
  else if (maxDiff < 0.01) zoom = 14;

  return { centerLat, centerLng, zoom };
}

function projectToPixel(
  lat: number,
  lng: number,
  bounds: MapView,
  containerWidth: number,
  containerHeight: number
): { x: number; y: number } {
  const latRange = 0.01 * Math.pow(2, 14 - bounds.zoom);
  const lngRange = latRange * (containerWidth / containerHeight);

  const x =
    ((lng - bounds.centerLng + lngRange / 2) / lngRange) * containerWidth;
  const y =
    ((bounds.centerLat - lat + latRange / 2) / latRange) * containerHeight;

  return {
    x: Math.max(0, Math.min(containerWidth, x)),
    y: Math.max(0, Math.min(containerHeight, y)),
  };
}

function clusterLocations(
  locations: ClinicLocation[],
  bounds: MapView,
  containerWidth: number,
  containerHeight: number
): ClusterMarker[] {
  const clusters: ClusterMarker[] = [];

  for (const location of locations) {
    if (!location.coordinates) continue;
    const { lat, lng } = location.coordinates;
    const point = projectToPixel(lat, lng, bounds, containerWidth, containerHeight);

    let matched: ClusterMarker | null = null;
    for (const cluster of clusters) {
      const clusterPoint = projectToPixel(
        cluster.lat,
        cluster.lng,
        bounds,
        containerWidth,
        containerHeight
      );
      const dx = clusterPoint.x - point.x;
      const dy = clusterPoint.y - point.y;
      if (Math.sqrt(dx * dx + dy * dy) <= CLUSTER_PIXEL_RADIUS) {
        matched = cluster;
        break;
      }
    }

    if (matched) {
      matched.locations.push(location);
      matched.count = matched.locations.length;
      matched.lat =
        matched.locations.reduce((sum, l) => sum + (l.coordinates?.lat ?? 0), 0) /
        matched.count;
      matched.lng =
        matched.locations.reduce((sum, l) => sum + (l.coordinates?.lng ?? 0), 0) /
        matched.count;
    } else {
      clusters.push({
        id: `cluster-${location.id}`,
        lat,
        lng,
        count: 1,
        locations: [location],
      });
    }
  }

  return clusters;
}

export default function LocationMap({
  locations,
  hours = [],
}: LocationMapProps) {
  const [mapState, setMapState] = useState<MapState>("idle");
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [geolocationSupported, setGeolocationSupported] = useState(true);
  const [consentRequested, setConsentRequested] = useState(false);
  const [consentDenied, setConsentDenied] = useState(false);
  const [expandedLocation, setExpandedLocation] = useState<string | null>(null);
  const [hoveredLocation, setHoveredLocation] = useState<string | null>(null);
  const [activeLocation, setActiveLocation] = useState<string | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 800, height: 400 });
  const [view, setView] = useState<MapView | null>(null);

  const locationsWithCoords = locations.filter((l) => l.coordinates);
  const locationsWithoutCoords = locations.filter((l) => !l.coordinates);
  const allLocations = [...locationsWithCoords, ...locationsWithoutCoords];

  const sortedLocations = userLocation
    ? [...allLocations].sort((a, b) => {
        if (!a.coordinates) return 1;
        if (!b.coordinates) return -1;
        const distA = calculateDistance(
          userLocation.lat,
          userLocation.lng,
          a.coordinates.lat,
          a.coordinates.lng
        );
        const distB = calculateDistance(
          userLocation.lat,
          userLocation.lng,
          b.coordinates.lat,
          b.coordinates.lng
        );
        return distA - distB;
      })
    : allLocations;

  const defaultBounds = getMapBounds(locationsWithCoords, userLocation);
  const mapBounds = view ?? defaultBounds;
  const selectedLocation = allLocations.find(
    (location) => location.id === activeLocation
  );
  const selectedDistance =
    selectedLocation?.coordinates && userLocation
      ? calculateDistance(
          userLocation.lat,
          userLocation.lng,
          selectedLocation.coordinates.lat,
          selectedLocation.coordinates.lng
        )
      : null;
  const selectedOpenStatus = getClinicOpenStatus(hours);

  const clusters = useMemo(
    () =>
      clusterLocations(
        locationsWithCoords,
        mapBounds,
        containerSize.width,
        containerSize.height
      ),
    [locationsWithCoords, mapBounds, containerSize.width, containerSize.height]
  );

  const handleClusterClick = useCallback((cluster: ClusterMarker) => {
    setView({
      centerLat: cluster.lat,
      centerLng: cluster.lng,
      zoom: Math.min(MAX_ZOOM, mapBounds.zoom + 2),
    });
  }, [mapBounds.zoom]);

  const handleZoomIn = useCallback(() => {
    setView({
      centerLat: mapBounds.centerLat,
      centerLng: mapBounds.centerLng,
      zoom: Math.min(MAX_ZOOM, mapBounds.zoom + 1),
    });
  }, [mapBounds]);

  const handleZoomOut = useCallback(() => {
    setView({
      centerLat: mapBounds.centerLat,
      centerLng: mapBounds.centerLng,
      zoom: Math.max(MIN_ZOOM, mapBounds.zoom - 1),
    });
  }, [mapBounds]);

  useEffect(() => {
    if (!navigator.geolocation) {
      setGeolocationSupported(false);
      setMapState("no-geolocation");
      return;
    }

    setMapState("loading");
    const timeout = setTimeout(() => {
      setMapState("loaded");
    }, 1500);

    return () => clearTimeout(timeout);
  }, []);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeolocationSupported(false);
      setMapState("no-geolocation");
      return;
    }

    setConsentRequested(true);
    setMapState("loading");

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setMapState("loaded");
      },
      (error) => {
        switch (error.code) {
          case error.PERMISSION_DENIED:
            setConsentDenied(true);
            setMapState("no-geolocation");
            break;
          case error.POSITION_UNAVAILABLE:
          case error.TIMEOUT:
          default:
            setMapState("error");
            break;
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }, []);

  const handleRetry = useCallback(() => {
    setUserLocation(null);
    setConsentRequested(false);
    setConsentDenied(false);
    setMapState("loading");
    setTimeout(() => {
      setMapState("loaded");
    }, 1000);
  }, []);

  const handleLocationClick = useCallback((locationId: string) => {
    setActiveLocation((prev) => (prev === locationId ? null : locationId));
    setExpandedLocation((prev) => (prev === locationId ? null : locationId));
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent, locationId: string) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleLocationClick(locationId);
      }
    },
    [handleLocationClick]
  );

  const getNavigateUrl = (location: ClinicLocation) => {
    if (location.coordinates) {
      return `https://www.google.com/maps/dir/?api=1&destination=${location.coordinates.lat},${location.coordinates.lng}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${location.address}, ${location.city}`
    )}`;
  };

  const getCallUrl = (phone: string) => `tel:${phone.replace(/\s/g, "")}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 h-full">
      {/* Map Area */}
      <div
        className="bg-blue-50 rounded-3xl overflow-hidden relative min-h-[300px] lg:min-h-[400px]"
        role="region"
        aria-label="Clinic location map"
        aria-live="polite"
      >
        {mapState === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center bg-blue-50/80 z-10">
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin" aria-hidden="true" />
            <span className="sr-only">Loading map…</span>
          </div>
        )}

        <div
          ref={mapContainerRef}
          className="relative w-full h-full min-h-[300px] lg:min-h-[400px]"
        >
          {/* Accessible map controls */}
          <div
            className="absolute top-3 right-3 z-20 flex flex-col gap-1"
            role="group"
            aria-label="Map zoom controls"
          >
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={mapBounds.zoom >= MAX_ZOOM}
              className="p-2 bg-white rounded-lg shadow hover:bg-gray-50 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={mapBounds.zoom <= MIN_ZOOM}
              className="p-2 bg-white rounded-lg shadow hover:bg-gray-50 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Cluster and single markers */}
          {clusters.map((cluster) => {
            const point = projectToPixel(
              cluster.lat,
              cluster.lng,
              mapBounds,
              containerSize.width,
              containerSize.height
            );

            if (cluster.count > 1) {
              return (
                <button
                  key={cluster.id}
                  type="button"
                  onClick={() => handleClusterClick(cluster)}
                  style={{ left: point.x, top: point.y }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex items-center justify-center w-10 h-10 rounded-full bg-blue-600 text-white font-semibold shadow-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
                  aria-label={`Cluster of ${cluster.count} clinics. Click to zoom in.`}
                >
                  {cluster.count}
                </button>
              );
            }

            const location = cluster.locations[0];
            const isActive = activeLocation === location.id;
            const isHovered = hoveredLocation === location.id;

            return (
              <button
                key={location.id}
                type="button"
                onClick={() => handleLocationClick(location.id)}
                onKeyDown={(e) => handleKeyDown(e, location.id)}
                onMouseEnter={() => setHoveredLocation(location.id)}
                onMouseLeave={() => setHoveredLocation(null)}
                style={{ left: point.x, top: point.y }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 p-1.5 rounded-full shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  isActive || isHovered ? "bg-blue-700" : "bg-blue-600"
                }`}
                aria-label={`Clinic location: ${location.name}`}
                aria-pressed={isActive}
              >
                <MapPin className="w-4 h-4 text-white" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Location list */}
      <div className="space-y-4 overflow-y-auto">
        {sortedLocations.map((location) => {
          const isExpanded = expandedLocation === location.id;
          const isActive = activeLocation === location.id;
          const distance =
            location.coordinates && userLocation
              ? calculateDistance(
                  userLocation.lat,
                  userLocation.lng,
                  location.coordinates.lat,
                  location.coordinates.lng
                )
              : null;

          return (
            <div
              key={location.id}
              className={`bg-white rounded-2xl border p-4 transition-colors ${
                isActive ? "border-blue-500" : "border-gray-200"
              }`}
            >
              <button
                type="button"
                onClick={() => handleLocationClick(location.id)}
                onKeyDown={(e) => handleKeyDown(e, location.id)}
                className="w-full text-left focus:outline-none focus:ring-2 focus:ring-blue-500 rounded-lg"
                aria-expanded={isExpanded}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-gray-900">
                      {location.name}
                    </h3>
                    <p className="text-sm text-gray-600">
                      {location.address}, {location.city}
                    </p>
                    {distance !== null && (
                      <p className="text-xs text-blue-600 mt-1">
                        {formatDistance(distance)} away
                      </p>
                    )}
                  </div>
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-gray-500" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-gray-500" aria-hidden="true" />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div className="mt-3 pt-3 border-t border-gray-100 space-y-2">
                  {location.phone && (
                    <a
                      href={getCallUrl(location.phone)}
                      className="flex items-center gap-2 text-sm text-gray-700 hover:text-blue-600"
                    >
                      <Phone className="w-4 h-4" aria-hidden="true" />
                      {location.phone}
                    </a>
                  )}
                  {location.email && (
                    <a
                      href={`mailto:${location.email}`}
                      className="flex items-center gap-2 text-sm text-gray-700 hover:text-blue-600"
                    >
                      <Mail className="w-4 h-4" aria-hidden="true" />
                      {location.email}
                    </a>
                  )}
                  <SafeExternalLink
                    href={getNavigateUrl(location)}
                    className="flex items-center gap-2 text-sm text-blue-600 hover:underline"
                  >
                    <Navigation className="w-4 h-4" aria-hidden="true" />
                    Get directions
                  </SafeExternalLink>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
