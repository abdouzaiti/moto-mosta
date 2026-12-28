// Source: Google Maps Platform Code Assist
import { useEffect, useRef, useState } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { notifyIfGmpQuotaError } from '../../utils/mapsQuota';

export interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
}

interface RouteDisplayProps {
  origin: google.maps.LatLngLiteral | null;
  destination: google.maps.LatLngLiteral | null;
  travelMode?: google.maps.TravelModeString;
  onRouteSummary?: (details: RouteSummary | null) => void;
  onRouteError?: (message: string | null) => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function serializeEndpoint(pt: google.maps.LatLngLiteral | null): string {
  if (!pt) return '';
  return `${pt.lat.toFixed(5)},${pt.lng.toFixed(5)}`;
}

/**
 * Computes and draws routes on the active Google Map via Routes API (`Route.computeRoutes`),
 * keeping polylines inside useRef and never auto-retrying failed/quota-limited requests.
 */
export function RouteDisplay({
  origin,
  destination,
  travelMode = 'DRIVING',
  onRouteSummary,
  onRouteError,
}: RouteDisplayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const onRouteSummaryRef = useRef(onRouteSummary);
  const onRouteErrorRef = useRef(onRouteError);

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    onRouteSummaryRef.current = onRouteSummary;
    onRouteErrorRef.current = onRouteError;
  });

  const originKey = serializeEndpoint(origin);
  const destinationKey = serializeEndpoint(destination);

  useEffect(() => {
    if (!originKey || !destinationKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      onRouteSummaryRef.current?.(null);
      onRouteErrorRef.current?.(null);
      setLoading(false);
      return;
    }

    if (!routesLib || !map || !originRef.current || !destinationRef.current) {
      setLoading(false);
      return;
    }

    const requestKey = `${originKey}->${destinationKey}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      setLoading(false);
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originRef.current.lat, lng: originRef.current.lng },
        destination: { lat: destinationRef.current.lat, lng: destinationRef.current.lng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    setLoading(true);
    onRouteErrorRef.current?.(null);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        setLoading(false);

        if (!routes || routes.length === 0) {
          onRouteSummaryRef.current?.(null);
          onRouteErrorRef.current?.('No coastal road route found between these points.');
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#f59e0b',
            strokeOpacity: 0.92,
            strokeWeight: 6,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        onRouteSummaryRef.current?.({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        setLoading(false);
        onRouteSummaryRef.current?.(null);
        notifyIfGmpQuotaError(err);
        onRouteErrorRef.current?.(
          err instanceof Error ? err.message : 'Failed to compute route.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, travelMode]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  if (!loading) return null;

  return (
    <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-lg bg-[#080d17]/90 border border-amber-400/40 text-xs text-amber-200 shadow-lg">
      Calculating route...
    </div>
  );
}
