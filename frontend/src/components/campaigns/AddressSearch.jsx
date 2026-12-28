import { useRef, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { searchAddresses } from '@/api/addresses.api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';

const MIN_LENGTH = 3;

/**
 * Find a place by its name. It searches when asked to, with the button or the
 * Enter key, because the search service doesn't allow it on every letter.
 *
 * Props:
 *   id, label    — of the text field
 *   isCompact    — only the field, with the button as an icon in it. The label
 *                  is still there for screen readers
 *   initialText  — what the field contains at first
 *   fallback     — what to do instead when the search doesn't work
 *   invalid, describedBy — mark the field when the form has an error for it
 *   onSelect     — called with the chosen { address, city, lng, lat }
 *   onTextChange — called with the text while somebody types, for a form that
 *                  also accepts an address that wasn't found (optional)
 */
function AddressSearch({
  id, label, isCompact = false, initialText = '', fallback = 'Please try again later.', invalid,
  describedBy, onSelect, onTextChange,
}) {
  const [text, setText] = useState(initialText);
  const [places, setPlaces] = useState([]);
  const [message, setMessage] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const lastSearch = useRef(0);

  /** Forget the results, and also those that are still on their way. */
  const reset = () => {
    lastSearch.current += 1;
    setPlaces([]);
    setMessage('');
    setIsSearching(false);
  };

  const search = async () => {
    reset();
    if (text.trim().length < MIN_LENGTH) {
      setMessage(`Please type at least ${MIN_LENGTH} letters.`);
      return;
    }

    const thisSearch = lastSearch.current;
    setIsSearching(true);
    let found = [];
    let result;
    try {
      found = await searchAddresses(text);
      result = found.length > 0
        ? `${found.length} ${found.length === 1 ? 'place' : 'places'} found.`
        : 'No place found. Check the spelling, or try a larger town nearby.';
    } catch {
      result = `The address search is not available right now. ${fallback}`;
    }
    if (lastSearch.current !== thisSearch) return;
    setPlaces(found);
    setMessage(result);
    setIsSearching(false);
  };

  const handleChange = (event) => {
    reset();
    setText(event.target.value);
    onTextChange?.(event.target.value);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') reset();
    // While a Hindi word is being composed, Enter only confirms that word
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault(); // don't send the form around this field
    if (!isSearching) search();
  };

  const select = (place) => {
    reset();
    setText(place.address);
    onSelect(place);
  };

  return (
    <div className="location-picker-search">
      <label htmlFor={id} className={isCompact ? 'sr-only' : 'form-label'}>
        {!isCompact && <MapPin className="inline size-4 mr-1" aria-hidden="true" />}
        {label}
      </label>
      <div className="location-picker-row">
        <div className="location-picker-input-wrap">
          {!isCompact && <Search className="location-picker-search-icon" aria-hidden="true" />}
          <Input
            id={id}
            type="text"
            placeholder="City, area or address"
            value={text}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            className={isCompact ? 'pr-12' : 'location-picker-input'}
            aria-describedby={describedBy}
            aria-invalid={Boolean(invalid)}
            autoComplete="off"
          />
          {isCompact && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute top-px right-px"
              aria-label="Search"
              disabled={isSearching}
              // Otherwise the focus would be lost while it searches
              focusableWhenDisabled
              onClick={search}
            >
              {isSearching ? <Spinner size="sm" /> : <Search className="size-5" aria-hidden="true" />}
            </Button>
          )}
        </div>
        {!isCompact && (
          <Button
            type="button"
            variant="outline"
            disabled={isSearching}
            focusableWhenDisabled
            onClick={search}
          >
            {/* A longer label would take the room of the field on phones */}
            <span className={isSearching ? 'opacity-0' : undefined}>Search</span>
            {isSearching && <Spinner size="sm" className="absolute inset-0 m-auto" />}
          </Button>
        )}
      </div>

      {/* The loading sign and the list say enough to those who can see them */}
      <p
        role="status"
        className={places.length > 0 || !message ? 'sr-only' : 'text-xs text-muted-foreground'}
      >
        {isSearching ? 'Searching…' : message}
      </p>

      {places.length > 0 && (
        <ul className="location-picker-suggestions" aria-label="Matching addresses">
          {places.map((place) => (
            <li key={place.id}>
              <button
                type="button"
                className="location-picker-suggestion"
                onClick={() => select(place)}
              >
                <MapPin className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>{place.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export { AddressSearch };
