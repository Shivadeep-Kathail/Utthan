import { useRef, useCallback, useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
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
 * DraggableMarker — a marker the user can drag to fine-tune position.
 */
function DraggableMarker({ position, onDragEnd }) {
  const markerRef = useRef(null);

  const eventHandlers = useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (marker) {
          onDragEnd(marker.getLatLng());
        }
      },
    }),
    [onDragEnd],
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
 *   label     — of the address field
 *   value     — current location value: { type, coordinates: [lng, lat], address }
 *   onChange  — called with updated location object
 *   error     — error message to display
 *
 * Outputs GeoJSON-style: coordinates are [longitude, latitude].
 * Leaflet uses [latitude, longitude] internally — this component handles the swap.
 */
export function LocationPicker({ label = 'Campaign Location', value, onChange, error }) {
  const mapRef = useRef(null);

  // Convert GeoJSON [lng, lat] → Leaflet [lat, lng]
  const markerPosition =
    value?.coordinates?.length === 2
      ? [value.coordinates[1], value.coordinates[0]]
      : null;

  /**
   * Update form state with new position.
   * Accepts Leaflet's {lat, lng} and converts to GeoJSON [lng, lat].
   */
  const updatePosition = useCallback(
    (latlng, address) => {
      onChange({
        type: 'Point',
        coordinates: [latlng.lng, latlng.lat], // GeoJSON: [lng, lat]
        address: address || value?.address || '',
      });
    },
    [onChange, value?.address],
  );

  const handleAddressSelect = ({ lat, lng, address }) => {
    updatePosition({ lat, lng }, address);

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
        id="location-search"
        label={label}
        initialText={value?.address}
        fallback="You can click the map instead."
        invalid={error}
        describedBy={error ? 'location-error' : undefined}
        onSelect={handleAddressSelect}
        onTextChange={handleTextChange}
      />

      {/* Map */}
      <div className="location-picker-map-wrap">
        <MapContainer
          center={markerPosition || DEFAULT_CENTER}
          zoom={markerPosition ? SELECTED_ZOOM : DEFAULT_ZOOM}
          className="location-picker-map"
          ref={mapRef}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapClickHandler onMapClick={handleMapClick} />
          <SizeWatcher />
          {markerPosition && (
            <DraggableMarker
              position={markerPosition}
              onDragEnd={handleMarkerDrag}
            />
          )}
        </MapContainer>
        <p className="location-picker-hint">
          Click the map or drag the marker to fine-tune the location. The
          address is saved exactly as it is written above.
        </p>
      </div>

      {error && (
        <FieldError id="location-error">
          {error}
        </FieldError>
      )}
    </div>
  );
}
