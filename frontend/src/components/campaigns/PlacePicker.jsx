import { LocateFixed, MapPin } from 'lucide-react';
import { AddressSearch } from '@/components/campaigns/AddressSearch';
import { Button } from '@/components/ui/button';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { RADIUS_OPTIONS } from '@/utils/radius';

/** Parts for pages that search around a place, which comes from usePlace. */

const STATUS_TEXT = {
  idle: 'Use your location, or search for a place.',
  locating: 'Finding your location… Your browser may ask you to allow it.',
  refused: 'Your location is not shared with this site. Search for a place instead.',
  unavailable: 'Your location could not be found. Search for a place instead.',
};

/** Asks where to search. The address field is there from the start. */
function PlacePicker({
  title = 'Where do you want to help?', status, onLocate, onChoose, buttonVariant, className,
}) {
  const isLocating = status === 'locating';

  return (
    <div className={cn('nearby-picker', className)}>
      <h2 className="campaigns-empty-title">{title}</h2>
      <p className="nearby-picker-status" role="status">
        {isLocating && <Spinner size="sm" />}
        {STATUS_TEXT[status]}
      </p>
      <Button type="button" variant={buttonVariant} disabled={isLocating} onClick={onLocate}>
        <LocateFixed className="size-4" aria-hidden="true" />
        Use my location
      </Button>
      <AddressSearch
        id="nearby-search"
        label="Search for a place"
        onSelect={({ address, lng, lat }) => onChoose({ name: address, lng, lat })}
      />
      <p className="text-xs text-muted-foreground">
        We only use your location to find campaigns. It is not saved.
      </p>
    </div>
  );
}

/** The chosen place, with a button to choose another one. */
function ChosenPlace({ place, onChange }) {
  return (
    <p className="nearby-place">
      <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="truncate" title={place.name}>
        Near <strong>{place.name}</strong>
      </span>
      <Button type="button" variant="link" size="sm" onClick={onChange}>
        Change<span className="sr-only"> place</span>
      </Button>
    </p>
  );
}

function RadiusSelect({ value, onChange }) {
  return (
    <Select items={RADIUS_OPTIONS} value={value} onValueChange={onChange}>
      <SelectTrigger className="campaigns-select-trigger" aria-label="Distance">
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

export { ChosenPlace, PlacePicker, RadiusSelect };
