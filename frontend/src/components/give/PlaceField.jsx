import { LocateFixed } from 'lucide-react';
import { AddressSearch } from '@/components/campaigns/AddressSearch';
import { LocationStatus } from '@/components/campaigns/PlacePicker';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';

/**
 * Asks for the place, as a part of a form: one field to search, and below it
 * the button that asks the browser. `status`, `onLocate` and `onChoose` come
 * from usePlace. `error` says that the place is missing.
 */
function PlaceField({ status, error, onLocate, onChoose }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="text-lg font-semibold">Where are you?</h2>
      <AddressSearch
        id="give-place"
        label="Search for a place"
        isCompact
        invalid={Boolean(error)}
        describedBy="give-place-error give-note"
        onSelect={({ address, city, lng, lat }) => onChoose({ name: address, city, lng, lat })}
      />
      <FieldError id="give-place-error" className="mt-1">{error}</FieldError>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        // Its icon starts where the field starts
        className="-ml-3 self-start"
        disabled={status === 'locating'}
        onClick={onLocate}
      >
        <LocateFixed className="size-4" aria-hidden="true" />
        Use my location
      </Button>
      <LocationStatus status={status} />
    </div>
  );
}

export { PlaceField };
