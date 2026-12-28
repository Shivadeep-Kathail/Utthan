import { LocateFixed, MapPin } from 'lucide-react';
import { AddressSearch } from '@/components/campaigns/AddressSearch';
import { Button } from '@/components/ui/button';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { RADIUS_OPTIONS } from '@/utils/radius';

/** Parts for pages that search around a place, which comes from usePlace. */

const STATUS_TEXT = {
  locating: 'Finding your location… Your browser may ask you to allow it.',
  refused: 'Your location is not shared with this site. Search for a place instead.',
  unavailable: 'Your location could not be found. Search for a place instead.',
};

/** What came of asking the browser. Before that it says `children`, if anything. */
function LocationStatus({ status, children }) {
  const text = STATUS_TEXT[status] ?? children;
  return (
    <p
      className={text ? 'flex items-center gap-2 text-sm text-muted-foreground' : 'sr-only'}
      role="status"
    >
      {status === 'locating' && <Spinner size="sm" />}
      {text}
    </p>
  );
}

/**
 * Asks where to search, instead of a list. The address field is there from the
 * start. Within a form, use PlaceField.
 */
function PlacePicker({ status, onLocate, onChoose }) {
  return (
    <div className="mx-auto flex min-h-[40vh] max-w-md flex-col items-center gap-4 py-8 text-center">
      <h2 className="text-lg font-semibold">Where do you want to help?</h2>
      <LocationStatus status={status}>Use your location, or search for a place.</LocationStatus>
      <Button type="button" disabled={status === 'locating'} onClick={onLocate}>
        <LocateFixed className="size-4" aria-hidden="true" />
        Use my location
      </Button>
      <div className="w-full text-left">
        <AddressSearch
          id="nearby-search"
          label="Search for a place"
          onSelect={({ address, city, lng, lat }) => onChoose({ name: address, city, lng, lat })}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        We only use your location to find campaigns. It is not saved.
      </p>
    </div>
  );
}

/**
 * The chosen place, with a button to choose another one. When it `isShort`,
 * only the city and state can be seen. Screen readers always get all of it. It
 * isn't cut off with very large text on a phone, or nothing of it would be left.
 */
function ChosenPlace({ place, isShort = false, onChange }) {
  const { name, city } = place;
  return (
    <p className="flex max-w-lg min-w-0 items-center gap-1.5 text-sm max-[20rem]:flex-wrap">
      <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 truncate max-[20rem]:basis-4/5 max-[20rem]:whitespace-normal" title={name}>
        Near{' '}
        {isShort && city && city !== name ? (
          <>
            <strong aria-hidden="true">{city}</strong>
            <span className="sr-only">{name}</span>
          </>
        ) : (
          <strong>{name}</strong>
        )}
      </span>
      <Button type="button" variant="link" size="sm" onClick={onChange}>
        Change<span className="sr-only"> place</span>
      </Button>
    </p>
  );
}

function RadiusSelect({ value, onChange, variant, className = 'w-44' }) {
  return (
    <Select items={RADIUS_OPTIONS} value={value} onValueChange={onChange}>
      <SelectTrigger variant={variant} className={className} aria-label="Distance">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {RADIUS_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export { ChosenPlace, LocationStatus, PlacePicker, RadiusSelect };
