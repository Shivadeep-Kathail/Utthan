import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { ROLE_OPTIONS, STATE_OPTIONS } from '@/components/admin/userActions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

const SEARCH_DELAY = 300;

/** Search field that waits for a pause in typing before searching. */
function SearchBox({ value, onChange }) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  const timer = useRef(null);

  // The search was changed somewhere else, e.g. by "Clear filters"
  useEffect(() => {
    if (value === sent.current) return;
    clearTimeout(timer.current);
    sent.current = value;
    setText(value);
  }, [value]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleChange = (event) => {
    const next = event.target.value;
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      sent.current = next.trim();
      onChange(sent.current);
    }, SEARCH_DELAY);
  };

  return (
    <div className="relative max-sm:col-span-full sm:w-72">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        className="pl-9"
        placeholder="Name or email"
        aria-label="Search users by name or email"
        maxLength={100}
        value={text}
        onChange={handleChange}
      />
    </div>
  );
}

function FilterSelect({ label, options, value, onChange }) {
  return (
    <Select items={options} value={value} onValueChange={onChange}>
      <SelectTrigger className="min-w-40 max-sm:w-full max-sm:min-w-0" aria-label={label}>
        <SelectValue className="block! truncate" />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Which users to list: { search, role, state }. `onChange` gets what changed. */
function UserFilters({ search, role, state, onChange }) {
  return (
    <div className="grid grid-cols-2 items-center gap-2 max-[20rem]:grid-cols-1 sm:flex sm:flex-wrap">
      <SearchBox value={search} onChange={(next) => onChange({ search: next })} />
      <FilterSelect
        label="Filter by role"
        options={ROLE_OPTIONS}
        value={role}
        onChange={(next) => onChange({ role: next })}
      />
      <FilterSelect
        label="Filter by account state"
        options={STATE_OPTIONS}
        value={state}
        onChange={(next) => onChange({ state: next })}
      />
      {(search || role || state) && (
        <Button
          variant="link"
          className="px-2 max-sm:col-span-2 max-sm:justify-self-start max-sm:px-0"
          onClick={() => onChange({ search: '', role: '', state: '' })}
        >
          Clear filters
        </Button>
      )}
    </div>
  );
}

export { UserFilters };
