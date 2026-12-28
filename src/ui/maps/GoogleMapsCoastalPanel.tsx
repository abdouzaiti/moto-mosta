import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type { MapMouseEvent } from '@vis.gl/react-google-maps';
import {
  Coffee,
  Compass,
  Fuel,
  Layers,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { TelemetryData } from '../../config/types';
import {
  MOSTAGANEM_CENTER,
  notifyIfGmpQuotaError,
  worldToMostaganemLatLng,
} from '../../utils/mapsQuota';
import { RouteDisplay, type RouteSummary } from './RouteDisplay';
import { useAutocompleteSuggestions } from './useAutocompleteSuggestions';

interface DiscoveredPlacePin {
  id: string;
  name: string;
  address: string;
  rating?: number | null;
  category: 'search' | 'gas_station' | 'cafe' | 'landmark' | 'custom';
  location: google.maps.LatLngLiteral;
}

interface GoogleMapsCoastalPanelProps {
  telemetry: TelemetryData;
  useMetric: boolean;
}

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

const PlacePinMarker: React.FC<{
  place: DiscoveredPlacePin;
  isSelected: boolean;
  onSelect: (place: DiscoveredPlacePin) => void;
  onRouteTo: (place: DiscoveredPlacePin) => void;
  onCloseInfo: () => void;
}> = ({ place, isSelected, onSelect, onRouteTo, onCloseInfo }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const colors =
    place.category === 'gas_station'
      ? { bg: '#f59e0b', border: '#92400e', glyph: '#111827' }
      : place.category === 'cafe'
        ? { bg: '#fb7185', border: '#9f1239', glyph: '#ffffff' }
        : place.category === 'landmark'
          ? { bg: '#38bdf8', border: '#075985', glyph: '#082f49' }
          : { bg: '#34d399', border: '#065f46', glyph: '#022c22' };

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.location}
        title={place.name}
        onClick={() => onSelect(place)}
      >
        <Pin background={colors.bg} borderColor={colors.border} glyphColor={colors.glyph} />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={250} onCloseClick={onCloseInfo}>
          <div className="p-1 text-slate-900">
            <div className="font-bold text-xs leading-snug">{place.name}</div>
            {place.address && (
              <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">{place.address}</div>
            )}
            {typeof place.rating === 'number' && (
              <div className="text-[11px] font-medium text-amber-700 mt-1">
                Rating: {place.rating.toFixed(1)} / 5
              </div>
            )}
            <button
              type="button"
              onClick={() => onRouteTo(place)}
              className="mt-2 w-full px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Navigation className="w-3 h-3 text-amber-400" />
              Route from Bike
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const RiderMarker: React.FC<{
  position: google.maps.LatLngLiteral;
  zone: string;
  speedLabel: string;
}> = ({ position, zone, speedLabel }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title="Your Motorcycle (In-Game GPS)"
        onClick={() => setInfoOpen((v) => !v)}
      >
        <div className="px-2 py-1 rounded-full bg-amber-400 text-slate-950 border-2 border-white shadow-lg flex items-center gap-1 text-[10px] font-extrabold tracking-wide">
          <Compass className="w-3 h-3 shrink-0" />
          BIKE
        </div>
      </AdvancedMarker>

      {infoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={220} onCloseClick={() => setInfoOpen(false)}>
          <div className="p-1 text-slate-900">
            <div className="font-bold text-xs">Rider GPS (In-Game)</div>
            <div className="text-[11px] text-slate-600 mt-0.5">{zone}</div>
            <div className="text-[11px] font-semibold text-slate-800 mt-0.5">{speedLabel}</div>
            <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
              {position.lat.toFixed(5)}, {position.lng.toFixed(5)}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const CoastalMapInner: React.FC<{
  riderPos: google.maps.LatLngLiteral;
  telemetry: TelemetryData;
  useMetric: boolean;
}> = ({ riderPos, telemetry, useMetric }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const isLoaded = useApiIsLoaded();
  const loadingStatus = useApiLoadingStatus();

  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('hybrid');
  const [searchInput, setSearchInput] = useState('');
  const [placesList, setPlacesList] = useState<DiscoveredPlacePin[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);

  const [routeOrigin, setRouteOrigin] = useState<google.maps.LatLngLiteral | null>(null);
  const [routeDestination, setRouteDestination] = useState<DiscoveredPlacePin | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const riderSnapshotRef = useRef<google.maps.LatLngLiteral>(riderPos);
  riderSnapshotRef.current = riderPos;

  const autocompleteOptions = useMemo<Partial<google.maps.places.AutocompleteRequest>>(
    () => ({
      includedRegionCodes: ['dz'],
      locationBias: { center: MOSTAGANEM_CENTER, radius: 20000 },
    }),
    [],
  );

  const {
    suggestions,
    isLoading: searchLoading,
    error: searchError,
    retry: retrySearch,
    resetSession,
  } = useAutocompleteSuggestions(searchInput, autocompleteOptions);

  const speedVal = Math.round(telemetry.speedKmh * (useMetric ? 1 : 0.621371));
  const speedLabel = `${speedVal} ${useMetric ? 'km/h' : 'mph'}`;

  const centerOnRider = useCallback(() => {
    if (!map) return;
    map.panTo(riderSnapshotRef.current);
    map.setZoom(14);
  }, [map]);

  const startRouteToPlace = useCallback((place: DiscoveredPlacePin) => {
    setRouteOrigin({ ...riderSnapshotRef.current });
    setRouteDestination(place);
    setSelectedPlaceId(place.id);
    setRouteError(null);
  }, []);

  const clearRoute = useCallback(() => {
    setRouteOrigin(null);
    setRouteDestination(null);
    setRouteSummary(null);
    setRouteError(null);
  }, []);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport', 'rating'],
        });
        resetSession();
        setSearchInput('');

        if (!place.location) return;
        const latLng: google.maps.LatLngLiteral = {
          lat: place.location.lat(),
          lng: place.location.lng(),
        };
        const pin: DiscoveredPlacePin = {
          id: place.id || `place_${Date.now()}`,
          name: place.displayName || 'Selected Place',
          address: place.formattedAddress || '',
          rating: place.rating,
          category: 'search',
          location: latLng,
        };

        setPlacesList((prev) => [pin, ...prev.filter((p) => p.id !== pin.id).slice(0, 11)]);
        setSelectedPlaceId(pin.id);

        if (map) {
          if (place.viewport) map.fitBounds(place.viewport);
          else {
            map.panTo(latLng);
            map.setZoom(15);
          }
        }
      } catch (err: unknown) {
        notifyIfGmpQuotaError(err);
        setNearbyError(err instanceof Error ? err.message : 'Unable to fetch place details.');
      }
    },
    [placesLib, resetSession, map],
  );

  const handleSearchNearby = useCallback(
    async (category: 'gas_station' | 'cafe' | 'landmark', includedTypes: string[]) => {
      if (!placesLib || nearbyLoading) return;
      setNearbyLoading(true);
      setNearbyError(null);

      const centerPoint = map?.getCenter()
        ? { lat: map.getCenter()!.lat(), lng: map.getCenter()!.lng() }
        : MOSTAGANEM_CENTER;

      try {
        const { places } = await placesLib.Place.searchNearby({
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating'],
          locationRestriction: {
            center: centerPoint,
            radius: 6500,
          },
          includedPrimaryTypes: includedTypes,
          maxResultCount: 6,
        });

        const mapped: DiscoveredPlacePin[] = (places ?? [])
          .filter((p) => Boolean(p.location))
          .map((p) => ({
            id: p.id || `nearby_${Math.random()}`,
            name: p.displayName || 'Nearby Stop',
            address: p.formattedAddress || '',
            rating: p.rating,
            category,
            location: {
              lat: p.location!.lat(),
              lng: p.location!.lng(),
            },
          }));

        setPlacesList(mapped);
        setSelectedPlaceId(mapped[0]?.id ?? null);
        if (mapped.length === 0) {
          setNearbyError('No places returned in this area.');
        } else if (map && mapped[0]) {
          map.panTo(mapped[0].location);
        }
      } catch (err: unknown) {
        notifyIfGmpQuotaError(err);
        setNearbyError(err instanceof Error ? err.message : 'Unable to load nearby stops.');
      } finally {
        setNearbyLoading(false);
      }
    },
    [placesLib, nearbyLoading, map],
  );

  const handleMapClick = useCallback(
    (ev: MapMouseEvent) => {
      const latLng = ev.detail.latLng;
      if (!latLng) return;
      const pin: DiscoveredPlacePin = {
        id: 'custom_pin',
        name: 'Custom Route Waypoint',
        address: `${latLng.lat.toFixed(5)}, ${latLng.lng.toFixed(5)}`,
        category: 'custom',
        location: { lat: latLng.lat, lng: latLng.lng },
      };
      setPlacesList((prev) => [pin, ...prev.filter((p) => p.id !== 'custom_pin')]);
      startRouteToPlace(pin);
    },
    [startRouteToPlace],
  );

  if (loadingStatus === APILoadingStatus.FAILED || loadingStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-4 text-xs text-rose-200">
        Unable to load Google Maps Platform right now. Check your API key permissions or network connection.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Search + Quick Coastal Discovery Bar */}
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search real places in Mostaganem (cafés, stations, beaches...)"
            className="w-full h-9 pl-9 pr-8 rounded-lg bg-white/[0.06] border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400/70"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                resetSession();
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {suggestions.length > 0 && (
            <ul className="absolute left-0 right-0 top-10 z-30 rounded-lg bg-[#0d1422] border border-white/15 shadow-2xl max-h-48 overflow-y-auto divide-y divide-white/[0.06]">
              {suggestions.map((s) => {
                const pred = s.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || pred.text.text}>
                    <button
                      type="button"
                      onClick={() => {
                        void handleSelectSuggestion(s);
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-slate-100 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">{pred.text.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!isLoaded || nearbyLoading}
            onClick={() => {
              void handleSearchNearby('gas_station', ['gas_station']);
            }}
            className="h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-medium text-amber-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Fuel className="w-3 h-3" />
            Fuel Stops
          </button>

          <button
            type="button"
            disabled={!isLoaded || nearbyLoading}
            onClick={() => {
              void handleSearchNearby('cafe', ['cafe']);
            }}
            className="h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[11px] font-medium text-rose-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Coffee className="w-3 h-3" />
            Cafés
          </button>

          <button
            type="button"
            disabled={!isLoaded || nearbyLoading}
            onClick={() => {
              void handleSearchNearby('landmark', ['tourist_attraction', 'park']);
            }}
            className="h-7 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] font-medium text-sky-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3 h-3" />
            Landmarks
          </button>

          <button
            type="button"
            onClick={centerOnRider}
            className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Compass className="w-3 h-3 text-amber-400" />
            Center Bike
          </button>

          <button
            type="button"
            onClick={() => setMapTypeId((m) => (m === 'hybrid' ? 'roadmap' : 'hybrid'))}
            className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer ml-auto"
          >
            <Layers className="w-3 h-3 text-sky-300" />
            {mapTypeId === 'hybrid' ? 'Satellite' : 'Road Map'}
          </button>
        </div>

        {searchError && (
          <div className="text-[11px] text-rose-300 flex items-center justify-between bg-rose-950/35 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
            <span>Unable to search places. Check your network or API quota.</span>
            <button type="button" onClick={retrySearch} className="underline font-semibold cursor-pointer">
              Retry
            </button>
          </div>
        )}
        {nearbyError && !searchError && (
          <div className="text-[11px] text-amber-200 bg-amber-950/35 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
            {nearbyError}
          </div>
        )}
        {(searchLoading || nearbyLoading) && (
          <div className="text-[11px] text-slate-400">Searching Google Maps Places...</div>
        )}
      </div>

      {/* Interactive Google Map Canvas with explicit non-zero height */}
      <div className="relative h-[300px] sm:h-[360px] w-full rounded-xl overflow-hidden border border-white/15 bg-[#080d17]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={MOSTAGANEM_CENTER}
          defaultZoom={13}
          mapTypeId={mapTypeId}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={false}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          onClick={handleMapClick}
          className="w-full h-full"
        >
          <RiderMarker position={riderPos} zone={telemetry.currentZone} speedLabel={speedLabel} />

          {placesList.map((place) => (
            <PlacePinMarker
              key={place.id}
              place={place}
              isSelected={selectedPlaceId === place.id}
              onSelect={(p) => setSelectedPlaceId(p.id)}
              onRouteTo={startRouteToPlace}
              onCloseInfo={() => setSelectedPlaceId(null)}
            />
          ))}

          <RouteDisplay
            origin={routeOrigin}
            destination={routeDestination?.location ?? null}
            travelMode="DRIVING"
            onRouteSummary={setRouteSummary}
            onRouteError={setRouteError}
          />
        </GoogleMap>
      </div>

      {/* Active Route Summary or Quick Tap Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {routeSummary && routeDestination ? (
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-100 w-full justify-between">
            <div className="flex items-center gap-2">
              <Navigation className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                Route to <strong className="text-white">{routeDestination.name}</strong>:{' '}
                {(routeSummary.distanceMeters / 1000).toFixed(1)} km ·{' '}
                {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min
              </span>
            </div>
            <button
              type="button"
              onClick={clearRoute}
              className="text-amber-300 hover:text-white underline cursor-pointer shrink-0"
            >
              Clear
            </button>
          </div>
        ) : routeError ? (
          <div className="text-rose-300 bg-rose-950/35 border border-rose-500/30 rounded-lg px-2.5 py-1.5 w-full flex items-center justify-between">
            <span>{routeError}</span>
            <button type="button" onClick={clearRoute} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        ) : (
          <p className="text-slate-400">
            Click anywhere on the map or pick a Google Maps place pin to compute a live coastal motorcycle route.
          </p>
        )}
      </div>
    </div>
  );
};

export const GoogleMapsCoastalPanel: React.FC<GoogleMapsCoastalPanelProps> = ({
  telemetry,
  useMetric,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const riderLatLng = useMemo(
    () => worldToMostaganemLatLng(telemetry.positionX, telemetry.positionZ),
    [telemetry.positionX, telemetry.positionZ],
  );

  if (!apiKey) {
    return (
      <div className="rounded-xl border border-amber-400/35 bg-amber-950/25 p-4 text-xs text-amber-100">
        Google Maps API key is not configured. Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in your environment secrets to enable live maps, places search, and route planning.
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      libraries={['places', 'routes', 'marker']}
      language="en"
      region="DZ"
    >
      <CoastalMapInner riderPos={riderLatLng} telemetry={telemetry} useMetric={useMetric} />
    </APIProvider>
  );
};
