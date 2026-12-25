import { useRef, useState } from 'react';
import { Tags, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/feedback/FieldError';
import { getTagsError, MAX_TAGS, withTyped } from '@/utils/tags';

/**
 * TagInput — add and remove the tags of a campaign.
 *
 * Enter, a comma or the button adds what was typed. Text that is still in the
 * field when the form is sent counts too, so it is a part of the value.
 *
 * Props:
 *   value    — { list, text }: the tags, and what is typed but not added yet
 *   onChange — called with the new value
 *   inputRef — the form uses it to focus the field when it has an error
 *   error    — message from the form
 */
export function TagInput({ value, onChange, inputRef, error }) {
  const { list, text } = value;
  const [problem, setProblem] = useState('');
  const field = useRef(null);
  const message = problem || error;

  /** Add what was typed, and keep `rest` in the field. */
  const add = (typed, rest = '') => {
    const next = withTyped(list, typed);
    const nextProblem = getTagsError(next);
    setProblem(nextProblem);
    if (nextProblem) onChange({ list, text: rest ? `${typed},${rest}` : typed });
    else onChange({ list: next, text: rest });
  };

  const handleChange = (event) => {
    const typed = event.target.value;
    const end = typed.lastIndexOf(',');
    if (end === -1) {
      setProblem('');
      onChange({ list, text: typed });
    } else {
      // Also when several were pasted: only the last one may be unfinished
      add(typed.slice(0, end), typed.slice(end + 1).trimStart());
    }
  };

  const handleKeyDown = (event) => {
    // While a Hindi word is being composed, Enter only confirms that word
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault(); // don't send the form around this field
    add(text);
  };

  const remove = (tag, event) => {
    setProblem('');
    onChange({ list: list.filter((other) => other !== tag), text });
    // The button is gone now. With the keyboard, go on from the field
    if (event.detail === 0) field.current?.focus();
  };

  return (
    <div className="form-field">
      <label htmlFor="campaign-tags" className="form-label">
        <Tags className="inline size-4 mr-1" aria-hidden="true" />
        Tags (optional)
      </label>

      {list.length > 0 && (
        <ul className="tag-list" aria-label="Added tags">
          {list.map((tag) => (
            <li key={tag} className="tag">
              #{tag}
              <button
                type="button"
                className="tag-remove"
                onClick={(event) => remove(tag, event)}
                aria-label={`Remove tag ${tag}`}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <Input
          id="campaign-tags"
          ref={(element) => {
            field.current = element;
            inputRef(element);
          }}
          placeholder="e.g. school books"
          value={text}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          aria-invalid={Boolean(message)}
          aria-describedby={message ? 'campaign-tags-error' : 'campaign-tags-hint'}
          autoComplete="off"
        />
        <Button type="button" variant="outline" onClick={() => add(text)}>
          Add
        </Button>
      </div>

      <p id="campaign-tags-hint" className="text-xs text-muted-foreground">
        {list.length} of {MAX_TAGS} · People can find your campaign by them.
      </p>
      {message && (
        <FieldError id="campaign-tags-error">
          {message}
        </FieldError>
      )}
    </div>
  );
}
