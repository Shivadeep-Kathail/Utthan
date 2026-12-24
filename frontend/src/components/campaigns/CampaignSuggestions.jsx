import { useEffect, useId, useState } from 'react';
import { Check, Plus, Sparkles } from 'lucide-react';
import { getAiStatus, suggestTags } from '@/api/ai.api';
import { Button } from '@/components/ui/button';
import { formatLabel } from '@/utils/format';
import { MAX_TAGS } from '@/utils/tags';

// What the form asks for as well
const MIN_TITLE = 10;
const MIN_DESCRIPTION = 50;

/**
 * CampaignSuggestions — asks the AI for a category and tags that fit the title
 * and description. Only an empty category is filled in by itself. Everything
 * else is a button, so nothing the creator chose is ever replaced.
 *
 * It shows nothing when the server doesn't offer this, or can't say so. The
 * form around it works the same without it.
 *
 * Props:
 *   title, description — what is in the form right now
 *   category, tags     — what is chosen right now
 *   onCategory         — called with the chosen category, or '' for none
 *   onTags             — called with the new list of tags
 *   fillCategory       — called with the suggested category. Fills it in when
 *                        there is none yet, and returns whether it did
 */
export function CampaignSuggestions({
  title, description, category, tags, onCategory, onTags, fillCategory,
}) {
  const [isOffered, setIsOffered] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [askedTooEarly, setAskedTooEarly] = useState(false);
  const [suggestions, setSuggestions] = useState(null);
  const [isFilledIn, setIsFilledIn] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    getAiStatus()
      .then(({ data }) => { if (!ignore) setIsOffered(data.suggestTags); })
      .catch(() => {});
    return () => { ignore = true; };
  }, []);

  if (!isOffered) return null;

  const isReady =
    title.trim().length >= MIN_TITLE &&
    description.trim().length >= MIN_DESCRIPTION;

  const ask = async () => {
    setAskedTooEarly(!isReady);
    if (!isReady) return;

    setIsAsking(true);
    setError('');
    try {
      const { data } = await suggestTags({ title, description });
      const suggested = data.suggestions.category;
      setSuggestions(data.suggestions);
      setIsFilledIn(!!suggested && fillCategory(suggested));
    } catch (err) {
      setSuggestions(null);
      setError(err.message);
    } finally {
      setIsAsking(false);
    }
  };

  const toggle = (tag) =>
    onTags(tags.includes(tag) ? tags.filter((other) => other !== tag) : [...tags, tag]);

  const isChosen = !!suggestions && category === suggestions.category;
  const isEmpty = suggestions && !suggestions.category && suggestions.tags.length === 0;

  let message = '';
  if (askedTooEarly && !isReady) {
    message = `Write a title of at least ${MIN_TITLE} characters and a description of at least ${MIN_DESCRIPTION} first.`;
  } else if (error) {
    message = error;
  } else if (isEmpty) {
    message = 'There are no suggestions for this text. Choose the category and tags yourself.';
  } else if (isFilledIn && isChosen) {
    message = `We set the category to ${formatLabel(category)}. Change it if it doesn't fit${
      suggestions.tags.length > 0 ? ', and choose the tags you want.' : '.'}`;
  } else if (suggestions) {
    message = 'Choose what fits.';
  }

  return (
    <div className="suggestions">
      <div className="suggestions-ask">
        <Button type="button" variant="outline" loading={isAsking} onClick={ask}>
          <Sparkles className="size-4" aria-hidden="true" />
          Suggest category and tags
        </Button>
        <p className="text-xs text-muted-foreground">
          Sends your title and description to Google Gemini, an AI service.
        </p>
      </div>

      <p role="status" className={message ? 'text-sm' : 'sr-only'}>
        {message}
      </p>

      {suggestions?.category && (
        <SuggestionRow label="Category">
          <Suggestion
            isUsed={isChosen}
            onClick={() => onCategory(isChosen ? '' : suggestions.category)}
          >
            {formatLabel(suggestions.category)}
          </Suggestion>
        </SuggestionRow>
      )}

      {suggestions?.tags.length > 0 && (
        <SuggestionRow label="Tags">
          {suggestions.tags.map((tag) => (
            <Suggestion
              key={tag}
              isUsed={tags.includes(tag)}
              disabled={!tags.includes(tag) && tags.length >= MAX_TAGS}
              onClick={() => toggle(tag)}
            >
              #{tag}
            </Suggestion>
          ))}
        </SuggestionRow>
      )}
    </div>
  );
}

/** What is suggested for one field, with the name of that field. */
function SuggestionRow({ label, children }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="suggestions-row">
      <p id={id} className="suggestions-label">
        <span className="sr-only">Suggested </span>
        {label}
      </p>
      <div className="suggestions-list">{children}</div>
    </div>
  );
}

function Suggestion({ isUsed, children, ...props }) {
  const Icon = isUsed ? Check : Plus;
  return (
    <Button
      type="button"
      size="sm"
      variant={isUsed ? 'secondary' : 'outline'}
      className="h-auto min-h-7 max-w-full shrink text-left wrap-anywhere whitespace-normal"
      aria-pressed={isUsed}
      {...props}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {children}
    </Button>
  );
}
