import { HandHeart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { FieldError } from '@/components/feedback/FieldError';

const MAX_LENGTH = 300;
const EXAMPLES = [
  '10 blankets and 5 school bags',
  'mere paas 5 kilo chawal hai',
  'I can give ₹500',
  'I have time to help',
];

/**
 * The sentence that says what somebody can give. The children are the place,
 * which is also needed before the AI can be asked.
 */
function OfferForm({ text, error, isReading, onText, onSubmit, children }) {
  const submit = (event) => {
    event.preventDefault();
    if (!isReading) onSubmit();
  };

  const handleKeyDown = (event) => {
    // Enter sends it, as in a search. While a Hindi word is being composed, it
    // only confirms that word
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    submit(event);
  };

  return (
    <form className="give-form" onSubmit={submit} noValidate>
      <div className="form-field">
        <label htmlFor="give-text" className="give-label">What do you have?</label>
        <Textarea
          id="give-text"
          className="min-h-20 text-base md:text-base"
          placeholder="Write it as you would say it, in Hindi or English"
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(event) => onText(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-describedby="give-note give-error"
          aria-invalid={Boolean(error)}
        />
        <div className="give-examples" role="group" aria-label="Examples">
          {EXAMPLES.map((example) => (
            <Button
              key={example}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onText(example)}
            >
              {example}
            </Button>
          ))}
        </div>
      </div>

      {children}

      <div className="give-submit">
        <Button type="submit" size="lg" loading={isReading}>
          <HandHeart className="size-4" aria-hidden="true" />
          Find who needs it
        </Button>
        <p id="give-note" className="text-xs text-muted-foreground">
          Google Gemini, an AI service, reads your text, but not where you are. Please leave out
          names, phone numbers and addresses.
        </p>
      </div>
      <FieldError id="give-error">{error}</FieldError>
    </form>
  );
}

export { OfferForm };
