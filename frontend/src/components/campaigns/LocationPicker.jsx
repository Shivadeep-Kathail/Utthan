import { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import { Circle, MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AddressSearch } from '@/components/campaigns/AddressSearch';
import { FieldError } from '@/components/feedback/FieldError';

/**
 * Fix Leaflet's default marker icon paths that break under bundlers.
 * Vite doesn't resolve the default icon URLs from leaflet's CSS.
 */
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

// Default center (India) when no location is selected yet
const DEFAULT_CENTER = [20.5937, 78.9629]; // [lat, lng] — Leaflet order
const DEFAULT_ZOOM = 5;
const SELECTED_ZOOM = 15;

/** GeoJSON [lng, lat] → Leaflet [lat, lng] */
const toLatLng = ([lng, lat]) => [lat, lng];

/** Where the map starts: with a limit so that its whole circle can be seen. */
const getFirstView = (markerPosition, limit) =>
  (limit
    ? { bounds: L.latLng(toLatLng(limit.center)).toBounds(limit.km * 2000) }
    : {
      center: markerPosition || DEFAULT_CENTER,
      zoom: markerPosition ? SELECTED_ZOOM : DEFAULT_ZOOM,
    });

/**
 * Inner component — handles map click events to reposition marker.
 */
function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng);
    },
  });
  return null;
}

/**
 * The map only notices when the window changes. In a step that is hidden it has
 * no size, and needs to hear when it is shown again.
 */
function SizeWatcher() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize(false));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

/**
 * DraggableMarker — a marker the user can drag to fine-tune position. It is
 * always at `position`, so it goes back when the new place isn't accepted.
 */
function DraggableMarker({ position, onDragEnd }) {
  const markerRef = useRef(null);

  const eventHandlers = useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (marker) {
          const place = marker.getLatLng();
          marker.setLatLng(position);
          onDragEnd(place);
        }
      },
    }),
    [onDragEnd, position],
  );

  return (
    <Marker
      position={position}
      draggable
      ref={markerRef}
      eventHandlers={eventHandlers}
    />
  );
}

/**
 * LocationPicker — address search + interactive map.
 *
 * The address is always the text in the field. The search is only a help: when
 * it is down, or doesn't know a place, people type the address and click the
 * map.
 *
 * Props:
 *   value     — current location value: { type, coordinates: [lng, lat], address }
 *   onChange  — called with updated location object
 *   hint      — what the place is for, below the address (optional)
 *   error     — error message to display
 *   limit     — how far the campaign can be moved: { center: [lng, lat], km }.
 *               The map shows it as a circle, and nothing outside is accepted.
 *               Leave it out when any place is fine
 *
 * Outputs GeoJSON-style: coordinates are [longitude, latitude].
 * Leaflet uses [latitude, longitude] internally — this component handles the swap.
 */
export function LocationPicker({ value, onChange, hint, error, limit }) {
  const mapRef = useRef(null);
  const [isTooFar, setIsTooFar] = useState(false);
  // The address of the last place that was accepted. The field also has what
  // somebody searches for, so it returns to this one when a result is too far
  const [savedAddress, setSavedAddress] = useState(value?.address);
  const [refusals, setRefusals] = useState(0);

  const markerPosition =
    value?.coordinates?.length === 2 ? toLatLng(value.coordinates) : null;

  /**
   * Update form state with new position, unless it is too far away.
   * Accepts Leaflet's {lat, lng} and converts to GeoJSON [lng, lat].
   * Returns whether it was accepted.
   */
  const updatePosition = useCallback(
    (latlng, found) => {
      // Leaflet measures like the server does, see its campaignPlace.js
      const isOutside = Boolean(limit) &&
        L.latLng(toLatLng(limit.center)).distanceTo(latlng) > limit.km * 1000;
      setIsTooFar(isOutside);
      if (isOutside) return false;

      const address = found || value?.address || '';
      setSavedAddress(address);
      onChange({
        type: 'Point',
        coordinates: [latlng.lng, latlng.lat], // GeoJSON: [lng, lat]
        address,
      });
      return true;
    },
    [onChange, value?.address, limit],
  );

  const handleAddressSelect = ({ lat, lng, address }) => {
    if (!updatePosition({ lat, lng }, address)) {
      handleTextChange(savedAddress);
      setRefusals((count) => count + 1);
      return;
    }

    // Fly the map to the selected location
    if (mapRef.current) {
      mapRef.current.flyTo([lat, lng], SELECTED_ZOOM);
    }
  };

  // The marker stays where it is, so a found address can be made more exact
  const handleTextChange = (address) => {
    onChange({
      type: 'Point',
      coordinates: value?.coordinates ?? [],
      address,
    });
  };

  const handleMarkerDrag = useCallback(
    (latlng) => {
      updatePosition(latlng);
    },
    [updatePosition],
  );

  const handleMapClick = useCallback(
    (latlng) => {
      updatePosition(latlng);
    },
    [updatePosition],
  );

  return (
    <div className="location-picker">
      <AddressSearch
        // Starts again with the saved address after a result that was too far
        key={refusals}
        id="location-search"
        label="Address"
        initialText={savedAddress}
        fallback="You can click the map instead."
        invalid={error}
        describedBy={
          [hint && 'location-hint', error && 'location-error'].filter(Boolean).join(' ') || undefined
        }
        onSelect={handleAddressSelect}
        onTextChange={handleTextChange}
      />

      {hint && <p id="location-hint" className="-mt-1.5 text-xs text-muted-foreground">{hint}</p>}
      <FieldError id="location-error">{error}</FieldError>

      <div className="location-picker-map-wrap">
        <MapContainer
          {...getFirstView(markerPosition, limit)}
          className="location-picker-map"
          ref={mapRef}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapClickHandler onMapClick={handleMapClick} />
          <SizeWatcher />
          {limit && (
            <Circle
              center={toLatLng(limit.center)}
              radius={limit.km * 1000}
              className="location-picker-circle"
              interactive={false}
            />
          )}
          {markerPosition && (
            <DraggableMarker
              position={markerPosition}
              onDragEnd={handleMarkerDrag}
            />
          )}
        </MapContainer>
        {isTooFar && (
          <FieldError>Choose a place within {limit.km} km of the original location.</FieldError>
        )}
        <p className="location-picker-hint">
          Click the map or drag the marker to fine-tune the location. The
          address is saved exactly as it is written above.
          {limit && ` You can move it up to ${limit.km} km from the original location.`}
        </p>
      </div>
    </div>
  );
}
