import { memo, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Circle, CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, ZoomControl,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { cn } from '@/lib/utils';
import { formatDistance, formatLabel } from '@/utils/format';

/**
 * The lucide icons HandCoins, Users, Package and HeartHandshake, copied from
 * typeIcons.js.
 * Leaflet draws its markers from HTML text, so it can't use the components.
 */
const TYPE_ICONS = {
  fundraising:
    '<path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/>',
  participation:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
  'goods-donation':
    '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><polyline points="3.29 7 12 12 20.71 7"/><path d="m7.5 4.27 9 5.15"/>',
  'community-drive':
    '<path d="M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762"/>',
};
const toSvg = (paths) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

const SIZE = 32;
/** In pixels. A wider popup would not fit on the map of a small phone. */
const POPUP_WIDTH = 220;

/**
 * One marker for each place. Campaigns in one town often have exactly the same
 * location. With a marker each, only the top one could be opened.
 */
function groupByPlace(campaigns) {
  const groups = new Map();
  campaigns.forEach((campaign) => {
    const key = campaign.location.coordinates.join();
    groups.set(key, [...(groups.get(key) ?? []), campaign]);
  });

  return [...groups].map(([key, members]) => {
    const [lng, lat] = members[0].location.coordinates;
    const content =
      members.length === 1 ? toSvg(TYPE_ICONS[members[0].type]) : members.length;
    return {
      // A marker's title can't change later, so other campaigns need another key
      key: `${key} ${members.map(({ _id }) => _id).join()}`,
      position: [lat, lng],
      members,
      title: members.length === 1 ? members[0].title : `${members.length} campaigns here`,
      icon: L.divIcon({
        className: 'nearby-marker',
        html: `<span aria-hidden="true">${content}</span>`,
        iconSize: [SIZE, SIZE],
        popupAnchor: [0, -SIZE / 2],
      }),
    };
  });
}

const getBounds = ({ lat, lng }, radius) => L.latLng(lat, lng).toBounds(radius * 2000);

/** Show the whole circle, also after the place or the radius changed. */
function ShowCircle({ place, radius }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(getBounds(place, radius));
  }, [map, place, radius]);
  return null;
}

/**
 * One marker with the campaigns at its place. It is filled while it `isActive`,
 * and tells `onActivate` when it is pointed at or has the focus.
 */
const PlaceMarker = memo(function PlaceMarker({ group, isActive, onActivate }) {
  const { position, title, icon, members } = group;
  const marker = useRef(null);

  useEffect(() => {
    marker.current.getElement().classList.toggle('nearby-marker--active', isActive);
  }, [isActive, icon]);

  // Leaflet doesn't pass on that a marker has the focus
  useEffect(() => {
    const element = marker.current.getElement();
    const activate = () => onActivate(members.map(({ _id }) => _id));
    const deactivate = () => onActivate([]);
    const events = {
      mouseenter: activate, focus: activate, mouseleave: deactivate, blur: deactivate,
    };
    Object.entries(events).forEach((event) => element.addEventListener(...event));
    return () => {
      Object.entries(events).forEach((event) => element.removeEventListener(...event));
    };
  }, [members, onActivate]);

  return (
    <Marker ref={marker} position={position} icon={icon} title={title} riseOnHover>
      <Popup maxWidth={POPUP_WIDTH} maxHeight={220}>
        <ul className="nearby-popup">
          {members.map((campaign) => (
            <li key={campaign._id}>
              <Link to={`/campaigns/${campaign.slug}`}>{campaign.title}</Link>
              <span>
                {formatLabel(campaign.type)} · {formatDistance(campaign.distance)}
              </span>
            </li>
          ))}
        </ul>
      </Popup>
    </Marker>
  );
});

/**
 * Campaigns around `place`, with the searched circle of `radius` km. `active`
 * and `onActivate` are about the ids of the campaigns that are pointed at.
 */
function NearbyMap({ place, radius, campaigns, active, onActivate, className }) {
  // Each group stays the same object until there are other campaigns
  const groups = useMemo(() => groupByPlace(campaigns), [campaigns]);
  const center = [place.lat, place.lng];

  return (
    <>
      <MapContainer
        bounds={getBounds(place, radius)}
        // Below the menus, which the map would otherwise cover
        className={cn('z-0', className)}
        zoomControl={false}
      >
        {/* At the top it would cover the popups on a phone */}
        <ZoomControl position="bottomleft" />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ShowCircle place={place} radius={radius} />
        <Circle
          center={center}
          radius={radius * 1000}
          className="nearby-map-circle"
          interactive={false}
        />
        <CircleMarker center={center} radius={6} className="nearby-map-center" interactive={false} />

        {groups.map((group) => (
          <PlaceMarker
            key={group.key}
            group={group}
            isActive={group.members.some(({ _id }) => active.includes(_id))}
            onActivate={onActivate}
          />
        ))}
      </MapContainer>

      <ul
        className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground"
        aria-label="What the markers mean"
      >
        {Object.entries(TYPE_ICONS).map(([type, paths]) => (
          <li key={type} className="flex items-center gap-1.5">
            <span
              className="nearby-marker"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: toSvg(paths) }}
            />
            {formatLabel(type)}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="nearby-marker" aria-hidden="true">2</span>
          Several at one place
        </li>
      </ul>
    </>
  );
}

export { NearbyMap };
